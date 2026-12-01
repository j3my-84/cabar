/** Komponen UI dasar (tanpa library komponen, hanya Tailwind). */
import { useEffect, useId, useRef, useState } from 'react';
import type {
  ButtonHTMLAttributes,
  InputHTMLAttributes,
  ReactNode,
  SelectHTMLAttributes,
  TextareaHTMLAttributes,
} from 'react';
import type { LucideIcon } from 'lucide-react';
import { Loader2 } from 'lucide-react';
import { twMerge } from 'tailwind-merge';

/**
 * Gabungkan kelas Tailwind. `twMerge` membuang utilitas yang bentrok sehingga kelas
 * terakhir benar-benar menang (mis. `bg-white` + `bg-brand-800` → `bg-brand-800`).
 */
export function cn(...classes: Array<string | false | null | undefined>): string {
  return twMerge(classes.filter(Boolean).join(' '));
}

// ── Button ──────────────────────────────────────────────
const BUTTON_VARIANTS = {
  primary: 'bg-brand-600 text-white shadow-sm hover:bg-brand-500',
  secondary:
    'bg-white text-stone-700 ring-1 ring-inset ring-stone-300 hover:bg-stone-50 dark:bg-stone-800 dark:text-stone-200 dark:ring-stone-700 dark:hover:bg-stone-700',
  ghost: 'text-stone-600 hover:bg-stone-100 dark:text-stone-300 dark:hover:bg-stone-800',
  danger: 'bg-red-600 text-white shadow-sm hover:bg-red-500',
  success: 'bg-emerald-600 text-white shadow-sm hover:bg-emerald-500',
  dangerGhost: 'text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/50',
};
const BUTTON_SIZES = {
  sm: 'h-8 gap-1.5 px-3 text-sm',
  md: 'h-10 gap-2 px-4 text-sm',
  icon: 'size-9',
};

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: keyof typeof BUTTON_VARIANTS;
  size?: keyof typeof BUTTON_SIZES;
  loading?: boolean;
}

/** Kelas tombol; juga dipakai untuk <a>/<label> yang tampil seperti tombol. */
export function buttonClass(variant: keyof typeof BUTTON_VARIANTS = 'primary', size: keyof typeof BUTTON_SIZES = 'md', className?: string) {
  return cn(
    'inline-flex shrink-0 cursor-pointer items-center justify-center rounded-lg font-medium transition-colors',
    'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500',
    'disabled:pointer-events-none disabled:opacity-50',
    BUTTON_VARIANTS[variant],
    BUTTON_SIZES[size],
    className,
  );
}

export function Button({ variant = 'primary', size = 'md', loading, className, children, disabled, type = 'button', ...props }: ButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      className={buttonClass(variant, size, className)}
      {...props}
    >
      {loading && <Loader2 className="size-4 animate-spin" aria-hidden />}
      {children}
    </button>
  );
}

// ── Card ────────────────────────────────────────────────
export function Card({ className, children, ...props }: { className?: string; children: ReactNode; id?: string }) {
  return (
    <div
      className={cn(
        'rounded-xl border border-stone-200 bg-white shadow-sm dark:border-stone-800 dark:bg-stone-900',
        className,
      )}
      {...props}
    >
      {children}
    </div>
  );
}

export function CardHeader({ title, description, actions }: { title: ReactNode; description?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-2 px-5 pt-5">
      <div className="min-w-0">
        <h2 className="font-semibold text-stone-900 dark:text-stone-100">{title}</h2>
        {description && <p className="mt-0.5 text-sm text-stone-500 dark:text-stone-400">{description}</p>}
      </div>
      {actions && <div className="flex items-center gap-2">{actions}</div>}
    </div>
  );
}

// ── Badge ───────────────────────────────────────────────
const BADGE_TONES = {
  slate: 'bg-stone-100 text-stone-700 ring-stone-500/20 dark:bg-stone-800 dark:text-stone-300 dark:ring-stone-400/20',
  amber: 'bg-amber-50 text-amber-800 ring-amber-600/25 dark:bg-amber-400/10 dark:text-amber-300 dark:ring-amber-400/25',
  orange: 'bg-orange-50 text-orange-800 ring-orange-600/25 dark:bg-orange-400/10 dark:text-orange-300 dark:ring-orange-400/25',
  rose: 'bg-red-50 text-red-700 ring-red-600/25 dark:bg-red-400/10 dark:text-red-300 dark:ring-red-400/25',
  emerald: 'bg-emerald-50 text-emerald-700 ring-emerald-600/25 dark:bg-emerald-400/10 dark:text-emerald-300 dark:ring-emerald-400/25',
  sky: 'bg-sky-50 text-sky-700 ring-sky-600/25 dark:bg-sky-400/10 dark:text-sky-300 dark:ring-sky-400/25',
  brand: 'bg-brand-50 text-brand-700 ring-brand-600/25 dark:bg-brand-400/10 dark:text-brand-300 dark:ring-brand-400/25',
};
export type BadgeTone = keyof typeof BADGE_TONES;

export function Badge({ tone = 'slate', children, className }: { tone?: BadgeTone; children: ReactNode; className?: string }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 whitespace-nowrap rounded-md px-1.5 py-0.5 text-xs font-medium ring-1 ring-inset',
        BADGE_TONES[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

// ── Form controls ───────────────────────────────────────
export const inputClass = cn(
  'block w-full rounded-lg border-0 bg-white px-3 py-2 text-sm text-stone-900 shadow-sm',
  'ring-1 ring-inset ring-stone-300 placeholder:text-stone-400',
  'focus:ring-2 focus:ring-inset focus:ring-brand-500 focus:outline-none',
  'disabled:cursor-not-allowed disabled:opacity-60',
  'dark:bg-stone-800 dark:text-stone-100 dark:ring-stone-700',
);

/**
 * Kelas input + override (lebar, padding, ukuran teks). Lewat `cn` sehingga bentrok
 * diselesaikan: di Tailwind, urutan di CSS (bukan di atribut `class`) yang menentukan pemenang.
 */
export function inputClassWith(className?: string): string {
  return cn(inputClass, className);
}

export function Input({ className, ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return <input className={inputClassWith(className)} {...props} />;
}

export function Select({ className, children, ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select className={inputClassWith(cn('pr-8', className))} {...props}>
      {children}
    </select>
  );
}

export function Textarea({ className, ...props }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className={inputClassWith(cn('min-h-20', className))} {...props} />;
}

export function Field({
  label,
  hint,
  error,
  children,
  htmlFor,
  className,
}: {
  label: ReactNode;
  hint?: ReactNode;
  error?: string | null;
  children: ReactNode;
  htmlFor?: string;
  className?: string;
}) {
  return (
    <div className={className}>
      <label htmlFor={htmlFor} className="mb-1.5 block text-sm font-medium text-stone-700 dark:text-stone-300">
        {label}
      </label>
      {children}
      {error ? (
        <p className="mt-1 text-xs text-red-600 dark:text-red-400">{error}</p>
      ) : hint ? (
        <p className="mt-1 text-xs text-stone-500 dark:text-stone-400">{hint}</p>
      ) : null}
    </div>
  );
}

/** Kontrol segmen (pengganti radio), mis. Pengeluaran | Pemasukan | Transfer. */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
  className,
  size = 'md',
}: {
  options: Array<{ value: T; label: ReactNode; activeClass?: string }>;
  value: T;
  onChange: (v: T) => void;
  className?: string;
  size?: 'sm' | 'md';
}) {
  return (
    <div
      role="radiogroup"
      className={cn('inline-flex rounded-lg bg-stone-100 p-1 dark:bg-stone-800', className)}
    >
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(o.value)}
            className={cn(
              'flex-1 whitespace-nowrap rounded-md font-medium transition-colors',
              size === 'sm' ? 'px-2.5 py-1 text-xs' : 'px-3 py-1.5 text-sm',
              active
                ? cn('bg-white shadow-sm dark:bg-stone-950', o.activeClass ?? 'text-stone-900 dark:text-white')
                : 'text-stone-500 hover:text-stone-800 dark:text-stone-400 dark:hover:text-stone-200',
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

export function Toggle({
  checked,
  onChange,
  label,
  description,
  disabled,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: ReactNode;
  description?: ReactNode;
  disabled?: boolean;
}) {
  const id = useId();
  return (
    <div className={cn('flex items-start justify-between gap-4', disabled && 'opacity-50')}>
      <div className="min-w-0">
        <label htmlFor={id} className="text-sm font-medium text-stone-700 dark:text-stone-300">
          {label}
        </label>
        {description && <p className="text-xs text-stone-500 dark:text-stone-400">{description}</p>}
      </div>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={cn(
          'relative inline-flex h-6 w-11 shrink-0 rounded-full transition-colors',
          'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500',
          checked ? 'bg-brand-600' : 'bg-stone-300 dark:bg-stone-700',
        )}
      >
        <span
          className={cn(
            'absolute top-0.5 left-0.5 size-5 rounded-full bg-white shadow transition-transform',
            checked && 'translate-x-5',
          )}
        />
      </button>
    </div>
  );
}

export const COLOR_SWATCHES = [
  '#6366f1', '#8b5cf6', '#ec4899', '#ef4444', '#f97316', '#eab308',
  '#22c55e', '#10b981', '#14b8a6', '#06b6d4', '#3b82f6', '#64748b',
];

export function ColorPicker({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      {COLOR_SWATCHES.map((c) => (
        <button
          key={c}
          type="button"
          onClick={() => onChange(c)}
          aria-label={`Warna ${c}`}
          aria-pressed={value.toLowerCase() === c}
          className={cn(
            'size-7 rounded-full ring-offset-2 ring-offset-white transition dark:ring-offset-stone-900',
            value.toLowerCase() === c ? 'ring-2 ring-stone-900 dark:ring-white' : 'hover:scale-110',
          )}
          style={{ backgroundColor: c }}
        />
      ))}
      <label className="relative size-7 cursor-pointer overflow-hidden rounded-full ring-1 ring-stone-300 dark:ring-stone-600" title="Warna lain">
        <input type="color" value={value} onChange={(e) => onChange(e.target.value)} className="absolute inset-0 size-full cursor-pointer opacity-0" />
        <span className="block size-full" style={{ background: 'conic-gradient(red, yellow, lime, aqua, blue, magenta, red)' }} />
      </label>
    </div>
  );
}

// ── Layout helpers ──────────────────────────────────────
export function PageHeader({ title, description, actions }: { title: string; description?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-stone-900 dark:text-white">{title}</h1>
        {description && <p className="mt-1 text-sm text-stone-500 dark:text-stone-400">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function EmptyState({ icon: Icon, title, description, action }: { icon: LucideIcon; title: string; description?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center px-6 py-12 text-center">
      <div className="mb-3 rounded-full bg-stone-100 p-3 dark:bg-stone-800">
        <Icon className="size-6 text-stone-500" aria-hidden />
      </div>
      <h3 className="font-medium text-stone-900 dark:text-stone-100">{title}</h3>
      {description && <p className="mt-1 max-w-sm text-sm text-stone-500 dark:text-stone-400">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function Spinner({ className }: { className?: string }) {
  return <Loader2 className={cn('size-5 animate-spin text-stone-400', className)} aria-label="Memuat" />;
}

export function LoadingBlock({ label = 'Memuat data…' }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-2 py-16 text-sm text-stone-500">
      <Spinner /> {label}
    </div>
  );
}

export function ErrorBlock({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  return (
    <Card className="p-6 text-center">
      <p className="text-sm text-red-600 dark:text-red-400">{error instanceof Error ? error.message : 'Gagal memuat data'}</p>
      {onRetry && (
        <Button variant="secondary" size="sm" className="mt-3" onClick={onRetry}>
          Coba lagi
        </Button>
      )}
    </Card>
  );
}

/** Lingkaran berwarna dengan inisial, untuk langganan/dompet. */
export function Avatar({ name, color, size = 'md' }: { name: string; color: string; size?: 'sm' | 'md' }) {
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join('');
  return (
    <div
      aria-hidden
      className={cn(
        'flex shrink-0 items-center justify-center rounded-xl font-semibold text-white',
        size === 'sm' ? 'size-8 text-xs' : 'size-10 text-sm',
      )}
      style={{ backgroundColor: color }}
    >
      {initials || '?'}
    </div>
  );
}

/** Menu tarik-turun sederhana (klik di luar / Esc untuk menutup). */
export function Dropdown({
  trigger,
  items,
  label,
}: {
  trigger: ReactNode;
  label: string;
  items: Array<{ label: string; icon?: LucideIcon; onClick: () => void; danger?: boolean; hidden?: boolean }>;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div className="relative" ref={ref}>
      <Button variant="ghost" size="icon" aria-label={label} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        {trigger}
      </Button>
      {open && (
        <div
          role="menu"
          className="absolute right-0 z-20 mt-1 w-48 overflow-hidden rounded-xl border border-stone-200 bg-white py-1 shadow-lg dark:border-stone-700 dark:bg-stone-800"
        >
          {items
            .filter((i) => !i.hidden)
            .map((item) => (
              <button
                key={item.label}
                role="menuitem"
                type="button"
                onClick={() => {
                  setOpen(false);
                  item.onClick();
                }}
                className={cn(
                  'flex w-full items-center gap-2 px-3 py-2 text-left text-sm',
                  item.danger
                    ? 'text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40'
                    : 'text-stone-700 hover:bg-stone-50 dark:text-stone-200 dark:hover:bg-stone-700',
                )}
              >
                {item.icon && <item.icon className="size-4" aria-hidden />}
                {item.label}
              </button>
            ))}
        </div>
      )}
    </div>
  );
}

/** Kartu angka ringkas. Sengaja polos: label kecil, angka besar, ikon netral (tanpa warna-warni). */
export function StatCard({
  label,
  value,
  sub,
  icon: Icon,
  emphasis,
}: {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  icon: LucideIcon;
  /** Kartu utama ditampilkan dengan latar hijau tua. */
  emphasis?: boolean;
}) {
  return (
    <Card
      className={cn(
        'p-4 sm:p-5',
        emphasis && 'border-brand-800 bg-brand-800 text-brand-50 dark:border-brand-700 dark:bg-brand-800',
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <p className={cn('text-[13px] font-medium', emphasis ? 'text-brand-100' : 'text-stone-500 dark:text-stone-400')}>{label}</p>
        <Icon className={cn('size-4', emphasis ? 'text-brand-200' : 'text-stone-400 dark:text-stone-500')} aria-hidden />
      </div>
      <p className="mt-2 text-lg leading-tight font-semibold tracking-tight break-words tabular-nums sm:text-[1.6rem]">{value}</p>
      {sub && <p className={cn('mt-1 truncate text-xs', emphasis ? 'text-brand-200' : 'text-stone-500 dark:text-stone-400')}>{sub}</p>}
    </Card>
  );
}
