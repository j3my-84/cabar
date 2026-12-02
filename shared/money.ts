/**
 * Utilitas uang. Semua nominal disimpan sebagai INTEGER dalam "sen" (1/100 unit mata uang)
 * agar bebas galat floating point: Rp 186.000 → 18_600_000, $20.00 → 2_000.
 */
import type { IntervalUnit } from './dates.ts';

export const CURRENCIES = ['IDR', 'USD', 'EUR', 'SGD', 'MYR', 'JPY', 'GBP', 'AUD'] as const;
export type Currency = (typeof CURRENCIES)[number];

/**
 * Kurs bawaan: 1 unit mata uang = n unit IDR. Diambil dari kurs referensi ECB per 1 Des 2026
 * (dicek silang dengan ExchangeRate-API & currency-api, selisih < 0,3%). Hanya dipakai sebelum
 * kurs otomatis pertama kali berhasil diambil, atau bila semua sumber kurs tidak bisa dihubungi.
 */
export const DEFAULT_RATES_TO_IDR: Record<Currency, number> = {
  IDR: 1,
  USD: 18_360.75,
  EUR: 20_026.07,
  SGD: 14_218.01,
  MYR: 4_442.44,
  JPY: 114.85,
  GBP: 23_970.97,
  AUD: 12_208.78,
};

/** Bulatkan kurs: 2 desimal untuk nilai ≥ 1, 6 angka penting untuk nilai kecil (mis. 1 IDR = 0,0000544 USD). */
export function roundRate(rate: number): number {
  return rate >= 1 ? Math.round(rate * 100) / 100 : Number(rate.toPrecision(6));
}

/**
 * Parse input kurs. Format Indonesia ("18.360,75", "0,0000545") atau titik desimal ("18360.75").
 * Titik dianggap pemisah ribuan hanya bila tiap kelompok tepat 3 digit ("18.360").
 */
export function parseRateInput(raw: string): number | null {
  let s = raw.trim().replace(/[^\d.,]/g, '');
  if (!s) return null;
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
  const value = Number(s);
  return Number.isFinite(value) && value > 0 ? value : null;
}

export function toCents(amount: number): number {
  return Math.round(amount * 100);
}

export function fromCents(cents: number): number {
  return cents / 100;
}

/**
 * Konversi nominal (sen) ke mata uang dasar.
 * `rates` = kurs relatif terhadap mata uang dasar: 1 `currency` = rates[currency] `base`.
 */
export function convertToBase(
  cents: number,
  currency: string,
  baseCurrency: string,
  rates: Record<string, number>,
): number {
  if (currency === baseCurrency) return cents;
  const rate = rates[currency];
  if (!rate || rate <= 0) return cents;
  return Math.round(cents * rate);
}

const CYCLES_PER_MONTH: Record<IntervalUnit, number> = {
  day: 365.25 / 12,
  week: 365.25 / 12 / 7,
  month: 1,
  year: 1 / 12,
};

/** Biaya setara per bulan untuk satu siklus tagihan. */
export function monthlyEquivalent(cents: number, unit: IntervalUnit, count: number): number {
  return Math.round((cents * CYCLES_PER_MONTH[unit]) / Math.max(1, count));
}

/**
 * Parse input nominal yang diketik pengguna. Menerima format Indonesia & internasional:
 * "150000", "150.000", "1.500.000,50", "19,99", "19.99", "Rp 25.000".
 * Mengembalikan sen, atau null bila tidak valid.
 */
export function parseMoneyInput(raw: string): number | null {
  let s = raw.replace(/[^\d.,-]/g, '');
  if (!s || s === '-' ) return null;
  const hasComma = s.includes(',');
  const dotCount = (s.match(/\./g) ?? []).length;
  if (hasComma) {
    // Koma = desimal, titik = pemisah ribuan (gaya Indonesia).
    s = s.replace(/\./g, '').replace(',', '.');
  } else if (dotCount === 1 && /\.\d{1,2}$/.test(s)) {
    // Satu titik dengan 1-2 digit di belakang → desimal (mis. 19.99).
  } else {
    s = s.replace(/\./g, '');
  }
  const value = Number(s);
  if (!Number.isFinite(value)) return null;
  return toCents(value);
}
