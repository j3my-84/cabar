/**
 * Pengambil data kurs per sumber. Setiap sumber menghasilkan tabel "1 unit mata uang = n IDR".
 *
 * - ECB (Frankfurter) & ExchangeRate-API: API JSON publik tanpa key.
 * - Bank Indonesia, BCA, Mandiri, Kemenkeu: dibaca dari halaman kurs resmi masing-masing
 *   (tidak ada API publik). Bila tata letak halaman berubah, parser melempar error dan
 *   pemanggil beralih ke sumber cadangan.
 */
import { parseRateInput } from '../../../shared/money.ts';
import type { RateSide, RateSourceId } from '../../../shared/rates.ts';

let fetchImpl: typeof fetch = (...args) => fetch(...args);
/** Untuk test: ganti fetch ke penyedia kurs dengan tiruan. */
export function setRatesFetch(impl: typeof fetch): void {
  fetchImpl = impl;
}

/** Fungsi Vercel dibatasi 30 detik; sumber pilihan + dua cadangan tetap muat. */
const HTML_TIMEOUT_MS = 10_000;
const JSON_TIMEOUT_MS = 6_000;
const BROWSER_HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36',
  Accept: 'text/html,application/xhtml+xml',
  'Accept-Language': 'id-ID,id;q=0.9,en;q=0.8',
};

export interface SourceQuote {
  /** 1 unit mata uang = idr[c] IDR. Selalu berisi IDR = 1. */
  idr: Record<string, number>;
  /** Tanggal kurs (YYYY-MM-DD). */
  date: string;
  detail: string | null;
}

async function getText(url: string): Promise<string> {
  const res = await fetchImpl(url, { headers: BROWSER_HEADERS, signal: AbortSignal.timeout(HTML_TIMEOUT_MS) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.text();
}

async function getJson<T>(url: string): Promise<T> {
  const res = await fetchImpl(url, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(JSON_TIMEOUT_MS) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as T;
}

// ── Utilitas parsing ─────────────────────────────────────

const MONTHS: Record<string, number> = {
  jan: 1, januari: 1, feb: 2, februari: 2, mar: 3, maret: 3, apr: 4, april: 4, mei: 5, may: 5,
  jun: 6, juni: 6, jul: 7, juli: 7, agu: 8, agt: 8, agustus: 8, aug: 8, sep: 9, september: 9,
  okt: 10, oktober: 10, oct: 10, nov: 11, november: 11, des: 12, desember: 12, dec: 12,
};

const iso = (y: number, m: number, d: number) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;

/** "02 Desember 2026" → "2026-12-02". */
export function parseIdDate(text: string): string | null {
  const m = text.match(/(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})/);
  const month = m && MONTHS[m[2].toLowerCase()];
  return m && month ? iso(Number(m[3]), month, Number(m[1])) : null;
}

/** "02/12/26" → "2026-12-02". */
function parseShortDate(text: string): string | null {
  const m = text.match(/(\d{1,2})\/(\d{1,2})\/(\d{2,4})/);
  if (!m) return null;
  const year = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
  return iso(year, Number(m[2]), Number(m[1]));
}

const clean = (html: string) => html.replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();

function pickSide(buy: number | null, sell: number | null, side: RateSide): number | null {
  if (side === 'buy') return buy;
  if (side === 'sell') return sell;
  return buy && sell ? (buy + sell) / 2 : null;
}

function requireRates(idr: Record<string, number>, source: string): Record<string, number> {
  // IDR + minimal USD dan beberapa lainnya; kurang dari itu berarti tata letak halaman berubah.
  if (!idr.USD || Object.keys(idr).length < 4) throw new Error(`format halaman ${source} tidak dikenali`);
  return idr;
}

const today = () => new Date().toISOString().slice(0, 10);

// ── Parser per sumber (diekspor untuk unit test) ──────────

const BCA_VARIANT = { 'bca-erate': 'eRate', 'bca-tt': 'TTCounter', 'bca-notes': 'BankNotes' } as const;

export function parseBca(html: string, variant: 'eRate' | 'TTCounter' | 'BankNotes', side: RateSide): SourceQuote {
  const idr: Record<string, number> = { IDR: 1 };
  for (const row of html.matchAll(/<tr[^>]*\bcode="([A-Z]{3})"[^>]*>([\s\S]*?)<\/tr>/g)) {
    const cell = (kind: 'buy' | 'sell') => {
      const m = row[2].match(new RegExp(`rate-type="${variant}-${kind}"[^>]*>\\s*<p>\\s*([^<]*?)\\s*</p>`));
      return m ? parseRateInput(m[1]) : null;
    };
    const value = pickSide(cell('buy'), cell('sell'), side);
    if (value) idr[row[1]] = value;
  }
  const stamp = html.match(/Terakhir diperbarui pada\s*<\/span>\s*<span>\s*([^<]+?)\s*<\/span>/);
  return {
    idr: requireRates(idr, 'BCA'),
    date: (stamp && parseIdDate(stamp[1])) || today(),
    detail: stamp ? `diperbarui ${stamp[1].trim()} WIB` : null,
  };
}

const MANDIRI_VARIANT = { 'mandiri-special': 0, 'mandiri-tt': 1, 'mandiri-notes': 2 } as const;

export function parseMandiri(html: string, variant: 0 | 1 | 2, side: RateSide): SourceQuote {
  const start = html.indexOf('table-kurs');
  if (start < 0) throw new Error('format halaman Mandiri tidak dikenali');
  const table = html.slice(start, html.indexOf('</table>', start));
  const stamps = [...table.matchAll(/<th[^>]*>([\s\S]*?)<\/th>/g)]
    .map((m) => clean(m[1]))
    .filter((t) => /\d{1,2}\/\d{1,2}\/\d{2}/.test(t));
  const idr: Record<string, number> = { IDR: 1 };
  for (const row of table.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)) {
    const cells = [...row[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((m) => clean(m[1]));
    if (cells.length < 7 || !/^[A-Z]{3}$/.test(cells[0])) continue;
    const value = pickSide(parseRateInput(cells[1 + variant * 2]), parseRateInput(cells[2 + variant * 2]), side);
    if (value) idr[cells[0]] = value;
  }
  const stamp = stamps[variant] ?? null; // mis. "Special Rate* 02/12/26 - 09:22 WIB"
  const when = stamp?.match(/\d{1,2}\/\d{1,2}\/\d{2,4}\s*-\s*\d{1,2}:\d{2}\s*WIB/)?.[0] ?? null;
  return {
    idr: requireRates(idr, 'Mandiri'),
    date: (stamp && parseShortDate(stamp)) || today(),
    detail: when ? `diperbarui ${when}` : null,
  };
}

interface BiRow {
  mataUang: string;
  qty: number;
  beli: number;
  jual: number;
}

export function parseBi(html: string, side: RateSide): SourceQuote {
  const json = html.match(/renderHighchart\((\[[\s\S]*?\])\s*[,)]/);
  if (!json) throw new Error('format halaman Bank Indonesia tidak dikenali');
  const idr: Record<string, number> = { IDR: 1 };
  for (const r of JSON.parse(json[1]) as BiRow[]) {
    const qty = r.qty > 0 ? r.qty : 1; // JPY dikutip per 100
    const value = pickSide(r.beli > 0 ? r.beli / qty : null, r.jual > 0 ? r.jual / qty : null, side);
    if (value) idr[String(r.mataUang).trim()] = value;
  }
  const stamp = html.match(/Update Terakhir[\s\S]{0,120}?(\d{1,2}\s+[A-Za-z]+\s+\d{4})/);
  return {
    idr: requireRates(idr, 'Bank Indonesia'),
    date: (stamp && parseIdDate(stamp[1])) || today(),
    detail: stamp ? `update terakhir ${stamp[1]}` : null,
  };
}

export function parseKemenkeu(html: string): SourceQuote {
  const idr: Record<string, number> = { IDR: 1 };
  const re = /visible-xs-inline["']\s*>\s*([A-Z]{3})\s*<\/span>[\s\S]*?<div class=["']m-l-5["']\s*>\s*([\d.,]+)\s*<\/div>/g;
  for (const m of html.matchAll(re)) {
    let value = parseRateInput(m[2]);
    if (value && m[1] === 'JPY') value /= 100; // KMK mengutip JPY per 100 yen
    if (value) idr[m[1]] = value;
  }
  const period = html.match(/Tanggal berlaku:\s*([^<]+?)\s*-\s*([^<]+?)\s*</);
  const kmk = html.match(/KMK Nomor\s*([^<]+?)\s*</);
  return {
    idr: requireRates(idr, 'Kemenkeu'),
    date: (period && parseIdDate(period[1])) || today(),
    detail: period ? `berlaku ${period[1].trim()} – ${period[2].trim()}${kmk ? ` (KMK ${kmk[1].trim()})` : ''}` : null,
  };
}

/** Tabel berbasis jangkar (1 anchor = rates[c] c) → 1 c = n IDR. */
function anchoredToIdr(rates: Record<string, number>): Record<string, number> {
  const idr: Record<string, number> = { IDR: 1 };
  if (!(rates.IDR > 0)) throw new Error('tidak ada kurs IDR');
  for (const [c, v] of Object.entries(rates)) if (v > 0) idr[c] = rates.IDR / v;
  idr.IDR = 1;
  return idr;
}

// ── Pengambil per sumber ─────────────────────────────────

export async function loadSource(id: RateSourceId, side: RateSide): Promise<SourceQuote> {
  switch (id) {
    case 'ecb': {
      // Basis EUR = data asli ECB, jadi kurs silang tidak kehilangan presisi.
      const data = await getJson<{ date?: string; rates?: Record<string, number> }>('https://api.frankfurter.dev/v1/latest?base=EUR');
      if (!data.rates || !data.date) throw new Error('respons tidak dikenali');
      return { idr: anchoredToIdr({ ...data.rates, EUR: 1 }), date: data.date, detail: 'kurs referensi ECB, terbit ±16.00 CET hari kerja' };
    }
    case 'market': {
      const data = await getJson<{ result?: string; time_last_update_unix?: number; rates?: Record<string, number> }>(
        'https://open.er-api.com/v6/latest/USD',
      );
      if (data.result !== 'success' || !data.rates || !data.time_last_update_unix) throw new Error('respons tidak dikenali');
      return {
        idr: anchoredToIdr(data.rates),
        date: new Date(data.time_last_update_unix * 1000).toISOString().slice(0, 10),
        detail: null,
      };
    }
    case 'bi':
      return parseBi(await getText('https://www.bi.go.id/id/statistik/informasi-kurs/transaksi-bi/default.aspx'), side);
    case 'bca-erate':
    case 'bca-tt':
    case 'bca-notes':
      return parseBca(await getText('https://www.bca.co.id/id/informasi/kurs'), BCA_VARIANT[id], side);
    case 'mandiri-special':
    case 'mandiri-tt':
    case 'mandiri-notes':
      return parseMandiri(await getText('https://www.bankmandiri.co.id/kurs'), MANDIRI_VARIANT[id], side);
    case 'kemenkeu':
      return parseKemenkeu(await getText('https://fiskal.kemenkeu.go.id/informasi-publik/kurs-pajak'));
  }
}
