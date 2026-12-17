import { describe, expect, it } from 'vitest';
import { replaceRetiredModel } from '../../src/domain/aiModels';

describe('replaceRetiredModel', () => {
  it('swaps names the provider has already switched off', () => {
    expect(replaceRetiredModel('claude-3-5-sonnet-latest')).toBe('claude-sonnet-5-5');
    expect(replaceRetiredModel('gemini-1.5-flash')).toBe('gemini-3.8-flash');
  });

  it('leaves a model alone until the day it stops working', () => {
    expect(replaceRetiredModel('gpt-4o-mini', new Date('2027-01-13T23:59:59Z'))).toBe('gpt-4o-mini');
    expect(replaceRetiredModel('gpt-4o-mini', new Date('2027-01-14T00:00:00Z'))).toBe('gpt-6-luna');
  });

  it('never touches a name it does not know', () => {
    expect(replaceRetiredModel('claude-sonnet-5-5')).toBe('claude-sonnet-5-5');
    expect(replaceRetiredModel('my-fine-tune')).toBe('my-fine-tune');
    expect(replaceRetiredModel('')).toBe('');
  });
});
