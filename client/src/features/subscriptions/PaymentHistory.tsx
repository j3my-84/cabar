import { Receipt } from 'lucide-react';
import { Modal } from '../../components/Modal.tsx';
import { EmptyState, LoadingBlock } from '../../components/ui.tsx';
import { useBaseCurrency, usePayments } from '../../lib/queries.ts';
import { formatDate, formatMoney } from '../../../../shared/format.ts';
import type { Subscription } from '../../../../shared/types.ts';

export function PaymentHistory({ sub, onClose }: { sub: Subscription | null; onClose: () => void }) {
  const currency = useBaseCurrency();
  const { data, isLoading } = usePayments(sub?.id ?? null);
  if (!sub) return null;
  const total = data?.items.reduce((s, t) => s + t.amount, 0) ?? 0;

  return (
    <Modal open onClose={onClose} title={`Riwayat pembayaran ${sub.name}`} description={`Berlangganan sejak ${formatDate(sub.startDate, 'medium')}`}>
      {isLoading ? (
        <LoadingBlock />
      ) : !data?.items.length ? (
        <EmptyState icon={Receipt} title="Belum ada pembayaran" description="Pembayaran muncul di sini setelah Anda menekan Tandai lunas." />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 border-b border-stone-200 px-5 py-4 dark:border-stone-800">
            <div>
              <p className="text-xs text-stone-500">Total dibayar</p>
              <p className="text-lg font-semibold tabular-nums">{formatMoney(total, currency)}</p>
            </div>
            <div>
              <p className="text-xs text-stone-500">Jumlah pembayaran</p>
              <p className="text-lg font-semibold tabular-nums">{data.items.length}×</p>
            </div>
          </div>
          <ul className="divide-y divide-stone-100 dark:divide-stone-800">
            {data.items.map((t) => (
              <li key={t.id} className="flex items-center justify-between gap-3 px-5 py-3">
                <div className="min-w-0">
                  <p className="text-sm font-medium">{formatDate(t.date, 'long')}</p>
                  <p className="truncate text-xs text-stone-500">
                    {t.accountName}
                    {t.note ? ` · ${t.note}` : ''}
                  </p>
                </div>
                <p className="shrink-0 text-sm font-semibold tabular-nums">{formatMoney(t.amount, currency)}</p>
              </li>
            ))}
          </ul>
        </>
      )}
    </Modal>
  );
}
