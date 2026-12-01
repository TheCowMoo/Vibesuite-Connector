import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * The panel is split into small UMD modules in public/ (each exposes one global, e.g. FormatDate)
 * plus app.js. A module that app.js uses but index.html forgets to load, or loads after app.js,
 * breaks the page only in a browser — these checks catch it in CI instead.
 */
const publicDir = join(process.cwd(), 'public');
const indexHtml = readFileSync(join(publicDir, 'index.html'), 'utf8');
const appJs = readFileSync(join(publicDir, 'app.js'), 'utf8');

const scripts = [...indexHtml.matchAll(/<script src="\/static\/([^"]+)"><\/script>/g)].map((m) => m[1]);
const modules = readdirSync(publicDir)
  .filter((f) => f.endsWith('.js') && f !== 'app.js')
  .map((file) => {
    const src = readFileSync(join(publicDir, file), 'utf8');
    const global = src.match(/root\.([A-Za-z]+) = factory\(\)/)?.[1];
    return { file, global };
  });

describe('panel modules', () => {
  it('every module declares the UMD global it exposes', () => {
    for (const m of modules) expect(m.global, `${m.file} has no root.X = factory()`).toBeTruthy();
  });

  it('loads every module app.js uses, before app.js', () => {
    const appIndex = scripts.indexOf('app.js');
    expect(appIndex).toBeGreaterThan(-1);
    for (const m of modules) {
      if (!new RegExp(`\\b${m.global}\\.`).test(appJs)) continue;
      const at = scripts.indexOf(m.file);
      expect(at, `${m.file} (${m.global}) is used by app.js but not loaded by index.html`).toBeGreaterThan(-1);
      expect(at, `${m.file} must load before app.js`).toBeLessThan(appIndex);
    }
  });

  it('every script tag points at a real file', () => {
    const files = new Set(readdirSync(publicDir));
    for (const s of scripts) expect(files.has(s), `index.html loads missing /static/${s}`).toBe(true);
  });
});
