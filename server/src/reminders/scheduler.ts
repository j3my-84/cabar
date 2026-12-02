/**
 * Scheduler pengingat: menjalankan satu "siklus" secara berkala.
 * Siklus aman diulang kapan saja (idempoten): notifikasi memakai dedupe_key unik
 * dan pengiriman eksternal memakai pola outbox + klaim (tidak dobel walau paralel).
 *
 * Dua mode:
 * - interval : server biasa (npm start), setInterval tiap N menit.
 * - cron     : Vercel (serverless). Dipicu Vercel Cron sekali sehari + saat aplikasi dibuka.
 */
import type { DB } from '../db/database.ts';
import type { AppConfig } from '../config.ts';
import { getInternal, makeCtx, setInternal } from '../services/settings.ts';
import { refreshExchangeRatesIfStale } from '../services/exchange-rates.ts';
import { getSubscription, listSubscriptions, paySubscription } from '../services/subscriptions.ts';
import {
  claimDelivery,
  insertNotificationIfNew,
  pendingDeliveries,
  purgeOldNotifications,
  releaseFailedDelivery,
} from '../services/notifications.ts';
import { buildReminderMessage, needsAutoRecord, planReminder } from './engine.ts';
import { resolveChannels } from './channels.ts';
import type { Channel } from './channels.ts';
import { hourInTimeZone } from '../../../shared/dates.ts';
import { formatDate, formatMoney } from '../../../shared/format.ts';
import type { ReminderRunResult, ReminderStatus } from '../../../shared/types.ts';

const MAX_AUTO_RECORD_PER_RUN = 24;

export interface RunOptions {
  channels: Channel[];
  now?: Date;
  /** Abaikan jam pengingat saat mengirim ke kanal eksternal (tombol "Cek sekarang", cron, test). */
  force?: boolean;
  log?: (msg: string) => void;
}

export async function runReminderCycle(db: DB, opts: RunOptions): Promise<ReminderRunResult> {
  const now = opts.now ?? new Date();
  const log = opts.log ?? (() => {});
  const ctx = await makeCtx(db, now);
  const result: ReminderRunResult = {
    today: ctx.today,
    created: 0,
    autoRecorded: 0,
    delivered: 0,
    deliveryFailed: 0,
    deliverySkipped: false,
    errors: [],
  };

  for (let sub of await listSubscriptions(db, ctx, { status: 'active' })) {
    // 1) Catat otomatis untuk auto-debit yang sudah jatuh tempo (bisa beberapa periode tertinggal).
    for (let i = 0; needsAutoRecord(sub, ctx.today) && i < MAX_AUTO_RECORD_PER_RUN; i++) {
      const dueDate = sub.nextDueDate;
      try {
        const res = await paySubscription(
          db,
          sub.id,
          { dueDate, date: dueDate, recordTransaction: true, note: `Dicatat otomatis: ${sub.name} (jatuh tempo ${formatDate(dueDate)})` },
          ctx,
        );
        sub = res.subscription;
        result.autoRecorded++;
        const created = await insertNotificationIfNew(db, {
          subscriptionId: sub.id,
          type: 'auto_recorded',
          title: `Pembayaran ${sub.name} dicatat otomatis`,
          message: `${formatMoney(res.transaction?.amount ?? 0, ctx.settings.baseCurrency)} dicatat sebagai pengeluaran (jatuh tempo ${formatDate(dueDate)}). Jatuh tempo berikutnya ${formatDate(sub.nextDueDate, 'long')}.`,
          dueDate,
          dedupeKey: `sub:${sub.id}:${dueDate}:auto`,
        });
        if (created) result.created++;
      } catch (err) {
        const msg = `Gagal mencatat otomatis "${sub.name}": ${(err as Error).message}`;
        result.errors.push(msg);
        log(msg);
        sub = { ...(await getSubscription(db, sub.id, ctx)), autoRecord: false }; // jatuh ke pengingat biasa
        break;
      }
    }

    // 2) Pengingat H-n / hari-H / terlambat.
    const plan = planReminder(sub, ctx.today);
    if (!plan || plan.kind === 'auto_record') continue;
    const msg = buildReminderMessage(sub, plan);
    const created = await insertNotificationIfNew(db, {
      subscriptionId: sub.id,
      type: msg.type,
      title: msg.title,
      message: msg.message,
      dueDate: sub.nextDueDate,
      dedupeKey: plan.dedupeKey,
    });
    if (created) result.created++;
  }

  // 3) Kirim outbox ke kanal eksternal, hanya setelah jam pengingat (tidak mengganggu tengah malam).
  const hour = hourInTimeZone(ctx.settings.timezone, now);
  if (opts.channels.length === 0 || (!opts.force && hour < ctx.settings.reminderHour)) {
    result.deliverySkipped = true;
  } else {
    for (const n of await pendingDeliveries(db)) {
      if (!(await claimDelivery(db, n.id))) continue; // sudah diambil proses lain
      const outcomes = await Promise.allSettled(opts.channels.map((ch) => ch.send({ title: n.title, message: n.message })));
      const failures = outcomes.filter((o): o is PromiseRejectedResult => o.status === 'rejected');
      if (failures.length === 0) {
        result.delivered++;
      } else {
        await releaseFailedDelivery(db, n.id);
        result.deliveryFailed++;
        for (const f of failures) {
          const text = `Pengiriman notifikasi #${n.id} gagal: ${(f.reason as Error)?.message ?? f.reason}`;
          result.errors.push(text);
          log(text);
        }
      }
    }
  }

  await purgeOldNotifications(db);
  return result;
}

export interface ReminderRunner {
  readonly mode: 'interval' | 'cron';
  start(): void;
  stop(): void;
  runNow(opts?: { force?: boolean }): Promise<ReminderRunResult>;
  /** Mode cron: jalankan siklus bila yang terakhir sudah lebih lama dari batas (dipanggil saat aplikasi dibuka). */
  runIfStale(): Promise<void>;
  status(): Promise<ReminderStatus>;
  channels(): Promise<Channel[]>;
}

interface LastRun {
  at: string;
  result: ReminderRunResult;
}

const LAZY_MIN_GAP_MS = 30 * 60_000;

export function createReminderRunner(db: DB, config: AppConfig): ReminderRunner {
  const mode = config.isVercel ? 'cron' : 'interval';
  let timer: NodeJS.Timeout | null = null;
  let running: Promise<ReminderRunResult> | null = null;
  const log = (msg: string) => console.log(`[reminder] ${msg}`);

  const runNow = async ({ force = false } = {}): Promise<ReminderRunResult> => {
    // Cegah dua siklus berjalan bersamaan di proses yang sama.
    if (running) return running;
    running = (async () => {
      // Kurs dulu (paling sering sekali per 12 jam), agar nominal di pengingat memakai kurs terbaru.
      await refreshExchangeRatesIfStale(db, new Date(), (msg) => console.log(`[kurs] ${msg}`));
      const result = await runReminderCycle(db, { channels: await resolveChannels(db, config), force, log });
      await setInternal(db, 'reminderLastRun', { at: new Date().toISOString(), result } satisfies LastRun);
      if (result.created || result.autoRecorded || result.delivered) {
        log(`hari ${result.today}: ${result.created} notifikasi baru, ${result.autoRecorded} dicatat otomatis, ${result.delivered} terkirim`);
      }
      return result;
    })().finally(() => {
      running = null;
    });
    return running;
  };

  return {
    mode,
    start() {
      if (mode === 'cron' || timer) return;
      setTimeout(() => void runNow().catch((e) => log(`error: ${e}`)), 3_000).unref();
      timer = setInterval(() => void runNow().catch((e) => log(`error: ${e}`)), config.reminderIntervalMinutes * 60_000);
      timer.unref();
    },
    stop() {
      if (timer) clearInterval(timer);
      timer = null;
    },
    runNow,
    async runIfStale() {
      if (mode !== 'cron') return;
      const last = await getInternal<LastRun>(db, 'reminderLastRun');
      if (last && Date.now() - Date.parse(last.at) < LAZY_MIN_GAP_MS) return;
      try {
        await runNow();
      } catch (err) {
        log(`error: ${(err as Error).message}`);
      }
    },
    async status() {
      const last = await getInternal<LastRun>(db, 'reminderLastRun');
      return {
        channels: (await resolveChannels(db, config)).map((c) => c.name),
        mode,
        intervalMinutes: mode === 'interval' ? config.reminderIntervalMinutes : null,
        lastRunAt: last?.at ?? null,
        lastResult: last?.result ?? null,
      };
    },
    channels: () => resolveChannels(db, config),
  };
}
