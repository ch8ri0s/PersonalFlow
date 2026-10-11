// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
import { describe, it, expect } from 'vitest';
import { linkedInDmaSetCadenceSchema } from '../../../src/electron/validation/integrationSchemas';

/**
 * Story 59.4 (AC1): the user-adjustable DMA pull cadence is bounded to
 * FR-AR51's 14-30 day range — and to whole days — at the IPC Zod boundary.
 * The scheduler re-sanitizes on read (defense in depth), but the boundary is
 * where an out-of-range request must be rejected.
 */
describe('linkedInDmaSetCadenceSchema', () => {
  it.each([[14], [21], [30]])('accepts %d days (in range)', (cadenceDays) => {
    const result = linkedInDmaSetCadenceSchema.safeParse({
      cadence_days: cadenceDays,
    });
    expect(result.success).toBe(true);
  });

  it.each([
    ['below the 14-day floor', 13],
    ['above the 30-day ceiling', 31],
    ['a fractional day count', 21.5],
  ])('rejects %s (%d)', (_label, cadenceDays) => {
    const result = linkedInDmaSetCadenceSchema.safeParse({
      cadence_days: cadenceDays,
    });
    expect(result.success).toBe(false);
  });

  it('rejects a payload with an unknown extra key (strict object)', () => {
    const result = linkedInDmaSetCadenceSchema.safeParse({
      cadence_days: 21,
      extra: true,
    });
    expect(result.success).toBe(false);
  });
});
