/**
 * Panduan menghubungkan Telegram dalam 4 langkah, langsung di aplikasi:
 * 1. buat bot di @BotFather, 2. tempel token, 3. kirim pesan ke bot lalu deteksi chat, 4. kirim uji.
 */
import { useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { Check, ExternalLink, Eye, EyeOff, Send, Unplug } from 'lucide-react';
import { Badge, Button, Card, CardHeader, Input, buttonClass, cn } from '../../components/ui.tsx';
import { api } from '../../lib/api.ts';
import { useApiMutation, useReminderStatus, useTelegram } from '../../lib/queries.ts';
import type { TelegramStatus } from '../../../../shared/types.ts';

function Step({
  n,
  title,
  done,
  disabled,
  children,
}: {
  n: number;
  title: string;
  done: boolean;
  disabled?: boolean;
  children: ReactNode;
}) {
  return (
    <li className={cn('relative flex gap-4 pb-6 last:pb-0', disabled && 'opacity-50')}>
      {/* garis penghubung antar langkah */}
      <span className="absolute top-8 bottom-0 left-[15px] w-px bg-stone-200 last:hidden dark:bg-stone-800" aria-hidden />
      <span
        className={cn(
          'relative z-10 flex size-8 shrink-0 items-center justify-center rounded-full text-sm font-semibold',
          done
            ? 'bg-brand-700 text-white'
            : 'bg-white text-stone-600 ring-1 ring-stone-300 dark:bg-stone-900 dark:text-stone-300 dark:ring-stone-700',
        )}
        aria-hidden
      >
        {done ? <Check className="size-4" /> : n}
      </span>
      <div className="min-w-0 flex-1 pt-1">
        <h3 className="font-medium">
          <span className="sr-only">Langkah {n}: </span>
          {title}
          {done && <span className="sr-only"> (selesai)</span>}
        </h3>
        <div className="mt-1.5 space-y-3 text-sm text-stone-600 dark:text-stone-300">{children}</div>
      </div>
    </li>
  );
}

function Code({ children }: { children: ReactNode }) {
  return <code className="rounded bg-stone-100 px-1.5 py-0.5 font-mono text-[0.85em] text-stone-800 dark:bg-stone-800 dark:text-stone-200">{children}</code>;
}

export function TelegramSetup() {
  const { data: tg } = useTelegram();
  const { data: reminder } = useReminderStatus();
  const [token, setToken] = useState('');
  const [showToken, setShowToken] = useState(false);
  const [detectMiss, setDetectMiss] = useState(false);

  const saveToken = useApiMutation((botToken: string) => api.put<TelegramStatus>('/telegram/token', { botToken }), {
    success: (s) => `Token benar. Terhubung ke @${s.botUsername}.`,
    onSuccess: () => setToken(''),
  });
  const detect = useApiMutation(() => api.post<TelegramStatus & { found: boolean }>('/telegram/detect-chat'), {
    success: (s) => (s.found ? `Chat ditemukan: ${s.chatName}` : 'Belum ada pesan masuk ke bot.'),
    onSuccess: (s) => setDetectMiss(!s.found),
  });
  const sendTest = useApiMutation(() => api.post('/telegram/test'), { success: 'Pesan uji terkirim. Cek aplikasi Telegram Anda.' });
  const disconnect = useApiMutation(() => api.del('/telegram'), { success: 'Telegram diputuskan' });

  if (!tg) return null;
  const botLink = tg.botUsername ? `https://t.me/${tg.botUsername}` : null;
  const schedule =
    reminder?.mode === 'cron'
      ? 'Pengingat dikirim otomatis setiap pagi (sekitar pukul 08.00 WIB) dan saat Anda membuka CaBar.'
      : 'Pengingat dikirim otomatis setelah jam pengingat di pengaturan Umum.';

  const onSaveToken = (e: FormEvent) => {
    e.preventDefault();
    if (token.trim()) saveToken.mutate(token.trim());
  };

  return (
    <Card>
      <CardHeader
        title="Notifikasi Telegram"
        description="Terima pengingat jatuh tempo di HP walau CaBar tidak dibuka. Sekitar 3 menit."
        actions={tg.ready ? <Badge tone="emerald">Terhubung</Badge> : <Badge>Belum terhubung</Badge>}
      />

      {tg.source === 'env' ? (
        <div className="space-y-3 p-5 text-sm">
          <p className="text-stone-600 dark:text-stone-300">
            Telegram diatur lewat environment variable <Code>TELEGRAM_BOT_TOKEN</Code> dan <Code>TELEGRAM_CHAT_ID</Code>. Ubah nilainya di
            server/Vercel bila perlu.
          </p>
          <Button variant="secondary" onClick={() => sendTest.mutate(undefined)} loading={sendTest.isPending}>
            <Send className="size-4" /> Kirim pesan uji
          </Button>
        </div>
      ) : (
        <ol className="p-5">
          <Step n={1} title="Buat bot di Telegram" done={tg.hasToken}>
            <ol className="list-decimal space-y-1 pl-5">
              <li>
                Buka <strong>@BotFather</strong> (akun resmi Telegram untuk membuat bot, bertanda centang biru).
              </li>
              <li>
                Tekan <strong>Start</strong>, lalu kirim <Code>/newbot</Code>.
              </li>
              <li>
                Ketik <strong>nama bot</strong>, bebas. Contoh: <em>Pengingat Bayar</em>.
              </li>
              <li>
                Ketik <strong>username bot</strong>, harus diakhiri <Code>bot</Code>. Contoh: <em>bayar_jemy_bot</em>.
              </li>
              <li>
                BotFather membalas dengan <strong>token</strong> seperti <Code>123456789:AAH…</Code>. Salin token itu.
              </li>
            </ol>
            <a href="https://t.me/BotFather" target="_blank" rel="noopener noreferrer" className={buttonClass('secondary', 'sm')}>
              Buka @BotFather <ExternalLink className="size-3.5" />
            </a>
          </Step>

          <Step n={2} title="Tempel token bot di sini" done={tg.hasToken}>
            {tg.hasToken && (
              <p>
                Tersambung ke bot <strong>@{tg.botUsername}</strong>. Tempel token baru di bawah hanya bila ingin mengganti bot.
              </p>
            )}
            <form onSubmit={onSaveToken} className="flex flex-col gap-2 sm:flex-row">
              <div className="relative flex-1">
                <Input
                  aria-label="Token bot Telegram"
                  type={showToken ? 'text' : 'password'}
                  autoComplete="off"
                  spellCheck={false}
                  placeholder="123456789:AAH..."
                  className="pr-10 font-mono"
                  value={token}
                  onChange={(e) => setToken(e.target.value)}
                />
                <button
                  type="button"
                  onClick={() => setShowToken((v) => !v)}
                  className="absolute inset-y-0 right-0 flex w-10 items-center justify-center text-stone-400 hover:text-stone-600"
                  aria-label={showToken ? 'Sembunyikan token' : 'Tampilkan token'}
                >
                  {showToken ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                </button>
              </div>
              <Button type="submit" loading={saveToken.isPending} disabled={!token.trim()}>
                Simpan & periksa
              </Button>
            </form>
            <p className="text-xs text-stone-500 dark:text-stone-400">
              Token disimpan di database Anda dan tidak pernah ditampilkan lagi. Jangan bagikan token ke siapa pun.
            </p>
          </Step>

          <Step n={3} title="Kirim pesan ke bot Anda" done={tg.ready} disabled={!tg.hasToken}>
            <p>
              Buka bot Anda, tekan <strong>Start</strong> (atau kirim pesan apa saja, mis. <em>halo</em>), lalu kembali ke sini dan tekan{' '}
              <strong>Deteksi chat saya</strong>.
            </p>
            <div className="flex flex-wrap gap-2">
              {botLink && (
                <a href={botLink} target="_blank" rel="noopener noreferrer" className={buttonClass('secondary', 'sm')}>
                  Buka @{tg.botUsername} <ExternalLink className="size-3.5" />
                </a>
              )}
              <Button size="sm" onClick={() => detect.mutate(undefined)} loading={detect.isPending} disabled={!tg.hasToken}>
                Deteksi chat saya
              </Button>
            </div>
            {tg.chatId && (
              <p className="text-brand-800 dark:text-brand-300">
                Chat tujuan: <strong>{tg.chatName}</strong> <span className="text-stone-500">(id {tg.chatId})</span>
              </p>
            )}
            {detectMiss && !tg.chatId && (
              <p className="rounded-lg bg-amber-50 px-3 py-2 text-amber-900 dark:bg-amber-400/10 dark:text-amber-100">
                Belum ada pesan masuk. Pastikan Anda membuka bot yang benar (@{tg.botUsername}), menekan <strong>Start</strong>, lalu coba lagi.
              </p>
            )}
          </Step>

          <Step n={4} title="Kirim pesan uji" done={false} disabled={!tg.ready}>
            <p>Pastikan pesan uji muncul di Telegram Anda.</p>
            <Button size="sm" variant="secondary" onClick={() => sendTest.mutate(undefined)} loading={sendTest.isPending} disabled={!tg.ready}>
              <Send className="size-4" /> Kirim pesan uji
            </Button>
            {tg.ready && <p className="text-xs text-stone-500 dark:text-stone-400">{schedule}</p>}
          </Step>
        </ol>
      )}

      {tg.source === 'app' && tg.hasToken && (
        <div className="border-t border-stone-200 px-5 py-3 dark:border-stone-800">
          <Button
            variant="dangerGhost"
            size="sm"
            loading={disconnect.isPending}
            onClick={() => {
              if (confirm('Putuskan Telegram? Pengingat tidak akan dikirim ke Telegram lagi.')) disconnect.mutate(undefined);
            }}
          >
            <Unplug className="size-4" /> Putuskan Telegram
          </Button>
        </div>
      )}
    </Card>
  );
}
