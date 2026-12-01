# 06 — Deploy ke Vercel + GitHub

> **Instalasi saat ini:** produksi di **https://cabar.vercel.app** (proyek Vercel `tdi4/cabar`),
> kode di **github.com/j3my-84/cabar** (private), cron `/api/cron/reminders` tiap `0 1 * * *` UTC.

## 1. Arsitektur di Vercel

```mermaid
flowchart LR
    GH[GitHub repo] -- push ke main --> VB[Vercel Build<br/>npm run build:vercel]
    VB --> ST[Static: React<br/>CDN Vercel]
    VB --> FN[Function /api<br/>Express, Node 24]
    FN <--> DB[(Turso<br/>libSQL / SQLite)]
    CR[Vercel Cron<br/>01:00 UTC = 08:00 WIB] -- GET /api/cron/reminders<br/>Bearer CRON_SECRET --> FN
    FN --> TG[Telegram Bot API]
    U[Browser / HP] --> ST
    U -- cookie sesi --> FN
```

| Hal | Server lokal | Vercel |
|---|---|---|
| Database | File SQLite `data/cabar.db` | **Turso** (`TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`) |
| Pengingat | `setInterval` tiap 15 menit | **Vercel Cron** sekali sehari (paket Hobby) + saat aplikasi dibuka |
| Login | Opsional | **Wajib**: tanpa `AUTH_USER`/`AUTH_PASSWORD` semua API ditolak (*fail closed*) |
| Build | `vite build` | `scripts/build-vercel.mjs` menghasilkan `.vercel/output` (Build Output API v3) |

Kenapa Turso? Vercel bersifat *serverless*: file di disk hilang setiap instance berganti.
Turso memakai dialek SQLite yang sama, jadi semua query dan migrasi tetap utuh.

## 2. Environment Variable

| Variabel | Wajib | Isi |
|---|---|---|
| `TURSO_DATABASE_URL` | ✅ | Otomatis terisi saat database Turso dihubungkan |
| `TURSO_AUTH_TOKEN` | ✅ | Otomatis terisi saat database Turso dihubungkan |
| `AUTH_USER` | ✅ | Nama pengguna untuk login |
| `AUTH_PASSWORD` | ✅ | Kata sandi login (minimal 12 karakter, buat sendiri) |
| `AUTH_SECRET` | disarankan | String acak panjang untuk menandatangani cookie sesi |
| `CRON_SECRET` | ✅ | String acak ≥ 16 karakter; Vercel mengirimnya ke endpoint cron |
| `DEFAULT_TIMEZONE` | – | Default `Asia/Jakarta` |
| `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` | – | Opsional. Lebih mudah diatur lewat halaman Pengaturan ([05-telegram.md](05-telegram.md)) |

Setelah mengubah environment variable, **deploy ulang** (Deployments → ⋯ → Redeploy) agar nilainya terpakai.

## 3. Langkah Deploy (pertama kali)

### 3.1 GitHub
```powershell
git init
git add .
git commit -m "CaBar: catat keuangan & pengingat langganan"
gh repo create cabar --private --source . --push
```

### 3.2 Proyek Vercel & koneksi GitHub
```powershell
vercel link --yes --project cabar
vercel git connect
```
Bila diminta, izinkan **Vercel GitHub App** mengakses repo `cabar` di halaman GitHub yang terbuka.
Setelah ini setiap `git push` ke `main` otomatis membuat deploy produksi, dan setiap branch/PR
mendapat *preview deployment*.

### 3.3 Database Turso
Pilih salah satu cara:
- **Dashboard:** buka proyek di vercel.com → **Storage** → **Create Database** → **Turso Cloud**
  → setujui syarat layanan → hubungkan ke proyek `cabar` (environment Production, Preview, Development).
- **CLI:**
  ```powershell
  vercel integration add tursocloud
  ```
  Syarat layanan harus disetujui sendiri di terminal interaktif.

Kedua cara di atas otomatis menambahkan `TURSO_DATABASE_URL` dan `TURSO_AUTH_TOKEN` ke proyek.
Tabel dibuat otomatis (migrasi) saat API pertama kali dipanggil.

### 3.4 Login & cron
```powershell
vercel env add AUTH_USER production
vercel env add AUTH_PASSWORD production
vercel env add AUTH_SECRET production
vercel env add CRON_SECRET production
```
Setiap perintah meminta nilainya di terminal (tidak tersimpan di riwayat shell).
Untuk `AUTH_SECRET` dan `CRON_SECRET`, pakai string acak, contohnya hasil dari:
```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
```

### 3.5 Deploy
```powershell
git push
```
atau deploy manual: `vercel --prod`.

## 4. Verifikasi Setelah Deploy

| Cek | Cara | Hasil yang diharapkan |
|---|---|---|
| Kesehatan | Buka `https://<domain>/api/health` | `{"ok":true,...,"mode":"cron"}` |
| Login wajib | Buka `https://<domain>/api/accounts` tanpa login | `401 Silakan masuk terlebih dahulu` |
| Aplikasi | Buka `https://<domain>` | Halaman **Masuk**, lalu dashboard setelah login |
| Cron terlindungi | `https://<domain>/api/cron/reminders` | `401 Tidak diizinkan` |
| Cron terdaftar | Vercel → proyek → **Settings → Cron Jobs** | `/api/cron/reminders` · `0 1 * * *` |
| Telegram | Ikuti [05-telegram.md](05-telegram.md) | Pesan uji masuk |

## 5. Pemecahan Masalah

| Gejala | Penyebab | Solusi |
|---|---|---|
| Semua perintah `vercel` gagal dengan `TypeError: fetch failed`, padahal browser normal | Antivirus/jaringan memeriksa HTTPS dengan sertifikatnya sendiri. Windows mempercayainya, tetapi Node.js tidak (`UNABLE_TO_VERIFY_LEAF_SIGNATURE`) | Untuk sesi terminal ini: `$env:NODE_USE_SYSTEM_CA = '1'`. Agar permanen: `setx NODE_USE_SYSTEM_CA 1`, lalu buka terminal baru. **Jangan** memakai `NODE_TLS_REJECT_UNAUTHORIZED=0` |
| `vercel git connect`: *Failed to connect … make sure you have access* | Vercel GitHub App belum diberi akses ke repo private | Vercel → proyek → **Settings → Git → Connect Git Repository → GitHub**, izinkan repo `cabar` |
| `/api/health` → *TURSO_DATABASE_URL belum diatur* | Deploy dibuat sebelum database dihubungkan | Deploy ulang (`vercel deploy --prod` atau Redeploy di dashboard) |
| Halaman menampilkan *Login belum diatur* | `AUTH_USER` / `AUTH_PASSWORD` kosong | Isi keduanya, lalu deploy ulang |

## 6. Operasional

- **Log:** Vercel → proyek → **Logs** (filter `/api`). Pesan scheduler diawali `[reminder]`.
- **Menjalankan pengingat manual:** Pengaturan → **Cek pengingat sekarang**, atau tombol *Run* di
  halaman Cron Jobs Vercel.
- **Backup:** Pengaturan → **Unduh backup lengkap**. Turso juga menyimpan *point-in-time recovery*.
- **Ganti kata sandi:** ubah `AUTH_PASSWORD` di Vercel, lalu redeploy. Semua sesi lama otomatis keluar
  bila `AUTH_SECRET` tidak diisi; bila diisi, ganti juga `AUTH_SECRET`.
- **Batas paket Hobby:** cron maksimal sekali sehari dengan presisi ±59 menit. Untuk pengecekan tiap jam,
  upgrade ke Pro lalu ubah `REMINDER_CRON` di `scripts/build-vercel.mjs` (mis. `0 * * * *`).
