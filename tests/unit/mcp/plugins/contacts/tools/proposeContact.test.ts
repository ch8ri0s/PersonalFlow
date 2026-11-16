import { describe, it, expect, vi, beforeEach } from 'vitest';

import {
  toDiscoveredContact,
  corporateDomainFor,
  AGENT_PROPOSAL_SOURCE,
  createProposeContactHandler,
} from '../../../../../../src/mcp/plugins/contacts/tools/proposeContact';
import type { ToolGate } from '../../../../../../src/mcp/types';
import {
  allow_gate,
  deny_gate,
  captureTool,
  catalogRegistrar,
} from '../mcpToolTestHelpers';

/**
 * Registers this one tool through the real catalog path (Story 69.3), with
 * the pipeline loader injected into the handler factory.
 */
const registerProposeContact = (
  server: any,
  services: any,
  gate: ToolGate,
  loadPipeline: any
) =>
  catalogRegistrar('propose-contact', (s) =>
    createProposeContactHandler(s, loadPipeline)
  )(server, services, gate);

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

/**
 * Wire the canonical email-ownership chain the tool resolves through:
 * findByEmail → Email entity → reverse has_email → Contact.
 * `contactProperties` is the *stored* property bag of the owning Contact.
 */
function ownsEmail(
  services: any,
  contactId: string,
  contactProperties: Record<string, unknown>
) {
  services.searchService.findByEmail.mockResolvedValue({
    success: true,
    data: [{ id: 'email-1', type: 'Email', properties: { address: 'x' } }],
  });
  services.relationshipService.queryRelations.mockResolvedValue({
    success: true,
    data: [
      {
        id: 'r-1',
        from_entity_id: contactId,
        to_entity_id: 'email-1',
        relation_type: 'has_email',
      },
    ],
  });
  services.entityService.getEntity.mockResolvedValue({
    success: true,
    data: { id: contactId, type: 'Contact', properties: contactProperties },
  });
}

describe('corporateDomainFor', () => {
  it('keeps a corporate domain', () => {
    expect(corporateDomainFor('ada@example.com')).toBe('example.com');
  });

  it('drops a public-provider domain so approval cannot stamp a Company with it', () => {
    expect(corporateDomainFor('ada@gmail.com')).toBe('');
    expect(corporateDomainFor('ada@yahoo.com')).toBe('');
  });
});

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

  it('keeps the stated company but not a freemail domain', () => {
    const d = toDiscoveredContact({
      email: 'ada@gmail.com',
      company_name: 'Example AG',
    });
    // The in-app scan drops company extraction entirely for public providers;
    // approval builds the Company from { name, domain }, so a 'gmail.com'
    // domain would enter the graph looking corporate.
    expect(d.company).toEqual({
      company_name: 'Example AG',
      domain: '',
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
        // Nobody owns the address unless a test says otherwise.
        findByEmail: vi.fn().mockResolvedValue({ success: true, data: [] }),
      },
      relationshipService: {
        queryRelations: vi.fn().mockResolvedValue({ success: true, data: [] }),
      },
      entityService: {
        getEntity: vi.fn().mockResolvedValue({ success: false, data: null }),
      },
      aiSuggestionRepository: {
        // The suggestion exists only once the pipeline has created it: the
        // dedup pre-check (before) finds nothing, the id echo (after) finds
        // the new row. Keyed on that ordering rather than on the query's
        // shape, so a test that changes the query still discriminates.
        findWithOptions: vi.fn(async () =>
          mock_pipeline.processDiscoveredContacts.mock.calls.length > 0
            ? [{ id: 'sug-1', payload: { email: 'ada@example.com' } }]
            : []
        ),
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
    expect(body.status).toBe('proposed');
    expect(body.suggestion_id).toBe('sug-1');
  });

  it('looks up the freshly created suggestion newest-first, not by confidence', async () => {
    await propose({ email: 'ada@example.com' });

    expect(
      mock_services.aiSuggestionRepository.findWithOptions
    ).toHaveBeenCalledWith(
      expect.objectContaining({
        status: 'pending',
        suggestionType: 'contact',
        sourceContext: AGENT_PROPOSAL_SOURCE,
        orderBy: 'created_at',
        orderDirection: 'DESC',
        limit: 50,
      })
    );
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

  it('retries the pipeline load after a transient failure', async () => {
    // A cached rejection would leave the tool permanently dead for the life of
    // the server process.
    load_pipeline = vi
      .fn()
      .mockRejectedValueOnce(new Error('electron-log unavailable'))
      .mockResolvedValue(mock_pipeline);
    const { handler } = captureTool(
      registerProposeContact,
      mock_services,
      allow_gate,
      load_pipeline
    );

    const first = await handler({ email: 'ada@example.com' });
    expect(first.isError).toBe(true);
    expect(first.content[0].text).toContain('electron-log unavailable');

    const second = await handler({ email: 'ada@example.com' });
    expect(second).not.toHaveProperty('isError');
    expect(JSON.parse(second.content[0].text).status).toBe('proposed');
    expect(load_pipeline).toHaveBeenCalledTimes(2);
  });

  it('returns already_contact for a suggestion-derived contact (singular properties.email)', async () => {
    // The shape a contact has after the user approves one of THIS tool's own
    // proposals: ContactSuggestionPipeline writes payload.email, and approval
    // passes that payload straight into createEntity. No emails[] array.
    ownsEmail(mock_services, 'c-approved', {
      email: 'ada@example.com',
      first_name: 'Ada',
      last_name: 'Lovelace',
    });

    const { body } = await propose({ email: 'ada@example.com' });

    expect(body.status).toBe('already_contact');
    expect(body.contact.id).toBe('c-approved');
    expect(mock_pipeline.processDiscoveredContacts).not.toHaveBeenCalled();
  });

  it('returns already_contact for an add-contact contact (plural properties.emails)', async () => {
    ownsEmail(mock_services, 'c-1', {
      emails: [{ address: 'ADA@example.com' }],
      first_name: 'Ada',
    });

    const { body } = await propose({ email: 'ada@example.com' });

    expect(body.status).toBe('already_contact');
    expect(body.contact.id).toBe('c-1');
    expect(body.message).toContain('record-interaction');
    expect(mock_pipeline.processDiscoveredContacts).not.toHaveBeenCalled();
  });

  it('still reports already_contact when the owning contact cannot be hydrated', async () => {
    ownsEmail(mock_services, 'c-2', {});
    mock_services.entityService.getEntity.mockResolvedValue({
      success: false,
      data: null,
    });

    const { body } = await propose({ email: 'ada@example.com' });

    expect(body.status).toBe('already_contact');
    expect(body.contact.id).toBe('c-2');
    expect(mock_pipeline.processDiscoveredContacts).not.toHaveBeenCalled();
  });

  it('proposes when no contact owns the address', async () => {
    const { body } = await propose({ email: 'ada@example.com' });

    expect(mock_services.searchService.findByEmail).toHaveBeenCalledWith(
      'ada@example.com'
    );
    expect(body.status).toBe('proposed');
  });

  it('does not re-propose an address the in-app Gmail scan already queued', async () => {
    // The pipeline's own pending dedup is scoped to sourceContext, so a
    // gmail_scan card would not stop an mcp-agent proposal without this check.
    mock_services.aiSuggestionRepository.findWithOptions.mockImplementation(
      async (opts: any) =>
        opts.sourceContext
          ? []
          : [{ id: 'sug-gmail', payload: { email: 'ada@example.com' } }]
    );

    const { body } = await propose({ email: 'ada@example.com' });

    expect(body.status).toBe('already_pending_or_dismissed');
    expect(body.suggestion_id).toBe('sug-gmail');
    expect(mock_pipeline.processDiscoveredContacts).not.toHaveBeenCalled();
    expect(
      mock_services.aiSuggestionRepository.findWithOptions
    ).toHaveBeenCalledWith(
      expect.objectContaining({
        status: 'pending',
        suggestionType: 'contact',
        limit: 10000,
      })
    );
    const dedupCall =
      mock_services.aiSuggestionRepository.findWithOptions.mock.calls[0][0];
    expect(dedupCall.sourceContext).toBeUndefined();
  });

  it('reports already_pending_or_dismissed when the pipeline dedups it', async () => {
    mock_pipeline.processDiscoveredContacts.mockResolvedValue(
      pipelineResult({ duplicates_skipped: 1 })
    );
    const { body } = await propose({ email: 'ada@example.com' });

    expect(body.status).toBe('already_pending_or_dismissed');
  });

  it('reports filtered_as_noise when the classifier rejects it', async () => {
    mock_pipeline.processDiscoveredContacts.mockResolvedValue(
      pipelineResult({ noise_filtered: 1 })
    );
    const { body } = await propose({ email: 'noreply@example.com' });

    expect(body.status).toBe('filtered_as_noise');
    expect(body.message).toContain('automated or bulk sender');
  });

  it('reports a failed write as not_proposed, never as noise', async () => {
    // Every counter at zero = the suggestion write itself failed. Telling the
    // agent "newsletter" here makes it drop a real person without comment.
    mock_pipeline.processDiscoveredContacts.mockResolvedValue(
      pipelineResult({})
    );
    const { body } = await propose({ email: 'ada@example.com' });

    expect(body.status).toBe('not_proposed');
    expect(body.message).toContain('could not be created');
    expect(body.message).not.toContain('bulk sender (noreply');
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

  it('tolerates a failed email lookup and proceeds to propose', async () => {
    mock_services.searchService.findByEmail.mockResolvedValue({
      success: false,
    });
    const { body } = await propose({ email: 'ada@example.com' });

    expect(body.status).toBe('proposed');
  });

  it('honours the write gate', async () => {
    const { result } = await propose({ email: 'ada@example.com' }, deny_gate);

    expect(result.isError).toBe(true);
    expect(mock_services.searchService.findByEmail).not.toHaveBeenCalled();
    expect(
      mock_services.aiSuggestionRepository.findWithOptions
    ).not.toHaveBeenCalled();
    expect(mock_pipeline.processDiscoveredContacts).not.toHaveBeenCalled();
  });

  it('returns error on exception', async () => {
    mock_services.searchService.findByEmail.mockRejectedValue(
      new Error('Connection lost')
    );
    const { result } = await propose({ email: 'ada@example.com' });

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain('Connection lost');
  });
});
