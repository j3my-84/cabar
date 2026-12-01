import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import { CalendarDays, CalendarRange, CircleAlert, LayoutGrid, Plus, Repeat, Wallet } from 'lucide-react';
import { Button, EmptyState, ErrorBlock, LoadingBlock, PageHeader, Segmented, StatCard } from '../../components/ui.tsx';
import { api } from '../../lib/api.ts';
import { useApiMutation, useBaseCurrency, useSubscriptions, useToday } from '../../lib/queries.ts';
import { SubscriptionCard } from './SubscriptionCard.tsx';
import type { SubscriptionActions } from './SubscriptionCard.tsx';
import { SubscriptionForm } from './SubscriptionForm.tsx';
import { PayDialog } from './PayDialog.tsx';
import { PaymentHistory } from './PaymentHistory.tsx';
import { RenewalCalendar } from './RenewalCalendar.tsx';
import { formatMoney } from '../../../../shared/format.ts';
import type { Subscription, SubscriptionStatus } from '../../../../shared/types.ts';

type KindFilter = 'all' | 'subscription' | 'bill';
type StatusFilter = 'active' | 'inactive' | 'all';

const STATUS_TOAST: Record<SubscriptionStatus, string> = {
  active: 'diaktifkan kembali',
  paused: 'dijeda (pengingat berhenti sementara)',
  cancelled: 'ditandai dibatalkan',
};

export function SubscriptionsPage() {
  const today = useToday();
  const baseCurrency = useBaseCurrency();
  const { data, isLoading, error, refetch } = useSubscriptions();
  const [params, setParams] = useSearchParams();
  const [kind, setKind] = useState<KindFilter>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('active');
  const [view, setView] = useState<'list' | 'calendar'>('list');
  const [editing, setEditing] = useState<{ open: boolean; sub: Subscription | null }>({ open: false, sub: null });
  const [paying, setPaying] = useState<Subscription | null>(null);
  const [history, setHistory] = useState<Subscription | null>(null);
  const focusId = Number(params.get('fokus')) || null;

  const setStatus = useApiMutation(
    ({ sub, status }: { sub: Subscription; status: SubscriptionStatus }) =>
      api.post<Subscription>(`/subscriptions/${sub.id}/status`, { status }),
    { success: (s, v) => `${s.name} ${STATUS_TOAST[v.status]}` },
  );
  const remove = useApiMutation((sub: Subscription) => api.del(`/subscriptions/${sub.id}`), {
    success: (_r, sub) => `${sub.name} dihapus`,
  });

  const actions: SubscriptionActions = {
    onPay: setPaying,
    onEdit: (sub) => setEditing({ open: true, sub }),
    onHistory: setHistory,
    onStatus: (sub, status) => {
      if (status === 'cancelled' && !confirm(`Tandai ${sub.name} sebagai dibatalkan? Pengingat akan berhenti.`)) return;
      setStatus.mutate({ sub, status });
    },
    onDelete: (sub) => {
      if (confirm(`Hapus ${sub.name}? Riwayat transaksi pembayarannya tetap disimpan.`)) remove.mutate(sub);
    },
  };

  // Dari notifikasi: tampilkan & sorot kartu yang dimaksud.
  useEffect(() => {
    if (!focusId || !data) return;
    const target = data.find((s) => s.id === focusId);
    if (!target) return;
    setView('list');
    setKind('all');
    if (target.status !== 'active') setStatusFilter('all');
    const t = setTimeout(() => document.getElementById(`sub-${focusId}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 100);
    const clear = setTimeout(() => setParams({}, { replace: true }), 4000);
    return () => {
      clearTimeout(t);
      clearTimeout(clear);
    };
  }, [focusId, data, setParams]);

  const filtered = useMemo(
    () =>
      (data ?? []).filter(
        (s) =>
          (kind === 'all' || s.kind === kind) &&
          (statusFilter === 'all' || (statusFilter === 'active' ? s.status === 'active' : s.status !== 'active')),
      ),
    [data, kind, statusFilter],
  );

  const active = (data ?? []).filter((s) => s.status === 'active');
  const monthly = active.reduce((sum, s) => sum + s.monthlyCost, 0);
  const dueSoon = active.filter((s) => s.daysLeft >= 0 && s.daysLeft <= 7);
  const overdue = active.filter((s) => s.daysLeft < 0);
  const counts = {
    all: data?.length ?? 0,
    subscription: data?.filter((s) => s.kind === 'subscription').length ?? 0,
    bill: data?.filter((s) => s.kind === 'bill').length ?? 0,
  };

  return (
    <>
      <PageHeader
        title="Langganan & Tagihan"
        description="Semua pembayaran berulang beserta pengingat jatuh tempo."
        actions={
          <Button onClick={() => setEditing({ open: true, sub: null })}>
            <Plus className="size-4" /> Tambah
          </Button>
        }
      />

      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard
          label="Aktif"
          value={active.length}
          sub={`${active.filter((s) => s.kind === 'subscription').length} langganan · ${active.filter((s) => s.kind === 'bill').length} tagihan`} icon={Repeat} />
        <StatCard label="Biaya per bulan" value={formatMoney(monthly, baseCurrency, { compact: monthly >= 100_000_000 })} sub={`≈ ${formatMoney(monthly * 12, baseCurrency, { compact: true })} per tahun`} icon={Wallet} />
        <StatCard label="Jatuh tempo ≤ 7 hari" value={dueSoon.length} sub={dueSoon.slice(0, 2).map((s) => s.name).join(', ') || 'Aman'} icon={CalendarDays} />
        <StatCard label="Terlewat / kedaluwarsa" value={overdue.length} sub={overdue.slice(0, 2).map((s) => s.name).join(', ') || 'Tidak ada'} icon={CircleAlert} />
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Segmented<KindFilter>
          value={kind}
          onChange={setKind}
          options={[
            { value: 'all', label: `Semua (${counts.all})` },
            { value: 'subscription', label: 'Aplikasi' },
            { value: 'bill', label: 'Tagihan' },
          ]}
        />
        {view === 'list' && (
          <Segmented<StatusFilter>
            value={statusFilter}
            onChange={setStatusFilter}
            options={[
              { value: 'active', label: 'Aktif' },
              { value: 'inactive', label: 'Dijeda/batal' },
              { value: 'all', label: 'Semua' },
            ]}
          />
        )}
        <Segmented
          className="ml-auto"
          value={view}
          onChange={setView}
          options={[
            { value: 'list', label: <span className="flex items-center gap-1.5"><LayoutGrid className="size-4" />Daftar</span> },
            { value: 'calendar', label: <span className="flex items-center gap-1.5"><CalendarRange className="size-4" />Kalender</span> },
          ]}
        />
      </div>

      {isLoading ? (
        <LoadingBlock />
      ) : error ? (
        <ErrorBlock error={error} onRetry={() => refetch()} />
      ) : view === 'calendar' ? (
        <RenewalCalendar
          subs={(data ?? []).filter((s) => kind === 'all' || s.kind === kind)}
          today={today}
          baseCurrency={baseCurrency}
          onSelect={(s) => setEditing({ open: true, sub: s })}
        />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={Repeat}
          title={data?.length ? 'Tidak ada item untuk filter ini' : 'Belum ada langganan'}
          description="Tambahkan Netflix, Spotify, domain, listrik, internet, dan pembayaran rutin lain agar CaBar bisa mengingatkan sebelum jatuh tempo."
          action={
            <Button onClick={() => setEditing({ open: true, sub: null })}>
              <Plus className="size-4" /> Tambah langganan
            </Button>
          }
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map((s) => (
            <SubscriptionCard key={s.id} sub={s} today={today} baseCurrency={baseCurrency} highlighted={s.id === focusId} actions={actions} />
          ))}
        </div>
      )}

      <SubscriptionForm open={editing.open} subscription={editing.sub} onClose={() => setEditing((e) => ({ ...e, open: false }))} />
      <PayDialog sub={paying} onClose={() => setPaying(null)} />
      <PaymentHistory sub={history} onClose={() => setHistory(null)} />
    </>
  );
}
