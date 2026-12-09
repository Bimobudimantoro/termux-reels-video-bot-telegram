#!/usr/bin/env bash
# 1-click installer: Termux Reel Studio + Reel Bot Telegram (ElevenLabs/Adam).
# Repo: https://github.com/Bimobudimantoro/termux-reels-video-bot-telegram
#
# Cara pakai di Termux (satu perintah, ganti dua nilai GANTI_... dulu):
#   GANTI_BOT_TOKEN="123456:ABC-GANTI-INI" GANTI_OWNER_ID="123456789" \
#   bash -c "$(curl -fsSL https://raw.githubusercontent.com/Bimobudimantoro/termux-reels-video-bot-telegram/main/install.sh)"
#
# Atau download file ini lalu jalankan:  bash install.sh
set -e

BOT_REPO="https://github.com/Bimobudimantoro/termux-reels-video-bot-telegram"
BOT_RAW="https://raw.githubusercontent.com/Bimobudimantoro/termux-reels-video-bot-telegram/main"
STUDIO_INSTALL="https://raw.githubusercontent.com/Bimobudimantoro/termux-reel-studio/main/install.sh"

TOKEN="${GANTI_BOT_TOKEN:-}"
OWNER="${GANTI_OWNER_ID:-}"

# Kalau dijalankan interaktif dan nilai belum diisi, tanya dulu.
if [ -z "$TOKEN" ] && [ -r /dev/tty ]; then
  echo "Token bot Telegram dari @BotFather (contoh: 123456:ABC...):"
  read -r TOKEN </dev/tty || true
fi
if [ -z "$OWNER" ] && [ -r /dev/tty ]; then
  echo "ID Telegram kamu (lihat lewat @userinfobot):"
  read -r OWNER </dev/tty || true
fi
if [ -z "$TOKEN" ]; then echo "ISI DULU token bot (GANTI_BOT_TOKEN atau isi saat ditanya)."; exit 1; fi
if [ -z "$OWNER" ]; then echo "ISI DULU ID Telegram kamu (GANTI_OWNER_ID atau isi saat ditanya)."; exit 1; fi

echo ">> 1/4 Studio (repo install.sh: paket, repo, font, npm)"
curl -fsSL "$STUDIO_INSTALL" | bash

echo ">> 2/4 Bot Telegram (dari repo ini)"
mkdir -p ~/reel-bot
cd ~/reel-bot
for f in reel-bot-single.js voice.js .env.example; do
  if [ ! -s "$f" ]; then
    curl -fsSL -o "$f" "$BOT_RAW/$f" || {
      echo "GAGAL: $f belum ada di repo $BOT_REPO."
      echo "Pastikan file itu sudah di-push ke repo, lalu jalankan lagi skrip ini."
      exit 1
    }
  fi
done
cp voice.js ~/termux-reel-studio/src/voice.js

echo ">> 3/4 Konfigurasi (.env, suara default Adam)"
if [ ! -s .env ]; then
  printf 'TELEGRAM_BOT_TOKEN=%s\nOWNER_ID=%s\nREEL_CMD=reel\nELEVEN_VOICE_ID=pNInz6obpgDQGcFmaJgB\nELEVEN_MODEL=eleven_multilingual_v2\n' \
    "$TOKEN" "$OWNER" > .env
else
  grep -q ELEVEN_VOICE_ID .env || printf 'ELEVEN_VOICE_ID=pNInz6obpgDQGcFmaJgB\nELEVEN_MODEL=eleven_multilingual_v2\n' >> .env
fi

echo ">> 4/4 Verifikasi"
node --check reel-bot-single.js
node --check ~/termux-reel-studio/src/voice.js

cat <<'DONE'

  SELESAI.
  Jalankan bot:   cd ~/reel-bot && node reel-bot-single.js
  (Biar tetap hidup: tmux new -s reelbot, lalu jalankan di dalam tmux.)
  Lalu kirim key ElevenLabs ke bot lewat menu "API key ElevenLabs".
  Suara default: Adam (ElevenLabs). Kredit dicek lewat menu "Cek points".
  Sebelum render, bot mem-ping Termux dulu (perintah /ping).
DONE
