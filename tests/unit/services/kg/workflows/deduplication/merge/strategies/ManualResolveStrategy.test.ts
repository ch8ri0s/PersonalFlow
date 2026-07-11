import { describe, it, expect } from 'vitest';
import { ManualResolveStrategy } from '../../../../../../../../src/services/kg/workflows/deduplication/merge/strategies/ManualResolveStrategy';
import type { FieldCandidate } from '../../../../../../../../src/services/kg/workflows/deduplication/merge/strategies/FieldStrategy.types';

function candidate(overrides: Partial<FieldCandidate> = {}): FieldCandidate {
  return {
    value: 'bio text',
    source: 'manual',
    observedAt: 1000,
    confidence: 1,
    ...overrides,
  };
}

describe('ManualResolveStrategy', () => {
  const strategy = new ManualResolveStrategy([
    'manual',
    'apple_contacts',
    'linkedin',
    'gmail',
  ]);

  it('single-source case: the only candidate wins, no manual resolution needed', () => {
    const c = candidate();
    const outcome = strategy.merge([c]);

    expect(outcome.winner).toBe(c);
    expect(outcome.needs_manual).toBe(false);
  });

  it('missing-value/empty-array case: no candidates yields no winner and no manual flag', () => {
    const outcome = strategy.merge([]);
    expect(outcome.winner).toBeNull();
    expect(outcome.runners_up).toEqual([]);
    expect(outcome.needs_manual).toBe(false);
  });

  it('two-source agreement case: identical values resolve without manual intervention', () => {
    const a = candidate({ source: 'linkedin', value: 'same bio' });
    const b = candidate({ source: 'gmail', value: 'same bio' });

    const outcome = strategy.merge([a, b]);

    expect(outcome.needs_manual).toBe(false);
    expect(outcome.winner?.value).toBe('same bio');
  });

  it('two-source conflict case: differing values require manual resolution', () => {
    const a = candidate({ source: 'linkedin', value: 'bio A' });
    const b = candidate({ source: 'gmail', value: 'bio B' });

    const outcome = strategy.merge([a, b]);

    expect(outcome.needs_manual).toBe(true);
    expect(outcome.winner).toBeNull();
    expect(outcome.runners_up).toHaveLength(2);
  });

  it('a pinned candidate short-circuits to a winner even when others disagree', () => {
    const a = candidate({ source: 'linkedin', value: 'bio A' });
    const pinned = candidate({
      source: 'manual',
      value: 'pinned bio',
      pinned: true,
    });

    const outcome = strategy.merge([a, pinned]);

    expect(outcome.needs_manual).toBe(false);
    expect(outcome.winner).toBe(pinned);
  });

  it('N-candidate agreement (3+) resolves without manual intervention', () => {
    const a = candidate({ source: 'manual', value: 'agreed' });
    const b = candidate({ source: 'linkedin', value: 'agreed' });
    const c = candidate({ source: 'gmail', value: 'agreed' });

    const outcome = strategy.merge([a, b, c]);

    expect(outcome.needs_manual).toBe(false);
    expect(outcome.winner?.value).toBe('agreed');
  });
});
