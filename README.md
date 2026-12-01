# CaBar · Catat Bayar

Aplikasi web **pencatat keuangan pribadi** sekaligus **pengingat langganan aplikasi & tagihan
rutin**. Supaya tidak lagi lupa kapan Netflix ditagih, kapan domain kedaluwarsa, atau kapan
trial berubah jadi berbayar.

## Fitur

- **Transaksi:** pemasukan, pengeluaran, dan transfer antar dompet; kategori; pencarian dan filter; export CSV.
- **Dompet:** tunai, bank, e-wallet, kartu kredit; saldo dihitung otomatis.
- **Langganan & tagihan rutin:**
  - siklus bebas (mingguan, bulanan, 3 bulan, tahunan, dst.) dan multi mata uang (USD → IDR);
  - mode auto-renew atau perpanjang manual (kedaluwarsa), plus penanda trial;
  - **Tandai lunas** mencatat transaksi dan memajukan jatuh tempo;
  - **catat otomatis** untuk auto-debit, riwayat pembayaran, dan tampilan **kalender**.
- **Pengingat:** H-30/H-14/H-7/H-3/H-1, hari-H, dan terlambat. Notifikasi di aplikasi,
  **browser**, **Telegram**, dan **email**. Idempoten (tidak dobel) dengan retry otomatis.
- **Dashboard:** total saldo, arus kas 6 bulan, pengeluaran per kategori, biaya langganan per bulan/tahun.
- **Privasi & keamanan:** data di SQLite lokal atau Turso milik Anda; login wajib saat online; token Telegram tidak pernah dikirim ke browser maupun ikut backup.

## Mulai Cepat

Butuh **Node.js ≥ 22.18**.

```powershell
npm install
npm run seed:demo   # opsional: data contoh
npm run dev         # buka http://localhost:5173
```

Mode produksi: `npm run build`, lalu `npm start` (http://127.0.0.1:3000).

Online di Vercel: lihat [docs/06-deploy-vercel.md](docs/06-deploy-vercel.md).

## Dokumentasi

| Dokumen | Isi |
|---|---|
| [docs/01-konsep.md](docs/01-konsep.md) | Masalah, persona, user story, fitur, glosarium, alur |
| [docs/02-plan.md](docs/02-plan.md) | Keputusan teknis, milestone, roadmap, risiko |
| [docs/03-desain.md](docs/03-desain.md) | Arsitektur, ERD, algoritma jatuh tempo & pengingat, API, UI/UX, keamanan |
| [docs/04-implementasi.md](docs/04-implementasi.md) | Instalasi, konfigurasi, menjalankan di latar belakang, struktur kode, testing |
| [docs/05-telegram.md](docs/05-telegram.md) | **Panduan langkah demi langkah** menghubungkan notifikasi Telegram |
| [docs/06-deploy-vercel.md](docs/06-deploy-vercel.md) | Deploy ke Vercel + GitHub, Turso, cron, verifikasi |

## Teknologi

Node.js (TypeScript tanpa build) · Express 5 · libSQL (SQLite lokal / Turso) · Zod · React 19 · Vite ·
Tailwind CSS 4 · TanStack Query · Recharts
