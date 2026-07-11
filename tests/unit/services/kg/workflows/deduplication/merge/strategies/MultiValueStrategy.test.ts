import { describe, it, expect } from 'vitest';
import { MultiValueStrategy } from '../../../../../../../../src/services/kg/workflows/deduplication/merge/strategies/MultiValueStrategy';
import type { FieldCandidate } from '../../../../../../../../src/services/kg/workflows/deduplication/merge/strategies/FieldStrategy.types';

function candidate(overrides: Partial<FieldCandidate> = {}): FieldCandidate {
  return {
    value: 'a@example.com',
    source: 'manual',
    observedAt: 1000,
    confidence: 1,
    ...overrides,
  };
}

describe('MultiValueStrategy', () => {
  const strategy = new MultiValueStrategy([
    'manual',
    'apple_contacts',
    'linkedin',
    'gmail',
  ]);

  it('single-source case: the only candidate survives as a runner-up, no winner', () => {
    const c = candidate();
    const outcome = strategy.merge([c]);

    expect(outcome.winner).toBeNull();
    expect(outcome.runners_up).toEqual([c]);
    expect(outcome.needs_manual).toBe(false);
  });

  it('missing-value/empty-array case: no candidates yields empty runners_up', () => {
    const outcome = strategy.merge([]);
    expect(outcome.winner).toBeNull();
    expect(outcome.runners_up).toEqual([]);
  });

  it('two-source agreement case: identical (value, source) pairs are deduplicated', () => {
    const a = candidate({ source: 'gmail', value: 'x@example.com' });
    const b = candidate({ source: 'gmail', value: 'x@example.com' });

    const outcome = strategy.merge([a, b]);

    expect(outcome.runners_up).toHaveLength(1);
  });

  it('union demotes but never drops: all distinct values survive, ordered by priority then recency', () => {
    const gmail = candidate({
      source: 'gmail',
      value: 'gmail@example.com',
      observedAt: 1,
    });
    const linkedin = candidate({
      source: 'linkedin',
      value: 'linkedin@example.com',
      observedAt: 1,
    });
    const manual = candidate({
      source: 'manual',
      value: 'manual@example.com',
      observedAt: 1,
    });

    const outcome = strategy.merge([gmail, linkedin, manual]);

    expect(outcome.winner).toBeNull();
    expect(outcome.runners_up).toHaveLength(3);
    expect(outcome.runners_up.map((c) => c.value)).toEqual([
      'manual@example.com',
      'linkedin@example.com',
      'gmail@example.com',
    ]);
  });

  it('keeps distinct values from the same source (dedup key includes value)', () => {
    const a = candidate({ source: 'gmail', value: 'one@example.com' });
    const b = candidate({ source: 'gmail', value: 'two@example.com' });

    const outcome = strategy.merge([a, b]);

    expect(outcome.runners_up).toHaveLength(2);
  });

  it('same value from two different sources counts as two distinct entries', () => {
    const a = candidate({ source: 'gmail', value: 'shared@example.com' });
    const b = candidate({ source: 'linkedin', value: 'shared@example.com' });

    const outcome = strategy.merge([a, b]);

    expect(outcome.runners_up).toHaveLength(2);
  });
});
