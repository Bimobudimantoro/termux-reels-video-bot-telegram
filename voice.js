// Voice engine: ElevenLabs (utama, voice Adam) -> Gemini TTS -> Microsoft Edge TTS (fallback gratis).
// ElevenLabs key: env ELEVENLABS_API_KEY atau ~/.config/termux-reel-studio/elevenlabs.key
// Gemini key: env GEMINI_API_KEY atau ~/.config/termux-reel-studio/gemini.key
// Pasang: cp voice.js ~/termux-reel-studio/src/voice.js
const { spawnSync } = require('child_process');
const fs = require('fs'), path = require('path'), os = require('os');

const KEYDIR = path.join(os.homedir(), '.config', 'termux-reel-studio');
const KEYFILE = path.join(KEYDIR, 'gemini.key');
const EKEYFILE = path.join(KEYDIR, 'elevenlabs.key');
const BASE = process.env.GEMINI_BASE || 'https://generativelanguage.googleapis.com/v1beta';
const gv = () => process.env.GVOICE || 'Zubenelgenubi';
const GAYA = process.env.GAYA ||
 'Pria Indonesia umur 30-an bicara santai dan hangat seperti ngobrol dengan teman dekat; intonasi naik turun alami, ada senyum di suara, tempo sedang, penekanan pada kata penting; jangan seperti membaca berita atau iklan.';
const GAYA_EN = 'Read this aloud in natural Indonesian, warm and relaxed like a man chatting with a close friend, natural rising and falling intonation, smiling voice, medium pace';
const MODELS = process.env.GMODEL ? [process.env.GMODEL]
 : ['gemini-3.8-flash-tts', 'gemini-3.1-flash-tts-preview', 'gemini-2.5-flash-preview-tts', 'gemini-3.8-flash-lite-tts'];
const EVOICE = process.env.VOICE || 'id-ID-ArdiNeural';
const RATE = process.env.RATE || '+0%';
const PITCH = process.env.PITCH || '+0Hz';

// ---- ElevenLabs ----
const ELEVEN_BASE = process.env.ELEVEN_BASE || 'https://api.elevenlabs.io/v1';
const ELEVEN_VOICE_ID = process.env.ELEVEN_VOICE_ID || 'pNInz6obpgDQGcFmaJgB'; // Adam (default)
const ELEVEN_MODEL = process.env.ELEVEN_MODEL || 'eleven_multilingual_v2';

const sh = (cmd, args) => { const r = spawnSync(cmd, args, { encoding: 'utf8' }); if (r.status !== 0) throw new Error(cmd + ' gagal: ' + (r.stderr || '').slice(-300)); return r.stdout; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const durasi = f => parseFloat(sh('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f]));

function kunci() {
 if (process.env.GEMINI_API_KEY) return process.env.GEMINI_API_KEY.trim();
 try { return fs.readFileSync(KEYFILE, 'utf8').trim(); } catch { return ''; }
}

function ekey() {
 if (process.env.ELEVENLABS_API_KEY) return process.env.ELEVENLABS_API_KEY.trim();
 try { return fs.readFileSync(EKEYFILE, 'utf8').trim(); } catch { return ''; }
}

// cari data audio base64 di mana pun dalam respons
function cariAudio(o) {
 if (!o || typeof o !== 'object') return null;
 if (typeof o.data === 'string' && o.data.length > 500) return { data: o.data, mime: o.mimeType || o.mime_type || '' };
 for (const v of Object.values(o)) { const r = cariAudio(v); if (r) return r; }
 return null;
}

async function panggil(url, body, key) {
 for (let coba = 0; coba < 3; coba++) {
 const res = await fetch(url, { method: 'POST', headers: { 'x-goog-api-key': key, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
 const txt = await res.text();
 if (res.ok) { const a = cariAudio(JSON.parse(txt)); if (a) return a; throw new Error('respons tanpa audio'); }
 if (res.status === 429 || res.status === 503) {
 const m = txt.match(/retryDelay"?\s*:\s*"?(\d+)/); const tunggu = Math.min(65, m ? +m[1] + 2 : 20);
 if (/PerDay|per day|daily/i.test(txt)) throw Object.assign(new Error('kuota harian habis'), { status: 429 });
 process.stdout.write(` (antre ${tunggu} dtk)`); await sleep(tunggu * 1000); continue;
 }
 throw Object.assign(new Error(`HTTP ${res.status} ${txt.slice(0, 160).replace(/\s+/g, ' ')}`), { status: res.status });
 }
 throw Object.assign(new Error('terlalu sering ditolak (429)'), { status: 429 });
}

const cara = {
 interactions: (model, text, key) => panggil(`${BASE}/interactions`, {
 model, input: [{ type: 'user_input', content: [{ type: 'text', text, annotations: [{ type: 'speech_metadata', style: GAYA }] }] }],
 response_format: { type: 'audio' }, generation_config: { speech_config: [{ voice: gv() }] },
 }, key),
 generate: (model, text, key) => panggil(`${BASE}/models/${model}:generateContent`, {
 contents: [{ parts: [{ text: `${GAYA_EN}:\n${text}` }] }],
 generationConfig: { responseModalities: ['AUDIO'], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: gv() } } } },
 }, key),
};

let terpilih = null; // kombinasi model+cara yang terbukti jalan
let geminiMati = false; // kalau semua gagal, sisa adegan langsung pakai Edge
let elevenMati = false; // kuota/key ElevenLabs habis -> fallback

// ElevenLabs TTS satu teks -> file out (mp3 lalu diubah ke wav).
async function eleven(text, out) {
 const key = ekey(); if (!key) throw Object.assign(new Error('belum ada kunci ElevenLabs'), { status: 401 });
 const url = `${ELEVEN_BASE}/text-to-speech/${ELEVEN_VOICE_ID}?output_format=mp3_44100_128`;
 for (let coba = 0; coba < 3; coba++) {
  const res = await fetch(url, {
   method: 'POST',
   headers: { 'xi-api-key': key, 'Content-Type': 'application/json', Accept: 'audio/mpeg' },
   body: JSON.stringify({ text, model_id: ELEVEN_MODEL, voice_settings: { stability: 0.45, similarity_boost: 0.8, style: 0.35, use_speaker_boost: true } }),
  });
  if (res.ok) {
   const buf = Buffer.from(await res.arrayBuffer());
   if (buf.length < 1000) throw new Error('audio ElevenLabs kosong');
   const mp3 = out + '.eleven.mp3';
   fs.writeFileSync(mp3, buf);
   sh('ffmpeg', ['-y', '-loglevel', 'error', '-i', mp3, out]);
   fs.rmSync(mp3, { force: true });
   return;
  }
  const txt = await res.text().catch(() => '');
  const st = res.status;
  // 401 key salah, 402/422 kuota habis, 429 rate limit
  if (st === 429 || st === 503) { await sleep(15000); continue; }
  throw Object.assign(new Error(`ElevenLabs HTTP ${st} ${txt.slice(0, 140).replace(/\s+/g, ' ')}`), { status: st });
 }
 throw Object.assign(new Error('ElevenLabs terus ditolak (429)'), { status: 429 });
}

async function gemini(text, out) {
 const key = kunci(); if (!key) throw new Error('belum ada kunci Gemini');
 const daftar = terpilih ? [terpilih] : MODELS.flatMap(m => [[m, 'interactions'], [m, 'generate']]);
 let akhir;
 for (const [m, c] of daftar) {
 try {
 const a = await cara[c](m, typeof text === 'function' ? text(c) : text, key);
 const buf = Buffer.from(a.data, 'base64');
 const raw = out + '.raw';
 fs.writeFileSync(raw, buf);
 const isWav = buf.slice(0, 4).toString() === 'RIFF' || /wav/i.test(a.mime);
 const isMp3 = /mpeg|mp3/i.test(a.mime);
 const rate = (a.mime.match(/rate=(\d+)/) || [])[1] || '24000';
 sh('ffmpeg', ['-y', '-loglevel', 'error', ...(isWav || isMp3 ? [] : ['-f', 's16le', '-ar', rate, '-ac', '1']), '-i', raw, out]);
 fs.rmSync(raw, { force: true });
 if (!terpilih) { terpilih = [m, c]; console.log(`\n [Gemini ${m}, suara ${gv()}]`); }
 return;
 } catch (e) {
 akhir = e;
 if (e.status === 401 || /API key not valid|API_KEY_INVALID/i.test(e.message) || (e.status === 403 && /API key|PERMISSION/i.test(e.message))) throw new Error('kunci Gemini ditolak: ' + e.message);
 if (terpilih) throw e;
 }
 }
 throw akhir || new Error('Gemini gagal');
}

async function edge(text, out) {
 const { MsEdgeTTS, OUTPUT_FORMAT } = await import('msedge-tts');
 const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
 const t = new MsEdgeTTS({ connectionTimeoutMs: 15000, synthesisTimeoutMs: 60000 });
 await t.setMetadata(EVOICE, OUTPUT_FORMAT.AUDIO_24KHZ_96KBITRATE_MONO_MP3);
 const { audioStream } = t.toStream(esc(text), { rate: RATE, pitch: PITCH });
 const mp3 = out + '.mp3';
 await new Promise((res, rej) => { const w = fs.createWriteStream(mp3); audioStream.on('error', rej); w.on('error', rej); w.on('finish', res); audioStream.pipe(w); });
 try { t.close(); } catch {}
 if (fs.statSync(mp3).size < 1000) throw new Error('audio Edge kosong');
 sh('ffmpeg', ['-y', '-loglevel', 'error', '-i', mp3, out]); fs.rmSync(mp3, { force: true });
}

const TRIM = 'silenceremove=start_periods=1:start_threshold=-42dB:start_silence=0.05,areverse,silenceremove=start_periods=1:start_threshold=-42dB:start_silence=0.1,areverse';
const kata = t => t.trim().split(/\s+/).length;

function palsu(text, out) { // uji tanpa internet
 sh('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', `sine=frequency=220:duration=${(text.split(/\s+/).length / 2.3).toFixed(2)}`, out]);
}

// Pilih mesin suara: ElevenLabs dulu bila ada key, lalu Gemini, lalu Edge.
function pilihMesin() {
 const m = process.env.TTS || 'auto';
 if (m === 'edge') return 'edge';
 if (m === 'gemini') return (geminiMati || !kunci()) ? 'edge' : 'gemini';
 if (m === 'eleven' || m === 'elevenlabs') return elevenMati ? ((geminiMati || !kunci()) ? 'edge' : 'gemini') : 'eleven';
 // auto
 if (!elevenMati && ekey()) return 'eleven';
 if (!geminiMati && kunci()) return 'gemini';
 return 'edge';
}

// Hasil: file WAV 44.1kHz mono, diam di awal/akhir dipangkas. Mengembalikan {durasi, mesin}.
async function bacakan(text, outWav) {
 const tmp = outWav + '.src.wav';
 let mesin = process.env.FAKE_TTS ? 'palsu' : pilihMesin();
 if (process.env.FAKE_TTS) { palsu(text, tmp); }
 else {
  if (mesin === 'eleven') {
   try { await eleven(text, tmp); }
   catch (e) { elevenMati = true; console.log(`\n ElevenLabs gagal (${e.message}) -> turun ke mesin berikut`); mesin = pilihMesin(); }
  }
  if (mesin === 'gemini') {
   try { await gemini(text, tmp); }
   catch (e) { geminiMati = true; console.log(`\n Gemini gagal (${e.message}) -> pakai suara Ardi`); mesin = 'edge'; }
  }
  if (mesin === 'edge') await edge(text, tmp);
 }
 sh('ffmpeg', ['-y', '-loglevel', 'error', '-i', tmp, '-af', TRIM, '-ar', '44100', '-ac', '1', outWav]);
 fs.rmSync(tmp, { force: true });
 return { durasi: durasi(outWav), mesin };
}

// Cari titik potong antar adegan pada satu rekaman utuh (jeda diam terdekat dari posisi perkiraan)
function titikPotong(full, narasi) {
 const err = spawnSync('ffmpeg', ['-i', full, '-af', 'silencedetect=n=-38dB:d=0.28', '-f', 'null', '-'], { encoding: 'utf8' }).stderr || '';
 const st = [...err.matchAll(/silence_start: ([\d.]+)/g)].map(m => +m[1]);
 const en = [...err.matchAll(/silence_end: ([\d.]+)/g)].map(m => +m[1]);
 const total = durasi(full);
 const sil = st.map((a, i) => [a, en[i] ?? total]);
 const mulai = sil.length && sil[0][0] < 0.05 ? sil[0][1] : 0;
 const akhir = sil.length && sil[sil.length - 1][1] > total - 0.05 ? sil[sil.length - 1][0] : total;
 const cand = sil.filter(([a, b]) => a > mulai + 0.3 && b < akhir - 0.3);
 const w = narasi.map(kata), W = w.reduce((x, y) => x + y, 0);
 const cuts = []; let cum = 0, prev = mulai;
 for (let k = 0; k < narasi.length - 1; k++) {
 cum += w[k];
 const exp = mulai + (akhir - mulai) * cum / W;
 let best = null, skor = Infinity;
 for (const [a, b] of cand) {
 const mid = (a + b) / 2; if (mid < prev + 0.6) continue;
 const sk = Math.abs(mid - exp) - 1.2 * (b - a);
 if (sk < skor) { skor = sk; best = mid; }
 }
 if (best === null) return null;
 cuts.push(best); prev = best;
 }
 const batas = [0, ...cuts, total];
 // cek wajar: durasi tiap potongan sebanding jumlah kata
 for (let i = 0; i < narasi.length; i++) {
 const d = batas[i + 1] - batas[i], e = (akhir - mulai) * w[i] / W;
 if (d < e * 0.45 || d > e * 2.2 + 1) return null;
 }
 return batas;
}

// Semua narasi sekaligus. Gemini: 1 permintaan untuk seluruh video (hemat kuota), lalu dipotong per adegan.
// ElevenLabs: per adegan (kuota dihitung per karakter, bukan per permintaan).
async function bacakanSemua(narasi, dir) {
 const files = narasi.map((_, i) => path.join(dir, `n${i}.wav`));
 const hasil = m => files.map(f => ({ f, durasi: durasi(f), mesin: m }));
 if (process.env.FAKE_TTS) { for (let i = 0; i < narasi.length; i++) await bacakan(narasi[i], files[i]); return hasil('palsu'); }

 const mesin = pilihMesin();
 if (mesin === 'eleven') {
  try {
   console.log(` Membuat suara ElevenLabs (${narasi.length} adegan)...`);
   for (let i = 0; i < narasi.length; i++) {
    const tmp = files[i] + '.src.wav';
    await eleven(narasi[i], tmp);
    sh('ffmpeg', ['-y', '-loglevel', 'error', '-i', tmp, '-af', TRIM, '-ar', '44100', '-ac', '1', files[i]]);
    fs.rmSync(tmp, { force: true });
   }
   return hasil('eleven');
  } catch (e) {
   elevenMati = true;
   console.log(`\n ElevenLabs gagal (${e.message}) -> turun ke mesin berikut`);
  }
 }

 // Gemini bulk: hanya bila TTS tidak dipaksa ke edge (TTS=edge harus dihormati).
 if ((process.env.TTS || 'auto') !== 'edge') {
  if (!geminiMati && kunci()) {
  try {
   const src = path.join(dir, 'full.src.wav'), full = path.join(dir, 'full.wav');
   process.stdout.write(' 1 permintaan Gemini untuk semua adegan...');
   await gemini(c => narasi.join(c === 'interactions' ? ' ' : '\n\n'), src);
   sh('ffmpeg', ['-y', '-loglevel', 'error', '-i', src, '-ar', '44100', '-ac', '1', full]);
   const b = titikPotong(full, narasi);
   if (b) {
    for (let i = 0; i < narasi.length; i++) {
     const p = files[i] + '.cut.wav';
     sh('ffmpeg', ['-y', '-loglevel', 'error', '-i', full, '-ss', b[i].toFixed(3), '-to', b[i + 1].toFixed(3), p]);
     sh('ffmpeg', ['-y', '-loglevel', 'error', '-i', p, '-af', TRIM, '-ar', '44100', '-ac', '1', files[i]]);
     fs.rmSync(p, { force: true });
    }
    console.log(' OK');
    return hasil('gemini');
   }
   console.log(' jeda antar adegan tidak jelas, buat per adegan...');
   for (let i = 0; i < narasi.length; i++) await gemini(narasi[i], files[i] + '.src.wav');
   for (const f of files) { sh('ffmpeg', ['-y', '-loglevel', 'error', '-i', f + '.src.wav', '-af', TRIM, '-ar', '44100', '-ac', '1', f]); fs.rmSync(f + '.src.wav', { force: true }); }
   return hasil('gemini');
  } catch (e) { geminiMati = true; console.log(`\n Gemini gagal (${e.message}) -> semua adegan pakai suara Ardi`); }
  }
 }
 for (let i = 0; i < narasi.length; i++) { process.env.TTS = 'edge'; await bacakan(narasi[i], files[i]); }
 return hasil('edge');
}

module.exports = { bacakan, bacakanSemua, durasi, KEYFILE, EKEYFILE };
