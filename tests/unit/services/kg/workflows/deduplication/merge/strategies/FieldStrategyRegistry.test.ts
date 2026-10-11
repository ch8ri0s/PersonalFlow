import { describe, it, expect } from 'vitest';
import { FieldStrategyRegistry } from '../../../../../../../../src/services/kg/workflows/deduplication/merge/strategies/FieldStrategyRegistry';
import { SingleValueStrategy } from '../../../../../../../../src/services/kg/workflows/deduplication/merge/strategies/SingleValueStrategy';
import { MultiValueStrategy } from '../../../../../../../../src/services/kg/workflows/deduplication/merge/strategies/MultiValueStrategy';
import { ManualResolveStrategy } from '../../../../../../../../src/services/kg/workflows/deduplication/merge/strategies/ManualResolveStrategy';

function makeRegistry(
  overrides?: Record<string, 'single' | 'multi' | 'manual'>
) {
  const single = new SingleValueStrategy();
  const multi = new MultiValueStrategy();
  const manual = new ManualResolveStrategy();
  return {
    registry: new FieldStrategyRegistry({ single, multi, manual }, overrides),
    single,
    multi,
    manual,
  };
}

describe('FieldStrategyRegistry', () => {
  it('resolves known single-value fields to SingleValueStrategy', () => {
    const { registry, single } = makeRegistry();
    for (const field of [
      'first_name',
      'last_name',
      'company',
      'title',
      'job_title',
      'birthday',
      'linkedin_url',
      'email',
      'phone',
    ]) {
      expect(registry.resolve(field)).toBe(single);
    }
  });

  it('resolves known multi-value fields to MultiValueStrategy', () => {
    const { registry, multi } = makeRegistry();
    for (const field of ['emails', 'phones', 'tags']) {
      expect(registry.resolve(field)).toBe(multi);
    }
  });

  it('resolves known manual fields to ManualResolveStrategy', () => {
    const { registry, manual } = makeRegistry();
    for (const field of ['bio', 'notes']) {
      expect(registry.resolve(field)).toBe(manual);
    }
  });

  it('defaults unknown fields to SingleValueStrategy', () => {
    const { registry, single } = makeRegistry();
    expect(registry.resolve('some_unmapped_field')).toBe(single);
  });

  it('an override map redirects a field to a different strategy (AC6, config-driven)', () => {
    const { registry, manual } = makeRegistry({ tags: 'manual' });
    expect(registry.resolve('tags')).toBe(manual);
  });
});
