import { describe, it, expect, vi, beforeEach } from 'vitest';

const { logger_warn } = vi.hoisted(() => ({ logger_warn: vi.fn() }));
vi.mock('../../../../../../src/utils/logger', () => ({
  logger: { warn: logger_warn, info: vi.fn(), debug: vi.fn(), error: vi.fn() },
}));

import {
  toDiscoveredContact,
  corporateDomainFor,
  withInferredCompany,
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
    pending_cap_refused: number;
    suggestion_ids: string[];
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
      // Story 77.2: no near-duplicate unless a test says otherwise.
      proposalDuplicateMatcher: {
        findPossibleDuplicate: vi.fn().mockResolvedValue(null),
      },
      // Story 77.3: nothing blocklisted unless a test says otherwise.
      suggestionBlocklist: {
        findBlockedEmails: vi.fn().mockResolvedValue(new Set()),
      },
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
      AGENT_PROPOSAL_SOURCE,
      // Headless path: no ledger caller, so no provenance stamp.
      undefined,
      // Story 77.3: the dismissed set the tool already read, so the
      // pipeline does not scan again.
      { existing: expect.any(Set) }
    );
    expect(body.result).toBe('proposed');
    expect(body.legacy_status).toBe('proposed');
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
    expect(JSON.parse(second.content[0].text).result).toBe('proposed');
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

    expect(body.result).toBe('refused');
    expect(body.reason).toBe('already_contact');
    expect(body.legacy_status).toBe('already_contact');
    expect(body.contact.id).toBe('c-approved');
    expect(mock_pipeline.processDiscoveredContacts).not.toHaveBeenCalled();
  });

  it('returns already_contact for an add-contact contact (plural properties.emails)', async () => {
    ownsEmail(mock_services, 'c-1', {
      emails: [{ address: 'ADA@example.com' }],
      first_name: 'Ada',
    });

    const { body } = await propose({ email: 'ada@example.com' });

    expect(body.result).toBe('refused');
    expect(body.reason).toBe('already_contact');
    expect(body.legacy_status).toBe('already_contact');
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

    expect(body.result).toBe('refused');
    expect(body.reason).toBe('already_contact');
    expect(body.legacy_status).toBe('already_contact');
    expect(body.contact.id).toBe('c-2');
    expect(mock_pipeline.processDiscoveredContacts).not.toHaveBeenCalled();
  });

  it('proposes when no contact owns the address', async () => {
    const { body } = await propose({ email: 'ada@example.com' });

    expect(mock_services.searchService.findByEmail).toHaveBeenCalledWith(
      'ada@example.com'
    );
    expect(body.result).toBe('proposed');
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

    expect(body.result).toBe('refused');
    expect(body.reason).toBe('already_pending');
    expect(body.legacy_status).toBe('already_pending_or_dismissed');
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

  it('reports dismissed when the pipeline dedups it (pending was ruled out first)', async () => {
    mock_pipeline.processDiscoveredContacts.mockResolvedValue(
      pipelineResult({ duplicates_skipped: 1 })
    );
    const { body } = await propose({ email: 'ada@example.com' });

    expect(body.result).toBe('refused');
    expect(body.reason).toBe('dismissed');
    expect(body.legacy_status).toBe('already_pending_or_dismissed');
  });

  it('reports filtered_as_noise when the classifier rejects it', async () => {
    mock_pipeline.processDiscoveredContacts.mockResolvedValue(
      pipelineResult({ noise_filtered: 1 })
    );
    const { body } = await propose({ email: 'noreply@example.com' });

    expect(body.result).toBe('refused');
    expect(body.reason).toBe('invalid');
    expect(body.legacy_status).toBe('filtered_as_noise');
    expect(body.message).toContain('automated or bulk sender');
  });

  it('reports a failed write as a tool error, never as noise', async () => {
    // Every counter at zero = the suggestion write itself failed. Telling the
    // agent "newsletter" here makes it drop a real person without comment.
    // Story 77.1: no write-result code fits "nothing was written because the
    // write failed", so it is an error result.
    mock_pipeline.processDiscoveredContacts.mockResolvedValue(
      pipelineResult({})
    );
    const { result } = await propose({ email: 'ada@example.com' });

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain('could not be created');
    expect(result.content[0].text).not.toContain('bulk sender (noreply');
  });

  it('takes the suggestion id from the pipeline without a lookup', async () => {
    mock_pipeline.processDiscoveredContacts.mockResolvedValue(
      pipelineResult({ suggestions_created: 1, suggestion_ids: ['sug-new'] })
    );
    mock_services.aiSuggestionRepository.findWithOptions.mockResolvedValue([]);
    const { body } = await propose({ email: 'ada@example.com' });

    expect(body.result).toBe('proposed');
    expect(body.suggestion_id).toBe('sug-new');
  });

  it('never says proposed without a suggestion id', async () => {
    // Story 77.1: `proposed` always names its suggestion. The pipeline
    // returns the id; when neither it nor the lookup has one, the agent is
    // told it was queued and must not re-propose.
    mock_services.aiSuggestionRepository.findWithOptions.mockRejectedValue(
      new Error('boom')
    );
    const { result } = await propose({ email: 'ada@example.com' });

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain('Do not re-propose');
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

    expect(body.result).toBe('proposed');
  });

  it('Story 77.3: refuses a blocklisted address as dismissed, before scoring or the pipeline', async () => {
    // The dismissed row may be archived; the blocklist (FR-25) outlives it.
    mock_services.suggestionBlocklist.findBlockedEmails.mockResolvedValue(
      new Set(['ada@example.com'])
    );
    const { body } = await propose({ email: 'Ada@Example.com' });

    expect(
      mock_services.suggestionBlocklist.findBlockedEmails
    ).toHaveBeenCalledWith(['ada@example.com']);
    // Word for word the pipeline's dismissed answer (77.1 compatibility).
    expect(body).toMatchObject({
      legacy_status: 'already_pending_or_dismissed',
      email: 'ada@example.com',
      message:
        'A suggestion for this address is already pending, or the user dismissed one before. Not re-proposed.',
      result: 'refused',
      reason: 'dismissed',
    });
    expect(
      mock_services.proposalDuplicateMatcher.findPossibleDuplicate
    ).not.toHaveBeenCalled();
    expect(mock_pipeline.processDiscoveredContacts).not.toHaveBeenCalled();
  });

  it('Story 77.3: refuses an address with a dismissed suggestion before the pipeline', async () => {
    mock_services.aiSuggestionRepository.findWithOptions.mockImplementation(
      async (opts: any) =>
        opts.status === 'dismissed'
          ? [{ id: 'sug-old', payload: { email: 'ADA@example.com' } }]
          : []
    );
    const { body } = await propose({ email: 'ada@example.com' });

    expect(body).toMatchObject({ result: 'refused', reason: 'dismissed' });
    expect(mock_pipeline.processDiscoveredContacts).not.toHaveBeenCalled();
  });

  it('Story 77.3: a blocklist read failure never blocks the proposal', async () => {
    mock_services.suggestionBlocklist.findBlockedEmails.mockRejectedValue(
      new Error('db gone')
    );
    const { body } = await propose({ email: 'ada@example.com' });
    expect(body.result).toBe('proposed');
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

/**
 * Story 77.1: the dispatcher-routed path. The ledger dispatcher fills
 * `caller`; the tool stamps provenance and files the proposal under
 * `agent:<host_id>`. Called directly with a stub read service.
 */
describe('propose-contact through the ledger dispatcher (Story 77.1)', () => {
  const caller = {
    host_id: 'claude-code',
    session_id: 'sess-1',
    at: '2026-11-26T10:00:00.000Z',
  };
  let pipeline: any;
  let services: any;

  function handler() {
    return createProposeContactHandler(services, async () => pipeline);
  }

  async function call(args: Record<string, unknown>) {
    const result = await handler()(args as any, {
      scope: {} as any,
      caller,
    });
    return {
      result,
      body: result.isError ? null : JSON.parse(result.content[0].text),
    };
  }

  beforeEach(() => {
    pipeline = {
      processDiscoveredContacts: vi.fn().mockResolvedValue(
        pipelineResult({
          suggestions_created: 1,
          suggestion_ids: ['sug-agent'],
        })
      ),
    };
    services = {
      proposalDuplicateMatcher: {
        findPossibleDuplicate: vi.fn().mockResolvedValue(null),
      },
      suggestionBlocklist: {
        findBlockedEmails: vi.fn().mockResolvedValue(new Set()),
      },
      agentReadService: {
        resolveContactIdByEmail: vi.fn().mockResolvedValue({ status: 'none' }),
        getEntity: vi.fn(),
      },
      aiSuggestionRepository: {
        findWithOptions: vi.fn().mockResolvedValue([]),
      },
    };
  });

  it('files the proposal under agent:<host_id> with the provenance stamp', async () => {
    const { body } = await call({
      email: 'ada@example.com',
      origin: 'user_request',
    });

    expect(pipeline.processDiscoveredContacts).toHaveBeenCalledWith(
      [expect.objectContaining({ email: 'ada@example.com' })],
      services.aiSuggestionRepository,
      'agent:claude-code',
      {
        provenance: {
          host_id: 'claude-code',
          session_id: 'sess-1',
          tool: 'propose-contact',
          origin: 'user_request',
          at: '2026-11-26T10:00:00.000Z',
        },
      },
      { existing: expect.any(Set) }
    );
    expect(body).toMatchObject({
      result: 'proposed',
      suggestion_id: 'sug-agent',
      legacy_status: 'proposed',
    });
  });

  it.each([[undefined], ['foo'], ['']])(
    'stores origin %j as pasted_content',
    async (origin) => {
      await call({ email: 'ada@example.com', origin });
      const stamp = pipeline.processDiscoveredContacts.mock.calls[0][3];
      expect(stamp.provenance.origin).toBe('pasted_content');
    }
  );

  it('refuses pending_cap when the session is at the cap', async () => {
    pipeline.processDiscoveredContacts.mockResolvedValue(
      pipelineResult({ pending_cap_refused: 1 })
    );
    const { result, body } = await call({ email: 'ada@example.com' });

    expect(result.isError).toBeUndefined();
    expect(body).toMatchObject({ result: 'refused', reason: 'pending_cap' });
    expect(body.suggestion_id).toBeUndefined();
  });

  it('answers a private owner like a dismissed address (D3)', async () => {
    services.agentReadService.resolveContactIdByEmail.mockResolvedValue({
      status: 'hidden',
    });
    const { body } = await call({ email: 'ada@example.com' });

    expect(body).toMatchObject({
      result: 'refused',
      reason: 'dismissed',
      legacy_status: 'already_pending_or_dismissed',
    });
    expect(pipeline.processDiscoveredContacts).not.toHaveBeenCalled();
  });
});

describe('propose-contact origin input (Story 77.1)', () => {
  it('advertises the three origins but never refuses an unknown one', async () => {
    const { PROPOSE_CONTACT } =
      await import('../../../../../../src/mcp/catalog/entries');
    const parse = (origin: unknown) =>
      PROPOSE_CONTACT.input.safeParse({ email: 'ada@example.com', origin });
    expect(parse('host_connector')).toMatchObject({
      success: true,
      data: { origin: 'host_connector' },
    });
    for (const origin of ['foo', '', 7, undefined]) {
      const result = parse(origin);
      expect(result.success).toBe(true);
      expect(result.data?.origin).toBeUndefined();
    }
  });
});

/**
 * Story 77.2: a proposed person who may already be a contact is flagged
 * `possible_duplicate_of` an existing contact id, never duplicated silently,
 * and a company is inferred from a non-public domain.
 */
describe('propose-contact near-duplicate flag and company (Story 77.2)', () => {
  const scope = { scope: 'token' } as any;
  let pipeline: any;
  let services: any;

  async function call(args: Record<string, unknown>) {
    const handler = createProposeContactHandler(services, {
      loadPipeline: async () => pipeline,
    });
    const result = await handler(args as any, { scope });
    return {
      result,
      body: result.isError ? null : JSON.parse(result.content[0].text),
      discovered: pipeline.processDiscoveredContacts.mock.calls[0]?.[0]?.[0],
    };
  }

  beforeEach(() => {
    logger_warn.mockClear();
    pipeline = {
      processDiscoveredContacts: vi
        .fn()
        .mockResolvedValue(
          pipelineResult({ suggestions_created: 1, suggestion_ids: ['sug-1'] })
        ),
    };
    services = {
      proposalDuplicateMatcher: {
        findPossibleDuplicate: vi.fn().mockResolvedValue(null),
      },
      suggestionBlocklist: {
        findBlockedEmails: vi.fn().mockResolvedValue(new Set()),
      },
      agentReadService: {
        resolveContactIdByEmail: vi.fn().mockResolvedValue({ status: 'none' }),
        getEntity: vi.fn(),
      },
      aiSuggestionRepository: {
        findWithOptions: vi.fn().mockResolvedValue([]),
      },
    };
  });

  it('near-duplicate: proposed with possible_duplicate_of, flag passed to the payload builder', async () => {
    services.proposalDuplicateMatcher.findPossibleDuplicate.mockResolvedValue(
      'c-john'
    );
    const { body, discovered } = await call({
      email: 'jon.smith@new.example',
      name: 'Jon Smith',
    });

    expect(
      services.proposalDuplicateMatcher.findPossibleDuplicate
    ).toHaveBeenCalledWith(scope, {
      email: 'jon.smith@new.example',
      first_name: 'Jon',
      last_name: 'Smith',
      company: 'New',
      company_domain: 'new.example',
    });
    expect(body).toMatchObject({
      result: 'proposed',
      suggestion_id: 'sug-1',
      possible_duplicate_of: 'c-john',
    });
    expect(discovered.possible_duplicate_of).toBe('c-john');
    // The id only: the result never names the existing contact.
    expect(JSON.stringify(body)).not.toContain('John');
  });

  it('no match: proposed without a flag', async () => {
    const { body, discovered } = await call({
      email: 'grace@navy.example',
      name: 'Grace Hopper',
    });
    expect(body.result).toBe('proposed');
    expect(body).not.toHaveProperty('possible_duplicate_of');
    expect(discovered).not.toHaveProperty('possible_duplicate_of');
  });

  it('exact email: refused already_contact before any scoring', async () => {
    services.agentReadService.resolveContactIdByEmail.mockResolvedValue({
      status: 'visible',
      id: 'c-1',
    });
    services.agentReadService.getEntity.mockResolvedValue(null);
    const { body } = await call({ email: 'ada@example.com' });
    expect(body).toMatchObject({
      result: 'refused',
      reason: 'already_contact',
      contact: { id: 'c-1' },
    });
    expect(
      services.proposalDuplicateMatcher.findPossibleDuplicate
    ).not.toHaveBeenCalled();
  });

  it('scoring fails: still proposed, unflagged, logged without the address', async () => {
    services.proposalDuplicateMatcher.findPossibleDuplicate.mockRejectedValue(
      new Error('search exploded')
    );
    const { body, discovered } = await call({ email: 'jane.doe@acme.ch' });

    expect(body.result).toBe('proposed');
    expect(body).not.toHaveProperty('possible_duplicate_of');
    expect(discovered).not.toHaveProperty('possible_duplicate_of');
    expect(logger_warn).toHaveBeenCalledTimes(1);
    const logged = JSON.stringify(logger_warn.mock.calls[0]);
    expect(logged).not.toContain('jane.doe@acme.ch');
    expect(logged).toContain('j***@acme.ch');
  });

  it('a hint on a public domain gives the scorer no company domain to recall by', async () => {
    await call({
      email: 'jane@gmail.com',
      name: 'Jane Doe',
      company_name: 'Acme',
    });
    expect(
      services.proposalDuplicateMatcher.findPossibleDuplicate.mock.calls[0][1]
    ).toMatchObject({ company: 'Acme', company_domain: undefined });
  });

  it('company inference fails: still proposed, no company, logged without the address', async () => {
    const handler = createProposeContactHandler(services, {
      loadPipeline: async () => pipeline,
      loadCompanyExtractor: () => Promise.reject(new Error('no module')),
    });
    const result = await handler({ email: 'jane.doe@acme.ch' } as any, {
      scope,
    });
    expect(JSON.parse(result.content[0].text).result).toBe('proposed');
    const discovered = pipeline.processDiscoveredContacts.mock.calls[0][0][0];
    expect(discovered.company).toBeUndefined();
    expect(
      services.proposalDuplicateMatcher.findPossibleDuplicate
    ).toHaveBeenCalled();
    const logged = JSON.stringify(logger_warn.mock.calls);
    expect(logged).not.toContain('jane.doe@acme.ch');
    expect(logged).toContain('j***@acme.ch');
  });

  it('company hint: carried as given', async () => {
    const { discovered } = await call({
      email: 'jane@gmail.com',
      company_name: 'Acme',
    });
    expect(discovered.company).toMatchObject({
      company_name: 'Acme',
      domain: '',
    });
  });

  it('corporate domain, no hint: company inferred from the domain', async () => {
    const { discovered } = await call({ email: 'jane@acme.ch' });
    expect(discovered.company).toMatchObject({
      company_name: 'Acme',
      domain: 'acme.ch',
    });
  });

  it('public domain, no hint: no company', async () => {
    const { discovered } = await call({ email: 'jane@gmail.com' });
    expect(discovered.company).toBeUndefined();
  });
});

describe('withInferredCompany (Story 77.2)', () => {
  const extractor = {
    extractCompanyFromEmail: vi.fn((email: string) =>
      email.endsWith('@acme.ch')
        ? {
            domain: 'acme.ch',
            company_name: 'Acme',
            confidence: 0.7,
            source: 'domain' as const,
          }
        : null
    ),
  };

  it('keeps an existing company untouched', () => {
    const d = toDiscoveredContact({
      email: 'jane@acme.ch',
      company_name: 'Hint AG',
    });
    expect(withInferredCompany(d, extractor).company?.company_name).toBe(
      'Hint AG'
    );
  });

  it('infers nothing when the extractor returns null', () => {
    const d = toDiscoveredContact({ email: 'jane@gmail.com' });
    expect(withInferredCompany(d, extractor).company).toBeUndefined();
  });
});
