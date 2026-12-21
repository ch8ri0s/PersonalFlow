/**
 * DeduplicationConfig.survivorship Unit Tests (Story 52.5, Phase A)
 *
 * Verifies the additive `survivorship` config block: defaults, merge
 * behavior, and validation.
 */

import { describe, it, expect } from 'vitest';
import {
  DEFAULT_DEDUP_CONFIG,
  validateDeduplicationConfig,
  mergeWithDefaults,
} from '../../../../../../../src/services/kg/workflows/deduplication/config';

describe('DeduplicationConfig.survivorship', () => {
  it('defaults sourcePriority to manual > apple_contacts > outlook > linkedin > gmail > unknown', () => {
    expect(DEFAULT_DEDUP_CONFIG.survivorship?.sourcePriority).toEqual([
      'manual',
      'apple_contacts',
      'outlook',
      'linkedin',
      'gmail',
      'unknown',
    ]);
  });

  it('is valid by default', () => {
    const errors = validateDeduplicationConfig(DEFAULT_DEDUP_CONFIG);
    expect(errors).toHaveLength(0);
  });

  it('rejects an empty sourcePriority', () => {
    const config = mergeWithDefaults({
      survivorship: { sourcePriority: [] },
    });
    const errors = validateDeduplicationConfig(config);
    expect(errors).toContain('survivorship.sourcePriority must not be empty');
  });

  it('mergeWithDefaults({}) leaves survivorship untouched', () => {
    const config = mergeWithDefaults({});
    expect(config.survivorship).toEqual(DEFAULT_DEDUP_CONFIG.survivorship);
  });

  it('allows overriding sourcePriority order (AC6: config re-decides winners)', () => {
    const config = mergeWithDefaults({
      survivorship: {
        sourcePriority: ['gmail', 'manual', 'linkedin', 'apple_contacts'],
      },
    });
    expect(config.survivorship?.sourcePriority).toEqual([
      'gmail',
      'manual',
      'linkedin',
      'apple_contacts',
    ]);
  });

  it('supports an optional per-field strategy override map', () => {
    const config = mergeWithDefaults({
      survivorship: {
        sourcePriority: DEFAULT_DEDUP_CONFIG.survivorship!.sourcePriority,
        fieldStrategies: { tags: 'manual' },
      },
    });
    expect(config.survivorship?.fieldStrategies).toEqual({ tags: 'manual' });
  });
});
