// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 72.5 — per-tool behaviour under the agent read scope, through the
 * real catalog path (`registerCatalogEntry`: gate → scope → id check →
 * handler). The SQL meaning of "hidden" is covered against SQLite in
 * `tests/integration/mcp/agent-read-scope.integration.test.ts`; here the
 * stand-in read service treats the listed ids as out of scope.
 *
 * D3 collisions must answer byte for byte like the existing response they
 * mirror, and write nothing.
 */
import { describe, it, expect, vi } from 'vitest';

import { AGENT_CATALOG } from '../../../../src/mcp/catalog';
import type { AgentToolName } from '../../../../src/mcp/catalog';
import { createProposeContactHandler } from '../../../../src/mcp/plugins/contacts/tools/proposeContact';
import { HANDLER_FAILED_MESSAGE } from '../../../../src/shared/agentSurface/agentSurfaceTypes';
import { PRIVACY_UNCONFIRMED_MESSAGE } from '../../../../src/mcp/catalog/registerCatalog';
import {
  catalogRegistrar,
  captureTool,
  withoutEnvelope,
} from './contacts/mcpToolTestHelpers';
import { legacyAgentReads } from './legacyAgentReads';

const HIDDEN = 'hidden-id';
const notFound = (id: string) => ({
  content: [
    {
      type: 'text',
      text: `No PersonalFLOW record with id \`${id}\` was found.`,
    },
  ],
  isError: true,
  _meta: { via: 'PersonalFLOW' },
});

/** A service bag where every member and method is a spy that must not run. */
function untouchedServices() {
  const calls: string[] = [];
  const spyObject = (name: string) =>
    new Proxy(
      {},
      {
        get: (_t, prop) =>
          vi.fn(() => {
            calls.push(`${name}.${String(prop)}`);
            return Promise.resolve({ success: true, data: [] });
          }),
      }
    );
  const services: Record<string, unknown> = {
    entityService: spyObject('entityService'),
    relationshipService: spyObject('relationshipService'),
    searchService: spyObject('searchService'),
    contactWorkflowService: spyObject('contactWorkflowService'),
    contactRelationService: spyObject('contactRelationService'),
    tagNormalizationService: spyObject('tagNormalizationService'),
    duplicateDetectionService: spyObject('duplicateDetectionService'),
    crmSummaryService: spyObject('crmSummaryService'),
    insightsService: spyObject('insightsService'),
    noteFileService: spyObject('noteFileService'),
    repositoryManager: spyObject('repositoryManager'),
    aiSuggestionRepository: spyObject('aiSuggestionRepository'),
  };
  services.agentReadService = legacyAgentReads(services, { hidden: [HIDDEN] });
  return { services, calls };
}

/** Minimal valid arguments with every declared id set to `id`. */
function argsWithId(name: string, id: string): Record<string, unknown> {
  const base: Record<string, Record<string, unknown>> = {
    'add-note': { content: 'x' },
    'record-interaction': {
      occurred_at: '2026-01-01T00:00:00Z',
      source_ref: 'r',
    },
    'link-contacts': { type: 'knows' },
    'remove-relation': { ended_on: '2026-01-01' },
  };
  const entry = AGENT_CATALOG.find((e) => e.name === name)!;
  const declared = [
    ...((entry as { entity_id_args?: readonly string[] }).entity_id_args ?? []),
    ...((entry as { relation_id_args?: readonly string[] }).relation_id_args ??
      []),
  ];
  // eslint-disable-next-line security/detect-object-injection -- test table
  const args: Record<string, unknown> = { ...(base[name] ?? {}) };
  for (const key of declared) args[key] = id; // eslint-disable-line security/detect-object-injection
  return args;
}

const ID_TOOLS = AGENT_CATALOG.filter(
  (e) =>
    ((e as { entity_id_args?: readonly string[] }).entity_id_args?.length ??
      0) +
      ((e as { relation_id_args?: readonly string[] }).relation_id_args
        ?.length ?? 0) >
    0
).map((e) => e.name);

describe('pre-tool id check on every tool that takes an id', () => {
  it('covers the expected tools', () => {
    expect([...ID_TOOLS].sort()).toEqual(
      [
        'add-note',
        'common-connections',
        'find-duplicates',
        'find-path',
        'gap-analysis',
        'get-contact',
        'get-network',
        'get-relations',
        'link-contacts',
        'record-interaction',
        'remove-relation',
        'update-contact',
      ].sort()
    );
  });

  it.each(ID_TOOLS)(
    '%s: an out-of-scope id gets the not-found text and the tool never runs',
    async (name) => {
      const { services, calls } = untouchedServices();
      const { handler } = captureTool(
        catalogRegistrar(name as AgentToolName),
        services
      );
      const result = await handler(argsWithId(name, HIDDEN));
      expect(result).toEqual(notFound(HIDDEN));
      expect(calls).toEqual([]);
    }
  );

  it('refuses every tool when the scope cannot be built (fail closed)', async () => {
    const { services, calls } = untouchedServices();
    services.agentReadService = {
      buildScope: () => {
        throw new Error('no such table: entity_sensitivity');
      },
    };
    const { handler } = captureTool(catalogRegistrar('crm-summary'), services);
    expect(await handler({})).toEqual({
      content: [{ type: 'text', text: PRIVACY_UNCONFIRMED_MESSAGE }],
      isError: true,
      _meta: { via: 'PersonalFLOW' },
    });
    expect(calls).toEqual([]);
  });

  it('refuses without the raw error when the id check itself throws (review #2)', async () => {
    const { services, calls } = untouchedServices();
    const reads = services.agentReadService as Record<string, unknown>;
    services.agentReadService = {
      ...reads,
      buildScope: reads.buildScope,
      filterInScope: () =>
        Promise.reject(new Error('SQLITE_CORRUPT: SELECT id FROM entities')),
    };
    const { handler } = captureTool(catalogRegistrar('get-contact'), services);
    expect(await handler({ id: 'some-id' })).toEqual({
      content: [{ type: 'text', text: PRIVACY_UNCONFIRMED_MESSAGE }],
      isError: true,
      _meta: { via: 'PersonalFLOW' },
    });
    expect(calls).toEqual([]);
  });
});

describe('add-contact (D3, D6)', () => {
  const ARGS = {
    first_name: 'Carl',
    last_name: 'Secret',
    emails: ['carl@secret.example'],
  };

  function services(options: {
    hidden?: string[];
    hiddenCompanies?: string[];
  }) {
    const createContact = vi.fn();
    const s: Record<string, unknown> = {
      contactWorkflowService: { createContact, addNote: vi.fn() },
      entityService: {
        getEntity: vi.fn(async (id: string) => ({
          success: true,
          data: { id, type: 'Contact', properties: { first_name: 'Carl' } },
        })),
      },
    };
    s.agentReadService = legacyAgentReads(s, options);
    return { s, createContact };
  }

  const created = {
    success: true,
    data: {
      contact: {
        id: 'new-1',
        properties: { first_name: 'Carl', last_name: 'Secret' },
      },
    },
  };

  it('logs the cause of a genuine failure by name only (review #7)', async () => {
    const { s, createContact } = services({});
    const failure = new TypeError(
      'UNIQUE constraint failed: carl@secret.example'
    );
    createContact.mockRejectedValue(failure);
    const stderr = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const result = await captureTool(
        catalogRegistrar('add-contact'),
        s
      ).handler(ARGS);
      expect(result).toEqual({
        content: [{ type: 'text', text: HANDLER_FAILED_MESSAGE }],
        isError: true,
        _meta: { via: 'PersonalFLOW' },
      });
      const logged = stderr.mock.calls.map((c) => c.join(' ')).join('\n');
      expect(logged).toContain('add-contact failed: TypeError');
      expect(logged).not.toContain('carl@secret.example');
    } finally {
      stderr.mockRestore();
    }
  });

  it('check mode with a private duplicate answers like a genuine failure', async () => {
    const collision = services({ hidden: ['c-secret'] });
    collision.createContact.mockResolvedValueOnce({
      success: true,
      data: { duplicates_found: [{ id: 'c-secret' }] },
    });
    const { handler } = captureTool(
      catalogRegistrar('add-contact'),
      collision.s
    );
    const collided = await handler(ARGS);

    const genuine = services({});
    genuine.createContact.mockResolvedValueOnce({
      success: false,
      error: 'disk full',
    });
    const genuineHandler = captureTool(
      catalogRegistrar('add-contact'),
      genuine.s
    ).handler;
    const failed = await genuineHandler(ARGS);

    expect(collided).toEqual({
      content: [{ type: 'text', text: HANDLER_FAILED_MESSAGE }],
      isError: true,
      _meta: { via: 'PersonalFLOW' },
    });
    expect(JSON.stringify(collided)).toBe(JSON.stringify(failed));
    // Only the dry run ran: nothing was written.
    expect(collision.createContact).toHaveBeenCalledTimes(1);
    expect(collision.createContact.mock.calls[0][0].check_only).toBe(true);
  });

  it('check mode still shows visible duplicates', async () => {
    const visible = services({});
    visible.createContact.mockResolvedValueOnce({
      success: true,
      data: { duplicates_found: [{ id: 'c-visible' }] },
    });
    const { handler } = captureTool(catalogRegistrar('add-contact'), visible.s);
    const result = await handler(ARGS);
    const body = JSON.parse(result.content[0].text);
    expect(body.duplicates_found.map((d: { id: string }) => d.id)).toEqual([
      'c-visible',
    ]);
  });

  it('a company with a hidden Company key writes nothing, in both modes', async () => {
    for (const duplicate_handling of ['check', 'create_anyway'] as const) {
      const collision = services({ hiddenCompanies: ['acme'] });
      const { handler } = captureTool(
        catalogRegistrar('add-contact'),
        collision.s
      );
      const result = await handler({
        ...ARGS,
        company: ' Acme ',
        duplicate_handling,
      });
      expect(result).toEqual({
        content: [{ type: 'text', text: HANDLER_FAILED_MESSAGE }],
        isError: true,
        _meta: { via: 'PersonalFLOW' },
      });
      expect(collision.createContact).not.toHaveBeenCalled();
    }
  });

  it('create_anyway answers identically with or without a private duplicate (D6)', async () => {
    const run = async (hidden: string[]) => {
      const svc = services({ hidden });
      svc.createContact.mockResolvedValueOnce(created);
      const { handler } = captureTool(catalogRegistrar('add-contact'), svc.s);
      const result = await handler({
        ...ARGS,
        duplicate_handling: 'create_anyway',
      });
      expect(svc.createContact).toHaveBeenCalledTimes(1);
      expect(svc.createContact.mock.calls[0][0]).toMatchObject({
        skip_deduplication: true,
      });
      return result;
    };
    const withPrivate = await run(['c-secret']);
    const without = await run([]);
    expect(JSON.stringify(withPrivate)).toBe(JSON.stringify(without));
    expect(withPrivate.isError).toBeUndefined();
  });

  it('a thrown create answers with the same generic text', async () => {
    const svc = services({});
    svc.createContact.mockRejectedValueOnce(new Error('SQLITE_BUSY at /x'));
    const { handler } = captureTool(catalogRegistrar('add-contact'), svc.s);
    const result = await handler({
      ...ARGS,
      duplicate_handling: 'create_anyway',
    });
    expect(result.content[0].text).toBe(HANDLER_FAILED_MESSAGE);
  });
});

describe('update-contact (D3)', () => {
  function services(hiddenCompanies: string[]) {
    const s: Record<string, unknown> = {
      contactWorkflowService: {
        updateContact: vi.fn().mockResolvedValue({
          success: true,
          data: { contact: { id: 'c-1', properties: {} } },
        }),
      },
      contactRelationService: {
        findOrCreateCompany: vi.fn().mockResolvedValue(null),
        createWorksAtRelation: vi.fn(),
      },
      relationshipService: {
        getEntityRelations: vi
          .fn()
          .mockResolvedValue({ success: true, data: [] }),
      },
      tagNormalizationService: { normalizeEntityTags: vi.fn() },
    };
    s.agentReadService = legacyAgentReads(s, { hiddenCompanies });
    return s;
  }

  it('a hidden company gets the existing company-failure text, before any write', async () => {
    const collision = services(['acme']);
    const collided = await captureTool(
      catalogRegistrar('update-contact'),
      collision
    ).handler({ id: 'c-1', company: 'ACME', job_title: 'CTO' });

    const genuine = services([]);
    const failed = await captureTool(
      catalogRegistrar('update-contact'),
      genuine
    ).handler({ id: 'c-1', company: 'Nowhere' });

    expect(collided).toEqual({
      content: [
        {
          type: 'text',
          text: 'Error updating company: Failed to find or create company',
        },
      ],
      isError: true,
      _meta: { via: 'PersonalFLOW' },
    });
    expect(JSON.stringify(collided)).toBe(JSON.stringify(failed));
    expect(
      (collision.contactWorkflowService as any).updateContact
    ).not.toHaveBeenCalled();
    expect(
      (collision.contactRelationService as any).findOrCreateCompany
    ).not.toHaveBeenCalled();
  });

  it('a visible company on a contact whose employer is hidden is refused the same way, before any write (review #6)', async () => {
    const s = services([]);
    s.agentReadService = legacyAgentReads(s, { hiddenEmployers: ['c-1'] });
    const refused = await captureTool(
      catalogRegistrar('update-contact'),
      s
    ).handler({ id: 'c-1', company: 'Open Co', job_title: 'CTO' });

    const genuine = services([]);
    const failed = await captureTool(
      catalogRegistrar('update-contact'),
      genuine
    ).handler({ id: 'c-1', company: 'Nowhere' });

    expect(JSON.stringify(refused)).toBe(JSON.stringify(failed));
    expect(
      (s.contactWorkflowService as any).updateContact
    ).not.toHaveBeenCalled();
    expect(
      (s.contactRelationService as any).findOrCreateCompany
    ).not.toHaveBeenCalled();
    expect(
      (s.contactRelationService as any).createWorksAtRelation
    ).not.toHaveBeenCalled();
  });
});

describe('propose-contact (D3)', () => {
  function services(hidden: string[]) {
    const s: Record<string, unknown> = {
      searchService: {
        findByEmail: vi
          .fn()
          .mockResolvedValue({ success: true, data: [{ id: 'email-1' }] }),
      },
      relationshipService: {
        queryRelations: vi.fn().mockResolvedValue({
          success: true,
          data: [{ from_entity_id: 'c-secret', to_entity_id: 'email-1' }],
        }),
      },
      entityService: { getEntity: vi.fn() },
      aiSuggestionRepository: {
        findWithOptions: vi.fn().mockResolvedValue([]),
      },
      suggestionBlocklist: {
        findBlockedEmails: vi.fn().mockResolvedValue(new Set()),
      },
    };
    s.agentReadService = legacyAgentReads(s, { hidden });
    return s;
  }

  it('an address owned by a private contact answers like a dismissed one', async () => {
    const pipeline = { processDiscoveredContacts: vi.fn() };
    const register = catalogRegistrar('propose-contact', (s) =>
      createProposeContactHandler(s, async () => pipeline)
    );
    const collided = await captureTool(
      register,
      services(['c-secret'])
    ).handler({ email: 'Carl@Secret.example' });

    // The pipeline's own dismissed-or-pending answer for an unknown owner.
    const unowned = services([]);
    (unowned.searchService as any).findByEmail.mockResolvedValue({
      success: true,
      data: [],
    });
    pipeline.processDiscoveredContacts.mockResolvedValue({
      success: true,
      data: {
        total_discovered: 1,
        suggestions_created: 0,
        duplicates_skipped: 1,
        noise_filtered: 0,
      },
    });
    const dismissed = await captureTool(register, unowned).handler({
      email: 'Carl@Secret.example',
    });

    expect(JSON.stringify(collided)).toBe(JSON.stringify(dismissed));
    expect(withoutEnvelope(JSON.parse(collided.content[0].text))).toEqual({
      result: 'refused',
      reason: 'dismissed',
      legacy_status: 'already_pending_or_dismissed',
      email: 'carl@secret.example',
      message:
        'A suggestion for this address is already pending, or the user dismissed one before. Not re-proposed.',
    });
    // The collision wrote nothing: the pipeline ran only for the unowned case.
    expect(pipeline.processDiscoveredContacts).toHaveBeenCalledTimes(1);
  });
});

describe('in-handler not-found answers (review #8)', () => {
  /** The pre-check passes, then the scoped read finds nothing (a race). */
  function vanishingServices() {
    const s: Record<string, unknown> = {
      entityService: {
        getEntity: vi.fn().mockResolvedValue({ success: true, data: null }),
      },
      relationshipService: {
        getEntityRelations: vi
          .fn()
          .mockResolvedValue({ success: true, data: [] }),
      },
      duplicateDetectionService: { runFullScan: vi.fn() },
      repositoryManager: {},
    };
    s.agentReadService = legacyAgentReads(s);
    return s;
  }

  it.each([
    ['get-contact', { id: 'gone-id' }],
    ['get-network', { contact_id: 'gone-id' }],
    ['add-note', { contact_id: 'gone-id', content: 'x' }],
    ['find-duplicates', { contact_id: 'gone-id' }],
    [
      'record-interaction',
      {
        contact_id: 'gone-id',
        occurred_at: '2026-01-01T00:00:00Z',
        source_ref: 'r',
      },
    ],
    ['link-contacts', { from_id: 'gone-id', to_id: 'gone-id', type: 'knows' }],
  ] as const)('%s answers like the pre-check', async (name, args) => {
    const { handler } = captureTool(
      catalogRegistrar(name as AgentToolName),
      vanishingServices()
    );
    expect(await handler(args)).toEqual(notFound('gone-id'));
  });
});
