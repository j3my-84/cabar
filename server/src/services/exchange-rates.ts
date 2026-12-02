/**
 * Kurs otomatis dari sumber publik gratis (tanpa API key), dicoba berurutan:
 * 1. Frankfurter — kurs referensi harian Bank Sentral Eropa (ECB), terbit ±16.00 CET tiap hari kerja.
 * 2. ExchangeRate-API (open access) — kurs pasar harian, dipakai bila sumber 1 gagal.
 * Bila semua gagal, kurs terakhir yang tersimpan tetap dipakai.
 */
import type { DB } from '../db/database.ts';
import { CURRENCIES, roundRate } from '../../../shared/money.ts';
import type { ExchangeRatesInfo, Settings } from '../../../shared/types.ts';
import { getSettings, saveFetchedRates } from './settings.ts';

let fetchImpl: typeof fetch = (...args) => fetch(...args);
/** Untuk test: ganti fetch ke penyedia kurs dengan tiruan. */
export function setRatesFetch(impl: typeof fetch): void {
  fetchImpl = impl;
}

const TIMEOUT_MS = 8_000;
/** Mode otomatis: kurs diambil ulang bila data terakhir lebih tua dari ini. */
export const RATES_MAX_AGE_MS = 12 * 3_600_000;

/** Tabel kurs dari satu sumber: 1 unit `anchor` = rates[c] unit c. */
interface Quote {
  anchor: string;
  rates: Record<string, number>;
  date: string;
}

interface Provider {
  source: string;
  sourceUrl: string;
  load(): Promise<Quote>;
}

async function getJson<T>(url: string): Promise<T> {
  const res = await fetchImpl(url, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as T;
}

const PROVIDERS: Provider[] = [
  {
    source: 'Kurs referensi ECB (via Frankfurter)',
    sourceUrl: 'https://www.ecb.europa.eu/stats/policy_and_exchange_rates/euro_reference_exchange_rates/html/index.en.html',
    async load() {
      // Basis EUR = data asli ECB, jadi kurs silang tidak kehilangan presisi.
      const data = await getJson<{ date?: string; rates?: Record<string, number> }>('https://api.frankfurter.dev/v1/latest?base=EUR');
      if (!data.rates || !data.date) throw new Error('respons tidak dikenali');
      return { anchor: 'EUR', rates: { ...data.rates, EUR: 1 }, date: data.date };
    },
  },
  {
    source: 'ExchangeRate-API',
    sourceUrl: 'https://www.exchangerate-api.com',
    async load() {
      const data = await getJson<{ result?: string; time_last_update_unix?: number; rates?: Record<string, number> }>(
        'https://open.er-api.com/v6/latest/USD',
      );
      if (data.result !== 'success' || !data.rates || !data.time_last_update_unix) throw new Error('respons tidak dikenali');
      return { anchor: 'USD', rates: data.rates, date: new Date(data.time_last_update_unix * 1000).toISOString().slice(0, 10) };
    },
  },
];

const valid = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n > 0;

/** Kurs silang terhadap mata uang dasar: 1 c = (rates[base] / rates[c]) base. */
function crossRates(quote: Quote, base: string): Record<string, number> {
  const { rates } = quote;
  if (!valid(rates[base])) throw new Error(`tidak ada kurs ${base}`);
  const out: Record<string, number> = {};
  for (const c of CURRENCIES) {
    if (c === base) continue;
    if (!valid(rates[c])) throw new Error(`tidak ada kurs ${c}`);
    out[c] = roundRate(rates[base] / rates[c]);
  }
  return out;
}

/** Ambil kurs terbaru untuk semua mata uang yang didukung, relatif terhadap `base`. */
export async function fetchLatestRates(
  base: string,
  now: Date = new Date(),
): Promise<{ rates: Record<string, number>; info: ExchangeRatesInfo }> {
  const errors: string[] = [];
  for (const p of PROVIDERS) {
    try {
      const quote = await p.load();
      return {
        rates: crossRates(quote, base),
        info: { source: p.source, sourceUrl: p.sourceUrl, date: quote.date, fetchedAt: now.toISOString(), base },
      };
    } catch (err) {
      errors.push(`${p.source}: ${(err as Error).message}`);
    }
  }
  throw new Error(`Semua sumber kurs gagal dihubungi (${errors.join('; ')})`);
}

/** Ambil & simpan kurs terbaru sekarang juga (tombol "Perbarui sekarang"). */
export async function refreshExchangeRates(db: DB, now: Date = new Date()): Promise<Settings> {
  const { baseCurrency } = await getSettings(db);
  const { rates, info } = await fetchLatestRates(baseCurrency, now);
  await saveFetchedRates(db, rates, info);
  return getSettings(db);
}

export function ratesAreStale(settings: Settings, now: Date = new Date()): boolean {
  const info = settings.exchangeRatesInfo;
  if (!info || info.base !== settings.baseCurrency) return true;
  const age = now.getTime() - Date.parse(info.fetchedAt);
  return !(age >= 0 && age < RATES_MAX_AGE_MS);
}

/**
 * Mode otomatis: perbarui kurs bila sudah usang. Tidak pernah melempar error —
 * kegagalan hanya dicatat dan kurs lama tetap dipakai. Mengembalikan true bila kurs diperbarui.
 */
export async function refreshExchangeRatesIfStale(db: DB, now: Date = new Date(), log: (msg: string) => void = () => {}): Promise<boolean> {
  try {
    const settings = await getSettings(db);
    if (!settings.exchangeRatesAuto || !ratesAreStale(settings, now)) return false;
    const updated = await refreshExchangeRates(db, now);
    log(`kurs diperbarui dari ${updated.exchangeRatesInfo?.source} (${updated.exchangeRatesInfo?.date})`);
    return true;
  } catch (err) {
    log(`gagal memperbarui kurs: ${(err as Error).message}`);
    return false;
  }
}
