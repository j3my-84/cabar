/** Hook data (TanStack Query). Satu tempat untuk semua query & mutasi. */
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, errorMessage, qs } from './api.ts';
import { useToast } from './toast.tsx';
import { todayInTimeZone } from '../../../shared/dates.ts';
import type {
  Account,
  Category,
  DashboardData,
  NotificationList,
  RateQuote,
  ReminderStatus,
  SessionInfo,
  Settings,
  Subscription,
  TransactionList,
  TelegramStatus,
  TransactionType,
} from '../../../shared/types.ts';

export interface TxFilter {
  from?: string;
  to?: string;
  type?: TransactionType | '';
  accountId?: number | null;
  categoryId?: number | null;
  subscriptionId?: number | null;
  q?: string;
  limit?: number;
}

export const useAccounts = () => useQuery({ queryKey: ['accounts'], queryFn: () => api.get<Account[]>('/accounts') });

export const useCategories = () =>
  useQuery({ queryKey: ['categories'], queryFn: () => api.get<Category[]>('/categories') });

export const useTransactions = (filter: TxFilter) =>
  useQuery({
    queryKey: ['transactions', filter],
    queryFn: () => api.get<TransactionList>(`/transactions${qs({ ...filter })}`),
    placeholderData: keepPreviousData,
  });

export const useSubscriptions = () =>
  useQuery({ queryKey: ['subscriptions'], queryFn: () => api.get<Subscription[]>('/subscriptions') });

export const useDashboard = (month: string) =>
  useQuery({
    queryKey: ['dashboard', month],
    queryFn: () => api.get<DashboardData>(`/dashboard${qs({ month })}`),
    placeholderData: keepPreviousData,
  });

export const rateQuoteKey = (source: string, side: string) => ['rate-quote', source, side] as const;

/** Kurs satu referensi untuk kartu dashboard (server men-cache ≤ 30 menit). */
export const useRateQuote = (source: string | undefined, side: string | undefined) =>
  useQuery({
    queryKey: rateQuoteKey(source ?? '', side ?? ''),
    queryFn: () => api.get<RateQuote>(`/exchange-rates${qs({ source, side })}`),
    enabled: !!source && !!side,
    staleTime: 10 * 60_000,
    placeholderData: keepPreviousData,
    retry: 1,
  });

export const useNotifications = () =>
  useQuery({
    queryKey: ['notifications'],
    queryFn: () => api.get<NotificationList>('/notifications?limit=30'),
    refetchInterval: 60_000,
    refetchIntervalInBackground: true,
  });

export const useSettings = () =>
  useQuery({ queryKey: ['settings'], queryFn: () => api.get<Settings>('/settings'), staleTime: 60_000 });

export const useReminderStatus = () =>
  useQuery({ queryKey: ['reminder-status'], queryFn: () => api.get<ReminderStatus>('/reminders/status') });

export const usePayments = (subscriptionId: number | null) =>
  useQuery({
    queryKey: ['transactions', 'payments', subscriptionId],
    queryFn: () => api.get<TransactionList>(`/subscriptions/${subscriptionId}/payments`),
    enabled: subscriptionId !== null,
  });

/** Tanggal hari ini menurut zona waktu di Pengaturan. */
export function useToday(): string {
  const { data } = useSettings();
  return todayInTimeZone(data?.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone);
}

export function useBaseCurrency(): string {
  return useSettings().data?.baseCurrency ?? 'IDR';
}

/**
 * Mutasi standar: setelah sukses semua query di-refresh (data saling terkait:
 * transaksi → saldo → dashboard → langganan), lalu tampilkan toast.
 */
export function useApiMutation<TVars, TResult>(
  fn: (vars: TVars) => Promise<TResult>,
  opts: { success?: string | ((result: TResult, vars: TVars) => string); onSuccess?: (result: TResult) => void } = {},
) {
  const qc = useQueryClient();
  const toast = useToast();
  return useMutation({
    mutationFn: fn,
    onSuccess: async (result, vars) => {
      await qc.invalidateQueries();
      if (opts.success) toast.success(typeof opts.success === 'function' ? opts.success(result, vars) : opts.success);
      opts.onSuccess?.(result);
    },
    onError: (err) => toast.error(errorMessage(err)),
  });
}

export const useSession = () =>
  useQuery({ queryKey: ['session'], queryFn: () => api.get<SessionInfo>('/auth/session'), staleTime: 5 * 60_000, retry: 0 });

export const useTelegram = () => useQuery({ queryKey: ['telegram'], queryFn: () => api.get<TelegramStatus>('/telegram') });
