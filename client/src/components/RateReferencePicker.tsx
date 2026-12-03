/** Pilihan referensi kurs (BI, BCA, Mandiri, Kemenkeu, ECB, …) + jenis kurs. Dipakai Pengaturan & Dashboard. */
import { Field, Segmented, Select, cn } from './ui.tsx';
import { RATE_SIDES, RATE_SIDE_LABEL, RATE_SOURCES, rateSourceMeta } from '../../../shared/rates.ts';
import type { RateSide, RateSourceId } from '../../../shared/rates.ts';

const RATE_GROUPS = [...new Set(RATE_SOURCES.map((s) => s.group))];

interface Props {
  source: RateSourceId;
  side: RateSide;
  onSourceChange: (source: RateSourceId) => void;
  onSideChange: (side: RateSide) => void;
  disabled?: boolean;
  /** Tampilan ringkas satu baris tanpa label (header kartu dashboard). */
  compact?: boolean;
  idPrefix?: string;
  className?: string;
}

function SourceSelect({ id, source, onSourceChange, disabled, className }: Pick<Props, 'source' | 'onSourceChange' | 'disabled' | 'className'> & { id: string }) {
  return (
    <Select
      id={id}
      value={source}
      disabled={disabled}
      aria-label="Referensi kurs"
      className={className}
      onChange={(e) => onSourceChange(e.target.value as RateSourceId)}
    >
      {RATE_GROUPS.map((group) => (
        <optgroup key={group} label={group}>
          {RATE_SOURCES.filter((s) => s.group === group).map((s) => (
            <option key={s.id} value={s.id}>
              {s.label}
            </option>
          ))}
        </optgroup>
      ))}
    </Select>
  );
}

export function RateReferencePicker({ source, side, onSourceChange, onSideChange, disabled, compact, idPrefix = 'rate', className }: Props) {
  const meta = rateSourceMeta(source);
  const sides = RATE_SIDES.map((s) => ({ value: s, label: RATE_SIDE_LABEL[s] }));

  if (compact) {
    return (
      <div className={cn('flex flex-wrap items-center gap-2', className)}>
        <SourceSelect id={`${idPrefix}-source`} source={source} onSourceChange={onSourceChange} disabled={disabled} className="w-auto max-w-full py-1.5 text-sm" />
        {meta?.hasSides && <Segmented size="sm" value={side} onChange={onSideChange} options={sides} />}
      </div>
    );
  }

  return (
    <div className={cn('space-y-3', className)}>
      <Field label="Referensi kurs" htmlFor={`${idPrefix}-source`} hint={meta?.description}>
        <SourceSelect id={`${idPrefix}-source`} source={source} onSourceChange={onSourceChange} disabled={disabled} />
      </Field>
      {meta?.hasSides && (
        <Field label="Jenis kurs" hint="Jual = harga saat Anda membeli valas">
          <Segmented value={side} onChange={onSideChange} options={sides} />
        </Field>
      )}
    </div>
  );
}
