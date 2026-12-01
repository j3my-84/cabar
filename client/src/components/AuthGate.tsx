/**
 * Gerbang login. Bila server mewajibkan login (AUTH_USER/AUTH_PASSWORD diatur, atau di Vercel)
 * dan belum ada sesi, tampilkan halaman masuk alih-alih aplikasi.
 */
import { useEffect, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Eye, EyeOff, LockKeyhole, TriangleAlert } from 'lucide-react';
import { AUTH_REQUIRED_EVENT, api, errorMessage } from '../lib/api.ts';
import { useSession } from '../lib/queries.ts';
import { Button, Field, Input, LoadingBlock } from './ui.tsx';

function Screen({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh items-center justify-center bg-paper px-4 py-10 dark:bg-night">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex items-center justify-center gap-2.5">
          <img src="/favicon.svg" alt="" className="size-10" />
          <div className="leading-tight">
            <p className="text-lg font-bold tracking-tight">CaBar</p>
            <p className="text-xs text-stone-500 dark:text-stone-400">Catat Bayar</p>
          </div>
        </div>
        {children}
      </div>
    </div>
  );
}

function LoginForm({ onSuccess }: { onSuccess: () => void }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await api.post('/auth/login', { username, password });
      onSuccess();
    } catch (err) {
      setError(errorMessage(err));
      setLoading(false);
    }
  };

  return (
    <form onSubmit={submit} className="rounded-xl border border-stone-200 bg-white p-6 shadow-sm dark:border-stone-800 dark:bg-stone-900">
      <h1 className="flex items-center gap-2 text-lg font-semibold">
        <LockKeyhole className="size-5 text-brand-700 dark:text-brand-300" aria-hidden /> Masuk
      </h1>
      <p className="mt-1 text-sm text-stone-500 dark:text-stone-400">Data keuangan Anda dilindungi kata sandi.</p>
      <div className="mt-5 space-y-4">
        <Field label="Nama pengguna" htmlFor="login-user">
          <Input id="login-user" autoComplete="username" autoFocus value={username} onChange={(e) => setUsername(e.target.value)} />
        </Field>
        <Field label="Kata sandi" htmlFor="login-pass">
          <div className="relative">
            <Input
              id="login-pass"
              type={show ? 'text' : 'password'}
              autoComplete="current-password"
              className="pr-10"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            <button
              type="button"
              onClick={() => setShow((v) => !v)}
              className="absolute inset-y-0 right-0 flex w-10 items-center justify-center text-stone-400 hover:text-stone-600"
              aria-label={show ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}
            >
              {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
            </button>
          </div>
        </Field>
        {error && (
          <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-400/10 dark:text-red-300">
            {error}
          </p>
        )}
        <Button type="submit" className="w-full" loading={loading} disabled={!username || !password}>
          Masuk
        </Button>
      </div>
    </form>
  );
}

export function AuthGate({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const { data, isLoading, error, refetch } = useSession();

  useEffect(() => {
    const onAuthRequired = () => void qc.invalidateQueries({ queryKey: ['session'] });
    window.addEventListener(AUTH_REQUIRED_EVENT, onAuthRequired);
    return () => window.removeEventListener(AUTH_REQUIRED_EVENT, onAuthRequired);
  }, [qc]);

  if (isLoading) return <LoadingBlock label="Membuka CaBar…" />;

  if (error || !data) {
    return (
      <Screen>
        <div className="rounded-xl border border-stone-200 bg-white p-6 text-center dark:border-stone-800 dark:bg-stone-900">
          <p className="text-sm text-red-700 dark:text-red-300">{errorMessage(error)}</p>
          <Button variant="secondary" size="sm" className="mt-4" onClick={() => refetch()}>
            Coba lagi
          </Button>
        </div>
      </Screen>
    );
  }

  if (data.misconfigured) {
    return (
      <Screen>
        <div className="rounded-xl border border-amber-300 bg-amber-50 p-6 text-sm text-amber-900 dark:border-amber-500/40 dark:bg-amber-400/10 dark:text-amber-100">
          <p className="flex items-center gap-2 font-semibold">
            <TriangleAlert className="size-4" aria-hidden /> Login belum diatur
          </p>
          <p className="mt-2">
            Aplikasi ini terbuka di internet, jadi wajib dilindungi. Tambahkan environment variable <code>AUTH_USER</code> dan{' '}
            <code>AUTH_PASSWORD</code> di Vercel (Settings → Environment Variables), lalu deploy ulang.
          </p>
        </div>
      </Screen>
    );
  }

  if (data.required && !data.authenticated) {
    return (
      <Screen>
        <LoginForm onSuccess={() => void qc.invalidateQueries()} />
      </Screen>
    );
  }

  return <>{children}</>;
}

export async function logout(): Promise<void> {
  await api.post('/auth/logout');
  window.location.reload();
}
