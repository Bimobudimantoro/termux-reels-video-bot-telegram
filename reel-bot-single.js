'use strict';
/**
 * Reel Bot Telegram untuk Termux Reel Studio.
 * Upload .txt (jawaban AI berisi HTML reel) -> render MP4 -> dikirim balik ke chat.
 * Progress render tampil di SATU chat (pesan diedit terus), bukan chat menumpuk.
 * Suara utama ElevenLabs (Adam, default) -> Gemini -> Edge. Key ElevenLabs
 * diganti lewat menu bot dan tersimpan di .env + file key (mode 600).
 *
 * Tanpa dependensi npm (Node >= 18: fetch, FormData, Blob sudah bawaan).
 * Jalankan: node reel-bot-single.js   (baca konfigurasi dari .env di folder yang sama)
 */
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn, spawnSync } = require('child_process');
// ---------- (dari lib/extract.js) ----------
const PROMPT_MARKERS = [/REEL-PROMPT-SPEC/i, /PROMPT MASTER/i, /Jangan me-render/i, /Do not render/i];

function extractReel(text) {
  if (typeof text !== 'string' || !text.trim()) {
    return { ok: false, error: 'File kosong.' };
  }
  if (PROMPT_MARKERS.some((re) => re.test(text))) {
    return { ok: false, error: 'Sepertinya ini PROMPT, bukan jawaban AI. Kirim prompt itu ke AI dulu, lalu tempel jawabannya.' };
  }

  const lines = text.split(/\r?\n/);
  let buf = '';
  let on = false;
  let last = '';
  for (const line of lines) {
    if (!on && /^\s*<html/i.test(line)) { on = true; buf = ''; }
    if (on) {
      buf += line + '\n';
      if (/<\/html>/i.test(line)) { last = buf; on = false; }
    }
  }
  if (!last) {
    // Fallback: beberapa AI tidak menulis <html> pembuka lengkap.
    const m = [...text.matchAll(/<html[\s\S]*?<\/html>/gi)];
    if (m.length) last = m[m.length - 1][0];
  }
  if (!last) return { ok: false, error: 'Tidak ada blok HTML lengkap (<html> ... </html>) di file.' };
  if (!/window\.seek/.test(last) || !/window\.SCENES/.test(last)) {
    return { ok: false, error: 'HTML ditemukan tapi bukan reel valid (butuh window.SCENES + window.seek).' };
  }

  // Caption: dukung judul YouTube terpisah + 3 versi per platform (Hari 33 ke atas) —
  // === JUDUL YOUTUBE === ... === CAPTION YOUTUBE === (deskripsi) ... === CAPTION TIKTOK ===
  // ... === CAPTION INSTAGRAM === ... === AKHIR CAPTION ===
  // Judul TIDAK boleh menyatu dengan deskripsi: tiap bagian dikirim sebagai pesan mono
  // terpisah biar bisa disalin satu-satu (judul ke kolom judul, deskripsi ke kolom deskripsi).
  // File lama dengan satu === CAPTION === tetap jalan seperti sebelumnya.
  const cleanCap = s => s.replace(/<[^>]+>/g, ' ').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim().slice(0, 1500);
  const grab = pat => {
    const m = last.match(new RegExp('===\\s*' + pat + '\\s*===([\\s\\S]*?)(?:===\\s*(?:CAPTION\\s+\\w+|JUDUL\\s+\\w+|AKHIR\\s+CAPTION)\\s*===|<\\/body>|$)', 'i'));
    return m ? cleanCap(m[1]) : '';
  };
  const captions = [];
  const judulYt = grab('JUDUL\\s+YOUTUBE');
  const capYt = grab('CAPTION\\s+YOUTUBE');
  const capTt = grab('CAPTION\\s+TIKTOK');
  const capIg = grab('CAPTION\\s+INSTAGRAM');
  if (judulYt) captions.push({ label: 'Judul YouTube', text: judulYt });
  if (capYt) captions.push({ label: judulYt ? 'Deskripsi YouTube' : 'Caption YouTube', text: capYt });
  if (capTt) captions.push({ label: 'Caption TikTok', text: capTt });
  if (capIg) captions.push({ label: 'Caption Instagram', text: capIg });
  if (!captions.length) {
    let caption = '';
    const cap = last.match(/===\s*(?:END\s+|AKHIR\s+)?CAPTION\s*===([\s\S]*?)(?:===\s*(?:END|AKHIR)\s+CAPTION\s*===|<\/body>|$)/i);
    if (cap) caption = cleanCap(cap[1]);
    if (!caption) {
      const outside = text.replace(last, '').match(/===\s*(?:END\s+|AKHIR\s+)?CAPTION\s*===([\s\S]*?)(?:===|$)/i);
      if (outside) caption = cleanCap(outside[1]);
    }
    if (caption) captions.push({ label: 'Caption', text: caption });
  }
  return { ok: true, html: last, caption: captions.length ? captions[0].text : '', captions };
}


const ROOT = __dirname;

// ---------- .env ----------
function loadEnv(file) {
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (!m) continue;
    let v = m[2];
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
    if (process.env[m[1]] === undefined) process.env[m[1]] = v;
  }
}
loadEnv(path.join(ROOT, '.env'));

// Tulis/ubah satu baris KEY=value di .env (dipakai menu ganti key & ganti voice).
function setEnvVar(k, v) {
  let lines = [];
  try { lines = fs.readFileSync(ENV_FILE, 'utf8').split(/\r?\n/); } catch {}
  let done = false;
  lines = lines.map((ln) => {
    if (new RegExp(`^\\s*${k}\\s*=`).test(ln)) { done = true; return `${k}=${v}`; }
    return ln;
  });
  if (!done) lines.push(`${k}=${v}`);
  fs.writeFileSync(ENV_FILE, lines.join('\n').replace(/\n{2,}$/, '\n'));
}
function delEnvVar(k) {
  let lines = [];
  try { lines = fs.readFileSync(ENV_FILE, 'utf8').split(/\r?\n/); } catch {}
  lines = lines.filter((ln) => !new RegExp(`^\\s*${k}\\s*=`).test(ln));
  fs.writeFileSync(ENV_FILE, lines.join('\n').replace(/\n{2,}$/, '\n'));
}
const maskKey = (k) => (k && k.length > 8 ? `${k.slice(0, 4)}...${k.slice(-4)}` : '???');

const TOKEN = process.env.TELEGRAM_BOT_TOKEN || '';
const OWNER = process.env.OWNER_ID ? String(process.env.OWNER_ID).trim() : '';
const REEL_CMD = process.env.REEL_CMD || 'reel';
const KEYDIR = path.join(os.homedir(), '.config', 'termux-reel-studio');
const ELEVEN_KEY = path.join(KEYDIR, 'elevenlabs.key');
const WORK = path.join(ROOT, 'work');
const STATE_FILE = path.join(ROOT, 'state.json');
const ENV_FILE = path.join(ROOT, '.env');
const MAX_TG_BYTES = 48 * 1024 * 1024; // batas bot API ~50MB, sisakan margin
const DAILY_SOFT_LIMIT = 10; // peringatan ramah, bukan blokir
const EDIT_EVERY_MS = 2000; // Telegram membatasi edit pesan; jangan lebih cepat dari ini

if (!TOKEN) {
  console.error('⚠️ TELEGRAM_BOT_TOKEN kosong. Salin .env.example jadi .env lalu isi token dari @BotFather.');
  process.exit(1);
}
fs.mkdirSync(WORK, { recursive: true });
fs.mkdirSync(KEYDIR, { recursive: true });

// ---------- state sederhana ----------
let state = { nextReel: 1, renders: {} };
try { state = Object.assign(state, JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'))); } catch {}
function saveState() { fs.writeFileSync(STATE_FILE, JSON.stringify(state, null, 2)); }
const today = () => new Date().toISOString().slice(0, 10);

// pending input per chat (menunggu key / voice)
const pending = new Map();

// ---------- Telegram API ----------
const API = () => `https://api.telegram.org/bot${TOKEN}`;
async function tg(method, payload) {
  const res = await fetch(`${API()}/${method}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const j = await res.json().catch(() => ({}));
  if (!j.ok) throw new Error(`Telegram ${method}: ${j.description || res.status}`);
  return j.result;
}
async function tgFile(method, fields, fileField, filePath, filename) {
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) form.append(k, typeof v === 'object' ? JSON.stringify(v) : String(v));
  const data = fs.readFileSync(filePath);
  form.append(fileField, new Blob([data]), filename);
  const res = await fetch(`${API()}/${method}`, { method: 'POST', body: form });
  const j = await res.json().catch(() => ({}));
  if (!j.ok) throw new Error(`Telegram ${method}: ${j.description || res.status}`);
  return j.result;
}

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
async function say(chatId, text, keyboard) {
  return tg('sendMessage', {
    chat_id: chatId, text, parse_mode: 'HTML',
    disable_web_page_preview: true,
    ...(keyboard ? { reply_markup: { inline_keyboard: keyboard } } : {}),
  });
}

// ---------- progress bar di SATU pesan ----------
const BAR_LEN = 12;
const bar = (pct) => {
  const f = Math.max(0, Math.min(BAR_LEN, Math.round((pct / 100) * BAR_LEN)));
  return '▓'.repeat(f) + '░'.repeat(BAR_LEN - f);
};
const line = (icon, label, pct, extra) =>
  `${icon} <b>${label}</b>\n<code>[${bar(pct)}] ${Math.round(pct)}%</code>` + (extra ? `\n\n${extra}` : '');

/** Satu pesan yang terus diedit (throttled) - tidak pernah menumpuk chat baru. */
function makeProgress(chatId) {
  let msgId = null;
  let lastText = '';
  let lastEdit = 0;
  let queued = null;
  let timer = null;
  let closed = false;

  async function editNow(text) {
    if (!msgId || text === lastText) return;
    try {
      await tg('editMessageText', { chat_id: chatId, message_id: msgId, text, parse_mode: 'HTML', disable_web_page_preview: true });
      lastText = text;
    } catch { /* ignore edit races */ }
    lastEdit = Date.now();
  }

  function schedule() {
    if (closed || timer) return;
    timer = setTimeout(async () => {
      timer = null;
      if (closed || !queued) return;
      const t = queued; queued = null;
      await editNow(t);
      if (queued) schedule();
    }, Math.max(0, EDIT_EVERY_MS - (Date.now() - lastEdit)));
  }

  return {
    async start(icon, label, pct = 0, extra = '') {
      const text = line(icon, label, pct, extra);
      try {
        const r = await say(chatId, text);
        msgId = r.message_id; lastText = text; lastEdit = Date.now();
      } catch { /* chat might be unreachable */ }
    },
    update(icon, label, pct, extra = '') {
      if (closed) return;
      queued = line(icon, label, Math.max(0, Math.min(100, pct)), extra);
      schedule();
    },
    async finish(icon, label, pct = 100, extra = '') {
      if (timer) { clearTimeout(timer); timer = null; }
      closed = true;
      await editNow(line(icon, label, pct, extra));
    },
  };
}

// ---------- menu ----------
const mainMenu = [
  [{ text: '🎬 Cara render', callback_data: 'menu:render' }, { text: '🔑 API key ElevenLabs', callback_data: 'menu:key' }],
  [{ text: '🗣 Voice', callback_data: 'menu:voice' }, { text: '💳 Cek points', callback_data: 'menu:credits' }],
  [{ text: '📶 Ping Termux', callback_data: 'menu:ping' }],
];
const backMenu = [[{ text: '⬅️ Menu utama', callback_data: 'menu:home' }]];
const HOME_TEXT =
  '<b>🎬 Reel Bot</b>\nHTML reel → video MP4 bernarasi. 📱\n\n' +
  '📄 Kirim file <b>.txt</b> (jawaban AI: HTML lengkap dengan <code>window.SCENES</code> + <code>window.seek</code>) ' +
  'atau <b>.html</b> langsung, dan video akan dikirim balik ke sini. 🎞\n\n' +
  '⏳ Progress render tampil di satu pesan yang bergerak 1% → 100%.';

const KEY_TEXT =
  '<b>🔑 API key ElevenLabs</b>\n\n' +
  '🔊 Key dipakai sebagai <b>mesin suara utama</b> saat render (fallback otomatis: Gemini TTS → Edge TTS bila kuota habis).\n\n' +
  '✉️ Kirim key sebagai pesan biasa. Key disimpan ke <code>.env</code> (ELEVENLABS_API_KEY) dan ke file key, jadi berlaku untuk render lewat bot maupun <code>reel</code> manual. Key tidak pernah ditampilkan utuh kembali.\n\n' +
  '🎙 Voice utama: Adam (ElevenLabs). Ganti voice lewat menu 🗣 Voice.';
const keyTextHasKey = () =>
  '<b>🔑 API key ElevenLabs</b>\n\n' +
  `✅ Sudah tersimpan (<code>${esc(maskKey(readElevenKey()))}</code>). Kirim key baru untuk mengganti, atau ketik <code>hapus</code> untuk menghapus. 🗑\n\n` +
  'Setelah ganti key, cek lewat menu 💳 Cek points untuk memastikan key baru jalan.';

const ELEVEN_VOICES = { adam: 'pNInz6obpgDQGcFmaJgB', rachel: '21m00Tcm4TlvDq8ikWAM' };
const elevenVoiceName = (id) => (id === ELEVEN_VOICES.adam ? 'Adam' : id === ELEVEN_VOICES.rachel ? 'Rachel' : id);
function setElevenVoice(id, name) {
  process.env.ELEVEN_VOICE_ID = id;
  setEnvVar('ELEVEN_VOICE_ID', id);
  return name || elevenVoiceName(id);
}
const VOICE_TEXT = () =>
  '<b>🗣 Voice</b>\n\n' +
  `🎙 Utama: <b>${esc(elevenVoiceName(process.env.ELEVEN_VOICE_ID || ELEVEN_VOICES.adam))}</b> (ElevenLabs)\n` +
  `🔊 Cadangan: <code>${esc(process.env.GVOICE || 'Zubenelgenubi')}</code> (Gemini TTS)\n` +
  '🛟 Urutan mesin: ElevenLabs → Gemini → Edge TTS (<code>id-ID-ArdiNeural</code>).\n\n' +
  'Pilih yang mau diganti:';

// ---------- ping / kesiapan Termux ----------
// Termux di HP tidak 24 jam menyala, dan renderer bisa rusak (reel hilang,
// Chromium macet, disk penuh). Sebelum render, bot "mem-ping" dulu lingkungan:
// kalau tidak siap, pengguna diberi tahu langsung, bukan dibiarkan menunggu.
function cmdAda(cmd) {
  try {
    const r = spawnSync('sh', ['-c', `command -v ${cmd}`], { encoding: 'utf8' });
    return r.status === 0 && (r.stdout || '').trim() !== '';
  } catch { return false; }
}
function cekSiap() {
  const masalah = [];
  if (!cmdAda('reel')) masalah.push('perintah <code>reel</code> tidak ditemukan (repo belum terpasang / symlink hilang)');
  if (!cmdAda('chromium') && !cmdAda('chromium-browser')) masalah.push('Chromium tidak ditemukan');
  if (!cmdAda('ffmpeg')) masalah.push('FFmpeg tidak ditemukan');
  if (!cmdAda('ffprobe')) masalah.push('ffprobe tidak ditemukan');
  let bebasMB = null;
  try {
    const s = fs.statfsSync(WORK);
    bebasMB = Math.floor((s.bfree * s.bsize) / 1048576);
    if (bebasMB < 500) masalah.push(`ruang kosong tinggal ${bebasMB} MB (butuh &gt;500 MB)`);
  } catch {}
  return { ok: masalah.length === 0, masalah, bebasMB };
}
function teksPing(c) {
  const head = c.ok
    ? '📶 <b>Termux siap.</b>\n\nPerintah <code>reel</code>, Chromium, FFmpeg dan ffprobe ditemukan.'
    : '📶 <b>Termux belum siap.</b>\n\n' + c.masalah.map((m) => `• ${m}`).join('\n');
  const disk = c.bebasMB === null ? '' : `\n💾 Ruang kosong: <b>${c.bebasMB} MB</b>`;
  const tip = c.ok ? '' : '\n\n📱 Buka Termux di HP, pastikan bot jalan (<code>node reel-bot-single.js</code>), lalu coba lagi. Kalau baru install, jalankan dulu <code>install.sh</code> 1-click.';
  return head + disk + tip;
}

// ---------- render ----------
let busy = false; // satu render pada satu waktu (RAM 2 GB)
let renderChain = Promise.resolve();
function runReel(args, envExtra = {}, onLine) {
  return new Promise((resolve) => {
    const child = spawn(REEL_CMD, args, { cwd: WORK, env: { ...process.env, ...envExtra } });
    let out = '';
    const feed = (d) => {
      const s = d.toString();
      out += s; if (out.length > 8000) out = out.slice(-8000);
      if (onLine) for (const ln of s.split(/[\r\n]+/)) if (ln.trim()) onLine(ln.trim());
    };
    child.stdout.on('data', feed);
    child.stderr.on('data', feed);
    child.on('error', (e) => resolve({ code: -1, out: out + '\n' + e.message }));
    child.on('close', (code) => resolve({ code, out }));
  });
}

async function handleTxt(chatId, doc) {
  const name = (doc.file_name || '').toLowerCase();
  if (!name.endsWith('.txt') && !name.endsWith('.html')) {
    return say(chatId, '📄 Kirim file <b>.txt</b> (jawaban AI berisi HTML reel) atau <b>.html</b> langsung.');
  }
  if ((doc.file_size || 0) > 2 * 1024 * 1024) {
    return say(chatId, '⚠️ File terlalu besar (>2 MB). Reel HTML biasanya < 200 KB.');
  }

  // Langkah awal sebelum render: ping Termux, pastikan lingkungan siap.
  const siap = cekSiap();
  if (!siap.ok) {
    return say(chatId, teksPing(siap), backMenu);
  }

  const prog = makeProgress(chatId);
  await prog.start('⏳', busy ? 'Antre render...' : 'Menyiapkan render...', busy ? 0 : 3);

  const count = state.renders[today()] || 0;
  const warn = count >= DAILY_SOFT_LIMIT
    ? `\n⚠️ Render ke-${count + 1} hari ini. Kuota TTS harian bisa habis; fallback otomatis dipakai.`
    : '';

  renderChain = renderChain.then(async () => {
    busy = true;
    try {
      prog.update('⬇️', 'Mengunduh file dari Telegram...', 5);
      const fileInfo = await tg('getFile', { file_id: doc.file_id });
      const url = `https://api.telegram.org/file/bot${TOKEN}/${fileInfo.file_path}`;
      const res = await fetch(url);
      if (!res.ok) {
        return prog.finish('❌', `Gagal mengunduh file (HTTP ${res.status})`, 0);
      }
      const text = await res.text();

      prog.update('🔍', 'Memeriksa HTML reel...', 10);
      const ex = extractReel(text);
      if (!ex.ok) return prog.finish('❌', ex.error, 0);

      const n = state.nextReel || 1;
      const nn = String(n).padStart(2, '0');
      const htmlPath = path.join(WORK, `reel${nn}.html`);
      const mp4Path = path.join(WORK, `reel${nn}.mp4`);
      fs.writeFileSync(htmlPath, ex.html);

      prog.update('🎬', `Render reel${nn} dimulai...`, 15,
        `📦 ${(ex.html.length / 1024).toFixed(0)} KB HTML · 📱 Redmi 3 (1–5 menit)${warn}`);

      const envExtra = {};
      if (process.env.GVOICE) envExtra.GVOICE = process.env.GVOICE;
      if (process.env.TTS) envExtra.TTS = process.env.TTS;
      if (process.env.FPS) envExtra.FPS = process.env.FPS;

      let stage = 'suara';
      const onLine = (ln) => {
        let m;
        if ((m = ln.match(/Render gambar\s+(\d+)%/))) {
          stage = 'gambar';
          const p = 30 + (+m[1]) * 0.6; // 30..90
          prog.update('🎞️', `Merender gambar ${m[1]}%...`, p, `🎬 reel${nn}`);
        } else if (/Menggabungkan suara/i.test(ln)) {
          stage = 'mix';
          prog.update('🎚️', 'Menggabungkan suara dengan video...', 93, `🎬 reel${nn}`);
        } else if (/Membuat suara|permintaan Gemini|adegan \d+|suara:/i.test(ln) && stage === 'suara') {
          prog.update('🗣️', 'Membuat suara narasi...', 22, `🎬 reel${nn}\n${esc(ln)}`);
        } else if (/ElevenLabs|Gemini gagal|pakai suara/i.test(ln) && stage === 'suara') {
          prog.update('🛟', 'Beralih ke mesin suara cadangan...', 25, esc(ln));
        }
      };

      const r = await runReel(['render', htmlPath, mp4Path], envExtra, onLine);
      const tail = r.out.trim().split(/\r?\n/).slice(-6).join('\n');
      if (r.code !== 0 || !fs.existsSync(mp4Path)) {
        return prog.finish('❌', `Render reel${nn} gagal (exit ${r.code})`, 0, `<pre>${esc(tail || 'tanpa output')}</pre>`);
      }

      const size = fs.statSync(mp4Path).size;
      if (size > MAX_TG_BYTES) {
        return prog.finish('⚠️', 'Video jadi tapi terlalu besar untuk Telegram', 100,
          `${(size / 1048576).toFixed(1)} MB > batas ~50 MB.\n📁 File: <code>${esc(mp4Path)}</code>`);
      }

      await prog.finish('✅', `reel${nn} selesai 100%! Mengirim video...`, 100,
        '📥 Download video di chat, lalu simpan ke galeri.');

      let caption = `🎬 <b>reel${nn}.mp4</b> · ${(size / 1048576).toFixed(1)} MB\n📥 Klik video → download → simpan ke galeri.`;
      const caps = ex.captions && ex.captions.length ? ex.captions : (ex.caption ? [{ label: 'Caption', text: ex.caption }] : []);
      if (caps.length === 1) caption += `\n\n📝 <b>Caption:</b>\n<pre>${esc(caps[0].text).slice(0, 800)}</pre>`;
      if (caps.length > 1) caption += `\n\n📝 Judul + caption di bawah — salin satu-satu pakai tombol SALIN KODE.`;
      try {
        await tgFile('sendVideo', { chat_id: chatId, caption, parse_mode: 'HTML', supports_streaming: true }, 'video', mp4Path, `reel${nn}.mp4`);
      } catch {
        await tgFile('sendDocument', { chat_id: chatId, caption }, 'document', mp4Path, `reel${nn}.mp4`);
      }
      // caption per platform: satu pesan mono per platform (YouTube / TikTok / Instagram)
      if (caps.length > 1) {
        for (const c of caps) {
          await say(chatId, `📝 <b>${c.label}:</b>\n<pre>${esc(c.text)}</pre>`);
        }
      }
      state.nextReel = n + 1;
      state.renders[today()] = count + 1;
      saveState();
    } catch (e) {
      await prog.finish('❌', `Error: ${e.message}`, 0);
    } finally {
      busy = false;
    }
  });
  await renderChain;
}

// ---------- ElevenLabs ----------
function readEleven() {
  try { return fs.readFileSync(ELEVEN_KEY, 'utf8').trim(); } catch { return ''; }
}
// Key aktif: .env dulu (ELEVENLABS_API_KEY), lalu file key.
function readElevenKey() {
  if (process.env.ELEVENLABS_API_KEY) return process.env.ELEVENLABS_API_KEY.trim();
  return readEleven();
}
function saveEleven(k) {
  const key = k.trim();
  // 1) file key (dipakai `reel` manual di Termux)
  fs.writeFileSync(ELEVEN_KEY, key, { mode: 0o600 });
  try { fs.chmodSync(ELEVEN_KEY, 0o600); } catch {}
  // 2) .env (dipakai bot + render yang di-spawn bot)
  setEnvVar('ELEVENLABS_API_KEY', key);
  process.env.ELEVENLABS_API_KEY = key;
}
async function elevenCredits() {
  const k = readElevenKey();
  if (!k) return { ok: false, msg: '🔑 Belum ada key ElevenLabs tersimpan. Buka menu 🔑 API key ElevenLabs.' };
  try {
    const res = await fetch('https://api.elevenlabs.io/v1/user/subscription', { headers: { 'xi-api-key': k } });
    if (!res.ok) return { ok: false, msg: `⚠️ ElevenLabs menolak key <code>${esc(maskKey(k))}</code> (HTTP ${res.status}). Ganti key lewat menu 🔑 API key ElevenLabs.` };
    const j = await res.json();
    const used = j.character_count ?? '?';
    const limit = j.character_limit ?? '?';
    const left = typeof used === 'number' && typeof limit === 'number' ? limit - used : '?';
    const tier = j.tier || j.subscription?.tier || '-';
    const voice = process.env.ELEVEN_VOICE_ID || ELEVEN_VOICES.adam;
    const voiceName = elevenVoiceName(voice);
    let warn = '';
    if (typeof left === 'number' && left <= 0) warn = '\n\n⛔ <b>Kredit habis.</b> Ganti key lewat menu 🔑 API key ElevenLabs, lalu cek lagi di sini.';
    else if (typeof left === 'number' && left < 1500) warn = `\n\n⚠️ <b>Sisa tinggal ${left} — sekitar ${Math.max(1, Math.floor(left / 600))} render lagi.</b> Siapkan key baru, lalu ganti lewat menu 🔑 API key ElevenLabs.`;
    return {
      ok: true,
      msg: `🎼 Points (kredit karakter):\n• 📤 terpakai: <b>${used}</b>\n• 📊 batas: <b>${limit}</b>\n• 💰 sisa: <b>${left}</b>\n• 🏷 plan: <b>${tier}</b>\n• 🔑 key: <code>${esc(maskKey(k))}</code>\n\n🎙 Voice render: <b>${esc(voiceName)}</b> (<code>${esc(voice)}</code>, ${esc(process.env.ELEVEN_MODEL || 'eleven_multilingual_v2')})${warn}`,
    };
  } catch (e) {
    return { ok: false, msg: `⚠️ Gagal cek points: ${esc(e.message)}` };
  }
}

// ---------- dispatcher ----------
async function handleMessage(msg) {
  const chatId = msg.chat.id;
  const uid = String(msg.from?.id || '');
  if (OWNER && uid !== OWNER) {
    return say(chatId, `🔒 Bot ini privat. ID kamu: <code>${esc(uid)}</code>`);
  }
  if (msg.document) return handleTxt(chatId, msg.document);

  const text = (msg.text || '').trim();
  if (!text) return;
  const low = text.toLowerCase();

  // pending key
  if (pending.get(chatId) === 'key') {
    pending.delete(chatId);
    if (low === 'batal') return say(chatId, '❌ Dibatalkan.', backMenu);
    if (low === 'hapus') {
      try { fs.rmSync(ELEVEN_KEY, { force: true }); } catch {}
      delEnvVar('ELEVENLABS_API_KEY');
      delete process.env.ELEVENLABS_API_KEY;
      return say(chatId, '🗑 Key ElevenLabs dihapus (dari .env dan file key).', backMenu);
    }
    if (/^[A-Za-z0-9_-]{20,}$/.test(text)) {
      saveEleven(text);
      const c = await elevenCredits();
      return say(chatId, `✅ Key ElevenLabs tersimpan (<code>${esc(maskKey(text))}</code>) di .env dan file key.\n\n${c.msg}`, backMenu);
    }
    return say(chatId, '⚠️ Itu tidak terlihat seperti API key. Kirim key-nya, atau ketik <code>batal</code>.', backMenu);
  }

  // pending eleven voice id
  if (pending.get(chatId) === 'evoice') {
    pending.delete(chatId);
    if (low === 'batal') return say(chatId, '❌ Dibatalkan.', backMenu);
    if (/^[A-Za-z0-9]{20}$/.test(text)) {
      const name = setElevenVoice(text);
      return say(chatId, `✅ Voice ElevenLabs diganti ke <b>${esc(name)}</b> (<code>${esc(text)}</code>) untuk render berikutnya. Tersimpan di .env.`, backMenu);
    }
    return say(chatId, '⚠️ Voice ID ElevenLabs harus 20 karakter huruf/angka. Atau ketuk Adam / Rachel di menu Voice.', backMenu);
  }

  // pending voice
  if (pending.get(chatId) === 'voice') {
    pending.delete(chatId);
    if (low === 'batal') return say(chatId, '❌ Dibatalkan.', backMenu);
    if (/^[A-Za-z0-9]{2,40}$/.test(text)) {
      process.env.GVOICE = text;
      setEnvVar('GVOICE', text);
      return say(chatId, `✅ Voice Gemini diganti ke <code>${esc(text)}</code> untuk render berikutnya. Tersimpan di .env.`, backMenu);
    }
    return say(chatId, '⚠️ Nama voice hanya huruf/angka (contoh: Zubenelgenubi).', backMenu);
  }

  if (low === '/start' || low === '/menu' || low === 'menu') return say(chatId, HOME_TEXT, mainMenu);
  if (low === '/id') return say(chatId, `🪪 Chat ID: <code>${esc(chatId)}</code>\n👤 User ID: <code>${esc(uid)}</code>`);
  if (low === '/ping') {
    return say(chatId, teksPing(cekSiap()), mainMenu);
  }
  if (low === '/status') {
    const c = state.renders[today()] || 0;
    const s = cekSiap();
    return say(chatId, `📊 <b>Status</b>\n🎬 Render hari ini: <b>${c}</b>\n🔢 Nomor reel berikutnya: <b>${state.nextReel}</b>\n📶 Termux: <b>${s.ok ? 'siap ✅' : 'belum siap ❌'}</b>${s.ok ? '' : ' (' + s.masalah.length + ' masalah, ketik /ping)'} \n🎙 Voice ElevenLabs: <b>${esc(elevenVoiceName(process.env.ELEVEN_VOICE_ID || ELEVEN_VOICES.adam))}</b>\n🔑 Key ElevenLabs: ${readElevenKey() ? `<code>${esc(maskKey(readElevenKey()))}</code>` : 'belum ada'}\n🗣 Voice Gemini: <code>${esc(process.env.GVOICE || 'Zubenelgenubi')}</code>\n⚙️ Render aktif: ${busy ? 'ya ⏳' : 'tidak 💤'}`);
  }
  return say(chatId, '📄 Kirim file .txt berisi HTML reel, atau ketik /menu untuk menu.', mainMenu);
}

async function handleCallback(cq) {
  const chatId = cq.message.chat.id;
  const uid = String(cq.from?.id || '');
  await tg('answerCallbackQuery', { callback_query_id: cq.id }).catch(() => {});
  if (OWNER && uid !== OWNER) return;
  const data = cq.data || '';

  if (data === 'menu:home') return say(chatId, HOME_TEXT, mainMenu);
  if (data === 'menu:ping') return say(chatId, teksPing(cekSiap()), backMenu);
  if (data === 'menu:render') {
    return say(chatId, '<b>🎬 Cara render</b>\n\n1️⃣ Buat HTML reel (pakai <code>docs/AI-PROMPT.md</code> di repo → kirim ke AI).\n2️⃣ Simpan jawaban AI sebagai file <b>.txt</b>.\n3️⃣ Kirim file itu ke chat ini.\n4️⃣ Tunggu bar progress bergerak di satu pesan.\n5️⃣ Setelah 100%, video dikirim → 📥 klik download → simpan ke galeri.\n\n📌 Syarat HTML: ada <code>window.SCENES</code> dan <code>window.seek</code>, lengkap dari <code>&lt;html&gt;</code> sampai <code>&lt;/html&gt;</code>.', backMenu);
  }
  if (data === 'menu:key') {
    pending.set(chatId, 'key');
    return say(chatId, readElevenKey() ? keyTextHasKey() : KEY_TEXT, backMenu);
  }
  if (data === 'menu:voice') {
    return say(chatId, VOICE_TEXT(), [
      [{ text: '🎙 Voice ElevenLabs (utama)', callback_data: 'voice:eleven' }],
      [{ text: '🗣 Voice Gemini (cadangan)', callback_data: 'voice:gemini' }],
      [{ text: '🎧 Dengar contoh voice', callback_data: 'voice:sample' }],
      ...backMenu,
    ]);
  }
  if (data === 'voice:eleven') {
    pending.set(chatId, 'evoice');
    return say(chatId, '<b>🎙 Voice ElevenLabs</b>\n\nVoice utama saat ini: <b>' + esc(elevenVoiceName(process.env.ELEVEN_VOICE_ID || ELEVEN_VOICES.adam)) + '</b>.\n\nKetuk salah satu, atau ketik voice ID ElevenLabs (20 karakter) sebagai pesan biasa:', [
      [{ text: 'Adam (default)', callback_data: 'evoice:adam' }, { text: 'Rachel', callback_data: 'evoice:rachel' }],
      ...backMenu,
    ]);
  }
  if (data === 'voice:gemini') {
    pending.set(chatId, 'voice');
    return say(chatId, '<b>🗣 Voice Gemini</b>\n\nVoice cadangan saat ini: <code>' + esc(process.env.GVOICE || 'Zubenelgenubi') + '</code>.\n\n✍️ Ketik nama voice Gemini baru (contoh: <code>Zubenelgenubi</code>) untuk menggantinya.', backMenu);
  }
  if (data === 'evoice:adam' || data === 'evoice:rachel') {
    const which = data.split(':')[1];
    const name = which === 'adam' ? 'Adam' : 'Rachel';
    setElevenVoice(ELEVEN_VOICES[which], name);
    return say(chatId, `✅ Voice ElevenLabs diganti ke <b>${name}</b> untuk render berikutnya. Tersimpan di .env.`, backMenu);
  }
  if (data === 'menu:credits') {
    const c = await elevenCredits();
    return say(chatId, `💳 <b>Cek points</b>\n\n${c.msg}`, backMenu);
  }
  if (data === 'voice:sample') {
    const prog = makeProgress(chatId);
    await prog.start('🎧', 'Membuat contoh voice...', 10, '6 permintaan kuota Gemini 🎼');
    const r = await runReel(['voices']);
    const out = path.join(WORK, 'voices.mp4');
    if (r.code !== 0 || !fs.existsSync(out)) {
      return prog.finish('❌', 'Gagal membuat contoh voice', 0, `<pre>${esc(r.out.trim().split(/\r?\n/).slice(-5).join('\n'))}</pre>`);
    }
    await prog.finish('✅', 'Contoh voice selesai, mengirim...', 100);
    return tgFile('sendVideo', { chat_id: chatId, caption: '🎧 Contoh 6 voice Gemini' }, 'video', out, 'voices.mp4')
      .catch(() => say(chatId, '⚠️ Video contoh dibuat tapi gagal dikirim.', backMenu));
  }
}

// ---------- long polling ----------
async function main() {
  console.log(`🤖 Reel Bot jalan. OWNER=${OWNER || '(semua orang!)'} REEL_CMD=${REEL_CMD}`);
  // Daftarkan perintah ke Telegram supaya tombol menu kiri bawah muncul.
  // (Tanpa ini, Telegram menyembunyikan tombol menu dan hanya ada tombol emoji.)
  try {
    await tg('setMyCommands', { commands: [
      { command: 'start', description: 'Menu utama' },
      { command: 'menu', description: 'Menu utama' },
      { command: 'ping', description: 'Cek Termux siap atau tidak' },
      { command: 'status', description: 'Status render' },
      { command: 'id', description: 'Tampilkan ID' },
    ] });
  } catch (e) { console.error('setMyCommands gagal:', e.message); }
  let offset = 0;
  for (;;) {
    try {
      const updates = await tg('getUpdates', { offset, timeout: 50, allowed_updates: ['message', 'callback_query'] });
      for (const u of updates) {
        offset = u.update_id + 1;
        try {
          if (u.message) await handleMessage(u.message);
          else if (u.callback_query) await handleCallback(u.callback_query);
        } catch (e) {
          console.error('handler error:', e.message);
          const chatId = u.message?.chat?.id || u.callback_query?.message?.chat?.id;
          if (chatId) say(chatId, `❌ Error: ${esc(e.message)}`).catch(() => {});
        }
      }
    } catch (e) {
      console.error('polling error:', e.message);
      await new Promise((r) => setTimeout(r, 5000));
    }
  }
}
main();
