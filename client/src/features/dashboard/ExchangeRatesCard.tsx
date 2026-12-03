/**
 * Kartu "Kurs hari ini" di dashboard: USD, EUR, SGD, JPY dari referensi pilihan (BI, BCA, Mandiri, …).
 * Pilihan di sini hanya untuk tampilan (diingat per browser) dan TIDAK mengubah kurs konversi
 * langganan; tombol "Pakai untuk konversi" menyamakannya dengan Pengaturan bila diinginkan.
 */
import { useState } from 'react';
import { Link } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { RefreshCw, TriangleAlert } from 'lucide-react';
import { Button, Card, CardHeader, cn } from '../../components/ui.tsx';
import { RateReferencePicker } from '../../components/RateReferencePicker.tsx';
import { api, errorMessage, qs } from '../../lib/api.ts';
import { rateQuoteKey, useApiMutation, useRateQuote, useSettings } from '../../lib/queries.ts';
import { useToast } from '../../lib/toast.tsx';
import { formatDate, formatRate } from '../../../../shared/format.ts';
import { CURRENCY_NAMES, DASHBOARD_CURRENCIES, isRateSide, isRateSourceId, rateSourceLabel, sameRateRequest } from '../../../../shared/rates.ts';
import type { RateSide, RateSourceId } from '../../../../shared/rates.ts';
import type { RateQuote, Settings } from '../../../../shared/types.ts';

const STORAGE_KEY = 'cabar.dashboardRates';

interface RatePick {
  source: RateSourceId;
  side: RateSide;
}

function readPick(): RatePick | null {
  try {
    const v = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as Partial<RatePick> | null;
    return v && isRateSourceId(v.source) && isRateSide(v.side) ? { source: v.source, side: v.side } : null;
  } catch {
    return null;
  }
}

function writePick(pick: RatePick): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(pick));
  } catch {
    /* penyimpanan browser tidak tersedia: pilihan berlaku sampai halaman ditutup */
  }
}

const Notice = ({ children }: { children: React.ReactNode }) => (
  <p className="flex gap-2 rounded-lg bg-amber-50 px-3 py-2 text-amber-900 ring-1 ring-amber-200 ring-inset dark:bg-amber-950/40 dark:text-amber-200 dark:ring-amber-900">
    <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
    <span>{children}</span>
  </p>
);

export function ExchangeRatesCard({ className }: { className?: string }) {
  const { data: settings } = useSettings();
  const [picked, setPicked] = useState<RatePick | null>(readPick);
  const pick: RatePick | null =
    picked ?? (settings ? { source: settings.exchangeRateSource, side: settings.exchangeRateSide } : null);
  const { data: quote, error, isFetching, refetch } = useRateQuote(pick?.source, pick?.side);
  const qc = useQueryClient();
  const toast = useToast();
  const [refreshing, setRefreshing] = useState(false);

  const choose = (next: RatePick) => {
    setPicked(next);
    writePick(next);
  };

  const refresh = async () => {
    if (!pick) return;
    setRefreshing(true);
    try {
      const fresh = await api.get<RateQuote>(`/exchange-rates${qs({ source: pick.source, side: pick.side, refresh: 1 })}`);
      qc.setQueryData(rateQuoteKey(pick.source, pick.side), fresh);
      if (fresh.stale) toast.error('Sumber kurs sedang tidak bisa dihubungi; menampilkan data terakhir.');
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setRefreshing(false);
    }
  };

  const apply = useApiMutation(
    (p: RatePick) => api.put<Settings>('/settings', { exchangeRateSource: p.source, exchangeRateSide: p.side, exchangeRatesAuto: true }),
    { success: (s) => `Konversi langganan kini memakai ${rateSourceLabel(s.exchangeRateSource, s.exchangeRateSide)}` },
  );

  const base = quote?.base ?? settings?.baseCurrency ?? 'IDR';
  const currencies = DASHBOARD_CURRENCIES.filter((c) => c !== base);
  const info = quote?.info;
  const failed = !!error && !quote;
  const conversion = settings ? { source: settings.exchangeRateSource, side: settings.exchangeRateSide } : null;
  const usedForConversion = !!(settings?.exchangeRatesAuto && conversion && pick && sameRateRequest(conversion, pick));

  return (
    <Card className={className}>
      <CardHeader
        title="Kurs hari ini"
        description={`1 unit = … ${base}`}
        actions={
          pick && (
            <RateReferencePicker
              compact
              idPrefix="dash-rate"
              source={pick.source}
              side={pick.side}
              onSourceChange={(source) => choose({ ...pick, source })}
              onSideChange={(side) => choose({ ...pick, side })}
            />
          )
        }
      />

      <ul className="grid grid-cols-2 gap-3 px-5 pt-4 lg:grid-cols-4" aria-busy={isFetching}>
        {currencies.map((c) => {
          const value = quote?.rates[c];
          return (
            <li key={c} className="rounded-xl border border-stone-200 bg-stone-50/70 p-3 sm:p-4 dark:border-stone-800 dark:bg-stone-900/60">
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-sm font-semibold">{c}</span>
                <span className="truncate text-xs text-stone-500 dark:text-stone-400">{CURRENCY_NAMES[c]}</span>
              </div>
              {value ? (
                <p className={cn('mt-2 text-lg leading-tight font-semibold tracking-tight tabular-nums sm:text-xl', isFetching && 'opacity-60')}>
                  {formatRate(value, base)}
                </p>
              ) : failed ? (
                <p className="mt-2 text-lg font-semibold text-stone-400">—</p>
              ) : (
                <div className="mt-2 h-7 w-28 max-w-full animate-pulse rounded-md bg-stone-200 dark:bg-stone-800" aria-hidden />
              )}
              <p className="mt-0.5 text-xs text-stone-500 dark:text-stone-400">per 1 {c}</p>
            </li>
          );
        })}
      </ul>

      <div className="space-y-2 px-5 pt-3 pb-5 text-xs text-stone-500 dark:text-stone-400">
        {failed && (
          <p className="flex flex-wrap items-center gap-2 text-red-700 dark:text-red-300">
            {errorMessage(error)}
            <Button size="sm" variant="secondary" onClick={() => refetch()}>
              Coba lagi
            </Button>
          </p>
        )}
        {info?.fallbackReason && (
          <Notice>
            {rateSourceLabel(info.requested.source, info.requested.side)} belum bisa diambil. Sementara memakai {info.source}.
          </Notice>
        )}
        {quote?.stale && <Notice>Sumber kurs sedang tidak bisa dihubungi; yang tampil adalah data terakhir.</Notice>}

        {info && (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p>
              {info.source} · per {formatDate(info.date, 'long')}
              {info.detail && ` (${info.detail})`} · diambil{' '}
              {new Date(info.fetchedAt).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' })}
              {info.filled && ` · ${info.filled.currencies.join(', ')} dari ${info.filled.source}`}
            </p>
            <Button size="sm" variant="ghost" onClick={refresh} loading={refreshing} aria-label="Ambil ulang kurs dari sumber">
              <RefreshCw className="size-4" /> Perbarui
            </Button>
          </div>
        )}

        {settings && pick && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-stone-100 pt-2 dark:border-stone-800">
            <p>
              {usedForConversion
                ? 'Kurs ini juga dipakai untuk konversi langganan.'
                : settings.exchangeRatesAuto
                  ? `Konversi langganan memakai ${rateSourceLabel(settings.exchangeRateSource, settings.exchangeRateSide)}.`
                  : 'Konversi langganan memakai kurs manual.'}{' '}
              <Link to="/pengaturan" className="font-medium text-brand-600 hover:underline dark:text-brand-400">
                Pengaturan kurs
              </Link>
            </p>
            {!usedForConversion && (
              <Button size="sm" variant="secondary" onClick={() => apply.mutate(pick)} loading={apply.isPending}>
                Pakai untuk konversi
              </Button>
            )}
          </div>
        )}
      </div>
    </Card>
  );
}
