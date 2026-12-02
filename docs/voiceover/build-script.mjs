// Builds the narrator's script and the ElevenLabs paste files from cues.json (the source of truth).
// Usage: node docs/voiceover/build-script.mjs            (client walkthrough, docs/voiceover/cues.json)
//        node docs/voiceover/build-script.mjs overview   (admin overview, docs/voiceover/overview/cues.json)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const set = process.argv[2] || '';
if (set && !/^[a-z0-9-]+$/.test(set)) throw new Error(`unknown walkthrough "${set}"`);
const srcDir = set ? path.join(here, set) : here;
const data = JSON.parse(fs.readFileSync(path.join(srcDir, 'cues.json'), 'utf8'));
const audioRel = `app/public/walkthrough/${set ? set + '/' : ''}audio/`;
const where = data.where || 'Help → Watch the walkthrough';
const wpm = data.wordsPerMinute || 150;

const words = (t) => t.trim().split(/\s+/).length;
const seconds = (t) => Math.max(3, Math.round((words(t) / wpm) * 60));
const clock = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

// Words that must never reach a client recording: the CRM is "Vibesuite", and there are no workspaces.
const BANNED = [/GoHighLevel/i, /\bGHL\b/, /workspace/i, /agency/i];
for (const ch of data.chapters) {
  for (const c of ch.cues) {
    const hit = BANNED.find((re) => re.test(c.text) || re.test(c.voice || ''));
    if (hit) throw new Error(`${c.id} contains ${hit}: client narration must not mention it`);
  }
}

let total = 0;
let count = 0;
const body = [];

for (const ch of data.chapters) {
  const chSecs = ch.cues.reduce((a, c) => a + seconds(c.text), 0);
  body.push(`## ${ch.id} · ${ch.title}  _(~${clock(chSecs)})_`, '');
  for (const c of ch.cues) {
    const s = seconds(c.text);
    body.push(`### \`${c.id}\` — starts ${clock(total)} · ~${s}s`);
    body.push(`*Screen:* **${c.view}** tab · ${c.action} → \`${c.target}\``, '');
    body.push(`> ${c.text}`, '');
    total += s;
    count += 1;
  }
}

const head = [
  `# ${data.title}`,
  '',
  '_Generated from `cues.json` by `build-script.mjs`. Edit the JSON, not this file._',
  '',
  `**${count} cues · about ${clock(total)} in total.** For clients using the hosted Vibesuite Connect platform.`,
  '',
  '## Recording notes',
  '',
  '- **To paste into ElevenLabs, use the files in `elevenlabs/`**, not this page: they contain only the words to speak.',
  `- **One audio file per cue**, named exactly as the cue ID (\`${data.chapters[0].cues[0].id}.mp3\`), saved in \`${audioRel}\`. The player in the panel (${where}) plays each file and moves on when it ends, so no timing is needed. Run this script again afterwards: it reports which cues still have no recording.`,
  `- **Pace:** warm and relaxed, about ${wpm} words a minute. Timings are estimates; the walkthrough waits for each file to finish.`,
  '- **Silence:** about 0.3 s at the start and end of each file, no long pauses inside a cue.',
  ...(data.elevenlabs && data.elevenlabs.model ? [`- **ElevenLabs model: ${data.elevenlabs.model}.** ${data.elevenlabs.note || ''}`] : []),
  '- **Say button and menu names exactly as written.** They match the labels the viewer sees highlighted ("Begin sending", "Send in rounds").',
  '- **Names:** "Vibesuite Connect" is this tool; "Vibesuite" on its own is the client\'s CRM. Vibesuite = "VIBE-sweet".',
  '- **Pronunciation:** DKIM = "D-kim", DMARC = "D-mark", SPF = "S-P-F", CSV = "C-S-V". The ElevenLabs files already spell these out.',
  '- **Format:** 48 kHz, mono, MP3 at 128 kbps or higher (or WAV), every file normalised to about −16 LUFS.',
  '- **Screen** says what the viewer sees while the line plays: the tab, what happens, and the element highlighted (a CSS selector for whoever builds the sync).',
  '',
];

fs.writeFileSync(path.join(srcDir, 'walkthrough-script.md'), head.concat(body).join('\n'));
console.log(`walkthrough-script.md: ${count} cues, ~${clock(total)}`);

/* ---- ElevenLabs: narration only, ready to paste ----
 * Everything pasted is spoken, so these files hold no IDs, timings or notes. Acronyms are spelled
 * the way they should sound; chapter files separate cues with an ElevenLabs <break> tag. */
const SAY = [
  [/\bDKIM\b/g, 'D-KIM'],
  [/\bDMARC\b/g, 'D-MARC'],
  [/\bSPF\b/g, 'S-P-F'],
  [/\bCSV\b/g, 'C-S-V'],
  [/\bA\/B\b/g, 'A-B'],
];
const speak = (t) => SAY.reduce((s, [re, out]) => s.replace(re, out), t);
// Eleven v3/v4 ignore SSML <break>: there a blank line between paragraphs gives the pause.
const v4 = /^v[34]$/.test((data.elevenlabs && data.elevenlabs.model) || '');
const BREAK = v4 ? '\n\n' : '\n\n<break time="1.2s" />\n\n';
// What is spoken: the cue's "voice" (delivery tags, ellipses) if it has one, otherwise its caption.
const spoken = (c) => speak(c.voice || c.text);

const out = path.join(srcDir, 'elevenlabs');
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(path.join(out, 'by-chapter'), { recursive: true });
fs.mkdirSync(path.join(out, 'by-cue'), { recursive: true });

const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
let longest = 0;
for (const ch of data.chapters) {
  const text = ch.cues.map(spoken).join(BREAK) + '\n';
  longest = Math.max(longest, text.length);
  fs.writeFileSync(path.join(out, 'by-chapter', `${ch.id}-${slug(ch.title)}.txt`), text);
  for (const c of ch.cues) fs.writeFileSync(path.join(out, 'by-cue', `${c.id}.txt`), spoken(c) + '\n');
}
console.log(`elevenlabs/: ${data.chapters.length} chapter files (longest ${longest} chars), ${count} cue files`);

/* ---- The panel's walkthrough player reads its own copy of the cues ----
 * Served at /static/walkthrough/cues.json; recordings go in app/public/walkthrough/audio/<id>.mp3. */
const ids = new Set();
for (const ch of data.chapters) for (const c of ch.cues) {
  if (ids.has(c.id)) throw new Error(`duplicate cue id ${c.id}`);
  ids.add(c.id);
}
const panelDir = path.resolve(here, '..', '..', 'app', 'public', 'walkthrough', set);
fs.mkdirSync(path.join(panelDir, 'audio'), { recursive: true });
const panelCues = {
  title: data.title,
  version: data.version,
  wordsPerMinute: wpm,
  chapters: data.chapters.map((ch) => ({
    id: ch.id,
    title: ch.title,
    cues: ch.cues.map(({ id, view, target, action, text }) => ({ id, view, target, action, text })),
  })),
};
fs.writeFileSync(path.join(panelDir, 'cues.json'), JSON.stringify(panelCues, null, 2) + '\n');
const recorded = fs.readdirSync(path.join(panelDir, 'audio')).filter((f) => f.endsWith('.mp3')).map((f) => f.slice(0, -4));
const missing = [...ids].filter((id) => !recorded.includes(id));
const stray = recorded.filter((id) => !ids.has(id));
console.log(`app/public/walkthrough/cues.json written · audio recorded for ${ids.size - missing.length}/${ids.size} cues`);
if (stray.length) console.log(`  audio files with no matching cue (check the names): ${stray.join(', ')}`);
