import { useEffect, useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { Trash2, Repeat } from 'lucide-react';
import { Modal, ModalBody, ModalFooter } from '../../components/Modal.tsx';
import { MoneyInput } from '../../components/MoneyInput.tsx';
import { Button, Field, Input, Segmented, Select } from '../../components/ui.tsx';
import { api } from '../../lib/api.ts';
import { useAccounts, useApiMutation, useBaseCurrency, useCategories, useToday } from '../../lib/queries.ts';
import { isIsoDate } from '../../../../shared/dates.ts';
import type { TransactionInput } from '../../../../shared/schemas.ts';
import type { Transaction, TransactionType } from '../../../../shared/types.ts';

interface FormState {
  type: TransactionType;
  amount: number | null;
  date: string;
  accountId: number | null;
  toAccountId: number | null;
  categoryId: number | null;
  note: string;
}

export function TransactionForm({
  open,
  onClose,
  transaction,
}: {
  open: boolean;
  onClose: () => void;
  transaction?: Transaction | null;
}) {
  const today = useToday();
  const currency = useBaseCurrency();
  const { data: accounts = [] } = useAccounts();
  const { data: categories = [] } = useCategories();
  const activeAccounts = accounts.filter((a) => !a.archived || a.id === transaction?.accountId || a.id === transaction?.toAccountId);

  const initial = useMemo<FormState>(
    () =>
      transaction
        ? {
            type: transaction.type,
            amount: transaction.amount,
            date: transaction.date,
            accountId: transaction.accountId,
            toAccountId: transaction.toAccountId,
            categoryId: transaction.categoryId,
            note: transaction.note,
          }
        : { type: 'expense', amount: null, date: today, accountId: null, toAccountId: null, categoryId: null, note: '' },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [transaction, open],
  );
  const [form, setForm] = useState<FormState>(initial);
  const [submitted, setSubmitted] = useState(false);

  useEffect(() => {
    if (open) {
      setForm(initial);
      setSubmitted(false);
    }
  }, [open, initial]);

  // Default dompet = dompet aktif pertama.
  useEffect(() => {
    if (open && form.accountId === null && activeAccounts.length) {
      setForm((f) => ({ ...f, accountId: activeAccounts[0].id }));
    }
  }, [open, form.accountId, activeAccounts]);

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => setForm((f) => ({ ...f, [key]: value }));
  const isEdit = Boolean(transaction);
  const isSubscriptionPayment = Boolean(transaction?.subscriptionId);
  const typeCategories = categories.filter((c) => c.type === (form.type === 'income' ? 'income' : 'expense'));

  const errors = {
    amount: !form.amount || form.amount <= 0 ? 'Masukkan nominal lebih dari 0' : null,
    date: !isIsoDate(form.date) ? 'Tanggal tidak valid' : null,
    accountId: !form.accountId ? 'Pilih dompet' : null,
    toAccountId:
      form.type === 'transfer' && (!form.toAccountId || form.toAccountId === form.accountId)
        ? 'Pilih dompet tujuan yang berbeda'
        : null,
  };
  const hasErrors = Object.values(errors).some(Boolean);

  const save = useApiMutation(
    (payload: TransactionInput) =>
      isEdit ? api.put<Transaction>(`/transactions/${transaction!.id}`, payload) : api.post<Transaction>('/transactions', payload),
    { success: isEdit ? 'Transaksi diperbarui' : 'Transaksi disimpan', onSuccess: onClose },
  );
  const remove = useApiMutation(() => api.del(`/transactions/${transaction!.id}`), {
    success: 'Transaksi dihapus',
    onSuccess: onClose,
  });

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    setSubmitted(true);
    if (hasErrors) return;
    save.mutate({
      type: form.type,
      amount: form.amount!,
      date: form.date,
      accountId: form.accountId!,
      toAccountId: form.type === 'transfer' ? form.toAccountId : null,
      categoryId: form.type === 'transfer' ? null : form.categoryId,
      note: form.note,
    });
  };

  const changeType = (type: TransactionType) =>
    setForm((f) => ({ ...f, type, categoryId: f.type === type ? f.categoryId : null }));

  return (
    <Modal open={open} onClose={onClose} title={isEdit ? 'Ubah Transaksi' : 'Tambah Transaksi'}>
      <form onSubmit={onSubmit} noValidate>
        <ModalBody>
          {isSubscriptionPayment ? (
            <div className="flex items-center gap-2 rounded-lg bg-brand-50 px-3 py-2 text-sm text-brand-800 dark:bg-brand-400/10 dark:text-brand-200">
              <Repeat className="size-4" aria-hidden /> Pembayaran langganan <strong>{transaction?.subscriptionName}</strong>
            </div>
          ) : (
            <Segmented
              className="w-full"
              value={form.type}
              onChange={changeType}
              options={[
                { value: 'expense', label: 'Pengeluaran', activeClass: 'text-red-600 dark:text-red-400' },
                { value: 'income', label: 'Pemasukan', activeClass: 'text-emerald-600 dark:text-emerald-400' },
                { value: 'transfer', label: 'Transfer', activeClass: 'text-sky-600 dark:text-sky-400' },
              ]}
            />
          )}

          <Field label="Nominal" htmlFor="tx-amount" error={submitted ? errors.amount : null}>
            <MoneyInput id="tx-amount" value={form.amount} onChange={(v) => set('amount', v)} currency={currency} invalid={submitted && !!errors.amount} />
          </Field>

          <div className="grid grid-cols-2 gap-3">
            <Field label="Tanggal" htmlFor="tx-date" error={submitted ? errors.date : null}>
              <Input id="tx-date" type="date" value={form.date} max="2100-12-31" onChange={(e) => set('date', e.target.value)} />
            </Field>
            <Field label={form.type === 'transfer' ? 'Dari dompet' : 'Dompet'} htmlFor="tx-account" error={submitted ? errors.accountId : null}>
              <Select id="tx-account" value={form.accountId ?? ''} onChange={(e) => set('accountId', Number(e.target.value) || null)}>
                <option value="">Pilih…</option>
                {activeAccounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </Select>
            </Field>
          </div>

          {form.type === 'transfer' ? (
            <Field label="Ke dompet" htmlFor="tx-to" error={submitted ? errors.toAccountId : null}>
              <Select id="tx-to" value={form.toAccountId ?? ''} onChange={(e) => set('toAccountId', Number(e.target.value) || null)}>
                <option value="">Pilih…</option>
                {activeAccounts
                  .filter((a) => a.id !== form.accountId)
                  .map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
              </Select>
            </Field>
          ) : (
            <Field label="Kategori">
              <div className="flex flex-wrap gap-1.5">
                {typeCategories.map((c) => {
                  const active = form.categoryId === c.id;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => set('categoryId', active ? null : c.id)}
                      aria-pressed={active}
                      className={
                        'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ring-1 ring-inset transition ' +
                        (active
                          ? 'bg-brand-600 text-white ring-brand-600'
                          : 'bg-white text-stone-700 ring-stone-300 hover:bg-stone-50 dark:bg-stone-800 dark:text-stone-200 dark:ring-stone-700')
                      }
                    >
                      <span className="size-2 rounded-full" style={{ backgroundColor: c.color }} aria-hidden />
                      {c.name}
                    </button>
                  );
                })}
              </div>
            </Field>
          )}

          <Field label="Catatan" htmlFor="tx-note" hint="Opsional, mis. 'Makan siang bareng tim'">
            <Input id="tx-note" value={form.note} maxLength={500} onChange={(e) => set('note', e.target.value)} placeholder="Tulis catatan…" />
          </Field>
        </ModalBody>
        <ModalFooter
          left={
            isEdit && (
              <Button
                variant="dangerGhost"
                size="sm"
                loading={remove.isPending}
                onClick={() => {
                  if (confirm('Hapus transaksi ini? Tindakan ini tidak bisa dibatalkan.')) remove.mutate(undefined);
                }}
              >
                <Trash2 className="size-4" /> Hapus
              </Button>
            )
          }
        >
          <Button variant="secondary" onClick={onClose}>
            Batal
          </Button>
          <Button type="submit" loading={save.isPending}>
            Simpan
          </Button>
        </ModalFooter>
      </form>
    </Modal>
  );
}
