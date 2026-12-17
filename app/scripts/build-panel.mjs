#!/usr/bin/env node
/*
 * Builds public/app.js from the files in panel/.
 *
 * The panel is one script with one shared scope, which used to live in a single 12,000-line file.
 * It is now kept as one file per area in panel/ and joined here, in file-name order, with nothing
 * added between the pieces. The browser still loads the same single app.js, so nothing about how
 * the panel runs or is deployed has changed; the pieces are just easier to find, read and edit.
 *
 *   npm run build:panel   write public/app.js
 *   npm run check:panel   exit 1 if public/app.js is out of date (also checked by the unit tests)
 */
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const panelDir = join(root, 'panel');
const target = join(root, 'public', 'app.js');

export const BANNER =
  '/* GENERATED FILE. Edit the files in app/panel/ and run `npm run build:panel`; changes made here are overwritten. */\n';

export function buildPanel() {
  const parts = readdirSync(panelDir)
    .filter((name) => /^\d+-.+\.js$/.test(name))
    .sort();
  return BANNER + parts.map((name) => readFileSync(join(panelDir, name), 'utf8')).join('');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const built = buildPanel();
  if (process.argv.includes('--check')) {
    if (readFileSync(target, 'utf8') !== built) {
      console.error('public/app.js is out of date. Edit app/panel/*.js, then run: npm run build:panel');
      process.exit(1);
    }
    console.log('public/app.js is up to date');
  } else {
    writeFileSync(target, built);
    console.log(`wrote public/app.js (${built.length.toLocaleString()} characters)`);
  }
}
