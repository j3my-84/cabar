/** Skema validasi input (Zod), dipakai server untuk validasi dan client untuk tipe form. */
import { z } from 'zod';
import { isIsoDate, isValidTimeZone } from './dates.ts';
import { CURRENCIES } from './money.ts';
import { RATE_SIDES, RATE_SOURCE_IDS } from './rates.ts';

const isoDate = z.string().refine(isIsoDate, { message: 'Tanggal harus berformat YYYY-MM-DD' });
const hexColor = z.string().regex(/^#[0-9a-fA-F]{6}$/, { message: 'Warna harus format hex, mis. #6366f1' });
const id = z.number().int().positive();
const name = (max: number) =>
  z.string().trim().min(1, { message: 'Nama wajib diisi' }).max(max, { message: `Maksimal ${max} karakter` });

export const accountInput = z.object({
  name: name(60),
  type: z.enum(['cash', 'bank', 'ewallet', 'credit_card', 'other']),
  initialBalance: z.number().int().default(0),
  color: hexColor.default('#6366f1'),
  archived: z.boolean().default(false),
});

export const categoryInput = z.object({
  name: name(40),
  type: z.enum(['income', 'expense']),
  color: hexColor.default('#64748b'),
  icon: z.string().max(40).default('tag'),
});

export const transactionInput = z
  .object({
    type: z.enum(['income', 'expense', 'transfer']),
    amount: z.number().int().positive({ message: 'Nominal harus lebih dari 0' }),
    date: isoDate,
    accountId: id,
    toAccountId: id.nullable().default(null),
    categoryId: id.nullable().default(null),
    note: z.string().trim().max(500).default(''),
  })
  .superRefine((v, ctx) => {
    if (v.type === 'transfer') {
      if (!v.toAccountId) {
        ctx.addIssue({ code: 'custom', path: ['toAccountId'], message: 'Pilih dompet tujuan' });
      } else if (v.toAccountId === v.accountId) {
        ctx.addIssue({ code: 'custom', path: ['toAccountId'], message: 'Dompet tujuan harus berbeda' });
      }
    }
  });

export const subscriptionInput = z.object({
  name: name(80),
  kind: z.enum(['subscription', 'bill']).default('subscription'),
  amount: z.number().int().nonnegative({ message: 'Nominal tidak boleh negatif' }),
  currency: z.enum(CURRENCIES).default('IDR'),
  intervalUnit: z.enum(['day', 'week', 'month', 'year']).default('month'),
  intervalCount: z.number().int().min(1).max(36).default(1),
  startDate: isoDate,
  nextDueDate: isoDate,
  categoryId: id.nullable().default(null),
  accountId: id.nullable().default(null),
  autoRenew: z.boolean().default(true),
  autoRecord: z.boolean().default(false),
  isTrial: z.boolean().default(false),
  remindDays: z
    .array(z.number().int().min(1).max(90))
    .max(6, { message: 'Maksimal 6 pengingat' })
    .default([7, 3, 1])
    .transform((days) => [...new Set(days)].sort((a, b) => b - a)),
  url: z.string().trim().max(300).default(''),
  note: z.string().trim().max(500).default(''),
  color: hexColor.default('#6366f1'),
  status: z.enum(['active', 'paused', 'cancelled']).default('active'),
});

export const payInput = z.object({
  /**
   * Jatuh tempo yang sedang dibayar (kunci idempotensi). Bila sudah tidak sama dengan
   * jatuh tempo saat ini (mis. tombol diklik dua kali), server menolak dengan 409.
   */
  dueDate: isoDate.optional(),
  /** Nominal aktual dalam mata uang dasar (sen). Default: nominal langganan setelah konversi. */
  amount: z.number().int().positive().optional(),
  date: isoDate.optional(),
  accountId: id.optional(),
  note: z.string().trim().max(500).optional(),
  /** false = hanya majukan jatuh tempo tanpa mencatat transaksi. */
  recordTransaction: z.boolean().default(true),
});

export const statusInput = z.object({
  status: z.enum(['active', 'paused', 'cancelled']),
});

export const settingsInput = z
  .object({
    baseCurrency: z.enum(CURRENCIES),
    timezone: z.string().refine(isValidTimeZone, { message: 'Zona waktu tidak dikenal' }),
    reminderHour: z.number().int().min(0).max(23),
    defaultRemindDays: z
      .array(z.number().int().min(1).max(90))
      .max(6)
      .transform((days) => [...new Set(days)].sort((a, b) => b - a)),
    exchangeRates: z.record(z.string().length(3), z.number().positive()),
    exchangeRatesAuto: z.boolean(),
    exchangeRateSource: z.enum(RATE_SOURCE_IDS, { message: 'Sumber kurs tidak dikenal' }),
    exchangeRateSide: z.enum(RATE_SIDES, { message: 'Jenis kurs harus jual, tengah, atau beli' }),
  })
  .partial();

export type AccountInput = z.input<typeof accountInput>;
export type CategoryInput = z.input<typeof categoryInput>;
export type TransactionInput = z.input<typeof transactionInput>;
export type SubscriptionInput = z.input<typeof subscriptionInput>;
export type PayInput = z.input<typeof payInput>;
export type SettingsInput = z.input<typeof settingsInput>;
