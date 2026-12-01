import { Ban, Check, ExternalLink, History, MoreVertical, Pause, Pencil, Play, Trash2 } from 'lucide-react';
import { Avatar, Badge, Button, Card, Dropdown, cn } from '../../components/ui.tsx';
import { STATUS_BAR, STATUS_TONE, KIND_LABEL, statusLabel } from './status.ts';
import { daysBetween } from '../../../../shared/dates.ts';
import { formatCycle, formatDate, formatMoney } from '../../../../shared/format.ts';
import type { Subscription, SubscriptionStatus } from '../../../../shared/types.ts';

export interface SubscriptionActions {
  onPay(s: Subscription): void;
  onEdit(s: Subscription): void;
  onHistory(s: Subscription): void;
  onStatus(s: Subscription, status: SubscriptionStatus): void;
  onDelete(s: Subscription): void;
}

export function SubscriptionCard({
  sub,
  today,
  baseCurrency,
  highlighted,
  actions,
}: {
  sub: Subscription;
  today: string;
  baseCurrency: string;
  highlighted?: boolean;
  actions: SubscriptionActions;
}) {
  const inactive = sub.status !== 'active';
  const periodDays = Math.max(1, daysBetween(sub.periodStart, sub.nextDueDate));
  const elapsed = Math.min(Math.max(daysBetween(sub.periodStart, today), 0), periodDays);
  const progress = sub.displayStatus === 'overdue' ? 100 : Math.round((elapsed / periodDays) * 100);

  return (
    <Card
      id={`sub-${sub.id}`}
      className={cn(
        'flex flex-col gap-4 p-4 transition-shadow',
        highlighted && 'ring-2 ring-brand-500 ring-offset-2 ring-offset-stone-50 dark:ring-offset-stone-950',
        sub.status === 'cancelled' && 'opacity-60',
      )}
    >
      <div className="flex items-start gap-3">
        <Avatar name={sub.name} color={sub.color} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <h3 className={cn('truncate font-semibold', sub.status === 'cancelled' && 'line-through')}>{sub.name}</h3>
            {sub.url && (
              <a href={sub.url} target="_blank" rel="noopener noreferrer" className="text-stone-400 hover:text-brand-500" aria-label={`Buka situs ${sub.name}`}>
                <ExternalLink className="size-3.5" />
              </a>
            )}
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-1">
            <Badge tone={sub.kind === 'bill' ? 'brand' : 'slate'}>{KIND_LABEL[sub.kind]}</Badge>
            {sub.isTrial && <Badge tone="sky">Trial</Badge>}
            {!sub.autoRenew && <Badge tone="slate">Perpanjang manual</Badge>}
            {sub.autoRecord && <Badge tone="emerald">Catat otomatis</Badge>}
          </div>
        </div>
        <Dropdown
          label={`Menu ${sub.name}`}
          trigger={<MoreVertical className="size-4" />}
          items={[
            { label: 'Ubah', icon: Pencil, onClick: () => actions.onEdit(sub) },
            { label: 'Riwayat pembayaran', icon: History, onClick: () => actions.onHistory(sub) },
            { label: 'Jeda', icon: Pause, onClick: () => actions.onStatus(sub, 'paused'), hidden: sub.status !== 'active' },
            { label: 'Aktifkan lagi', icon: Play, onClick: () => actions.onStatus(sub, 'active'), hidden: sub.status === 'active' },
            { label: 'Batalkan langganan', icon: Ban, onClick: () => actions.onStatus(sub, 'cancelled'), hidden: sub.status === 'cancelled' },
            { label: 'Hapus', icon: Trash2, onClick: () => actions.onDelete(sub), danger: true },
          ]}
        />
      </div>

      <div>
        <p className="text-lg font-semibold tabular-nums">
          {formatMoney(sub.amount, sub.currency)}
          <span className="ml-1 text-sm font-normal text-stone-500 dark:text-stone-400">/ {formatCycle(sub.intervalUnit, sub.intervalCount)}</span>
        </p>
        {sub.currency !== baseCurrency && (
          <p className="text-xs text-stone-500 dark:text-stone-400">≈ {formatMoney(sub.baseAmount, baseCurrency)} (kurs pengaturan)</p>
        )}
      </div>

      <div>
        <div className="mb-1.5 flex items-center justify-between gap-2 text-xs">
          <span className="text-stone-600 dark:text-stone-300">
            {sub.isTrial ? 'Trial berakhir' : sub.autoRenew ? 'Jatuh tempo' : 'Berlaku s.d.'}{' '}
            <span className="font-medium">{formatDate(sub.nextDueDate, 'long')}</span>
          </span>
          <Badge tone={STATUS_TONE[sub.displayStatus]}>{statusLabel(sub)}</Badge>
        </div>
        <div
          className="h-1.5 overflow-hidden rounded-full bg-stone-100 dark:bg-stone-800"
          role="progressbar"
          aria-valuenow={progress}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="Periode berjalan"
        >
          <div className={cn('h-full rounded-full', STATUS_BAR[sub.displayStatus])} style={{ width: `${inactive ? 0 : progress}%` }} />
        </div>
      </div>

      <div className="mt-auto flex items-center justify-between gap-2">
        <p className="min-w-0 truncate text-xs text-stone-500 dark:text-stone-400">
          {sub.accountName ? `via ${sub.accountName}` : 'Metode bayar belum diatur'}
          {sub.paymentCount > 0 && ` · ${sub.paymentCount}× dibayar`}
        </p>
        {sub.status !== 'cancelled' && (
          <Button
            size="sm"
            variant={sub.displayStatus === 'overdue' || sub.displayStatus === 'due_today' ? 'primary' : 'secondary'}
            onClick={() => actions.onPay(sub)}
          >
            <Check className="size-4" />
            {sub.autoRenew ? 'Tandai lunas' : 'Perpanjang'}
          </Button>
        )}
      </div>
    </Card>
  );
}
