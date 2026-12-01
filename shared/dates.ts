/**
 * Utilitas tanggal kalender.
 *
 * Semua tanggal domain (tanggal transaksi, jatuh tempo) disimpan sebagai string ISO
 * `YYYY-MM-DD` tanpa jam/zona waktu. Aritmetika dilakukan di UTC agar bebas efek DST.
 * "Hari ini" selalu dihitung dari zona waktu pengguna (lihat `todayInTimeZone`).
 */

export type IntervalUnit = 'day' | 'week' | 'month' | 'year';

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const MS_PER_DAY = 86_400_000;

export interface DateParts {
  y: number;
  m: number; // 1..12
  d: number; // 1..31
}

export function daysInMonth(y: number, m: number): number {
  // Hari ke-0 bulan berikutnya = hari terakhir bulan m (m berbasis 1).
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

export function isIsoDate(value: string): boolean {
  if (!ISO_DATE.test(value)) return false;
  const { y, m, d } = parseIsoDate(value);
  return m >= 1 && m <= 12 && d >= 1 && d <= daysInMonth(y, m);
}

export function parseIsoDate(value: string): DateParts {
  const [y, m, d] = value.split('-').map(Number);
  return { y, m, d };
}

export function formatIsoDate(y: number, m: number, d: number): string {
  return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

function toUtcMs(value: string): number {
  const { y, m, d } = parseIsoDate(value);
  return Date.UTC(y, m - 1, d);
}

/** Selisih hari kalender `to - from` (negatif bila `to` sebelum `from`). */
export function daysBetween(from: string, to: string): number {
  return Math.round((toUtcMs(to) - toUtcMs(from)) / MS_PER_DAY);
}

export function addDays(value: string, days: number): string {
  const dt = new Date(toUtcMs(value) + days * MS_PER_DAY);
  return formatIsoDate(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
}

/**
 * Tambah `months` bulan. Tanggal dipotong ke akhir bulan bila perlu.
 * `anchorDay` = tanggal "asli" jadwal; dipakai agar 31 Jan → 28 Feb → 31 Mar (tidak tertahan di 28).
 */
export function addMonths(value: string, months: number, anchorDay?: number): string {
  const { y, m, d } = parseIsoDate(value);
  const totalMonths = y * 12 + (m - 1) + months;
  const ny = Math.floor(totalMonths / 12);
  const nm = totalMonths - ny * 12 + 1;
  const day = Math.min(anchorDay ?? d, daysInMonth(ny, nm));
  return formatIsoDate(ny, nm, day);
}

/** Majukan tanggal satu siklus (`count` × `unit`). */
export function addInterval(value: string, unit: IntervalUnit, count: number, anchorDay?: number): string {
  switch (unit) {
    case 'day':
      return addDays(value, count);
    case 'week':
      return addDays(value, count * 7);
    case 'month':
      return addMonths(value, count, anchorDay);
    case 'year':
      return addMonths(value, count * 12, anchorDay);
  }
}

/** Mundurkan tanggal satu siklus. Dipakai untuk menghitung awal periode berjalan. */
export function subtractInterval(value: string, unit: IntervalUnit, count: number, anchorDay?: number): string {
  return addInterval(value, unit, -count, anchorDay);
}

/**
 * Saran jatuh tempo berikutnya untuk langganan yang dimulai `start`:
 * - mulai di masa depan → tanggal mulai itu sendiri (tagihan pertama),
 * - mulai hari ini/lampau → kelipatan siklus pertama yang > hari ini
 *   (asumsi pembayaran di tanggal mulai sudah dilakukan).
 */
export function suggestNextDueDate(start: string, unit: IntervalUnit, count: number, today: string): string {
  if (start > today) return start;
  const anchor = parseIsoDate(start).d;
  let next = start;
  for (let i = 0; next <= today && i < 10_000; i++) {
    next = addInterval(next, unit, count, anchor);
  }
  return next;
}

/** Tanggal hari ini (YYYY-MM-DD) pada zona waktu IANA tertentu, mis. "Asia/Jakarta". */
export function todayInTimeZone(timeZone: string, now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

/** Jam (0..23) saat ini pada zona waktu tertentu. */
export function hourInTimeZone(timeZone: string, now: Date = new Date()): number {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', hourCycle: 'h23' }).formatToParts(now);
  return Number(parts.find((p) => p.type === 'hour')?.value ?? 0);
}

export function isValidTimeZone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone });
    return true;
  } catch {
    return false;
  }
}

/** 'YYYY-MM' → rentang tanggal awal & akhir bulan. */
export function monthRange(month: string): { from: string; to: string } {
  const [y, m] = month.split('-').map(Number);
  return { from: formatIsoDate(y, m, 1), to: formatIsoDate(y, m, daysInMonth(y, m)) };
}

export function shiftMonth(month: string, delta: number): string {
  const [y, m] = month.split('-').map(Number);
  const shifted = addMonths(formatIsoDate(y, m, 1), delta);
  return shifted.slice(0, 7);
}

export function isMonth(value: string): boolean {
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(value);
}
