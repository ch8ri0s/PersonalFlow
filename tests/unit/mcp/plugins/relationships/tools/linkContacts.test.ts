// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 95.7: `link-contacts` queues a `new_relation` proposal and never
 * writes a relation — provenance on the ledger path, the legacy `mcp-agent`
 * source on the headless path, the self / already-recorded /
 * already-pending / dismissed / pending-cap refusals, the origin stamp, and
 * the person-only vocabulary.
 */
import { describe, it, expect, vi } from 'vitest';
import { createLinkContactsHandler } from '../../../../../../src/mcp/plugins/relationships/tools/linkContacts';
import { LINK_CONTACTS } from '../../../../../../src/mcp/catalog/entries';
import { PERSON_RELATION_TYPES } from '../../../../../../src/shared/relations/personRelationTypes';
import {
  AGENT_PENDING_CAP,
  AGENT_PROPOSAL_CONFIDENCE,
} from '../../../../../../src/shared/agentSurface/agentProposal';
import { LINK_CONTEXT_MAX_CHARS } from '../../../../../../src/mcp/catalog/vocabularies';
import { holdsSameFact } from '../../../../../../src/mcp/plugins/relationships/relationProposal';
import { HANDLER_FAILED_MESSAGE } from '../../../../../../src/shared/agentSurface/agentSurfaceTypes';
import type { AgentReadScope } from '../../../../../../src/types/kg/agentReadScopeToken';
import type { AgentToolCaller } from '../../../../../../src/mcp/catalog/handlerTypes';

const SCOPE = {} as AgentReadScope;
const CALLER: AgentToolCaller = {
  host_id: 'claude-desktop',
  session_id: 'sess-1',
  at: '2026-12-30T10:00:00.000Z',
};

const ENTITIES: Record<string, Record<string, unknown>> = {
  ana: {
    id: 'ana',
    type: 'Contact',
    properties: { first_name: 'Ana', last_name: 'Ruiz' },
  },
  ben: {
    id: 'ben',
    type: 'Contact',
    properties: { first_name: 'Ben', last_name: 'Ortiz' },
  },
  acme: { id: 'acme', type: 'Company', properties: { name: 'Acme' } },
};

function makeServices() {
  return {
    agentReadService: {
      getEntity: vi.fn(
        async (_scope: unknown, id: string) => ENTITIES[id] ?? null
      ),
      findRecordedPersonFact: vi.fn().mockResolvedValue(null),
    },
    aiSuggestionRepository: {
      // `new_relation` rows by status: pending/deferred first, then dismissed.
      findWithOptions: vi.fn().mockResolvedValue([]),
      create: vi.fn().mockResolvedValue({ id: 'sug-headless' }),
      createWithinPendingCap: vi.fn().mockResolvedValue({ id: 'sug-1' }),
    },
    relationshipService: {
      createRelation: vi.fn(),
      endRelation: vi.fn(),
    },
  };
}

type Services = ReturnType<typeof makeServices>;

function run(services: Services, args: any, caller?: AgentToolCaller) {
  return createLinkContactsHandler(services as any)(args, {
    scope: SCOPE,
    caller,
  });
}

function body(result: { content: { text: string }[] }) {
  return JSON.parse(result.content[0].text);
}

function expectNothingWritten(services: Services) {
  expect(services.relationshipService.createRelation).not.toHaveBeenCalled();
  expect(services.aiSuggestionRepository.create).not.toHaveBeenCalled();
  expect(
    services.aiSuggestionRepository.createWithinPendingCap
  ).not.toHaveBeenCalled();
}

describe('link-contacts (Story 95.7)', () => {
  it('queues one new_relation proposal with provenance and writes no relation', async () => {
    const services = makeServices();
    const result = await run(
      services,
      {
        from_id: 'ana',
        to_id: 'ben',
        type: 'colleague_of',
        context: '  Same team at Acme  ',
      },
      CALLER
    );

    expect(result.isError).toBeUndefined();
    expect(body(result)).toEqual({
      result: 'proposed',
      suggestion_id: 'sug-1',
      proposal: {
        type: 'colleague_of',
        from: { id: 'ana', name: 'Ana Ruiz' },
        to: { id: 'ben', name: 'Ben Ortiz' },
        context: 'Same team at Acme',
      },
      message: expect.stringContaining('waiting for their approval'),
    });
    expect(services.relationshipService.createRelation).not.toHaveBeenCalled();
    expect(services.aiSuggestionRepository.create).not.toHaveBeenCalled();

    const [input, cap] =
      services.aiSuggestionRepository.createWithinPendingCap.mock.calls[0];
    expect(cap).toEqual({
      sourceContext: 'agent:claude-desktop',
      sessionId: 'sess-1',
      limit: AGENT_PENDING_CAP,
    });
    expect(input).toEqual({
      suggestionType: 'new_relation',
      confidence: AGENT_PROPOSAL_CONFIDENCE,
      sourceContext: 'agent:claude-desktop',
      payload: {
        from_id: 'ana',
        to_id: 'ben',
        relation_type: 'colleague_of',
        context: 'Same team at Acme',
        provenance: {
          host_id: 'claude-desktop',
          session_id: 'sess-1',
          tool: 'link-contacts',
          origin: 'pasted_content',
          at: '2026-12-30T10:00:00.000Z',
        },
      },
    });
  });

  it('leaves context out of the payload when blank', async () => {
    const services = makeServices();
    const result = await run(
      services,
      { from_id: 'ana', to_id: 'ben', type: 'knows', context: '   ' },
      CALLER
    );
    expect(body(result).proposal.context).toBeNull();
    const [input] =
      services.aiSuggestionRepository.createWithinPendingCap.mock.calls[0];
    expect(input.payload).not.toHaveProperty('context');
  });

  it('keeps the legacy mcp-agent source and no cap on the headless path', async () => {
    const services = makeServices();
    const result = await run(services, {
      from_id: 'ana',
      to_id: 'ben',
      type: 'knows',
    });
    expect(body(result)).toMatchObject({
      result: 'proposed',
      suggestion_id: 'sug-headless',
    });
    expect(
      services.aiSuggestionRepository.createWithinPendingCap
    ).not.toHaveBeenCalled();
    expect(services.aiSuggestionRepository.create).toHaveBeenCalledWith({
      suggestionType: 'new_relation',
      confidence: AGENT_PROPOSAL_CONFIDENCE,
      sourceContext: 'mcp-agent',
      payload: { from_id: 'ana', to_id: 'ben', relation_type: 'knows' },
    });
  });

  it('refuses pending_cap when the session cap is reached', async () => {
    const services = makeServices();
    services.aiSuggestionRepository.createWithinPendingCap.mockResolvedValue(
      null
    );
    const result = await run(
      services,
      { from_id: 'ana', to_id: 'ben', type: 'knows' },
      CALLER
    );
    expect(body(result)).toMatchObject({
      result: 'refused',
      reason: 'pending_cap',
    });
    expect(services.relationshipService.createRelation).not.toHaveBeenCalled();
  });

  it('refuses a non-Contact endpoint before any write', async () => {
    const services = makeServices();
    const result = await run(
      services,
      { from_id: 'ana', to_id: 'acme', type: 'knows' },
      CALLER
    );
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain('Contact not found: acme');
    expectNothingWritten(services);
  });

  it('answers an id outside the scope like a missing record', async () => {
    const services = makeServices();
    const result = await run(
      services,
      { from_id: 'gone', to_id: 'ben', type: 'knows' },
      CALLER
    );
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain('gone');
    expectNothingWritten(services);
  });

  it('refuses a contact linked to itself as invalid', async () => {
    const services = makeServices();
    const result = await run(
      services,
      { from_id: 'ana', to_id: 'ana', type: 'knows' },
      CALLER
    );
    expect(body(result)).toMatchObject({
      result: 'refused',
      reason: 'invalid',
    });
    expect(
      services.agentReadService.findRecordedPersonFact
    ).not.toHaveBeenCalled();
    expectNothingWritten(services);
  });

  it('refuses a fact already recorded, naming the stored relation', async () => {
    const services = makeServices();
    services.agentReadService.findRecordedPersonFact.mockResolvedValue({
      existing: {
        from_entity_id: 'ben',
        from_name: 'Ben Ortiz',
        to_entity_id: 'ana',
        to_name: 'Ana Ruiz',
        relation_type: 'manages',
        is_ended: true,
      },
    });
    const result = await run(
      services,
      { from_id: 'ana', to_id: 'ben', type: 'reports_to' },
      CALLER
    );
    expect(
      services.agentReadService.findRecordedPersonFact
    ).toHaveBeenCalledWith(SCOPE, {
      from_id: 'ana',
      to_id: 'ben',
      type: 'reports_to',
    });
    expect(body(result)).toEqual({
      result: 'refused',
      reason: 'already_recorded',
      existing: {
        type: 'manages',
        from: { id: 'ben', name: 'Ben Ortiz' },
        to: { id: 'ana', name: 'Ana Ruiz' },
        ended: true,
      },
      message: expect.stringMatching(/^Already recorded/),
    });
    expectNothingWritten(services);
  });

  it('answers an endpoint gone before the duplicate check as not found', async () => {
    const services = makeServices();
    services.agentReadService.findRecordedPersonFact.mockResolvedValue({
      missing: 'ben',
    });
    const result = await run(
      services,
      { from_id: 'ana', to_id: 'ben', type: 'knows' },
      CALLER
    );
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain('ben');
    expectNothingWritten(services);
  });

  it('refuses the same fact already waiting, naming its suggestion', async () => {
    const services = makeServices();
    services.aiSuggestionRepository.findWithOptions.mockImplementation(
      async ({ status }: { status: unknown }) =>
        status === 'dismissed'
          ? []
          : [
              {
                id: 'sug-other',
                payload: { from_id: 'x', to_id: 'y', relation_type: 'knows' },
              },
              {
                id: 'sug-waiting',
                payload: {
                  from_id: 'ben',
                  to_id: 'ana',
                  relation_type: 'manages',
                },
              },
            ]
    );
    const result = await run(
      services,
      { from_id: 'ana', to_id: 'ben', type: 'reports_to' },
      CALLER
    );
    expect(body(result)).toEqual({
      result: 'refused',
      reason: 'already_pending',
      suggestion_id: 'sug-waiting',
      message: expect.stringContaining('already waiting'),
    });
    expect(
      services.aiSuggestionRepository.findWithOptions
    ).toHaveBeenCalledWith(
      expect.objectContaining({
        status: ['pending', 'deferred'],
        suggestionType: 'new_relation',
      })
    );
    expectNothingWritten(services);
  });

  it('refuses the same fact the user dismissed before', async () => {
    const services = makeServices();
    services.aiSuggestionRepository.findWithOptions.mockImplementation(
      async ({ status }: { status: unknown }) =>
        status === 'dismissed'
          ? [
              {
                id: 'sug-dismissed',
                payload: {
                  from_id: 'ana',
                  to_id: 'ben',
                  relation_type: 'knows',
                },
              },
            ]
          : []
    );
    const result = await run(
      services,
      { from_id: 'ana', to_id: 'ben', type: 'knows' },
      CALLER
    );
    expect(body(result)).toEqual({
      result: 'refused',
      reason: 'dismissed',
      message: expect.stringContaining('dismissed this link before'),
    });
    expectNothingWritten(services);
  });

  it('stamps the origin the assistant gave', async () => {
    const services = makeServices();
    await run(
      services,
      { from_id: 'ana', to_id: 'ben', type: 'knows', origin: 'user_request' },
      CALLER
    );
    const [input] =
      services.aiSuggestionRepository.createWithinPendingCap.mock.calls[0];
    expect(input.payload.provenance.origin).toBe('user_request');
  });

  it('answers a service failure with the generic failure text', async () => {
    const services = makeServices();
    services.aiSuggestionRepository.createWithinPendingCap.mockRejectedValue(
      new Error('SQLITE_BUSY')
    );
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const result = await run(
      services,
      { from_id: 'ana', to_id: 'ben', type: 'knows' },
      CALLER
    );
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain(HANDLER_FAILED_MESSAGE);
    expect(spy).toHaveBeenCalledWith('[agent] link-contacts failed: Error');
    spy.mockRestore();
  });
});

describe('holdsSameFact (the 95.1 matching)', () => {
  const fact = {
    from_id: 'a',
    to_id: 'b',
    relation_type: 'reports_to' as const,
  };

  it.each([
    [
      'the same direction',
      { from_id: 'a', to_id: 'b', relation_type: 'reports_to' },
      true,
    ],
    [
      'the inverse',
      { from_id: 'b', to_id: 'a', relation_type: 'manages' },
      true,
    ],
    [
      'the reverse of a directed type',
      { from_id: 'b', to_id: 'a', relation_type: 'reports_to' },
      false,
    ],
    [
      'another pair',
      { from_id: 'a', to_id: 'c', relation_type: 'reports_to' },
      false,
    ],
    ['no payload', null, false],
  ])('%s → %s', (_label, stored, expected) => {
    expect(holdsSameFact(stored, fact)).toBe(expected);
  });

  it('matches a symmetric type both ways and a one-way type in one direction only', () => {
    const knows = { from_id: 'a', to_id: 'b', relation_type: 'knows' as const };
    expect(
      holdsSameFact({ from_id: 'b', to_id: 'a', relation_type: 'knows' }, knows)
    ).toBe(true);
    const mentored = { ...knows, relation_type: 'mentored_by' as const };
    expect(
      holdsSameFact(
        { from_id: 'b', to_id: 'a', relation_type: 'mentored_by' },
        mentored
      )
    ).toBe(false);
  });
});

describe('link-contacts input schema (Story 95.7)', () => {
  const base = { from_id: 'a', to_id: 'b' };

  it('caps context at the free-text limit', () => {
    const at = (n: number) =>
      LINK_CONTACTS.input.safeParse({
        ...base,
        type: 'knows',
        context: 'x'.repeat(n),
      }).success;
    expect(at(LINK_CONTEXT_MAX_CHARS)).toBe(true);
    expect(at(LINK_CONTEXT_MAX_CHARS + 1)).toBe(false);
  });

  it('takes an optional origin; an unknown one becomes undefined, never a refusal', () => {
    const parse = (origin: unknown) =>
      LINK_CONTACTS.input.parse({ ...base, type: 'knows', origin }).origin;
    expect(parse('host_connector')).toBe('host_connector');
    expect(parse('telepathy')).toBeUndefined();
  });

  it.each(PERSON_RELATION_TYPES)('accepts the person type %s', (type) => {
    expect(LINK_CONTACTS.input.safeParse({ ...base, type }).success).toBe(true);
  });

  it.each(['works_at', 'met_at', 'formerly_at', 'colleagues', 'has_email'])(
    'refuses %s',
    (type) => {
      expect(LINK_CONTACTS.input.safeParse({ ...base, type }).success).toBe(
        false
      );
    }
  );
});
