import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Archive, Banknote, CreditCard, Landmark, Plus, Smartphone, Trash2, Wallet } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { Modal, ModalBody, ModalFooter } from '../../components/Modal.tsx';
import { MoneyInput } from '../../components/MoneyInput.tsx';
import { Badge, Button, Card, ColorPicker, EmptyState, ErrorBlock, Field, Input, LoadingBlock, PageHeader, Select, Toggle, cn } from '../../components/ui.tsx';
import { api } from '../../lib/api.ts';
import { useAccounts, useApiMutation, useBaseCurrency } from '../../lib/queries.ts';
import { formatMoney } from '../../../../shared/format.ts';
import type { AccountInput } from '../../../../shared/schemas.ts';
import type { Account, AccountType } from '../../../../shared/types.ts';

export const ACCOUNT_TYPES: Record<AccountType, { label: string; icon: LucideIcon }> = {
  cash: { label: 'Tunai', icon: Banknote },
  bank: { label: 'Rekening bank', icon: Landmark },
  ewallet: { label: 'E-wallet', icon: Smartphone },
  credit_card: { label: 'Kartu kredit', icon: CreditCard },
  other: { label: 'Lainnya', icon: Wallet },
};

export function AccountsPage() {
  const currency = useBaseCurrency();
  const { data, isLoading, error, refetch } = useAccounts();
  const [editing, setEditing] = useState<{ open: boolean; account: Account | null }>({ open: false, account: null });

  const active = (data ?? []).filter((a) => !a.archived);
  const archived = (data ?? []).filter((a) => a.archived);
  const total = active.reduce((s, a) => s + a.balance, 0);
  const debt = active.filter((a) => a.balance < 0).reduce((s, a) => s + a.balance, 0);

  return (
    <>
      <PageHeader
        title="Dompet"
        description="Sumber dana: tunai, rekening bank, e-wallet, dan kartu kredit."
        actions={
          <Button onClick={() => setEditing({ open: true, account: null })}>
            <Plus className="size-4" /> Tambah dompet
          </Button>
        }
      />

      {isLoading ? (
        <LoadingBlock />
      ) : error ? (
        <ErrorBlock error={error} onRetry={() => refetch()} />
      ) : (
        <>
          <Card className="mb-6 border-brand-800 bg-brand-800 p-6 text-brand-50 dark:border-brand-700 dark:bg-brand-800">
            <p className="text-sm text-brand-200">Total saldo bersih</p>
            <p className="mt-1 text-3xl font-semibold tracking-tight tabular-nums">{formatMoney(total, currency)}</p>
            <p className="mt-2 text-sm text-brand-100">
              {active.length} dompet aktif{debt < 0 && ` · termasuk utang kartu kredit ${formatMoney(-debt, currency)}`}
            </p>
          </Card>

          {active.length === 0 ? (
            <EmptyState icon={Wallet} title="Belum ada dompet" description="Tambahkan dompet untuk mulai mencatat transaksi." />
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {active.map((a) => (
                <AccountCard key={a.id} account={a} currency={currency} onClick={() => setEditing({ open: true, account: a })} />
              ))}
            </div>
          )}

          {archived.length > 0 && (
            <>
              <h2 className="mt-8 mb-3 flex items-center gap-2 text-sm font-medium text-stone-500">
                <Archive className="size-4" /> Diarsipkan
              </h2>
              <div className="grid gap-4 opacity-70 sm:grid-cols-2 lg:grid-cols-3">
                {archived.map((a) => (
                  <AccountCard key={a.id} account={a} currency={currency} onClick={() => setEditing({ open: true, account: a })} />
                ))}
              </div>
            </>
          )}
        </>
      )}

      <AccountForm open={editing.open} account={editing.account} onClose={() => setEditing((e) => ({ ...e, open: false }))} />
    </>
  );
}

function AccountCard({ account, currency, onClick }: { account: Account; currency: string; onClick: () => void }) {
  const meta = ACCOUNT_TYPES[account.type];
  return (
    <button type="button" onClick={onClick} className="text-left">
      <Card className="h-full p-5 transition hover:shadow-md">
        <div className="flex items-center gap-3">
          <span className="flex size-10 items-center justify-center rounded-xl text-white" style={{ backgroundColor: account.color }} aria-hidden>
            <meta.icon className="size-5" />
          </span>
          <div className="min-w-0">
            <p className="truncate font-semibold">{account.name}</p>
            <p className="text-xs text-stone-500 dark:text-stone-400">{meta.label}</p>
          </div>
          {account.archived && (
            <Badge tone="slate" className="ml-auto">
              Arsip
            </Badge>
          )}
        </div>
        <p className={cn('mt-4 text-2xl font-semibold tracking-tight tabular-nums', account.balance < 0 && 'text-red-600 dark:text-red-400')}>
          {formatMoney(account.balance, currency)}
        </p>
        <p className="mt-1 text-xs text-stone-500 dark:text-stone-400">{account.transactionCount} transaksi</p>
      </Card>
    </button>
  );
}

function AccountForm({ open, account, onClose }: { open: boolean; account: Account | null; onClose: () => void }) {
  const currency = useBaseCurrency();
  const [name, setName] = useState('');
  const [type, setType] = useState<AccountType>('bank');
  const [initialBalance, setInitialBalance] = useState<number | null>(0);
  const [color, setColor] = useState('#6366f1');
  const [archived, setArchived] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  useEffect(() => {
    if (!open) return;
    setName(account?.name ?? '');
    setType(account?.type ?? 'bank');
    setInitialBalance(account?.initialBalance ?? 0);
    setColor(account?.color ?? '#6366f1');
    setArchived(account?.archived ?? false);
    setSubmitted(false);
  }, [open, account]);

  const save = useApiMutation(
    (payload: AccountInput) => (account ? api.put<Account>(`/accounts/${account.id}`, payload) : api.post<Account>('/accounts', payload)),
    { success: account ? 'Dompet diperbarui' : 'Dompet ditambahkan', onSuccess: onClose },
  );
  const remove = useApiMutation(() => api.del(`/accounts/${account!.id}`), { success: 'Dompet dihapus', onSuccess: onClose });

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    setSubmitted(true);
    if (!name.trim()) return;
    save.mutate({ name, type, initialBalance: initialBalance ?? 0, color, archived });
  };

  return (
    <Modal open={open} onClose={onClose} title={account ? `Ubah ${account.name}` : 'Tambah Dompet'}>
      <form onSubmit={onSubmit} noValidate>
        <ModalBody>
          <Field label="Nama dompet" htmlFor="acc-name" error={submitted && !name.trim() ? 'Nama wajib diisi' : null}>
            <Input id="acc-name" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder="mis. BCA, GoPay, Dompet" />
          </Field>
          <Field label="Jenis" htmlFor="acc-type">
            <Select id="acc-type" value={type} onChange={(e) => setType(e.target.value as AccountType)}>
              {Object.entries(ACCOUNT_TYPES).map(([value, meta]) => (
                <option key={value} value={value}>
                  {meta.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field
            label="Saldo awal"
            htmlFor="acc-initial"
            hint={type === 'credit_card' ? 'Isi negatif bila ada tagihan berjalan, mis. -1.500.000' : 'Saldo saat mulai memakai CaBar'}
          >
            <MoneyInput id="acc-initial" value={initialBalance} onChange={setInitialBalance} currency={currency} allowNegative />
          </Field>
          <Field label="Warna">
            <ColorPicker value={color} onChange={setColor} />
          </Field>
          {account && (
            <Toggle checked={archived} onChange={setArchived} label="Arsipkan dompet" description="Disembunyikan dari pilihan transaksi baru, riwayat tetap ada." />
          )}
        </ModalBody>
        <ModalFooter
          left={
            account && (
              <Button
                variant="dangerGhost"
                size="sm"
                loading={remove.isPending}
                onClick={() => {
                  if (confirm(`Hapus dompet ${account.name}?`)) remove.mutate(undefined);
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
