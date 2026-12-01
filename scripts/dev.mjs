/**
 * Mode pengembangan: jalankan API (node --watch) dan Vite bersamaan.
 *
 * Port API ditetapkan EKSPLISIT lewat API_PORT (default 3000) agar tidak bentrok
 * bila ada variabel PORT global di sistem (mis. PORT=5173 akan membuat API
 * berebut port dengan Vite). Vite mem-proxy /api ke port yang sama.
 */
import { spawn } from 'node:child_process';

const apiPort = process.env.API_PORT || '3000';
const children = [];
let stopping = false;

function run(name, color, args, extraEnv) {
  const child = spawn(process.execPath, args, {
    env: { ...process.env, ...extraEnv },
    stdio: ['inherit', 'pipe', 'pipe'],
  });
  const prefix = `\x1b[${color}m[${name}]\x1b[0m `;
  for (const stream of [child.stdout, child.stderr]) {
    let buffer = '';
    stream.setEncoding('utf8');
    stream.on('data', (chunk) => {
      buffer += chunk;
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() ?? '';
      for (const line of lines) process.stdout.write(prefix + line + '\n');
    });
  }
  child.on('exit', (code) => {
    if (!stopping) {
      process.stdout.write(`${prefix}berhenti (kode ${code}), menghentikan semua proses...\n`);
      shutdown(code ?? 1);
    }
  });
  children.push(child);
}

function shutdown(code = 0) {
  if (stopping) return;
  stopping = true;
  for (const child of children) child.kill();
  setTimeout(() => process.exit(code), 500);
}

process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));

run('api', '36', ['--disable-warning=ExperimentalWarning', '--env-file-if-exists=.env', '--watch', 'server/src/index.ts'], {
  PORT: apiPort,
});
run('web', '35', ['node_modules/vite/bin/vite.js'], { API_PORT: apiPort });
