/** Katalog sumber kurs yang bisa dipilih di Pengaturan (dipakai server & client). */

export const RATE_SIDES = ['sell', 'mid', 'buy'] as const;
export type RateSide = (typeof RATE_SIDES)[number];

export const RATE_SIDE_LABEL: Record<RateSide, string> = { sell: 'Jual', mid: 'Tengah', buy: 'Beli' };

const BI_URL = 'https://www.bi.go.id/id/statistik/informasi-kurs/transaksi-bi/default.aspx';
const BCA_URL = 'https://www.bca.co.id/id/informasi/kurs';
const MANDIRI_URL = 'https://www.bankmandiri.co.id/kurs';

export interface RateSourceMeta {
  id: string;
  group: string;
  label: string;
  /** true = sumber punya kurs jual & beli (tengah = rata-ratanya). */
  hasSides: boolean;
  url: string;
  description: string;
}

export const RATE_SOURCES = [
  {
    id: 'bi',
    group: 'Bank Indonesia',
    label: 'Kurs Transaksi BI',
    hasSides: true,
    url: BI_URL,
    description: 'Kurs resmi bank sentral, ditetapkan tiap hari kerja.',
  },
  {
    id: 'bca-erate',
    group: 'BCA',
    label: 'BCA e-Rate',
    hasSides: true,
    url: BCA_URL,
    description: 'Kurs transaksi elektronik BCA (myBCA, KlikBCA, kartu).',
  },
  {
    id: 'bca-tt',
    group: 'BCA',
    label: 'BCA TT Counter',
    hasSides: true,
    url: BCA_URL,
    description: 'Kurs transfer & transaksi valas di kantor cabang BCA.',
  },
  {
    id: 'bca-notes',
    group: 'BCA',
    label: 'BCA Bank Notes',
    hasSides: true,
    url: BCA_URL,
    description: 'Kurs uang kertas asing (tunai) di BCA.',
  },
  {
    id: 'mandiri-special',
    group: 'Bank Mandiri',
    label: 'Mandiri Special Rate',
    hasSides: true,
    url: MANDIRI_URL,
    description: 'Kurs indikasi Mandiri untuk transaksi besar (di atas USD 25.000).',
  },
  {
    id: 'mandiri-tt',
    group: 'Bank Mandiri',
    label: 'Mandiri TT Counter',
    hasSides: true,
    url: MANDIRI_URL,
    description: 'Kurs transfer & transaksi valas di kantor cabang Mandiri.',
  },
  {
    id: 'mandiri-notes',
    group: 'Bank Mandiri',
    label: 'Mandiri Bank Notes',
    hasSides: true,
    url: MANDIRI_URL,
    description: 'Kurs uang kertas asing (tunai) di Mandiri.',
  },
  {
    id: 'kemenkeu',
    group: 'Lainnya',
    label: 'Kurs Pajak (KMK Kemenkeu)',
    hasSides: false,
    url: 'https://fiskal.kemenkeu.go.id/informasi-publik/kurs-pajak',
    description: 'Kurs untuk perpajakan, ditetapkan mingguan dan berlaku Rabu–Selasa.',
  },
  {
    id: 'ecb',
    group: 'Lainnya',
    label: 'ECB (kurs tengah internasional)',
    hasSides: false,
    url: 'https://www.ecb.europa.eu/stats/policy_and_exchange_rates/euro_reference_exchange_rates/html/index.en.html',
    description: 'Kurs referensi harian Bank Sentral Eropa, via Frankfurter.',
  },
  {
    id: 'market',
    group: 'Lainnya',
    label: 'Pasar global (ExchangeRate-API)',
    hasSides: false,
    url: 'https://www.exchangerate-api.com',
    description: 'Kurs pasar harian dari ExchangeRate-API.',
  },
] as const satisfies readonly RateSourceMeta[];

export type RateSourceId = (typeof RATE_SOURCES)[number]['id'];
export const RATE_SOURCE_IDS = RATE_SOURCES.map((s) => s.id) as [RateSourceId, ...RateSourceId[]];
export const DEFAULT_RATE_SOURCE: RateSourceId = 'ecb';
/** Jual: yang Anda bayar saat membeli valas (mis. membayar langganan luar negeri). */
export const DEFAULT_RATE_SIDE: RateSide = 'sell';

/** Mata uang yang ditampilkan di kartu kurs dashboard. */
export const DASHBOARD_CURRENCIES = ['USD', 'EUR', 'SGD', 'JPY'] as const;

export const CURRENCY_NAMES: Record<string, string> = {
  IDR: 'Rupiah',
  USD: 'Dolar Amerika',
  EUR: 'Euro',
  SGD: 'Dolar Singapura',
  MYR: 'Ringgit Malaysia',
  JPY: 'Yen Jepang',
  GBP: 'Pound Inggris',
  AUD: 'Dolar Australia',
};

/** Dua pilihan referensi sama? Jenis kurs hanya berarti untuk sumber yang punya jual/beli. */
export function sameRateRequest(a: { source: string; side: RateSide }, b: { source: string; side: RateSide }): boolean {
  return a.source === b.source && (!rateSourceMeta(a.source)?.hasSides || a.side === b.side);
}

export function rateSourceMeta(id: string): RateSourceMeta | undefined {
  return RATE_SOURCES.find((s) => s.id === id);
}

export function isRateSourceId(id: unknown): id is RateSourceId {
  return typeof id === 'string' && RATE_SOURCES.some((s) => s.id === id);
}

export function isRateSide(side: unknown): side is RateSide {
  return typeof side === 'string' && (RATE_SIDES as readonly string[]).includes(side);
}

/** Label lengkap, mis. "BCA e-Rate · kurs jual" atau "Kurs Pajak (KMK Kemenkeu)". */
export function rateSourceLabel(id: string, side: RateSide): string {
  const meta = rateSourceMeta(id);
  if (!meta) return id;
  return meta.hasSides ? `${meta.label} · kurs ${RATE_SIDE_LABEL[side].toLowerCase()}` : meta.label;
}
