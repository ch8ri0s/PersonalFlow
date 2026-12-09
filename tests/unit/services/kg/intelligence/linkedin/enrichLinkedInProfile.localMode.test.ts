// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 51.2 (AC3/AC7), rebased on Story 91.1 (AD-29: Ollama is the only
 * generation backend).
 *
 * `IntelligenceServiceFacade.enrichLinkedInProfile` drives the REAL
 * facade → LinkedInProfileEnricher → AIProviderManager.chat() →
 * OllamaProvider chain against a stubbed global fetch (an in-memory
 * Ollama). With Ollama up it returns a schema-valid `LinkedInRichProfile`;
 * with Ollama down it returns a typed `provider_unavailable` and never
 * reroutes to the bundled model.
 *
 * Reuses Story 51.1's golden LinkedIn-text fixture (li-basic) as input.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const hoisted = vi.hoisted(() => ({
  generateChat: vi.fn(),
}));

vi.mock('../../../../../../src/services/kg/TransformersService', () => ({
  TransformersService: class {
    initialize = vi.fn(async () => {});
    cleanup = vi.fn(async () => {});
    generateEmbedding = vi.fn();
    generateChat = hoisted.generateChat;
  },
}));

vi.mock('../../../../../../src/utils/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
  logError: vi.fn(),
}));

import { AIProviderManager } from '../../../../../../src/services/ai/AIProviderManager';
import { IntelligenceServiceFacade } from '../../../../../../src/services/kg/IntelligenceServiceFacade';
import { OLLAMA_NUM_CTX } from '../../../../../../src/services/ai/ollamaConfig';
import type { IDatabaseAccess } from '../../../../../../src/types/IDatabaseAccess';
import { createMockDatabase } from '../../../../../helpers/mockDatabase';
import { createMachineIndependentStatus } from '../../../../../helpers/fakeLocalAIStatus';
import {
  installOllamaFetchStub,
  type OllamaFetchStub,
} from '../../../../../helpers/ollamaFetchStub';

vi.unmock('fs');

const FIXTURES = path.resolve(
  __dirname,
  '../../../../../../eval/prompts/fixtures/linkedin-text/profiles.json'
);

describe('enrichLinkedInProfile over the Ollama port (Story 51.2 / 91.1)', () => {
  let facade: IntelligenceServiceFacade;
  let manager: AIProviderManager;
  let stub: OllamaFetchStub;
  let richProfileReply: string;
  let fixture: {
    id: string;
    visible_text: string;
    profile_url: string;
    expected: Record<string, string>;
  };

  async function makeFacade(): Promise<void> {
    const db = createMockDatabase() as unknown as IDatabaseAccess;
    manager = new AIProviderManager(
      db,
      { preferredProvider: 'auto' },
      undefined,
      // Real status read against the stubbed Ollama (Story 91.2).
      createMachineIndependentStatus()
    );
    await manager.initialize();
    manager.stopPeriodicRetry();
    // initialize() starts the first status read in the background; wait for
    // it so the status reflects the stub's mode at facade creation.
    await manager.getLocalAIStatus();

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
  }

  beforeEach(() => {
    const fixtures = JSON.parse(fs.readFileSync(FIXTURES, 'utf8'));
    fixture = fixtures.find((f: { id: string }) => f.id === 'li-basic');
    expect(fixture).toBeDefined();

    // The model emits the rich-profile JSON the extractor's system prompt
    // demands, derived from the golden fixture.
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
    stub = installOllamaFetchStub({ kind: 'reply', content: richProfileReply });
  });

  afterEach(async () => {
    await manager?.cleanup();
    stub.restore();
    vi.clearAllMocks();
  });

  it('returns a schema-valid rich profile from Ollama', async () => {
    await makeFacade();
    const result = await facade.enrichLinkedInProfile({
      visibleText: fixture.visible_text,
      profileUrl: fixture.profile_url,
    });

    expect(result.error).toBeUndefined();
    expect(result.success).toBe(true);
    expect(result.provider).toBe('ollama');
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

  it('preserves role separation (AC2) and sends the pinned request contract', async () => {
    await makeFacade();
    await facade.enrichLinkedInProfile({
      visibleText: fixture.visible_text,
      profileUrl: fixture.profile_url,
    });

    const body = stub.chatCalls()[0].body!;
    expect(body.messages[0].role).toBe('system');
    expect(body.messages[0].content).toContain('snake_case');
    expect(body.messages[1].role).toBe('user');
    expect(body.messages[1].content).toContain(fixture.profile_url);
    expect(body.think).toBe(false);
    expect(body.options.num_ctx).toBe(OLLAMA_NUM_CTX);
  });

  it('returns provider_unavailable when Ollama is down — no reroute to the bundled model (AC7)', async () => {
    stub.setMode({ kind: 'down' });
    await makeFacade();

    const result = await facade.enrichLinkedInProfile({
      visibleText: fixture.visible_text,
    });

    expect(result.success).toBe(false);
    expect(result.error).toBe('provider_unavailable');
    expect(stub.chatCalls()).toHaveLength(0);
    expect(hoisted.generateChat).not.toHaveBeenCalled();
  });

  it('returns llm_call_failed when the chat call itself fails', async () => {
    await makeFacade(); // probe succeeds while Ollama is up
    stub.setMode({ kind: 'status', status: 500, error: 'generation failed' });

    const result = await facade.enrichLinkedInProfile({
      visibleText: fixture.visible_text,
    });

    expect(result.success).toBe(false);
    expect(result.error).toBe('llm_call_failed');
    expect(hoisted.generateChat).not.toHaveBeenCalled();
  });

  describe('truncation-aware retry budget (DW-10)', () => {
    it('retries a truncated reply with num_predict 1024 and returns the profile', async () => {
      // First reply: the budget ran out mid-object (no closing brace).
      stub.setMode({
        kind: 'replies',
        contents: [
          richProfileReply.slice(0, richProfileReply.indexOf('"skills"')),
          richProfileReply,
        ],
      });
      await makeFacade();

      const result = await facade.enrichLinkedInProfile({
        visibleText: fixture.visible_text,
        profileUrl: fixture.profile_url,
      });

      expect(result.success).toBe(true);
      expect(result.data).toMatchObject({
        first_name: fixture.expected.first_name,
        current_company: fixture.expected.current_company,
      });
      const chats = stub.chatCalls();
      expect(chats).toHaveLength(2);
      // First call: the shipped chat budget; retry: raised budget.
      expect(chats[0].body!.options.num_predict).toBe(512);
      expect(chats[1].body!.options.num_predict).toBe(1024);
    });

    it('does not raise the budget on the retry of a schema-only failure', async () => {
      stub.setMode({
        kind: 'replies',
        contents: [
          JSON.stringify({ experiences: [{ title: 'No company' }] }),
          richProfileReply,
        ],
      });
      await makeFacade();

      const result = await facade.enrichLinkedInProfile({
        visibleText: fixture.visible_text,
      });

      expect(result.success).toBe(true);
      const chats = stub.chatCalls();
      expect(chats).toHaveLength(2);
      expect(chats[0].body!.options.num_predict).toBe(512);
      expect(chats[1].body!.options.num_predict).toBe(512);
    });
  });
});
