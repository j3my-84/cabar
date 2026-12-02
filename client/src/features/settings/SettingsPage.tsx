import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { BellRing, Download, FileSpreadsheet, LogOut, Pencil, Play, Plus, RefreshCw, Send, Trash2, TriangleAlert, Upload } from 'lucide-react';
import { Modal, ModalBody, ModalFooter } from '../../components/Modal.tsx';
import {
  Badge,
  Button,
  Card,
  CardHeader,
  ColorPicker,
  Field,
  Input,
  LoadingBlock,
  PageHeader,
  Segmented,
  Select,
  buttonClass,
  cn,
} from '../../components/ui.tsx';
import { api, errorMessage } from '../../lib/api.ts';
import { useApiMutation, useCategories, useReminderStatus, useSession, useSettings } from '../../lib/queries.ts';
import { useToast } from '../../lib/toast.tsx';
import { useNotificationPermission } from '../../lib/useBrowserNotifications.ts';
import { TelegramSetup } from './TelegramSetup.tsx';
import { logout } from '../../components/AuthGate.tsx';
import { CURRENCIES, parseRateInput } from '../../../../shared/money.ts';
import { formatDate } from '../../../../shared/format.ts';
import { RATE_SIDES, RATE_SIDE_LABEL, RATE_SOURCES, rateSourceLabel, rateSourceMeta } from '../../../../shared/rates.ts';
import type { RateSide, RateSourceId } from '../../../../shared/rates.ts';
import type { CategoryInput, SettingsInput } from '../../../../shared/schemas.ts';
import type { Category, CategoryType, ReminderRunResult, Settings } from '../../../../shared/types.ts';

const TIMEZONES = [
  ['Asia/Jakarta', 'WIB (Asia/Jakarta)'],
  ['Asia/Makassar', 'WITA (Asia/Makassar)'],
  ['Asia/Jayapura', 'WIT (Asia/Jayapura)'],
  ['Asia/Singapore', 'Singapura'],
  ['Asia/Kuala_Lumpur', 'Kuala Lumpur'],
  ['Asia/Tokyo', 'Tokyo'],
  ['Australia/Sydney', 'Sydney'],
  ['Europe/London', 'London'],
  ['Europe/Amsterdam', 'Amsterdam'],
  ['America/New_York', 'New York'],
  ['UTC', 'UTC'],
];
const REMIND_PRESETS = [30, 14, 7, 3, 1];

export function SettingsPage() {
  const { data: settings, isLoading } = useSettings();
  const { data: session } = useSession();
  if (isLoading || !settings) return <LoadingBlock />;
  return (
    <>
      <PageHeader
        title="Pengaturan"
        description="Preferensi aplikasi, pengingat, kategori, dan backup data."
        actions={
          session?.required && session.authenticated ? (
            <Button variant="secondary" onClick={() => void logout()}>
              <LogOut className="size-4" /> Keluar
            </Button>
          ) : undefined
        }
      />
      <div className="grid gap-6 lg:grid-cols-2">
        <GeneralSettings settings={settings} />
        <NotificationSettings />
        <div className="lg:col-span-2">
          <TelegramSetup />
        </div>
        {/* key: isi ulang kolom saat kurs/mata uang dasar berubah dari server */}
        <ExchangeRates
          key={`${settings.baseCurrency}|${settings.exchangeRatesAuto}|${settings.exchangeRateSource}|${settings.exchangeRateSide}|${JSON.stringify(settings.exchangeRates)}`}
          settings={settings}
        />
        <BackupSettings />
        <div className="lg:col-span-2">
          <CategorySettings />
        </div>
      </div>
    </>
  );
}

function useSaveSettings(success = 'Pengaturan disimpan') {
  return useApiMutation((patch: SettingsInput) => api.put<Settings>('/settings', patch), { success });
}

function GeneralSettings({ settings }: { settings: Settings }) {
  const [baseCurrency, setBaseCurrency] = useState(settings.baseCurrency);
  const [timezone, setTimezone] = useState(settings.timezone);
  const [reminderHour, setReminderHour] = useState(settings.reminderHour);
  const [remindDays, setRemindDays] = useState(settings.defaultRemindDays);
  const save = useSaveSettings();
  const tzOptions = TIMEZONES.some(([tz]) => tz === timezone) ? TIMEZONES : [[timezone, timezone], ...TIMEZONES];

  const toggle = (d: number) => setRemindDays((list) => (list.includes(d) ? list.filter((x) => x !== d) : [...list, d].sort((a, b) => b - a)));

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (baseCurrency !== settings.baseCurrency && !confirm('Mengubah mata uang dasar TIDAK mengonversi transaksi yang sudah ada. Lanjutkan?')) return;
    save.mutate({ baseCurrency: baseCurrency as SettingsInput['baseCurrency'], timezone, reminderHour, defaultRemindDays: remindDays });
  };

  return (
    <Card>
      <CardHeader title="Umum" description="Mata uang, zona waktu, dan jadwal pengingat." />
      <form onSubmit={onSubmit} className="space-y-4 p-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Mata uang dasar" htmlFor="set-cur" hint="Mata uang pembukuan transaksi">
            <Select id="set-cur" value={baseCurrency} onChange={(e) => setBaseCurrency(e.target.value)}>
              {CURRENCIES.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </Select>
          </Field>
          <Field label="Zona waktu" htmlFor="set-tz" hint="Menentukan 'hari ini' untuk jatuh tempo">
            <Select id="set-tz" value={timezone} onChange={(e) => setTimezone(e.target.value)}>
              {tzOptions.map(([tz, label]) => (
                <option key={tz} value={tz}>
                  {label}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <Field label="Jam kirim pengingat (Telegram/email)" htmlFor="set-hour" hint="Notifikasi eksternal tidak dikirim sebelum jam ini">
          <Select id="set-hour" value={reminderHour} onChange={(e) => setReminderHour(Number(e.target.value))}>
            {Array.from({ length: 24 }, (_, h) => (
              <option key={h} value={h}>
                {String(h).padStart(2, '0')}:00
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Pengingat default untuk langganan baru">
          <div className="flex flex-wrap gap-2">
            {REMIND_PRESETS.map((d) => (
              <button
                key={d}
                type="button"
                aria-pressed={remindDays.includes(d)}
                onClick={() => toggle(d)}
                className={cn(
                  'rounded-full px-3 py-1 text-xs font-medium ring-1 ring-inset',
                  remindDays.includes(d)
                    ? 'bg-amber-500 text-white ring-amber-500'
                    : 'bg-white text-stone-700 ring-stone-300 dark:bg-stone-800 dark:text-stone-200 dark:ring-stone-700',
                )}
              >
                H-{d}
              </button>
            ))}
          </div>
        </Field>
        <div className="flex justify-end">
          <Button type="submit" loading={save.isPending}>
            Simpan
          </Button>
        </div>
      </form>
    </Card>
  );
}

const formatRate = (n: number | undefined) => (n ? n.toLocaleString('id-ID', { maximumFractionDigits: 10 }) : '');

function RatesStatus({ settings }: { settings: Settings }) {
  const info = settings.exchangeRatesInfo;
  const auto = settings.exchangeRatesAuto;
  if (!info) {
    return auto ? (
      <>Kurs terbaru belum berhasil diambil; sementara memakai kurs bawaan (ECB, 1 Des 2026).</>
    ) : (
      <>Kurs diisi manual dan tidak diperbarui otomatis.</>
    );
  }
  return (
    <>
      Kurs per {formatDate(info.date, 'long')} dari{' '}
      <a href={info.sourceUrl} target="_blank" rel="noreferrer" className="underline decoration-dotted underline-offset-2 hover:text-stone-700 dark:hover:text-stone-200">
        {info.source}
      </a>
      {info.detail && ` (${info.detail})`}, diambil {new Date(info.fetchedAt).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' })}.
      {info.filled && ` ${info.filled.currencies.join(', ')} tidak tersedia di sumber ini, dilengkapi dari ${info.filled.source}.`}{' '}
      {auto ? 'Diperbarui otomatis tiap hari.' : 'Mode manual: tidak diperbarui otomatis.'}
    </>
  );
}

function FallbackNotice({ settings }: { settings: Settings }) {
  const info = settings.exchangeRatesInfo;
  if (!info?.fallbackReason) return null;
  return (
    <div role="status" className="mt-3 flex gap-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900 ring-1 ring-inset ring-amber-200 dark:bg-amber-950/40 dark:text-amber-200 dark:ring-amber-900">
      <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
      <p>
        {rateSourceLabel(info.requested.source, info.requested.side)} belum bisa diambil ({info.fallbackReason}). Sementara memakai{' '}
        {info.source}; sumber pilihan dicoba lagi otomatis.
      </p>
    </div>
  );
}

const RATE_GROUPS = [...new Set(RATE_SOURCES.map((s) => s.group))];

function RateSourcePicker({ settings }: { settings: Settings }) {
  const [source, setSource] = useState<RateSourceId>(settings.exchangeRateSource);
  const [side, setSide] = useState<RateSide>(settings.exchangeRateSide);
  const meta = rateSourceMeta(source);
  const choose = useApiMutation((patch: SettingsInput) => api.put<Settings>('/settings', patch), {
    success: (s) => {
      const label = rateSourceLabel(s.exchangeRateSource, s.exchangeRateSide);
      const info = s.exchangeRatesInfo;
      if (!s.exchangeRatesAuto) return `Referensi disimpan: ${label}. Klik "Ambil kurs terbaru" untuk mengisi kurs.`;
      return info?.fallbackReason ? `${label} belum bisa diambil; sementara memakai ${info.source}.` : `Kurs diperbarui dari ${label}.`;
    },
  });

  return (
    <div className="mb-4 space-y-3">
      <Field label="Referensi kurs" htmlFor="rate-source" hint={meta?.description}>
        <Select
          id="rate-source"
          value={source}
          disabled={choose.isPending}
          onChange={(e) => {
            const next = e.target.value as RateSourceId;
            setSource(next);
            choose.mutate({ exchangeRateSource: next });
          }}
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
      </Field>
      {meta?.hasSides && (
        <Field label="Jenis kurs" hint="Jual = harga saat Anda membeli valas">
          <Segmented
            value={side}
            onChange={(next) => {
              setSide(next);
              choose.mutate({ exchangeRateSide: next });
            }}
            options={RATE_SIDES.map((s) => ({ value: s, label: RATE_SIDE_LABEL[s] }))}
          />
        </Field>
      )}
    </div>
  );
}

function ExchangeRates({ settings }: { settings: Settings }) {
  const others = CURRENCIES.filter((c) => c !== settings.baseCurrency);
  const auto = settings.exchangeRatesAuto;
  const [rates, setRates] = useState<Record<string, string>>(() =>
    Object.fromEntries(others.map((c) => [c, formatRate(settings.exchangeRates[c])])),
  );
  const toast = useToast();
  const save = useSaveSettings('Kurs disimpan');
  const setMode = useSaveSettings();
  const refresh = useApiMutation(() => api.post<Settings>('/settings/exchange-rates/refresh'), {
    success: (s) => {
      const info = s.exchangeRatesInfo;
      if (!info) return 'Kurs diperbarui';
      return info.fallbackReason
        ? `${rateSourceLabel(info.requested.source, info.requested.side)} belum bisa diambil; sementara memakai ${info.source}.`
        : `Kurs diperbarui dari ${info.source} (${formatDate(info.date, 'long')})`;
    },
  });

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    const parsed: Record<string, number> = {};
    for (const [c, v] of Object.entries(rates)) {
      if (!v.trim()) continue;
      const n = parseRateInput(v);
      if (n === null) {
        toast.error(`Kurs ${c} tidak valid`);
        return;
      }
      parsed[c] = n;
    }
    save.mutate({ exchangeRates: parsed, exchangeRatesAuto: false });
  };

  return (
    <Card>
      <CardHeader
        title="Kurs mata uang"
        description={`Untuk langganan berbayar mata uang asing. 1 unit = … ${settings.baseCurrency}`}
        actions={
          <Segmented
            size="sm"
            value={auto ? 'auto' : 'manual'}
            onChange={(v) => setMode.mutate({ exchangeRatesAuto: v === 'auto' })}
            options={[
              { value: 'auto', label: 'Otomatis' },
              { value: 'manual', label: 'Manual' },
            ]}
          />
        }
      />
      <form onSubmit={onSubmit} className="p-5">
        <RateSourcePicker settings={settings} />
        <div className="grid grid-cols-[repeat(auto-fill,minmax(7.5rem,1fr))] gap-3">
          {others.map((c) => (
            <Field key={c} label={`1 ${c}`} htmlFor={`rate-${c}`}>
              <Input
                id={`rate-${c}`}
                inputMode="decimal"
                value={rates[c] ?? ''}
                readOnly={auto}
                className={auto ? 'bg-stone-50 text-stone-600 dark:bg-stone-900 dark:text-stone-300' : undefined}
                onChange={(e) => setRates((r) => ({ ...r, [c]: e.target.value }))}
                placeholder="0"
              />
            </Field>
          ))}
        </div>
        <FallbackNotice settings={settings} />
        <p className="mt-3 text-xs text-stone-500 dark:text-stone-400">
          <RatesStatus settings={settings} /> Saat menandai lunas, Anda tetap bisa memasukkan nominal yang benar-benar terpotong.
        </p>
        <div className="mt-4 flex flex-wrap justify-end gap-2">
          <Button type="button" variant="secondary" onClick={() => refresh.mutate(undefined)} loading={refresh.isPending}>
            <RefreshCw className="size-4" /> {auto ? 'Perbarui sekarang' : 'Ambil kurs terbaru'}
          </Button>
          {!auto && (
            <Button type="submit" loading={save.isPending}>
              Simpan kurs
            </Button>
          )}
        </div>
      </form>
    </Card>
  );
}

function NotificationSettings() {
  const { permission, request } = useNotificationPermission();
  const { data: status } = useReminderStatus();
  const toast = useToast();
  const run = useApiMutation(() => api.post<ReminderRunResult>('/reminders/run'), {
    success: (r) =>
      `Pengecekan selesai: ${r.created} notifikasi baru, ${r.autoRecorded} dicatat otomatis${r.delivered ? `, ${r.delivered} terkirim` : ''}.`,
  });
  const [testing, setTesting] = useState(false);

  const sendTest = async () => {
    setTesting(true);
    try {
      const res = await api.post<Array<{ channel: string; ok: boolean; error: string | null }>>('/reminders/test');
      for (const r of res) r.ok ? toast.success(`Pesan uji terkirim via ${r.channel}`) : toast.error(`${r.channel}: ${r.error}`);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setTesting(false);
    }
  };

  const channels = status?.channels ?? [];
  const permissionBadge =
    permission === 'granted' ? (
      <Badge tone="emerald">Aktif</Badge>
    ) : permission === 'denied' ? (
      <Badge tone="rose">Diblokir</Badge>
    ) : permission === 'unsupported' ? (
      <Badge>Tidak didukung</Badge>
    ) : (
      <Badge tone="amber">Belum diizinkan</Badge>
    );

  return (
    <Card>
      <CardHeader title="Notifikasi & pengingat" description="Ke mana pengingat jatuh tempo dikirim." />
      <div className="space-y-4 p-5">
        <ul className="divide-y divide-stone-100 rounded-xl border border-stone-200 dark:divide-stone-800 dark:border-stone-800">
          <li className="flex items-center justify-between gap-3 px-4 py-3">
            <div>
              <p className="text-sm font-medium">Di dalam aplikasi</p>
              <p className="text-xs text-stone-500">Ikon lonceng di kanan atas</p>
            </div>
            <Badge tone="emerald">Aktif</Badge>
          </li>
          <li className="flex items-center justify-between gap-3 px-4 py-3">
            <div>
              <p className="text-sm font-medium">Notifikasi browser</p>
              <p className="text-xs text-stone-500">
                {permission === 'denied' ? 'Izinkan lewat ikon gembok di address bar' : 'Muncul selama CaBar terbuka di browser'}
              </p>
            </div>
            {permission === 'default' ? (
              <Button size="sm" variant="secondary" onClick={request}>
                <BellRing className="size-4" /> Izinkan
              </Button>
            ) : (
              permissionBadge
            )}
          </li>
          {(['telegram', 'email'] as const).map((ch) => (
            <li key={ch} className="flex items-center justify-between gap-3 px-4 py-3">
              <div>
                <p className="text-sm font-medium">{ch === 'telegram' ? 'Telegram' : 'Email'}</p>
                <p className="text-xs text-stone-500">
                  {channels.includes(ch)
                    ? 'Dikirim walau browser ditutup'
                    : ch === 'telegram'
                      ? 'Hubungkan lewat panduan di bawah'
                      : 'Atur SMTP_* di environment variable'}
                </p>
              </div>
              {channels.includes(ch) ? <Badge tone="emerald">Terhubung</Badge> : <Badge>Belum diatur</Badge>}
            </li>
          ))}
        </ul>

        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => run.mutate(undefined)} loading={run.isPending}>
            <Play className="size-4" /> Cek pengingat sekarang
          </Button>
          <Button variant="secondary" onClick={sendTest} loading={testing} disabled={!channels.length}>
            <Send className="size-4" /> Kirim pesan uji
          </Button>
        </div>
        <p className="text-xs text-stone-500 dark:text-stone-400">
          {status?.mode === 'cron'
            ? 'Di Vercel, pengecekan berjalan setiap pagi (±08.00 WIB) dan saat aplikasi dibuka.'
            : `Scheduler memeriksa setiap ${status?.intervalMinutes ?? 15} menit.`}
          {status?.lastRunAt && ` Terakhir: ${new Date(status.lastRunAt).toLocaleString('id-ID')}.`}
        </p>
      </div>
    </Card>
  );
}

function BackupSettings() {
  const fileRef = useRef<HTMLInputElement>(null);
  const toast = useToast();
  const restore = useApiMutation((payload: unknown) => api.post<{ restored: Record<string, number> }>('/backup/import', payload), {
    success: (r) => `Data dipulihkan: ${r.restored.transactions ?? 0} transaksi, ${r.restored.subscriptions ?? 0} langganan.`,
  });

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      const payload = JSON.parse(await file.text());
      if (!confirm('Pulihkan dari backup? SEMUA data saat ini akan diganti dengan isi file backup.')) return;
      restore.mutate(payload);
    } catch {
      toast.error('File bukan JSON yang valid');
    } finally {
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  return (
    <Card>
      <CardHeader title="Backup & ekspor" description="Data Anda tersimpan lokal di file SQLite. Backup secara berkala." />
      <div className="space-y-3 p-5">
        <a href="/api/backup/export" download className={buttonClass('secondary', 'md', 'w-full justify-start')}>
          <Download className="size-4" /> Unduh backup lengkap (.json)
        </a>
        <a href="/api/transactions/export.csv" download className={buttonClass('secondary', 'md', 'w-full justify-start')}>
          <FileSpreadsheet className="size-4" /> Ekspor semua transaksi (.csv untuk Excel)
        </a>
        <label className={buttonClass('secondary', 'md', 'w-full justify-start')}>
          <Upload className="size-4" /> {restore.isPending ? 'Memulihkan…' : 'Pulihkan dari backup…'}
          <input ref={fileRef} type="file" accept="application/json,.json" className="sr-only" onChange={(e) => onFile(e.target.files?.[0])} />
        </label>
        <p className="text-xs text-stone-500 dark:text-stone-400">Pemulihan mengganti seluruh data dan berjalan dalam satu transaksi: jika gagal, tidak ada yang berubah.</p>
      </div>
    </Card>
  );
}

function CategorySettings() {
  const { data: categories = [] } = useCategories();
  const [editing, setEditing] = useState<{ open: boolean; category: Category | null; type: CategoryType }>({
    open: false,
    category: null,
    type: 'expense',
  });
  const remove = useApiMutation((c: Category) => api.del(`/categories/${c.id}`), { success: (_r, c) => `Kategori ${c.name} dihapus` });

  return (
    <Card>
      <CardHeader title="Kategori" description="Kelompokkan transaksi agar laporan lebih bermakna." />
      <div className="grid gap-6 p-5 md:grid-cols-2">
        {(['expense', 'income'] as CategoryType[]).map((type) => (
          <div key={type}>
            <div className="mb-2 flex items-center justify-between">
              <h3 className="text-sm font-medium text-stone-600 dark:text-stone-300">{type === 'expense' ? 'Pengeluaran' : 'Pemasukan'}</h3>
              <Button size="sm" variant="ghost" onClick={() => setEditing({ open: true, category: null, type })}>
                <Plus className="size-4" /> Tambah
              </Button>
            </div>
            <ul className="divide-y divide-stone-100 rounded-xl border border-stone-200 dark:divide-stone-800 dark:border-stone-800">
              {categories
                .filter((c) => c.type === type)
                .map((c) => (
                  <li key={c.id} className="flex items-center gap-3 px-3 py-2">
                    <span className="size-3 shrink-0 rounded-full" style={{ backgroundColor: c.color }} aria-hidden />
                    <span className="flex-1 truncate text-sm">{c.name}</span>
                    <span className="text-xs text-stone-400">{c.transactionCount}</span>
                    <Button size="icon" variant="ghost" aria-label={`Ubah ${c.name}`} onClick={() => setEditing({ open: true, category: c, type })}>
                      <Pencil className="size-4" />
                    </Button>
                    <Button
                      size="icon"
                      variant="dangerGhost"
                      aria-label={`Hapus ${c.name}`}
                      onClick={() => {
                        const note = c.transactionCount ? ` ${c.transactionCount} transaksi akan menjadi "tanpa kategori".` : '';
                        if (confirm(`Hapus kategori ${c.name}?${note}`)) remove.mutate(c);
                      }}
                    >
                      <Trash2 className="size-4" />
                    </Button>
                  </li>
                ))}
            </ul>
          </div>
        ))}
      </div>
      <CategoryForm {...editing} onClose={() => setEditing((e) => ({ ...e, open: false }))} />
    </Card>
  );
}

function CategoryForm({ open, category, type: initialType, onClose }: { open: boolean; category: Category | null; type: CategoryType; onClose: () => void }) {
  const [name, setName] = useState('');
  const [type, setType] = useState<CategoryType>(initialType);
  const [color, setColor] = useState('#64748b');

  useEffect(() => {
    if (!open) return;
    setName(category?.name ?? '');
    setType(category?.type ?? initialType);
    setColor(category?.color ?? '#6366f1');
  }, [open, category, initialType]);

  const save = useApiMutation(
    (payload: CategoryInput) => (category ? api.put<Category>(`/categories/${category.id}`, payload) : api.post<Category>('/categories', payload)),
    { success: category ? 'Kategori diperbarui' : 'Kategori ditambahkan', onSuccess: onClose },
  );

  return (
    <Modal open={open} onClose={onClose} title={category ? 'Ubah kategori' : 'Tambah kategori'}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim()) save.mutate({ name, type, color, icon: category?.icon ?? 'tag' });
        }}
      >
        <ModalBody>
          <Segmented
            className="w-full"
            value={type}
            onChange={setType}
            options={[
              { value: 'expense', label: 'Pengeluaran' },
              { value: 'income', label: 'Pemasukan' },
            ]}
          />
          <Field label="Nama" htmlFor="cat-name">
            <Input id="cat-name" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} />
          </Field>
          <Field label="Warna">
            <ColorPicker value={color} onChange={setColor} />
          </Field>
        </ModalBody>
        <ModalFooter>
          <Button variant="secondary" onClick={onClose}>
            Batal
          </Button>
          <Button type="submit" loading={save.isPending} disabled={!name.trim()}>
            Simpan
          </Button>
        </ModalFooter>
      </form>
    </Modal>
  );
}
