/** Tipe DTO yang dipertukarkan antara API dan client. Nominal dalam sen, tanggal 'YYYY-MM-DD'. */
import type { IntervalUnit } from './dates.ts';

export type AccountType = 'cash' | 'bank' | 'ewallet' | 'credit_card' | 'other';
export type CategoryType = 'income' | 'expense';
export type TransactionType = 'income' | 'expense' | 'transfer';
export type SubscriptionKind = 'subscription' | 'bill';
export type SubscriptionStatus = 'active' | 'paused' | 'cancelled';
export type SubscriptionDisplayStatus = 'active' | 'due_soon' | 'due_today' | 'overdue' | 'paused' | 'cancelled';
export type NotificationType = 'upcoming' | 'due' | 'overdue' | 'auto_recorded' | 'system';

export interface Account {
  id: number;
  name: string;
  type: AccountType;
  initialBalance: number;
  color: string;
  archived: boolean;
  balance: number;
  transactionCount: number;
  createdAt: string;
}

export interface Category {
  id: number;
  name: string;
  type: CategoryType;
  color: string;
  icon: string;
  transactionCount: number;
}

export interface Transaction {
  id: number;
  type: TransactionType;
  amount: number;
  date: string;
  accountId: number;
  accountName: string;
  toAccountId: number | null;
  toAccountName: string | null;
  categoryId: number | null;
  categoryName: string | null;
  categoryColor: string | null;
  subscriptionId: number | null;
  subscriptionName: string | null;
  note: string;
  createdAt: string;
}

export interface TransactionList {
  items: Transaction[];
  total: number;
  summary: { income: number; expense: number };
}

export interface Subscription {
  id: number;
  name: string;
  kind: SubscriptionKind;
  amount: number;
  currency: string;
  intervalUnit: IntervalUnit;
  intervalCount: number;
  anchorDay: number;
  startDate: string;
  nextDueDate: string;
  categoryId: number | null;
  categoryName: string | null;
  accountId: number | null;
  accountName: string | null;
  autoRenew: boolean;
  autoRecord: boolean;
  isTrial: boolean;
  remindDays: number[];
  url: string;
  note: string;
  color: string;
  status: SubscriptionStatus;
  createdAt: string;
  updatedAt: string;
  // ── Nilai turunan (dihitung server) ──
  daysLeft: number;
  displayStatus: SubscriptionDisplayStatus;
  /** Nominal satu siklus dalam mata uang dasar (sen). */
  baseAmount: number;
  /** Biaya setara per bulan dalam mata uang dasar (sen). */
  monthlyCost: number;
  /** Awal periode berjalan (jatuh tempo sebelumnya). */
  periodStart: string;
  totalPaid: number;
  paymentCount: number;
  lastPaidDate: string | null;
}

export interface PayResult {
  subscription: Subscription;
  transaction: Transaction | null;
}

export interface AppNotification {
  id: number;
  subscriptionId: number | null;
  type: NotificationType;
  title: string;
  message: string;
  dueDate: string | null;
  readAt: string | null;
  createdAt: string;
}

export interface NotificationList {
  items: AppNotification[];
  unreadCount: number;
}

/** Asal kurs yang sedang dipakai (null = kurs bawaan atau diisi manual). */
export interface ExchangeRatesInfo {
  /** Nama sumber, mis. "Kurs referensi ECB (via Frankfurter)". */
  source: string;
  sourceUrl: string;
  /** Tanggal kurs menurut sumber (YYYY-MM-DD). */
  date: string;
  /** Waktu kurs diambil (ISO). */
  fetchedAt: string;
  /** Mata uang dasar saat kurs diambil; bila berbeda dengan sekarang, kurs diambil ulang. */
  base: string;
}

export interface Settings {
  baseCurrency: string;
  timezone: string;
  reminderHour: number;
  defaultRemindDays: number[];
  /** 1 unit mata uang asing = n unit mata uang dasar. */
  exchangeRates: Record<string, number>;
  /** true = kurs diperbarui otomatis tiap hari dari sumber publik. */
  exchangeRatesAuto: boolean;
  exchangeRatesInfo: ExchangeRatesInfo | null;
}

export interface DashboardData {
  today: string;
  month: string;
  baseCurrency: string;
  totalBalance: number;
  income: number;
  expense: number;
  net: number;
  subscriptions: {
    activeCount: number;
    monthlyTotal: number;
    yearlyTotal: number;
    dueIn7Days: number;
  };
  upcoming: Subscription[];
  overdue: Subscription[];
  categoryBreakdown: { categoryId: number | null; name: string; color: string; total: number }[];
  trend: { month: string; income: number; expense: number }[];
  recentTransactions: Transaction[];
}

export interface ReminderStatus {
  channels: string[];
  /** interval = server biasa (cek tiap N menit); cron = Vercel Cron (sekali sehari + saat aplikasi dibuka). */
  mode: 'interval' | 'cron';
  intervalMinutes: number | null;
  lastRunAt: string | null;
  lastResult: ReminderRunResult | null;
}

export interface TelegramStatus {
  /** env = dari environment variable, app = diatur lewat halaman Pengaturan. */
  source: 'env' | 'app' | null;
  hasToken: boolean;
  botUsername: string | null;
  chatId: string | null;
  chatName: string | null;
  /** Token + chat id lengkap → siap mengirim. */
  ready: boolean;
}

export interface SessionInfo {
  required: boolean;
  authenticated: boolean;
  user: string | null;
  misconfigured: boolean;
}

export interface ReminderRunResult {
  today: string;
  created: number;
  autoRecorded: number;
  delivered: number;
  deliveryFailed: number;
  deliverySkipped: boolean;
  errors: string[];
}
