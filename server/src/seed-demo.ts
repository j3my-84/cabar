/**
 * Isi database dengan data contoh agar aplikasi bisa langsung dicoba.
 *   npm run seed:demo
 * Hanya berjalan bila belum ada transaksi (tidak menimpa data asli).
 */
import { loadConfig } from './config.ts';
import { openDatabase, one } from './db/database.ts';
import { ensureDefaults } from './db/seed.ts';
import { makeCtx } from './services/settings.ts';
import { createAccount } from './services/accounts.ts';
import { createTransaction } from './services/transactions.ts';
import { createSubscription } from './services/subscriptions.ts';
import { listCategories } from './services/categories.ts';
import { addDays, addInterval, shiftMonth, monthRange } from '../../shared/dates.ts';
import type { IntervalUnit } from '../../shared/dates.ts';
import type { Currency } from '../../shared/money.ts';

const config = loadConfig();
const db = await openDatabase({ url: config.databaseUrl, authToken: config.databaseAuthToken });
await ensureDefaults(db, config.defaultTimezone);

const existing = await one<{ n: number }>(db, 'SELECT COUNT(*) AS n FROM transactions');
if (existing && existing.n > 0) {
  console.log('Database sudah berisi transaksi; seed demo dilewati.');
  process.exit(0);
}

const ctx = await makeCtx(db);
const today = ctx.today;
const cat = new Map((await listCategories(db)).map((c) => [c.name, c.id]));
const c = (name: string) => cat.get(name) ?? null;
const rp = (rupiah: number) => Math.round(rupiah * 100);

// Generator acak deterministik agar hasil seed selalu sama.
let seed = 42;
const rand = () => ((seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648) / 2_147_483_648);
const pick = <T,>(arr: T[]) => arr[Math.floor(rand() * arr.length)];

{
  const cash = 1;
  const bca = (await createAccount(db, { name: 'BCA', type: 'bank', initialBalance: rp(5_000_000), color: '#2563eb', archived: false })).id;
  const gopay = (await createAccount(db, { name: 'GoPay', type: 'ewallet', initialBalance: rp(250_000), color: '#06b6d4', archived: false })).id;
  const cc = (await createAccount(db, { name: 'Kartu Kredit', type: 'credit_card', initialBalance: 0, color: '#f43f5e', archived: false })).id;

  // ── Transaksi 5 bulan terakhir ──
  for (let i = 4; i >= 0; i--) {
    const month = shiftMonth(today.slice(0, 7), -i);
    const { from, to } = monthRange(month);
    const last = i === 0 ? today : to;
    const add = async (type: 'income' | 'expense', amount: number, day: number, accountId: number, category: string, note: string) => {
      const date = addDays(from, day - 1);
      if (date > last) return;
      await createTransaction(db, { type, amount, date, accountId, toAccountId: null, categoryId: c(category), note });
    };
    await add('income', rp(9_500_000), 1, bca, 'Gaji', 'Gaji bulanan');
    if (i % 2 === 0) await add('income', rp(1_200_000 + Math.round(rand() * 800_000)), 18, bca, 'Usaha / Freelance', 'Proyek desain');
    const transfer = async (amount: number, day: number, toAccountId: number, note: string) => {
      const date = addDays(from, day - 1);
      if (date > last) return; // jangan buat transaksi di masa depan
      await createTransaction(db, { type: 'transfer', amount, date, accountId: bca, toAccountId, categoryId: null, note });
    };
    await transfer(rp(500_000), 1, gopay, 'Top up GoPay');
    await transfer(rp(1_000_000), 1, cash, 'Tarik tunai');

    for (let k = 0; k < 18; k++) {
      const day = 1 + Math.floor(rand() * 28);
      const [category, notes, min, max, acc] = pick<[string, string[], number, number, number]>([
        ['Makan & Minum', ['Makan siang', 'Kopi', 'GoFood', 'Makan malam keluarga'], 25_000, 180_000, gopay],
        ['Makan & Minum', ['Sarapan', 'Warteg', 'Bakso'], 15_000, 45_000, cash],
        ['Transportasi', ['Gojek', 'Bensin', 'Parkir', 'KRL'], 10_000, 150_000, gopay],
        ['Belanja', ['Belanja bulanan', 'Indomaret', 'Shopee'], 50_000, 600_000, bca],
        ['Hiburan', ['Bioskop', 'Nongkrong'], 50_000, 250_000, cc],
        ['Kesehatan', ['Apotek', 'Vitamin'], 30_000, 200_000, cash],
      ]);
      await add('expense', rp(Math.round((min + rand() * (max - min)) / 500) * 500), day, acc, category, pick(notes));
    }
    await add('expense', rp(1_500_000), 5, bca, 'Rumah Tangga', 'Bayar kos');
  }

  // ── Langganan & tagihan ──
  type Demo = {
    name: string; kind?: 'subscription' | 'bill'; amount: number; currency?: Currency; unit?: IntervalUnit; count?: number;
    dueIn: number; account: number; category: string; color: string; autoRenew?: boolean; autoRecord?: boolean;
    isTrial?: boolean; remind?: number[]; status?: 'active' | 'paused'; url?: string;
  };
  const demos: Demo[] = [
    { name: 'Netflix', amount: rp(186_000), dueIn: 3, account: cc, category: 'Langganan Aplikasi', color: '#e50914', url: 'https://netflix.com' },
    { name: 'Spotify Premium', amount: rp(54_990), dueIn: 9, account: gopay, category: 'Langganan Aplikasi', color: '#1db954', autoRecord: true },
    { name: 'ChatGPT Plus', amount: 2_000, currency: 'USD', dueIn: 12, account: cc, category: 'Langganan Aplikasi', color: '#10a37f', remind: [3, 1] },
    { name: 'Google One 2 TB', amount: rp(134_900), dueIn: 2, account: cc, category: 'Langganan Aplikasi', color: '#4285f4', isTrial: true, remind: [3, 1] },
    { name: 'iCloud+ 200 GB', amount: rp(45_000), dueIn: 17, account: cc, category: 'Langganan Aplikasi', color: '#0ea5e9' },
    { name: 'Domain bisnisku.id', amount: rp(250_000), unit: 'year', dueIn: 24, account: bca, category: 'Langganan Aplikasi', color: '#f59e0b', autoRenew: false, remind: [30, 14, 7, 1] },
    { name: 'Canva Pro', amount: rp(995_000), unit: 'year', dueIn: 140, account: bca, category: 'Langganan Aplikasi', color: '#7c3aed' },
    { name: 'YouTube Premium', amount: rp(59_000), dueIn: 20, account: gopay, category: 'Langganan Aplikasi', color: '#ff0000', status: 'paused' },
    { name: 'Listrik PLN', kind: 'bill', amount: rp(450_000), dueIn: 6, account: bca, category: 'Tagihan & Utilitas', color: '#eab308' },
    { name: 'Internet IndiHome', kind: 'bill', amount: rp(385_000), dueIn: -1, account: bca, category: 'Tagihan & Utilitas', color: '#dc2626' },
    { name: 'BPJS Kesehatan', kind: 'bill', amount: rp(150_000), dueIn: 8, account: bca, category: 'Kesehatan', color: '#16a34a', autoRenew: false },
  ];

  for (const d of demos) {
    const unit = d.unit ?? 'month';
    const count = d.count ?? 1;
    const nextDueDate = addDays(today, d.dueIn);
    const startDate = d.isTrial ? addDays(nextDueDate, -30) : addInterval(nextDueDate, unit, -3 * count);
    const sub = await createSubscription(
      db,
      {
        name: d.name, kind: d.kind ?? 'subscription', amount: d.amount, currency: d.currency ?? 'IDR',
        intervalUnit: unit, intervalCount: count, startDate, nextDueDate, categoryId: c(d.category),
        accountId: d.account, autoRenew: d.autoRenew ?? true, autoRecord: d.autoRecord ?? false,
        isTrial: d.isTrial ?? false, remindDays: d.remind ?? [7, 3, 1], url: d.url ?? '', note: '',
        color: d.color, status: d.status ?? 'active',
      },
      ctx,
    );
    // Riwayat pembayaran periode sebelumnya.
    if (!d.isTrial) {
      for (let p = 1; p <= 2; p++) {
        const paidOn = addInterval(nextDueDate, unit, -p * count);
        if (paidOn > today) continue;
        await createTransaction(
          db,
          {
            type: 'expense', amount: sub.baseAmount, date: paidOn, accountId: d.account, toAccountId: null,
            categoryId: c(d.category), note: `Pembayaran ${d.name}`,
          },
          sub.id,
        );
      }
    }
  }
}

console.log('Data demo berhasil dibuat. Jalankan: npm run dev');
db.close();
