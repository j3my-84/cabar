import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Trash2 } from 'lucide-react';
import { Modal, ModalBody, ModalFooter } from '../../components/Modal.tsx';
import { MoneyInput } from '../../components/MoneyInput.tsx';
import { Button, COLOR_SWATCHES, ColorPicker, Field, Input, Segmented, Select, Textarea, Toggle, cn } from '../../components/ui.tsx';
import { api } from '../../lib/api.ts';
import { useAccounts, useApiMutation, useCategories, useSettings, useToday } from '../../lib/queries.ts';
import { isIsoDate, suggestNextDueDate } from '../../../../shared/dates.ts';
import type { IntervalUnit } from '../../../../shared/dates.ts';
import { CURRENCIES } from '../../../../shared/money.ts';
import { unitLabel } from '../../../../shared/format.ts';
import type { SubscriptionInput } from '../../../../shared/schemas.ts';
import type { Subscription, SubscriptionKind } from '../../../../shared/types.ts';

const REMIND_PRESETS = [30, 14, 7, 3, 1];
const DEFAULT_CATEGORY: Record<SubscriptionKind, string> = {
  subscription: 'Langganan Aplikasi',
  bill: 'Tagihan & Utilitas',
};
const CYCLE_PRESETS: Array<{ label: string; unit: IntervalUnit; count: number }> = [
  { label: 'Bulanan', unit: 'month', count: 1 },
  { label: '3 bulan', unit: 'month', count: 3 },
  { label: '6 bulan', unit: 'month', count: 6 },
  { label: 'Tahunan', unit: 'year', count: 1 },
  { label: 'Mingguan', unit: 'week', count: 1 },
];

interface FormState {
  name: string;
  kind: SubscriptionKind;
  amount: number | null;
  currency: string;
  intervalUnit: IntervalUnit;
  intervalCount: number;
  startDate: string;
  nextDueDate: string;
  categoryId: number | null;
  accountId: number | null;
  autoRenew: boolean;
  autoRecord: boolean;
  isTrial: boolean;
  remindDays: number[];
  url: string;
  note: string;
  color: string;
}

export function SubscriptionForm({
  open,
  onClose,
  subscription,
}: {
  open: boolean;
  onClose: () => void;
  subscription: Subscription | null;
}) {
  const today = useToday();
  const { data: settings } = useSettings();
  const { data: accounts = [] } = useAccounts();
  const { data: categories = [] } = useCategories();
  const expenseCategories = categories.filter((c) => c.type === 'expense');
  const isEdit = Boolean(subscription);

  const [form, setForm] = useState<FormState | null>(null);
  const [dueTouched, setDueTouched] = useState(false);
  const [categoryTouched, setCategoryTouched] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  useEffect(() => {
    if (!open) return;
    setSubmitted(false);
    setDueTouched(isEdit);
    setCategoryTouched(isEdit);
    if (subscription) {
      setForm({
        name: subscription.name,
        kind: subscription.kind,
        amount: subscription.amount,
        currency: subscription.currency,
        intervalUnit: subscription.intervalUnit,
        intervalCount: subscription.intervalCount,
        startDate: subscription.startDate,
        nextDueDate: subscription.nextDueDate,
        categoryId: subscription.categoryId,
        accountId: subscription.accountId,
        autoRenew: subscription.autoRenew,
        autoRecord: subscription.autoRecord,
        isTrial: subscription.isTrial,
        remindDays: subscription.remindDays,
        url: subscription.url,
        note: subscription.note,
        color: subscription.color,
      });
    } else {
      setForm({
        name: '',
        kind: 'subscription',
        amount: null,
        currency: settings?.baseCurrency ?? 'IDR',
        intervalUnit: 'month',
        intervalCount: 1,
        startDate: today,
        nextDueDate: suggestNextDueDate(today, 'month', 1, today),
        categoryId: expenseCategories.find((c) => c.name === DEFAULT_CATEGORY.subscription)?.id ?? null,
        accountId: null,
        autoRenew: true,
        autoRecord: false,
        isTrial: false,
        remindDays: settings?.defaultRemindDays ?? [7, 3, 1],
        url: '',
        note: '',
        color: COLOR_SWATCHES[Math.floor(Math.random() * COLOR_SWATCHES.length)],
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, subscription]);

  const save = useApiMutation(
    (payload: SubscriptionInput) =>
      isEdit
        ? api.put<Subscription>(`/subscriptions/${subscription!.id}`, payload)
        : api.post<Subscription>('/subscriptions', payload),
    { success: (s) => (isEdit ? `${s.name} diperbarui` : `${s.name} ditambahkan`), onSuccess: onClose },
  );
  const remove = useApiMutation(() => api.del(`/subscriptions/${subscription!.id}`), {
    success: 'Langganan dihapus',
    onSuccess: onClose,
  });

  if (!form) return null;

  /** Ubah field jadwal; saran jatuh tempo diperbarui selama pengguna belum mengubahnya manual. */
  const updateSchedule = (patch: Partial<Pick<FormState, 'startDate' | 'intervalUnit' | 'intervalCount'>>) => {
    setForm((f) => {
      if (!f) return f;
      const next = { ...f, ...patch };
      if (!dueTouched && isIsoDate(next.startDate)) {
        next.nextDueDate = suggestNextDueDate(next.startDate, next.intervalUnit, next.intervalCount, today);
      }
      return next;
    });
  };
  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => setForm((f) => (f ? { ...f, [key]: value } : f));

  const errors = {
    name: !form.name.trim() ? 'Nama wajib diisi' : null,
    amount: form.amount === null || form.amount < 0 ? 'Masukkan nominal (0 untuk gratis/trial)' : null,
    startDate: !isIsoDate(form.startDate) ? 'Tanggal tidak valid' : null,
    nextDueDate: !isIsoDate(form.nextDueDate)
      ? 'Tanggal tidak valid'
      : form.nextDueDate < form.startDate
        ? 'Tidak boleh sebelum tanggal mulai'
        : null,
  };
  const hasErrors = Object.values(errors).some(Boolean);
  const err = (k: keyof typeof errors) => (submitted ? errors[k] : null);

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    setSubmitted(true);
    if (hasErrors) return;
    save.mutate({
      ...form,
      amount: form.amount!,
      currency: form.currency as SubscriptionInput['currency'],
      autoRecord: form.autoRenew && form.autoRecord,
      status: subscription?.status ?? 'active',
    });
  };

  const toggleRemind = (day: number) =>
    set('remindDays', form.remindDays.includes(day) ? form.remindDays.filter((d) => d !== day) : [...form.remindDays, day].sort((a, b) => b - a));

  const activePreset = CYCLE_PRESETS.find((p) => p.unit === form.intervalUnit && p.count === form.intervalCount);

  return (
    <Modal open={open} onClose={onClose} size="lg" title={isEdit ? `Ubah ${subscription!.name}` : 'Tambah Langganan / Tagihan'}>
      <form onSubmit={onSubmit} noValidate>
        <ModalBody>
          <Segmented
            className="w-full"
            value={form.kind}
            onChange={(kind) =>
              setForm((f) =>
                f
                  ? {
                      ...f,
                      kind,
                      categoryId: categoryTouched
                        ? f.categoryId
                        : (expenseCategories.find((c) => c.name === DEFAULT_CATEGORY[kind])?.id ?? f.categoryId),
                    }
                  : f,
              )
            }
            options={[
              { value: 'subscription', label: 'Langganan Aplikasi' },
              { value: 'bill', label: 'Tagihan Rutin' },
            ]}
          />

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Nama" htmlFor="sub-name" error={err('name')}>
              <Input
                id="sub-name"
                value={form.name}
                maxLength={80}
                onChange={(e) => set('name', e.target.value)}
                placeholder={form.kind === 'bill' ? 'mis. Listrik PLN, Internet' : 'mis. Netflix, Spotify, ChatGPT'}
              />
            </Field>
            <Field label="Nominal per siklus" htmlFor="sub-amount" error={err('amount')}>
              <div className="flex gap-2">
                <Select
                  aria-label="Mata uang"
                  className="w-24 shrink-0"
                  value={form.currency}
                  onChange={(e) => set('currency', e.target.value)}
                >
                  {CURRENCIES.map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </Select>
                <div className="flex-1">
                  <MoneyInput id="sub-amount" value={form.amount} onChange={(v) => set('amount', v)} currency={form.currency} invalid={!!err('amount')} />
                </div>
              </div>
            </Field>
          </div>

          <Field label="Siklus tagihan">
            <div className="flex flex-wrap items-center gap-2">
              {CYCLE_PRESETS.map((p) => (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => updateSchedule({ intervalUnit: p.unit, intervalCount: p.count })}
                  aria-pressed={activePreset === p}
                  className={cn(
                    'rounded-full px-3 py-1 text-xs font-medium ring-1 ring-inset',
                    activePreset === p
                      ? 'bg-brand-600 text-white ring-brand-600'
                      : 'bg-white text-stone-700 ring-stone-300 hover:bg-stone-50 dark:bg-stone-800 dark:text-stone-200 dark:ring-stone-700',
                  )}
                >
                  {p.label}
                </button>
              ))}
              <span className="flex items-center gap-1.5 text-sm whitespace-nowrap text-stone-500">
                atau setiap
                <Input
                  aria-label="Jumlah"
                  type="number"
                  min={1}
                  max={36}
                  className="w-16 py-1"
                  value={form.intervalCount}
                  onChange={(e) => updateSchedule({ intervalCount: Math.min(36, Math.max(1, Number(e.target.value) || 1)) })}
                />
                <Select
                  aria-label="Satuan"
                  className="w-28 py-1"
                  value={form.intervalUnit}
                  onChange={(e) => updateSchedule({ intervalUnit: e.target.value as IntervalUnit })}
                >
                  {(['day', 'week', 'month', 'year'] as IntervalUnit[]).map((u) => (
                    <option key={u} value={u}>
                      {unitLabel(u)}
                    </option>
                  ))}
                </Select>
              </span>
            </div>
          </Field>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Mulai berlangganan" htmlFor="sub-start" error={err('startDate')}>
              <Input id="sub-start" type="date" value={form.startDate} onChange={(e) => updateSchedule({ startDate: e.target.value })} />
            </Field>
            <Field
              label={form.isTrial ? 'Trial berakhir' : form.autoRenew ? 'Jatuh tempo berikutnya' : 'Berlaku sampai (kedaluwarsa)'}
              htmlFor="sub-due"
              error={err('nextDueDate')}
              hint={dueTouched ? 'Diatur manual' : 'Disarankan otomatis dari tanggal mulai & siklus'}
            >
              <Input
                id="sub-due"
                type="date"
                value={form.nextDueDate}
                onChange={(e) => {
                  setDueTouched(true);
                  set('nextDueDate', e.target.value);
                }}
              />
            </Field>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Kategori" htmlFor="sub-category">
              <Select
                id="sub-category"
                value={form.categoryId ?? ''}
                onChange={(e) => {
                  setCategoryTouched(true);
                  set('categoryId', Number(e.target.value) || null);
                }}
              >
                <option value="">Tanpa kategori</option>
                {expenseCategories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Dibayar dari" htmlFor="sub-account">
              <Select id="sub-account" value={form.accountId ?? ''} onChange={(e) => set('accountId', Number(e.target.value) || null)}>
                <option value="">Belum ditentukan</option>
                {accounts
                  .filter((a) => !a.archived || a.id === form.accountId)
                  .map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
              </Select>
            </Field>
          </div>

          <Field label="Ingatkan saya" hint="Notifikasi juga dikirim pada hari jatuh tempo dan bila terlewat.">
            <div className="flex flex-wrap gap-2">
              {[...new Set([...REMIND_PRESETS, ...form.remindDays])]
                .sort((a, b) => b - a)
                .map((d) => {
                  const active = form.remindDays.includes(d);
                  return (
                    <button
                      key={d}
                      type="button"
                      onClick={() => toggleRemind(d)}
                      aria-pressed={active}
                      className={cn(
                        'rounded-full px-3 py-1 text-xs font-medium ring-1 ring-inset',
                        active
                          ? 'bg-amber-500 text-white ring-amber-500'
                          : 'bg-white text-stone-700 ring-stone-300 hover:bg-stone-50 dark:bg-stone-800 dark:text-stone-200 dark:ring-stone-700',
                      )}
                    >
                      H-{d}
                    </button>
                  );
                })}
            </div>
          </Field>

          <div className="space-y-3 rounded-xl border border-stone-200 p-4 dark:border-stone-800">
            <Toggle
              checked={form.autoRenew}
              onChange={(v) => set('autoRenew', v)}
              label="Diperpanjang otomatis (auto-debit)"
              description="Matikan untuk layanan yang harus diperpanjang manual dan bisa kedaluwarsa (domain, lisensi)."
            />
            <Toggle
              checked={form.autoRenew && form.autoRecord}
              disabled={!form.autoRenew}
              onChange={(v) => set('autoRecord', v)}
              label="Catat pembayaran otomatis saat jatuh tempo"
              description="CaBar akan membuat transaksi pengeluaran sendiri pada tanggal jatuh tempo."
            />
            <Toggle
              checked={form.isTrial}
              onChange={(v) => set('isTrial', v)}
              label="Sedang masa trial"
              description="Pengingat akan menyarankan pembatalan sebelum mulai ditagih."
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Situs / link kelola langganan" htmlFor="sub-url" hint="Opsional">
              <Input id="sub-url" type="url" value={form.url} onChange={(e) => set('url', e.target.value)} placeholder="https://" />
            </Field>
            <Field label="Warna">
              <ColorPicker value={form.color} onChange={(v) => set('color', v)} />
            </Field>
          </div>

          <Field label="Catatan" htmlFor="sub-note" hint="Opsional, mis. akun email yang dipakai, nomor pelanggan">
            <Textarea id="sub-note" value={form.note} maxLength={500} onChange={(e) => set('note', e.target.value)} />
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
                  if (confirm(`Hapus ${subscription!.name}? Riwayat transaksinya tetap disimpan.`)) remove.mutate(undefined);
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
