import { createHash } from 'node:crypto';

export interface SmtpConfig {
  host: string;
  port: number;
  secure: boolean;
  user: string;
  pass: string;
  from: string;
  to: string;
}

export interface TelegramConfig {
  botToken: string;
  chatId: string;
}

export interface AuthConfig {
  user: string;
  password: string;
  /** Kunci HMAC untuk menandatangani cookie sesi. */
  secret: string;
}

export interface AppConfig {
  port: number;
  host: string;
  /** URL libSQL: `file:./data/cabar.db` (lokal) atau `libsql://...turso.io` (Turso). */
  databaseUrl: string;
  databaseAuthToken: string | undefined;
  defaultTimezone: string;
  reminderIntervalMinutes: number;
  /** Berjalan di Vercel (serverless): scheduler diganti Vercel Cron, login wajib. */
  isVercel: boolean;
  cronSecret: string | null;
  auth: AuthConfig | null;
  telegram: TelegramConfig | null;
  smtp: SmtpConfig | null;
}

function str(env: NodeJS.ProcessEnv, key: string, fallback = ''): string {
  return (env[key] ?? fallback).trim();
}

function int(env: NodeJS.ProcessEnv, key: string, fallback: number): number {
  const value = Number.parseInt(env[key] ?? '', 10);
  return Number.isFinite(value) ? value : fallback;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const authUser = str(env, 'AUTH_USER');
  const authPassword = str(env, 'AUTH_PASSWORD');
  const botToken = str(env, 'TELEGRAM_BOT_TOKEN');
  const chatId = str(env, 'TELEGRAM_CHAT_ID');
  const smtpHost = str(env, 'SMTP_HOST');
  const smtpTo = str(env, 'SMTP_TO');
  const remoteUrl = str(env, 'TURSO_DATABASE_URL') || str(env, 'DATABASE_URL');

  return {
    port: int(env, 'PORT', 3000),
    host: str(env, 'HOST', '127.0.0.1'),
    databaseUrl: remoteUrl || str(env, 'DB_PATH', './data/cabar.db'),
    databaseAuthToken: str(env, 'TURSO_AUTH_TOKEN') || str(env, 'DATABASE_AUTH_TOKEN') || undefined,
    defaultTimezone: str(env, 'DEFAULT_TIMEZONE', 'Asia/Jakarta'),
    reminderIntervalMinutes: Math.max(1, int(env, 'REMINDER_INTERVAL_MINUTES', 15)),
    isVercel: env.VERCEL === '1',
    cronSecret: str(env, 'CRON_SECRET') || null,
    auth:
      authUser && authPassword
        ? {
            user: authUser,
            password: authPassword,
            secret: str(env, 'AUTH_SECRET') || createHash('sha256').update(`cabar:${authUser}:${authPassword}`).digest('hex'),
          }
        : null,
    telegram: botToken && chatId ? { botToken, chatId } : null,
    smtp:
      smtpHost && smtpTo
        ? {
            host: smtpHost,
            port: int(env, 'SMTP_PORT', 465),
            secure: str(env, 'SMTP_SECURE', 'true') !== 'false',
            user: str(env, 'SMTP_USER'),
            pass: str(env, 'SMTP_PASS'),
            from: str(env, 'SMTP_FROM') || str(env, 'SMTP_USER'),
            to: smtpTo,
          }
        : null,
  };
}
