/** Entry point server biasa (npm run dev / npm start). Untuk Vercel lihat vercel.ts. */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig } from './config.ts';
import { openDatabase } from './db/database.ts';
import { ensureDefaults } from './db/seed.ts';
import { createReminderRunner } from './reminders/scheduler.ts';
import { createApp } from './app.ts';

const config = loadConfig();
const db = await openDatabase({ url: config.databaseUrl, authToken: config.databaseAuthToken });
await ensureDefaults(db, config.defaultTimezone);

const runner = createReminderRunner(db, config);
const clientDist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../client/dist');
const app = createApp({ db, config, runner, clientDist });

const server = app.listen(config.port, config.host, async () => {
  const url = `http://${config.host === '0.0.0.0' ? 'localhost' : config.host}:${config.port}`;
  const channels = await runner.channels();
  console.log(`CaBar API berjalan di ${url}`);
  console.log(`  Database : ${db.isLocalFile ? db.url.slice('file:'.length) : db.url.replace(/\?.*$/, '')}`);
  console.log(`  Kanal    : in-app, browser${channels.map((c) => `, ${c.name}`).join('')}`);
  console.log(`  Login    : ${config.auth ? `aktif (pengguna "${config.auth.user}")` : 'nonaktif'}`);
  if (config.host !== '127.0.0.1' && config.host !== 'localhost' && !config.auth) {
    console.warn('  PERINGATAN: server terbuka ke jaringan tanpa AUTH_USER/AUTH_PASSWORD.');
  }
  runner.start();
});

function shutdown(signal: string) {
  console.log(`\n${signal} diterima, menutup server...`);
  runner.stop();
  server.close(() => {
    db.close();
    process.exit(0);
  });
  setTimeout(() => process.exit(0), 3_000).unref();
}
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
