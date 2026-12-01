# 05 — Panduan Notifikasi Telegram

Dengan Telegram, pengingat jatuh tempo langganan dan tagihan masuk ke HP Anda, **walau CaBar
tidak sedang dibuka**. Waktu yang dibutuhkan: ±3 menit, tanpa biaya.

> **Yang perlu disiapkan:** aplikasi Telegram (HP atau desktop) yang sudah login, dan CaBar
> yang bisa Anda buka (lokal atau versi Vercel).

---

## Ringkasan 4 langkah

| # | Di mana | Yang dilakukan | Hasil |
|---|---|---|---|
| 1 | Telegram | Buat bot lewat **@BotFather** | Anda mendapat **token** bot |
| 2 | CaBar | Tempel token di **Pengaturan → Notifikasi Telegram** | Muncul "Terhubung ke @nama_bot" |
| 3 | Telegram lalu CaBar | Tekan **Start** di bot Anda, lalu **Deteksi chat saya** di CaBar | Muncul "Chat tujuan: nama Anda" |
| 4 | CaBar | **Kirim pesan uji** | Pesan "Tes notifikasi CaBar" masuk di Telegram |

---

## Langkah 1: Buat bot di Telegram

1. Buka Telegram, lalu cari **`@BotFather`** di kolom pencarian.
   - Pilih akun **BotFather** yang bertanda **centang biru**. Ini akun resmi Telegram; abaikan akun tiruan.
   - Atau, di halaman Pengaturan CaBar, klik tombol **Buka @BotFather**.
2. Tekan tombol **Start** (atau **Mulai**) di bawah layar.
3. Ketik lalu kirim:
   ```
   /newbot
   ```
4. BotFather bertanya *"Alright, a new bot. How are we going to call it?"*.
   Ketik **nama tampilan** bot, bebas. Contoh: `Pengingat Bayar`
5. BotFather bertanya *"Now let's choose a username for your bot"*.
   Ketik **username** yang **harus diakhiri `bot`** dan belum dipakai orang lain.
   Contoh: `bayar_jemy_bot` atau `CabarJemyBot`.
   - Jika muncul *"Sorry, this username is already taken"*, coba username lain.
6. BotFather membalas pesan berisi **token**, bentuknya seperti ini:
   ```
   7012345678:AAHk3mP0qR-sT9uVwXyZ1a2b3c4d5e6f7g8
   ```
7. **Salin token itu** (ketuk teks token untuk menyalin).

> 🔒 **Jaga kerahasiaan token.** Siapa pun yang memegang token bisa mengirim pesan atas nama bot
> Anda. Jangan kirim token ke grup, jangan unggah ke GitHub, dan jangan bagikan ke orang lain.
> Bila token bocor, kirim `/revoke` ke @BotFather untuk membuat token baru.

## Langkah 2: Tempel token di CaBar

1. Buka CaBar, lalu masuk ke menu **Pengaturan** (ikon roda gigi).
2. Gulir ke kartu **Notifikasi Telegram**.
3. Pada langkah **2 · Tempel token bot di sini**, tempel token dari langkah 1.
4. Klik **Simpan & periksa**.
5. Bila berhasil, muncul pesan **"Token benar. Terhubung ke @nama_bot_anda."**

| Pesan error | Artinya | Solusi |
|---|---|---|
| *Format token tidak sesuai* | Token terpotong atau ada spasi/karakter lain | Salin ulang token selengkapnya dari BotFather |
| *Token bot tidak valid* | Token salah atau sudah di-*revoke* | Kirim `/mybots` ke BotFather → pilih bot → **API Token** untuk melihat token terbaru |
| *Tidak bisa menghubungi server Telegram* | Internet putus atau Telegram diblokir di jaringan | Periksa koneksi, lalu coba lagi |

## Langkah 3: Kirim pesan ke bot, lalu deteksi chat

Bot Telegram **tidak boleh mengirim pesan duluan** kepada orang yang belum pernah menyapanya.
Karena itu Anda perlu menyapa bot sekali.

1. Di CaBar, klik **Buka @nama_bot_anda**, atau cari username bot Anda di Telegram.
2. Tekan **Start**. Telegram otomatis mengirim `/start`; boleh juga mengetik `halo`.
3. Kembali ke CaBar, lalu klik **Deteksi chat saya**.
4. Bila berhasil, muncul **"Chat tujuan: Nama Anda (id 123456789)"**.

| Masalah | Solusi |
|---|---|
| *Belum ada pesan masuk ke bot* | Pastikan Anda membuka bot yang **benar** (username sama persis), menekan **Start**, lalu klik **Deteksi chat saya** lagi. Pesan yang lebih lama dari 24 jam tidak terbaca; kirim pesan baru |
| Ingin pengingat masuk ke **grup keluarga** | Tambahkan bot ke grup, kirim satu pesan di grup (mis. `/start@nama_bot`), lalu klik **Deteksi chat saya**. Chat grup akan terpilih bila tidak ada chat pribadi yang lebih baru |

## Langkah 4: Kirim pesan uji

1. Klik **Kirim pesan uji**.
2. Di Telegram akan masuk pesan:
   > 🔔 **Tes notifikasi CaBar**
   > Berhasil! Pengingat jatuh tempo langganan dan tagihan Anda akan dikirim ke chat ini.
3. Selesai. Status kartu berubah menjadi **Terhubung**.

---

## Kapan pengingat dikirim?

| Versi CaBar | Jadwal pengiriman ke Telegram |
|---|---|
| **Vercel** (online) | Setiap pagi, sekitar **08.00 WIB** (Vercel Cron, bisa meleset ±1 jam di paket gratis), plus saat Anda membuka aplikasi (maksimal tiap 30 menit) |
| **Lokal** (`npm start`) | Dicek tiap 15 menit; dikirim setelah **jam pengingat** di Pengaturan → Umum (default 08.00) |

Setiap tahap (H-7, H-3, H-1, hari-H, terlambat) dikirim **sekali saja** per periode. Bila
Telegram sedang gangguan, pesan dicoba ulang otomatis hingga 5 kali.

Contoh pesan yang akan Anda terima:

> 🔔 **Netflix jatuh tempo 3 hari lagi**
> Rp 186.000 akan ditagih pada Jum, 4 Des 2026. Pastikan saldo cukup, atau batalkan jika tidak dipakai lagi.

## Alternatif: atur lewat environment variable

Cara ini cocok untuk administrator. Isi dua variabel berikut di `.env` (lokal) atau di Vercel
→ **Settings → Environment Variables**:

```
TELEGRAM_BOT_TOKEN=7012345678:AAHk3mP0qR-...
TELEGRAM_CHAT_ID=123456789
```

Cara mendapatkan `TELEGRAM_CHAT_ID` secara manual: setelah menekan Start di bot, buka
`https://api.telegram.org/bot<TOKEN>/getUpdates` di browser, lalu cari angka di `"chat":{"id": ...}`.
Bila variabel ini diisi, pengaturan dari halaman CaBar dinonaktifkan dan nilai environment yang dipakai.

## Memutuskan Telegram

Di kartu **Notifikasi Telegram**, klik **Putuskan Telegram**. Token dihapus dari database.
Untuk menonaktifkan bot sepenuhnya, kirim `/deletebot` ke @BotFather.

## Keamanan

- Token disimpan di database Anda sendiri (Turso atau SQLite lokal), **tidak pernah** dikirim balik
  ke browser, dan **tidak ikut** file backup.
- Halaman Pengaturan hanya bisa dibuka setelah login (versi Vercel).
- CaBar hanya **mengirim** pesan. CaBar tidak membaca percakapan lain di Telegram Anda.
