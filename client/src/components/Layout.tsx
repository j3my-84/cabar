import { NavLink, Outlet, useLocation } from 'react-router';
import { ArrowLeftRight, LayoutDashboard, LogOut, Plus, Repeat, Settings, Wallet } from 'lucide-react';
import { NotificationBell } from './NotificationBell.tsx';
import { useQuickAdd } from './QuickAdd.tsx';
import { Button, cn } from './ui.tsx';
import { useNotifications, useSession, useToday } from '../lib/queries.ts';
import { logout } from './AuthGate.tsx';
import { useBrowserNotifications } from '../lib/useBrowserNotifications.ts';
import { formatDate } from '../../../shared/format.ts';

const NAV = [
  { to: '/', label: 'Dashboard', short: 'Beranda', icon: LayoutDashboard, end: true },
  { to: '/transaksi', label: 'Transaksi', short: 'Transaksi', icon: ArrowLeftRight },
  { to: '/langganan', label: 'Langganan & Tagihan', short: 'Langganan', icon: Repeat },
  { to: '/dompet', label: 'Dompet', short: 'Dompet', icon: Wallet },
  { to: '/pengaturan', label: 'Pengaturan', short: 'Atur', icon: Settings },
];

function Logo() {
  return (
    <div className="flex items-center gap-2.5">
      <img src="/favicon.svg" alt="" className="size-8" />
      <div className="leading-tight">
        <p className="font-bold tracking-tight text-stone-900 dark:text-white">CaBar</p>
        <p className="text-[11px] text-stone-500 dark:text-stone-400">Catat Bayar</p>
      </div>
    </div>
  );
}

export function Layout() {
  const location = useLocation();
  const quickAdd = useQuickAdd();
  const today = useToday();
  const { data: notifications } = useNotifications();
  const { data: session } = useSession();
  useBrowserNotifications(notifications?.items);

  const current = NAV.find((n) => (n.end ? location.pathname === n.to : location.pathname.startsWith(n.to)));

  return (
    <div className="min-h-dvh md:pl-64">
      {/* Sidebar desktop */}
      <aside className="fixed inset-y-0 left-0 hidden w-64 flex-col border-r border-stone-200 bg-paper px-4 py-5 md:flex dark:border-stone-800 dark:bg-night">
        <div className="px-2">
          <Logo />
        </div>
        <nav className="mt-8 flex flex-1 flex-col gap-1" aria-label="Navigasi utama">
          {NAV.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                cn(
                  'flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
                  isActive
                    ? 'bg-white text-brand-800 shadow-sm ring-1 ring-stone-200 dark:bg-stone-900 dark:text-brand-300 dark:ring-stone-800'
                    : 'text-stone-600 hover:bg-stone-200/50 hover:text-stone-900 dark:text-stone-400 dark:hover:bg-stone-900 dark:hover:text-stone-200',
                )
              }
            >
              <item.icon className="size-5" aria-hidden />
              {item.label}
            </NavLink>
          ))}
        </nav>
        <div className="flex items-center justify-between gap-2 px-3">
          <p className="text-xs text-stone-400">{formatDate(today, 'full')}</p>
          {session?.required && session.authenticated && (
            <button
              type="button"
              onClick={() => void logout()}
              className="flex items-center gap-1 rounded-md px-1.5 py-1 text-xs text-stone-500 hover:bg-stone-200/60 hover:text-stone-800 dark:hover:bg-stone-800 dark:hover:text-stone-200"
              title={`Keluar (${session.user})`}
            >
              <LogOut className="size-3.5" aria-hidden /> Keluar
            </button>
          )}
        </div>
      </aside>

      {/* Top bar */}
      <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-stone-200 bg-paper/90 px-4 backdrop-blur md:px-8 dark:border-stone-800 dark:bg-night/90">
        <div className="md:hidden">
          <Logo />
        </div>
        <p className="hidden text-sm font-medium text-stone-500 md:block dark:text-stone-400">{current?.label}</p>
        <div className="ml-auto flex items-center gap-1.5">
          <NotificationBell />
          <Button onClick={() => quickAdd.open()} aria-label="Tambah transaksi">
            <Plus className="size-4" />
            <span className="hidden sm:inline">Transaksi</span>
          </Button>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 pt-6 pb-28 md:px-8 md:pb-12">
        <Outlet />
      </main>

      {/* Navigasi bawah (HP) */}
      <nav
        aria-label="Navigasi utama"
        className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-stone-200 bg-paper/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden dark:border-stone-800 dark:bg-night/95"
      >
        {NAV.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            className={({ isActive }) =>
              cn(
                'flex flex-col items-center gap-0.5 py-2 text-[11px] font-medium',
                isActive ? 'text-brand-600 dark:text-brand-400' : 'text-stone-500 dark:text-stone-400',
              )
            }
          >
            <item.icon className="size-5" aria-hidden />
            {item.short}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
