import type { DB } from './database.ts';

/**
 * Migrasi berurutan. Versi yang sudah diterapkan dicatat di tabel `_migrations`
 * (portabel: SQLite lokal maupun Turso). Satu migrasi = satu batch atomik.
 * Aturan: JANGAN ubah migrasi yang sudah dirilis. Tambahkan elemen baru di akhir array.
 * Pisahkan perintah dengan ';' di akhir baris.
 */
const MIGRATIONS: string[] = [
  // v1: skema awal
  `
  CREATE TABLE accounts (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    name            TEXT    NOT NULL,
    type            TEXT    NOT NULL CHECK (type IN ('cash','bank','ewallet','credit_card','other')),
    initial_balance INTEGER NOT NULL DEFAULT 0,
    color           TEXT    NOT NULL DEFAULT '#6366f1',
    archived        INTEGER NOT NULL DEFAULT 0,
    created_at      TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
  );

  CREATE TABLE categories (
    id    INTEGER PRIMARY KEY AUTOINCREMENT,
    name  TEXT NOT NULL,
    type  TEXT NOT NULL CHECK (type IN ('income','expense')),
    color TEXT NOT NULL DEFAULT '#64748b',
    icon  TEXT NOT NULL DEFAULT 'tag',
    UNIQUE (name, type)
  );

  CREATE TABLE subscriptions (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    name            TEXT    NOT NULL,
    kind            TEXT    NOT NULL DEFAULT 'subscription' CHECK (kind IN ('subscription','bill')),
    amount          INTEGER NOT NULL CHECK (amount >= 0),
    currency        TEXT    NOT NULL DEFAULT 'IDR',
    interval_unit   TEXT    NOT NULL CHECK (interval_unit IN ('day','week','month','year')),
    interval_count  INTEGER NOT NULL DEFAULT 1 CHECK (interval_count >= 1),
    anchor_day      INTEGER NOT NULL CHECK (anchor_day BETWEEN 1 AND 31),
    start_date      TEXT    NOT NULL,
    next_due_date   TEXT    NOT NULL,
    category_id     INTEGER REFERENCES categories(id) ON DELETE SET NULL,
    account_id      INTEGER REFERENCES accounts(id) ON DELETE SET NULL,
    auto_renew      INTEGER NOT NULL DEFAULT 1,
    auto_record     INTEGER NOT NULL DEFAULT 0,
    is_trial        INTEGER NOT NULL DEFAULT 0,
    remind_days     TEXT    NOT NULL DEFAULT '[7,3,1]',
    url             TEXT    NOT NULL DEFAULT '',
    note            TEXT    NOT NULL DEFAULT '',
    color           TEXT    NOT NULL DEFAULT '#6366f1',
    status          TEXT    NOT NULL DEFAULT 'active' CHECK (status IN ('active','paused','cancelled')),
    created_at      TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    updated_at      TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
  );

  CREATE TABLE transactions (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    type            TEXT    NOT NULL CHECK (type IN ('income','expense','transfer')),
    amount          INTEGER NOT NULL CHECK (amount > 0),
    date            TEXT    NOT NULL,
    account_id      INTEGER NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
    to_account_id   INTEGER REFERENCES accounts(id) ON DELETE RESTRICT,
    category_id     INTEGER REFERENCES categories(id) ON DELETE SET NULL,
    subscription_id INTEGER REFERENCES subscriptions(id) ON DELETE SET NULL,
    note            TEXT    NOT NULL DEFAULT '',
    created_at      TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    updated_at      TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    CHECK ((type = 'transfer') = (to_account_id IS NOT NULL))
  );

  CREATE INDEX idx_tx_date         ON transactions(date);
  CREATE INDEX idx_tx_account      ON transactions(account_id);
  CREATE INDEX idx_tx_to_account   ON transactions(to_account_id);
  CREATE INDEX idx_tx_category     ON transactions(category_id);
  CREATE INDEX idx_tx_subscription ON transactions(subscription_id);
  CREATE INDEX idx_sub_due         ON subscriptions(status, next_due_date);

  CREATE TABLE notifications (
    id                INTEGER PRIMARY KEY AUTOINCREMENT,
    subscription_id   INTEGER REFERENCES subscriptions(id) ON DELETE CASCADE,
    type              TEXT    NOT NULL,
    title             TEXT    NOT NULL,
    message           TEXT    NOT NULL,
    due_date          TEXT,
    dedupe_key        TEXT    NOT NULL UNIQUE,
    read_at           TEXT,
    delivered_at      TEXT,
    delivery_attempts INTEGER NOT NULL DEFAULT 0,
    created_at        TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
  );
  CREATE INDEX idx_notif_unread  ON notifications(read_at);
  CREATE INDEX idx_notif_pending ON notifications(delivered_at, delivery_attempts);

  CREATE TABLE settings (
    key   TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );
  `,
];

/** Pecah satu skrip migrasi menjadi perintah-perintah terpisah (dipisah ';' di akhir baris). */
function statements(script: string): string[] {
  return script
    .split(/;\s*\n/)
    .map((s) => s.trim().replace(/;$/, ''))
    .filter(Boolean);
}

export async function migrate(db: DB): Promise<void> {
  await db.execute('CREATE TABLE IF NOT EXISTS _migrations (version INTEGER PRIMARY KEY, applied_at TEXT NOT NULL)');
  const appliedRs = await db.execute('SELECT version FROM _migrations');
  const applied = new Set(appliedRs.rows.map((r) => Number(r[0])));

  // Database lama (versi node:sqlite) memakai PRAGMA user_version. Catat sebagai sudah diterapkan.
  if (applied.size === 0) {
    const legacy = await db.execute("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'accounts'");
    if (legacy.rows.length > 0) {
      await db.execute("INSERT INTO _migrations (version, applied_at) VALUES (1, strftime('%Y-%m-%dT%H:%M:%fZ','now'))");
      applied.add(1);
    }
  }

  for (let i = 0; i < MIGRATIONS.length; i++) {
    const version = i + 1;
    if (applied.has(version)) continue;
    try {
      await db.batch([
        ...statements(MIGRATIONS[i]).map((sql) => ({ sql })),
        { sql: "INSERT INTO _migrations (version, applied_at) VALUES (?, strftime('%Y-%m-%dT%H:%M:%fZ','now'))", args: [version] },
      ]);
    } catch (err) {
      throw new Error(`Migrasi ke versi ${version} gagal: ${(err as Error).message}`);
    }
  }
}

export const SCHEMA_VERSION = MIGRATIONS.length;
