import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('zod/v4', async () => {
  const actual = await vi.importActual('zod');
  return { ...actual, default: actual };
});

vi.mock('@modelcontextprotocol/sdk/server/mcp.js', () => ({
  McpServer: vi.fn(),
}));

import {
  registerProposeContact,
  toDiscoveredContact,
  AGENT_PROPOSAL_SOURCE,
} from '../../../../../../src/mcp/plugins/contacts/tools/proposeContact';
import type {
  ServiceContainer,
  ToolGate,
} from '../../../../../../src/mcp/types';

const allow_gate: ToolGate = {
  allows: () => true,
  check: async () => true,
};

const deny_gate: ToolGate = {
  allows: () => true,
  check: async () => false,
};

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
  let mock_server: any;
  let mock_services: any;
  let mock_pipeline: any;
  let load_pipeline: any;
  let tool_handler: any;

  function register(gate: ToolGate = allow_gate) {
    registerProposeContact(
      mock_server,
      mock_services as ServiceContainer,
      gate,
      load_pipeline
    );
  }

  beforeEach(() => {
    vi.clearAllMocks();

    mock_server = {
      registerTool: vi.fn((_name: string, _config: any, handler: any) => {
        tool_handler = handler;
      }),
    };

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
        findWithOptions: vi.fn().mockResolvedValue([
          { id: 'sug-1', payload: { email: 'ada@example.com' } },
        ]),
      },
    };
  });

  it('registers tool with name "propose-contact"', () => {
    register();
    expect(mock_server.registerTool).toHaveBeenCalledWith(
      'propose-contact',
      expect.objectContaining({
        title: 'Propose Contact',
        description: expect.stringContaining('never creates the contact'),
      }),
      expect.any(Function)
    );
  });

  it('queues a suggestion through the pipeline and returns its id', async () => {
    register();
    const result = await tool_handler({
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
    expect(mock_services.aiSuggestionRepository.findWithOptions).toHaveBeenCalledWith(
      expect.objectContaining({
        status: 'pending',
        suggestionType: 'contact',
        sourceContext: AGENT_PROPOSAL_SOURCE,
      })
    );
    const data = JSON.parse(result.content[0].text);
    expect(data.status).toBe('proposed');
    expect(data.suggestion_id).toBe('sug-1');
  });

  it('loads the pipeline once and reuses it across calls', async () => {
    register();
    await tool_handler({ email: 'a@example.com' });
    await tool_handler({ email: 'b@example.com' });
    expect(load_pipeline).toHaveBeenCalledTimes(1);
  });

  it('returns already_contact when the email is on an existing contact', async () => {
    mock_services.searchService.search.mockResolvedValue({
      success: true,
      data: [
        {
          entity: {
            id: 'c-1',
            type: 'Contact',
            properties: {
              first_name: 'Ada',
              last_name: 'Lovelace',
              emails: [{ address: 'ADA@example.com' }],
            },
          },
        },
      ],
    });
    register();
    const result = await tool_handler({ email: 'ada@example.com' });

    const data = JSON.parse(result.content[0].text);
    expect(data.status).toBe('already_contact');
    expect(data.contact.id).toBe('c-1');
    expect(data.message).toContain('record-interaction');
    expect(mock_pipeline.processDiscoveredContacts).not.toHaveBeenCalled();
  });

  it('does not treat a search hit on a different address as existing', async () => {
    mock_services.searchService.search.mockResolvedValue({
      success: true,
      data: [
        {
          entity: {
            id: 'c-2',
            type: 'Contact',
            properties: { emails: [{ address: 'other@example.com' }] },
          },
        },
      ],
    });
    register();
    const result = await tool_handler({ email: 'ada@example.com' });

    expect(JSON.parse(result.content[0].text).status).toBe('proposed');
  });

  it('reports already_pending_or_dismissed when the pipeline dedups it', async () => {
    mock_pipeline.processDiscoveredContacts.mockResolvedValue(
      pipelineResult({ duplicates_skipped: 1 })
    );
    register();
    const result = await tool_handler({ email: 'ada@example.com' });

    const data = JSON.parse(result.content[0].text);
    expect(data.status).toBe('already_pending_or_dismissed');
    expect(mock_services.aiSuggestionRepository.findWithOptions).not.toHaveBeenCalled();
  });

  it('reports filtered_as_noise when the classifier rejects it', async () => {
    mock_pipeline.processDiscoveredContacts.mockResolvedValue(
      pipelineResult({ noise_filtered: 1 })
    );
    register();
    const result = await tool_handler({ email: 'noreply@example.com' });

    expect(JSON.parse(result.content[0].text).status).toBe('filtered_as_noise');
  });

  it('reports not_proposed when nothing was created for another reason', async () => {
    mock_pipeline.processDiscoveredContacts.mockResolvedValue(pipelineResult({}));
    register();
    const result = await tool_handler({ email: 'ada@example.com' });

    expect(JSON.parse(result.content[0].text).status).toBe('not_proposed');
  });

  it('still reports proposed when the id lookup fails', async () => {
    mock_services.aiSuggestionRepository.findWithOptions.mockRejectedValue(
      new Error('boom')
    );
    register();
    const result = await tool_handler({ email: 'ada@example.com' });

    const data = JSON.parse(result.content[0].text);
    expect(data.status).toBe('proposed');
    expect(data.suggestion_id).toBeNull();
  });

  it('surfaces a pipeline failure as a tool error', async () => {
    mock_pipeline.processDiscoveredContacts.mockResolvedValue({
      success: false,
      error: 'No discovered contacts available',
    });
    register();
    const result = await tool_handler({ email: 'ada@example.com' });

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain('No discovered contacts');
  });

  it('tolerates a failed search and proceeds to propose', async () => {
    mock_services.searchService.search.mockResolvedValue({ success: false });
    register();
    const result = await tool_handler({ email: 'ada@example.com' });

    expect(JSON.parse(result.content[0].text).status).toBe('proposed');
  });

  it('honours the write gate', async () => {
    register(deny_gate);
    const result = await tool_handler({ email: 'ada@example.com' });

    expect(result.isError).toBe(true);
    expect(mock_services.searchService.search).not.toHaveBeenCalled();
    expect(mock_pipeline.processDiscoveredContacts).not.toHaveBeenCalled();
  });

  it('returns error on exception', async () => {
    mock_services.searchService.search.mockRejectedValue(
      new Error('Connection lost')
    );
    register();
    const result = await tool_handler({ email: 'ada@example.com' });

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain('Connection lost');
  });
});
