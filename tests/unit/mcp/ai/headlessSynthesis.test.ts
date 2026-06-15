import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// The AI SDK is lazy-imported inside synthesize(); hoist the mocks so they exist
// before the dynamic import resolves.
const { generateText, createOllama } = vi.hoisted(() => ({
  generateText: vi.fn(),
  createOllama: vi.fn(),
}));

vi.mock('ai', () => ({ generateText }));
vi.mock('ai-sdk-ollama', () => ({ createOllama }));

import { HeadlessSynthesisProvider } from '../../../../src/mcp/ai/headlessSynthesis';

describe('HeadlessSynthesisProvider', () => {
  const origFetch = global.fetch;
  const origEnv = { ...process.env };

  beforeEach(() => {
    vi.clearAllMocks();
    delete process.env.PERSONALFLOW_OLLAMA_URL;
    delete process.env.OLLAMA_HOST;
    delete process.env.PERSONALFLOW_OLLAMA_MODEL;
  });

  afterEach(() => {
    global.fetch = origFetch;
    process.env = { ...origEnv };
  });

  describe('isAvailable', () => {
    it('returns true when Ollama responds ok', async () => {
      global.fetch = vi.fn().mockResolvedValue({ ok: true }) as any;
      const provider = new HeadlessSynthesisProvider();

      expect(await provider.isAvailable()).toBe(true);
      expect(global.fetch).toHaveBeenCalledWith(
        'http://localhost:11434/api/tags',
        expect.any(Object)
      );
    });

    it('returns false when Ollama responds not-ok', async () => {
      global.fetch = vi.fn().mockResolvedValue({ ok: false }) as any;
      expect(await new HeadlessSynthesisProvider().isAvailable()).toBe(false);
    });

    it('returns false (never throws) on network error', async () => {
      global.fetch = vi.fn().mockRejectedValue(new Error('ECONNREFUSED')) as any;
      expect(await new HeadlessSynthesisProvider().isAvailable()).toBe(false);
    });

    it('honors PERSONALFLOW_OLLAMA_URL', async () => {
      process.env.PERSONALFLOW_OLLAMA_URL = 'http://ollama.local:1234';
      global.fetch = vi.fn().mockResolvedValue({ ok: true }) as any;

      await new HeadlessSynthesisProvider().isAvailable();

      expect(global.fetch).toHaveBeenCalledWith(
        'http://ollama.local:1234/api/tags',
        expect.any(Object)
      );
    });
  });

  describe('synthesize', () => {
    it('calls Ollama via generateText and returns trimmed text', async () => {
      const modelFn = vi.fn((m: string) => ({ id: m }));
      createOllama.mockReturnValue(modelFn);
      generateText.mockResolvedValue({ text: '  Marie is at Acme.  ' });

      const provider = new HeadlessSynthesisProvider({
        ollamaUrl: 'http://x:1',
        model: 'mistral',
      });
      const answer = await provider.synthesize({
        question: 'who is at Acme?',
        sources: [{ entity_id: 'c-1', name: 'Marie', snippet: 'CTO at Acme' }],
      });

      expect(createOllama).toHaveBeenCalledWith({ baseURL: 'http://x:1/api' });
      expect(modelFn).toHaveBeenCalledWith('mistral');

      const callArg = generateText.mock.calls[0][0];
      expect(callArg.system).toMatch(/never invent/i);
      expect(callArg.prompt).toContain('who is at Acme?');
      expect(callArg.prompt).toContain('Marie');
      expect(answer).toBe('Marie is at Acme.');
    });

    it('propagates generation errors to the caller', async () => {
      createOllama.mockReturnValue(vi.fn(() => ({ id: 'llama3' })));
      generateText.mockRejectedValue(new Error('ollama 500'));

      const provider = new HeadlessSynthesisProvider();
      await expect(
        provider.synthesize({ question: 'q', sources: [] })
      ).rejects.toThrow('ollama 500');
    });
  });
});
