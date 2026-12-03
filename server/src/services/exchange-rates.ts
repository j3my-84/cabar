/**
 * Kurs otomatis dari referensi pilihan pengguna (BI, BCA, Mandiri, Kemenkeu, ECB, pasar global).
 * Bila sumber pilihan gagal, beralih ke ECB lalu ExchangeRate-API (dicatat di `fallbackReason`).
 * Mata uang yang tidak tersedia di sumber pilihan dilengkapi dari cadangan (dicatat di `filled`).
 * Bila semua gagal, kurs terakhir yang tersimpan tetap dipakai.
 */
import type { DB } from '../db/database.ts';
import { CURRENCIES, roundRate } from '../../../shared/money.ts';
import { rateSourceLabel, rateSourceMeta, sameRateRequest } from '../../../shared/rates.ts';
import type { RateSide, RateSourceId } from '../../../shared/rates.ts';
import type { ExchangeRatesInfo, RateQuote, Settings } from '../../../shared/types.ts';
import { getInternal, getSettings, saveFetchedRates, setInternal } from './settings.ts';
import { loadSource } from './rate-sources.ts';
import type { SourceQuote } from './rate-sources.ts';

export { setRatesFetch } from './rate-sources.ts';

/** Mode otomatis: kurs diambil ulang bila data terakhir lebih tua dari ini. */
export const RATES_MAX_AGE_MS = 12 * 3_600_000;
/** Bila sedang memakai cadangan, coba sumber pilihan lagi lebih cepat. */
export const RATES_FALLBACK_RETRY_MS = 3_600_000;
const BACKUPS: RateSourceId[] = ['ecb', 'market'];

const valid = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n > 0;

/** Kurs silang terhadap mata uang dasar: 1 c = idr[c] / idr[base] base. */
function crossRates(idr: Record<string, number>, base: string): { rates: Record<string, number>; missing: string[] } {
  const b = idr[base];
  if (!valid(b)) throw new Error(`tidak ada kurs ${base}`);
  const rates: Record<string, number> = {};
  const missing: string[] = [];
  for (const c of CURRENCIES) {
    if (c === base) continue;
    if (valid(idr[c])) rates[c] = roundRate(idr[c] / b);
    else missing.push(c);
  }
  return { rates, missing };
}

export interface RatesRequest {
  source: RateSourceId;
  side: RateSide;
}

/** Ambil kurs terbaru untuk semua mata uang yang didukung, relatif terhadap `base`. */
export async function fetchLatestRates(
  base: string,
  requested: RatesRequest,
  now: Date = new Date(),
): Promise<{ rates: Record<string, number>; info: ExchangeRatesInfo }> {
  const chain = [requested.source, ...BACKUPS.filter((b) => b !== requested.source)];
  // Satu permintaan per sumber, walau dipakai untuk melengkapi sekaligus sebagai cadangan.
  const cache = new Map<RateSourceId, Promise<SourceQuote>>();
  const load = (id: RateSourceId) => {
    if (!cache.has(id)) {
      const p = loadSource(id, requested.side);
      p.catch(() => {}); // ditangani saat di-await
      cache.set(id, p);
    }
    return cache.get(id)!;
  };
  const errors: string[] = [];

  for (const id of chain) {
    try {
      const quote = await load(id);
      const { rates, missing } = crossRates(quote.idr, base);
      let filled: ExchangeRatesInfo['filled'] = null;
      if (missing.length) {
        for (const backup of BACKUPS.filter((b) => b !== id)) {
          try {
            const extra = crossRates((await load(backup)).idr, base);
            if (missing.every((c) => c in extra.rates)) {
              for (const c of missing) rates[c] = extra.rates[c];
              filled = { currencies: missing, source: rateSourceLabel(backup, requested.side) };
              break;
            }
          } catch {
            /* coba cadangan berikutnya */
          }
        }
        if (!filled) throw new Error(`tidak ada kurs ${missing.join(', ')}`);
      }
      return {
        rates,
        info: {
          sourceId: id,
          source: rateSourceLabel(id, requested.side),
          sourceUrl: rateSourceMeta(id)?.url ?? '',
          date: quote.date,
          detail: quote.detail,
          fetchedAt: now.toISOString(),
          base,
          requested: { source: requested.source, side: requested.side },
          fallbackReason: id === requested.source ? null : (errors[0] ?? null),
          filled,
        },
      };
    } catch (err) {
      errors.push(`${rateSourceMeta(id)?.label ?? id}: ${(err as Error).message}`);
    }
  }
  throw new Error(`Semua sumber kurs gagal dihubungi (${errors.join('; ')})`);
}

/** Ambil & simpan kurs terbaru sekarang juga (tombol "Perbarui sekarang"). */
export async function refreshExchangeRates(db: DB, now: Date = new Date()): Promise<Settings> {
  const s = await getSettings(db);
  const { rates, info } = await fetchLatestRates(s.baseCurrency, { source: s.exchangeRateSource, side: s.exchangeRateSide }, now);
  await saveFetchedRates(db, rates, info);
  return getSettings(db);
}

export function ratesAreStale(settings: Settings, now: Date = new Date()): boolean {
  const info = settings.exchangeRatesInfo;
  if (!info || info.base !== settings.baseCurrency) return true;
  if (info.requested.source !== settings.exchangeRateSource) return true;
  if (rateSourceMeta(settings.exchangeRateSource)?.hasSides && info.requested.side !== settings.exchangeRateSide) return true;
  const age = now.getTime() - Date.parse(info.fetchedAt);
  return !(age >= 0 && age < (info.fallbackReason ? RATES_FALLBACK_RETRY_MS : RATES_MAX_AGE_MS));
}

/** Cache kurs per referensi untuk kartu dashboard: situs bank tidak dibuka di setiap kunjungan. */
const QUOTE_TTL_MS = 30 * 60_000;
const QUOTE_FALLBACK_TTL_MS = 10 * 60_000;
/** Sumber pilihan gagal: data aslinya yang lebih muda dari ini ditampilkan (stale) alih-alih cadangan. */
const QUOTE_KEEP_GENUINE_MS = 3 * 24 * 3_600_000;

interface CachedQuote {
  rates: Record<string, number>;
  info: ExchangeRatesInfo;
}

/**
 * Kurs dari referensi mana pun untuk ditampilkan, TANPA mengubah kurs konversi di pengaturan.
 * Bila referensinya sama dengan kurs konversi otomatis yang masih segar, angka itu yang dipakai
 * (dashboard = konversi). Selain itu diambil dari cache ≤ 30 menit atau langsung dari sumber.
 * Bila sumber gagal tetapi ada cache lama, cache itu dikembalikan dengan `stale: true`.
 */
export async function getRateQuote(
  db: DB,
  requested: RatesRequest,
  opts: { force?: boolean } = {},
  now: Date = new Date(),
): Promise<RateQuote> {
  const settings = await getSettings(db);
  const base = settings.baseCurrency;
  const current = settings.exchangeRatesInfo;
  if (
    !opts.force &&
    settings.exchangeRatesAuto &&
    current &&
    sameRateRequest(current.requested, requested) &&
    !ratesAreStale(settings, now)
  ) {
    return { base, rates: settings.exchangeRates, info: current, stale: false };
  }

  const side = rateSourceMeta(requested.source)?.hasSides ? requested.side : '-';
  const key = `rateQuote:${requested.source}:${side}:${base}`;
  const cached = await getInternal<CachedQuote>(db, key);
  if (cached && !opts.force) {
    const age = now.getTime() - Date.parse(cached.info.fetchedAt);
    if (age >= 0 && age < (cached.info.fallbackReason ? QUOTE_FALLBACK_TTL_MS : QUOTE_TTL_MS)) {
      return { base, ...cached, stale: false };
    }
  }
  // Data asli dari sumber pilihan yang belum terlalu lama lebih berguna daripada angka cadangan.
  const cachedGenuine =
    cached && !cached.info.fallbackReason && now.getTime() - Date.parse(cached.info.fetchedAt) < QUOTE_KEEP_GENUINE_MS ? cached : null;
  try {
    const fresh = await fetchLatestRates(base, requested, now);
    if (fresh.info.fallbackReason && cachedGenuine) return { base, ...cachedGenuine, stale: true };
    await setInternal(db, key, fresh satisfies CachedQuote);
    return { base, ...fresh, stale: false };
  } catch (err) {
    if (cached) return { base, ...cached, stale: true };
    throw err;
  }
}

/**
 * Mode otomatis: perbarui kurs bila sudah usang atau pilihan sumber berubah. Tidak pernah
 * melempar error — kegagalan hanya dicatat dan kurs lama tetap dipakai. True bila kurs diperbarui.
 */
export async function refreshExchangeRatesIfStale(db: DB, now: Date = new Date(), log: (msg: string) => void = () => {}): Promise<boolean> {
  try {
    const settings = await getSettings(db);
    if (!settings.exchangeRatesAuto || !ratesAreStale(settings, now)) return false;
    const info = (await refreshExchangeRates(db, now)).exchangeRatesInfo;
    log(`kurs diperbarui dari ${info?.source} (${info?.date})${info?.fallbackReason ? ` — cadangan karena ${info.fallbackReason}` : ''}`);
    return true;
  } catch (err) {
    log(`gagal memperbarui kurs: ${(err as Error).message}`);
    return false;
  }
}
