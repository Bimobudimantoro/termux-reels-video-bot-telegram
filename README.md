# 🎬 Reel Bot Telegram — Termux Reels Video Bot

[![Termux](https://img.shields.io/badge/Termux-Android-3DDC84)](https://termux.dev)
[![Node](https://img.shields.io/badge/Node-%3E%3D18-339933)](https://nodejs.org)
[![ElevenLabs](https://img.shields.io/badge/Voice-ElevenLabs%20Adam-000000)](https://elevenlabs.io)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)
[![No npm deps](https://img.shields.io/badge/npm%20deps-zero-brightgreen.svg)](#-isi-repo)

Bot Telegram untuk **Termux (Android)** yang mengubah file **`.txt` berisi HTML reel**
(jawaban AI) menjadi **video MP4 1080×1920 bernarasi**, lalu mengirim videonya balik ke chat.

Dibangun di atas: [termux-reel-studio](https://github.com/Bimobudimantoro/termux-reel-studio)

> **Suara utama: ElevenLabs (Adam).** Kalau kredit ElevenLabs habis, bot otomatis
> turun ke Gemini TTS lalu Edge TTS (gratis) — videomu tetap jadi.
> Ganti API key langsung dari chat bot, key tersimpan ke `.env` + file key.

<p align="center">
  <img src="IMG-20261210-WA8784.jpg" alt="Menu utama bot di Telegram" width="360">
</p>

![Alur kerja: kirim .txt, ping Termux, render, MP4 kembali ke chat](IMG-20261210-WA6441.jpg)

---

## 📑 Daftar isi

- [✨ Fitur](#-fitur)
- [⚡ Install 1-click](#-install-1-click)
- [🛠 Install manual](#-install-manual)
- [🤖 Buat bot Telegram](#-buat-bot-telegram)
- [💬 Cara pakai](#-cara-pakai)
- [🔑 API key & cek kredit ElevenLabs](#-api-key--cek-kredit-elevenlabs)
- [🗣 Ganti voice](#-ganti-voice)
- [📶 Ping Termux](#-ping-termux)
- [⚙️ Konfigurasi `.env`](#️-konfigurasi-env)
- [🧰 Troubleshooting](#-troubleshooting)
- [❓ FAQ](#-faq)
- [📦 Isi repo](#-isi-repo)
- [📝 Changelog](#-changelog)

---

## ✨ Fitur

| Fitur | Keterangan |
| :-- | :-- |
| 🎬 Render dari chat | Kirim `.txt` / `.html` → video MP4 dikirim balik + caption |
| 📊 Progress 1 pesan | Progress render bergerak 1% → 100% di **satu pesan** (tidak menumpuk chat) |
| 🔊 ElevenLabs dulu | Suara utama **ElevenLabs (Adam)** → Gemini → Edge (gratis) |
| 💳 Cek points | Lihat sisa kredit ElevenLabs + peringatan kalau tinggal sedikit |
| 🔑 Ganti key dari bot | Kirim key baru lewat chat → tersimpan ke `.env` + file key, langsung aktif |
| 🗣 Ganti voice | Pilih voice ElevenLabs (Adam / Rachel / ID sendiri) atau voice Gemini |
| 📶 Ping Termux | Cek kesiapan Termux sebelum render + perintah `/ping` |
| 🔒 Privat | Hanya `OWNER_ID` yang bisa memakai bot |
| 🪶 Tanpa npm | Tanpa dependensi npm (Node ≥ 18 sudah cukup) |
| 🧵 Antrean render | Satu render pada satu waktu — aman untuk RAM 2 GB |

---

## ⚡ Install 1-click

Di Termux (Android), tempel **satu blok** ini. Ganti dua nilai `GANTI_...` dulu.

```bash
GANTI_BOT_TOKEN="123456:ABC-GANTI-INI" GANTI_OWNER_ID="123456789" \
bash -c "$(curl -fsSL https://raw.githubusercontent.com/Bimobudimantoro/termux-reels-video-bot-telegram/main/install.sh)"
```

<details>
<summary><b>Apa yang dilakukan installer itu? (klik untuk melihat)</b></summary>

1. **Studio** — menjalankan `install.sh` dari `termux-reel-studio`: pasang paket
   (`git`, `chromium`, `ffmpeg`, `nodejs-lts`, `fontconfig-utils`, `curl`),
   clone/pull repo studio, pasang font template (Anton, DM Sans, Fira Sans),
   `npm install`, dan membuat perintah `reel`.
2. **Bot** — mengunduh `reel-bot-single.js`, `voice.js`, dan `.env.example`
   dari repo ini ke `~/reel-bot/`, lalu menyalin `voice.js` ke
   `~/termux-reel-studio/src/voice.js`.
3. **Konfigurasi** — membuat `.env` berisi token bot, `OWNER_ID`, dan
   `ELEVEN_VOICE_ID` **Adam** (`pNInz6obpgDQGcFmaJgB`).
4. **Verifikasi** — `node --check` pada kedua file JS. Kalau ada yang gagal,
   installer berhenti dengan pesan yang jelas.

> Kalau file bot belum ada di repo, installer berhenti dan memberi tahu —
> tidak diam-diam lanjut dengan instalasi setengah jadi.

</details>

Setelah selesai:

```bash
cd ~/reel-bot && node reel-bot-single.js
```

Agar tetap hidup setelah menutup Termux:

```bash
tmux new -s reelbot
node ~/reel-bot/reel-bot-single.js
# Ctrl+B lalu D untuk keluar tanpa mematikan bot
```

Disarankan juga `termux-wake-lock` (butuh Termux:API) atau matikan optimasi baterai
untuk Termux di pengaturan Android — lihat [📶 Ping Termux](#-ping-termux).

---

## 🛠 Install manual

<details>
<summary><b>1. Paket sistem untuk rendering</b></summary>

```bash
pkg update -y
pkg install -y x11-repo
pkg install -y git chromium ffmpeg nodejs-lts fontconfig-utils curl
```

- `git` – mengambil repo
- `chromium` – browser headless untuk screenshot tiap frame
- `ffmpeg` – encode H.264, gabung suara, normalisasi loudness
- `nodejs-lts` – runtime bot & renderer (Node ≥ 18)
- `fontconfig-utils` – agar font template tampil benar
- `curl` – unduh file

</details>

<details>
<summary><b>2. Ambil repo renderer + pasang voice ElevenLabs</b></summary>

```bash
git clone https://github.com/Bimobudimantoro/termux-reel-studio ~/termux-reel-studio
cd ~/termux-reel-studio
npm install --no-fund --no-audit
ln -sf ~/termux-reel-studio/reel.sh $PREFIX/bin/reel
```

Pasang voice engine ElevenLabs sebagai suara utama:

```bash
cp ~/reel-bot/voice.js ~/termux-reel-studio/src/voice.js
```

</details>

<details>
<summary><b>3. Font template</b></summary>

```bash
mkdir -p ~/.fonts && cd ~/.fonts
G=https://raw.githubusercontent.com/google/fonts/main
curl -fsSLO $G/ofl/anton/Anton-Regular.ttf
curl -fsSLo DMSans.ttf "$G/ofl/dmsans/DMSans%5Bopsz,wght%5D.ttf"
curl -fsSLO $G/ofl/firasans/FiraSans-SemiBold.ttf
fc-cache -f
```

</details>

<details>
<summary><b>4. Ambil file bot dari repo ini</b></summary>

```bash
mkdir -p ~/reel-bot && cd ~/reel-bot
B=https://raw.githubusercontent.com/Bimobudimantoro/termux-reels-video-bot-telegram/main
curl -fsSL -o reel-bot-single.js $B/reel-bot-single.js
curl -fsSL -o voice.js $B/voice.js
curl -fsSL -o .env.example $B/.env.example
cp voice.js ~/termux-reel-studio/src/voice.js
```

</details>

<details>
<summary><b>5. Isi <code>.env</code></b></summary>

```bash
cd ~/reel-bot
cp .env.example .env
nano .env
```

Isi `TELEGRAM_BOT_TOKEN` dan `OWNER_ID` (lihat [🤖 Buat bot Telegram](#-buat-bot-telegram)).
`ELEVEN_VOICE_ID` sudah terisi **Adam** secara default.

</details>

<details>
<summary><b>6. Jalankan</b></summary>

```bash
node ~/reel-bot/reel-bot-single.js
```

</details>

---

## 🤖 Buat bot Telegram

1. Buka Telegram → cari **@BotFather** → `/newbot`.
2. Isi nama bot, lalu username yang berakhiran `bot` (contoh: `reelstudio_bot`).
3. BotFather mengirim **token** seperti `123456789:AAH...`. Ini isi `TELEGRAM_BOT_TOKEN`.
4. Cari **@userinfobot** (atau kirim `/id` ke bot-mu setelah jalan) → dapat **ID Telegram** kamu. Ini isi `OWNER_ID`.
5. (Opsional) Di BotFather: `/setcommands` untuk daftar perintah:

   ```
   start - Menu utama
   menu - Menu utama
   ping - Cek Termux siap atau tidak
   status - Status render
   id - Tampilkan ID
   ```

> ⚠️ `OWNER_ID` wajib: tanpa itu **siapa pun** bisa memakai bot kamu.

---

## 💬 Cara pakai

1. Di Telegram, kirim `/start` ke bot → menu muncul.
2. Buat HTML reel: kirim prompt reel ke AI, simpan jawabannya sebagai `reel.txt`.
3. Kirim `reel.txt` ke bot.
4. Bot **mem-ping Termux dulu** — kalau lingkungan belum siap, kamu langsung
   diberi tahu masalahnya (bukan dibiarkan menunggu).
5. Progress bar bergerak di satu pesan 1% → 100%. Setelah selesai, video dikirim.
6. 📥 Klik video → **Download** → simpan ke galeri.

### Menu utama

| Tombol | Fungsi |
| :-- | :-- |
| 🎬 Cara render | Panduan singkat render |
| 🔑 API key ElevenLabs | Lihat / ganti API key ElevenLabs |
| 🗣 Voice | Ganti voice ElevenLabs atau Gemini |
| 💳 Cek points | Cek sisa kredit ElevenLabs |
| 📶 Ping Termux | Cek Termux siap render atau tidak |

### Perintah teks

| Perintah | Fungsi |
| :-- | :-- |
| `/start`, `/menu` | Menu utama |
| `/ping` | Cek Termux siap atau tidak |
| `/status` | Render hari ini, nomor reel, voice, key, Termux |
| `/id` | Chat ID dan User ID |

---

## 🔑 API key & cek kredit ElevenLabs

### Cek kredit (menu 💳 Cek points)

Bot menampilkan:

- 📤 kredit terpakai / 📊 batas / 💰 **sisa**
- 🏷 plan (free / starter / dst.)
- 🔑 key yang aktif (disamarkan, misal `sk_a...cdef`)
- 🎙 voice render yang aktif

**Peringatan otomatis:**

- Sisa **< 1500** → bot memberi tahu tinggal sekitar berapa render lagi.
- Sisa **0 / habis** → bot memberi tahu kredit habis dan mengarahkan ke menu ganti key.

### Kredit habis? Ganti key lewat bot (3 langkah)

1. Buka menu **🔑 API key ElevenLabs**.
2. Kirim **key baru** sebagai pesan biasa (bukan ke siapa pun selain bot ini).
3. Bot langsung **memverifikasi key baru** lewat menu Cek points dan menampilkan
   sisa kreditnya.

Key baru tersimpan di **dua tempat sekaligus**, jadi langsung aktif di mana-mana:

- `.env` (`ELEVENLABS_API_KEY`) — dipakai bot + render yang dijalankan bot.
- File key `~/.config/termux-reel-studio/elevenlabs.key` (mode 600) —
  dipakai kalau kamu menjalankan `reel` manual di Termux.

> 🔒 Key **tidak pernah ditampilkan utuh** kembali oleh bot. Yang tampil hanya
> bentuk samaran (`sk_a...cdef`). Hapus pesan berisi key dari riwayat chat
> setelah terkirim, untuk keamanan.
>
> 🚫 Bot **tidak mendaftarkan akun** atau membuat API key sendiri. Akun
> ElevenLabs baru selalu kamu yang buat manual; bot hanya mengganti key yang
> sudah kamu miliki.

---

## 🗣 Ganti voice

Buka menu **🗣 Voice**, lalu pilih yang mau diganti:

### 🎙 Voice ElevenLabs (utama)

- Ketuk **Adam (default)** atau **Rachel**, atau
- Ketik **voice ID ElevenLabs** (20 karakter) sebagai pesan biasa.

Voice baru tersimpan di `.env` (`ELEVEN_VOICE_ID`) dan langsung dipakai
render berikutnya. Default: **Adam** (`pNInz6obpgDQGcFmaJgB`).

### 🗣 Voice Gemini (cadangan)

Ketik nama voice Gemini baru (contoh: `Zubenelgenubi`). Tersimpan di `.env`
(`GVOICE`) dan langsung dipakai kalau ElevenLabs gagal.

### Urutan mesin suara

```
ElevenLabs (Adam)  →  Gemini TTS  →  Edge TTS (Ardi, gratis)
```

Kalau ElevenLabs gagal (key salah / kuota habis / rate limit), bot otomatis
turun ke mesin berikut. Kalau `TTS=edge` dipaksa di `.env`, bot menghormatinya
dan langsung memakai Edge.

---

## 📶 Ping Termux

Termux di HP **tidak menyala 24 jam** — HP tidur, Termux dimatikan sistem,
atau baterai dioptimasi. Karena itu, sebelum render, bot **mem-ping Termux dulu**.

### Yang dicek

| Cek | Kalau gagal |
| :-- | :-- |
| Perintah `reel` ada | Repo belum terpasang / symlink hilang |
| Chromium ada | Chromium belum terpasang |
| FFmpeg + ffprobe ada | FFmpeg belum terpasang |
| Ruang kosong > 500 MB | Disk hampir penuh, render bisa gagal |

### Cara memakai

- **Otomatis:** setiap kali kamu kirim file `.txt`, bot mengecek dulu. Kalau
  tidak siap, kamu langsung diberi tahu masalahnya — file tidak masuk antrean.
- **Manual:** tombol **📶 Ping Termux** di menu, atau perintah `/ping`.
- **Status:** `/status` menampilkan baris `Termux: siap ✅ / belum siap ❌`.

### Catatan jujur

Ping ini bekerja saat **bot sedang jalan** (Termux menyala tapi renderer
bermasalah). Kalau Termux **mati total**, bot juga mati dan tidak bisa menjawab
apa pun — tidak ada bot yang bisa menjawab saat HP-nya mati. Supaya Termux
lebih awet menyala:

- `termux-wake-lock` (butuh Termux:API), atau
- Matikan optimasi baterai untuk Termux di pengaturan Android, atau
- Pasang bot di **VPS** (menyala 24 jam) — kode yang sama, tanpa perubahan,
  karena pengecekan ini bekerja di Termux maupun di VPS.

---

## ⚙️ Konfigurasi `.env`

| Variabel | Wajib | Arti |
| :-- | :-- | :-- |
| `TELEGRAM_BOT_TOKEN` | ya | token dari @BotFather |
| `OWNER_ID` | disarankan | ID Telegram kamu; tanpa ini bot terbuka untuk semua |
| `REEL_CMD` | tidak | perintah render (default `reel`) |
| `ELEVENLABS_API_KEY` | tidak | key ElevenLabs (bisa diisi lewat menu bot) |
| `ELEVEN_VOICE_ID` | tidak | voice ID ElevenLabs (default Adam) |
| `ELEVEN_MODEL` | tidak | model ElevenLabs (default `eleven_multilingual_v2`) |
| `GVOICE` | tidak | voice Gemini (default `Zubenelgenubi`) |
| `TTS` | tidak | `auto` (default), `eleven`, `gemini`, atau `edge` |
| `FPS` | tidak | frame per detik (default 30) |

---

## 🧰 Troubleshooting

<details>
<summary><b>Bot tidak membalas sama sekali</b></summary>

Termux kemungkinan mati. Buka Termux di HP, cek bot masih jalan
(`node ~/reel-bot/reel-bot-single.js`). Kalau sering mati sendiri: matikan
optimasi baterai untuk Termux, atau pakai `termux-wake-lock`, atau pindah ke VPS.

</details>

<details>
<summary><b>"Termux belum siap" saat kirim file</b></summary>

Baca daftar masalah di pesan itu, lalu ketik `/ping` untuk cek ulang setelah
diperbaiki. Penyebab umum: perintah `reel` tidak ditemukan (jalankan lagi
`install.sh`), Chromium belum terpasang, atau disk penuh.

</details>

<details>
<summary><b>Render gagal (exit bukan 0)</b></summary>

Bot menampilkan 6 baris terakhir log. Penyebab umum: HTML tidak valid
(pastikan ada `window.SCENES` + `window.seek`), Chromium macet di "Render
gambar 0%" (tunggu 1–2 menit, lalu `pkill -9 chromium`), atau TTS gagal semua
(cek key lewat menu Cek points).

</details>

<details>
<summary><b>Suara jadi Ardi (Edge), bukan Adam</b></summary>

ElevenLabs gagal — cek menu **💳 Cek points**. Kalau kredit habis, ganti key
lewat menu **🔑 API key ElevenLabs**. Kalau key ditolak (HTTP 401), key-nya
salah — kirim ulang key yang benar.

</details>

<details>
<summary><b>Video tidak bisa dikirim (terlalu besar)</b></summary>

Bot API Telegram membatasi unggahan ~50 MB. Bot akan memberi path file-nya;
ambil manual lewat `reel gallery` atau unduh dari `~/reel-bot/work/`.

</details>

<details>
<summary><b><code>node bot.js</code> crash MODULE_NOT_FOUND</b></summary>

Versi modular lama (`bot.js` + `lib/extract.js`) sudah **tidak dipakai lagi**.
Repo ini hanya memakai `reel-bot-single.js` (satu file, extract sudah di dalam).
Jalankan `node reel-bot-single.js`.

</details>

<details>
<summary><b>File <code>work/</code> menumpuk</b></summary>

Setiap render menyimpan `reelNN.html` + `reelNN.mp4` di `~/reel-bot/work/`
(~6 MB per video). Bersihkan berkala: `rm ~/reel-bot/work/reel*.mp4` untuk
video lama yang sudah diunduh.

</details>

---

## ❓ FAQ

<details>
<summary><b>Apakah bot ini mendaftarkan akun ElevenLabs otomatis?</b></summary>

Tidak. Bot tidak pernah mendaftarkan akun atau membuat API key sendiri.
Akun baru selalu kamu yang buat manual di elevenlabs.io; bot hanya menyimpan
dan mengganti key yang sudah kamu miliki.

</details>

<details>
<summary><b>Kenapa suara default Adam, bukan Rachel?</b></summary>

Karena seri reel ini memakai narasi laki-laki (Adam) sejak awal. Rachel tetap
tersedia lewat menu Voice.

</details>

<details>
<summary><b>Apakah bisa jalan di VPS?</b></summary>

Bisa. Kode yang sama, tanpa perubahan. Install 1-click memakai `install.sh`
studio yang juga bekerja di Linux. Satu-satunya perbedaan: di VPS, Termux
selalu menyala, jadi Ping hampir selalu hijau.

</details>

<details>
<summary><b>Berapa kredit ElevenLabs untuk satu video?</b></summary>

Sekitar **500–650 karakter** untuk narasi ~100 kata. Paket gratis memberi
10.000 karakter/bulan — sekitar 15–20 video. Cek sisa lewat menu Cek points.

</details>

<details>
<summary><b>Kenapa file dibatasi 2 MB?</b></summary>

Reel HTML biasanya < 200 KB. Batas 2 MB mencegah file yang salah kirim
(misal video) masuk antrean render.

</details>

---

## 📦 Isi repo

```
termux-reels-video-bot-telegram/
├── reel-bot-single.js   # bot SATU FILE - cukup ini di Termux
├── voice.js             # drop-in src/voice.js: ElevenLabs (Adam) -> Gemini -> Edge
├── .env.example         # template konfigurasi
├── install.sh           # installer 1-click (studio + bot + .env + verifikasi)
├── IMG-20261210-WA8784.jpg  # preview: menu utama bot di Telegram
├── IMG-20261210-WA6441.jpg  # preview: alur kerja render
└── README.md            # dokumen ini
```

> Versi modular lama (`bot.js` + `lib/extract.js`) sudah tidak dipakai —
> `reel-bot-single.js` adalah satu-satunya file bot yang resmi.

---

## 📝 Changelog

### v2.4 (11 Des 2026) — judul YouTube terpisah dari deskripsi

- Judul YouTube Shorts sekarang bagian sendiri di file
  (`=== JUDUL YOUTUBE ===`), terpisah dari deskripsi
  (`=== CAPTION YOUTUBE ===`). Bot mengirim **empat pesan mono**:
  Judul YouTube, Deskripsi YouTube, Caption TikTok, Caption Instagram —
  judul bisa disalin sendiri ke kolom judul, tidak menyatu dengan
  deskripsi.

### v2.3 (11 Des 2026) — caption 3 platform terpisah

- File reel sekarang bisa membawa **tiga caption sekaligus** (YouTube,
  TikTok, Instagram) dengan penanda `=== CAPTION YOUTUBE ===`,
  `=== CAPTION TIKTOK ===`, `=== CAPTION INSTAGRAM ===`, ditutup
  `=== AKHIR CAPTION ===`. Bot mengirim video, lalu **tiga pesan mono
  terpisah** — tiap caption punya tombol SALIN KODE sendiri, salin
  satu-satu tanpa tercampur.
- File lama dengan satu `=== CAPTION ===` tetap jalan seperti sebelumnya
  (caption menempel di pesan video).

### v2.2 (10 Des 2026) — tombol menu kiri bawah

- Bot sekarang mendaftarkan perintahnya sendiri ke Telegram saat jalan
  (`setMyCommands`) — tombol menu kiri bawah muncul otomatis, tidak perlu
  atur `/setcommands` manual di BotFather. Ketuk tombol itu untuk pindah
  menu (`/menu`, `/ping`, `/status`, `/id`).

### v2.1 (10 Des 2026) — caption sekali ketuk

- Caption video sekarang dikirim dalam blok monospace (`<pre>`) — ketuk sekali
  di Telegram langsung tersalin, tidak perlu blok manual.
- `install.sh` sekarang selalu mengunduh ulang file bot dari repo, jadi
  menjalankan installer lagi = update ke versi terbaru (`.env` tetap tidak
  ditimpa).

### v2.0 (10 Des 2026) — audit & perombakan

**Kritis (diperbaiki):**

- Suara default diubah dari Rachel ke **Adam** (ElevenLabs) di `voice.js`
  dan `.env`.
- Repo baru ini dibuat karena file bot belum ada di repo studio — installer
  1-click sekarang mengunduh dari repo ini dan bekerja ujung ke ujung.

**Penting (diperbaiki):**

- `bot.js` + `lib/extract.js` (versi lama, teks menu sudah kedaluwarsa)
  dihapus — hanya `reel-bot-single.js` yang dipakai.
- Jalur `extract.js` yang salah (`./lib/extract`) tidak ada lagi karena
  extract sudah di dalam file bot.
- Bug `|| true` di `voice.js` diperbaiki — `TTS=edge` sekarang dihormati.
- Menu Voice sekarang bisa ganti **voice ElevenLabs** (Adam / Rachel / ID
  sendiri), bukan cuma voice Gemini.
- `.env.example` dilengkapi (`ELEVEN_VOICE_ID`, `ELEVEN_MODEL`,
  `ELEVENLABS_API_KEY`).

**Baru:**

- Menu **💳 Cek points**: sisa kredit, key tersamar, voice aktif, peringatan
  kalau tinggal sedikit / habis.
- Menu **🔑 API key**: key baru tersimpan ke **`.env` + file key** sekaligus,
  langsung diverifikasi lewat Cek points.
- **📶 Ping Termux**: cek kesiapan sebelum render + perintah `/ping` +
  tombol menu + baris status.

### v1.0 — paket awal

Bot Telegram render reel (modular + single-file), voice Gemini → Edge,
key ElevenLabs disimpan di file key.
