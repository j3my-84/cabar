/** Rute dashboard, notifikasi, pengingat, Telegram, pengaturan, backup, dan cron. */
import { timingSafeEqual } from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import type { DB } from '../db/database.ts';
import type { AppConfig } from '../config.ts';
import { HttpError, optionalInt, optionalString, parseId, validate } from '../http.ts';
import { getSettings, makeCtx, updateSettings } from '../services/settings.ts';
import { getRateQuote, refreshExchangeRates, refreshExchangeRatesIfStale } from '../services/exchange-rates.ts';
import { RATE_SIDES, RATE_SOURCE_IDS } from '../../../shared/rates.ts';

const rateQuoteQuery = z.object({
  source: z.enum(RATE_SOURCE_IDS, { message: 'Sumber kurs tidak dikenal' }).optional(),
  side: z.enum(RATE_SIDES, { message: 'Jenis kurs harus sell, mid, atau buy' }).optional(),
  refresh: z.enum(['0', '1']).optional(),
});
import { getDashboard } from '../services/dashboard.ts';
import { listNotifications, markAllRead, markRead } from '../services/notifications.ts';
import { exportBackup, importBackup } from '../services/backup.ts';
import { clearTelegram, detectTelegramChat, saveTelegramToken, telegramStatus } from '../services/telegram.ts';
import type { ReminderRunner } from '../reminders/scheduler.ts';
import { settingsInput } from '../../../shared/schemas.ts';
import { isMonth } from '../../../shared/dates.ts';
import { SCHEMA_VERSION } from '../db/migrations.ts';

const TEST_MESSAGE = {
  title: 'Tes notifikasi CaBar',
  message: 'Berhasil! Pengingat jatuh tempo langganan dan tagihan Anda akan dikirim ke chat ini.',
};

function bearerMatches(header: string | undefined, secret: string): boolean {
  const expected = Buffer.from(`Bearer ${secret}`);
  const actual = Buffer.from(header ?? '');
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export function systemRoutes(db: DB, runner: ReminderRunner, config: AppConfig): Router {
  const r = Router();

  r.get('/health', async (_req, res) => {
    await db.execute('SELECT 1');
    res.json({ ok: true, schemaVersion: SCHEMA_VERSION, mode: runner.mode, time: new Date().toISOString() });
  });

  // ── Dashboard ────────────────────────────────────────
  r.get('/dashboard', async (req, res) => {
    const month = optionalString(req.query.month);
    if (month && !isMonth(month)) throw new HttpError(400, 'Parameter "month" harus YYYY-MM');
    res.json(await getDashboard(db, await makeCtx(db), month));
  });

  // ── Notifikasi ───────────────────────────────────────
  r.get('/notifications', async (req, res) => {
    // Mode serverless: tidak ada scheduler yang selalu hidup, jadi pengecekan
    // juga dipicu saat aplikasi dibuka (paling sering tiap 30 menit).
    await runner.runIfStale();
    res.json(await listNotifications(db, { unreadOnly: req.query.unread === '1', limit: optionalInt(req.query.limit) }));
  });
  r.post('/notifications/read-all', async (_req, res) => {
    res.json({ updated: await markAllRead(db) });
  });
  r.post('/notifications/:id/read', async (req, res) => {
    await markRead(db, parseId(req.params.id));
    res.status(204).end();
  });

  // ── Pengingat ────────────────────────────────────────
  r.get('/reminders/status', async (_req, res) => {
    res.json(await runner.status());
  });
  r.post('/reminders/run', async (_req, res) => {
    res.json(await runner.runNow({ force: true }));
  });
  r.post('/reminders/test', async (_req, res) => {
    const channels = await runner.channels();
    if (channels.length === 0) {
      throw new HttpError(400, 'Belum ada kanal Telegram/Email yang aktif. Selesaikan pengaturan Telegram dulu.');
    }
    const results = await Promise.allSettled(channels.map((ch) => ch.send(TEST_MESSAGE)));
    res.json(
      channels.map((ch, i) => {
        const r = results[i];
        return { channel: ch.name, ok: r.status === 'fulfilled', error: r.status === 'rejected' ? String((r.reason as Error)?.message ?? r.reason) : null };
      }),
    );
  });

  /** Dipanggil Vercel Cron (GET + header Authorization: Bearer CRON_SECRET). */
  r.get('/cron/reminders', async (req, res) => {
    if (!config.cronSecret) throw new HttpError(503, 'CRON_SECRET belum diatur');
    if (!bearerMatches(req.headers.authorization, config.cronSecret)) throw new HttpError(401, 'Tidak diizinkan');
    res.json(await runner.runNow({ force: true }));
  });

  // ── Telegram (diatur dari halaman Pengaturan) ────────
  r.get('/telegram', async (_req, res) => {
    res.json(await telegramStatus(db, config));
  });
  r.put('/telegram/token', async (req, res) => {
    const { botToken } = validate(z.object({ botToken: z.string().trim().min(1, { message: 'Token wajib diisi' }).max(200) }), req.body);
    res.json(await saveTelegramToken(db, config, botToken));
  });
  r.post('/telegram/detect-chat', async (_req, res) => {
    res.json(await detectTelegramChat(db, config));
  });
  r.post('/telegram/test', async (_req, res) => {
    const channel = (await runner.channels()).find((c) => c.name === 'telegram');
    if (!channel) throw new HttpError(400, 'Telegram belum siap: simpan token dan deteksi chat terlebih dahulu.');
    try {
      await channel.send(TEST_MESSAGE);
    } catch (err) {
      throw new HttpError(502, `Gagal mengirim: ${(err as Error).message}`);
    }
    res.json({ ok: true });
  });
  r.delete('/telegram', async (_req, res) => {
    res.json(await clearTelegram(db, config));
  });

  // ── Pengaturan ───────────────────────────────────────
  r.get('/settings', async (_req, res) => {
    res.json(await getSettings(db));
  });
  r.put('/settings', async (req, res) => {
    await updateSettings(db, validate(settingsInput, req.body));
    // Mode otomatis baru dinyalakan atau mata uang dasar berganti → ambil kurs yang sesuai sekarang.
    await refreshExchangeRatesIfStale(db, new Date(), (msg) => console.log(`[kurs] ${msg}`));
    res.json(await getSettings(db));
  });
  /** Kurs satu referensi untuk kartu dashboard (tidak mengubah kurs konversi). */
  r.get('/exchange-rates', async (req, res) => {
    const q = validate(rateQuoteQuery, req.query);
    const settings = await getSettings(db);
    const requested = { source: q.source ?? settings.exchangeRateSource, side: q.side ?? settings.exchangeRateSide };
    try {
      res.json(await getRateQuote(db, requested, { force: q.refresh === '1' }));
    } catch (err) {
      throw new HttpError(502, `Gagal mengambil kurs. ${(err as Error).message}`);
    }
  });
  r.post('/settings/exchange-rates/refresh', async (_req, res) => {
    try {
      res.json(await refreshExchangeRates(db));
    } catch (err) {
      throw new HttpError(502, `Gagal mengambil kurs terbaru. ${(err as Error).message}`);
    }
  });

  // ── Backup ───────────────────────────────────────────
  r.get('/backup/export', async (_req, res) => {
    const stamp = new Date().toISOString().slice(0, 10);
    res.setHeader('Content-Disposition', `attachment; filename="cabar-backup-${stamp}.json"`);
    res.json(await exportBackup(db));
  });
  r.post('/backup/import', async (req, res) => {
    res.json({ restored: await importBackup(db, req.body) });
  });

  return r;
}
