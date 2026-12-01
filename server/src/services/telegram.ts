/**
 * Pengaturan Telegram dari dalam aplikasi:
 * 1. simpan token bot (diverifikasi lewat getMe),
 * 2. deteksi chat id otomatis lewat getUpdates (setelah pengguna mengirim pesan ke bot),
 * 3. kirim pesan uji.
 * Bila TELEGRAM_BOT_TOKEN + TELEGRAM_CHAT_ID diisi di environment, nilai itu yang dipakai.
 * Token tidak pernah dikirim balik ke browser.
 */
import type { AppConfig } from '../config.ts';
import type { DB } from '../db/database.ts';
import { HttpError } from '../http.ts';
import { getInternal, setInternal } from './settings.ts';
import type { TelegramStatus } from '../../../shared/types.ts';

interface StoredTelegram {
  botToken: string;
  botUsername: string | null;
  chatId: string | null;
  chatName: string | null;
}

const KEY = 'telegram';
const TOKEN_RE = /^\d{5,15}:[A-Za-z0-9_-]{30,}$/;

let fetchImpl: typeof fetch = (...args) => fetch(...args);
/** Untuk test: ganti fetch ke Telegram dengan tiruan. */
export function setTelegramFetch(impl: typeof fetch): void {
  fetchImpl = impl;
}

/** fetch yang dipakai semua panggilan ke Telegram (termasuk kanal pengiriman). */
export const telegramFetch: typeof fetch = (...args) => fetchImpl(...args);

async function telegramApi<T>(token: string, method: string, body?: object): Promise<T> {
  let res: Response;
  try {
    res = await fetchImpl(`https://api.telegram.org/bot${token}/${method}`, {
      method: body ? 'POST' : 'GET',
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    throw new HttpError(502, 'Tidak bisa menghubungi server Telegram. Periksa koneksi internet.');
  }
  const data = (await res.json().catch(() => null)) as { ok: boolean; result?: T; description?: string } | null;
  if (res.status === 401 || res.status === 404) throw new HttpError(400, 'Token bot tidak valid. Salin ulang token dari @BotFather.');
  if (res.status === 409) {
    throw new HttpError(400, 'Bot ini memakai webhook. Hapus webhook-nya dulu (kirim /deletewebhook lewat API) atau buat bot baru.');
  }
  if (!res.ok || !data?.ok) throw new HttpError(502, `Telegram menolak permintaan: ${data?.description ?? res.status}`);
  return data.result as T;
}

export async function getTelegramConfig(
  db: DB,
  config: Pick<AppConfig, 'telegram'>,
): Promise<(StoredTelegram & { source: 'env' | 'app' }) | null> {
  if (config.telegram) {
    return { ...config.telegram, botUsername: null, chatName: null, source: 'env' };
  }
  const stored = await getInternal<StoredTelegram>(db, KEY);
  return stored?.botToken ? { ...stored, source: 'app' } : null;
}

export async function telegramStatus(db: DB, config: Pick<AppConfig, 'telegram'>): Promise<TelegramStatus> {
  const cfg = await getTelegramConfig(db, config);
  return {
    source: cfg?.source ?? null,
    hasToken: Boolean(cfg?.botToken),
    botUsername: cfg?.botUsername ?? null,
    chatId: cfg?.chatId ?? null,
    chatName: cfg?.chatName ?? null,
    ready: Boolean(cfg?.botToken && cfg.chatId),
  };
}

function assertEditable(config: Pick<AppConfig, 'telegram'>) {
  if (config.telegram) {
    throw new HttpError(409, 'Telegram diatur lewat environment variable (TELEGRAM_BOT_TOKEN). Ubah di sana.');
  }
}

/** Langkah 2: simpan token setelah diverifikasi ke Telegram. */
export async function saveTelegramToken(db: DB, config: Pick<AppConfig, 'telegram'>, rawToken: string): Promise<TelegramStatus> {
  assertEditable(config);
  const botToken = rawToken.trim().replace(/^bot/i, '');
  if (!TOKEN_RE.test(botToken)) {
    throw new HttpError(400, 'Format token tidak sesuai. Contoh: 123456789:AAH-xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx');
  }
  const me = await telegramApi<{ username: string }>(botToken, 'getMe');
  const previous = await getInternal<StoredTelegram>(db, KEY);
  const sameBot = previous?.botToken === botToken;
  await setInternal(db, KEY, {
    botToken,
    botUsername: me.username,
    chatId: sameBot ? previous.chatId : null,
    chatName: sameBot ? previous.chatName : null,
  } satisfies StoredTelegram);
  return telegramStatus(db, config);
}

interface TgChat {
  id: number;
  type: string;
  first_name?: string;
  last_name?: string;
  username?: string;
  title?: string;
}
interface TgUpdate {
  update_id: number;
  message?: { chat: TgChat };
  my_chat_member?: { chat: TgChat };
}

/** Langkah 3: cari chat terakhir yang mengirim pesan ke bot, lalu simpan chat id-nya. */
export async function detectTelegramChat(db: DB, config: Pick<AppConfig, 'telegram'>): Promise<TelegramStatus & { found: boolean }> {
  assertEditable(config);
  const stored = await getInternal<StoredTelegram>(db, KEY);
  if (!stored?.botToken) throw new HttpError(400, 'Simpan token bot terlebih dahulu (langkah 2).');
  const updates = await telegramApi<TgUpdate[]>(stored.botToken, 'getUpdates', {
    limit: 50,
    allowed_updates: ['message', 'my_chat_member'],
  });
  const chats = updates.map((u) => u.message?.chat ?? u.my_chat_member?.chat).filter((c): c is TgChat => Boolean(c));
  const chat = [...chats].reverse().find((c) => c.type === 'private') ?? chats.at(-1);
  if (!chat) return { ...(await telegramStatus(db, config)), found: false };

  const chatName =
    chat.title ?? ([chat.first_name, chat.last_name].filter(Boolean).join(' ') || (chat.username ? `@${chat.username}` : String(chat.id)));
  await setInternal(db, KEY, { ...stored, chatId: String(chat.id), chatName } satisfies StoredTelegram);
  return { ...(await telegramStatus(db, config)), found: true };
}

export async function clearTelegram(db: DB, config: Pick<AppConfig, 'telegram'>): Promise<TelegramStatus> {
  assertEditable(config);
  await setInternal(db, KEY, null);
  return telegramStatus(db, config);
}
