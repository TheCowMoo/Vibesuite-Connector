import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const appDir = join(__dirname, '..', '..');
const panelDir = join(appDir, 'panel');
const BANNER =
  '/* GENERATED FILE. Edit the files in app/panel/ and run `npm run build:panel`; changes made here are overwritten. */\n';

/*
 * public/app.js is built from app/panel/*.js. If someone edits one and not the other, the browser
 * would run code that is not what the source says. This is the same join scripts/build-panel.mjs
 * performs.
 */
describe('panel bundle', () => {
  const parts = readdirSync(panelDir)
    .filter((name) => /^\d+-.+\.js$/.test(name))
    .sort();

  it('public/app.js matches the files in panel/', () => {
    const built = BANNER + parts.map((name) => readFileSync(join(panelDir, name), 'utf8')).join('');
    const shipped = readFileSync(join(appDir, 'public', 'app.js'), 'utf8');
    expect(
      shipped === built,
      'public/app.js is out of date: edit app/panel/*.js, then run `npm run build:panel` and commit both',
    ).toBe(true);
  });

  it('keeps every part small enough to read in one sitting', () => {
    for (const name of parts) {
      const lines = readFileSync(join(panelDir, name), 'utf8').split('\n').length;
      expect(lines, `${name} has grown to ${lines} lines; split it`).toBeLessThanOrEqual(1500);
    }
  });

  it('numbers the parts without gaps or repeats, so the join order is never ambiguous', () => {
    const numbers = parts.map((name) => Number(name.split('-')[0]));
    expect(numbers).toEqual(numbers.map((_, i) => i + 1));
  });
});
