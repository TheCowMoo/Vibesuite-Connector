import { describe, it, expect } from 'vitest';
import {
  assignVariants,
  campaignVariants,
  capVariantGroups,
  groupEmailsByVariant,
  mirrorPrimaryVariant,
  variantRank,
} from '../../src/domain/campaignVariants';
import { CopyVariantSchema, CopyVariantsSchema, type CopyVariant } from '../../src/domain/campaign';

const variants: CopyVariant[] = [
  { id: 'A', summary: 'First', description: 'A description' },
  { id: 'B', summary: 'Second' },
  { id: 'C', summary: 'Third' },
  { id: 'D', summary: 'Fourth' },
];

const manyVariants: CopyVariant[] = [
  ...variants,
  { id: 'E', summary: 'Fifth' },
  { id: 'F', summary: 'Sixth' },
  { id: 'Z', summary: 'Twenty-sixth' },
  { id: 'AA', summary: 'Twenty-seventh' },
];

describe('variantRank', () => {
  it('orders A, B, … Z, AA, AB like a spreadsheet', () => {
    expect(variantRank('A')).toBe(1);
    expect(variantRank('Z')).toBe(26);
    expect(variantRank('AA')).toBe(27);
    expect(variantRank('AB')).toBe(28);
    expect([...manyVariants].sort((a, b) => variantRank(a.id) - variantRank(b.id)).map((v) => v.id))
      .toEqual(['A', 'B', 'C', 'D', 'E', 'F', 'Z', 'AA']);
  });
});

describe('campaignVariants', () => {
  it('falls back to the event copy as variant A', () => {
    expect(campaignVariants({ event: { summary: 'Webinar', description: 'Join us' } })).toEqual([
      { id: 'A', summary: 'Webinar', description: 'Join us' },
    ]);
  });

  it('returns variants in calendar order, not insertion order', () => {
    const camp = { event: { summary: 'base' }, copyVariants: [variants[3], variants[1], variants[0]] };
    expect(campaignVariants(camp).map((v) => v.id)).toEqual(['A', 'B', 'D']);
  });

  it('keeps every variant when there are more than four', () => {
    const camp = { event: { summary: 'base' }, copyVariants: [...manyVariants].reverse() };
    expect(campaignVariants(camp).map((v) => v.id)).toEqual(['A', 'B', 'C', 'D', 'E', 'F', 'Z', 'AA']);
  });

  it('preserves a variant registration link', () => {
    const camp = {
      event: { summary: 'base' },
      copyVariants: [
        { id: 'B', summary: 'Second', registrationUrl: 'https://zoom.us/webinar/register/WN_b' },
        { id: 'A', summary: 'First' },
      ],
    };
    expect(campaignVariants(camp).map((v) => v.registrationUrl)).toEqual([
      undefined,
      'https://zoom.us/webinar/register/WN_b',
    ]);
  });
});

describe('assignVariants', () => {
  it('round-robins every email exactly once', () => {
    const emails = Array.from({ length: 8 }, (_, i) => `p${i}@x.com`);
    const assigned = assignVariants(emails, variants);
    expect(Object.keys(assigned)).toHaveLength(8);
    expect(Object.values(assigned)).toEqual(['A', 'B', 'C', 'D', 'A', 'B', 'C', 'D']);
  });

  it('gives an even split when the audience does not divide by the variant count', () => {
    const assigned = assignVariants(['a@x.com', 'b@x.com', 'c@x.com'], variants);
    expect(Object.values(assigned)).toEqual(['A', 'B', 'C']);
  });

  it('assigns everyone to A when there is only the implicit variant', () => {
    const assigned = assignVariants(['A@X.com'], campaignVariants({ event: { summary: 'One' } }));
    expect(assigned).toEqual({ 'a@x.com': 'A' });
  });
});

describe('groupEmailsByVariant', () => {
  it('groups in queue order and fills a missing assignment from the fallback', () => {
    const grouped = groupEmailsByVariant(
      ['a@x.com', 'b@x.com', 'c@x.com'],
      { 'a@x.com': 'B', 'b@x.com': 'B' },
      'A',
      variants,
    );
    expect(grouped.get('A')).toEqual(['c@x.com']);
    expect(grouped.get('B')).toEqual(['a@x.com', 'b@x.com']);
    expect(grouped.get('C')).toEqual([]);
  });

  it('falls back when the stored variant is no longer active', () => {
    const grouped = groupEmailsByVariant(['a@x.com'], { 'a@x.com': 'D' }, 'A', [variants[0], variants[1]]);
    expect(grouped.get('A')).toEqual(['a@x.com']);
  });
});

describe('mirrorPrimaryVariant', () => {
  it('copies variant A into the legacy event fields', () => {
    const camp = { event: { summary: 'old', description: 'old desc' }, copyVariants: variants };
    expect(mirrorPrimaryVariant(camp).event).toEqual({ summary: 'First', description: 'A description' });
  });

  it('leaves a single-copy campaign untouched', () => {
    const camp = { event: { summary: 'only' } };
    expect(mirrorPrimaryVariant(camp)).toBe(camp);
  });
});

describe('CopyVariantsSchema', () => {
  it('accepts A plus alternates', () => {
    expect(CopyVariantsSchema.safeParse([variants[0], variants[1]]).success).toBe(true);
  });

  it('accepts more than four variants', () => {
    expect(CopyVariantsSchema.safeParse(manyVariants).success).toBe(true);
  });

  it('requires variant A as the base', () => {
    expect(CopyVariantsSchema.safeParse([variants[1], variants[2]]).success).toBe(false);
  });

  it('rejects duplicate ids', () => {
    expect(CopyVariantsSchema.safeParse([variants[0], variants[0]]).success).toBe(false);
  });

  it('rejects ids that are not letters', () => {
    expect(CopyVariantsSchema.safeParse([variants[0], { id: '1', summary: 'Numeric' }]).success).toBe(false);
  });

  it('accepts an optional http(s) registration link per variant', () => {
    const parsed = CopyVariantSchema.parse({
      id: 'B',
      summary: 'Second',
      registrationUrl: '  https://zoom.us/webinar/register/WN_b  ',
    });
    expect(parsed.registrationUrl).toBe('https://zoom.us/webinar/register/WN_b');
  });

  it('treats a blank registration link as absent', () => {
    expect(
      CopyVariantSchema.parse({ id: 'B', summary: 'Second', registrationUrl: '   ' }).registrationUrl,
    ).toBeUndefined();
    expect(CopyVariantSchema.parse({ id: 'B', summary: 'Second' }).registrationUrl).toBeUndefined();
  });

  it('rejects a registration link without http(s)', () => {
    expect(
      CopyVariantSchema.safeParse({ id: 'B', summary: 'Second', registrationUrl: 'zoom.us/register' }).success,
    ).toBe(false);
    expect(
      CopyVariantSchema.safeParse({ id: 'B', summary: 'Second', registrationUrl: 'javascript:alert(1)' }).success,
    ).toBe(false);
  });
});

describe('capVariantGroups', () => {
  it('gives every variant its own limit instead of splitting one total', () => {
    const groups = new Map([
      ['A', ['a1@x.com', 'a2@x.com', 'a3@x.com']],
      ['B', ['b1@x.com', 'b2@x.com']],
    ]);
    const out = capVariantGroups(groups, 2);
    expect(out.selected.get('A')).toEqual(['a1@x.com', 'a2@x.com']);
    expect(out.selected.get('B')).toEqual(['b1@x.com', 'b2@x.com']);
    expect(out.excess).toEqual(['a3@x.com']);
  });

  it('keeps an empty variant empty and handles a limit above the group size', () => {
    const groups = new Map([
      ['A', ['a1@x.com']],
      ['B', [] as string[]],
    ]);
    const out = capVariantGroups(groups, 300);
    expect(out.selected.get('A')).toEqual(['a1@x.com']);
    expect(out.selected.get('B')).toEqual([]);
    expect(out.excess).toEqual([]);
  });
});
