// SPDX-License-Identifier: EUPL-1.2
/**
 * pflow is an agent host: every command runs through the real
 * `setupCatalogTools` wiring (audit → `mcp_enabled` → catalog with the
 * `legacy-unnamed` host gate, scope check, response filter) over an
 * in-process SDK client. Services are stubs; the gates are not.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {
  connectAgentSession,
  toAgentCallResult,
  type AgentSession,
} from '../../../src/cli/lib/agentCall';
import { runAddNote } from '../../../src/cli/commands/add-note';
import { runCreateContact } from '../../../src/cli/commands/create-contact';
import { runNetwork } from '../../../src/cli/commands/network';
import { runSearch } from '../../../src/cli/commands/search';
import { runStatus } from '../../../src/cli/commands/status';
import { exitCodeForError } from '../../../src/cli/lib/output';
import {
  getMcpWriterLockDbPath,
  setMcpWriterLockDbPath,
  WRITER_LOCK_DENIED_MESSAGE,
} from '../../../src/mcp/consent';
import {
  acquireElectronWriterLock,
  releaseWriterLock,
  tryAcquireMcpWriterLock,
} from '../../../src/database/dbWriterLock';
import { recordNotFoundResponse } from '../../../src/mcp/utils';
import {
  agentErrorResult,
  HANDLER_FAILED_MESSAGE,
} from '../../../src/shared/agentSurface/agentSurfaceTypes';
import {
  legacyAgentReads,
  withLegacyAgentReads,
} from '../mcp/plugins/legacyAgentReads';

type HostState = 'none' | 'pending' | 'enabled' | 'revoked';

interface StubOptions {
  mcpEnabled?: boolean;
  host?: HostState;
  hidden?: string[];
  /** Which process holds `{db}.writer.lock`: this one (mcp), the app, or none. */
  lock?: 'mcp' | 'electron' | 'none';
}

const CONTACT = {
  id: 'c1',
  type: 'Contact',
  properties: { first_name: 'Ada', last_name: 'Lovelace' },
};

const tempDirs: string[] = [];
const sessions: AgentSession[] = [];

afterEach(async () => {
  for (const session of sessions.splice(0)) await session.close();
  for (const dir of tempDirs.splice(0)) {
    releaseWriterLock(path.join(dir, 'db.sqlite'), 'mcp');
    fs.rmSync(dir, { recursive: true, force: true });
  }
  setMcpWriterLockDbPath(null);
});

function grantRow() {
  return {
    host_id: 'legacy-unnamed',
    display_name: null,
    tool_modes: {},
    merge_mode: 'off',
    redacted_fields: [],
    summaries_only: false,
    created_at: 't',
    updated_at: 't',
  };
}

function makeServices(options: StubOptions = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pflow-agent-gate-'));
  tempDirs.push(dir);
  const dbPath = path.join(dir, 'db.sqlite');
  const lock = options.lock ?? 'mcp';
  if (lock === 'mcp') tryAcquireMcpWriterLock(dbPath);
  if (lock === 'electron') acquireElectronWriterLock(dbPath);

  const host = options.host ?? 'enabled';
  const audit = { logEvent: vi.fn().mockResolvedValue({ success: true }) };
  const stubs = {
    db: { getDbPath: () => dbPath },
    auditLogService: audit,
    settingsService: {
      getSetting: vi.fn(async () => ({
        success: true,
        data: options.mcpEnabled ?? true,
      })),
    },
    consentService: {
      getHostConsent: vi.fn(async () => ({
        success: true,
        data: {
          granted: host !== 'pending',
          revoked_at: host === 'revoked' ? 't' : null,
        },
      })),
    },
    repositoryManager: {
      getAgentHostGrantRepository: () => ({
        get: () => (host === 'none' ? null : grantRow()),
      }),
    },
    entityService: {
      getEntity: vi.fn(async (id: string) =>
        id === CONTACT.id
          ? { success: true, data: CONTACT }
          : { success: false, data: null }
      ),
      queryEntities: vi.fn(async () => ({
        success: true,
        data: { entities: [CONTACT], total: 1 },
      })),
    },
    searchService: {
      hybridSearch: vi.fn(async () => ({
        success: true,
        data: [{ entity: CONTACT, score: 0.9 }],
      })),
    },
    relationshipService: {
      getEntityRelations: vi.fn(async () => ({ success: true, data: [] })),
    },
    crmSummaryService: {
      getCrmSummaryCounts: vi.fn(async () => ({
        success: true,
        data: {
          total_relationships: 3,
          top_tags: [],
          orphan_contacts: 0,
          contacts_missing_info: 0,
        },
      })),
    },
    contactWorkflowService: {
      addNote: vi.fn(async () => ({ success: true, data: { id: 'n1' } })),
      createContact: vi.fn(async () => ({
        success: true,
        data: { contact: CONTACT },
      })),
    },
    // Story 77.4: add-contact queues a proposal instead of creating.
    aiSuggestionRepository: {
      findWithOptions: vi.fn(async () => []),
      create: vi.fn(async () => ({ id: 's1' })),
      createWithinPendingCap: vi.fn(async () => ({ id: 's1' })),
    },
    suggestionBlocklist: {
      findBlockedEmails: vi.fn(async () => new Set<string>()),
    },
    proposalDuplicateMatcher: {
      findPossibleDuplicate: vi.fn(async () => null as string | null),
    },
  };
  const services = withLegacyAgentReads(stubs, { hidden: options.hidden });
  return { stubs, services, audit, dbPath };
}

async function connect(options: StubOptions = {}) {
  const built = makeServices(options);
  const session = await connectAgentSession(built.services as any);
  sessions.push(session);
  return { ...built, session };
}

function auditedTools(audit: { logEvent: ReturnType<typeof vi.fn> }) {
  return audit.logEvent.mock.calls.map(([, , meta]) =>
    JSON.parse(meta.metadata_json)
  );
}

describe('pflow agent session — happy paths through the catalog', () => {
  it('search → search-graph: scoped results with the agent envelope', async () => {
    const { session, stubs } = await connect();
    const result = await runSearch(session, 'standalone', {
      query: 'ada',
      limit: 5,
    });

    expect(result.ok).toBe(true);
    const data = (result as any).data;
    expect(data.total).toBe(1);
    expect(data.results[0]).toMatchObject({ id: 'c1', first_name: 'Ada' });
    expect(data.via).toBe('PersonalFLOW');
    expect(data.entity_refs).toEqual([{ id: 'c1', type: 'Contact' }]);
    expect(stubs.searchService.hybridSearch).toHaveBeenCalledWith(
      expect.objectContaining({ query: 'ada', top_k: 5 })
    );
  });

  it('status reports crm-summary counts and agent_access ok', async () => {
    const { session } = await connect();
    const result = await runStatus(session, 'standalone', '/db');
    const data = (result as any).data;
    expect(result.ok).toBe(true);
    expect(data).toMatchObject({
      mode: 'standalone',
      db_path: '/db',
      agent_access: 'ok',
    });
    expect(data.summary).toMatchObject({
      total_contacts: 1,
      total_relationships: 3,
    });
  });

  it('add-note writes while this process holds the writer lock', async () => {
    const { session, stubs, dbPath } = await connect({ lock: 'mcp' });
    expect(getMcpWriterLockDbPath()).toBe(dbPath);

    const result = await runAddNote(session, 'standalone', {
      entity_id: 'c1',
      content: 'Met at VivaTech',
    });

    expect(result.ok).toBe(true);
    expect((result as any).data.contact.id).toBe('c1');
    expect(stubs.contactWorkflowService.addNote).toHaveBeenCalledWith(
      expect.objectContaining({ contactId: 'c1', content: 'Met at VivaTech' })
    );
  });

  it('create-contact proposes through the catalog; a possible duplicate is a flagged proposal, not an error', async () => {
    const { session, stubs } = await connect();
    stubs.proposalDuplicateMatcher.findPossibleDuplicate.mockResolvedValueOnce(
      CONTACT.id
    );

    const result = await runCreateContact(
      session,
      'standalone',
      { first_name: 'Ada' },
      false
    );

    expect(result.ok).toBe(true);
    expect((result as any).data).toMatchObject({
      result: 'proposed',
      possible_duplicate_of: CONTACT.id,
    });
    // Story 77.4: queued for approval, never created directly.
    expect(stubs.contactWorkflowService.createContact).not.toHaveBeenCalled();
  });

  it('closing the session clears the writer-lock path', async () => {
    const { session } = await connect();
    sessions.pop();
    await session.close();
    expect(getMcpWriterLockDbPath()).toBeNull();
  });
});

describe('pflow agent session — the gates bind', () => {
  it('(a) mcp_enabled off → MCP_DISABLED, no service runs, status still succeeds', async () => {
    const { session, stubs } = await connect({ mcpEnabled: false });

    const search = await runSearch(session, 'standalone', { query: 'ada' });
    expect(search.ok).toBe(false);
    expect((search as any).error.code).toBe('MCP_DISABLED');
    expect(exitCodeForError('MCP_DISABLED')).toBe(1);

    const note = await runAddNote(session, 'standalone', {
      entity_id: 'c1',
      content: 'x',
    });
    expect((note as any).error.code).toBe('MCP_DISABLED');

    const status = await runStatus(session, 'standalone', '/db');
    expect(status.ok).toBe(true);
    expect((status as any).data.agent_access).toBe('MCP_DISABLED');
    expect((status as any).data.summary).toBeUndefined();

    expect(stubs.searchService.hybridSearch).not.toHaveBeenCalled();
    expect(stubs.contactWorkflowService.addNote).not.toHaveBeenCalled();
    expect(stubs.entityService.queryEntities).not.toHaveBeenCalled();
  });

  it.each([
    ['none', 'HOST_NOT_ENABLED'],
    ['pending', 'HOST_NOT_ENABLED'],
    ['revoked', 'CONSENT_REVOKED'],
  ] as const)(
    '(b) legacy-unnamed host %s → %s, no service runs',
    async (host, code) => {
      const { session, stubs } = await connect({ host });
      const result = await runNetwork(session, 'standalone', {
        entity_id: 'c1',
        depth: 1,
      });
      expect(result.ok).toBe(false);
      expect((result as any).error.code).toBe(code);
      expect(exitCodeForError(code)).toBe(1);
      expect(stubs.entityService.getEntity).not.toHaveBeenCalled();
      expect(
        stubs.relationshipService.getEntityRelations
      ).not.toHaveBeenCalled();
    }
  );

  it('(c) an id outside the agent scope is refused by the pre-tool check; the tool never runs', async () => {
    const { stubs } = makeServices();
    // Spy on the reads themselves: each handler's first read is
    // `getEntity`, so only the scope check can keep it from running.
    const reads = legacyAgentReads(stubs, { hidden: ['c1'] }) as any;
    const filterInScope = vi.spyOn(reads, 'filterInScope');
    const getEntity = vi.spyOn(reads, 'getEntity');
    const session = await connectAgentSession({
      ...stubs,
      agentReadService: reads,
    } as any);
    sessions.push(session);

    const note = await runAddNote(session, 'standalone', {
      entity_id: 'c1',
      content: 'x',
    });
    expect(note.ok).toBe(false);
    expect((note as any).error.code).toBe('ENTITY_NOT_FOUND');
    expect(exitCodeForError('ENTITY_NOT_FOUND')).toBe(1);

    const network = await runNetwork(session, 'standalone', {
      entity_id: 'c1',
      depth: 2,
    });
    expect((network as any).error.code).toBe('ENTITY_NOT_FOUND');

    expect(filterInScope).toHaveBeenCalledTimes(2);
    expect(filterInScope.mock.calls[0][1]).toEqual(['c1']);
    expect(getEntity).not.toHaveBeenCalled();
    expect(stubs.contactWorkflowService.addNote).not.toHaveBeenCalled();
    expect(stubs.relationshipService.getEntityRelations).not.toHaveBeenCalled();
  });

  it('(d) every call is audited, refusals with their code', async () => {
    const { session, audit } = await connect({ mcpEnabled: true });
    await runSearch(session, 'standalone', { query: 'ada' });
    await runAddNote(session, 'standalone', { entity_id: 'zz', content: 'x' });

    const entries = auditedTools(audit);
    expect(entries.map((e) => e.tool)).toEqual(['search-graph', 'add-note']);
    expect(entries[0].outcome).toBe('succeeded');
    expect(entries[0].arg_shape).toEqual({ query: 'string(3)' });
    expect(entries[1].outcome).toBe('failed');
  });

  it('(d) audit wraps the mcp_enabled gate: a refused call is recorded with MCP_DISABLED', async () => {
    const { session, audit } = await connect({ mcpEnabled: false });
    await runStatus(session, 'standalone', '/db');
    const [entry] = auditedTools(audit);
    expect(entry).toMatchObject({
      tool: 'crm-summary',
      outcome: 'failed',
      error_code: 'MCP_DISABLED',
    });
  });

  it.each(['electron', 'none'] as const)(
    '(e) a write without the writer lock (%s holds it) is refused TOOL_OFF',
    async (lock) => {
      const { session, stubs } = await connect({ lock });
      const result = await runCreateContact(
        session,
        'standalone',
        { first_name: 'Ada' },
        true
      );
      expect(result.ok).toBe(false);
      expect((result as any).error).toEqual({
        code: 'TOOL_OFF',
        message: WRITER_LOCK_DENIED_MESSAGE,
      });
      expect(stubs.contactWorkflowService.createContact).not.toHaveBeenCalled();
    }
  );

  it('(e) reads still run without the writer lock', async () => {
    const { session } = await connect({ lock: 'electron' });
    const result = await runSearch(session, 'standalone', { query: 'ada' });
    expect(result.ok).toBe(true);
  });

  it('a name the catalog does not register is refused NOT_AVAILABLE_TO_HOSTS', async () => {
    const { session } = await connect();
    const result = await session.call('delete-contact' as any, { id: 'c1' });
    expect(result).toMatchObject({
      isError: true,
      code: 'NOT_AVAILABLE_TO_HOSTS',
    });
  });

  it('arguments are validated by the SDK against the catalog schema', async () => {
    const { session, stubs } = await connect();
    const result = await session.call('get-network', {
      contact_id: 'c1',
      depth: 5,
    });
    expect(result.isError).toBe(true);
    expect(stubs.entityService.getEntity).not.toHaveBeenCalled();
  });
});

describe('toAgentCallResult', () => {
  it('parses a success text as JSON, keeping non-JSON text as is', () => {
    expect(
      toAgentCallResult({ content: [{ type: 'text', text: '{"a":1}' }] })
    ).toEqual({ isError: false, data: { a: 1 } });
    expect(
      toAgentCallResult({ content: [{ type: 'text', text: 'plain' }] })
    ).toEqual({ isError: false, data: 'plain' });
  });

  it('reads a typed code and its message', () => {
    expect(
      toAgentCallResult(agentErrorResult('TOOL_OFF', 'off for this session'))
    ).toEqual({
      isError: true,
      code: 'TOOL_OFF',
      message: 'off for this session',
    });
  });

  it('maps the not-found text to ENTITY_NOT_FOUND and anything else to INTERNAL_ERROR (exit 2)', () => {
    expect(toAgentCallResult(recordNotFoundResponse('x9'))).toMatchObject({
      code: 'ENTITY_NOT_FOUND',
    });
    const failed = toAgentCallResult({
      isError: true,
      content: [{ type: 'text', text: HANDLER_FAILED_MESSAGE }],
    });
    expect(failed).toEqual({
      isError: true,
      code: 'INTERNAL_ERROR',
      message: HANDLER_FAILED_MESSAGE,
    });
    expect(exitCodeForError('INTERNAL_ERROR')).toBe(2);
    expect(toAgentCallResult({ isError: true })).toMatchObject({
      code: 'INTERNAL_ERROR',
      message: '',
    });
  });
});
