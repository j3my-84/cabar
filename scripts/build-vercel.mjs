/**
 * Build untuk Vercel memakai Build Output API v3 (https://vercel.com/docs/build-output-api).
 *
 *   .vercel/output/
 *   ├── static/                 hasil build React (dilayani CDN Vercel)
 *   ├── functions/api.func/     Express API dibundel jadi satu file (Node.js 24)
 *   └── config.json             routing (/api → function, sisanya SPA) + Vercel Cron
 *
 * Dijalankan otomatis oleh Vercel lewat `npm run build:vercel` (lihat vercel.json).
 */
import fs from 'node:fs';
import { build as esbuild } from 'esbuild';
import { build as viteBuild } from 'vite';

const OUT = '.vercel/output';
const FN = `${OUT}/functions/api.func`;

/**
 * Jadwal cron dalam UTC. 01:00 UTC = 08:00 WIB.
 * Paket Hobby Vercel: maksimal sekali sehari, waktu bisa meleset hingga ±59 menit.
 */
const REMINDER_CRON = '0 1 * * *';

fs.rmSync(OUT, { recursive: true, force: true });

// 1) Frontend
await viteBuild({ logLevel: 'warn' });
fs.cpSync('client/dist', `${OUT}/static`, { recursive: true });

// 2) API sebagai satu Vercel Function
await esbuild({
  entryPoints: ['server/src/vercel.ts'],
  outfile: `${FN}/index.js`,
  bundle: true,
  platform: 'node',
  target: 'node24',
  format: 'cjs',
  // Klien libSQL versi web: murni JS (HTTP ke Turso), tanpa binary native.
  alias: { '@libsql/client': '@libsql/client/web' },
  // Launcher Node Vercel memanggil `module.exports` sebagai fungsi (req, res).
  footer: { js: 'module.exports = Object.assign(module.exports.default, module.exports);' },
  legalComments: 'none',
  logLevel: 'warning',
});
fs.writeFileSync(`${FN}/package.json`, JSON.stringify({ type: 'commonjs' }));
fs.writeFileSync(
  `${FN}/.vc-config.json`,
  JSON.stringify({ runtime: 'nodejs24.x', handler: 'index.js', launcherType: 'Nodejs', shouldAddHelpers: false, maxDuration: 30 }, null, 2),
);

// 3) Routing + cron
fs.writeFileSync(
  `${OUT}/config.json`,
  JSON.stringify(
    {
      version: 3,
      routes: [
        { src: '^/assets/(.*)$', headers: { 'cache-control': 'public, max-age=31536000, immutable' }, continue: true },
        { src: '^/(.*)$', headers: { 'x-content-type-options': 'nosniff', 'referrer-policy': 'same-origin', 'x-frame-options': 'DENY' }, continue: true },
        { handle: 'filesystem' },
        { src: '^/api(?:/(.*))?$', dest: '/api', check: true },
        { src: '^/(.*)$', dest: '/index.html', check: true },
      ],
      crons: [{ path: '/api/cron/reminders', schedule: REMINDER_CRON }],
    },
    null,
    2,
  ),
);

const size = (fs.statSync(`${FN}/index.js`).size / 1024).toFixed(0);
console.log(`✓ Build Output siap di ${OUT} (function ${size} KB, cron "${REMINDER_CRON}" UTC)`);
