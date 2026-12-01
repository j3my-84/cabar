import type { DB } from '../db/database.ts';
import { all, one, run } from '../db/database.ts';
import type { Settings } from '../../../shared/types.ts';
import { DEFAULT_RATES_TO_IDR } from '../../../shared/money.ts';
import { todayInTimeZone } from '../../../shared/dates.ts';
import type { SettingsInput } from '../../../shared/schemas.ts';

export function defaultSettings(timezone = 'Asia/Jakarta'): Settings {
  const { IDR: _idr, ...rates } = DEFAULT_RATES_TO_IDR;
  return {
    baseCurrency: 'IDR',
    timezone,
    reminderHour: 8,
    defaultRemindDays: [7, 3, 1],
    exchangeRates: rates,
  };
}

const KEYS = ['baseCurrency', 'timezone', 'reminderHour', 'defaultRemindDays', 'exchangeRates'] as const;

export async function getSettings(db: DB): Promise<Settings> {
  const rows = await all<{ key: string; value: string }>(
    db,
    `SELECT key, value FROM settings WHERE key IN (${KEYS.map(() => '?').join(',')})`,
    ...KEYS,
  );
  const stored: Record<string, unknown> = {};
  for (const row of rows) {
    try {
      stored[row.key] = JSON.parse(row.value);
    } catch {
      /* abaikan nilai rusak, pakai default */
    }
  }
  const defaults = defaultSettings();
  return {
    baseCurrency: typeof stored.baseCurrency === 'string' ? stored.baseCurrency : defaults.baseCurrency,
    timezone: typeof stored.timezone === 'string' ? stored.timezone : defaults.timezone,
    reminderHour: typeof stored.reminderHour === 'number' ? stored.reminderHour : defaults.reminderHour,
    defaultRemindDays: Array.isArray(stored.defaultRemindDays)
      ? (stored.defaultRemindDays as number[])
      : defaults.defaultRemindDays,
    exchangeRates:
      stored.exchangeRates && typeof stored.exchangeRates === 'object'
        ? (stored.exchangeRates as Record<string, number>)
        : defaults.exchangeRates,
  };
}

export async function updateSettings(db: DB, patch: SettingsInput): Promise<Settings> {
  const stmts = KEYS.filter((key) => patch[key] !== undefined).map((key) => ({
    sql: `INSERT INTO settings (key, value) VALUES (?, ?)
          ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
    args: [key, JSON.stringify(patch[key])],
  }));
  await db.batch(stmts);
  return getSettings(db);
}

// ── Nilai internal (tidak pernah dikirim utuh ke client) ─────────────
// Dipakai untuk token Telegram, chat id, dan status scheduler terakhir.

export async function getInternal<T>(db: DB, key: string): Promise<T | null> {
  const row = await one<{ value: string }>(db, 'SELECT value FROM settings WHERE key = ?', `internal:${key}`);
  if (!row) return null;
  try {
    return JSON.parse(row.value) as T;
  } catch {
    return null;
  }
}

export async function setInternal(db: DB, key: string, value: unknown): Promise<void> {
  if (value === null || value === undefined) {
    await run(db, 'DELETE FROM settings WHERE key = ?', `internal:${key}`);
    return;
  }
  await run(
    db,
    `INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
    `internal:${key}`,
    JSON.stringify(value),
  );
}

/** Konteks per-permintaan: pengaturan + tanggal "hari ini" di zona waktu pengguna. */
export interface Ctx {
  settings: Settings;
  today: string;
}

export async function makeCtx(db: DB, now: Date = new Date()): Promise<Ctx> {
  const settings = await getSettings(db);
  return { settings, today: todayInTimeZone(settings.timezone, now) };
}
