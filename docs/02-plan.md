# 02 — Rencana Pengembangan (Plan)

## 1. Ruang Lingkup

**Masuk MVP (v1.0):** semua fitur di [01-konsep.md §4](01-konsep.md#4-fitur-inti-mvp).

**Asumsi:**
- Satu pengguna per instalasi, dijalankan di komputer pribadi atau server rumahan.
- Akses lewat browser (desktop dan HP di jaringan yang sama).
- Kurs mata uang asing diambil otomatis tiap hari dari API publik gratis tanpa API key (ECB via Frankfurter, cadangan ExchangeRate-API); bisa diganti ke mode manual.

## 2. Keputusan Teknis Utama

| Keputusan | Pilihan | Alasan |
|---|---|---|
| Arsitektur | Monolit: REST API + SPA dalam satu repo | Sederhana untuk dipasang dan dirawat oleh satu orang |
| Runtime | Node.js ≥ 22.18 (dites di 24) | Bisa menjalankan TypeScript langsung (*type stripping*) dan punya SQLite bawaan (`node:sqlite`), jadi tidak perlu kompilasi native |
| Database | SQLite (file `data/cabar.db`) | Satu file, tanpa server DB, mudah dibackup, transaksi ACID |
| Backend | Express 5 + Zod | Matang, ringan; Zod dipakai bersama oleh server dan client |
| Frontend | React 19 + Vite + Tailwind CSS v4 + TanStack Query + Recharts | Produktif, cepat, responsif; cache data dan refetch otomatis |
| Penjadwal | Scheduler internal (interval 15 menit) + mesin pengingat idempoten | Tanpa dependensi cron eksternal; aman dijalankan berulang |
| Notifikasi | Outbox di tabel `notifications` → kanal in-app, browser, Telegram, email | Pengiriman bisa diulang (retry) tanpa duplikat |
| Uang | Integer dalam **sen** (1/100 unit) | Menghindari galat floating point |
| Tanggal | String `YYYY-MM-DD` + zona waktu dari pengaturan | Jatuh tempo adalah tanggal kalender, bukan timestamp |

## 3. Tahapan (Milestone)

| Fase | Isi | Deliverable | Kriteria diterima | Status |
|---|---|---|---|---|
| **F0 Fondasi** | Struktur repo, tooling, konfigurasi, migrasi DB | `package.json`, `tsconfig`, `server/src/db/*` | `npm run dev` jalan; DB terbentuk otomatis | ✅ |
| **F1 Data inti** | Dompet, kategori, transaksi (+ transfer), seed default | API `/accounts`, `/categories`, `/transactions` | Saldo dompet benar untuk income/expense/transfer | ✅ |
| **F2 Langganan & tagihan** | CRUD item berulang, siklus, anchor day, multi mata uang, trial, status | API `/subscriptions`, `/subscriptions/:id/pay` | 31 Jan + 1 bulan = 28/29 Feb, lalu kembali ke 31 Mar | ✅ |
| **F3 Mesin pengingat** | Engine murni, scheduler, outbox, kanal Telegram/email, catat otomatis | `server/src/reminders/*` | Jalan dua kali = notifikasi tidak dobel; H-n tepat | ✅ |
| **F4 Dashboard** | Ringkasan bulan, grafik arus kas, kategori, segera jatuh tempo | API `/dashboard`, halaman Dashboard | Angka cocok dengan daftar transaksi | ✅ |
| **F5 UI lengkap** | Halaman transaksi, langganan (daftar + kalender), dompet, pengaturan, pusat notifikasi | `client/src/**` | Responsif di 375 px; semua alur bisa dikerjakan tanpa API manual | ✅ |
| **F6 Pengaturan & backup** | Kurs, zona waktu, jam pengingat, backup/restore JSON, export CSV | API `/settings`, `/backup/*` | Restore dari hasil export menghasilkan data identik | ✅ |
| **F7 QA & dokumentasi** | Unit test (tanggal, engine), integration test API, dokumen | `server/test/*`, `docs/*` | `npm test` dan `npm run typecheck` lolos | ✅ |
| **F8 Kurs otomatis** | Kurs harian dari ECB (Frankfurter) + cadangan ExchangeRate-API, mode otomatis/manual, tombol "Perbarui sekarang" | `services/exchange-rates.ts`, `POST /settings/exchange-rates/refresh` | Kurs silang benar untuk mata uang dasar apa pun; sumber gagal → kurs lama tetap dipakai | ✅ |
| **F9 Pilihan referensi kurs** | Kurs Transaksi BI, BCA (e-Rate/TT Counter/Bank Notes), Mandiri (Special Rate/TT Counter/Bank Notes), Kurs Pajak Kemenkeu, ECB, pasar global; jenis kurs jual/tengah/beli | `shared/rates.ts`, `services/rate-sources.ts` | Sumber pilihan gagal → cadangan ECB lalu dicoba lagi tiap jam; mata uang yang tidak ada dilengkapi dari ECB | ✅ |
| **F10 Kartu kurs dashboard** | Kurs USD, EUR, SGD, JPY dari referensi pilihan (sama dengan Pengaturan), tanpa mengubah kurs konversi; tombol "Pakai untuk konversi" | `GET /exchange-rates`, `ExchangeRatesCard.tsx` | Cache ≤ 30 menit per referensi; sumber gagal → data terakhir ditandai | ✅ |

## 4. Roadmap Setelah MVP

| Versi | Fitur | Catatan |
|---|---|---|
| v1.1 | **Anggaran per kategori** dengan peringatan 80% dan 100% | Tabel `budgets(category_id, month, amount)` |
| v1.1 | **PWA + Web Push** (service worker, VAPID) | Notifikasi muncul walau tab ditutup |
| v1.2 | **Login multi-pengguna** (sesi + hash argon2) dan dompet bersama keluarga | Kolom `user_id` di semua tabel |
| v1.2 | **Import mutasi bank** (CSV BCA/Mandiri/BRI) dengan pemetaan kolom | Deteksi duplikat dengan hash baris |
| v1.3 | **Kanal WhatsApp** (WA Business API atau gateway) | Implementasi `Channel` baru |
| v1.4 | Lampiran foto struk, OCR | Penyimpanan file lokal |
| v2.0 | Aplikasi mobile (React Native / Capacitor) | Pakai ulang API yang sama |

## 5. Risiko & Mitigasi

| Risiko | Dampak | Mitigasi |
|---|---|---|
| Server/komputer mati saat hari pengingat | Pengingat terlambat | Engine memilih tahap paling relevan saat hidup kembali (tidak mengirim tahap basi); dashboard selalu menampilkan item terlambat |
| Notifikasi dobel karena scheduler jalan berulang | Spam | `dedupe_key UNIQUE` + `INSERT OR IGNORE` |
| Kanal eksternal gagal (internet putus) | Notifikasi hilang | Outbox: `delivered_at` + `delivery_attempts`, retry maksimal 5 kali |
| Tanggal akhir bulan (29/30/31) | Jatuh tempo bergeser permanen | `anchor_day` menyimpan tanggal asli |
| Data hilang (disk rusak) | Fatal | Backup JSON satu klik; file SQLite tunggal mudah disalin |
| Diakses orang lain di jaringan | Kebocoran data | Default bind `127.0.0.1`; Basic Auth opsional bila dibuka ke LAN |
| Kurs usang / API kurs mati | Estimasi biaya kurang tepat | Kurs otomatis diperbarui tiap ≤ 12 jam; bila sumber pilihan (mis. situs bank berubah/menolak) gagal, beralih ke ECB lalu ExchangeRate-API dan ditandai di UI; bila semua gagal, kurs terakhir tetap dipakai. Nominal aktual tetap bisa diubah saat "Tandai Lunas" |

## 6. Definition of Done

- Fitur punya validasi input (Zod) di server dan pesan error berbahasa Indonesia.
- Logika domain penting punya unit test; alur API utama punya integration test.
- `npm run typecheck` dan `npm test` lolos.
- UI bisa dipakai di layar 375 px (HP) dan desktop, mode terang dan gelap.
- Dokumen diperbarui.
