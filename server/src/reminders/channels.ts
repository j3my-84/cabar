/**
 * Kanal notifikasi eksternal. Tambah kanal baru (WhatsApp, Discord, dll.)
 * cukup dengan mengimplementasikan interface `Channel`.
 */
import type { AppConfig, SmtpConfig, TelegramConfig } from '../config.ts';
import type { DB } from '../db/database.ts';
import { getTelegramConfig, telegramFetch } from '../services/telegram.ts';

export interface OutgoingMessage {
  title: string;
  message: string;
}

export interface Channel {
  readonly name: string;
  send(msg: OutgoingMessage): Promise<void>;
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

export function telegramChannel(cfg: TelegramConfig, fetchImpl: typeof fetch = telegramFetch): Channel {
  return {
    name: 'telegram',
    async send({ title, message }) {
      const res = await fetchImpl(`https://api.telegram.org/bot${cfg.botToken}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: cfg.chatId,
          parse_mode: 'HTML',
          text: `🔔 <b>${escapeHtml(title)}</b>\n\n${escapeHtml(message)}\n\n<i>CaBar · Catat Bayar</i>`,
          disable_web_page_preview: true,
        }),
        signal: AbortSignal.timeout(15_000),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { description?: string } | null;
        throw new Error(`Telegram ${res.status}: ${body?.description ?? 'gagal mengirim'}`);
      }
    },
  };
}

export function emailChannel(cfg: SmtpConfig): Channel {
  // Import dinamis: nodemailer hanya dimuat bila email dikonfigurasi.
  let transporter: Promise<{ sendMail(opts: object): Promise<unknown> }> | null = null;
  const getTransporter = () => {
    transporter ??= import('nodemailer').then((mod) =>
      mod.default.createTransport({
        host: cfg.host,
        port: cfg.port,
        secure: cfg.secure,
        auth: cfg.user ? { user: cfg.user, pass: cfg.pass } : undefined,
      }),
    );
    return transporter;
  };
  return {
    name: 'email',
    async send({ title, message }) {
      const t = await getTransporter();
      await t.sendMail({
        from: cfg.from,
        to: cfg.to,
        subject: `[CaBar] ${title}`,
        text: `${message}\n\n— Dikirim otomatis oleh CaBar (Catat Bayar)`,
      });
    },
  };
}

/**
 * Kanal aktif saat ini. Dibaca ulang setiap siklus karena Telegram bisa diatur
 * dari halaman Pengaturan tanpa restart.
 */
export async function resolveChannels(db: DB, config: AppConfig): Promise<Channel[]> {
  const channels: Channel[] = [];
  const telegram = await getTelegramConfig(db, config);
  if (telegram?.chatId) channels.push(telegramChannel({ botToken: telegram.botToken, chatId: telegram.chatId }));
  if (config.smtp) channels.push(emailChannel(config.smtp));
  return channels;
}
