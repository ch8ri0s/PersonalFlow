// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * Story 5.13 / 91.1: the per-scan Gmail LLM fallback over the generation
 * port's `classifySender`.
 *
 * Story 91.11 (AD-29): the not-ready case drives the REAL AIProviderManager
 * with its one status read reporting a state other than `ready`.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';

vi.mock('../../../../../src/services/kg/TransformersService', () => ({
  TransformersService: class {
    initialize = vi.fn(async () => {});
    cleanup = vi.fn(async () => {});
    generateEmbedding = vi.fn();
    generateChat = vi.fn();
  },
}));

vi.mock('../../../../../src/utils/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
  logError: vi.fn(),
}));

import {
  buildLlmFallback,
  type LlmFallbackState,
  type SenderClassifierPort,
} from '../../../../../src/plugins/gmail/services/GmailScanLlmFallback';
import type { ScanProgress } from '../../../../../src/plugins/gmail/services/GmailScanService.types';
import { AIProviderManager } from '../../../../../src/services/ai/AIProviderManager';
import type { IDatabaseAccess } from '../../../../../src/types/IDatabaseAccess';
import type { SettingsService } from '../../../../../src/services/kg/SettingsService';
import {
  installOllamaFetchStub,
  type OllamaFetchStub,
} from '../../../../helpers/ollamaFetchStub';

function setup(classifySender: SenderClassifierPort['classifySender']) {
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

  describe('local AI not ready (AD-29, Story 91.11)', () => {
    let stub: OllamaFetchStub | undefined;
    let manager: AIProviderManager | undefined;

    afterEach(async () => {
      await manager?.cleanup();
      stub?.restore();
      manager = undefined;
      stub = undefined;
    });

    it.each([
      'os_unsupported',
      'not_installed',
      'not_running',
      'ollama_outdated',
      'model_missing',
      'other_model_available',
      'below_memory_floor',
    ])(
      '%s: the real port classifies business_contact/0 without calling Ollama',
      async (state) => {
        // Ollama would answer: only the status read keeps the port closed.
        stub = installOllamaFetchStub({
          kind: 'reply',
          content: 'mailing_list',
        });
        const statusReader = {
          getStatus: vi.fn(async () => ({ state })),
          getCachedStatus: vi.fn(() => null),
          invalidate: vi.fn(),
          onChange: vi.fn(() => () => undefined),
          start: vi.fn(),
          stop: vi.fn(),
        };
        manager = new AIProviderManager(
          {} as IDatabaseAccess,
          { preferredProvider: 'auto' },
          {
            getSetting: vi.fn(async () => ({ success: true, data: null })),
          } as unknown as SettingsService,
          statusReader as never
        );
        await manager.initialize();
        manager.stopPeriodicRetry();
        // initialize() already read the status: count only the call's read.
        statusReader.getStatus.mockClear();

        const scanState: LlmFallbackState = { callsMade: 0, capWarned: false };
        const progress = { llm_calls_made: 0 } as ScanProgress;
        const fallback = buildLlmFallback({
          classifier: manager,
          state: scanState,
          getScanProgress: () => progress,
        });

        const result = await fallback({ email: 'news@example.com' });

        expect(result).toEqual({
          classification: 'business_contact',
          confidence: 0,
        });
        expect(statusReader.getStatus).toHaveBeenCalled();
        expect(stub.chatCalls()).toHaveLength(0);
        expect(scanState.callsMade).toBe(1);
        expect(progress.llm_calls_made).toBe(1);
      }
    );
  });
});
