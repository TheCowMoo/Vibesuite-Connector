import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import playerModule from '../../public/walkthroughPlayer.js';

const { parseAction, estimateSeconds, playableCues, safeToClick, audioUrl, OPENERS } = playerModule;

const root = process.cwd();
const source = JSON.parse(readFileSync(join(root, '..', 'docs', 'voiceover', 'cues.json'), 'utf8'));
const panel = JSON.parse(readFileSync(join(root, 'public', 'walkthrough', 'cues.json'), 'utf8'));
const indexHtml = readFileSync(join(root, 'public', 'index.html'), 'utf8');
const allCues = source.chapters.flatMap((ch: { cues: Array<Record<string, string>> }) => ch.cues);

describe('walkthrough player helpers', () => {
  it('parses cue actions', () => {
    expect(parseAction('open-modal:newList')).toEqual({ type: 'open-modal', arg: 'newList' });
    expect(parseAction('click:[data-action="campStart"]')).toEqual({ type: 'click', arg: '[data-action="campStart"]' });
    expect(parseAction('spotlight')).toEqual({ type: 'spotlight', arg: '' });
    expect(parseAction(undefined)).toEqual({ type: 'spotlight', arg: '' });
  });

  it('estimates reading time, never under three seconds', () => {
    expect(estimateSeconds('one two three')).toBe(3);
    expect(estimateSeconds(Array(150).fill('w').join(' '))).toBe(60);
  });

  it('skips cues for tabs this person cannot open, and keeps chapter titles', () => {
    const cues = playableCues(source, (view: string) => view !== 'senders' && view !== 'team');
    expect(cues.some((c: { view: string }) => c.view === 'senders' || c.view === 'team')).toBe(false);
    expect(cues[0]).toMatchObject({ id: '00-01-welcome', chapter: 'Welcome' });
    expect(playableCues(source).length).toBe(allCues.length);
  });

  it('never presses anything that sends, saves or deletes', () => {
    expect(safeToClick('[data-action="campDetail"]')).toBe(true);
    expect(safeToClick('[data-action="campStart"]')).toBe(true); // opens the summary; the player answers Cancel
    for (const bad of ['#confirmOk', '#campSave', '[data-action="campSend"]', '#inviteSend', '[data-action="campDelete"]', '#sessionDispatch']) {
      expect(safeToClick(bad), bad).toBe(false);
    }
  });

  it('builds audio file URLs from cue ids', () => {
    expect(audioUrl('/static/walkthrough/audio/', '05-15-summary')).toBe('/static/walkthrough/audio/05-15-summary.mp3');
    expect(audioUrl('/static/walkthrough/audio', '00-01-welcome')).toBe('/static/walkthrough/audio/00-01-welcome.mp3');
  });
});

describe('walkthrough script', () => {
  it('the panel copy matches docs/voiceover/cues.json (run build-script.mjs after editing)', () => {
    const strip = (d: typeof source) =>
      d.chapters.map((ch: { id: string; title: string; cues: Array<Record<string, string>> }) => ({
        id: ch.id,
        title: ch.title,
        cues: ch.cues.map(({ id, view, target, action, text }) => ({ id, view, target, action, text })),
      }));
    expect(strip(panel)).toEqual(strip(source));
  });

  it('every cue points at a real tab, element and dialog', () => {
    const ids = new Set<string>();
    for (const c of allCues) {
      expect(ids.has(c.id), `duplicate ${c.id}`).toBe(false);
      ids.add(c.id);
      expect(indexHtml.includes(`id="view-${c.view}"`), `${c.id}: no tab ${c.view}`).toBe(true);
      // Ids in the target must exist in the markup (confirmBackdrop is built when the dialog opens).
      for (const m of String(c.target).matchAll(/#([A-Za-z][\w-]*)/g)) {
        if (m[1] === 'confirmBackdrop') continue;
        expect(indexHtml.includes(`id="${m[1]}"`), `${c.id}: #${m[1]} is not in index.html`).toBe(true);
      }
      const act = parseAction(c.action);
      if (act.type === 'open-modal') {
        expect(indexHtml.includes(`id="${act.arg}"`), `${c.id}: no dialog #${act.arg}`).toBe(true);
        expect(OPENERS[act.arg], `${c.id}: no opener for ${act.arg}`).toBeTruthy();
      }
      if (act.type === 'click') expect(safeToClick(act.arg || c.target), `${c.id}: unsafe click`).toBe(true);
    }
  });

  it('every dialog opener the player uses exists', () => {
    for (const sel of Object.values(OPENERS) as string[]) {
      expect(indexHtml.includes(`id="${sel.slice(1)}"`), sel).toBe(true);
    }
  });
});

describe('platform overview (admin walkthrough)', () => {
  const overviewSource = JSON.parse(readFileSync(join(root, '..', 'docs', 'voiceover', 'overview', 'cues.json'), 'utf8'));
  const overviewPanel = JSON.parse(readFileSync(join(root, 'public', 'walkthrough', 'overview', 'cues.json'), 'utf8'));
  const cues = overviewSource.chapters.flatMap((ch: { cues: Array<Record<string, string>> }) => ch.cues);
  const appJs = readFileSync(join(root, 'public', 'app.js'), 'utf8');

  it('the panel copy matches docs/voiceover/overview/cues.json (run build-script.mjs overview)', () => {
    const strip = (d: typeof overviewSource) =>
      d.chapters.map((ch: { id: string; title: string; cues: Array<Record<string, string>> }) => ({
        id: ch.id,
        title: ch.title,
        cues: ch.cues.map(({ id, view, target, action, text }) => ({ id, view, target, action, text })),
      }));
    expect(strip(overviewPanel)).toEqual(strip(overviewSource));
  });

  it('stays short and points at real tabs and elements', () => {
    const words = cues.reduce((n: number, c: Record<string, string>) => n + c.text.trim().split(/\s+/).length, 0);
    expect(words / 150).toBeLessThan(3); // minutes
    const mainIds = new Set(allCues.map((c: Record<string, string>) => c.id));
    for (const c of cues) {
      expect(mainIds.has(c.id), `${c.id} clashes with the client walkthrough`).toBe(false);
      expect(indexHtml.includes(`id="view-${c.view}"`), `${c.id}: no tab ${c.view}`).toBe(true);
      for (const m of String(c.target).matchAll(/#([A-Za-z][\w-]*)/g)) {
        expect(indexHtml.includes(`id="${m[1]}"`), `${c.id}: #${m[1]} is not in index.html`).toBe(true);
      }
      for (const m of String(c.target).matchAll(/data-view="([\w-]+)"/g)) {
        expect(indexHtml.includes(`data-view="${m[1]}"`), `${c.id}: no menu link ${m[1]}`).toBe(true);
      }
      const act = parseAction(c.action);
      if (act.type === 'click') expect(safeToClick(act.arg || c.target), `${c.id}: unsafe click`).toBe(true);
    }
  });

  it('is offered only to owners and admins', () => {
    expect(indexHtml).toMatch(/<button[^>]*id="overviewStart"[^>]*data-admin[^>]*hidden/);
    expect(appJs).toContain("makeWalkthrough('/static/walkthrough/overview/')");
  });
});
