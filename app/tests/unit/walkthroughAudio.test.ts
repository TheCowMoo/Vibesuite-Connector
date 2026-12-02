import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { alignToTexts, silentRuns, spokenWeight } from '../../../docs/voiceover/alignCore.mjs';
import playerModule from '../../public/walkthroughPlayer.js';

const { audioSource } = playerModule;
const W = 0.02; // 20 ms windows, as align-audio.mjs uses

/** Build a loudness envelope: speech for each [seconds] entry, silence for each {gap}. */
function envelope(parts: Array<number | { gap: number }>): number[] {
  const out: number[] = [];
  for (const p of parts) {
    const isGap = typeof p === 'object';
    const secs = isGap ? (p as { gap: number }).gap : (p as number);
    for (let i = 0; i < Math.round(secs / W); i++) out.push(isGap ? 0.001 : 0.3);
  }
  return out;
}

describe('silentRuns', () => {
  it('finds pauses inside the speech, ignoring silence at the start and end', () => {
    const r = silentRuns(envelope([{ gap: 1 }, 2, { gap: 0.5 }, 2, { gap: 1 }]), W);
    expect(r.runs).toHaveLength(1);
    expect(r.soundStart).toBeCloseTo(1, 5);
    expect(r.soundEnd).toBeCloseTo(5.5, 5);
  });
});

describe('alignToTexts', () => {
  it('splits at the pauses that match each line’s length, even when pauses are all alike', () => {
    // Three lines: short, long (with a sentence pause inside), medium. Every pause is 0.5 s.
    const texts = [
      'Press New campaign.',
      'Give it a name, and choose your contact list. If the list is sorted into groups, tick the groups you want.',
      'Choose the video call people will join, and the link is added for you.',
    ];
    const rms = envelope([1.2, { gap: 0.5 }, 3.0, { gap: 0.5 }, 3.0, { gap: 0.5 }, 3.4]);
    const r = alignToTexts(rms, W, texts);
    expect(r.ok).toBe(true);
    // Line 2 must swallow the sentence pause at 4.7 s, so the boundaries are the 1st and 3rd pauses.
    expect(r.segments.map((s: { end: number }) => Math.round(s.end * 10) / 10)).toEqual([1.4, 8.4, 12.3]);
    expect(r.clear).toBe(true);
  });

  it('refuses when there are fewer pauses than boundaries', () => {
    const r = alignToTexts(envelope([5]), W, ['one line.', 'two lines.']);
    expect(r.ok).toBe(false);
    expect(r.reason).toMatch(/found 0 pauses/);
  });

  it('weighs lines by what is spoken', () => {
    expect(spokenWeight('Press New campaign.')).toBeLessThan(spokenWeight('Press New campaign. Then give it a name.'));
  });
});

describe('audioSource', () => {
  const base = '/static/walkthrough/audio/';
  const manifest = {
    cues: {
      'a-1': { file: 'a-1.mp3' },
      'b-1': { file: 'chapters/05-campaigns.mp3', start: 9, end: 10.7 },
    },
  };

  it('plays a cue file, a chapter slice, or nothing', () => {
    expect(audioSource(manifest, base, 'a-1')).toEqual({ url: '/static/walkthrough/audio/a-1.mp3' });
    expect(audioSource(manifest, base, 'b-1')).toEqual({ url: '/static/walkthrough/audio/chapters/05-campaigns.mp3', start: 9, end: 10.7 });
    expect(audioSource(manifest, base, 'missing')).toBeNull();
  });

  it('falls back to <id>.mp3 when there is no manifest', () => {
    expect(audioSource(null, base, 'x-1')).toEqual({ url: '/static/walkthrough/audio/x-1.mp3' });
  });
});

describe('committed walkthrough audio', () => {
  const audioDir = join(process.cwd(), 'public', 'walkthrough', 'audio');
  const manifestPath = join(audioDir, 'manifest.json');
  const cues = JSON.parse(readFileSync(join(process.cwd(), 'public', 'walkthrough', 'cues.json'), 'utf8'));
  const ids = new Set(cues.chapters.flatMap((c: { cues: Array<{ id: string }> }) => c.cues.map((q) => q.id)));

  it('the manifest only names real cues and files, with sane slices', () => {
    if (!existsSync(manifestPath)) return;
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
    for (const [id, entry] of Object.entries(manifest.cues) as Array<[string, { file: string; start?: number; end?: number }]>) {
      expect(ids.has(id), `${id} is not a cue (re-run align-audio.mjs after editing cues)`).toBe(true);
      expect(existsSync(join(audioDir, entry.file)), `${entry.file} is missing`).toBe(true);
      if (entry.start !== undefined) expect(entry.end!, id).toBeGreaterThan(entry.start);
    }
  });
});
