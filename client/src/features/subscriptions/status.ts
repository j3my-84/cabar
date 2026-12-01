import type { BadgeTone } from '../../components/ui.tsx';
import { relativeDays } from '../../../../shared/format.ts';
import type { Subscription, SubscriptionDisplayStatus } from '../../../../shared/types.ts';

export const STATUS_TONE: Record<SubscriptionDisplayStatus, BadgeTone> = {
  active: 'slate',
  due_soon: 'amber',
  due_today: 'orange',
  overdue: 'rose',
  paused: 'sky',
  cancelled: 'slate',
};

/** Warna bilah progres per status (tidak dipakai sendirian: selalu ada label teks). */
export const STATUS_BAR: Record<SubscriptionDisplayStatus, string> = {
  active: 'bg-brand-500',
  due_soon: 'bg-amber-500',
  due_today: 'bg-orange-500',
  overdue: 'bg-red-500',
  paused: 'bg-sky-400',
  cancelled: 'bg-stone-400',
};

export function statusLabel(s: Subscription): string {
  switch (s.displayStatus) {
    case 'cancelled':
      return 'Dibatalkan';
    case 'paused':
      return 'Dijeda';
    case 'overdue':
      return s.autoRenew ? `Lewat ${-s.daysLeft} hari` : 'Kedaluwarsa';
    case 'due_today':
      return 'Hari ini';
    default:
      return relativeDays(s.daysLeft);
  }
}

export const KIND_LABEL = { subscription: 'Langganan', bill: 'Tagihan' } as const;
