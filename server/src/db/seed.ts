import type { DB, Stmt } from './database.ts';
import { one } from './database.ts';
import { defaultSettings } from '../services/settings.ts';

const DEFAULT_CATEGORIES: Array<[name: string, type: 'income' | 'expense', color: string, icon: string]> = [
  ['Gaji', 'income', '#10b981', 'briefcase'],
  ['Bonus', 'income', '#14b8a6', 'gift'],
  ['Usaha / Freelance', 'income', '#22c55e', 'store'],
  ['Investasi', 'income', '#0ea5e9', 'trending-up'],
  ['Pemasukan Lain', 'income', '#64748b', 'plus'],
  ['Makan & Minum', 'expense', '#f97316', 'utensils'],
  ['Transportasi', 'expense', '#3b82f6', 'car'],
  ['Belanja', 'expense', '#ec4899', 'shopping-bag'],
  ['Tagihan & Utilitas', 'expense', '#eab308', 'receipt'],
  ['Langganan Aplikasi', 'expense', '#8b5cf6', 'repeat'],
  ['Hiburan', 'expense', '#a855f7', 'film'],
  ['Kesehatan', 'expense', '#ef4444', 'heart-pulse'],
  ['Pendidikan', 'expense', '#06b6d4', 'graduation-cap'],
  ['Rumah Tangga', 'expense', '#84cc16', 'home'],
  ['Cicilan & Utang', 'expense', '#dc2626', 'landmark'],
  ['Pengeluaran Lain', 'expense', '#64748b', 'tag'],
];

/** Isi data awal sekali saja (ditandai `settings.seeded`), dalam satu batch atomik. */
export async function ensureDefaults(db: DB, timezone: string): Promise<void> {
  const seeded = await one<{ value: string }>(db, `SELECT value FROM settings WHERE key = 'seeded'`);
  if (seeded) return;

  const stmts: Stmt[] = [];
  for (const [key, value] of Object.entries(defaultSettings(timezone))) {
    stmts.push({ sql: 'INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)', args: [key, JSON.stringify(value)] });
  }
  for (const [name, type, color, icon] of DEFAULT_CATEGORIES) {
    stmts.push({ sql: 'INSERT OR IGNORE INTO categories (name, type, color, icon) VALUES (?, ?, ?, ?)', args: [name, type, color, icon] });
  }
  stmts.push({
    sql: `INSERT INTO accounts (name, type, color)
          SELECT 'Dompet Tunai', 'cash', '#10b981' WHERE NOT EXISTS (SELECT 1 FROM accounts)`,
  });
  stmts.push({ sql: `INSERT OR IGNORE INTO settings (key, value) VALUES ('seeded', '1')` });
  await db.batch(stmts);
}
