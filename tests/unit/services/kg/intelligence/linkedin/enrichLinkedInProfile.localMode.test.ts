// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 51.2 (AC3/AC7) — the UU-1 kill shot.
 *
 * With `ai.mode='local'` and NO Ollama, `IntelligenceServiceFacade.
 * enrichLinkedInProfile` must return a schema-valid `LinkedInRichProfile`
 * — not `provider_unavailable`, not `llm_call_failed`. Drives the REAL
 * facade → LinkedInProfileEnricher → AIProviderManager.chat() →
 * TransformersProvider → TransformersFacade → TextGenerationService chain
 * with only the HF pipeline mocked (faithful stub returning a Gemma-style
 * JSON reply; native-module-free per testing rules).
 *
 * Reuses Story 51.1's golden LinkedIn-text fixture (li-basic) as input.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { AIProviderManager } from '../../../../../../src/services/ai/AIProviderManager';
import { TransformersProvider } from '../../../../../../src/services/ai/TransformersProvider';
import { IntelligenceServiceFacade } from '../../../../../../src/services/kg/IntelligenceServiceFacade';
import type { IDatabaseAccess } from '../../../../../../src/types/IDatabaseAccess';
import { createMockDatabase } from '../../../../../helpers/mockDatabase';

vi.mock('@huggingface/transformers', () => ({
  pipeline: vi.fn(),
  env: { cacheDir: '', allowLocalModels: false },
}));

vi.mock('../../../../../../src/utils/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
  logError: vi.fn(),
}));

const FIXTURES = path.resolve(
  __dirname,
  '../../../../../../eval/prompts/fixtures/linkedin-text/profiles.json'
);

describe('enrichLinkedInProfile in local mode (Story 51.2, AC3)', () => {
  let facade: IntelligenceServiceFacade;
  let mockTextPipeline: ReturnType<typeof vi.fn>;
  let richProfileReply: string;
  let fixture: {
    id: string;
    visible_text: string;
    profile_url: string;
    expected: Record<string, string>;
  };

  beforeEach(async () => {
    const fixtures = JSON.parse(fs.readFileSync(FIXTURES, 'utf8'));
    fixture = fixtures.find((f: { id: string }) => f.id === 'li-basic');
    expect(fixture).toBeDefined();

    mockTextPipeline = vi.fn();
    const { pipeline } = await import('@huggingface/transformers');
    (pipeline as any).mockImplementation((task: string) =>
      task === 'text-generation'
        ? Promise.resolve(mockTextPipeline)
        : Promise.resolve(vi.fn())
    );

    // Faithful Gemma-style reply: the model emits the rich-profile JSON the
    // extractor's system prompt demands, derived from the golden fixture.
    richProfileReply = JSON.stringify({
      first_name: fixture.expected.first_name,
      last_name: fixture.expected.last_name,
      headline: 'Head of Partnerships at Stripe',
      current_company: fixture.expected.current_company,
      current_title: fixture.expected.current_title,
      experiences: [
        {
          company: fixture.expected.current_company,
          title: fixture.expected.current_title,
          start_date: 'Jan 2023',
          is_current: true,
        },
      ],
      education: [],
      skills: [],
      emails: [],
      phones: [],
    });
    mockTextPipeline.mockResolvedValue([
      { generated_text: [{ role: 'assistant', content: richProfileReply }] },
    ]);

    const db = createMockDatabase() as unknown as IDatabaseAccess;

    // Real manager in strict local mode with ONLY the real transformers
    // provider registered — "no Ollama installed".
    const manager = new AIProviderManager(db, { mode: 'local' });
    const transformersProvider = new TransformersProvider(db);
    await transformersProvider.initialize();
    (manager as any).providers.clear();
    (manager as any).providers.set('transformers', transformersProvider);
    (manager as any).activeProviderName = 'transformers';
    (manager as any).isInitialized = true;

    facade = new IntelligenceServiceFacade(
      db,
      {} as any, // entityService — unused by enrichLinkedInProfile
      {} as any, // relationshipService — unused
      {} as any, // searchService — unused
      manager,
      undefined,
      undefined,
      undefined,
      undefined,
      { findById: vi.fn(), findAll: vi.fn() } as any // entityRepository stub
    );
  });

  it('returns a schema-valid rich profile — not provider_unavailable, not llm_call_failed', async () => {
    const result = await facade.enrichLinkedInProfile({
      visibleText: fixture.visible_text,
      profileUrl: fixture.profile_url,
    });

    expect(result.error).toBeUndefined();
    expect(result.success).toBe(true);
    expect(result.provider).toBe('transformers');
    expect(result.data).toMatchObject({
      first_name: fixture.expected.first_name,
      last_name: fixture.expected.last_name,
      current_company: fixture.expected.current_company,
      current_title: fixture.expected.current_title,
    });
    // Schema defaults materialized → arrays exist (Zod-validated shape)
    expect(Array.isArray(result.data?.experiences)).toBe(true);
    expect(result.data?.experiences[0]?.is_current).toBe(true);
  });

  it('preserves role separation end-to-end (AC2) — system turn reaches the pipeline', async () => {
    await facade.enrichLinkedInProfile({
      visibleText: fixture.visible_text,
      profileUrl: fixture.profile_url,
    });

    const [pipelineMessages] = mockTextPipeline.mock.calls[0];
    expect(pipelineMessages[0].role).toBe('system');
    expect(pipelineMessages[0].content).toContain('snake_case');
    expect(pipelineMessages[1].role).toBe('user');
    expect(pipelineMessages[1].content).toContain(fixture.profile_url);
  });

  it('does NOT reroute to any other provider (AC7 strict no-fallback)', async () => {
    mockTextPipeline.mockRejectedValue(new Error('generation failed'));

    const result = await facade.enrichLinkedInProfile({
      visibleText: fixture.visible_text,
    });

    // Typed failure from the local provider — never a silent reroute.
    expect(result.success).toBe(false);
    expect(result.error).toBe('llm_call_failed');
  });

  describe('truncation-aware retry budget (DW-10)', () => {
    const reply = (content: string) => [
      { generated_text: [{ role: 'assistant', content }] },
    ];

    it('retries a reply cut off by the 512 budget with max_new_tokens 1024 and returns the profile', async () => {
      // First reply: the budget ran out mid-object (no closing brace).
      mockTextPipeline.mockResolvedValueOnce(
        reply(richProfileReply.slice(0, richProfileReply.indexOf('"skills"')))
      );

      const result = await facade.enrichLinkedInProfile({
        visibleText: fixture.visible_text,
        profileUrl: fixture.profile_url,
      });

      expect(result.success).toBe(true);
      expect(result.data).toMatchObject({
        first_name: fixture.expected.first_name,
        current_company: fixture.expected.current_company,
      });
      expect(mockTextPipeline).toHaveBeenCalledTimes(2);
      expect(mockTextPipeline.mock.calls[0][1].max_new_tokens).toBe(512);
      expect(mockTextPipeline.mock.calls[1][1].max_new_tokens).toBe(1024);
    });

    it('keeps max_new_tokens 512 on the retry of a schema-only failure', async () => {
      mockTextPipeline.mockResolvedValueOnce(
        reply(JSON.stringify({ experiences: [{ title: 'No company' }] }))
      );

      const result = await facade.enrichLinkedInProfile({
        visibleText: fixture.visible_text,
      });

      expect(result.success).toBe(true);
      expect(mockTextPipeline).toHaveBeenCalledTimes(2);
      expect(mockTextPipeline.mock.calls[0][1].max_new_tokens).toBe(512);
      expect(mockTextPipeline.mock.calls[1][1].max_new_tokens).toBe(512);
    });
  });
});
