import { useState } from 'react';
import { Link } from 'react-router';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import {
  ArrowDownLeft,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  Repeat,
  Table2,
  Wallet,
  ChartColumn,
} from 'lucide-react';
import { Avatar, Badge, Button, Card, CardHeader, EmptyState, ErrorBlock, LoadingBlock, StatCard, cn } from '../../components/ui.tsx';
import { useQuickAdd } from '../../components/QuickAdd.tsx';
import { useDashboard, useToday } from '../../lib/queries.ts';
import { PayDialog } from '../subscriptions/PayDialog.tsx';
import { STATUS_TONE, statusLabel } from '../subscriptions/status.ts';
import { TransactionRow } from '../transactions/TransactionRow.tsx';
import { ExchangeRatesCard } from './ExchangeRatesCard.tsx';
import { shiftMonth } from '../../../../shared/dates.ts';
import { formatCycle, formatMoney, formatMonth } from '../../../../shared/format.ts';
import type { DashboardData, Subscription } from '../../../../shared/types.ts';

export function DashboardPage() {
  const today = useToday();
  const thisMonth = today.slice(0, 7);
  const [month, setMonth] = useState(thisMonth);
  const { data, isLoading, error, refetch } = useDashboard(month);
  const [paying, setPaying] = useState<Subscription | null>(null);
  const quickAdd = useQuickAdd();

  if (isLoading) return <LoadingBlock />;
  if (error || !data) return <ErrorBlock error={error} onRetry={() => refetch()} />;
  const cur = data.baseCurrency;
  const isCurrent = month === thisMonth;

  return (
    <>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Ringkasan</h1>
          <p className="text-sm text-stone-500 dark:text-stone-400">Keuangan & langganan Anda dalam satu tampilan.</p>
        </div>
        <div className="flex items-center gap-1 rounded-xl border border-stone-200 bg-white p-1 dark:border-stone-800 dark:bg-stone-900">
          <Button variant="ghost" size="icon" onClick={() => setMonth(shiftMonth(month, -1))} aria-label="Bulan sebelumnya">
            <ChevronLeft className="size-4" />
          </Button>
          <span className="min-w-32 text-center text-sm font-medium capitalize">{formatMonth(month)}</span>
          <Button variant="ghost" size="icon" onClick={() => setMonth(shiftMonth(month, 1))} disabled={isCurrent} aria-label="Bulan berikutnya">
            <ChevronRight className="size-4" />
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard emphasis label="Total saldo" value={formatMoney(data.totalBalance, cur)} sub="Semua dompet aktif" icon={Wallet} />
        <StatCard label="Pemasukan" value={formatMoney(data.income, cur)} sub={formatMonth(month)} icon={ArrowDownLeft} />
        <StatCard
          label="Pengeluaran"
          value={formatMoney(data.expense, cur)}
          sub={`Selisih ${formatMoney(data.net, cur, { sign: true })}`}
          icon={ArrowUpRight}
         
        />
        <StatCard
          label="Langganan / bulan"
          value={formatMoney(data.subscriptions.monthlyTotal, cur)}
          sub={`${data.subscriptions.activeCount} aktif · ≈ ${formatMoney(data.subscriptions.yearlyTotal, cur, { compact: true })}/thn`}
          icon={Repeat}
         
        />
      </div>

      {data.overdue.length > 0 && (
        <div role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 p-4 dark:border-red-900/60 dark:bg-red-950/40">
          <div className="flex items-center gap-2 font-medium text-red-800 dark:text-red-200">
            <CircleAlert className="size-5" aria-hidden />
            {data.overdue.length} item lewat jatuh tempo atau kedaluwarsa
          </div>
          <ul className="mt-3 space-y-2">
            {data.overdue.map((s) => (
              <li key={s.id} className="flex items-center justify-between gap-3 rounded-xl bg-white/70 px-3 py-2 dark:bg-stone-900/60">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{s.name}</p>
                  <p className="text-xs text-red-700 dark:text-red-300">{statusLabel(s)} · {formatMoney(s.amount, s.currency)}</p>
                </div>
                <Button size="sm" onClick={() => setPaying(s)}>
                  {s.autoRenew ? 'Tandai lunas' : 'Perpanjang'}
                </Button>
              </li>
            ))}
          </ul>
        </div>
      )}

      <ExchangeRatesCard className="mt-4" />

      <div className="mt-6 grid gap-4 lg:grid-cols-5">
        <Card className="lg:col-span-3">
          <CardHeader
            title="Segera jatuh tempo"
            description="30 hari ke depan"
            actions={
              <Link to="/langganan" className="text-sm font-medium text-brand-600 hover:underline dark:text-brand-400">
                Lihat semua
              </Link>
            }
          />
          {data.upcoming.length === 0 ? (
            <EmptyState icon={Repeat} title="Tidak ada jatuh tempo dalam 30 hari" description="Tambahkan langganan agar CaBar bisa mengingatkan Anda." />
          ) : (
            <ul className="mt-3 divide-y divide-stone-100 dark:divide-stone-800">
              {data.upcoming.slice(0, 7).map((s) => (
                <li key={s.id} className="flex items-center gap-3 px-5 py-3">
                  <Avatar name={s.name} color={s.color} size="sm" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">
                      {s.name} {s.isTrial && <Badge tone="sky">Trial</Badge>}
                    </p>
                    <p className="text-xs text-stone-500 dark:text-stone-400">
                      {formatMoney(s.amount, s.currency)} / {formatCycle(s.intervalUnit, s.intervalCount)}
                      {s.accountName ? ` · ${s.accountName}` : ''}
                    </p>
                  </div>
                  <Badge tone={STATUS_TONE[s.displayStatus]}>{statusLabel(s)}</Badge>
                  <Button size="sm" variant="secondary" className="hidden sm:inline-flex" onClick={() => setPaying(s)}>
                    Lunas
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <CategoryBreakdown data={data} />

        <CashflowChart data={data} />

        <Card className="lg:col-span-2">
          <CardHeader
            title="Transaksi terbaru"
            actions={
              <Link to="/transaksi" className="text-sm font-medium text-brand-600 hover:underline dark:text-brand-400">
                Semua
              </Link>
            }
          />
          {data.recentTransactions.length === 0 ? (
            <EmptyState
              icon={Wallet}
              title="Belum ada transaksi"
              action={<Button size="sm" onClick={() => quickAdd.open()}>Catat transaksi pertama</Button>}
            />
          ) : (
            <ul className="mt-2 divide-y divide-stone-100 dark:divide-stone-800">
              {data.recentTransactions.map((t) => (
                <TransactionRow key={t.id} t={t} currency={cur} onClick={() => quickAdd.open(t)} compact />
              ))}
            </ul>
          )}
        </Card>
      </div>

      <PayDialog sub={paying} onClose={() => setPaying(null)} />
    </>
  );
}

/** Pengeluaran per kategori: daftar bar horizontal terurut (lebih mudah dibandingkan daripada donut). */
function CategoryBreakdown({ data }: { data: DashboardData }) {
  const total = data.categoryBreakdown.reduce((s, c) => s + c.total, 0);
  const max = data.categoryBreakdown[0]?.total ?? 0;
  const top = data.categoryBreakdown.slice(0, 6);
  const rest = data.categoryBreakdown.slice(6);
  const rows = rest.length
    ? [...top, { categoryId: -1, name: `Lainnya (${rest.length} kategori)`, color: '#94a3b8', total: rest.reduce((s, c) => s + c.total, 0) }]
    : top;

  return (
    <Card className="lg:col-span-2">
      <CardHeader title="Pengeluaran per kategori" description={formatMonth(data.month)} />
      {rows.length === 0 ? (
        <EmptyState icon={ChartColumn} title="Belum ada pengeluaran" />
      ) : (
        <ul className="space-y-3 px-5 pt-4 pb-5">
          {rows.map((c) => {
            const pct = total ? Math.round((c.total / total) * 100) : 0;
            return (
              <li key={c.categoryId ?? 'none'}>
                <div className="mb-1 flex items-baseline justify-between gap-2 text-sm">
                  <span className="flex min-w-0 items-center gap-2">
                    <span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: c.color }} aria-hidden />
                    <span className="truncate text-stone-700 dark:text-stone-300">{c.name}</span>
                  </span>
                  <span className="shrink-0 tabular-nums">
                    <span className="font-medium">{formatMoney(c.total, data.baseCurrency)}</span>
                    <span className="ml-1.5 text-xs text-stone-500">{pct}%</span>
                  </span>
                </div>
                <div className="h-2 rounded-full bg-stone-100 dark:bg-stone-800">
                  <div
                    className="h-full rounded-full"
                    style={{ width: `${Math.max(2, (c.total / (c.categoryId === -1 ? total : max)) * 100)}%`, backgroundColor: 'var(--chart-bar)' }}
                  />
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

const compactNumber = new Intl.NumberFormat('id-ID', { notation: 'compact', maximumFractionDigits: 1 });

/** Arus kas 6 bulan: dua seri (pemasukan & pengeluaran), satu sumbu, legenda + tooltip + tampilan tabel. */
function CashflowChart({ data }: { data: DashboardData }) {
  const [asTable, setAsTable] = useState(false);
  const rows = data.trend.map((t) => ({
    month: t.month,
    label: formatMonth(t.month, 'monthShort'),
    income: t.income / 100,
    expense: t.expense / 100,
  }));
  const hasData = rows.some((r) => r.income || r.expense);

  return (
    <Card className="lg:col-span-3">
      <CardHeader
        title="Arus kas 6 bulan"
        description="Pemasukan dan pengeluaran per bulan"
        actions={
          <Button variant="ghost" size="sm" onClick={() => setAsTable((v) => !v)} aria-pressed={asTable}>
            {asTable ? <ChartColumn className="size-4" /> : <Table2 className="size-4" />}
            {asTable ? 'Grafik' : 'Tabel'}
          </Button>
        }
      />
      <div className="flex items-center gap-4 px-5 pt-3 text-xs text-stone-600 dark:text-stone-300">
        <span className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-sm" style={{ backgroundColor: 'var(--chart-income)' }} aria-hidden /> Pemasukan
        </span>
        <span className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-sm" style={{ backgroundColor: 'var(--chart-expense)' }} aria-hidden /> Pengeluaran
        </span>
      </div>
      {!hasData ? (
        <EmptyState icon={ChartColumn} title="Belum ada data" />
      ) : asTable ? (
        <div className="overflow-x-auto px-5 pt-3 pb-5">
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-stone-500">
              <tr>
                <th className="py-2 font-medium">Bulan</th>
                <th className="py-2 text-right font-medium">Pemasukan</th>
                <th className="py-2 text-right font-medium">Pengeluaran</th>
                <th className="py-2 text-right font-medium">Selisih</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100 tabular-nums dark:divide-stone-800">
              {data.trend.map((t) => (
                <tr key={t.month}>
                  <td className="py-2 capitalize">{formatMonth(t.month)}</td>
                  <td className="py-2 text-right">{formatMoney(t.income, data.baseCurrency)}</td>
                  <td className="py-2 text-right">{formatMoney(t.expense, data.baseCurrency)}</td>
                  <td className={cn('py-2 text-right font-medium', t.income - t.expense < 0 && 'text-red-600 dark:text-red-400')}>
                    {formatMoney(t.income - t.expense, data.baseCurrency, { sign: true })}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="h-64 px-2 pt-2 pb-4" role="img" aria-label="Grafik batang pemasukan dan pengeluaran 6 bulan terakhir">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={rows} barGap={2} barCategoryGap="28%" margin={{ top: 8, right: 12, left: 4, bottom: 0 }}>
              <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
              <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fill: 'var(--chart-axis)', fontSize: 12 }} />
              <YAxis
                tickLine={false}
                axisLine={false}
                width={52}
                tick={{ fill: 'var(--chart-axis)', fontSize: 12 }}
                tickFormatter={(v: number) => compactNumber.format(v)}
              />
              <Tooltip
                cursor={{ fill: 'var(--chart-grid)', opacity: 0.5 }}
                formatter={(value, name) => [formatMoney(Math.round(Number(value) * 100), data.baseCurrency), name]}
                labelFormatter={(_label, payload) => {
                  const m = payload?.[0]?.payload?.month as string | undefined;
                  return m ? formatMonth(m) : '';
                }}
                contentStyle={{ borderRadius: 12, border: '1px solid var(--chart-grid)', fontSize: 12 }}
              />
              <Bar dataKey="income" name="Pemasukan" fill="var(--chart-income)" radius={[4, 4, 0, 0]} maxBarSize={24} />
              <Bar dataKey="expense" name="Pengeluaran" fill="var(--chart-expense)" radius={[4, 4, 0, 0]} maxBarSize={24} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </Card>
  );
}
