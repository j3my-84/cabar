/** Integration test: API lengkap di atas database libSQL (file sementara). */
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { openDatabase } from '../src/db/database.ts';
import type { DB } from '../src/db/database.ts';
import { ensureDefaults } from '../src/db/seed.ts';
import { createApp } from '../src/app.ts';
import { loadConfig } from '../src/config.ts';
import type { AppConfig } from '../src/config.ts';
import { createReminderRunner, runReminderCycle } from '../src/reminders/scheduler.ts';
import type { Channel, OutgoingMessage } from '../src/reminders/channels.ts';
import { setTelegramFetch } from '../src/services/telegram.ts';
import { setRatesFetch } from '../src/services/exchange-rates.ts';
import { bcaHtml, biHtml, kemenkeuHtml, mandiriHtml } from './fixtures/rate-pages.ts';
import { addDays, todayInTimeZone } from '../../shared/dates.ts';

interface Harness {
  db: DB;
  base: string;
  sent: OutgoingMessage[];
  /** Cookie sesi terakhir (diisi otomatis setelah login). */
  cookie: string;
  call: <T = any>(method: string, path: string, body?: unknown, headers?: Record<string, string>) => Promise<{ status: number; body: T; headers: Headers }>;
  close: () => Promise<void>;
}

async function setup(overrides: Partial<AppConfig> = {}): Promise<Harness> {
  const file = path.join(os.tmpdir(), `cabar-test-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2)}.db`);
  const config: AppConfig = { ...loadConfig({}), databaseUrl: file, ...overrides };
  const db = await openDatabase(file);
  await ensureDefaults(db, 'Asia/Jakarta');
  const sent: OutgoingMessage[] = [];
  const app = createApp({ db, config, runner: createReminderRunner(db, config) });
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;
  const h: Harness = {
    db,
    base,
    sent,
    cookie: '',
    async call(method, p, body, headers = {}) {
      const res = await fetch(base + p, {
        method,
        headers: {
          ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
          ...(h.cookie ? { Cookie: h.cookie } : {}),
          ...headers,
        },
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
      const setCookie = res.headers.get('set-cookie');
      if (setCookie) h.cookie = setCookie.split(';')[0];
      const text = await res.text();
      return { status: res.status, body: text ? JSON.parse(text) : null, headers: res.headers };
    },
    async close() {
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
      db.close();
      // Di Windows file bisa masih terkunci sesaat; file sementara boleh tertinggal di %TEMP%.
      for (const suffix of ['', '-wal', '-shm']) {
        try {
          fs.rmSync(file + suffix, { force: true });
        } catch {
          /* abaikan */
        }
      }
    },
  };
  return h;
}

const rp = (n: number) => n * 100;

// ── Penyedia kurs tiruan: test tidak pernah memanggil jaringan sungguhan ──
const rates = { mode: 'ok' as 'ok' | 'ecb-down' | 'all-down', bankDown: false, calls: 0 };
const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } });
const html = (body: string) => new Response(body, { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8' } });
const PAGES: Array<[host: string, page: () => string]> = [
  ['bca.co.id', bcaHtml],
  ['bankmandiri.co.id', mandiriHtml],
  ['bi.go.id', biHtml],
  ['kemenkeu.go.id', kemenkeuHtml],
];
setRatesFetch(async (input) => {
  rates.calls++;
  const url = String(input);
  const page = PAGES.find(([host]) => url.includes(host));
  if (page) {
    if (rates.bankDown || rates.mode === 'all-down') return new Response('<html>Access Denied</html>', { status: 403 });
    return html(page[1]());
  }
  if (url.includes('frankfurter')) {
    if (rates.mode !== 'ok') return new Response('down', { status: 503 });
    // Kurs ECB 1 Des 2026 (basis EUR).
    return json({ amount: 1, base: 'EUR', date: '2026-12-01', rates: { AUD: 1.6403, GBP: 0.83543, IDR: 20026.07, JPY: 174.37, MYR: 4.5079, SGD: 1.4085, USD: 1.0907 } });
  }
  if (url.includes('er-api')) {
    if (rates.mode === 'all-down') throw new TypeError('fetch failed');
    return json({
      result: 'success',
      time_last_update_unix: Date.UTC(2026, 11, 2) / 1000,
      rates: { USD: 1, IDR: 18_000, EUR: 0.9, SGD: 1.25, MYR: 4, JPY: 150, GBP: 0.75, AUD: 1.5 },
    });
  }
  throw new Error(`URL tak terduga: ${url}`);
});

describe('dompet & transaksi', () => {
  let h: Harness;
  before(async () => (h = await setup()));
  after(() => h.close());

  test('data awal: dompet tunai & kategori bawaan', async () => {
    const accounts = await h.call('GET', '/accounts');
    assert.equal(accounts.status, 200);
    assert.equal(accounts.body.length, 1);
    assert.equal(accounts.body[0].name, 'Dompet Tunai');
    const categories = await h.call('GET', '/categories');
    assert.ok(categories.body.length >= 10);
  });

  test('saldo benar untuk pemasukan, pengeluaran, dan transfer', async () => {
    const bank = await h.call('POST', '/accounts', { name: 'BCA', type: 'bank', initialBalance: rp(1_000_000) });
    assert.equal(bank.status, 201);
    const cats = (await h.call('GET', '/categories')).body as Array<{ id: number; name: string }>;
    const gaji = cats.find((c) => c.name === 'Gaji')!.id;
    const makan = cats.find((c) => c.name === 'Makan & Minum')!.id;
    const date = '2026-12-01';

    const posts = [
      { type: 'income', amount: rp(500_000), date, accountId: bank.body.id, categoryId: gaji },
      { type: 'expense', amount: rp(200_000), date, accountId: bank.body.id, categoryId: makan, note: 'Makan' },
      { type: 'transfer', amount: rp(100_000), date, accountId: bank.body.id, toAccountId: 1 },
    ];
    for (const p of posts) assert.equal((await h.call('POST', '/transactions', p)).status, 201);

    const accounts = (await h.call('GET', '/accounts')).body as Array<{ id: number; balance: number }>;
    assert.equal(accounts.find((a) => a.id === bank.body.id)!.balance, rp(1_200_000));
    assert.equal(accounts.find((a) => a.id === 1)!.balance, rp(100_000));

    const list = await h.call('GET', '/transactions?from=2026-12-01&to=2026-12-31');
    assert.equal(list.body.total, 3);
    assert.deepEqual(list.body.summary, { income: rp(500_000), expense: rp(200_000) });

    const search = await h.call('GET', '/transactions?q=makan');
    assert.equal(search.body.total, 1);
  });

  test('validasi input menghasilkan 400 dengan detail', async () => {
    const zero = await h.call('POST', '/transactions', { type: 'expense', amount: 0, date: '2026-12-01', accountId: 1 });
    assert.equal(zero.status, 400);
    assert.equal(zero.body.details[0].path, 'amount');

    const sameAcc = await h.call('POST', '/transactions', {
      type: 'transfer', amount: 100, date: '2026-12-01', accountId: 1, toAccountId: 1,
    });
    assert.equal(sameAcc.status, 400);

    const badDate = await h.call('POST', '/transactions', { type: 'expense', amount: 100, date: '2026-02-30', accountId: 1 });
    assert.equal(badDate.status, 400);

    const cats = (await h.call('GET', '/categories')).body as Array<{ id: number; name: string }>;
    const gaji = cats.find((c) => c.name === 'Gaji')!.id;
    const mismatch = await h.call('POST', '/transactions', {
      type: 'expense', amount: 100, date: '2026-12-01', accountId: 1, categoryId: gaji,
    });
    assert.equal(mismatch.status, 400);
  });

  test('dompet yang punya transaksi tidak bisa dihapus (409)', async () => {
    const res = await h.call('DELETE', '/accounts/1');
    assert.equal(res.status, 409);
  });

  test('export CSV siap Excel (BOM, header, escape)', async () => {
    const res = await fetch(`${h.base}/transactions/export.csv?from=2026-12-01&to=2026-12-31`);
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type') ?? '', /text\/csv/);
    const buf = Buffer.from(await res.arrayBuffer());
    assert.deepEqual([...buf.subarray(0, 3)], [0xef, 0xbb, 0xbf]); // BOM UTF-8
    const lines = buf.toString('utf8').slice(1).trim().split('\r\n');
    assert.equal(lines[0], 'Tanggal,Jenis,Nominal,Dompet,Dompet Tujuan,Kategori,Langganan,Catatan');
    assert.equal(lines.length, 4);
    assert.ok(lines.some((l) => l.includes('"Makan & Minum"') || l.includes('Makan & Minum')));
  });
});

describe('langganan & tandai lunas', () => {
  let h: Harness;
  before(async () => (h = await setup()));
  after(() => h.close());

  const base = {
    kind: 'subscription',
    intervalUnit: 'month',
    intervalCount: 1,
    remindDays: [7, 3, 1],
    autoRenew: true,
  };

  test('anchor day 31: lunas berturut-turut 31 Jan → 28 Feb → 31 Mar', async () => {
    const created = await h.call('POST', '/subscriptions', {
      ...base, name: 'Hosting', amount: rp(100_000), currency: 'IDR',
      startDate: '2026-12-31', nextDueDate: '2027-01-31', accountId: 1,
    });
    assert.equal(created.status, 201);
    assert.equal(created.body.anchorDay, 31);

    const pay1 = await h.call('POST', `/subscriptions/${created.body.id}/pay`, { date: '2027-01-31' });
    assert.equal(pay1.status, 200);
    assert.equal(pay1.body.subscription.nextDueDate, '2027-02-28');
    assert.equal(pay1.body.transaction.amount, rp(100_000));
    assert.equal(pay1.body.transaction.subscriptionId, created.body.id);

    const pay2 = await h.call('POST', `/subscriptions/${created.body.id}/pay`, {});
    assert.equal(pay2.body.subscription.nextDueDate, '2027-03-31');
    assert.equal(pay2.body.subscription.totalPaid, rp(200_000));
    assert.equal(pay2.body.subscription.paymentCount, 2);

    const history = await h.call('GET', `/subscriptions/${created.body.id}/payments`);
    assert.equal(history.body.total, 2);
  });

  test('langganan USD dikonversi dengan kurs pengaturan', async () => {
    const res = await h.call('POST', '/subscriptions', {
      ...base, name: 'ChatGPT Plus', amount: 2_000, currency: 'USD',
      startDate: '2026-12-10', nextDueDate: '2026-12-10',
    });
    assert.equal(res.body.baseAmount, rp(367_215)); // $20 × 18.360,75 (kurs bawaan)
    assert.equal(res.body.monthlyCost, rp(367_215));

    await h.call('PUT', '/settings', { exchangeRates: { USD: 17_000 } });
    const after = await h.call('GET', `/subscriptions/${res.body.id}`);
    assert.equal(after.body.baseAmount, rp(340_000));
  });

  test('perpanjang tanpa transaksi & trial berubah jadi berbayar', async () => {
    const trial = await h.call('POST', '/subscriptions', {
      ...base, name: 'Google One', amount: rp(26_900), currency: 'IDR', isTrial: true,
      startDate: '2026-11-01', nextDueDate: '2026-12-01', accountId: 1,
    });
    const skip = await h.call('POST', `/subscriptions/${trial.body.id}/pay`, { recordTransaction: false });
    assert.equal(skip.body.transaction, null);
    assert.equal(skip.body.subscription.isTrial, true);
    assert.equal(skip.body.subscription.nextDueDate, '2027-01-01');

    const paid = await h.call('POST', `/subscriptions/${trial.body.id}/pay`, { amount: rp(30_000) });
    assert.equal(paid.body.transaction.amount, rp(30_000));
    assert.equal(paid.body.subscription.isTrial, false);
  });

  test('langganan dibatalkan tidak bisa ditandai lunas', async () => {
    const s = await h.call('POST', '/subscriptions', {
      ...base, name: 'Lama', amount: rp(10_000), currency: 'IDR', startDate: '2026-12-01', nextDueDate: '2026-12-20',
    });
    const cancelled = await h.call('POST', `/subscriptions/${s.body.id}/status`, { status: 'cancelled' });
    assert.equal(cancelled.body.displayStatus, 'cancelled');
    const pay = await h.call('POST', `/subscriptions/${s.body.id}/pay`, {});
    assert.equal(pay.status, 400);
  });

  test('jatuh tempo sebelum tanggal mulai ditolak', async () => {
    const res = await h.call('POST', '/subscriptions', {
      ...base, name: 'Salah', amount: 100, currency: 'IDR', startDate: '2026-12-10', nextDueDate: '2026-12-01',
    });
    assert.equal(res.status, 400);
  });

  test('hapus langganan mempertahankan riwayat transaksi', async () => {
    const list = (await h.call('GET', '/subscriptions')).body as Array<{ id: number; name: string }>;
    const hosting = list.find((s) => s.name === 'Hosting')!;
    assert.equal((await h.call('DELETE', `/subscriptions/${hosting.id}`)).status, 204);
    const tx = await h.call('GET', '/transactions?q=Hosting');
    assert.equal(tx.body.total, 2);
    assert.equal(tx.body.items[0].subscriptionId, null);
  });
});

describe('mesin pengingat (scheduler)', () => {
  let h: Harness;
  before(async () => (h = await setup()));
  after(() => h.close());

  // 1 Des 2026 10:00 WIB (setelah jam pengingat default 08:00)
  const NOW = new Date('2026-12-01T03:00:00Z');
  // 1 Des 2026 03:00 WIB (sebelum jam pengingat)
  const EARLY = new Date('2026-11-30T20:00:00Z');

  test('membuat notifikasi H-n sekali saja dan mengirim ke kanal', async () => {
    await h.call('POST', '/subscriptions', {
      name: 'Netflix', amount: rp(186_000), currency: 'IDR', intervalUnit: 'month', intervalCount: 1,
      startDate: '2026-11-04', nextDueDate: '2026-12-04', remindDays: [7, 3, 1],
    });
    await h.call('POST', '/subscriptions', {
      name: 'Masih lama', amount: rp(10_000), currency: 'IDR', intervalUnit: 'month', intervalCount: 1,
      startDate: '2026-11-25', nextDueDate: '2026-12-25', remindDays: [3],
    });

    const first = await runReminderCycle(h.db, { channels: [fakeChannel(h)], now: NOW });
    assert.equal(first.today, '2026-12-01');
    assert.equal(first.created, 1);
    assert.equal(first.delivered, 1);
    assert.match(h.sent[0].title, /Netflix jatuh tempo 3 hari lagi/);

    const second = await runReminderCycle(h.db, { channels: [fakeChannel(h)], now: NOW });
    assert.equal(second.created, 0, 'tidak boleh ada notifikasi dobel');
    assert.equal(second.delivered, 0, 'outbox tidak mengirim ulang');

    const notifs = await h.call('GET', '/notifications?unread=1');
    assert.equal(notifs.body.unreadCount, 1);
  });

  test('sebelum jam pengingat: notifikasi in-app dibuat, pengiriman eksternal ditunda', async () => {
    await h.call('POST', '/subscriptions', {
      name: 'Listrik', kind: 'bill', amount: rp(450_000), currency: 'IDR', intervalUnit: 'month', intervalCount: 1,
      startDate: '2026-11-01', nextDueDate: '2026-12-01', remindDays: [3],
    });
    const before = h.sent.length;
    const early = await runReminderCycle(h.db, { channels: [fakeChannel(h)], now: EARLY });
    assert.equal(early.created, 1);
    assert.equal(early.deliverySkipped, true);
    assert.equal(h.sent.length, before);

    const later = await runReminderCycle(h.db, { channels: [fakeChannel(h)], now: NOW });
    assert.equal(later.delivered, 1);
    assert.match(h.sent.at(-1)!.title, /Tagihan Listrik jatuh tempo hari ini/);
  });

  test('kanal gagal → dicoba ulang (outbox)', async () => {
    await h.call('POST', '/subscriptions', {
      name: 'Domain', amount: rp(250_000), currency: 'IDR', intervalUnit: 'year', intervalCount: 1, autoRenew: false,
      startDate: '2025-11-30', nextDueDate: '2026-11-30', remindDays: [7],
    });
    const broken: Channel = { name: 'broken', send: async () => { throw new Error('offline'); } };
    const res = await runReminderCycle(h.db, { channels: [broken], now: NOW });
    assert.equal(res.created, 1);
    assert.equal(res.deliveryFailed, 1);

    const retry = await runReminderCycle(h.db, { channels: [fakeChannel(h)], now: NOW });
    assert.equal(retry.delivered, 1);
    assert.match(h.sent.at(-1)!.title, /Domain sudah kedaluwarsa/);
  });

  test('catat otomatis untuk auto-debit yang jatuh tempo', async () => {
    const sub = await h.call('POST', '/subscriptions', {
      name: 'Spotify', amount: rp(54_990), currency: 'IDR', intervalUnit: 'month', intervalCount: 1,
      startDate: '2026-10-15', nextDueDate: '2026-11-15', autoRenew: true, autoRecord: true, accountId: 1,
    });
    const res = await runReminderCycle(h.db, { channels: [], now: NOW });
    assert.equal(res.autoRecorded, 1);
    const updated = await h.call('GET', `/subscriptions/${sub.body.id}`);
    assert.equal(updated.body.nextDueDate, '2026-12-15');
    const tx = await h.call('GET', `/transactions?subscriptionId=${sub.body.id}`);
    assert.equal(tx.body.total, 1);
    assert.equal(tx.body.items[0].date, '2026-11-15');

    const again = await runReminderCycle(h.db, { channels: [], now: NOW });
    assert.equal(again.autoRecorded, 0);
  });

  test('tandai lunas menandai notifikasi periode itu sebagai dibaca', async () => {
    const subs = (await h.call('GET', '/subscriptions')).body as Array<{ id: number; name: string }>;
    const netflix = subs.find((s) => s.name === 'Netflix')!;
    await h.call('POST', `/subscriptions/${netflix.id}/pay`, { accountId: 1 });
    const unread = (await h.call('GET', '/notifications?unread=1')).body as { items: Array<{ subscriptionId: number }> };
    assert.equal(unread.items.some((n) => n.subscriptionId === netflix.id), false);
  });
});

describe('dashboard, pengaturan, backup', () => {
  let h: Harness;
  before(async () => (h = await setup()));
  after(() => h.close());

  test('dashboard merangkum bulan berjalan', async () => {
    const today = todayInTimeZone('Asia/Jakarta');
    await h.call('POST', '/transactions', { type: 'income', amount: rp(1_000_000), date: today, accountId: 1 });
    await h.call('POST', '/transactions', { type: 'expense', amount: rp(250_000), date: today, accountId: 1 });
    await h.call('POST', '/subscriptions', {
      name: 'Tahunan', amount: rp(1_200_000), currency: 'IDR', intervalUnit: 'year', intervalCount: 1,
      startDate: today, nextDueDate: addDays(today, 5),
    });
    const d = await h.call('GET', '/dashboard');
    assert.equal(d.status, 200);
    assert.equal(d.body.income, rp(1_000_000));
    assert.equal(d.body.expense, rp(250_000));
    assert.equal(d.body.net, rp(750_000));
    assert.equal(d.body.totalBalance, rp(750_000));
    assert.equal(d.body.subscriptions.monthlyTotal, rp(100_000));
    assert.equal(d.body.upcoming.length, 1);
    assert.equal(d.body.trend.length, 6);
  });

  test('pengaturan divalidasi', async () => {
    const bad = await h.call('PUT', '/settings', { timezone: 'Mars/Olympus' });
    assert.equal(bad.status, 400);
    const ok = await h.call('PUT', '/settings', { reminderHour: 7, defaultRemindDays: [1, 7, 3, 3] });
    assert.equal(ok.body.reminderHour, 7);
    assert.deepEqual(ok.body.defaultRemindDays, [7, 3, 1]);
  });

  test('backup → ubah data → restore menghasilkan data semula', async () => {
    const backup = await h.call('GET', '/backup/export');
    assert.equal(backup.body.app, 'cabar');
    const txBefore = (await h.call('GET', '/transactions')).body.total;

    await h.call('POST', '/transactions', { type: 'expense', amount: rp(1), date: '2026-12-01', accountId: 1 });
    assert.equal((await h.call('GET', '/transactions')).body.total, txBefore + 1);

    const restore = await h.call('POST', '/backup/import', backup.body);
    assert.equal(restore.status, 200);
    assert.equal((await h.call('GET', '/transactions')).body.total, txBefore);
    assert.equal((await h.call('GET', '/settings')).body.reminderHour, 7);
  });

  test('backup tidak valid ditolak tanpa mengubah data', async () => {
    const before = (await h.call('GET', '/transactions')).body.total;
    const res = await h.call('POST', '/backup/import', { app: 'cabar', data: { transactions: [{ type: 'x' }] } });
    assert.equal(res.status, 400);
    assert.equal((await h.call('GET', '/transactions')).body.total, before);
  });

  test('endpoint tidak dikenal → 404 JSON', async () => {
    const res = await h.call('GET', '/tidak-ada');
    assert.equal(res.status, 404);
  });
});

describe('kurs otomatis', () => {
  let h: Harness;
  before(async () => {
    rates.mode = 'ok';
    h = await setup();
  });
  after(() => h.close());

  test('default: mode otomatis, belum pernah diambil', async () => {
    const s = (await h.call('GET', '/settings')).body;
    assert.equal(s.exchangeRatesAuto, true);
    assert.equal(s.exchangeRatesInfo, null);
    assert.equal(s.exchangeRates.USD, 18_360.75);
  });

  test('perbarui sekarang: kurs silang dari ECB terhadap IDR', async () => {
    const res = await h.call('POST', '/settings/exchange-rates/refresh');
    assert.equal(res.status, 200);
    assert.match(res.body.exchangeRatesInfo.source, /ECB/);
    assert.equal(res.body.exchangeRatesInfo.date, '2026-12-01');
    assert.equal(res.body.exchangeRatesInfo.base, 'IDR');
    assert.equal(res.body.exchangeRates.USD, 18_360.75);
    assert.equal(res.body.exchangeRates.EUR, 20_026.07);
    assert.equal(res.body.exchangeRates.JPY, 114.85);
    assert.equal(res.body.exchangeRates.IDR, undefined);
  });

  test('ECB gagal → cadangan ExchangeRate-API', async () => {
    rates.mode = 'ecb-down';
    const res = await h.call('POST', '/settings/exchange-rates/refresh');
    rates.mode = 'ok';
    assert.equal(res.status, 200);
    assert.equal(res.body.exchangeRatesInfo.sourceId, 'market');
    assert.match(res.body.exchangeRatesInfo.source, /ExchangeRate-API/);
    assert.match(res.body.exchangeRatesInfo.fallbackReason, /ECB.*HTTP 503/);
    assert.equal(res.body.exchangeRatesInfo.date, '2026-12-02');
    assert.equal(res.body.exchangeRates.USD, 18_000);
    assert.equal(res.body.exchangeRates.JPY, 120);
  });

  test('semua sumber gagal → 502 dan kurs lama tetap', async () => {
    rates.mode = 'all-down';
    const res = await h.call('POST', '/settings/exchange-rates/refresh');
    rates.mode = 'ok';
    assert.equal(res.status, 502);
    assert.match(res.body.error, /Gagal mengambil kurs/);
    assert.equal((await h.call('GET', '/settings')).body.exchangeRates.USD, 18_000);
  });

  test('siklus pengingat hanya mengambil kurs bila sudah usang', async () => {
    const before = rates.calls;
    await h.call('POST', '/reminders/run');
    assert.equal(rates.calls, before, 'kurs masih segar → tidak diambil ulang');

    const old = new Date(Date.now() - 13 * 3_600_000).toISOString();
    const info = { ...(await h.call('GET', '/settings')).body.exchangeRatesInfo, fetchedAt: old };
    await h.db.execute(`UPDATE settings SET value = ? WHERE key = 'exchangeRatesInfo'`, [JSON.stringify(info)]);
    await h.call('POST', '/reminders/run');
    assert.equal(rates.calls, before + 1);
    assert.equal((await h.call('GET', '/settings')).body.exchangeRates.USD, 18_360.75);
  });

  test('isi manual mematikan mode otomatis; menyalakan lagi langsung mengambil kurs', async () => {
    const manual = await h.call('PUT', '/settings', { exchangeRates: { USD: 17_000 } });
    assert.equal(manual.body.exchangeRatesAuto, false);
    assert.equal(manual.body.exchangeRatesInfo, null);

    const before = rates.calls;
    await h.call('POST', '/reminders/run');
    assert.equal(rates.calls, before, 'mode manual → tidak menimpa kurs');
    assert.equal((await h.call('GET', '/settings')).body.exchangeRates.USD, 17_000);

    const auto = await h.call('PUT', '/settings', { exchangeRatesAuto: true });
    assert.equal(auto.body.exchangeRatesAuto, true);
    assert.equal(auto.body.exchangeRates.USD, 18_360.75);
    assert.match(auto.body.exchangeRatesInfo.source, /ECB/);
  });

  test('ganti mata uang dasar → kurs diambil ulang relatif ke mata uang baru', async () => {
    const res = await h.call('PUT', '/settings', { baseCurrency: 'USD' });
    assert.equal(res.body.exchangeRatesInfo.base, 'USD');
    assert.equal(res.body.exchangeRates.USD, undefined);
    assert.equal(res.body.exchangeRates.IDR, 0.000054464); // 1 IDR = 1/18.360,75 USD (6 angka penting)
    assert.equal(res.body.exchangeRates.EUR, 1.09);
  });
});

describe('referensi kurs: BI, BCA, Mandiri, Kemenkeu', () => {
  let h: Harness;
  before(async () => {
    rates.mode = 'ok';
    rates.bankDown = false;
    h = await setup();
  });
  after(() => {
    rates.bankDown = false;
    return h.close();
  });

  test('default: ECB, jenis kurs jual', async () => {
    const s = (await h.call('GET', '/settings')).body;
    assert.equal(s.exchangeRateSource, 'ecb');
    assert.equal(s.exchangeRateSide, 'sell');
  });

  test('pilih BCA e-Rate → kurs jual BCA langsung diambil', async () => {
    const res = await h.call('PUT', '/settings', { exchangeRateSource: 'bca-erate' });
    assert.equal(res.status, 200);
    const info = res.body.exchangeRatesInfo;
    assert.equal(info.sourceId, 'bca-erate');
    assert.equal(info.source, 'BCA e-Rate · kurs jual');
    assert.equal(info.detail, 'diperbarui 02 Desember 2026 11.22 WIB');
    assert.equal(info.fallbackReason, null);
    assert.equal(res.body.exchangeRates.USD, 18_408);
    assert.equal(res.body.exchangeRates.JPY, 114.6);
  });

  test('ganti jenis kurs ke tengah → rata-rata jual & beli', async () => {
    const res = await h.call('PUT', '/settings', { exchangeRateSide: 'mid' });
    assert.equal(res.body.exchangeRatesInfo.source, 'BCA e-Rate · kurs tengah');
    assert.equal(res.body.exchangeRates.USD, 18_398);
  });

  test('BCA Bank Notes tanpa MYR → dilengkapi dari ECB', async () => {
    const res = await h.call('PUT', '/settings', { exchangeRateSource: 'bca-notes', exchangeRateSide: 'sell' });
    assert.equal(res.body.exchangeRates.USD, 18_445);
    assert.deepEqual(res.body.exchangeRatesInfo.filled, { currencies: ['MYR'], source: 'ECB (kurs tengah internasional)' });
    assert.equal(res.body.exchangeRates.MYR, 4_442.44);
  });

  test('Mandiri TT Counter, Bank Indonesia (JPY per 100), Kemenkeu', async () => {
    const mandiri = await h.call('PUT', '/settings', { exchangeRateSource: 'mandiri-tt', exchangeRateSide: 'buy' });
    assert.equal(mandiri.body.exchangeRates.USD, 18_170);
    assert.equal(mandiri.body.exchangeRatesInfo.detail, 'diperbarui 02/12/26 - 11:16 WIB');

    const bi = await h.call('PUT', '/settings', { exchangeRateSource: 'bi', exchangeRateSide: 'mid' });
    assert.equal(bi.body.exchangeRates.USD, 18_392);
    assert.equal(bi.body.exchangeRates.JPY, 115.12);
    assert.equal(bi.body.exchangeRatesInfo.source, 'Kurs Transaksi BI · kurs tengah');

    const pajak = await h.call('PUT', '/settings', { exchangeRateSource: 'kemenkeu' });
    assert.equal(pajak.body.exchangeRates.USD, 18_299);
    assert.equal(pajak.body.exchangeRates.JPY, 114.91);
    assert.equal(pajak.body.exchangeRatesInfo.source, 'Kurs Pajak (KMK Kemenkeu)');
    assert.match(pajak.body.exchangeRatesInfo.detail, /^berlaku 02 Desember 2026 – 08 Desember 2026/);
  });

  test('sumber tanpa jual/beli: ganti jenis kurs tidak memicu pengambilan ulang', async () => {
    const before = rates.calls;
    await h.call('PUT', '/settings', { exchangeRateSide: 'buy' });
    assert.equal(rates.calls, before);
  });

  test('situs bank menolak → cadangan ECB, dicoba lagi setelah 1 jam', async () => {
    rates.bankDown = true;
    const res = await h.call('PUT', '/settings', { exchangeRateSource: 'bca-erate', exchangeRateSide: 'sell' });
    const info = res.body.exchangeRatesInfo;
    assert.equal(info.sourceId, 'ecb');
    assert.deepEqual(info.requested, { source: 'bca-erate', side: 'sell' });
    assert.match(info.fallbackReason, /BCA e-Rate: HTTP 403/);
    assert.equal(res.body.exchangeRates.USD, 18_360.75);

    // Masih dalam 1 jam → tidak diambil ulang.
    const before = rates.calls;
    await h.call('POST', '/reminders/run');
    assert.equal(rates.calls, before);

    // Lewat 1 jam dan situs bank pulih → kembali ke BCA.
    rates.bankDown = false;
    const old = new Date(Date.now() - 61 * 60_000).toISOString();
    await h.db.execute(`UPDATE settings SET value = ? WHERE key = 'exchangeRatesInfo'`, [JSON.stringify({ ...info, fetchedAt: old })]);
    await h.call('POST', '/reminders/run');
    const after = (await h.call('GET', '/settings')).body;
    assert.equal(after.exchangeRatesInfo.sourceId, 'bca-erate');
    assert.equal(after.exchangeRatesInfo.fallbackReason, null);
    assert.equal(after.exchangeRates.USD, 18_408);
  });

  test('mode manual: ganti sumber tidak mengambil kurs, tombol refresh memakai sumber pilihan', async () => {
    await h.call('PUT', '/settings', { exchangeRatesAuto: false });
    const before = rates.calls;
    const res = await h.call('PUT', '/settings', { exchangeRateSource: 'mandiri-special' });
    assert.equal(rates.calls, before);
    assert.equal(res.body.exchangeRatesInfo.sourceId, 'bca-erate');

    const refreshed = await h.call('POST', '/settings/exchange-rates/refresh');
    assert.equal(refreshed.body.exchangeRatesInfo.sourceId, 'mandiri-special');
    assert.equal(refreshed.body.exchangeRates.USD, 18_400);
    assert.equal(refreshed.body.exchangeRatesAuto, false);
  });

  test('sumber tidak dikenal ditolak', async () => {
    const res = await h.call('PUT', '/settings', { exchangeRateSource: 'bank-antah-berantah' });
    assert.equal(res.status, 400);
  });
});

describe('kartu kurs dashboard (GET /exchange-rates)', () => {
  let h: Harness;
  before(async () => {
    rates.mode = 'ok';
    rates.bankDown = false;
    h = await setup();
  });
  after(() => {
    rates.mode = 'ok';
    rates.bankDown = false;
    return h.close();
  });

  test('tanpa parameter → referensi dari pengaturan (ECB)', async () => {
    const res = await h.call('GET', '/exchange-rates');
    assert.equal(res.status, 200);
    assert.equal(res.body.base, 'IDR');
    assert.equal(res.body.info.sourceId, 'ecb');
    assert.equal(res.body.rates.USD, 18_360.75);
    assert.equal(res.body.stale, false);
  });

  test('referensi lain ditampilkan tanpa mengubah kurs konversi', async () => {
    const res = await h.call('GET', '/exchange-rates?source=bca-erate&side=sell');
    assert.equal(res.body.info.source, 'BCA e-Rate · kurs jual');
    assert.equal(res.body.rates.USD, 18_408);
    assert.equal(res.body.rates.JPY, 114.6);

    const s = (await h.call('GET', '/settings')).body;
    assert.equal(s.exchangeRateSource, 'ecb');
    assert.equal(s.exchangeRatesInfo, null);
  });

  test('hasil di-cache; refresh=1 mengambil ulang dari sumber', async () => {
    const before = rates.calls;
    await h.call('GET', '/exchange-rates?source=bca-erate&side=sell');
    assert.equal(rates.calls, before, 'masih dalam 30 menit → dari cache');

    await h.call('GET', '/exchange-rates?source=bca-erate&side=sell&refresh=1');
    assert.equal(rates.calls, before + 1);
  });

  test('sumber gagal tapi ada cache → data terakhir dengan stale=true', async () => {
    rates.bankDown = true;
    const res = await h.call('GET', '/exchange-rates?source=bca-erate&side=sell&refresh=1');
    rates.bankDown = false;
    assert.equal(res.status, 200);
    assert.equal(res.body.stale, true);
    assert.equal(res.body.rates.USD, 18_408);
  });

  test('sumber gagal tanpa cache → cadangan ECB; semua gagal → 502', async () => {
    rates.bankDown = true;
    const fb = await h.call('GET', '/exchange-rates?source=mandiri-tt&side=sell');
    rates.bankDown = false;
    assert.equal(fb.body.info.sourceId, 'ecb');
    assert.match(fb.body.info.fallbackReason, /Mandiri TT Counter: HTTP 403/);

    rates.mode = 'all-down';
    const down = await h.call('GET', '/exchange-rates?source=kemenkeu&side=mid');
    rates.mode = 'ok';
    assert.equal(down.status, 502);
    assert.match(down.body.error, /Gagal mengambil kurs/);
  });

  test('referensi sama dengan kurs konversi yang masih segar → angka konversi dipakai', async () => {
    const s = (await h.call('PUT', '/settings', { exchangeRateSource: 'bi', exchangeRateSide: 'mid' })).body;
    const before = rates.calls;
    const res = await h.call('GET', '/exchange-rates?source=bi&side=mid');
    assert.equal(rates.calls, before);
    assert.deepEqual(res.body.rates, s.exchangeRates);
    assert.equal(res.body.info.fetchedAt, s.exchangeRatesInfo.fetchedAt);
  });

  test('parameter tidak valid ditolak', async () => {
    assert.equal((await h.call('GET', '/exchange-rates?source=bank-x')).status, 400);
    assert.equal((await h.call('GET', '/exchange-rates?side=murah')).status, 400);
  });
});

function fakeChannel(h: Harness): Channel {
  return { name: 'fake', send: async (m) => void h.sent.push(m) };
}

describe('keamanan: login, cron, dan bayar ganda', () => {
  test('aplikasi lokal tanpa AUTH bebas diakses', async () => {
    const h = await setup();
    try {
      const s = await h.call('GET', '/auth/session');
      assert.deepEqual(s.body, { required: false, authenticated: true, user: null, misconfigured: false });
      assert.equal((await h.call('GET', '/accounts')).status, 200);
    } finally {
      await h.close();
    }
  });

  test('di Vercel tanpa AUTH: semua API ditolak (fail closed)', async () => {
    const h = await setup({ isVercel: true, auth: null });
    try {
      const res = await h.call('GET', '/accounts');
      assert.equal(res.status, 503);
      assert.equal(res.body.code, 'auth_misconfigured');
      assert.equal((await h.call('GET', '/auth/session')).body.misconfigured, true);
    } finally {
      await h.close();
    }
  });

  test('login dengan cookie sesi', async () => {
    const h = await setup({ auth: { user: 'jr', password: 'rahasia-panjang', secret: 'k'.repeat(64) } });
    try {
      assert.equal((await h.call('GET', '/accounts')).status, 401);
      const wrong = await h.call('POST', '/auth/login', { username: 'jr', password: 'salah' });
      assert.equal(wrong.status, 401);
      assert.equal(h.cookie, '');

      const ok = await h.call('POST', '/auth/login', { username: 'jr', password: 'rahasia-panjang' });
      assert.equal(ok.status, 200);
      assert.match(ok.headers.get('set-cookie') ?? '', /HttpOnly; SameSite=Lax/);
      assert.equal((await h.call('GET', '/accounts')).status, 200);
      assert.equal((await h.call('GET', '/auth/session')).body.user, 'jr');

      // Cookie yang dipalsukan (tanda tangan tidak cocok) ditolak.
      const [name, value] = h.cookie.split('=');
      const [payload] = value.split('.');
      h.cookie = `${name}=${payload}.tandaTanganPalsu`;
      assert.equal((await h.call('GET', '/accounts')).status, 401);
    } finally {
      await h.close();
    }
  });

  test('endpoint cron butuh CRON_SECRET yang benar', async () => {
    const h = await setup({ cronSecret: 'cron-secret-yang-panjang-sekali' });
    try {
      assert.equal((await h.call('GET', '/cron/reminders')).status, 401);
      assert.equal((await h.call('GET', '/cron/reminders', undefined, { Authorization: 'Bearer salah' })).status, 401);
      const ok = await h.call('GET', '/cron/reminders', undefined, { Authorization: 'Bearer cron-secret-yang-panjang-sekali' });
      assert.equal(ok.status, 200);
      assert.equal(typeof ok.body.created, 'number');
      assert.notEqual((await h.call('GET', '/reminders/status')).body.lastRunAt, null);
    } finally {
      await h.close();
    }
  });

  test('tandai lunas bersamaan hanya tercatat sekali', async () => {
    const h = await setup();
    try {
      const sub = await h.call('POST', '/subscriptions', {
        name: 'Netflix', amount: rp(186_000), currency: 'IDR', intervalUnit: 'month', intervalCount: 1,
        startDate: '2026-11-04', nextDueDate: '2026-12-04', accountId: 1,
      });
      // Simulasi tombol "Simpan pembayaran" diklik dua kali untuk jatuh tempo yang sama.
      const [a, b] = await Promise.all([
        h.call('POST', `/subscriptions/${sub.body.id}/pay`, { dueDate: '2026-12-04' }),
        h.call('POST', `/subscriptions/${sub.body.id}/pay`, { dueDate: '2026-12-04' }),
      ]);
      assert.deepEqual([a.status, b.status].sort(), [200, 409]);
      const tx = await h.call('GET', `/transactions?subscriptionId=${sub.body.id}`);
      assert.equal(tx.body.total, 1);
      assert.equal((await h.call('GET', `/subscriptions/${sub.body.id}`)).body.nextDueDate, '2027-01-04');
    } finally {
      await h.close();
    }
  });
});

describe('Telegram diatur dari aplikasi', () => {
  const TOKEN = '123456789:AAHfakeTokenForTests_abcdefghijklmnop';
  const calls: Array<{ method: string; body: any }> = [];
  let h: Harness;

  before(async () => {
    setTelegramFetch(async (input, init) => {
      const url = String(input);
      const method = url.slice(url.lastIndexOf('/') + 1);
      const body = init?.body ? JSON.parse(String(init.body)) : null;
      calls.push({ method, body });
      const json = (result: unknown, status = 200) =>
        new Response(JSON.stringify(status === 200 ? { ok: true, result } : { ok: false, description: 'Unauthorized' }), { status });
      if (!url.includes(TOKEN)) return json(null, 401);
      if (method === 'getMe') return json({ username: 'cabar_tes_bot' });
      if (method === 'getUpdates') return json([{ update_id: 1, message: { chat: { id: 987654321, type: 'private', first_name: 'Jemy' } } }]);
      if (method === 'sendMessage') return json({ message_id: 7 });
      return json(null, 404);
    });
    h = await setup();
  });
  after(async () => {
    setTelegramFetch((...args) => fetch(...args));
    await h.close();
  });

  test('format token salah ditolak sebelum menghubungi Telegram', async () => {
    const res = await h.call('PUT', '/telegram/token', { botToken: 'bukan-token' });
    assert.equal(res.status, 400);
    assert.equal(calls.length, 0);
  });

  test('token yang tidak dikenal Telegram ditolak', async () => {
    const res = await h.call('PUT', '/telegram/token', { botToken: '111111111:AAHtokenLainYangTidakValid_abcdefghijk' });
    assert.equal(res.status, 400);
    assert.match(res.body.error, /tidak valid/);
  });

  test('simpan token → deteksi chat → kirim uji', async () => {
    const saved = await h.call('PUT', '/telegram/token', { botToken: TOKEN });
    assert.equal(saved.status, 200);
    assert.deepEqual(saved.body, { source: 'app', hasToken: true, botUsername: 'cabar_tes_bot', chatId: null, chatName: null, ready: false });

    const detected = await h.call('POST', '/telegram/detect-chat');
    assert.equal(detected.body.found, true);
    assert.equal(detected.body.chatId, '987654321');
    assert.equal(detected.body.chatName, 'Jemy');
    assert.equal(detected.body.ready, true);

    const sendResult = await h.call('POST', '/telegram/test');
    assert.equal(sendResult.status, 200);
    const sent = calls.filter((c) => c.method === 'sendMessage').at(-1)!;
    assert.equal(sent.body.chat_id, '987654321');
    assert.match(sent.body.text, /Tes notifikasi CaBar/);

    assert.deepEqual((await h.call('GET', '/reminders/status')).body.channels, ['telegram']);
  });

  test('token tidak pernah bocor ke API maupun file backup', async () => {
    const everything = JSON.stringify([
      (await h.call('GET', '/telegram')).body,
      (await h.call('GET', '/settings')).body,
      (await h.call('GET', '/backup/export')).body,
    ]);
    assert.equal(everything.includes(TOKEN), false);
    assert.equal(everything.includes('AAHfake'), false);
  });

  test('restore backup tidak menghapus pengaturan Telegram', async () => {
    const backup = (await h.call('GET', '/backup/export')).body;
    assert.equal((await h.call('POST', '/backup/import', backup)).status, 200);
    assert.equal((await h.call('GET', '/telegram')).body.ready, true);
  });

  test('putuskan Telegram', async () => {
    const res = await h.call('DELETE', '/telegram');
    assert.equal(res.body.hasToken, false);
    assert.deepEqual((await h.call('GET', '/reminders/status')).body.channels, []);
  });
});
