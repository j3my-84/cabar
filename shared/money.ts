/**
 * Utilitas uang. Semua nominal disimpan sebagai INTEGER dalam "sen" (1/100 unit mata uang)
 * agar bebas galat floating point: Rp 186.000 → 18_600_000, $20.00 → 2_000.
 */
import type { IntervalUnit } from './dates.ts';

export const CURRENCIES = ['IDR', 'USD', 'EUR', 'SGD', 'MYR', 'JPY', 'GBP', 'AUD'] as const;
export type Currency = (typeof CURRENCIES)[number];

/** Kurs bawaan (perkiraan, bisa diubah di Pengaturan): 1 unit mata uang = n unit IDR. */
export const DEFAULT_RATES_TO_IDR: Record<Currency, number> = {
  IDR: 1,
  USD: 16_500,
  EUR: 18_000,
  SGD: 12_500,
  MYR: 3_700,
  JPY: 110,
  GBP: 21_000,
  AUD: 10_800,
};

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
