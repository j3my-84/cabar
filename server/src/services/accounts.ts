import type { DB } from '../db/database.ts';
import { all, bool, one, run } from '../db/database.ts';
import { HttpError, notFound } from '../http.ts';
import type { Account, AccountType } from '../../../shared/types.ts';
import type { accountInput } from '../../../shared/schemas.ts';
import type { z } from 'zod';

type AccountData = z.output<typeof accountInput>;

interface AccountRow {
  id: number;
  name: string;
  type: AccountType;
  initial_balance: number;
  color: string;
  archived: number;
  created_at: string;
  balance: number;
  tx_count: number;
}

/**
 * Saldo = saldo awal + pemasukan − pengeluaran − transfer keluar + transfer masuk.
 * Dihitung saat query (bukan disimpan) agar selalu konsisten.
 */
const SELECT_ACCOUNTS = `
  SELECT a.*,
    a.initial_balance
      + COALESCE((SELECT SUM(CASE WHEN t.type = 'income' THEN t.amount ELSE -t.amount END)
                  FROM transactions t WHERE t.account_id = a.id), 0)
      + COALESCE((SELECT SUM(t.amount) FROM transactions t
                  WHERE t.to_account_id = a.id AND t.type = 'transfer'), 0) AS balance,
    (SELECT COUNT(*) FROM transactions t WHERE t.account_id = a.id OR t.to_account_id = a.id) AS tx_count
  FROM accounts a`;

function toAccount(r: AccountRow): Account {
  return {
    id: r.id,
    name: r.name,
    type: r.type,
    initialBalance: r.initial_balance,
    color: r.color,
    archived: r.archived === 1,
    balance: r.balance,
    transactionCount: r.tx_count,
    createdAt: r.created_at,
  };
}

export async function listAccounts(db: DB): Promise<Account[]> {
  return (await all<AccountRow>(db, `${SELECT_ACCOUNTS} ORDER BY a.archived, a.id`)).map(toAccount);
}

export async function getAccount(db: DB, id: number): Promise<Account> {
  const row = await one<AccountRow>(db, `${SELECT_ACCOUNTS} WHERE a.id = ?`, id);
  if (!row) throw notFound('Dompet');
  return toAccount(row);
}

export async function assertAccountExists(db: DB, id: number, label = 'Dompet'): Promise<void> {
  if (!(await one(db, 'SELECT 1 FROM accounts WHERE id = ?', id))) throw new HttpError(400, `${label} tidak ditemukan`);
}

export async function createAccount(db: DB, data: AccountData): Promise<Account> {
  const res = await run(
    db,
    'INSERT INTO accounts (name, type, initial_balance, color, archived) VALUES (?, ?, ?, ?, ?)',
    data.name,
    data.type,
    data.initialBalance,
    data.color,
    bool(data.archived),
  );
  return getAccount(db, res.lastInsertRowid);
}

export async function updateAccount(db: DB, id: number, data: AccountData): Promise<Account> {
  const res = await run(
    db,
    'UPDATE accounts SET name = ?, type = ?, initial_balance = ?, color = ?, archived = ? WHERE id = ?',
    data.name,
    data.type,
    data.initialBalance,
    data.color,
    bool(data.archived),
    id,
  );
  if (res.changes === 0) throw notFound('Dompet');
  return getAccount(db, id);
}

export async function deleteAccount(db: DB, id: number): Promise<void> {
  const account = await getAccount(db, id);
  if (account.transactionCount > 0) {
    throw new HttpError(
      409,
      `Dompet "${account.name}" masih memiliki ${account.transactionCount} transaksi. Arsipkan saja agar riwayat tetap utuh.`,
    );
  }
  // Integritas dijaga eksplisit (tidak bergantung pada PRAGMA foreign_keys di server remote).
  await db.batch([
    { sql: 'UPDATE subscriptions SET account_id = NULL WHERE account_id = ?', args: [id] },
    { sql: 'DELETE FROM accounts WHERE id = ?', args: [id] },
  ]);
}
