# 04 — Implementasi

## 1. Prasyarat

| Kebutuhan | Versi | Catatan |
|---|---|---|
| Node.js | **≥ 22.18** (dites di 24.x) | Menjalankan TypeScript langsung (*type stripping*) |
| npm | ≥ 10 | Ikut terpasang bersama Node.js |
| Browser | Chrome, Edge, Firefox, atau Safari terbaru | Untuk notifikasi browser |

## 2. Instalasi & Menjalankan

```powershell
npm install
copy .env.example .env      # opsional: atur port, Telegram, email
npm run seed:demo           # opsional: isi data contoh (hanya bila DB masih kosong)
npm run dev                 # API :3000 + web :5173 (hot reload)
```

Buka **http://localhost:5173**.

### Mode Produksi (satu port)

```powershell
npm run build               # build React ke client/dist
npm start                   # API + web di http://127.0.0.1:3000
```

### Daftar Script

| Script | Fungsi |
|---|---|
| `npm run dev` | API (`node --watch`, port `API_PORT`, default 3000) + Vite :5173, lewat `scripts/dev.mjs` |
| `npm run build` | Build frontend produksi (code-split per halaman) |
| `npm start` | Jalankan server produksi (melayani API + hasil build) |
| `npm test` | Unit + integration test (`node:test`, SQLite in-memory) |
| `npm run typecheck` | Pemeriksaan tipe server & client |
| `npm run seed:demo` | Data demo: 4 dompet, ±100 transaksi, 11 langganan/tagihan |

## 3. Konfigurasi (`.env`)

| Variabel | Default | Keterangan |
|---|---|---|
| `PORT` | `3000` | Port HTTP untuk `npm start` (produksi) |
| `API_PORT` | `3000` | Port API saat `npm run dev`; Vite mem-proxy `/api` ke port ini. Sengaja terpisah dari `PORT` agar variabel `PORT` global tidak membuat API berebut port dengan Vite |
| `HOST` | `127.0.0.1` | `0.0.0.0` agar bisa dibuka dari HP di Wi-Fi yang sama (**wajib** isi `AUTH_*`) |
| `DB_PATH` | `./data/cabar.db` | Lokasi file SQLite |
| `DEFAULT_TIMEZONE` | `Asia/Jakarta` | Zona waktu awal (bisa diubah di Pengaturan) |
| `REMINDER_INTERVAL_MINUTES` | `15` | Seberapa sering scheduler memeriksa |
| `AUTH_USER`, `AUTH_PASSWORD` | – | Aktifkan HTTP Basic Auth |
| `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` | – | Kanal Telegram |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`, `SMTP_TO` | – | Kanal email |

Pengaturan yang bisa diubah dari UI (mata uang dasar, zona waktu, jam pengingat, kurs, default
H-n) disimpan di tabel `settings`, bukan di `.env`.

### 3.1 Mengaktifkan Notifikasi Telegram

1. Di Telegram, chat **@BotFather**, kirim `/newbot`, lalu salin token bot.
2. Kirim pesan apa saja ke bot baru Anda.
3. Buka `https://api.telegram.org/bot<TOKEN>/getUpdates` dan salin nilai `chat.id`.
4. Isi `TELEGRAM_BOT_TOKEN` dan `TELEGRAM_CHAT_ID` di `.env`, lalu restart server.
5. Di **Pengaturan → Notifikasi**, klik **Kirim pesan uji**.

### 3.2 Mengaktifkan Email (contoh Gmail)

1. Aktifkan verifikasi 2 langkah, lalu buat **App Password** di akun Google.
2. Isi `.env`: `SMTP_HOST=smtp.gmail.com`, `SMTP_PORT=465`, `SMTP_SECURE=true`,
   `SMTP_USER=alamat@gmail.com`, `SMTP_PASS=<app password>`, `SMTP_TO=alamat tujuan`.
3. Restart server, lalu klik **Kirim pesan uji**.

## 4. Menjalankan di Latar Belakang (Windows)

Pengingat Telegram/email hanya terkirim bila server menyala. Pilih salah satu cara berikut.

**A. Task Scheduler (bawaan Windows)**
1. Jalankan `npm run build` sekali.
2. Buka *Task Scheduler* → *Create Task*.
3. Trigger: **At log on**.
4. Action: Program `node`, argumen
   `--disable-warning=ExperimentalWarning --env-file-if-exists=.env server/src/index.ts`,
   *Start in* = folder proyek.
5. Centang *Run whether user is logged on or not* bila diperlukan.

**B. PM2**
```powershell
npm install -g pm2
npm run build
pm2 start server/src/index.ts --name cabar --interpreter node --node-args="--disable-warning=ExperimentalWarning --env-file-if-exists=.env"
pm2 save
```

Bila server mati beberapa hari, saat hidup kembali mesin pengingat langsung mengirim **tahap
yang paling relevan** saja (tidak membanjiri notifikasi), dan item yang terlewat tetap tampil
di dashboard.

## 5. Struktur Kode

```
CaBar/
├── docs/                     Konsep, plan, desain, implementasi
├── shared/                   Dipakai server DAN client
│   ├── dates.ts              Aritmetika tanggal kalender, anchor day, zona waktu
│   ├── money.ts              Sen, kurs, normalisasi bulanan, parser input nominal
│   ├── rates.ts              Katalog referensi kurs (BI, BCA, Mandiri, Kemenkeu, ECB, …) & jenis kurs
│   ├── format.ts             Format Rupiah/tanggal Indonesia, "3 hari lagi"
│   ├── schemas.ts            Skema validasi Zod untuk semua input
│   └── types.ts              Tipe DTO API
├── server/
│   ├── src/
│   │   ├── index.ts          Entry point: config → DB → scheduler → listen
│   │   ├── app.ts            Susunan Express (dipakai juga oleh test)
│   │   ├── config.ts         Membaca .env
│   │   ├── http.ts           HttpError, handler error, Basic Auth
│   │   ├── db/               database.ts (helper + transaksi), migrations.ts, seed.ts
│   │   ├── services/         Logika bisnis + SQL: accounts, categories, transactions,
│   │   │                     subscriptions, notifications, dashboard, settings, backup,
│   │   │                     exchange-rates (kurs otomatis + cadangan), rate-sources
│   │   │                     (pembaca BI, BCA, Mandiri, Kemenkeu, ECB, ExchangeRate-API)
│   │   ├── reminders/        engine.ts (murni), scheduler.ts (outbox), channels.ts
│   │   ├── routes/           finance.ts, subscriptions.ts, system.ts
│   │   └── seed-demo.ts      Data contoh
│   └── test/                 dates, engine (unit), api (integration)
├── client/
│   ├── index.html
│   └── src/
│       ├── main.tsx          Router, React Query, lazy-load halaman
│       ├── index.css         Tailwind + token warna grafik (terang/gelap)
│       ├── lib/              api.ts, queries.ts, toast.tsx, useBrowserNotifications.ts
│       ├── components/       ui.tsx, Modal, MoneyInput, Layout, NotificationBell, QuickAdd,
│       │                     RateReferencePicker (pilihan referensi kurs)
│       └── features/
│           ├── dashboard/      DashboardPage (stat, kurs hari ini, jatuh tempo, kategori, arus kas),
│           │                   ExchangeRatesCard
│           ├── transactions/   TransactionsPage, TransactionForm, TransactionRow
│           ├── subscriptions/  SubscriptionsPage, SubscriptionCard, SubscriptionForm,
│           │                   PayDialog, PaymentHistory, RenewalCalendar, status.ts
│           ├── accounts/       AccountsPage (+ form)
│           └── settings/       SettingsPage (umum, kurs, notifikasi, backup, kategori)
├── data/                     File SQLite (diabaikan git)
├── scripts/dev.mjs           Menjalankan API + Vite bersamaan dengan prefix log
├── vite.config.ts            root=client, proxy /api → :API_PORT
├── tsconfig.server.json      NodeNext + erasableSyntaxOnly (type stripping)
└── tsconfig.client.json      Bundler + JSX
```

## 6. Penjelasan Bagian Penting

### 6.1 TypeScript Tanpa Build di Server
Node ≥ 22.18 menghapus anotasi tipe saat runtime (*type stripping*). Konsekuensinya:
- Import memakai ekstensi `.ts` (`import { x } from './y.ts'`).
- Hanya sintaks yang bisa dihapus (`erasableSyntaxOnly`): tanpa `enum`, `namespace`, atau parameter property.
- Import tipe wajib `import type` (`verbatimModuleSyntax`).

### 6.2 Akses Database
`server/src/db/database.ts` membungkus **libSQL** (`@libsql/client`): file SQLite lokal
(`file:./data/cabar.db`) atau Turso (`libsql://…`) dengan kode yang sama. Helper `one`, `all`, `run`
memakai parameter `?` (tanpa penggabungan string). Penulisan multi-langkah memakai `db.batch()`
yang atomik dan hanya satu round-trip, cocok untuk serverless. Migrasi dicatat di tabel `_migrations`.
"Tandai lunas" memakai *optimistic lock* (`WHERE next_due_date = ?` + `changes() = 1`) dan kunci
idempotensi `dueDate`, sehingga klik ganda atau cron yang bersamaan tidak mencatat dua kali.

### 6.3 Alur "Tandai Lunas"
`services/subscriptions.ts → paySubscription()` berjalan dalam satu transaksi DB:
1. Ambil langganan beserta nominal dalam mata uang dasar (`baseAmount`).
2. Bila `recordTransaction`, buat transaksi `expense` dengan `subscription_id`.
3. Majukan `next_due_date` memakai `addInterval(..., anchorDay)`.
4. Hapus status trial bila sudah dibayar.
5. Tandai notifikasi periode itu sebagai dibaca.

### 6.4 Mesin Pengingat
- `reminders/engine.ts`: `planReminder(sub, today)` mengembalikan `upcoming | due | overdue | auto_record` beserta `dedupeKey`. Fungsi murni, diuji di `engine.test.ts`.
- `reminders/scheduler.ts`: `runReminderCycle()` menjalankan catat-otomatis, lalu `INSERT OR IGNORE` notifikasi, lalu mengirim outbox ke kanal (setelah jam pengingat), lalu membersihkan notifikasi lama.
- `createScheduler()` mencegah dua siklus berjalan bersamaan dan menyimpan hasil terakhir untuk ditampilkan di Pengaturan.

### 6.5 Frontend
- **Data:** TanStack Query. Setelah mutasi, semua query di-*invalidate* karena data saling
  terkait (transaksi memengaruhi saldo, dashboard, dan langganan).
- **Notifikasi browser:** `useNotifications()` mem-poll tiap 60 detik, lalu
  `useBrowserNotifications()` menampilkan `new Notification()` sekali per id (dicatat di
  localStorage, hanya untuk notifikasi < 24 jam).
- **Input nominal:** `MoneyInput` + `parseMoneyInput()` menerima `150.000`, `1.500.000,50`, dan `19.99`.
- **Tema gelap:** mengikuti `prefers-color-scheme`. Warna grafik memakai CSS variable (`--chart-*`).

## 7. Pengujian

```powershell
npm test
npm run typecheck
```

| File | Cakupan |
|---|---|
| `dates.test.ts` | Validasi tanggal, selisih hari, akhir bulan, anchor 31 dan 29 Feb, saran jatuh tempo, zona waktu, parser nominal, normalisasi biaya |
| `engine.test.ts` | Pemilihan tahap H-n, hari-H, terlambat, jeda/batal, auto-record, teks trial/kedaluwarsa/tagihan, status tampilan |
| `api.test.ts` | Saldo (income/expense/transfer), validasi 400, 409 hapus dompet, CSV, anchor saat lunas, konversi USD, perpanjang tanpa transaksi, trial → berbayar, idempotensi notifikasi, penundaan jam pengingat, retry outbox, catat otomatis, dashboard, backup → restore, restore gagal = rollback |

Hasil terakhir: **50 test lulus, 0 gagal** (termasuk login, cron, Telegram dengan API tiruan, dan pencegahan bayar ganda).

## 8. Cara Mengembangkan

**Menambah kolom/tabel:** tambahkan string SQL baru di **akhir** array `MIGRATIONS`
(`server/src/db/migrations.ts`). Jangan mengubah migrasi lama. Bila tabelnya ikut dibackup,
perbarui whitelist kolom di `services/backup.ts`.

**Menambah kanal notifikasi** (mis. WhatsApp/Discord):
```ts
// server/src/reminders/channels.ts
export function discordChannel(webhookUrl: string): Channel {
  return {
    name: 'discord',
    async send({ title, message }) {
      const res = await fetch(webhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: `**${title}**\n${message}` }),
      });
      if (!res.ok) throw new Error(`Discord HTTP ${res.status}`);
    },
  };
}
// lalu daftarkan di createChannels()
```
Outbox otomatis menangani retry dan anti-duplikat.

**Menambah endpoint:** tambahkan skema di `shared/schemas.ts`, fungsi di `services/`, rute di
`routes/`, hook di `client/src/lib/queries.ts`, lalu test di `server/test/api.test.ts`.

## 9. Pemecahan Masalah

| Gejala | Penyebab / solusi |
|---|---|
| `ERR_UNKNOWN_FILE_EXTENSION ".ts"` | Versi Node < 22.18. Perbarui Node.js |
| Halaman kosong di `npm start` | Belum `npm run build` |
| Tanggal "hari ini" meleset | Cek zona waktu di **Pengaturan → Umum** |
| Notifikasi browser tidak muncul | Izinkan di **Pengaturan → Notifikasi**; bila diblokir, buka ikon gembok di address bar |
| Telegram tidak terkirim | Pastikan sudah mengirim pesan ke bot; cek `chat_id`; lihat log `[reminder]` di terminal |
| Ingin mulai dari nol | Hentikan server, hapus `data/cabar.db*`, jalankan lagi |
| Pindah komputer | Salin `data/cabar.db` atau pakai **Backup → Unduh backup**, lalu **Pulihkan** di komputer baru |
