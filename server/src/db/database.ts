/**
 * Akses database lewat libSQL (kompatibel SQLite).
 * - Lokal  : file SQLite, mis. `file:./data/cabar.db`
 * - Vercel : Turso, mis. `libsql://cabar-xxx.turso.io` + auth token
 *
 * Penulisan multi-langkah memakai `db.batch()` (atomik: semua berhasil atau semua batal,
 * satu round-trip ke server). Ini aman untuk serverless, tanpa transaksi interaktif yang
 * menahan koneksi.
 */
import fs from 'node:fs';
import path from 'node:path';
import { createClient } from '@libsql/client';
import type { Client, InValue, ResultSet } from '@libsql/client';
import { migrate } from './migrations.ts';

export type SqlValue = InValue;
export type Row = Record<string, unknown>;
export interface Stmt {
  sql: string;
  args?: SqlValue[];
}

export class DB {
  readonly client: Client;
  readonly url: string;

  constructor(client: Client, url: string) {
    this.client = client;
    this.url = url;
  }

  get isLocalFile(): boolean {
    return this.url.startsWith('file:');
  }

  execute(sql: string, args: SqlValue[] = []): Promise<ResultSet> {
    return this.client.execute({ sql, args });
  }

  /** Jalankan beberapa perintah secara atomik. */
  async batch(stmts: Stmt[]): Promise<ResultSet[]> {
    if (stmts.length === 0) return [];
    return this.client.batch(
      stmts.map((s) => ({ sql: s.sql, args: s.args ?? [] })),
      'write',
    );
  }

  close(): void {
    this.client.close();
  }
}

export function toObjects(rs: ResultSet): Row[] {
  return rs.rows.map((r) => {
    const obj: Row = {};
    rs.columns.forEach((col, i) => {
      obj[col] = r[i];
    });
    return obj;
  });
}

export async function all<T>(db: DB, sql: string, ...params: SqlValue[]): Promise<T[]> {
  return toObjects(await db.execute(sql, params)) as T[];
}

export async function one<T>(db: DB, sql: string, ...params: SqlValue[]): Promise<T | undefined> {
  return (await all<T>(db, sql, ...params))[0];
}

export async function run(db: DB, sql: string, ...params: SqlValue[]): Promise<{ changes: number; lastInsertRowid: number }> {
  const rs = await db.execute(sql, params);
  return { changes: rs.rowsAffected, lastInsertRowid: Number(rs.lastInsertRowid ?? 0) };
}

export function insertedId(rs: ResultSet | undefined): number {
  return Number(rs?.lastInsertRowid ?? 0);
}

export function bool(value: boolean): number {
  return value ? 1 : 0;
}

export interface DbOptions {
  /** URL libSQL (`file:`, `libsql:`, `https:`) atau path file biasa. */
  url: string;
  authToken?: string;
}

function normalizeUrl(url: string): string {
  if (/^(file|libsql|https?|wss?):/.test(url)) return url;
  if (url === ':memory:') throw new Error('Gunakan file sementara, bukan :memory: (libSQL membuka koneksi baru per transaksi)');
  return `file:${url.replace(/\\/g, '/')}`;
}

export async function openDatabase(opts: DbOptions | string): Promise<DB> {
  const { url: rawUrl, authToken } = typeof opts === 'string' ? { url: opts, authToken: undefined } : opts;
  const url = normalizeUrl(rawUrl);
  if (url.startsWith('file:')) {
    fs.mkdirSync(path.dirname(path.resolve(url.slice('file:'.length))), { recursive: true });
  }
  const client = createClient({ url, authToken: authToken || undefined, intMode: 'number' });
  const db = new DB(client, url);
  if (db.isLocalFile) {
    await db.execute('PRAGMA journal_mode = WAL');
    await db.execute('PRAGMA busy_timeout = 5000');
  }
  try {
    await db.execute('PRAGMA foreign_keys = ON');
  } catch {
    /* sebagian server remote menolak PRAGMA; integritas tetap dijaga di kode (lihat services) */
  }
  await migrate(db);
  return db;
}
