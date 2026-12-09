// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * Story 5.13 / 91.1: the per-scan Gmail LLM fallback over the generation
 * port's `classifySender`.
 */
import { describe, it, expect, vi } from 'vitest';

vi.mock('../../../../../src/utils/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
  logError: vi.fn(),
}));

import {
  buildLlmFallback,
  type LlmFallbackState,
} from '../../../../../src/plugins/gmail/services/GmailScanLlmFallback';
import type { ScanProgress } from '../../../../../src/plugins/gmail/services/GmailScanService.types';

function setup(classifySender: ReturnType<typeof vi.fn>) {
  const state: LlmFallbackState = { callsMade: 0, capWarned: false };
  const progress = { llm_calls_made: 0 } as ScanProgress;
  const fallback = buildLlmFallback({
    classifier: { classifySender },
    state,
    getScanProgress: () => progress,
  });
  return { fallback, state, progress };
}

describe('buildLlmFallback', () => {
  it('returns the port classification and counts the call', async () => {
    const classifySender = vi
      .fn()
      .mockResolvedValue({ classification: 'mailing_list', confidence: 0.9 });
    const { fallback, state, progress } = setup(classifySender);

    const result = await fallback({ email: 'news@example.com' });

    expect(result).toEqual({ classification: 'mailing_list', confidence: 0.9 });
    expect(classifySender).toHaveBeenCalledWith({ email: 'news@example.com' });
    expect(state.callsMade).toBe(1);
    expect(progress.llm_calls_made).toBe(1);
  });

  it('a throwing classifier degrades to business_contact/0 and still counts the call', async () => {
    const classifySender = vi.fn().mockRejectedValue(new Error('boom'));
    const { fallback, state } = setup(classifySender);

    const result = await fallback({ email: 'someone@example.com' });

    expect(result).toEqual({
      classification: 'business_contact',
      confidence: 0,
    });
    expect(state.callsMade).toBe(1);
  });
});
