import { describe, it, expect } from 'vitest';
import { SingleValueStrategy } from '../../../../../../../../src/services/kg/workflows/deduplication/merge/strategies/SingleValueStrategy';
import type { FieldCandidate } from '../../../../../../../../src/services/kg/workflows/deduplication/merge/strategies/FieldStrategy.types';

function candidate(overrides: Partial<FieldCandidate> = {}): FieldCandidate {
  return {
    value: 'value',
    source: 'manual',
    observedAt: 1000,
    confidence: 1,
    ...overrides,
  };
}

describe('SingleValueStrategy', () => {
  const strategy = new SingleValueStrategy([
    'manual',
    'apple_contacts',
    'linkedin',
    'gmail',
  ]);

  it('single-source case: the only candidate wins', () => {
    const c = candidate({ source: 'gmail' });
    const outcome = strategy.merge([c]);

    expect(outcome.winner).toBe(c);
    expect(outcome.runners_up).toEqual([]);
    expect(outcome.needs_manual).toBe(false);
  });

  it('missing-value/empty-array case: no candidates yields no winner', () => {
    const outcome = strategy.merge([]);
    expect(outcome.winner).toBeNull();
    expect(outcome.runners_up).toEqual([]);
    expect(outcome.needs_manual).toBe(false);
  });

  it('two-source agreement case: higher-priority source still wins deterministically', () => {
    const manual = candidate({ source: 'manual', value: 'same' });
    const gmail = candidate({ source: 'gmail', value: 'same' });
    const outcome = strategy.merge([gmail, manual]);

    expect(outcome.winner).toBe(manual);
    expect(outcome.runners_up).toEqual([gmail]);
  });

  it('applies source-priority order: manual > apple > linkedin > gmail', () => {
    const gmail = candidate({ source: 'gmail', observedAt: 5000 });
    const linkedin = candidate({ source: 'linkedin', observedAt: 1 });
    const apple = candidate({ source: 'apple_contacts', observedAt: 1 });
    const manual = candidate({ source: 'manual', observedAt: 1 });

    const outcome = strategy.merge([gmail, linkedin, apple, manual]);

    expect(outcome.winner).toBe(manual);
    expect(outcome.runners_up).toEqual([apple, linkedin, gmail]);
  });

  it('two-source conflict case: within the same priority tier, newer observedAt wins', () => {
    const older = candidate({
      source: 'linkedin',
      observedAt: 1000,
      value: 'old',
    });
    const newer = candidate({
      source: 'linkedin',
      observedAt: 2000,
      value: 'new',
    });

    const outcome = strategy.merge([older, newer]);

    expect(outcome.winner).toBe(newer);
    expect(outcome.runners_up).toEqual([older]);
  });

  it('falls back to completeness when priority and recency tie', () => {
    const empty = candidate({ source: 'gmail', observedAt: 1000, value: '' });
    const full = candidate({
      source: 'gmail',
      observedAt: 1000,
      value: 'filled',
    });

    const outcome = strategy.merge([empty, full]);

    expect(outcome.winner).toBe(full);
  });

  it('a pinned candidate wins outright regardless of priority or recency', () => {
    const manual = candidate({
      source: 'manual',
      observedAt: 9999,
      value: 'manual-value',
    });
    const pinned = candidate({
      source: 'gmail',
      observedAt: 1,
      value: 'pinned-value',
      pinned: true,
    });

    const outcome = strategy.merge([manual, pinned]);

    expect(outcome.winner).toBe(pinned);
    expect(outcome.runners_up).toEqual([manual]);
    expect(outcome.needs_manual).toBe(false);
  });

  it('unknown sources are treated as lowest priority', () => {
    const known = candidate({ source: 'gmail' as FieldCandidate['source'] });
    const unknown = candidate({ source: 'csv' as FieldCandidate['source'] });

    const outcome = strategy.merge([unknown, known]);

    expect(outcome.winner).toBe(known);
  });
});
