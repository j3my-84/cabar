# 03 — Desain Sistem

## 1. Arsitektur

```mermaid
flowchart TB
    subgraph Browser["Browser (desktop / HP)"]
        UI[React SPA<br/>TanStack Query]
        BN[Notification API<br/>notifikasi browser]
    end

    subgraph Server["Node.js: satu proses"]
        API[Express 5<br/>REST /api]
        VAL[Zod<br/>validasi input]
        SVC[Services<br/>accounts, transactions,<br/>subscriptions, dashboard]
        SCH[Scheduler<br/>tiap 15 menit]
        ENG[Reminder Engine<br/>fungsi murni]
        OUT[(Outbox<br/>tabel notifications)]
        CH[Channels<br/>Telegram, Email]
        DB[(SQLite<br/>data/cabar.db)]
    end

    UI -- "fetch JSON" --> API
    UI -- "poll 60 dtk" --> API
    UI --> BN
    API --> VAL --> SVC --> DB
    SCH --> ENG
    ENG --> SVC
    SCH --> OUT
    OUT --> CH
    OUT --> DB
    CH -- HTTPS/SMTP --> EXT[(Telegram Bot API<br/>SMTP server)]
```

**Kenapa satu proses?** Untuk aplikasi pribadi, memisahkan worker dan API hanya menambah beban
operasional. Scheduler berjalan di proses yang sama dan aman dijalankan berulang karena idempoten.

### Lapisan Kode

| Lapisan | Lokasi | Tanggung jawab |
|---|---|---|
| Shared | `shared/` | Tipe DTO, skema Zod, utilitas tanggal dan uang, dipakai server **dan** client |
| Routes | `server/src/routes/` | HTTP: parsing parameter, validasi, kode status |
| Services | `server/src/services/` | Logika bisnis dan query SQL (parameterized) |
| Reminders | `server/src/reminders/` | `engine.ts` (murni, mudah dites), `scheduler.ts` (efek samping), `channels.ts` |
| DB | `server/src/db/` | Koneksi, migrasi (`PRAGMA user_version`), seed |
| Client | `client/src/` | Halaman per fitur (`features/*`), komponen UI, hooks data |

## 2. Model Data

```mermaid
erDiagram
    accounts ||--o{ transactions : "account_id"
    accounts ||--o{ transactions : "to_account_id (transfer)"
    accounts ||--o{ subscriptions : "metode bayar"
    categories ||--o{ transactions : ""
    categories ||--o{ subscriptions : ""
    subscriptions ||--o{ transactions : "riwayat bayar"
    subscriptions ||--o{ notifications : ""

    accounts {
        int id PK
        text name
        text type "cash|bank|ewallet|credit_card|other"
        int initial_balance "sen"
        text color
        int archived "0/1"
    }
    categories {
        int id PK
        text name
        text type "income|expense"
        text color
        text icon
    }
    transactions {
        int id PK
        text type "income|expense|transfer"
        int amount "sen, > 0"
        text date "YYYY-MM-DD"
        int account_id FK
        int to_account_id FK "hanya transfer"
        int category_id FK
        int subscription_id FK
        text note
    }
    subscriptions {
        int id PK
        text name
        text kind "subscription|bill"
        int amount "sen, mata uang item"
        text currency "IDR|USD|..."
        text interval_unit "day|week|month|year"
        int interval_count
        int anchor_day "1..31"
        text start_date
        text next_due_date
        int auto_renew
        int auto_record
        int is_trial
        text remind_days "JSON [7,3,1]"
        text status "active|paused|cancelled"
    }
    notifications {
        int id PK
        int subscription_id FK
        text type "upcoming|due|overdue|auto_recorded"
        text title
        text message
        text due_date
        text dedupe_key UK
        text read_at
        text delivered_at
        int delivery_attempts
    }
    settings {
        text key PK
        text value "JSON"
    }
```

### Keputusan Penting

1. **Uang = integer sen.** `Rp 186.000` disimpan `18600000`; `$20.00` disimpan `2000`. Seluruh
   aritmetika memakai integer, dan konversi ke desimal hanya terjadi saat ditampilkan.
2. **Transaksi selalu dalam mata uang dasar.** Item berulang boleh USD, tetapi saat "Tandai
   Lunas" yang dicatat adalah nominal yang benar-benar terpotong dalam Rupiah (bisa diedit).
3. **Saldo dihitung, bukan disimpan.** `saldo = initial_balance + Σincome − Σexpense − Σtransfer_keluar + Σtransfer_masuk`.
   Hasilnya selalu konsisten tanpa perlu sinkronisasi.
4. **`CHECK ((type = 'transfer') = (to_account_id IS NOT NULL))`.** Integritas transfer dijaga di level DB.
5. **`anchor_day`.** Tanggal asli jatuh tempo disimpan agar siklus bulanan tidak "bergeser".
6. **Index:** `transactions(date)`, `(account_id)`, `(category_id)`, `(subscription_id)`,
   `subscriptions(status, next_due_date)`, `notifications(read_at)`.

## 3. Logika Domain

### 3.1 Menghitung Jatuh Tempo Berikutnya

```
advance(date, unit, count, anchorDay):
  day   → date + count hari
  week  → date + 7·count hari
  month → bulan + count; tanggal = min(anchorDay, jumlahHari(bulanTujuan))
  year  → sama seperti month dengan 12·count bulan
```

| Mulai | Siklus | Anchor | Urutan jatuh tempo |
|---|---|---|---|
| 31 Jan 2026 | 1 bulan | 31 | 28 Feb → **31 Mar** → 30 Apr → 31 Mei |
| 29 Feb 2024 | 1 tahun | 29 | 28 Feb 2025 → 28 Feb 2026 → 28 Feb 2027 → **29 Feb 2028** |
| 15 Des 2026 | 3 bulan | 15 | 15 Mar → 15 Jun → 15 Sep |
| 1 Des 2026 | 2 minggu | – | 15 Des → 29 Des → 12 Jan |

Tanpa `anchor_day`, 31 Jan → 28 Feb → 28 Mar → 28 Apr, sehingga jatuh tempo bergeser selamanya.

### 3.2 Status Tampilan Item Berulang

```
if status = cancelled → "Dibatalkan"
if status = paused    → "Dijeda"
d = hari(today → next_due_date)
d < 0                 → "overdue"   (label: "Lewat jatuh tempo" atau "Kedaluwarsa" jika tidak auto-renew)
d = 0                 → "due_today"
d ≤ max(remind_days)  → "due_soon"
else                  → "active"
```

### 3.3 Normalisasi Biaya

`biaya_bulanan = amount × faktor(unit) / interval_count`, dengan faktor `day = 30.44`,
`week = 4.348`, `month = 1`, `year = 1/12`. Hasilnya lalu dikonversi ke mata uang dasar memakai
kurs di pengaturan (`1 USD = 18.360,75 IDR`, kurs ECB 1 Des 2026).

### 3.4 Kurs Otomatis

Mode default **otomatis** dengan referensi pilihan pengguna (default ECB):

| Referensi | Sumber data | Jenis kurs |
|---|---|---|
| Kurs Transaksi BI | Halaman kurs transaksi bi.go.id (JPY dikutip per 100) | jual / tengah / beli |
| BCA e-Rate, TT Counter, Bank Notes | Halaman kurs bca.co.id | jual / tengah / beli |
| Mandiri Special Rate, TT Counter, Bank Notes | Halaman kurs bankmandiri.co.id | jual / tengah / beli |
| Kurs Pajak (KMK Kemenkeu) | fiskal.kemenkeu.go.id, berlaku mingguan Rabu–Selasa | tunggal |
| ECB | API [Frankfurter](https://frankfurter.dev) | tengah |
| Pasar global | API [ExchangeRate-API](https://www.exchangerate-api.com) | tengah |

Semua sumber dinormalisasi menjadi "1 unit = n IDR", lalu dihitung kurs silang ke mata uang dasar.
Jual = harga bank saat Anda membeli valas (paling dekat dengan biaya langganan luar negeri);
tengah = rata-rata jual & beli. Halaman bank/BI/Kemenkeu tidak punya API publik, jadi dibaca dari
HTML (`server/src/services/rate-sources.ts`); bila tata letaknya berubah atau situs menolak,
sistem beralih ke ECB lalu ExchangeRate-API, mencatat alasannya (`fallbackReason`, tampil sebagai
peringatan di Pengaturan), dan mencoba sumber pilihan lagi setelah 1 jam. Mata uang yang tidak ada
di sumber pilihan (mis. MYR di BCA Bank Notes) dilengkapi dari ECB (`filled`).

Kurs diambil ulang bila sudah lebih dari 12 jam, mata uang dasar berganti, atau sumber/jenis kurs
diganti, setiap kali siklus pengingat berjalan (scheduler 15 menit / Vercel Cron harian + saat
aplikasi dibuka). Bila semua sumber gagal, kurs terakhir tetap dipakai. Mengisi kurs sendiri otomatis
beralih ke mode **manual** (tidak ditimpa).

**Kartu kurs dashboard** menampilkan USD, EUR, SGD, dan JPY dari referensi yang dipilih di kartu itu
(default = referensi Pengaturan, pilihan diingat per browser). Pilihan ini hanya untuk tampilan; kurs
konversi langganan baru berubah lewat tombol "Pakai untuk konversi". Server men-cache tiap referensi
≤ 30 menit (`internal:rateQuote:*`, tidak ikut backup); bila referensinya sama dengan kurs konversi yang
masih segar, angka konversi itu yang dipakai. Bila sumber gagal, data asli terakhir (≤ 3 hari)
ditampilkan dengan tanda `stale`, bukan diganti angka cadangan.

## 4. Mesin Pengingat

### 4.1 Algoritma (per item aktif, per siklus scheduler)

```
d = hari(today → next_due_date)

1. Jika auto_renew ∧ auto_record ∧ d ≤ 0:
       selama next_due_date ≤ today (maks 24 kali):
           catat transaksi pengeluaran, majukan jatuh tempo, buat notifikasi "auto_recorded"
2. Jika d < 0 → kandidat "overdue"      key = sub:{id}:{due}:overdue
3. Jika d = 0 → kandidat "due"          key = sub:{id}:{due}:d0
4. Jika d > 0 → offset = min{ o ∈ remind_days | o ≥ d }
                kandidat "upcoming"     key = sub:{id}:{due}:d{offset}
5. INSERT OR IGNORE ke notifications (dedupe_key UNIQUE)
```

**Kenapa `min{o ≥ d}`?** Jika server mati dari H-8 sampai H-2 dengan pengingat `[7,3,1]`, saat
hidup di H-2 hanya tahap **H-3** yang dikirim. Tahap H-7 yang sudah basi tidak ikut dikirim, jadi
pengguna tidak menerima beberapa notifikasi sekaligus.

**Idempotensi:** `dedupe_key` memuat tanggal jatuh tempo. Setelah lunas dan tanggal maju, siklus
berikutnya otomatis memakai key baru.

### 4.2 Outbox & Pengiriman

```mermaid
sequenceDiagram
    participant S as Scheduler (15 mnt)
    participant E as Engine
    participant DB as SQLite
    participant C as Telegram/Email
    participant B as Browser

    S->>DB: ambil item aktif
    S->>E: planReminder(item, today)
    E-->>S: kandidat + dedupe_key
    S->>DB: INSERT OR IGNORE notifications
    alt jam lokal ≥ jam pengingat
        S->>DB: ambil delivered_at IS NULL, attempts < 5, ≤ 2 hari
        S->>C: kirim
        alt sukses
            S->>DB: delivered_at = now
        else gagal
            S->>DB: delivery_attempts + 1 (dicoba lagi siklus berikutnya)
        end
    end
    B->>DB: GET /api/notifications (poll 60 dtk)
    B->>B: new Notification(title) untuk yang belum pernah ditampilkan
```

- Notifikasi **in-app** dibuat kapan saja (langsung terlihat di lonceng).
- Kanal **eksternal** hanya dikirim setelah *jam pengingat* (default 08:00) agar tidak mengganggu tengah malam.
- Notifikasi yang sudah dibaca dan lebih dari 90 hari dibersihkan otomatis.

## 5. Spesifikasi API

Semua endpoint ada di bawah `/api`, memakai JSON. Nominal dalam **sen** (integer) dan tanggal `YYYY-MM-DD`.

| Metode | Path | Keterangan |
|---|---|---|
| GET | `/health` | Cek status |
| GET | `/accounts` | Daftar dompet beserta `balance` |
| POST / PUT / DELETE | `/accounts`, `/accounts/:id` | DELETE → `409` bila masih punya transaksi (arsipkan saja) |
| GET | `/categories` | Daftar kategori |
| POST / PUT / DELETE | `/categories`, `/categories/:id` | Nama unik per jenis → `409` bila bentrok |
| GET | `/transactions?from&to&type&accountId&categoryId&subscriptionId&q&limit&offset` | `{ items, total, summary: { income, expense } }` |
| POST / PUT / DELETE | `/transactions`, `/transactions/:id` | |
| GET | `/transactions/export.csv?from&to` | CSV (UTF-8 BOM, siap Excel) |
| GET | `/subscriptions?kind&status` | Item beserta `daysLeft`, `displayStatus`, `baseAmount`, `monthlyCost`, `totalPaid`, `lastPaidDate` |
| POST / PUT / DELETE | `/subscriptions`, `/subscriptions/:id` | |
| POST | `/subscriptions/:id/pay` | `{ amount?, date?, accountId?, note?, recordTransaction? }` → `{ subscription, transaction }` |
| POST | `/subscriptions/:id/status` | `{ status: "active" \| "paused" \| "cancelled" }` |
| GET | `/dashboard?month=YYYY-MM` | Ringkasan untuk dashboard |
| GET | `/notifications?unread=1&limit=` | `{ items, unreadCount }` |
| POST | `/notifications/:id/read`, `/notifications/read-all` | |
| GET | `/reminders/status` | Kanal aktif, waktu jalan terakhir |
| POST | `/reminders/run` | Jalankan pengecekan sekarang (abaikan jam pengingat) |
| POST | `/reminders/test` | Kirim pesan uji ke semua kanal |
| GET / PUT | `/settings` | Pengaturan (termasuk `exchangeRatesAuto`, `exchangeRateSource`, `exchangeRateSide`; menyimpan `exchangeRates` = mode manual) |
| POST | `/settings/exchange-rates/refresh` | Ambil kurs terbaru sekarang; 502 bila semua sumber gagal |
| GET | `/exchange-rates?source=&side=&refresh=1` | Kurs satu referensi untuk kartu dashboard (`{ base, rates, info, stale }`); tidak mengubah kurs konversi |
| GET | `/backup/export` | Backup JSON lengkap |
| POST | `/backup/import` | Restore (menimpa semua data, dalam satu transaksi DB) |

### Contoh

```http
POST /api/subscriptions
{
  "name": "ChatGPT Plus", "kind": "subscription",
  "amount": 2000, "currency": "USD",
  "intervalUnit": "month", "intervalCount": 1,
  "startDate": "2026-06-10", "nextDueDate": "2026-12-10",
  "accountId": 2, "categoryId": 9,
  "autoRenew": true, "autoRecord": false, "isTrial": false,
  "remindDays": [3, 1]
}
```

```http
POST /api/subscriptions/4/pay
{ "amount": 33250000, "date": "2026-12-10", "accountId": 2 }

200 OK
{ "subscription": { "id": 4, "nextDueDate": "2027-01-10", "daysLeft": 40, ... },
  "transaction":  { "id": 87, "type": "expense", "amount": 33250000, ... } }
```

### Format Error

```json
{ "error": "Data tidak valid", "details": [{ "path": "amount", "message": "Nominal harus lebih dari 0" }] }
```

| Kode | Arti |
|---|---|
| 400 | Validasi gagal / ID tidak valid |
| 401 | Basic Auth aktif dan kredensial salah |
| 404 | Data tidak ditemukan |
| 409 | Konflik (duplikat, masih dipakai) |
| 500 | Kesalahan server (detail hanya di log) |

## 6. Desain UI/UX

### 6.1 Peta Halaman

```
/               Dashboard
/transaksi      Daftar & form transaksi
/langganan      Langganan & tagihan rutin (tampilan Daftar | Kalender)
/dompet         Dompet & saldo
/pengaturan     Umum · Kurs · Notifikasi · Kategori · Backup
```

### 6.2 Tata Letak

```
Desktop (≥ 768 px)                         HP (< 768 px)
┌──────────┬───────────────────────────┐   ┌───────────────────────┐
│ ● CaBar  │  Judul halaman   🔔(2) [+]│   │ ● CaBar      🔔(2) [+]│
│          ├───────────────────────────┤   ├───────────────────────┤
│ Dashboard│                           │   │                       │
│ Transaksi│        Konten             │   │       Konten          │
│ Langganan│                           │   │                       │
│ Dompet   │                           │   ├───────────────────────┤
│ Pengaturan                           │   │ 🏠  ↔  🔁  👛  ⚙       │
└──────────┴───────────────────────────┘   └───────────────────────┘
```

### 6.3 Wireframe Dashboard

```
┌─────────────────────────────────────────────────────────────┐
│ ‹ Desember 2026 ›                                           │
├──────────────┬──────────────┬──────────────┬────────────────┤
│ Total Saldo  │ Pemasukan    │ Pengeluaran  │ Langganan/bln  │
│ Rp 12,4 jt   │ Rp 9,5 jt    │ Rp 4,1 jt    │ Rp 812 rb      │
├──────────────┴──────────────┴──────────────┴────────────────┤
│ ⚠ 1 item lewat jatuh tempo: Domain klien.com     [Lunas]    │
├────────────────────────────────┬────────────────────────────┤
│ Segera Jatuh Tempo (30 hari)   │ Pengeluaran per Kategori   │
│ ● Netflix    Rp186rb  3 hari ▸ │ ● Makan    ██████████ 34%  │
│ ● ChatGPT    $20      9 hari ▸ │ ● Tagihan  ██████     21%  │
│ ● Listrik    Rp450rb 14 hari ▸ │ ● Belanja  ████       14%  │
├────────────────────────────────┼────────────────────────────┤
│ Arus Kas 6 Bulan  ▇▅ ▇▃ ▇▆ ... │ Transaksi Terbaru          │
│ [legenda] [Tabel]              │                            │
└────────────────────────────────┴────────────────────────────┘
```

**Keputusan visualisasi data:**
- Pengeluaran per kategori memakai **daftar bar horizontal terurut**, bukan donut. Panjang
  bar lebih mudah dibandingkan daripada sudut irisan. Kategori ke-7 dan seterusnya digabung
  menjadi "Lainnya".
- Arus kas memakai dua seri (pemasukan **biru** `#2a78d6`, pengeluaran **oranye** `#eb6834`),
  bukan hijau/merah, agar tetap terbedakan oleh penderita buta warna. Palet ini divalidasi
  (ΔE CVD ≥ 24) untuk mode terang maupun gelap (`#3987e5` / `#d95926`).
- Selalu ada legenda, tooltip saat hover, satu sumbu Y, dan tombol **Tabel** sebagai alternatif aksesibel.

### 6.4 Kartu Langganan

```
┌──────────────────────────────────────────┐
│ [N] Netflix            Langganan · Trial │
│     Rp 186.000 / bulan                   │
│     Jatuh tempo Sel, 15 Des 2026         │
│     ███████████████░░░░░  [ 3 hari lagi ]│
│     via BCA · auto-renew                 │
│ [✓ Tandai Lunas]              [⋯ menu]   │
└──────────────────────────────────────────┘
```

Bilah progres menunjukkan berapa banyak periode yang sudah berjalan sejak jatuh tempo sebelumnya.

### 6.5 Sistem Warna Status

| Status | Warna | Contoh label |
|---|---|---|
| active | abu-abu / slate | "28 hari lagi" |
| due_soon | kuning / amber | "3 hari lagi" |
| due_today | oranye | "Hari ini" |
| overdue | merah / rose | "Lewat 2 hari" / "Kedaluwarsa" |
| paused | biru / sky | "Dijeda" |
| cancelled | abu-abu, teks dicoret | "Dibatalkan" |
| Pemasukan / Pengeluaran | emerald / rose | `+Rp 9,5 jt` / `−Rp 50 rb` |

### 6.6 Prinsip UX

- **Tombol "+" global** membuka form transaksi dari halaman mana pun.
- **Input nominal fleksibel:** `150000`, `150.000`, `1.500.000,50`, dan `19.99` (USD) semuanya dipahami.
- **Form langganan menyarankan jatuh tempo** dari tanggal mulai dan siklus, dan tetap bisa diubah manual.
- **Tandai Lunas** menampilkan pratinjau jatuh tempo berikutnya sebelum disimpan.
- **Mode gelap** otomatis mengikuti sistem operasi.
- **Aksesibilitas:** label pada setiap input, fokus keyboard terlihat, modal bisa ditutup dengan `Esc`, kontras warna memadai.

## 7. Keamanan & Privasi

| Aspek | Penerapan |
|---|---|
| Paparan jaringan | Default `HOST=127.0.0.1` (hanya komputer sendiri) |
| Autentikasi | Opsional HTTP Basic Auth (`AUTH_USER`/`AUTH_PASSWORD`) dengan perbandingan *timing-safe* |
| SQL injection | Semua query memakai parameter (`?` / `:name`); import JSON memakai **whitelist kolom** |
| Validasi | Zod di setiap endpoint tulis, batas panjang teks, enum yang ketat |
| Rahasia | Token Telegram dan password SMTP hanya di `.env`, tidak disimpan di DB maupun dikirim ke client |
| Error | Detail error internal hanya di log server, client menerima pesan umum |
| Backup | Export JSON lengkap; file `data/cabar.db` bisa disalin langsung |
