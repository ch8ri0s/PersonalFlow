// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect, vi } from 'vitest';
import {
  LinkedInProfileEnricher,
  type AIProviderManagerLike,
} from '../../../../../../src/services/kg/intelligence/linkedin/LinkedInProfileEnricher';
import type { LinkedInProfileLLMExtractor } from '../../../../../../src/services/kg/intelligence/linkedin/LinkedInProfileLLMExtractor';

const RICH_JSON = JSON.stringify({
  first_name: 'Grace',
  last_name: 'Hopper',
  headline: 'Rear Admiral | Computer Scientist',
  current_company: 'US Navy',
  current_title: 'Rear Admiral',
  experiences: [
    { company: 'US Navy', title: 'Rear Admiral', is_current: true },
  ],
  skills: ['COBOL', 'Compilers'],
});

function fakeManager(opts: {
  available: boolean;
  provider?: string | null;
  chatResponse?: string;
  statusThrows?: boolean;
  canChat?: boolean;
  canChatThrows?: boolean;
}): AIProviderManagerLike & {
  chat: ReturnType<typeof vi.fn>;
  getStatus: ReturnType<typeof vi.fn>;
  canChat: ReturnType<typeof vi.fn>;
} {
  const chat = vi.fn(async () => opts.chatResponse ?? RICH_JSON);
  const getStatus = vi.fn(async () => {
    if (opts.statusThrows) throw new Error('status probe failed');
    return { available: opts.available, provider: opts.provider ?? 'ollama' };
  });
  const canChat = vi.fn(async () => {
    if (opts.canChatThrows) throw new Error('canChat probe failed');
    return opts.canChat ?? true;
  });
  return { chat, getStatus, canChat };
}

describe('LinkedInProfileEnricher', () => {
  it('returns provider_unavailable (and never calls the model) when no provider is available', async () => {
    const ai = fakeManager({ available: false });
    const enricher = new LinkedInProfileEnricher(ai);
    const res = await enricher.enrich({
      visibleText: 'Grace Hopper — US Navy',
    });
    expect(res.success).toBe(false);
    expect(res.error).toBe('provider_unavailable');
    expect(ai.chat).not.toHaveBeenCalled();
  });

  it('returns provider_unavailable when the status probe throws', async () => {
    const ai = fakeManager({ available: true, statusThrows: true });
    const enricher = new LinkedInProfileEnricher(ai);
    const res = await enricher.enrich({ visibleText: 'x' });
    expect(res.success).toBe(false);
    expect(res.error).toBe('provider_unavailable');
    expect(res.detail).toContain('status probe failed');
    expect(ai.chat).not.toHaveBeenCalled();
  });

  it('extracts a validated rich profile and reports the serving provider', async () => {
    const ai = fakeManager({ available: true, provider: 'ollama' });
    const enricher = new LinkedInProfileEnricher(ai);
    const res = await enricher.enrich({
      visibleText: 'Grace Hopper — Rear Admiral at US Navy',
    });
    expect(res.success).toBe(true);
    expect(res.provider).toBe('ollama');
    expect(res.data?.first_name).toBe('Grace');
    expect(res.data?.skills).toContain('COBOL');
    expect(ai.chat).toHaveBeenCalledOnce();
  });

  it('returns provider_unavailable (and never calls the model) when chat is not servable', async () => {
    const ai = fakeManager({ available: true, canChat: false });
    const enricher = new LinkedInProfileEnricher(ai);
    const res = await enricher.enrich({ visibleText: 'x' });
    expect(res.success).toBe(false);
    expect(res.error).toBe('provider_unavailable');
    expect(ai.chat).not.toHaveBeenCalled();
  });

  it('returns provider_unavailable when the canChat probe throws', async () => {
    const ai = fakeManager({ available: true, canChatThrows: true });
    const enricher = new LinkedInProfileEnricher(ai);
    const res = await enricher.enrich({ visibleText: 'x' });
    expect(res.success).toBe(false);
    expect(res.error).toBe('provider_unavailable');
    expect(res.detail).toContain('canChat probe failed');
    expect(ai.chat).not.toHaveBeenCalled();
  });

  it('surfaces the extractor failure code when the model returns no JSON', async () => {
    const ai = fakeManager({
      available: true,
      chatResponse: 'I cannot read this page.',
    });
    const enricher = new LinkedInProfileEnricher(ai);
    const res = await enricher.enrich({ visibleText: 'x' });
    expect(res.success).toBe(false);
    expect(res.error).toBe('no_json_in_response');
    expect(res.provider).toBe('ollama');
  });

  it('honours an injected extractor (composition seam)', async () => {
    const ai = fakeManager({ available: true });
    const fakeExtractor = {
      extractRichProfile: vi.fn(async () => ({
        success: true as const,
        data: undefined,
      })),
    };
    const enricher = new LinkedInProfileEnricher(
      ai,
      fakeExtractor as unknown as LinkedInProfileLLMExtractor
    );
    await enricher.enrich({ visibleText: 'x' });
    expect(fakeExtractor.extractRichProfile).toHaveBeenCalledOnce();
    // When an extractor is injected, the manager's chat is not adapted/used directly.
    expect(ai.chat).not.toHaveBeenCalled();
  });
});
