import { useEffect, useState } from 'react';
import { parseMoneyInput } from '../../../shared/money.ts';
import { cn, inputClassWith } from './ui.tsx';

const SYMBOLS: Record<string, string> = {
  IDR: 'Rp',
  USD: '$',
  EUR: '€',
  SGD: 'S$',
  MYR: 'RM',
  JPY: '¥',
  GBP: '£',
  AUD: 'A$',
};

export function currencySymbol(currency: string): string {
  return SYMBOLS[currency] ?? currency;
}

const plain = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 2 });

function formatPlain(cents: number): string {
  return plain.format(cents / 100);
}

/**
 * Input nominal yang toleran format: "150000", "150.000", "1.500.000,50", "19.99".
 * Nilai keluar dalam sen (integer) atau null bila kosong/tidak valid.
 */
export function MoneyInput({
  value,
  onChange,
  currency = 'IDR',
  id,
  placeholder = '0',
  allowNegative = false,
  invalid,
}: {
  value: number | null;
  onChange: (cents: number | null) => void;
  currency?: string;
  id?: string;
  placeholder?: string;
  allowNegative?: boolean;
  invalid?: boolean;
}) {
  const [text, setText] = useState(() => (value != null ? formatPlain(value) : ''));

  // Sinkronkan bila nilai diubah dari luar (mis. form di-reset).
  useEffect(() => {
    if (parseMoneyInput(text) !== value) setText(value != null ? formatPlain(value) : '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  return (
    <div className="relative">
      <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-sm font-medium text-stone-500">
        {currencySymbol(currency)}
      </span>
      <input
        id={id}
        inputMode="decimal"
        autoComplete="off"
        placeholder={placeholder}
        value={text}
        aria-invalid={invalid || undefined}
        className={inputClassWith(cn('pl-11 text-base font-semibold tabular-nums', invalid && 'ring-red-400 dark:ring-red-500'))}
        onChange={(e) => {
          const raw = allowNegative ? e.target.value : e.target.value.replace(/-/g, '');
          setText(raw);
          onChange(parseMoneyInput(raw));
        }}
        onBlur={() => {
          const cents = parseMoneyInput(text);
          if (cents != null) setText(formatPlain(cents));
        }}
      />
    </div>
  );
}
