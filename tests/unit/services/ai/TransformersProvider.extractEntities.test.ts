// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 51.3 (AC2) provider-boundary contract for TransformersProvider
 * .extractEntities (src/services/ai/TransformersProvider.ts:80-107). The
 * Entity[] signature is kept (callers treat [] as "nothing found"), but a typed
 * extraction FAILURE must be logged at warn — it is NOT a genuine empty result.
 * A genuinely empty extraction (success + []) must pass through SILENTLY, or the
 * warn becomes noise and the distinction the story adds is meaningless.
 *
 * Drives the REAL provider with its internal TransformersService mocked so the
 * ServiceResult can be steered exactly, and a mocked logger to observe the warn.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';

const hoisted = vi.hoisted(() => ({
  extractEntitiesWithLLM: vi.fn(),
  warn: vi.fn(),
}));

vi.mock('../../../../src/services/kg/TransformersService', () => ({
  TransformersService: class {
    initialize = vi.fn(async () => {});
    extractEntitiesWithLLM = hoisted.extractEntitiesWithLLM;
  },
}));

vi.mock('../../../../src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    warn: hoisted.warn,
    error: vi.fn(),
    debug: vi.fn(),
  },
  logError: vi.fn(),
}));

import { TransformersProvider } from '../../../../src/services/ai/TransformersProvider';
import type { IDatabaseAccess } from '../../../../src/types/IDatabaseAccess';
import { createMockDatabase } from '../../../helpers/mockDatabase';

describe('TransformersProvider.extractEntities — empty vs failure boundary (Story 51.3 AC2)', () => {
  let provider: TransformersProvider;

  beforeEach(async () => {
    hoisted.extractEntitiesWithLLM.mockReset();
    hoisted.warn.mockReset();
    provider = new TransformersProvider(
      createMockDatabase() as unknown as IDatabaseAccess
    );
    await provider.initialize();
  });

  it('warns (returns []) on a TYPED extraction failure — not a silent empty', async () => {
    hoisted.extractEntitiesWithLLM.mockResolvedValueOnce({
      success: false,
      error: 'entity_extraction_validation_failed',
    });

    const result = await provider.extractEntities('some text', ['Contact']);

    expect(result).toEqual([]);
    expect(hoisted.warn).toHaveBeenCalledTimes(1);
    const [message, meta] = hoisted.warn.mock.calls[0];
    expect(message).toContain('FAILED');
    expect(meta).toMatchObject({
      error: 'entity_extraction_validation_failed',
    });
  });

  it('does NOT warn on a genuine empty extraction (success + [])', async () => {
    hoisted.extractEntitiesWithLLM.mockResolvedValueOnce({
      success: true,
      data: [],
    });

    const result = await provider.extractEntities('lovely weather', ['Contact']);

    expect(result).toEqual([]);
    expect(hoisted.warn).not.toHaveBeenCalled();
  });
});
