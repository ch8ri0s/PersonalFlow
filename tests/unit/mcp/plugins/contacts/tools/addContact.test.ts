// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 77.4: `add-contact` queues a contact proposal instead of creating
 * anything — provenance on the ledger path, the legacy `mcp-agent` source on
 * the headless path, the email-owner / pending / near-duplicate checks and
 * the pending cap. Story 72.5 (D3): a hidden company collision answers like
 * every failure.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../../../../../src/utils/logger', () => ({
  logger: { warn: vi.fn(), info: vi.fn(), debug: vi.fn(), error: vi.fn() },
}));

import {
  buildProposalPayload,
  cleanEmails,
  createAddContactHandler,
} from '../../../../../../src/mcp/plugins/contacts/tools/addContact';
import { HANDLER_FAILED_MESSAGE } from '../../../../../../src/shared/agentSurface/agentSurfaceTypes';
import {
  AGENT_PENDING_CAP,
  AGENT_PROPOSAL_CONFIDENCE,
} from '../../../../../../src/shared/agentSurface/agentProposal';
import type { AgentReadScope } from '../../../../../../src/types/kg/agentReadScopeToken';
import type { AgentToolCaller } from '../../../../../../src/mcp/catalog/handlerTypes';
import {
  captureTool,
  catalogRegistrar,
  deny_gate,
} from '../mcpToolTestHelpers';

const SCOPE = {} as AgentReadScope;
const CALLER: AgentToolCaller = {
  host_id: 'claude-desktop',
  session_id: 'sess-1',
  at: '2026-11-28T10:00:00.000Z',
};
const EXISTING_ID = '11111111-1111-4111-8111-111111111111';
const DUPLICATE_ID = '22222222-2222-4222-8222-222222222222';

function makeServices() {
  return {
    agentReadService: {
      findCompanyCollision: vi.fn().mockReturnValue(false),
      resolveContactIdByEmail: vi
        .fn()
        .mockResolvedValue({ status: 'none' as const }),
      getEntity: vi.fn().mockResolvedValue(null),
    },
    proposalDuplicateMatcher: {
      findPossibleDuplicate: vi.fn().mockResolvedValue(null),
    },
    suggestionBlocklist: {
      findBlockedEmails: vi.fn().mockResolvedValue(new Set<string>()),
    },
    aiSuggestionRepository: {
      findWithOptions: vi.fn().mockResolvedValue([]),
      create: vi.fn().mockResolvedValue({ id: 'sug-headless' }),
      createWithinPendingCap: vi.fn().mockResolvedValue({ id: 'sug-1' }),
    },
    contactWorkflowService: {
      createContact: vi.fn(),
      addNote: vi.fn(),
    },
  };
}

type Services = ReturnType<typeof makeServices>;

function run(services: Services, args: any, caller?: AgentToolCaller) {
  const handler = createAddContactHandler(services as any);
  return handler(args, { scope: SCOPE, caller });
}

function body(result: { content: { text: string }[] }) {
  return JSON.parse(result.content[0].text);
}

function expectNothingCreated(services: Services) {
  expect(services.contactWorkflowService.createContact).not.toHaveBeenCalled();
  expect(services.contactWorkflowService.addNote).not.toHaveBeenCalled();
}

describe('add-contact (Story 77.4)', () => {
  let services: Services;

  beforeEach(() => {
    services = makeServices();
  });

  it('proposes a new person with every field, stamped with provenance; creates nothing', async () => {
    const result = await run(
      services,
      {
        first_name: ' Marie ',
        last_name: 'Dupont',
        emails: ['Marie@Example.com', 'marie@home.org'],
        phones: ['+41 79 123 45 67'],
        company: 'Example AG',
        job_title: 'CTO',
        tags: ['investor', 'investor', 'zurich'],
        linkedin_url: 'https://linkedin.com/in/marie',
        note: 'Talked about the board seat.',
        how_we_met: 'Swiss fintech meetup',
      },
      CALLER
    );

    expect(result.isError).toBeUndefined();
    expect(body(result)).toMatchObject({
      result: 'proposed',
      suggestion_id: 'sug-1',
    });
    expect(body(result).possible_duplicate_of).toBeUndefined();
    expectNothingCreated(services);
    expect(services.aiSuggestionRepository.create).not.toHaveBeenCalled();

    const [input, cap] =
      services.aiSuggestionRepository.createWithinPendingCap.mock.calls[0];
    expect(cap).toEqual({
      sourceContext: 'agent:claude-desktop',
      sessionId: 'sess-1',
      limit: AGENT_PENDING_CAP,
    });
    expect(input).toMatchObject({
      suggestionType: 'contact',
      confidence: AGENT_PROPOSAL_CONFIDENCE,
      sourceContext: 'agent:claude-desktop',
    });
    expect(input.payload).toEqual({
      name: 'Marie Dupont',
      first_name: 'Marie',
      last_name: 'Dupont',
      email: 'marie@example.com',
      emails: ['marie@example.com', 'marie@home.org'],
      phones: ['+41 79 123 45 67'],
      company: {
        company_name: 'Example AG',
        domain: 'example.com',
        confidence: 0.5,
      },
      job_title: 'CTO',
      tags: ['investor', 'zurich'],
      linkedin_url: 'https://linkedin.com/in/marie',
      note: 'Talked about the board seat.',
      how_we_met: 'Swiss fintech meetup',
      provenance: {
        host_id: 'claude-desktop',
        session_id: 'sess-1',
        tool: 'add-contact',
        origin: 'pasted_content',
        at: CALLER.at,
      },
    });
  });

  it('headless: proposes under the legacy mcp-agent source, with no stamp and no cap', async () => {
    const result = await run(services, {
      first_name: 'Marie',
      emails: ['marie@example.com'],
    });

    expect(body(result)).toMatchObject({
      result: 'proposed',
      suggestion_id: 'sug-headless',
    });
    expect(
      services.aiSuggestionRepository.createWithinPendingCap
    ).not.toHaveBeenCalled();
    const [input] = services.aiSuggestionRepository.create.mock.calls[0];
    expect(input.sourceContext).toBe('mcp-agent');
    expect(input.payload.provenance).toBeUndefined();
    expectNothingCreated(services);
  });

  it('refuses already_contact with the owner when one of the emails is a visible contact, whatever duplicate_handling says', async () => {
    services.agentReadService.resolveContactIdByEmail.mockImplementation(
      async (_scope: unknown, email: string) =>
        email === 'marie@home.org'
          ? { status: 'visible', id: EXISTING_ID }
          : { status: 'none' }
    );
    services.agentReadService.getEntity.mockResolvedValue({
      id: EXISTING_ID,
      type: 'Contact',
      properties: { first_name: 'Marie', last_name: 'Dupont' },
    });

    for (const duplicate_handling of ['check', 'create_anyway'] as const) {
      const result = await run(
        services,
        {
          first_name: 'Marie',
          emails: ['marie@example.com', 'marie@home.org'],
          duplicate_handling,
        },
        CALLER
      );
      expect(body(result)).toMatchObject({
        result: 'refused',
        reason: 'already_contact',
        contact: { id: EXISTING_ID },
      });
    }
    expect(
      services.aiSuggestionRepository.createWithinPendingCap
    ).not.toHaveBeenCalled();
  });

  it('answers dismissed, naming nothing, when an email owner is hidden', async () => {
    services.agentReadService.resolveContactIdByEmail.mockResolvedValue({
      status: 'hidden',
    });

    const result = await run(
      services,
      { first_name: 'Marie', emails: ['secret@example.com'] },
      CALLER
    );

    const answer = body(result);
    expect(answer).toMatchObject({ result: 'refused', reason: 'dismissed' });
    expect(answer.contact).toBeUndefined();
    expect(JSON.stringify(answer)).not.toContain('secret@example.com');
    expect(
      services.aiSuggestionRepository.createWithinPendingCap
    ).not.toHaveBeenCalled();
  });

  it('refuses dismissed for an email the user dismissed before, byte for byte as a hidden owner (D3)', async () => {
    const dismissed = makeServices();
    dismissed.aiSuggestionRepository.findWithOptions.mockImplementation(
      async (options: { status?: unknown }) =>
        options.status === 'dismissed'
          ? [{ id: 'sug-old', payload: { email: 'carl@example.com' } }]
          : []
    );
    const blocklisted = makeServices();
    blocklisted.suggestionBlocklist.findBlockedEmails.mockResolvedValue(
      new Set(['carl@example.com'])
    );
    const hidden = makeServices();
    hidden.agentReadService.resolveContactIdByEmail.mockResolvedValue({
      status: 'hidden',
    });

    const args = { first_name: 'Carl', emails: ['carl@example.com'] };
    const answers = await Promise.all(
      [dismissed, blocklisted, hidden].map((s) => run(s, args, CALLER))
    );

    expect(body(answers[0])).toMatchObject({
      result: 'refused',
      reason: 'dismissed',
    });
    expect(JSON.stringify(answers[1])).toBe(JSON.stringify(answers[0]));
    expect(JSON.stringify(answers[2])).toBe(JSON.stringify(answers[0]));
    for (const s of [dismissed, blocklisted, hidden]) {
      expect(
        s.aiSuggestionRepository.createWithinPendingCap
      ).not.toHaveBeenCalled();
    }
  });

  it('refuses already_pending with the pending suggestion id', async () => {
    services.aiSuggestionRepository.findWithOptions.mockImplementation(
      async (options: { payloadEmail?: string; status?: unknown }) =>
        options.payloadEmail === 'marie@example.com' &&
        options.status !== 'dismissed'
          ? [{ id: 'sug-pending', payload: { email: 'marie@example.com' } }]
          : []
    );

    const result = await run(
      services,
      { first_name: 'Marie', emails: ['MARIE@example.com'] },
      CALLER
    );

    expect(body(result)).toMatchObject({
      result: 'refused',
      reason: 'already_pending',
      suggestion_id: 'sug-pending',
    });
    expect(
      services.aiSuggestionRepository.findWithOptions
    ).toHaveBeenCalledWith(
      expect.objectContaining({
        status: ['pending', 'deferred'],
        suggestionType: 'contact',
        payloadEmail: 'marie@example.com',
      })
    );
    expect(
      services.aiSuggestionRepository.createWithinPendingCap
    ).not.toHaveBeenCalled();
  });

  it('flags a near-duplicate possible_duplicate_of instead of refusing it', async () => {
    services.proposalDuplicateMatcher.findPossibleDuplicate.mockResolvedValue(
      DUPLICATE_ID
    );

    const result = await run(
      services,
      {
        first_name: 'Jon',
        last_name: 'Brown',
        emails: ['jon@acme.com'],
        company: 'Acme',
      },
      CALLER
    );

    expect(body(result)).toMatchObject({
      result: 'proposed',
      suggestion_id: 'sug-1',
      possible_duplicate_of: DUPLICATE_ID,
    });
    expect(
      services.proposalDuplicateMatcher.findPossibleDuplicate
    ).toHaveBeenCalledWith(SCOPE, {
      email: 'jon@acme.com',
      first_name: 'Jon',
      last_name: 'Brown',
      company: 'Acme',
      company_domain: 'acme.com',
    });
    const [input] =
      services.aiSuggestionRepository.createWithinPendingCap.mock.calls[0];
    expect(input.payload.possible_duplicate_of).toBe(DUPLICATE_ID);
  });

  it('checks a person without an email by name and company', async () => {
    const result = await run(
      services,
      { first_name: 'Jon', last_name: 'Brown', company: 'Acme' },
      CALLER
    );

    expect(body(result)).toMatchObject({ result: 'proposed' });
    expect(
      services.agentReadService.resolveContactIdByEmail
    ).not.toHaveBeenCalled();
    expect(
      services.proposalDuplicateMatcher.findPossibleDuplicate
    ).toHaveBeenCalledWith(SCOPE, {
      email: undefined,
      first_name: 'Jon',
      last_name: 'Brown',
      company: 'Acme',
      company_domain: undefined,
    });
    const [input] =
      services.aiSuggestionRepository.createWithinPendingCap.mock.calls[0];
    expect(input.payload.email).toBeUndefined();
    expect(input.payload.company).toEqual({
      company_name: 'Acme',
      domain: '',
      confidence: 0.5,
    });
  });

  it('create_anyway only suppresses the flag: no scoring, still a proposal', async () => {
    services.proposalDuplicateMatcher.findPossibleDuplicate.mockResolvedValue(
      DUPLICATE_ID
    );

    const result = await run(
      services,
      { first_name: 'Jon', duplicate_handling: 'create_anyway' },
      CALLER
    );

    expect(body(result)).toMatchObject({ result: 'proposed' });
    expect(body(result).possible_duplicate_of).toBeUndefined();
    expect(
      services.proposalDuplicateMatcher.findPossibleDuplicate
    ).not.toHaveBeenCalled();
    expectNothingCreated(services);
  });

  it('queues the proposal unflagged when scoring fails', async () => {
    services.proposalDuplicateMatcher.findPossibleDuplicate.mockRejectedValue(
      new Error('recall failed')
    );

    const result = await run(services, { first_name: 'Jon' }, CALLER);

    expect(body(result)).toMatchObject({ result: 'proposed' });
    expect(body(result).possible_duplicate_of).toBeUndefined();
  });

  it('D3: a hidden owner wins over a visible one when the emails are mixed', async () => {
    services.agentReadService.resolveContactIdByEmail.mockImplementation(
      async (_scope: unknown, email: string) =>
        email === 'visible@example.com'
          ? { status: 'visible', id: EXISTING_ID }
          : { status: 'hidden' }
    );
    services.agentReadService.getEntity.mockResolvedValue({
      id: EXISTING_ID,
      type: 'Contact',
      properties: { first_name: 'Vic' },
    });

    const result = await run(
      services,
      {
        first_name: 'Vic',
        emails: ['visible@example.com', 'hidden@example.com'],
      },
      CALLER
    );

    expect(body(result)).toMatchObject({
      result: 'refused',
      reason: 'dismissed',
    });
    expect(JSON.stringify(body(result))).not.toContain(EXISTING_ID);
    expect(body(result).contact).toBeUndefined();
  });

  it('without an email, refuses already_pending for a pending proposal with the same name (and company)', async () => {
    services.aiSuggestionRepository.findWithOptions.mockResolvedValue([
      {
        id: 'sug-other',
        payload: {
          first_name: 'Jon',
          last_name: 'Brown',
          company: { company_name: 'Other' },
        },
      },
      {
        id: 'sug-same',
        payload: {
          first_name: ' jon ',
          last_name: 'BROWN',
          company: { company_name: 'acme' },
        },
      },
    ]);

    const result = await run(
      services,
      { first_name: 'Jon', last_name: 'Brown', company: 'Acme' },
      CALLER
    );

    expect(body(result)).toMatchObject({
      result: 'refused',
      reason: 'already_pending',
      suggestion_id: 'sug-same',
    });
    expect(
      services.aiSuggestionRepository.findWithOptions
    ).toHaveBeenCalledWith(
      expect.objectContaining({ status: ['pending', 'deferred'] })
    );
    expect(
      services.aiSuggestionRepository.createWithinPendingCap
    ).not.toHaveBeenCalled();
  });

  it('without an email or company, any pending proposal with the same name blocks a repeat', async () => {
    services.aiSuggestionRepository.findWithOptions.mockResolvedValue([
      { id: 'sug-jon', payload: { first_name: 'Jon', last_name: '' } },
    ]);

    const result = await run(services, { first_name: 'Jon' }, CALLER);

    expect(body(result)).toMatchObject({
      reason: 'already_pending',
      suggestion_id: 'sug-jon',
    });
  });

  it.each([
    [{ first_name: '   ' }, 'first_name'],
    [
      { first_name: 'Jon', emails: ['jon@acme.com', 'not-an-address'] },
      'emails[1]',
    ],
  ])(
    'refuses invalid input %o, naming %s, writing nothing',
    async (args, named) => {
      const result = await run(services, args, CALLER);

      expect(body(result)).toMatchObject({
        result: 'refused',
        reason: 'invalid',
      });
      expect(body(result).message).toContain(named);
      expect(body(result).message).not.toContain('not-an-address');
      expect(
        services.aiSuggestionRepository.createWithinPendingCap
      ).not.toHaveBeenCalled();
    }
  );

  it('drops a linkedin_url that is not http(s), keeps one that is', async () => {
    await run(
      services,
      { first_name: 'Jon', linkedin_url: 'javascript:alert(1)' },
      CALLER
    );
    await run(
      services,
      { first_name: 'Ann', linkedin_url: 'https://linkedin.com/in/ann' },
      CALLER
    );

    const calls =
      services.aiSuggestionRepository.createWithinPendingCap.mock.calls;
    expect(calls[0][0].payload).not.toHaveProperty('linkedin_url');
    expect(calls[1][0].payload.linkedin_url).toBe(
      'https://linkedin.com/in/ann'
    );
  });

  it('refuses pending_cap when the session is at the cap', async () => {
    services.aiSuggestionRepository.createWithinPendingCap.mockResolvedValue(
      null
    );

    const result = await run(services, { first_name: 'Jon' }, CALLER);

    expect(body(result)).toMatchObject({
      result: 'refused',
      reason: 'pending_cap',
    });
    expect(body(result).suggestion_id).toBeUndefined();
  });

  it('D3: a hidden company collision writes nothing and answers like a failure', async () => {
    services.agentReadService.findCompanyCollision.mockReturnValue(true);

    const result = await run(
      services,
      { first_name: 'Jon', company: 'Hidden Corp' },
      CALLER
    );

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toBe(HANDLER_FAILED_MESSAGE);
    expect(
      services.aiSuggestionRepository.createWithinPendingCap
    ).not.toHaveBeenCalled();
  });

  it('D3: an invalid call answers the same whether or not its company is hidden', async () => {
    const args = { first_name: '  ', company: 'Hidden Corp' };
    const visible = await run(services, args, CALLER);
    services.agentReadService.findCompanyCollision.mockReturnValue(true);
    const hidden = await run(services, args, CALLER);

    expect(body(visible)).toMatchObject({
      result: 'refused',
      reason: 'invalid',
    });
    expect(hidden.content[0].text).toBe(visible.content[0].text);
    expect(hidden.isError).toBe(visible.isError);
  });

  it('a repository failure answers with the generic failure text', async () => {
    services.aiSuggestionRepository.createWithinPendingCap.mockRejectedValue(
      new Error('SQLITE_BUSY at marie@example.com')
    );
    const stderr = vi.spyOn(console, 'error').mockImplementation(() => {});

    const result = await run(services, { first_name: 'Jon' }, CALLER);

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toBe(HANDLER_FAILED_MESSAGE);
    expect(stderr.mock.calls.flat().join(' ')).not.toContain('marie@');
    stderr.mockRestore();
  });
});

describe('add-contact payload helpers', () => {
  it('normalises and de-duplicates emails in order', () => {
    expect(cleanEmails([' A@x.com', 'a@x.com', '', 'b@y.org'])).toEqual([
      'a@x.com',
      'b@y.org',
    ]);
  });

  it('leaves out every field the assistant did not send', () => {
    expect(buildProposalPayload({ first_name: 'Ada' }, [])).toEqual({
      name: 'Ada',
      first_name: 'Ada',
      last_name: '',
    });
  });

  it('attaches no domain for a public-provider address', () => {
    const payload = buildProposalPayload(
      { first_name: 'Ada', company: 'Analytical Engines' },
      ['ada@gmail.com']
    );
    expect(payload.company).toEqual({
      company_name: 'Analytical Engines',
      domain: '',
      confidence: 0.5,
    });
  });
});

describe('add-contact registration', () => {
  it('is registered from the catalog with the proposal wording', () => {
    const { server } = captureTool(catalogRegistrar('add-contact'), {});
    expect(server.registerTool).toHaveBeenCalledWith(
      'add-contact',
      expect.objectContaining({
        title: 'Add Contact',
        description: expect.stringContaining('Nothing is created until'),
      }),
      expect.any(Function)
    );
  });

  it('mode off: the gate refuses TOOL_OFF and the tool never runs', async () => {
    const services = makeServices();
    const { handler } = captureTool(
      catalogRegistrar('add-contact'),
      services as any,
      deny_gate
    );

    const result = await handler({ first_name: 'Jon' });

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain('TOOL_OFF');
    expect(
      services.aiSuggestionRepository.createWithinPendingCap
    ).not.toHaveBeenCalled();
    expect(services.aiSuggestionRepository.create).not.toHaveBeenCalled();
  });
});
