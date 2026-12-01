/**
 * Login sederhana untuk satu pengguna (kredensial dari environment variable).
 * Sesi disimpan di cookie HttpOnly yang ditandatangani HMAC: stateless, cocok untuk serverless.
 */
import { createHmac, timingSafeEqual } from 'node:crypto';
import { Router } from 'express';
import type { Request, RequestHandler, Response } from 'express';
import type { AppConfig } from './config.ts';
import { HttpError } from './http.ts';

const COOKIE = 'cabar_session';
const SESSION_DAYS = 30;

function sign(secret: string, payload: string): string {
  return createHmac('sha256', secret).update(payload).digest('base64url');
}

export function createSessionToken(secret: string, user: string, now = Date.now()): string {
  const payload = Buffer.from(JSON.stringify({ u: user, exp: now + SESSION_DAYS * 86_400_000 })).toString('base64url');
  return `${payload}.${sign(secret, payload)}`;
}

export function verifySessionToken(secret: string, token: string | undefined, now = Date.now()): string | null {
  if (!token) return null;
  const [payload, signature] = token.split('.');
  if (!payload || !signature || !safeEqual(signature, sign(secret, payload))) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as { u: string; exp: number };
    return data.exp > now ? data.u : null;
  } catch {
    return null;
  }
}

function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}

function readCookie(req: Request, name: string): string | undefined {
  for (const part of (req.headers.cookie ?? '').split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === name) return decodeURIComponent(v.join('='));
  }
  return undefined;
}

function setSessionCookie(res: Response, value: string, maxAgeSec: number, secure: boolean) {
  res.setHeader(
    'Set-Cookie',
    `${COOKIE}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSec}${secure ? '; Secure' : ''}`,
  );
}

/** Jalur yang boleh diakses tanpa login. */
const PUBLIC_PATHS = [/^\/auth\//, /^\/health$/, /^\/cron\//];

/**
 * Middleware untuk router /api.
 * - Auth belum diatur & lokal  → bebas (aplikasi hanya terbuka di 127.0.0.1).
 * - Auth belum diatur & Vercel → tolak semua (fail closed), tampilkan petunjuk konfigurasi.
 * - Auth diatur               → wajib cookie sesi yang valid.
 */
export function requireSession(config: Pick<AppConfig, 'auth' | 'isVercel'>): RequestHandler {
  return (req, res, next) => {
    if (PUBLIC_PATHS.some((re) => re.test(req.path))) return next();
    if (!config.auth) {
      if (!config.isVercel) return next();
      res.status(503).json({ error: 'AUTH_USER dan AUTH_PASSWORD belum diatur di Vercel', code: 'auth_misconfigured' });
      return;
    }
    if (verifySessionToken(config.auth.secret, readCookie(req, COOKIE))) return next();
    res.status(401).json({ error: 'Silakan masuk terlebih dahulu', code: 'auth_required' });
  };
}

export function authRoutes(config: Pick<AppConfig, 'auth' | 'isVercel'>): Router {
  const r = Router();
  const secure = config.isVercel;

  r.get('/auth/session', (req, res) => {
    const user = config.auth ? verifySessionToken(config.auth.secret, readCookie(req, COOKIE)) : null;
    res.json({
      required: Boolean(config.auth) || config.isVercel,
      authenticated: !config.auth ? !config.isVercel : Boolean(user),
      user,
      misconfigured: !config.auth && config.isVercel,
    });
  });

  r.post('/auth/login', async (req, res) => {
    if (!config.auth) throw new HttpError(400, 'Login tidak diaktifkan (AUTH_USER/AUTH_PASSWORD kosong)');
    const { username, password } = (req.body ?? {}) as { username?: unknown; password?: unknown };
    const ok =
      typeof username === 'string' &&
      typeof password === 'string' &&
      safeEqual(username.trim(), config.auth.user) &&
      safeEqual(password, config.auth.password);
    if (!ok) {
      await new Promise((resolve) => setTimeout(resolve, 600)); // perlambat tebak-tebakan
      throw new HttpError(401, 'Nama pengguna atau kata sandi salah');
    }
    setSessionCookie(res, createSessionToken(config.auth.secret, config.auth.user), SESSION_DAYS * 86_400, secure);
    res.json({ ok: true, user: config.auth.user });
  });

  r.post('/auth/logout', (_req, res) => {
    setSessionCookie(res, '', 0, secure);
    res.json({ ok: true });
  });

  return r;
}
