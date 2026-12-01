import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Badge, Button, Card, cn } from '../../components/ui.tsx';
import { addInterval, daysInMonth, formatIsoDate, monthRange, shiftMonth } from '../../../../shared/dates.ts';
import { formatDate, formatMoney, formatMonth } from '../../../../shared/format.ts';
import type { Subscription } from '../../../../shared/types.ts';

const WEEKDAYS = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];

interface Occurrence {
  date: string;
  sub: Subscription;
  projected: boolean; // false = jatuh tempo saat ini, true = proyeksi siklus berikutnya
}

/** Proyeksi semua jatuh tempo (aktif) dalam satu bulan. */
function occurrencesInMonth(subs: Subscription[], month: string): Occurrence[] {
  const { from, to } = monthRange(month);
  const list: Occurrence[] = [];
  for (const sub of subs) {
    if (sub.status !== 'active') continue;
    let date = sub.nextDueDate;
    for (let i = 0; date <= to && i < 400; i++) {
      if (date >= from) list.push({ date, sub, projected: i > 0 });
      date = addInterval(date, sub.intervalUnit, sub.intervalCount, sub.anchorDay);
    }
  }
  return list.sort((a, b) => a.date.localeCompare(b.date) || a.sub.name.localeCompare(b.sub.name));
}

export function RenewalCalendar({ subs, today, baseCurrency, onSelect }: {
  subs: Subscription[];
  today: string;
  baseCurrency: string;
  onSelect: (s: Subscription) => void;
}) {
  const [month, setMonth] = useState(today.slice(0, 7));
  const occurrences = useMemo(() => occurrencesInMonth(subs, month), [subs, month]);
  const byDate = useMemo(() => {
    const map = new Map<string, Occurrence[]>();
    for (const o of occurrences) map.set(o.date, [...(map.get(o.date) ?? []), o]);
    return map;
  }, [occurrences]);
  const total = occurrences.reduce((s, o) => s + o.sub.baseAmount, 0);

  const [y, m] = month.split('-').map(Number);
  const firstWeekday = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7; // Senin = 0
  const days = daysInMonth(y, m);
  const cells: Array<string | null> = [
    ...Array<null>(firstWeekday).fill(null),
    ...Array.from({ length: days }, (_, i) => formatIsoDate(y, m, i + 1)),
  ];
  while (cells.length % 7) cells.push(null);

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
      <Card className="p-4">
        <div className="mb-4 flex items-center justify-between">
          <Button variant="ghost" size="icon" onClick={() => setMonth(shiftMonth(month, -1))} aria-label="Bulan sebelumnya">
            <ChevronLeft className="size-5" />
          </Button>
          <div className="text-center">
            <h2 className="font-semibold capitalize">{formatMonth(month)}</h2>
            {month !== today.slice(0, 7) && (
              <button type="button" className="text-xs text-brand-600 hover:underline dark:text-brand-400" onClick={() => setMonth(today.slice(0, 7))}>
                Kembali ke bulan ini
              </button>
            )}
          </div>
          <Button variant="ghost" size="icon" onClick={() => setMonth(shiftMonth(month, 1))} aria-label="Bulan berikutnya">
            <ChevronRight className="size-5" />
          </Button>
        </div>
        <div className="grid grid-cols-7 gap-px overflow-hidden rounded-lg bg-stone-200 text-xs dark:bg-stone-800">
          {WEEKDAYS.map((d) => (
            <div key={d} className="bg-stone-50 py-2 text-center font-medium text-stone-500 dark:bg-stone-900">
              {d}
            </div>
          ))}
          {cells.map((date, i) => {
            const items = date ? (byDate.get(date) ?? []) : [];
            const isToday = date === today;
            return (
              <div
                key={date ?? `empty-${i}`}
                className={cn('min-h-16 bg-white p-1 sm:min-h-24 sm:p-1.5 dark:bg-stone-900', !date && 'bg-stone-50/60 dark:bg-stone-900/40')}
              >
                {date && (
                  <>
                    <span
                      className={cn(
                        'inline-flex size-6 items-center justify-center rounded-full text-xs',
                        isToday ? 'bg-brand-600 font-semibold text-white' : 'text-stone-600 dark:text-stone-400',
                      )}
                    >
                      {Number(date.slice(8))}
                    </span>
                    <div className="mt-0.5 space-y-0.5">
                      {items.slice(0, 3).map((o) => (
                        <button
                          key={o.sub.id}
                          type="button"
                          onClick={() => onSelect(o.sub)}
                          title={`${o.sub.name} · ${formatMoney(o.sub.amount, o.sub.currency)}`}
                          className="flex w-full items-center gap-1 truncate rounded px-1 py-0.5 text-left text-[11px] hover:bg-stone-100 dark:hover:bg-stone-800"
                        >
                          <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: o.sub.color }} aria-hidden />
                          <span className={cn('hidden truncate sm:inline', date < today && 'font-semibold text-red-600 dark:text-red-400')}>
                            {o.sub.name}
                          </span>
                        </button>
                      ))}
                      {items.length > 3 && <p className="px-1 text-[10px] text-stone-500">+{items.length - 3} lagi</p>}
                    </div>
                  </>
                )}
              </div>
            );
          })}
        </div>
      </Card>

      <Card className="p-4">
        <h3 className="font-semibold">Jadwal {formatMonth(month)}</h3>
        <p className="text-sm text-stone-500 dark:text-stone-400">
          {occurrences.length} tagihan · total ≈ <span className="font-medium text-stone-700 dark:text-stone-200">{formatMoney(total, baseCurrency)}</span>
        </p>
        <ul className="mt-3 divide-y divide-stone-100 dark:divide-stone-800">
          {occurrences.length === 0 && <li className="py-6 text-center text-sm text-stone-500">Tidak ada jatuh tempo bulan ini.</li>}
          {occurrences.map((o) => (
            <li key={`${o.sub.id}-${o.date}`}>
              <button type="button" onClick={() => onSelect(o.sub)} className="flex w-full items-center gap-3 py-2.5 text-left">
                <span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: o.sub.color }} aria-hidden />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{o.sub.name}</span>
                  <span className="text-xs text-stone-500">{formatDate(o.date, 'long')}</span>
                </span>
                <span className="text-right">
                  <span className="block text-sm tabular-nums">{formatMoney(o.sub.amount, o.sub.currency)}</span>
                  {o.date < today && <Badge tone="rose">Terlewat</Badge>}
                  {o.projected && <span className="text-[11px] text-stone-400">proyeksi</span>}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
