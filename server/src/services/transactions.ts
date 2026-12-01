import type { DB, SqlValue } from '../db/database.ts';
import { all, one, run } from '../db/database.ts';
import { HttpError, notFound } from '../http.ts';
import { assertAccountExists } from './accounts.ts';
import { assertCategoryFor } from './categories.ts';
import type { Transaction, TransactionList, TransactionType } from '../../../shared/types.ts';
import type { transactionInput } from '../../../shared/schemas.ts';
import type { z } from 'zod';

export type TransactionData = z.output<typeof transactionInput>;

export interface TransactionFilter {
  from?: string;
  to?: string;
  type?: TransactionType;
  accountId?: number;
  categoryId?: number;
  subscriptionId?: number;
  q?: string;
  limit?: number;
  offset?: number;
}

interface TransactionRow {
  id: number;
  type: TransactionType;
  amount: number;
  date: string;
  account_id: number;
  account_name: string;
  to_account_id: number | null;
  to_account_name: string | null;
  category_id: number | null;
  category_name: string | null;
  category_color: string | null;
  subscription_id: number | null;
  subscription_name: string | null;
  note: string;
  created_at: string;
}

const SELECT_TX = `
  SELECT t.*, a.name AS account_name, ta.name AS to_account_name,
         c.name AS category_name, c.color AS category_color, s.name AS subscription_name
  FROM transactions t
  JOIN accounts a        ON a.id = t.account_id
  LEFT JOIN accounts ta  ON ta.id = t.to_account_id
  LEFT JOIN categories c ON c.id = t.category_id
  LEFT JOIN subscriptions s ON s.id = t.subscription_id`;

function toTransaction(r: TransactionRow): Transaction {
  return {
    id: r.id,
    type: r.type,
    amount: r.amount,
    date: r.date,
    accountId: r.account_id,
    accountName: r.account_name,
    toAccountId: r.to_account_id,
    toAccountName: r.to_account_name,
    categoryId: r.category_id,
    categoryName: r.category_name,
    categoryColor: r.category_color,
    subscriptionId: r.subscription_id,
    subscriptionName: r.subscription_name,
    note: r.note,
    createdAt: r.created_at,
  };
}

function buildWhere(f: TransactionFilter): { sql: string; params: SqlValue[] } {
  const clauses: string[] = [];
  const params: SqlValue[] = [];
  if (f.from) {
    clauses.push('t.date >= ?');
    params.push(f.from);
  }
  if (f.to) {
    clauses.push('t.date <= ?');
    params.push(f.to);
  }
  if (f.type) {
    clauses.push('t.type = ?');
    params.push(f.type);
  }
  if (f.accountId) {
    clauses.push('(t.account_id = ? OR t.to_account_id = ?)');
    params.push(f.accountId, f.accountId);
  }
  if (f.categoryId) {
    clauses.push('t.category_id = ?');
    params.push(f.categoryId);
  }
  if (f.subscriptionId) {
    clauses.push('t.subscription_id = ?');
    params.push(f.subscriptionId);
  }
  if (f.q) {
    clauses.push(`(t.note LIKE ? ESCAPE '\\' OR c.name LIKE ? ESCAPE '\\' OR s.name LIKE ? ESCAPE '\\')`);
    const like = `%${f.q.replace(/[\\%_]/g, (ch) => `\\${ch}`)}%`;
    params.push(like, like, like);
  }
  return { sql: clauses.length ? `WHERE ${clauses.join(' AND ')}` : '', params };
}

export async function listTransactions(db: DB, f: TransactionFilter = {}): Promise<TransactionList> {
  const { sql: where, params } = buildWhere(f);
  const limit = Math.min(Math.max(f.limit ?? 100, 1), 1000);
  const offset = Math.max(f.offset ?? 0, 0);

  const items = (await all<TransactionRow>(
    db,
    `${SELECT_TX} ${where} ORDER BY t.date DESC, t.id DESC LIMIT ? OFFSET ?`,
    ...params,
    limit,
    offset,
  )).map(toTransaction);

  const agg = await one<{ total: number; income: number | null; expense: number | null }>(
    db,
    `SELECT COUNT(*) AS total,
            SUM(CASE WHEN t.type = 'income' THEN t.amount ELSE 0 END) AS income,
            SUM(CASE WHEN t.type = 'expense' THEN t.amount ELSE 0 END) AS expense
     FROM transactions t
     LEFT JOIN categories c ON c.id = t.category_id
     LEFT JOIN subscriptions s ON s.id = t.subscription_id
     ${where}`,
    ...params,
  );

  return {
    items,
    total: agg?.total ?? 0,
    summary: { income: agg?.income ?? 0, expense: agg?.expense ?? 0 },
  };
}

export async function getTransaction(db: DB, id: number): Promise<Transaction> {
  const row = await one<TransactionRow>(db, `${SELECT_TX} WHERE t.id = ?`, id);
  if (!row) throw notFound('Transaksi');
  return toTransaction(row);
}

async function checkReferences(db: DB, data: TransactionData): Promise<void> {
  await assertAccountExists(db, data.accountId);
  if (data.type === 'transfer') {
    await assertAccountExists(db, data.toAccountId!, 'Dompet tujuan');
  } else if (data.categoryId) {
    await assertCategoryFor(db, data.categoryId, data.type);
  }
}

export async function createTransaction(db: DB, data: TransactionData, subscriptionId: number | null = null): Promise<Transaction> {
  await checkReferences(db, data);
  const res = await run(
    db,
    `INSERT INTO transactions (type, amount, date, account_id, to_account_id, category_id, subscription_id, note)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    data.type,
    data.amount,
    data.date,
    data.accountId,
    data.type === 'transfer' ? data.toAccountId : null,
    data.type === 'transfer' ? null : data.categoryId,
    subscriptionId,
    data.note,
  );
  return getTransaction(db, res.lastInsertRowid);
}

export async function updateTransaction(db: DB, id: number, data: TransactionData): Promise<Transaction> {
  const current = await getTransaction(db, id);
  if (current.subscriptionId && data.type !== 'expense') {
    throw new HttpError(400, 'Transaksi pembayaran langganan harus tetap berjenis pengeluaran');
  }
  await checkReferences(db, data);
  await run(
    db,
    `UPDATE transactions
     SET type = ?, amount = ?, date = ?, account_id = ?, to_account_id = ?, category_id = ?, note = ?,
         updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
     WHERE id = ?`,
    data.type,
    data.amount,
    data.date,
    data.accountId,
    data.type === 'transfer' ? data.toAccountId : null,
    data.type === 'transfer' ? null : data.categoryId,
    data.note,
    id,
  );
  return getTransaction(db, id);
}

export async function deleteTransaction(db: DB, id: number): Promise<void> {
  const res = await run(db, 'DELETE FROM transactions WHERE id = ?', id);
  if (res.changes === 0) throw notFound('Transaksi');
}

function csvCell(value: string | number | null): string {
  const s = value === null ? '' : String(value);
  return /[",\n\r;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

const TYPE_LABEL: Record<TransactionType, string> = { income: 'Pemasukan', expense: 'Pengeluaran', transfer: 'Transfer' };

/** CSV dengan BOM UTF-8 agar langsung terbaca benar di Excel. */
export async function transactionsCsv(db: DB, f: TransactionFilter): Promise<string> {
  const { items } = await listTransactions(db, { ...f, limit: 1000, offset: 0 });
  let all = items;
  // Ambil semua halaman bila lebih dari 1000 baris.
  for (let offset = 1000; all.length === offset; offset += 1000) {
    all = all.concat((await listTransactions(db, { ...f, limit: 1000, offset })).items);
  }
  const header = ['Tanggal', 'Jenis', 'Nominal', 'Dompet', 'Dompet Tujuan', 'Kategori', 'Langganan', 'Catatan'];
  const lines = all.map((t) =>
    [
      t.date,
      TYPE_LABEL[t.type],
      (t.amount / 100).toFixed(2),
      t.accountName,
      t.toAccountName,
      t.categoryName,
      t.subscriptionName,
      t.note,
    ]
      .map(csvCell)
      .join(','),
  );
  return '﻿' + [header.join(','), ...lines].join('\r\n') + '\r\n';
}
