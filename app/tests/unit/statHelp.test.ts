import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const StatHelp = require('../../public/statHelp.js') as {
  helpFor: (label: string) => string | null;
  normalize: (label: string) => string;
};

describe('stat help glossary', () => {
  it('explains every column of the per-version table', () => {
    for (const label of ['Version', 'Sent', 'Yes', 'No', 'Maybe', 'No reply', 'Showed up', 'Replied', 'Said yes %', 'Failed %', 'Yes rate']) {
      expect(StatHelp.helpFor(label), label).toBeTruthy();
    }
  });

  it('gives the formula for each rate', () => {
    expect(StatHelp.helpFor('Replied')).toContain('(Yes + No + Maybe) ÷ Sent');
    expect(StatHelp.helpFor('Said yes %')).toContain('Yes ÷ Sent');
    expect(StatHelp.helpFor('Yes rate')).toContain('Yes ÷ (Yes + Maybe)');
    expect(StatHelp.helpFor('Failed %')).toContain('Failed ÷ (Sent + Failed)');
  });

  it('matches labels that carry numbers in brackets or after a dot', () => {
    expect(StatHelp.normalize('invited (4.5% replied)')).toBe('invited');
    expect(StatHelp.helpFor('said yes (0.6% of sent)')).toBe(StatHelp.helpFor('Yes'));
    expect(StatHelp.helpFor('yes rate (yes ÷ yes + maybe) · KPI >70% · On target')).toBe(StatHelp.helpFor('Yes rate'));
    expect(StatHelp.helpFor('checked of 1,200')).toBeTruthy();
    expect(StatHelp.helpFor('didn’t go through')).toBeTruthy();
  });

  it('leaves labels that need no explanation alone', () => {
    for (const label of ['Person', 'Campaign', 'Status', 'When', '']) {
      expect(StatHelp.helpFor(label), label).toBeNull();
    }
  });
});
