import { useDeferredValue, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Download, Plus, ReceiptText, Search } from 'lucide-react';
import { Button, Card, EmptyState, ErrorBlock, Input, LoadingBlock, PageHeader, Segmented, Select, buttonClass, cn } from '../../components/ui.tsx';
import { useQuickAdd } from '../../components/QuickAdd.tsx';
import { qs } from '../../lib/api.ts';
import { useAccounts, useBaseCurrency, useCategories, useToday, useTransactions } from '../../lib/queries.ts';
import { TransactionRow } from './TransactionRow.tsx';
import { monthRange, shiftMonth } from '../../../../shared/dates.ts';
import { formatDate, formatMoney, formatMonth } from '../../../../shared/format.ts';
import type { Transaction, TransactionType } from '../../../../shared/types.ts';

const PAGE = 50;

export function TransactionsPage() {
  const today = useToday();
  const currency = useBaseCurrency();
  const quickAdd = useQuickAdd();
  const { data: accounts = [] } = useAccounts();
  const { data: categories = [] } = useCategories();

  const [month, setMonth] = useState<string>(today.slice(0, 7));
  const [allTime, setAllTime] = useState(false);
  const [type, setType] = useState<TransactionType | ''>('');
  const [categoryId, setCategoryId] = useState<number | null>(null);
  const [accountId, setAccountId] = useState<number | null>(null);
  const [search, setSearch] = useState('');
  const q = useDeferredValue(search.trim());
  const [limit, setLimit] = useState(PAGE);

  const range = allTime ? { from: undefined, to: undefined } : monthRange(month);
  const filter = { ...range, type, categoryId, accountId, q, limit };
  const { data, isLoading, isFetching, error, refetch } = useTransactions(filter);

  const groups = useMemo(() => {
    const map = new Map<string, Transaction[]>();
    for (const t of data?.items ?? []) map.set(t.date, [...(map.get(t.date) ?? []), t]);
    return [...map.entries()];
  }, [data]);

  const resetPaging = () => setLimit(PAGE);
  const income = data?.summary.income ?? 0;
  const expense = data?.summary.expense ?? 0;
  const csvHref = `/api/transactions/export.csv${qs({ ...range, type, categoryId, accountId, q })}`;

  return (
    <>
      <PageHeader
        title="Transaksi"
        description="Catatan pemasukan, pengeluaran, dan transfer antar dompet."
        actions={
          <>
            <a href={csvHref} download className={buttonClass('secondary')}>
              <Download className="size-4" /> CSV
            </a>
            <Button onClick={() => quickAdd.open()}>
              <Plus className="size-4" /> Tambah
            </Button>
          </>
        }
      />

      <Card className="mb-4 space-y-3 p-4">
        <div className="flex flex-wrap items-center gap-2">
          <div className={cn('flex items-center gap-1 rounded-lg ring-1 ring-stone-200 dark:ring-stone-700', allTime && 'opacity-50')}>
            <Button variant="ghost" size="icon" disabled={allTime} onClick={() => { setMonth(shiftMonth(month, -1)); resetPaging(); }} aria-label="Bulan sebelumnya">
              <ChevronLeft className="size-4" />
            </Button>
            <span className="min-w-28 text-center text-sm font-medium capitalize">{formatMonth(month)}</span>
            <Button variant="ghost" size="icon" disabled={allTime} onClick={() => { setMonth(shiftMonth(month, 1)); resetPaging(); }} aria-label="Bulan berikutnya">
              <ChevronRight className="size-4" />
            </Button>
          </div>
          <label className="flex items-center gap-2 text-sm text-stone-600 dark:text-stone-300">
            <input type="checkbox" className="size-4 rounded accent-brand-600" checked={allTime} onChange={(e) => { setAllTime(e.target.checked); resetPaging(); }} />
            Semua waktu
          </label>
          <Segmented<TransactionType | ''>
            className="ml-auto"
            size="sm"
            value={type}
            onChange={(v) => { setType(v); setCategoryId(null); resetPaging(); }}
            options={[
              { value: '', label: 'Semua' },
              { value: 'expense', label: 'Keluar' },
              { value: 'income', label: 'Masuk' },
              { value: 'transfer', label: 'Transfer' },
            ]}
          />
        </div>
        <div className="grid gap-2 sm:grid-cols-3">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-stone-400" aria-hidden />
            <Input className="pl-9" placeholder="Cari catatan, kategori…" value={search} onChange={(e) => { setSearch(e.target.value); resetPaging(); }} aria-label="Cari transaksi" />
          </div>
          <Select aria-label="Filter kategori" value={categoryId ?? ''} disabled={type === 'transfer'} onChange={(e) => { setCategoryId(Number(e.target.value) || null); resetPaging(); }}>
            <option value="">Semua kategori</option>
            {categories
              .filter((c) => !type || type === 'transfer' || c.type === type)
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
          </Select>
          <Select aria-label="Filter dompet" value={accountId ?? ''} onChange={(e) => { setAccountId(Number(e.target.value) || null); resetPaging(); }}>
            <option value="">Semua dompet</option>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </Select>
        </div>
      </Card>

      <div className="mb-4 grid grid-cols-3 gap-3">
        {[
          { label: 'Pemasukan', value: income, className: 'text-emerald-600 dark:text-emerald-400' },
          { label: 'Pengeluaran', value: expense, className: 'text-red-600 dark:text-red-400' },
          { label: 'Selisih', value: income - expense, className: '', sign: true },
        ].map((s) => (
          <Card key={s.label} className="p-3 sm:p-4">
            <p className="text-xs text-stone-500 dark:text-stone-400">{s.label}</p>
            <p className={cn('mt-1 text-sm font-semibold tabular-nums sm:text-lg', s.className)} title={formatMoney(s.value, currency, { sign: s.sign })}>
              {/* Di HP pakai format ringkas (Rp 9,5 jt) agar tidak terpotong */}
              <span className="sm:hidden">{formatMoney(s.value, currency, { sign: s.sign, compact: Math.abs(s.value) >= 100_000_000 })}</span>
              <span className="hidden sm:inline">{formatMoney(s.value, currency, { sign: s.sign })}</span>
            </p>
          </Card>
        ))}
      </div>

      {isLoading ? (
        <LoadingBlock />
      ) : error ? (
        <ErrorBlock error={error} onRetry={() => refetch()} />
      ) : !data?.items.length ? (
        <Card>
          <EmptyState
            icon={ReceiptText}
            title="Tidak ada transaksi"
            description={q || type || categoryId || accountId ? 'Coba ubah filter pencarian.' : 'Catat pemasukan atau pengeluaran pertama Anda.'}
            action={<Button onClick={() => quickAdd.open()}><Plus className="size-4" /> Tambah transaksi</Button>}
          />
        </Card>
      ) : (
        <div className={cn('space-y-4 transition-opacity', isFetching && 'opacity-70')}>
          {groups.map(([date, items]) => {
            const dayNet = items.reduce((s, t) => s + (t.type === 'income' ? t.amount : t.type === 'expense' ? -t.amount : 0), 0);
            return (
              <Card key={date} className="overflow-hidden">
                <div className="flex items-center justify-between border-b border-stone-100 bg-stone-50/70 px-4 py-2 text-xs dark:border-stone-800 dark:bg-stone-800/40">
                  <span className="font-medium text-stone-600 dark:text-stone-300">
                    {date === today ? 'Hari ini · ' : ''}
                    {formatDate(date, 'full')}
                  </span>
                  <span className="tabular-nums text-stone-500">{formatMoney(dayNet, currency, { sign: true })}</span>
                </div>
                <ul className="divide-y divide-stone-100 dark:divide-stone-800">
                  {items.map((t) => (
                    <TransactionRow key={t.id} t={t} currency={currency} onClick={() => quickAdd.open(t)} />
                  ))}
                </ul>
              </Card>
            );
          })}
          <div className="flex flex-col items-center gap-2 py-2 text-sm text-stone-500">
            <span>
              Menampilkan {data.items.length} dari {data.total} transaksi
            </span>
            {data.items.length < data.total && (
              <Button variant="secondary" loading={isFetching} onClick={() => setLimit((l) => l + PAGE)}>
                Muat lebih banyak
              </Button>
            )}
          </div>
        </div>
      )}
    </>
  );
}
