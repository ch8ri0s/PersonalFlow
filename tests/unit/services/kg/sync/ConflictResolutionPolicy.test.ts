// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 53.2, AC3/AC8 -- ConflictResolutionPolicy.resolve() is a pure,
 * per-connector lookup defaulting to 'review'. No wall-clock branch exists.
 */
import { describe, it, expect } from 'vitest';
import {
  resolve,
  DEFAULT_CONFLICT_RESOLUTION_POLICY,
} from '../../../../../src/services/kg/sync/ConflictResolutionPolicy';

describe('ConflictResolutionPolicy.resolve (AC3)', () => {
  it('defaults to review when no policy is configured for the source', () => {
    expect(resolve({ source: 'apple:default' }, {})).toBe('review');
    expect(DEFAULT_CONFLICT_RESOLUTION_POLICY).toBe('review');
  });

  it('returns the configured policy for a known source', () => {
    const config = { 'apple:default': 'prefer_local' as const };
    expect(resolve({ source: 'apple:default' }, config)).toBe('prefer_local');
  });

  it('is scoped per source -- an unconfigured source still defaults to review', () => {
    const config = { 'apple:default': 'prefer_remote' as const };
    expect(resolve({ source: 'outlook:default' }, config)).toBe('review');
  });

  it('is a pure function -- same inputs always produce the same output', () => {
    const config = { 'gmail:default': 'prefer_remote' as const };
    const a = resolve({ source: 'gmail:default' }, config);
    const b = resolve({ source: 'gmail:default' }, config);
    expect(a).toBe(b);
  });
});
