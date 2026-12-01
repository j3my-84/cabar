import { ArrowLeftRight, Repeat } from 'lucide-react';
import { cn } from '../../components/ui.tsx';
import { formatDate, formatMoney } from '../../../../shared/format.ts';
import type { Transaction } from '../../../../shared/types.ts';

export function TransactionRow({
  t,
  currency,
  onClick,
  compact,
}: {
  t: Transaction;
  currency: string;
  onClick: () => void;
  compact?: boolean;
}) {
  const isTransfer = t.type === 'transfer';
  const title = t.note || t.categoryName || (isTransfer ? 'Transfer' : 'Tanpa kategori');
  const subtitle = isTransfer
    ? `${t.accountName} → ${t.toAccountName}`
    : [t.note ? t.categoryName : null, t.accountName].filter(Boolean).join(' · ');

  return (
    <li>
      <button
        type="button"
        onClick={onClick}
        className={cn('flex w-full items-center gap-3 text-left hover:bg-stone-50 dark:hover:bg-stone-800/50', compact ? 'px-5 py-2.5' : 'px-4 py-3')}
      >
        <span
          className="flex size-9 shrink-0 items-center justify-center rounded-full text-white"
          style={{ backgroundColor: isTransfer ? '#0ea5e9' : (t.categoryColor ?? '#94a3b8') }}
          aria-hidden
        >
          {isTransfer ? (
            <ArrowLeftRight className="size-4" />
          ) : t.subscriptionId ? (
            <Repeat className="size-4" />
          ) : (
            <span className="text-xs font-semibold">{(t.categoryName ?? '?').charAt(0)}</span>
          )}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium text-stone-900 dark:text-stone-100">{title}</span>
          <span className="block truncate text-xs text-stone-500 dark:text-stone-400">
            {compact ? `${formatDate(t.date, 'short')} · ` : ''}
            {subtitle}
          </span>
        </span>
        <span
          className={cn(
            'shrink-0 text-sm font-semibold tabular-nums',
            t.type === 'income' && 'text-emerald-600 dark:text-emerald-400',
            t.type === 'expense' && 'text-stone-900 dark:text-stone-100',
            isTransfer && 'text-stone-500 dark:text-stone-400',
          )}
        >
          {t.type === 'income' ? '+' : t.type === 'expense' ? '−' : ''}
          {formatMoney(t.amount, currency)}
        </span>
      </button>
    </li>
  );
}
