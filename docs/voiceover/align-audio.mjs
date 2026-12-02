// Lines up chapter recordings with their cues and writes the player's audio manifest.
//
//   node docs/voiceover/align-audio.mjs            (client walkthrough)
//   node docs/voiceover/align-audio.mjs overview   (admin overview: app/public/walkthrough/overview/audio/)
//
// Recordings live in app/public/walkthrough/audio/:
//   - one file per cue:      <cue id>.mp3            (e.g. 05-15-summary.mp3) — used as is;
//   - one file per chapter:  chapters/<chapter id>-*.mp3 (e.g. chapters/05-campaigns.mp3) — split
//     into cues at the pauses between them (see alignCore.mjs).
// A per-cue file wins over its chapter. The result is app/public/walkthrough/audio/manifest.json,
// which the panel's player reads.
//
// Decoding uses a local Chrome in headless mode (no ffmpeg needed). Set CHROME_PATH if it is not in
// the usual place.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { alignToTexts } from './alignCore.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const set = process.argv[2] || '';
if (set && !/^[a-z0-9-]+$/.test(set)) throw new Error(`unknown walkthrough "${set}"`);
const audioDir = path.resolve(here, '..', '..', 'app', 'public', 'walkthrough', set, 'audio');
const chapterDir = path.join(audioDir, 'chapters');
const data = JSON.parse(fs.readFileSync(path.join(set ? path.join(here, set) : here, 'cues.json'), 'utf8'));
const WINDOW = 0.02; // 20 ms loudness windows

const CHROME_CANDIDATES = [
  process.env.CHROME_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
].filter(Boolean);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function withChrome(fn) {
  const exe = CHROME_CANDIDATES.find((p) => fs.existsSync(p));
  if (!exe) throw new Error('Chrome not found. Set CHROME_PATH to your Chrome or Edge executable.');
  const port = 9400 + Math.floor(Math.random() * 400);
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'vo-align-'));
  const proc = spawn(exe, ['--headless=new', '--disable-gpu', '--no-first-run', `--user-data-dir=${profile}`,
    `--remote-debugging-port=${port}`, 'about:blank'], { stdio: 'ignore' });
  let ws;
  try {
    let url;
    for (let i = 0; i < 60 && !url; i++) {
      try {
        const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
        url = list.find((t) => t.type === 'page')?.webSocketDebuggerUrl;
      } catch { /* not up yet */ }
      if (!url) await sleep(200);
    }
    if (!url) throw new Error('Chrome did not start');
    ws = new WebSocket(url);
    await new Promise((r, j) => { ws.addEventListener('open', r); ws.addEventListener('error', j); });
    let id = 0;
    const pending = new Map();
    ws.addEventListener('message', (e) => {
      const msg = JSON.parse(e.data);
      if (msg.id && pending.has(msg.id)) {
        const p = pending.get(msg.id);
        pending.delete(msg.id);
        msg.error ? p.reject(new Error(msg.error.message)) : p.resolve(msg.result);
      }
    });
    const send = (method, params = {}) => new Promise((resolve, reject) => {
      const m = ++id;
      pending.set(m, { resolve, reject });
      ws.send(JSON.stringify({ id: m, method, params }));
    });
    return await fn(send);
  } finally {
    try { ws?.close(); } catch { /* ignore */ }
    proc.kill();
    await sleep(300);
    try { fs.rmSync(profile, { recursive: true, force: true }); } catch { /* Chrome may still hold it */ }
  }
}

/** Decode an MP3 in Chrome and return its duration and a 20 ms RMS envelope. */
async function envelope(send, file) {
  const b64 = fs.readFileSync(file).toString('base64');
  const expr = `(async () => {
    const bin = atob(${JSON.stringify(b64)});
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const ctx = new OfflineAudioContext(1, 1, 44100);
    const buf = await ctx.decodeAudioData(bytes.buffer);
    const ch = buf.getChannelData(0);
    const win = Math.round(buf.sampleRate * ${WINDOW});
    const out = [];
    for (let s = 0; s < ch.length; s += win) {
      let sum = 0; const end = Math.min(ch.length, s + win);
      for (let i = s; i < end; i++) sum += ch[i] * ch[i];
      out.push(Math.sqrt(sum / Math.max(1, end - s)));
    }
    return { duration: buf.duration, rms: out };
  })()`;
  const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error(`could not decode ${path.basename(file)}: ${r.exceptionDetails.exception?.description || r.exceptionDetails.text}`);
  return r.result.value;
}

const fmt = (s) => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}`;

async function main() {
  fs.mkdirSync(chapterDir, { recursive: true });
  const cueFiles = new Set(fs.readdirSync(audioDir).filter((f) => f.endsWith('.mp3')).map((f) => f.slice(0, -4)));
  const chapterFiles = fs.readdirSync(chapterDir).filter((f) => f.endsWith('.mp3'));
  const manifest = { generated: new Date().toISOString(), cues: {} };
  const problems = [];

  const work = [];
  for (const ch of data.chapters) {
    const file = chapterFiles.find((f) => f.startsWith(`${ch.id}-`) || f === `${ch.id}.mp3`);
    const needsChapter = ch.cues.some((c) => !cueFiles.has(c.id));
    if (file && needsChapter) work.push({ ch, file });
    for (const c of ch.cues) if (cueFiles.has(c.id)) manifest.cues[c.id] = { file: `${c.id}.mp3` };
  }

  if (work.length) {
    await withChrome(async (send) => {
      for (const { ch, file } of work) {
        const env = await envelope(send, path.join(chapterDir, file));
        const split = alignToTexts(env.rms, WINDOW, ch.cues.map((c) => c.text));
        if (!split.ok) {
          problems.push(`${file}: ${split.reason}. Was a line skipped or merged? Re-record, or save that chapter as one file per cue.`);
          continue;
        }
        const flag = split.clear ? '' : '  ⚠ listen to check';
        console.log(`\n${ch.id} ${ch.title} — ${file} (${fmt(env.duration)})${flag}`);
        ch.cues.forEach((c, i) => {
          const seg = split.segments[i];
          const odd = split.ratios[i] <= 0.65 || split.ratios[i] >= 1.5 ? '  ← length unexpected' : '';
          if (!cueFiles.has(c.id)) manifest.cues[c.id] = { file: `chapters/${file}`, start: seg.start, end: seg.end };
          console.log(`   ${fmt(seg.start)}–${fmt(seg.end)}  ×${split.ratios[i].toFixed(2)}  ${c.id}  “${c.text.slice(0, 44)}…”${odd}`);
        });
        if (!split.clear) problems.push(`${file}: a line came out much longer or shorter than its text suggests. Listen to this chapter in the walkthrough.`);
      }
    });
  }

  const all = data.chapters.flatMap((ch) => ch.cues.map((c) => c.id));
  const covered = all.filter((id) => manifest.cues[id]).length;
  fs.writeFileSync(path.join(audioDir, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
  console.log(`\nmanifest.json: audio for ${covered} of ${all.length} cues.`);
  const missingChapters = data.chapters.filter((ch) => ch.cues.every((c) => !manifest.cues[c.id])).map((ch) => `${ch.id} ${ch.title}`);
  if (missingChapters.length) console.log(`No audio yet: ${missingChapters.join(', ')} (shown as captions).`);
  if (problems.length) {
    console.log('\nCheck these:');
    problems.forEach((p) => console.log(' - ' + p));
    process.exitCode = 1;
  }
}

main().catch((err) => { console.error(err.message); process.exit(1); });
