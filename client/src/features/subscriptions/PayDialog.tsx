import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { ArrowRight } from 'lucide-react';
import { Modal, ModalBody, ModalFooter } from '../../components/Modal.tsx';
import { MoneyInput } from '../../components/MoneyInput.tsx';
import { Button, Field, Input, Select, Toggle } from '../../components/ui.tsx';
import { api } from '../../lib/api.ts';
import { useAccounts, useApiMutation, useBaseCurrency, useToday } from '../../lib/queries.ts';
import { addInterval } from '../../../../shared/dates.ts';
import { formatDate, formatMoney } from '../../../../shared/format.ts';
import type { PayInput } from '../../../../shared/schemas.ts';
import type { PayResult, Subscription } from '../../../../shared/types.ts';

/** Dialog "Tandai lunas / Perpanjang": catat pembayaran & majukan jatuh tempo. */
export function PayDialog({ sub, onClose }: { sub: Subscription | null; onClose: () => void }) {
  const today = useToday();
  const baseCurrency = useBaseCurrency();
  const { data: accounts = [] } = useAccounts();
  const [amount, setAmount] = useState<number | null>(null);
  const [date, setDate] = useState(today);
  const [accountId, setAccountId] = useState<number | null>(null);
  const [note, setNote] = useState('');
  const [record, setRecord] = useState(true);

  useEffect(() => {
    if (!sub) return;
    setAmount(sub.baseAmount || null);
    setDate(today);
    setAccountId(sub.accountId ?? accounts.find((a) => !a.archived)?.id ?? null);
    setNote('');
    setRecord(sub.baseAmount > 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sub]);

  const pay = useApiMutation((payload: PayInput) => api.post<PayResult>(`/subscriptions/${sub!.id}/pay`, payload), {
    success: (res) => `${res.subscription.name} dicatat. Jatuh tempo berikutnya ${formatDate(res.subscription.nextDueDate, 'medium')}.`,
    onSuccess: onClose,
  });

  if (!sub) return null;
  const nextDue = addInterval(sub.nextDueDate, sub.intervalUnit, sub.intervalCount, sub.anchorDay);
  const invalid = record && (!amount || amount <= 0 || !accountId);

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (invalid) return;
    pay.mutate(
      record
        ? { dueDate: sub.nextDueDate, amount: amount!, date, accountId: accountId!, note, recordTransaction: true }
        : { dueDate: sub.nextDueDate, recordTransaction: false },
    );
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={sub.autoRenew ? `Tandai lunas: ${sub.name}` : `Perpanjang: ${sub.name}`}
      description={`Periode jatuh tempo ${formatDate(sub.nextDueDate, 'long')}`}
    >
      <form onSubmit={onSubmit} noValidate>
        <ModalBody>
          <div className="flex items-center justify-center gap-3 rounded-xl bg-stone-50 px-4 py-3 text-sm dark:bg-stone-800/60">
            <div className="text-center">
              <p className="text-xs text-stone-500">Jatuh tempo ini</p>
              <p className="font-medium">{formatDate(sub.nextDueDate, 'medium')}</p>
            </div>
            <ArrowRight className="size-4 text-stone-400" aria-hidden />
            <div className="text-center">
              <p className="text-xs text-stone-500">Berikutnya</p>
              <p className="font-semibold text-brand-600 dark:text-brand-400">{formatDate(nextDue, 'medium')}</p>
            </div>
          </div>

          <Toggle
            checked={record}
            onChange={setRecord}
            label="Catat sebagai transaksi pengeluaran"
            description="Matikan jika hanya ingin memajukan tanggal (mis. dapat gratis sebulan)."
          />

          {record && (
            <>
              <Field
                label={`Nominal yang dibayar (${baseCurrency})`}
                htmlFor="pay-amount"
                hint={
                  sub.currency !== baseCurrency
                    ? `Tagihan asli ${formatMoney(sub.amount, sub.currency)}. Sesuaikan dengan nominal yang benar-benar terpotong.`
                    : undefined
                }
              >
                <MoneyInput id="pay-amount" value={amount} onChange={setAmount} currency={baseCurrency} invalid={!amount} />
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Tanggal bayar" htmlFor="pay-date">
                  <Input id="pay-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
                </Field>
                <Field label="Dari dompet" htmlFor="pay-account">
                  <Select id="pay-account" value={accountId ?? ''} onChange={(e) => setAccountId(Number(e.target.value) || null)}>
                    <option value="">Pilih…</option>
                    {accounts
                      .filter((a) => !a.archived)
                      .map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.name}
                        </option>
                      ))}
                  </Select>
                </Field>
              </div>
              <Field label="Catatan" htmlFor="pay-note" hint="Kosongkan untuk catatan otomatis">
                <Input id="pay-note" value={note} onChange={(e) => setNote(e.target.value)} placeholder={`Pembayaran ${sub.name}`} />
              </Field>
            </>
          )}
        </ModalBody>
        <ModalFooter>
          <Button variant="secondary" onClick={onClose}>
            Batal
          </Button>
          <Button type="submit" variant="success" loading={pay.isPending} disabled={invalid}>
            {record ? 'Simpan pembayaran' : 'Majukan jatuh tempo'}
          </Button>
        </ModalFooter>
      </form>
    </Modal>
  );
}
