import { StrictMode, Suspense, lazy } from 'react';
import type { ComponentType } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Route, Routes } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import '@fontsource/ibm-plex-sans/400.css';
import '@fontsource/ibm-plex-sans/500.css';
import '@fontsource/ibm-plex-sans/600.css';
import '@fontsource/ibm-plex-sans/700.css';
import './index.css';
import { ToastProvider } from './lib/toast.tsx';
import { QuickAddProvider } from './components/QuickAdd.tsx';
import { Layout } from './components/Layout.tsx';
import { AuthGate } from './components/AuthGate.tsx';
import { EmptyState, LoadingBlock } from './components/ui.tsx';
import { Compass } from 'lucide-react';

/** Code-splitting per halaman (Recharts hanya dimuat saat Dashboard dibuka). */
function lazyPage(loader: () => Promise<Record<string, unknown>>, name: string): ComponentType {
  const Lazy = lazy(async () => ({ default: (await loader())[name] as ComponentType }));
  return function Page() {
    return (
      <Suspense fallback={<LoadingBlock />}>
        <Lazy />
      </Suspense>
    );
  };
}

const DashboardPage = lazyPage(() => import('./features/dashboard/DashboardPage.tsx'), 'DashboardPage');
const TransactionsPage = lazyPage(() => import('./features/transactions/TransactionsPage.tsx'), 'TransactionsPage');
const SubscriptionsPage = lazyPage(() => import('./features/subscriptions/SubscriptionsPage.tsx'), 'SubscriptionsPage');
const AccountsPage = lazyPage(() => import('./features/accounts/AccountsPage.tsx'), 'AccountsPage');
const SettingsPage = lazyPage(() => import('./features/settings/SettingsPage.tsx'), 'SettingsPage');

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 15_000, retry: 1, refetchOnWindowFocus: true },
  },
});

function NotFound() {
  return <EmptyState icon={Compass} title="Halaman tidak ditemukan" description="Periksa kembali alamat yang Anda buka." />;
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <AuthGate>
          <BrowserRouter>
            <QuickAddProvider>
              <Routes>
                <Route element={<Layout />}>
                  <Route index element={<DashboardPage />} />
                  <Route path="transaksi" element={<TransactionsPage />} />
                  <Route path="langganan" element={<SubscriptionsPage />} />
                  <Route path="dompet" element={<AccountsPage />} />
                  <Route path="pengaturan" element={<SettingsPage />} />
                  <Route path="*" element={<NotFound />} />
                </Route>
              </Routes>
            </QuickAddProvider>
          </BrowserRouter>
        </AuthGate>
      </ToastProvider>
    </QueryClientProvider>
  </StrictMode>,
);
