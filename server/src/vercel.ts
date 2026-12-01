/**
 * Entry point Vercel Function (dibundel oleh scripts/build-vercel.mjs).
 * Satu instance bisa melayani banyak request; inisialisasi DB & migrasi hanya sekali per instance.
 */
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Express } from 'express';
import { loadConfig } from './config.ts';
import { openDatabase } from './db/database.ts';
import { ensureDefaults } from './db/seed.ts';
import { createReminderRunner } from './reminders/scheduler.ts';
import { createApp } from './app.ts';

let appPromise: Promise<Express> | null = null;

async function init(): Promise<Express> {
  const config = loadConfig();
  if (config.databaseUrl.startsWith('file:') || !/^(libsql|https?|wss?):/.test(config.databaseUrl)) {
    throw new Error('TURSO_DATABASE_URL belum diatur. Hubungkan database Turso di Vercel → Storage.');
  }
  const db = await openDatabase({ url: config.databaseUrl, authToken: config.databaseAuthToken });
  await ensureDefaults(db, config.defaultTimezone);
  return createApp({ db, config, runner: createReminderRunner(db, config), clientDist: null });
}

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  try {
    appPromise ??= init();
    const app = await appPromise;
    app(req as Parameters<Express>[0], res as Parameters<Express>[1]);
  } catch (err) {
    appPromise = null; // coba lagi di request berikutnya
    console.error('[init]', err);
    res.statusCode = 503;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify({ error: `Server belum siap: ${(err as Error).message}`, code: 'init_failed' }));
  }
}
