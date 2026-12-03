/** Format tampilan (locale id-ID). Dipakai server (teks notifikasi) dan client. */
import { daysBetween, parseIsoDate } from './dates.ts';
import type { IntervalUnit } from './dates.ts';

const moneyFormatters = new Map<string, Intl.NumberFormat>();

export function formatMoney(cents: number, currency = 'IDR', opts: { compact?: boolean; sign?: boolean } = {}): string {
  const value = cents / 100;
  const key = `${currency}|${opts.compact ? 'c' : 'f'}|${Number.isInteger(value) ? 'i' : 'd'}`;
  let fmt = moneyFormatters.get(key);
  if (!fmt) {
    fmt = new Intl.NumberFormat('id-ID', {
      style: 'currency',
      currency,
      notation: opts.compact ? 'compact' : 'standard',
      minimumFractionDigits: opts.compact || Number.isInteger(value) ? 0 : 2,
      maximumFractionDigits: opts.compact ? 1 : 2,
    });
    moneyFormatters.set(key, fmt);
  }
  const text = fmt.format(opts.sign ? Math.abs(value) : value);
  if (!opts.sign) return text;
  return value < 0 ? `−${text}` : `+${text}`;
}

/** Kurs: 2 desimal ("Rp18.408,00"); nilai < 1 memakai 4 angka penting ("US$0,00005446"). */
export function formatRate(value: number, currency: string): string {
  const opts: Intl.NumberFormatOptions =
    value < 1 ? { maximumSignificantDigits: 4 } : { minimumFractionDigits: 2, maximumFractionDigits: 2 };
  return new Intl.NumberFormat('id-ID', { style: 'currency', currency, ...opts }).format(value);
}

function toDate(iso: string): Date {
  const { y, m, d } = parseIsoDate(iso);
  return new Date(Date.UTC(y, m - 1, d));
}

const dateFormats = {
  long: new Intl.DateTimeFormat('id-ID', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }),
  medium: new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }),
  short: new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', timeZone: 'UTC' }),
  full: new Intl.DateTimeFormat('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }),
  month: new Intl.DateTimeFormat('id-ID', { month: 'long', year: 'numeric', timeZone: 'UTC' }),
  monthShort: new Intl.DateTimeFormat('id-ID', { month: 'short', timeZone: 'UTC' }),
};

export type DateStyle = keyof typeof dateFormats;

export function formatDate(iso: string, style: DateStyle = 'medium'): string {
  return dateFormats[style].format(toDate(iso));
}

/** 'YYYY-MM' → "Desember 2026" */
export function formatMonth(month: string, style: 'month' | 'monthShort' = 'month'): string {
  return dateFormats[style].format(toDate(`${month}-01`));
}

/** Teks relatif dari selisih hari: "Hari ini", "Besok", "3 hari lagi", "Lewat 2 hari". */
export function relativeDays(days: number): string {
  if (days === 0) return 'Hari ini';
  if (days === 1) return 'Besok';
  if (days === -1) return 'Kemarin';
  if (days > 1) return `${days} hari lagi`;
  return `Lewat ${-days} hari`;
}

export function relativeFromToday(today: string, iso: string): string {
  return relativeDays(daysBetween(today, iso));
}

const UNIT_LABEL: Record<IntervalUnit, string> = { day: 'hari', week: 'minggu', month: 'bulan', year: 'tahun' };

/** "bulan", "3 bulan", "tahun" */
export function formatCycle(unit: IntervalUnit, count: number): string {
  return count === 1 ? UNIT_LABEL[unit] : `${count} ${UNIT_LABEL[unit]}`;
}

export function unitLabel(unit: IntervalUnit): string {
  return UNIT_LABEL[unit];
}
