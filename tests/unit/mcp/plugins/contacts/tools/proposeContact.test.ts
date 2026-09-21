import { describe, it, expect, vi, beforeEach } from 'vitest';

import {
  registerProposeContact,
  toDiscoveredContact,
  AGENT_PROPOSAL_SOURCE,
} from '../../../../../../src/mcp/plugins/contacts/tools/proposeContact';
import type { ToolGate } from '../../../../../../src/mcp/types';
import { allow_gate, deny_gate, captureTool } from '../mcpToolTestHelpers';

/** Pipeline outcome with every counter at zero unless overridden. */
function pipelineResult(
  data: Partial<{
    suggestions_created: number;
    duplicates_skipped: number;
    noise_filtered: number;
  }>
) {
  return {
    success: true,
    data: {
      total_discovered: 1,
      suggestions_created: 0,
      duplicates_skipped: 0,
      noise_filtered: 0,
      ...data,
    },
  };
}

/** A search hit whose Contact carries the given addresses. */
function contactHit(id: string, ...addresses: string[]) {
  return {
    success: true,
    data: [
      {
        entity: {
          id,
          type: 'Contact',
          properties: { emails: addresses.map((address) => ({ address })) },
        },
      },
    ],
  };
}

describe('toDiscoveredContact', () => {
  it('lowercases the email, defaults dates to now and counts to one', () => {
    const before = Date.now();
    const d = toDiscoveredContact({ email: 'Ada@Example.COM' });
    expect(d.email).toBe('ada@example.com');
    expect(d.occurrence_count).toBe(1);
    expect(d.from_count).toBe(0);
    expect(d.to_count).toBe(0);
    expect(d.company).toBeUndefined();
    expect(new Date(d.first_seen_at).getTime()).toBeGreaterThanOrEqual(before);
    expect(d.last_seen_at).toBe(d.first_seen_at);
  });

  it('carries counts, dates, name and a domain-derived company', () => {
    const d = toDiscoveredContact({
      email: 'ada@example.com',
      name: '  Ada Lovelace ',
      company_name: 'Example AG',
      first_seen_at: '2026-09-01T00:00:00Z',
      last_seen_at: '2026-09-20T00:00:00Z',
      received_count: 3,
      sent_count: 2,
    });
    expect(d.name).toBe('Ada Lovelace');
    expect(d.occurrence_count).toBe(5);
    expect(d.from_count).toBe(3);
    expect(d.to_count).toBe(2);
    expect(d.first_seen_at).toBe('2026-09-01T00:00:00Z');
    expect(d.company).toEqual({
      company_name: 'Example AG',
      domain: 'example.com',
      confidence: 0.5,
    });
  });
});

describe('propose-contact tool', () => {
  let mock_services: any;
  let mock_pipeline: any;
  let load_pipeline: any;

  /** Register with the given gate and propose one address. */
  async function propose(
    args: Record<string, unknown>,
    gate: ToolGate = allow_gate
  ) {
    const { handler } = captureTool(
      registerProposeContact,
      mock_services,
      gate,
      load_pipeline
    );
    const result = await handler(args);
    const body = result.isError ? null : JSON.parse(result.content[0].text);
    return { result, body };
  }

  beforeEach(() => {
    vi.clearAllMocks();
    mock_pipeline = {
      processDiscoveredContacts: vi
        .fn()
        .mockResolvedValue(pipelineResult({ suggestions_created: 1 })),
    };
    load_pipeline = vi.fn().mockResolvedValue(mock_pipeline);
    mock_services = {
      searchService: {
        search: vi.fn().mockResolvedValue({ success: true, data: [] }),
      },
      aiSuggestionRepository: {
        findWithOptions: vi
          .fn()
          .mockResolvedValue([
            { id: 'sug-1', payload: { email: 'ada@example.com' } },
          ]),
      },
    };
  });

  it('registers tool with name "propose-contact"', () => {
    const { server } = captureTool(
      registerProposeContact,
      mock_services,
      allow_gate,
      load_pipeline
    );
    expect(server.registerTool).toHaveBeenCalledWith(
      'propose-contact',
      expect.objectContaining({
        title: 'Propose Contact',
        description: expect.stringContaining('never creates the contact'),
      }),
      expect.any(Function)
    );
  });

  it('queues a suggestion through the pipeline and returns its id', async () => {
    const { result, body } = await propose({
      email: 'Ada@example.com',
      name: 'Ada Lovelace',
      received_count: 2,
      sent_count: 1,
    });

    expect(result).not.toHaveProperty('isError');
    expect(mock_pipeline.processDiscoveredContacts).toHaveBeenCalledWith(
      [
        expect.objectContaining({
          email: 'ada@example.com',
          name: 'Ada Lovelace',
          occurrence_count: 3,
        }),
      ],
      mock_services.aiSuggestionRepository,
      AGENT_PROPOSAL_SOURCE
    );
    expect(
      mock_services.aiSuggestionRepository.findWithOptions
    ).toHaveBeenCalledWith(
      expect.objectContaining({
        status: 'pending',
        suggestionType: 'contact',
        sourceContext: AGENT_PROPOSAL_SOURCE,
      })
    );
    expect(body.status).toBe('proposed');
    expect(body.suggestion_id).toBe('sug-1');
  });

  it('loads the pipeline once and reuses it across calls', async () => {
    const { handler } = captureTool(
      registerProposeContact,
      mock_services,
      allow_gate,
      load_pipeline
    );
    await handler({ email: 'a@example.com' });
    await handler({ email: 'b@example.com' });
    expect(load_pipeline).toHaveBeenCalledTimes(1);
  });

  it('returns already_contact when the email is on an existing contact', async () => {
    mock_services.searchService.search.mockResolvedValue(
      contactHit('c-1', 'ADA@example.com')
    );
    const { body } = await propose({ email: 'ada@example.com' });

    expect(body.status).toBe('already_contact');
    expect(body.contact.id).toBe('c-1');
    expect(body.message).toContain('record-interaction');
    expect(mock_pipeline.processDiscoveredContacts).not.toHaveBeenCalled();
  });

  it('does not treat a search hit on a different address as existing', async () => {
    mock_services.searchService.search.mockResolvedValue(
      contactHit('c-2', 'other@example.com')
    );
    const { body } = await propose({ email: 'ada@example.com' });

    expect(body.status).toBe('proposed');
  });

  it('reports already_pending_or_dismissed when the pipeline dedups it', async () => {
    mock_pipeline.processDiscoveredContacts.mockResolvedValue(
      pipelineResult({ duplicates_skipped: 1 })
    );
    const { body } = await propose({ email: 'ada@example.com' });

    expect(body.status).toBe('already_pending_or_dismissed');
    expect(
      mock_services.aiSuggestionRepository.findWithOptions
    ).not.toHaveBeenCalled();
  });

  it('reports filtered_as_noise when the classifier rejects it', async () => {
    mock_pipeline.processDiscoveredContacts.mockResolvedValue(
      pipelineResult({ noise_filtered: 1 })
    );
    const { body } = await propose({ email: 'noreply@example.com' });

    expect(body.status).toBe('filtered_as_noise');
  });

  it('reports not_proposed when nothing was created for another reason', async () => {
    mock_pipeline.processDiscoveredContacts.mockResolvedValue(
      pipelineResult({})
    );
    const { body } = await propose({ email: 'ada@example.com' });

    expect(body.status).toBe('not_proposed');
  });

  it('still reports proposed when the id lookup fails', async () => {
    mock_services.aiSuggestionRepository.findWithOptions.mockRejectedValue(
      new Error('boom')
    );
    const { body } = await propose({ email: 'ada@example.com' });

    expect(body.status).toBe('proposed');
    expect(body.suggestion_id).toBeNull();
  });

  it('surfaces a pipeline failure as a tool error', async () => {
    mock_pipeline.processDiscoveredContacts.mockResolvedValue({
      success: false,
      error: 'No discovered contacts available',
    });
    const { result } = await propose({ email: 'ada@example.com' });

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain('No discovered contacts');
  });

  it('tolerates a failed search and proceeds to propose', async () => {
    mock_services.searchService.search.mockResolvedValue({ success: false });
    const { body } = await propose({ email: 'ada@example.com' });

    expect(body.status).toBe('proposed');
  });

  it('honours the write gate', async () => {
    const { result } = await propose({ email: 'ada@example.com' }, deny_gate);

    expect(result.isError).toBe(true);
    expect(mock_services.searchService.search).not.toHaveBeenCalled();
    expect(mock_pipeline.processDiscoveredContacts).not.toHaveBeenCalled();
  });

  it('returns error on exception', async () => {
    mock_services.searchService.search.mockRejectedValue(
      new Error('Connection lost')
    );
    const { result } = await propose({ email: 'ada@example.com' });

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain('Connection lost');
  });
});
