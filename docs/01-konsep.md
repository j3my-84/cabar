# 01 — Konsep Produk: CaBar (Catat Bayar)

> **CaBar** = **Ca**tat **Ba**ya**r**. Aplikasi pencatat keuangan pribadi yang juga
> mengingatkan kapan langganan aplikasi dan tagihan rutin jatuh tempo atau kedaluwarsa.

## 1. Latar Belakang & Masalah

| Masalah | Dampak nyata |
|---|---|
| Pengeluaran harian tidak tercatat | Akhir bulan tidak tahu uang habis ke mana |
| Langganan digital makin banyak (Netflix, Spotify, ChatGPT, iCloud, Google One, Canva, domain, hosting, VPN) dengan tanggal dan siklus berbeda | Lupa membatalkan langganan yang tidak dipakai, tetap tertagih |
| Layanan yang **tidak** diperpanjang otomatis (domain, hosting, lisensi, voucher) | Layanan terputus atau **expired** karena lupa memperpanjang |
| Free trial yang otomatis berubah jadi berbayar | Tertagih tanpa sadar |
| Tagihan rutin pribadi (listrik, internet, BPJS, kos, cicilan) | Telat bayar dan kena denda |
| Langganan dalam mata uang asing (USD) | Sulit tahu biaya sebenarnya per bulan dalam Rupiah |

Inti masalahnya: **mencatat** (apa yang sudah terjadi) dan **mengingat** (apa yang akan terjadi)
biasanya ada di dua aplikasi berbeda, atau tidak ada sama sekali.

## 2. Visi

> *"Satu tempat untuk mencatat uang masuk dan keluar, tanpa pernah lagi kelewatan jatuh tempo."*

## 3. Persona & Skenario

**Persona A: Rina (27, karyawan swasta).** Punya 8 langganan digital. Ingin tahu total biaya
langganan per bulan dan ingin diingatkan H-3 sebelum ditagih, supaya sempat membatalkan yang
jarang dipakai.

**Persona B: Budi (32, freelancer web).** Mengelola domain dan hosting yang **tidak**
auto-renew. Kalau expired, situs klien mati. Butuh pengingat berlapis (H-30, H-14, H-7, H-1).

**Persona C: Sari (40, ibu rumah tangga).** Mencatat belanja harian dan tagihan rumah
(listrik, PDAM, internet, iuran sekolah). Butuh pencatatan cepat dan ringkasan bulanan.

### User Stories

| ID | Sebagai… | Saya ingin… | Supaya… |
|---|---|---|---|
| US-01 | pengguna | mencatat pemasukan/pengeluaran dalam < 10 detik | pencatatan jadi kebiasaan |
| US-02 | pengguna | punya beberapa dompet (tunai, bank, e-wallet, kartu kredit) | saldo tiap sumber dana terlihat |
| US-03 | pengguna | memindahkan dana antar dompet (transfer) | saldo tetap akurat tanpa dihitung sebagai pengeluaran |
| US-04 | pengguna | mengelompokkan transaksi per kategori | tahu pos pengeluaran terbesar |
| US-05 | pelanggan aplikasi | mendaftarkan langganan beserta siklusnya (bulanan, tahunan, tiap 3 bulan, mingguan) | jatuh tempo berikutnya dihitung otomatis |
| US-06 | pelanggan aplikasi | diingatkan H-n sebelum jatuh tempo atau kedaluwarsa | tidak tertagih tanpa sadar dan tidak terputus |
| US-07 | pengguna trial | menandai langganan sebagai *trial* | diingatkan untuk membatalkan sebelum mulai ditagih |
| US-08 | pengguna | menekan "Tandai Lunas" | pembayaran tercatat sebagai transaksi dan jatuh tempo maju satu siklus |
| US-09 | pengguna auto-debit | pembayaran langganan tercatat otomatis saat jatuh tempo | tidak perlu mencatat manual |
| US-10 | pengguna | melihat total biaya langganan per bulan/tahun dalam Rupiah (termasuk yang USD) | bisa berhemat |
| US-11 | pengguna | menerima notifikasi di browser, Telegram, atau email | tetap ingat walau aplikasi tidak dibuka |
| US-12 | pengguna | backup dan restore data, export CSV | data aman dan bisa diolah di Excel |

## 4. Fitur Inti (MVP)

| Modul | Fitur |
|---|---|
| **Dompet** | CRUD dompet (tunai, bank, e-wallet, kartu kredit, lainnya), saldo awal, saldo berjalan, arsip |
| **Kategori** | Kategori pemasukan/pengeluaran dengan warna; kategori bawaan sudah disiapkan |
| **Transaksi** | Pemasukan, pengeluaran, transfer; filter bulan, jenis, kategori, dompet, pencarian; export CSV |
| **Langganan & Tagihan Rutin** | Dua jenis: *Langganan Aplikasi* dan *Tagihan Rutin*. Siklus fleksibel (setiap N hari/minggu/bulan/tahun), multi mata uang, auto-renew atau kedaluwarsa, trial, metode bayar, riwayat pembayaran, jeda dan batalkan |
| **Pengingat** | Pengingat H-n yang bisa diatur per item (mis. H-7, H-3, H-1), hari-H, dan lewat jatuh tempo. Catat otomatis untuk auto-debit |
| **Notifikasi** | Pusat notifikasi di aplikasi, notifikasi browser, Telegram (opsional), email (opsional) |
| **Dashboard** | Total saldo, pemasukan dan pengeluaran bulan ini, biaya langganan per bulan, daftar yang segera jatuh tempo, grafik arus kas 6 bulan, pengeluaran per kategori, kartu kurs hari ini (USD, EUR, SGD, JPY) dengan pilihan referensi |
| **Pengaturan** | Mata uang dasar, zona waktu, jam kirim pengingat, kurs otomatis harian dengan pilihan referensi (BI, BCA, Mandiri, Kurs Pajak Kemenkeu, ECB, pasar global; jual/tengah/beli) atau manual, default pengingat, kategori, backup/restore JSON |

## 5. Konsep Kunci (Glosarium)

| Istilah | Arti di CaBar |
|---|---|
| **Dompet** (*account*) | Sumber dana: tunai, rekening bank, e-wallet, kartu kredit |
| **Transaksi** | Catatan uang: `income` (pemasukan), `expense` (pengeluaran), `transfer` (antar dompet) |
| **Item berulang** | Langganan aplikasi **atau** tagihan rutin; keduanya memakai mesin yang sama |
| **Siklus** | `interval_count` × `interval_unit`, misalnya 1 bulan, 3 bulan, 1 tahun, 2 minggu |
| **Jatuh tempo** (*next due date*) | Tanggal tagihan berikutnya, atau tanggal **kedaluwarsa** jika tidak auto-renew |
| **Auto-renew** | Diperpanjang otomatis oleh penyedia (auto-debit). Jika **tidak**, item dianggap *kedaluwarsa* saat lewat tanggal |
| **Trial** | Masa coba gratis. Pengingat menyarankan pembatalan sebelum mulai ditagih |
| **Pengingat H-n** | Notifikasi n hari sebelum jatuh tempo |
| **Tandai Lunas** | Mencatat pembayaran (opsional sebagai transaksi) lalu memajukan jatuh tempo satu siklus |
| **Catat otomatis** | Untuk auto-renew: sistem mencatat transaksi pengeluaran sendiri saat jatuh tempo |
| **Mata uang dasar** | Mata uang pembukuan (default IDR). Item dalam mata uang lain dikonversi dengan kurs harian (ECB, otomatis) atau kurs manual |

## 6. Alur Utama

```mermaid
flowchart LR
    A[Tambah langganan<br/>Netflix, 1 bulan,<br/>jatuh tempo 15 Des] --> B{Scheduler<br/>cek berkala}
    B -->|H-7, H-3, H-1| C[Notifikasi pengingat<br/>in-app, browser,<br/>Telegram, email]
    B -->|Hari-H| D[Notifikasi jatuh tempo]
    B -->|Lewat tanggal| E[Notifikasi terlambat<br/>atau kedaluwarsa]
    B -->|Auto-renew dan<br/>catat otomatis| F[Transaksi dibuat otomatis]
    C --> G[Pengguna bayar]
    D --> G
    E --> G
    G --> H[Tandai Lunas]
    H --> I[Transaksi pengeluaran tercatat]
    H --> J[Jatuh tempo maju<br/>ke 15 Jan]
    F --> J
    J --> B
```

## 7. Prinsip Desain Produk

1. **Local-first & privasi.** Data keuangan disimpan di komputer pengguna (SQLite), tidak dikirim ke cloud pihak ketiga.
2. **Cepat dicatat.** Tombol "Tambah" selalu ada di semua halaman, dan form hanya meminta yang wajib.
3. **Pengingat yang tidak spam.** Satu notifikasi per tahap per periode, idempoten, dan tidak dikirim tengah malam (ada jam kirim).
4. **Jujur soal uang.** Nominal disimpan sebagai bilangan bulat (sen), bukan float, sehingga tidak ada selisih pembulatan.
5. **Indonesia dulu.** Antarmuka Bahasa Indonesia, format Rupiah, zona waktu WIB/WITA/WIT.

## 8. Di Luar Cakupan MVP (Non-goals)

- Sinkronisasi otomatis dengan bank atau open banking.
- Multi-pengguna dan berbagi dompet keluarga (MVP: satu pengguna; ada opsi Basic Auth).
- Anggaran (budget) per kategori, investasi, OCR struk.
- Aplikasi mobile native (MVP: web responsif yang nyaman di HP).

Semua di atas masuk roadmap di [02-plan.md](02-plan.md).

## 9. Indikator Keberhasilan

| Indikator | Target |
|---|---|
| Langganan yang terlewat tanpa notifikasi | 0 |
| Waktu mencatat satu transaksi | < 10 detik |
| Notifikasi duplikat untuk tahap yang sama | 0 (dijamin `dedupe_key` unik) |
| Selisih saldo karena pembulatan | 0 (nominal integer) |
