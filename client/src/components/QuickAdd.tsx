/** Konteks "Tambah/ubah transaksi" global, agar form bisa dibuka dari halaman mana pun. */
import { createContext, useCallback, useContext, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { TransactionForm } from '../features/transactions/TransactionForm.tsx';
import type { Transaction } from '../../../shared/types.ts';

interface QuickAddApi {
  open(transaction?: Transaction | null): void;
}

const QuickAddContext = createContext<QuickAddApi | null>(null);

export function QuickAddProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<{ open: boolean; transaction: Transaction | null }>({ open: false, transaction: null });
  const open = useCallback((transaction: Transaction | null = null) => setState({ open: true, transaction }), []);
  const close = useCallback(() => setState((s) => ({ ...s, open: false })), []);
  const api = useMemo(() => ({ open }), [open]);

  return (
    <QuickAddContext.Provider value={api}>
      {children}
      <TransactionForm open={state.open} onClose={close} transaction={state.transaction} />
    </QuickAddContext.Provider>
  );
}

export function useQuickAdd(): QuickAddApi {
  const ctx = useContext(QuickAddContext);
  if (!ctx) throw new Error('useQuickAdd harus dipakai di dalam QuickAddProvider');
  return ctx;
}
