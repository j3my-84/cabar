import type { DB, SqlValue } from '../db/database.ts';
import { all, bool, insertedId, one, run } from '../db/database.ts';
import { HttpError, notFound } from '../http.ts';
import type { Ctx } from './settings.ts';
import { assertAccountExists } from './accounts.ts';
import { assertCategoryFor } from './categories.ts';
import { getTransaction } from './transactions.ts';
import { addInterval, daysBetween, parseIsoDate, subtractInterval } from '../../../shared/dates.ts';
import type { IntervalUnit } from '../../../shared/dates.ts';
import { convertToBase, monthlyEquivalent } from '../../../shared/money.ts';
import { formatDate } from '../../../shared/format.ts';
import type {
  PayResult,
  Subscription,
  SubscriptionDisplayStatus,
  SubscriptionKind,
  SubscriptionStatus,
} from '../../../shared/types.ts';
import type { payInput, subscriptionInput } from '../../../shared/schemas.ts';
import type { z } from 'zod';

type SubscriptionData = z.output<typeof subscriptionInput>;
type PayData = z.output<typeof payInput>;

interface SubscriptionRow {
  id: number;
  name: string;
  kind: SubscriptionKind;
  amount: number;
  currency: string;
  interval_unit: IntervalUnit;
  interval_count: number;
  anchor_day: number;
  start_date: string;
  next_due_date: string;
  category_id: number | null;
  category_name: string | null;
  account_id: number | null;
  account_name: string | null;
  auto_renew: number;
  auto_record: number;
  is_trial: number;
  remind_days: string;
  url: string;
  note: string;
  color: string;
  status: SubscriptionStatus;
  created_at: string;
  updated_at: string;
  total_paid: number;
  payment_count: number;
  last_paid_date: string | null;
}

const SELECT_SUBS = `
  SELECT s.*, c.name AS category_name, a.name AS account_name,
         COALESCE(p.total_paid, 0) AS total_paid,
         COALESCE(p.payment_count, 0) AS payment_count,
         p.last_paid_date
  FROM subscriptions s
  LEFT JOIN categories c ON c.id = s.category_id
  LEFT JOIN accounts a   ON a.id = s.account_id
  LEFT JOIN (
    SELECT subscription_id, SUM(amount) AS total_paid, COUNT(*) AS payment_count, MAX(date) AS last_paid_date
    FROM transactions WHERE subscription_id IS NOT NULL GROUP BY subscription_id
  ) p ON p.subscription_id = s.id`;

function parseRemindDays(raw: string): number[] {
  try {
    const value = JSON.parse(raw);
    return Array.isArray(value) ? value.filter((n) => Number.isInteger(n) && n > 0) : [];
  } catch {
    return [];
  }
}

/** Status tampilan: lihat docs/03-desain.md §3.2 */
export function computeDisplayStatus(
  status: SubscriptionStatus,
  daysLeft: number,
  remindDays: number[],
): SubscriptionDisplayStatus {
  if (status === 'cancelled') return 'cancelled';
  if (status === 'paused') return 'paused';
  if (daysLeft < 0) return 'overdue';
  if (daysLeft === 0) return 'due_today';
  const threshold = remindDays.length ? Math.max(...remindDays) : 7;
  return daysLeft <= threshold ? 'due_soon' : 'active';
}

function toSubscription(r: SubscriptionRow, ctx: Ctx): Subscription {
  const remindDays = parseRemindDays(r.remind_days);
  const daysLeft = daysBetween(ctx.today, r.next_due_date);
  const { baseCurrency, exchangeRates } = ctx.settings;
  const baseAmount = convertToBase(r.amount, r.currency, baseCurrency, exchangeRates);
  return {
    id: r.id,
    name: r.name,
    kind: r.kind,
    amount: r.amount,
    currency: r.currency,
    intervalUnit: r.interval_unit,
    intervalCount: r.interval_count,
    anchorDay: r.anchor_day,
    startDate: r.start_date,
    nextDueDate: r.next_due_date,
    categoryId: r.category_id,
    categoryName: r.category_name,
    accountId: r.account_id,
    accountName: r.account_name,
    autoRenew: r.auto_renew === 1,
    autoRecord: r.auto_record === 1,
    isTrial: r.is_trial === 1,
    remindDays,
    url: r.url,
    note: r.note,
    color: r.color,
    status: r.status,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    daysLeft,
    displayStatus: computeDisplayStatus(r.status, daysLeft, remindDays),
    baseAmount,
    monthlyCost: monthlyEquivalent(baseAmount, r.interval_unit, r.interval_count),
    periodStart: subtractInterval(r.next_due_date, r.interval_unit, r.interval_count, r.anchor_day),
    totalPaid: r.total_paid,
    paymentCount: r.payment_count,
    lastPaidDate: r.last_paid_date,
  };
}

export interface SubscriptionFilter {
  kind?: SubscriptionKind;
  status?: SubscriptionStatus;
}

export async function listSubscriptions(db: DB, ctx: Ctx, f: SubscriptionFilter = {}): Promise<Subscription[]> {
  const clauses: string[] = [];
  const params: SqlValue[] = [];
  if (f.kind) {
    clauses.push('s.kind = ?');
    params.push(f.kind);
  }
  if (f.status) {
    clauses.push('s.status = ?');
    params.push(f.status);
  }
  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  return (await all<SubscriptionRow>(
    db,
    `${SELECT_SUBS} ${where}
     ORDER BY CASE s.status WHEN 'active' THEN 0 WHEN 'paused' THEN 1 ELSE 2 END,
              s.next_due_date, s.name COLLATE NOCASE`,
    ...params,
  )).map((r) => toSubscription(r, ctx));
}

export async function getSubscription(db: DB, id: number, ctx: Ctx): Promise<Subscription> {
  const row = await one<SubscriptionRow>(db, `${SELECT_SUBS} WHERE s.id = ?`, id);
  if (!row) throw notFound('Langganan');
  return toSubscription(row, ctx);
}

async function checkReferences(db: DB, data: SubscriptionData): Promise<void> {
  if (data.accountId) await assertAccountExists(db, data.accountId, 'Dompet pembayaran');
  if (data.categoryId) await assertCategoryFor(db, data.categoryId, 'expense');
  if (data.nextDueDate < data.startDate) {
    throw new HttpError(400, 'Jatuh tempo berikutnya tidak boleh sebelum tanggal mulai');
  }
}

export async function createSubscription(db: DB, data: SubscriptionData, ctx: Ctx): Promise<Subscription> {
  await checkReferences(db, data);
  const res = await run(
    db,
    `INSERT INTO subscriptions
       (name, kind, amount, currency, interval_unit, interval_count, anchor_day, start_date, next_due_date,
        category_id, account_id, auto_renew, auto_record, is_trial, remind_days, url, note, color, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    data.name,
    data.kind,
    data.amount,
    data.currency,
    data.intervalUnit,
    data.intervalCount,
    parseIsoDate(data.nextDueDate).d,
    data.startDate,
    data.nextDueDate,
    data.categoryId,
    data.accountId,
    bool(data.autoRenew),
    bool(data.autoRenew && data.autoRecord),
    bool(data.isTrial),
    JSON.stringify(data.remindDays),
    data.url,
    data.note,
    data.color,
    data.status,
  );
  return getSubscription(db, res.lastInsertRowid, ctx);
}

export async function updateSubscription(db: DB, id: number, data: SubscriptionData, ctx: Ctx): Promise<Subscription> {
  const current = await one<{ next_due_date: string; anchor_day: number }>(
    db,
    'SELECT next_due_date, anchor_day FROM subscriptions WHERE id = ?',
    id,
  );
  if (!current) throw notFound('Langganan');
  await checkReferences(db, data);
  // Anchor hanya berubah bila pengguna mengubah tanggal jatuh tempo secara manual.
  const anchorDay = data.nextDueDate === current.next_due_date ? current.anchor_day : parseIsoDate(data.nextDueDate).d;
  await run(
    db,
    `UPDATE subscriptions SET
       name = ?, kind = ?, amount = ?, currency = ?, interval_unit = ?, interval_count = ?, anchor_day = ?,
       start_date = ?, next_due_date = ?, category_id = ?, account_id = ?, auto_renew = ?, auto_record = ?,
       is_trial = ?, remind_days = ?, url = ?, note = ?, color = ?, status = ?,
       updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
     WHERE id = ?`,
    data.name,
    data.kind,
    data.amount,
    data.currency,
    data.intervalUnit,
    data.intervalCount,
    anchorDay,
    data.startDate,
    data.nextDueDate,
    data.categoryId,
    data.accountId,
    bool(data.autoRenew),
    bool(data.autoRenew && data.autoRecord),
    bool(data.isTrial),
    JSON.stringify(data.remindDays),
    data.url,
    data.note,
    data.color,
    data.status,
    id,
  );
  return getSubscription(db, id, ctx);
}

export async function setSubscriptionStatus(db: DB, id: number, status: SubscriptionStatus, ctx: Ctx): Promise<Subscription> {
  const res = await run(
    db,
    `UPDATE subscriptions SET status = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?`,
    status,
    id,
  );
  if (res.changes === 0) throw notFound('Langganan');
  return getSubscription(db, id, ctx);
}

/** Hapus langganan. Riwayat transaksi tetap ada (subscription_id → NULL), notifikasinya ikut dihapus. */
export async function deleteSubscription(db: DB, id: number): Promise<void> {
  const [, , del] = await db.batch([
    { sql: 'UPDATE transactions SET subscription_id = NULL WHERE subscription_id = ?', args: [id] },
    { sql: 'DELETE FROM notifications WHERE subscription_id = ?', args: [id] },
    { sql: 'DELETE FROM subscriptions WHERE id = ?', args: [id] },
  ]);
  if (del.rowsAffected === 0) throw notFound('Langganan');
}

async function firstActiveAccountId(db: DB): Promise<number | null> {
  return (await one<{ id: number }>(db, 'SELECT id FROM accounts WHERE archived = 0 ORDER BY id LIMIT 1'))?.id ?? null;
}

/**
 * Tandai lunas / perpanjang, dalam SATU batch atomik:
 * 1. majukan jatuh tempo satu siklus (memakai anchor_day), hanya bila tanggalnya belum
 *    berubah (optimistic lock: mencegah dobel bayar bila cron & pengguna bersamaan),
 * 2. (opsional) catat transaksi pengeluaran dalam mata uang dasar, hanya bila langkah 1 berhasil,
 * 3. tandai notifikasi periode tersebut sebagai sudah dibaca.
 */
export async function paySubscription(db: DB, id: number, input: PayData, ctx: Ctx): Promise<PayResult> {
  const sub = await getSubscription(db, id, ctx);
  if (sub.status === 'cancelled') {
    throw new HttpError(400, 'Langganan sudah dibatalkan. Aktifkan kembali sebelum mencatat pembayaran.');
  }
  if (input.dueDate && input.dueDate !== sub.nextDueDate) {
    throw new HttpError(409, `Jatuh tempo ${formatDate(input.dueDate)} sudah dicatat. Jatuh tempo berikutnya ${formatDate(sub.nextDueDate)}.`);
  }

  const amount = input.amount ?? sub.baseAmount;
  const shouldRecord = input.recordTransaction && amount > 0;
  const nextDue = addInterval(sub.nextDueDate, sub.intervalUnit, sub.intervalCount, sub.anchorDay);

  let accountId: number | null = null;
  if (shouldRecord) {
    accountId = input.accountId ?? sub.accountId ?? (await firstActiveAccountId(db));
    if (!accountId) throw new HttpError(400, 'Pilih dompet untuk mencatat pembayaran');
    await assertAccountExists(db, accountId);
  }

  const results = await db.batch([
    {
      sql: `UPDATE subscriptions
            SET next_due_date = ?, is_trial = CASE WHEN ? THEN 0 ELSE is_trial END,
                updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
            WHERE id = ? AND next_due_date = ?`,
      args: [nextDue, bool(shouldRecord), sub.id, sub.nextDueDate],
    },
    ...(shouldRecord
      ? [
          {
            // changes() = 1 → hanya dicatat bila UPDATE di atas benar-benar mengubah baris.
            sql: `INSERT INTO transactions (type, amount, date, account_id, to_account_id, category_id, subscription_id, note)
                  SELECT 'expense', ?, ?, ?, NULL, ?, ?, ? WHERE changes() = 1`,
            args: [
              amount,
              input.date ?? ctx.today,
              accountId,
              sub.categoryId,
              sub.id,
              input.note?.trim() || `Pembayaran ${sub.name} (jatuh tempo ${formatDate(sub.nextDueDate)})`,
            ],
          },
        ]
      : []),
    {
      sql: `UPDATE notifications SET read_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
            WHERE subscription_id = ? AND read_at IS NULL AND due_date <= ?`,
      args: [sub.id, sub.nextDueDate],
    },
  ]);

  if (results[0].rowsAffected === 0) {
    throw new HttpError(409, 'Jatuh tempo ini sudah dicatat sebelumnya. Muat ulang halaman.');
  }
  const txnId = shouldRecord ? insertedId(results[1]) : 0;
  return {
    subscription: await getSubscription(db, sub.id, ctx),
    transaction: txnId ? await getTransaction(db, txnId) : null,
  };
}
