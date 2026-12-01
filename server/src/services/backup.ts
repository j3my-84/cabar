import type { DB, Row, SqlValue, Stmt } from '../db/database.ts';
import { all } from '../db/database.ts';
import { HttpError } from '../http.ts';
import { SCHEMA_VERSION } from '../db/migrations.ts';

/**
 * Whitelist kolom per tabel. Import HANYA memakai kolom di sini sehingga key JSON
 * dari file backup tidak pernah masuk ke SQL (mencegah SQL injection lewat nama kolom).
 * Urutan tabel = urutan insert (menghormati foreign key).
 */
const TABLES = {
  accounts: ['id', 'name', 'type', 'initial_balance', 'color', 'archived', 'created_at'],
  categories: ['id', 'name', 'type', 'color', 'icon'],
  subscriptions: [
    'id', 'name', 'kind', 'amount', 'currency', 'interval_unit', 'interval_count', 'anchor_day', 'start_date',
    'next_due_date', 'category_id', 'account_id', 'auto_renew', 'auto_record', 'is_trial', 'remind_days', 'url',
    'note', 'color', 'status', 'created_at', 'updated_at',
  ],
  transactions: [
    'id', 'type', 'amount', 'date', 'account_id', 'to_account_id', 'category_id', 'subscription_id', 'note',
    'created_at', 'updated_at',
  ],
  notifications: [
    'id', 'subscription_id', 'type', 'title', 'message', 'due_date', 'dedupe_key', 'read_at', 'delivered_at',
    'delivery_attempts', 'created_at',
  ],
  settings: ['key', 'value'],
} as const;

type TableName = keyof typeof TABLES;
const TABLE_ORDER = Object.keys(TABLES) as TableName[];

export interface BackupFile {
  app: 'cabar';
  schemaVersion: number;
  exportedAt: string;
  data: Record<TableName, Row[]>;
}

/** Nilai rahasia (token Telegram, dsb.) TIDAK ikut dibackup. */
const SECRET_SETTING_PREFIX = 'internal:';

export async function exportBackup(db: DB): Promise<BackupFile> {
  const data = {} as Record<TableName, Row[]>;
  for (const table of TABLE_ORDER) {
    const where = table === 'settings' ? ` WHERE key NOT LIKE '${SECRET_SETTING_PREFIX}%'` : '';
    data[table] = await all<Row>(db, `SELECT ${TABLES[table].join(', ')} FROM ${table}${where}`);
  }
  return { app: 'cabar', schemaVersion: SCHEMA_VERSION, exportedAt: new Date().toISOString(), data };
}

function toSqlValue(value: unknown): SqlValue {
  if (value === undefined || value === null) return null;
  if (typeof value === 'boolean') return value ? 1 : 0;
  if (typeof value === 'number' || typeof value === 'string') return value;
  throw new HttpError(400, 'File backup berisi nilai yang tidak dikenal');
}

/**
 * Restore penuh: menimpa SEMUA data dalam satu batch atomik (gagal = tidak ada yang berubah).
 * Pengaturan rahasia (token Telegram) dipertahankan.
 */
export async function importBackup(db: DB, payload: unknown): Promise<Record<TableName, number>> {
  const file = payload as Partial<BackupFile> | null;
  if (!file || file.app !== 'cabar' || typeof file.data !== 'object' || file.data === null) {
    throw new HttpError(400, 'Bukan file backup CaBar yang valid');
  }
  if (typeof file.schemaVersion === 'number' && file.schemaVersion > SCHEMA_VERSION) {
    throw new HttpError(400, 'File backup berasal dari versi CaBar yang lebih baru');
  }
  const data = file.data as Partial<Record<TableName, unknown>>;
  for (const table of TABLE_ORDER) {
    if (data[table] !== undefined && !Array.isArray(data[table])) {
      throw new HttpError(400, `Bagian "${table}" pada backup tidak valid`);
    }
  }

  const stmts: Stmt[] = [];
  for (const table of [...TABLE_ORDER].reverse()) {
    stmts.push({
      sql: table === 'settings' ? `DELETE FROM settings WHERE key NOT LIKE '${SECRET_SETTING_PREFIX}%'` : `DELETE FROM ${table}`,
    });
  }
  stmts.push({ sql: "DELETE FROM sqlite_sequence WHERE name IN ('accounts','categories','subscriptions','transactions','notifications')" });

  const counts = {} as Record<TableName, number>;
  for (const table of TABLE_ORDER) {
    const rows = ((data[table] as Record<string, unknown>[] | undefined) ?? []).filter(
      (row) => !(table === 'settings' && typeof row?.key === 'string' && row.key.startsWith(SECRET_SETTING_PREFIX)),
    );
    for (const row of rows) {
      if (!row || typeof row !== 'object') throw new HttpError(400, `Baris pada "${table}" tidak valid`);
      // Hanya kolom whitelist yang ada di baris; kolom yang tidak ada memakai DEFAULT dari skema.
      const columns = TABLES[table].filter((c) => row[c] !== undefined);
      stmts.push({
        sql: `INSERT INTO ${table} (${columns.join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`,
        args: columns.map((c) => toSqlValue(row[c])),
      });
    }
    counts[table] = rows.length;
  }
  // Pastikan data awal tidak di-seed ulang setelah restore.
  stmts.push({ sql: `INSERT OR IGNORE INTO settings (key, value) VALUES ('seeded', '1')` });

  try {
    await db.batch(stmts);
  } catch (err) {
    throw new HttpError(400, `Gagal memulihkan backup: ${(err as Error).message}`);
  }
  return counts;
}
