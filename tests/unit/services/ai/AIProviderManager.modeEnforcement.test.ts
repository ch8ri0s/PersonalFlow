// SPDX-License-Identifier: EUPL-1.2
/**
 * AIProviderManager — Layer 2 mode enforcement tests.
 *
 * Covers the hard invariant that:
 * - embeddings, entity extraction, and duplicate detection ALWAYS run on
 *   the Transformers.js provider regardless of active mode;
 * - `chat` strictly honors the active provider when `mode` is set
 *   (no silent cross-mode fallback);
 * - `mode='ollama'` with Ollama unavailable throws and does NOT silently
 *   fall back to Transformers.js for chat.
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import type { Mock } from 'vitest';
import { AIProviderManager } from '../../../../src/services/ai/AIProviderManager';
import type { IDatabaseAccess } from '../../../../src/types/IDatabaseAccess';
import type { AIProvider } from '../../../../src/services/ai/types';

function createMockProvider(name: string, available: boolean): AIProvider {
  return {
    name,
    isAvailable: vi.fn().mockResolvedValue(available),
    initialize: vi.fn().mockResolvedValue(undefined),
    generateEmbedding: vi.fn().mockResolvedValue([0.1, 0.2, 0.3]),
    extractEntities: vi.fn().mockResolvedValue([]),
    analyzeForDuplication: vi
      .fn()
      .mockResolvedValue({ isDuplicate: false, confidence: 0 }),
    getModelInfo: vi.fn().mockResolvedValue({
      name,
      embeddingModel: 'mock-embedding',
      available,
    }),
    chat: vi.fn().mockResolvedValue('chat response from ' + name),
    cleanup: vi.fn().mockResolvedValue(undefined),
  };
}

describe('AIProviderManager mode enforcement (Layer 2)', () => {
  let mockDb: IDatabaseAccess;
  let transformers: AIProvider;
  let ollama: AIProvider;

  beforeEach(() => {
    mockDb = {} as IDatabaseAccess;
    transformers = createMockProvider('transformers', true);
    ollama = createMockProvider('ollama', true);
  });

  function makeManager(
    mode: 'local' | 'cloud' | 'ollama',
    ollamaAvailable = true
  ): AIProviderManager {
    ollama = createMockProvider('ollama', ollamaAvailable);
    const manager = new AIProviderManager(mockDb, { mode });
    (manager as any).providers.set('transformers', transformers);
    (manager as any).providers.set('ollama', ollama);
    (manager as any).activeProviderName =
      mode === 'ollama' && ollamaAvailable ? 'ollama' : 'transformers';
    (manager as any).isInitialized = true;
    return manager;
  }

  describe('embedding invariant', () => {
    it('mode=local routes embeddings to transformers', async () => {
      const mgr = makeManager('local');
      await mgr.generateEmbedding('hello');
      expect(transformers.generateEmbedding).toHaveBeenCalledWith('hello');
      expect(ollama.generateEmbedding).not.toHaveBeenCalled();
    });

    it('mode=cloud still routes embeddings to transformers (privacy invariant)', async () => {
      const mgr = makeManager('cloud');
      await mgr.generateEmbedding('hello');
      expect(transformers.generateEmbedding).toHaveBeenCalledWith('hello');
      expect(ollama.generateEmbedding).not.toHaveBeenCalled();
    });

    it('mode=ollama still routes embeddings to transformers (privacy invariant)', async () => {
      const mgr = makeManager('ollama');
      await mgr.generateEmbedding('hello');
      expect(transformers.generateEmbedding).toHaveBeenCalledWith('hello');
      expect(ollama.generateEmbedding).not.toHaveBeenCalled();
    });
  });

  describe('entity extraction invariant', () => {
    it('mode=cloud still routes extractEntities to transformers', async () => {
      const mgr = makeManager('cloud');
      await mgr.extractEntities('text', ['Contact']);
      expect(transformers.extractEntities).toHaveBeenCalled();
      expect(ollama.extractEntities).not.toHaveBeenCalled();
    });

    it('mode=ollama still routes extractEntities to transformers', async () => {
      const mgr = makeManager('ollama');
      await mgr.extractEntities('text', ['Contact']);
      expect(transformers.extractEntities).toHaveBeenCalled();
      expect(ollama.extractEntities).not.toHaveBeenCalled();
    });
  });

  describe('duplicate detection invariant', () => {
    it('mode=cloud still routes analyzeForDuplication to transformers', async () => {
      const mgr = makeManager('cloud');
      await mgr.analyzeForDuplication('a', 'b');
      expect(transformers.analyzeForDuplication).toHaveBeenCalled();
      expect(ollama.analyzeForDuplication).not.toHaveBeenCalled();
    });
  });

  describe('chat routing', () => {
    it('mode=ollama routes chat to ollama when active', async () => {
      const mgr = makeManager('ollama');
      const result = await mgr.chat([{ role: 'user', content: 'hi' }]);
      expect(ollama.chat).toHaveBeenCalled();
      expect(result).toContain('ollama');
    });

    it('mode=ollama chat does NOT silently fall back when ollama throws', async () => {
      const mgr = makeManager('ollama');
      (ollama.chat as Mock).mockRejectedValueOnce(new Error('ollama down'));
      await expect(mgr.chat([{ role: 'user', content: 'hi' }])).rejects.toThrow(
        'ollama down'
      );
      expect(transformers.chat).not.toHaveBeenCalled();
    });
  });
});
