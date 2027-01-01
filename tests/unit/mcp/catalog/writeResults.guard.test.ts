// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 77.1: every agent write tool answers through `writeResults.ts`, the
 * one source of result codes. This guard fails when a write tool:
 *
 * - is added to the catalog without being listed in `AGENT_WRITE_TOOLS`;
 * - builds a non-error result outside the module (a bare `textResponse`);
 * - returns a `result` / `reason` the module does not define.
 */
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it, expect, vi } from 'vitest';
import { AGENT_CATALOG } from '../../../../src/mcp/catalog';
import {
  AGENT_WRITE_TOOLS,
  WRITE_REFUSAL_REASONS,
  WRITE_RESULT_CODES,
  applied,
  countBatchResults,
  isWriteBatchResult,
  isWriteItemResult,
  proposed,
  readWriteResultBody,
  refused,
  writeBatchResponse,
  writeResultAuditReason,
  writeResultResponse,
} from '../../../../src/mcp/catalog/writeResults';
import type { AgentToolResult } from '../../../../src/mcp/catalog/handlerTypes';
import { createAddNoteHandler } from '../../../../src/mcp/plugins/contacts/tools/addNote';
import { createRecordInteractionHandler } from '../../../../src/mcp/plugins/contacts/tools/recordInteraction';
import { createLinkContactsHandler } from '../../../../src/mcp/plugins/relationships/tools/linkContacts';
import { createRemoveRelationHandler } from '../../../../src/mcp/plugins/relationships/tools/removeRelation';
import { TOOL_FIXTURES } from './responseFilter/toolFixtures';

// The shared setup mocks `fs`; read the real tree through CJS require.
const require_ = createRequire(import.meta.url);
const { readFileSync } = require_('node:fs') as typeof import('node:fs');
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../../../..');

/** Where each write tool's handler lives. */
const HANDLER_FILES: Record<(typeof AGENT_WRITE_TOOLS)[number], string> = {
  'add-contact': 'src/mcp/plugins/contacts/tools/addContact.ts',
  'update-contact': 'src/mcp/plugins/contacts/tools/updateContact.ts',
  'add-note': 'src/mcp/plugins/contacts/tools/addNote.ts',
  'record-interaction': 'src/mcp/plugins/contacts/tools/recordInteraction.ts',
  'link-contacts': 'src/mcp/plugins/relationships/tools/linkContacts.ts',
  'remove-relation': 'src/mcp/plugins/relationships/tools/removeRelation.ts',
  'propose-contact': 'src/mcp/plugins/contacts/tools/proposeContact.ts',
  'propose-batch': 'src/mcp/plugins/contacts/tools/proposeBatch.ts',
};

/** Story 77.3: tools that answer one result per input item. */
const BATCH_TOOLS: ReadonlySet<string> = new Set(['propose-batch']);

function expectWriteResult(result: AgentToolResult): void {
  expect(result.isError).toBeUndefined();
  const body = readWriteResultBody(result);
  expect(isWriteItemResult(body), JSON.stringify(body)).toBe(true);
}

describe('writeResults vocabulary', () => {
  it('closes the result codes and the refusal reasons', () => {
    expect(WRITE_RESULT_CODES).toEqual(['applied', 'proposed', 'refused']);
    expect(WRITE_REFUSAL_REASONS).toEqual([
      'dismissed',
      'already_contact',
      'already_pending',
      'invalid',
      'over_limit',
      'human_owned',
      'tool_off',
      'not_available_to_hosts',
      'pending_cap',
      'already_recorded',
    ]);
  });

  it('builds well-formed items', () => {
    expect(isWriteItemResult(applied({ a: 1 }))).toBe(true);
    expect(isWriteItemResult(proposed('sug-1', {}))).toBe(true);
    expect(isWriteItemResult(refused('pending_cap', {}))).toBe(true);
  });

  it.each([
    [{ result: 'written' }],
    [{ result: 'refused' }],
    [{ result: 'refused', reason: 'nope' }],
    [{ result: 'proposed' }],
    [{ result: 'proposed', suggestion_id: null }],
    [{ result: 'applied', reason: 'invalid' }],
    [{ status: 'proposed' }],
    [null],
  ])('rejects %j', (body) => {
    expect(isWriteItemResult(body)).toBe(false);
  });

  it('names pending_cap as the only audit override', () => {
    expect(
      writeResultAuditReason(writeResultResponse(refused('pending_cap', {})))
    ).toBe('pending_cap');
    expect(
      writeResultAuditReason(writeResultResponse(refused('dismissed', {})))
    ).toBeNull();
    expect(
      writeResultAuditReason(writeResultResponse(proposed('sug-1', {})))
    ).toBeNull();
    expect(
      writeResultAuditReason({
        content: [{ type: 'text', text: '{"result":"refused"' }],
      })
    ).toBeNull();
    expect(
      writeResultAuditReason({
        content: [{ type: 'text', text: 'pending_cap' }],
        isError: true,
      })
    ).toBeNull();
  });
});

describe('writeResults batch answers (Story 77.3)', () => {
  const items = [
    { index: 0, ...proposed('sug-1', {}) },
    { index: 1, ...refused('dismissed', {}) },
    { index: 2, ...refused('dismissed', {}) },
  ];

  it('tallies proposed items and refusals by reason', () => {
    expect(countBatchResults(items)).toEqual({
      proposed: 1,
      refused_by_reason: { dismissed: 2 },
      errors: 0,
    });
  });

  it('counts the items carrying an error', () => {
    const failed = [
      ...items,
      { index: 3, ...refused('invalid', {}), error: 'write failed' },
      { index: 4, result: 'proposed' as const, error: 'id not read back' },
    ];
    const counts = countBatchResults(failed as any);
    expect(counts).toEqual({
      proposed: 2,
      refused_by_reason: { dismissed: 2, invalid: 1 },
      errors: 2,
    });
    // A proposed item without an id is well-formed only with its error.
    expect(isWriteBatchResult({ results: failed, counts, message: 'm' })).toBe(
      true
    );
    const silent = [{ index: 0, result: 'proposed' }];
    expect(
      isWriteBatchResult({
        results: silent,
        counts: countBatchResults(silent as any),
        message: 'm',
      })
    ).toBe(false);
  });

  it('accepts a batch whose indexes are positions and whose counts add up', () => {
    expect(
      isWriteBatchResult({
        results: items,
        counts: countBatchResults(items),
        message: 'm',
      })
    ).toBe(true);
  });

  it.each([
    ['an item out of position', { results: [{ ...items[1], index: 1 }] }],
    [
      'an unknown reason',
      { results: [{ index: 0, result: 'refused', reason: 'nope' }] },
    ],
    [
      'counts that do not add up',
      {
        results: items,
        counts: { proposed: 2, refused_by_reason: { dismissed: 2 }, errors: 0 },
      },
    ],
    [
      'a wrong error count',
      {
        results: items,
        counts: { proposed: 1, refused_by_reason: { dismissed: 2 }, errors: 1 },
      },
    ],
    [
      'no results',
      { counts: { proposed: 0, refused_by_reason: {}, errors: 0 } },
    ],
  ])('rejects %s', (_label, body: Record<string, unknown>) => {
    const results = (body.results ?? []) as typeof items;
    expect(
      isWriteBatchResult({
        counts: countBatchResults(results),
        message: 'm',
        ...body,
      })
    ).toBe(false);
  });

  it('audits a batch pending_cap when any item was capped, compact JSON', () => {
    const capped = [...items, { index: 3, ...refused('pending_cap', {}) }];
    const response = writeBatchResponse({
      results: capped,
      counts: countBatchResults(capped),
      message: 'm',
    });
    expect(response.content[0].text).not.toContain('\n');
    expect(writeResultAuditReason(response)).toBe('pending_cap');
    expect(
      writeResultAuditReason(
        writeBatchResponse({
          results: items,
          counts: countBatchResults(items),
          message: 'm',
        })
      )
    ).toBeNull();
  });

  it('audits a batch refused whole over_limit, which keeps the batch shape', () => {
    const response = writeBatchResponse({
      result: 'refused',
      reason: 'over_limit',
      results: [],
      counts: countBatchResults([]),
      message: 'm',
    });
    expect(isWriteBatchResult(readWriteResultBody(response))).toBe(true);
    expect(writeResultAuditReason(response)).toBe('over_limit');
  });
});

describe('every agent write tool answers through writeResults.ts', () => {
  it('lists every write and propose-only catalog entry, and only those', () => {
    expect([...AGENT_WRITE_TOOLS].sort()).toEqual(
      AGENT_CATALOG.filter((e) => e.class !== 'read')
        .map((e) => e.name)
        .sort()
    );
  });

  it.each(AGENT_WRITE_TOOLS)(
    '%s builds its non-error results with the module only',
    (tool) => {
      // eslint-disable-next-line security/detect-object-injection -- closed tool list
      const source = readFileSync(join(ROOT, HANDLER_FILES[tool]), 'utf8');
      expect(source).toContain("from '../../../catalog/writeResults'");
      expect(source).toContain(
        BATCH_TOOLS.has(tool) ? 'writeBatchResponse(' : 'writeResultResponse('
      );
      expect(source).not.toMatch(/\btextResponse\(/);
    }
  );

  it.each(AGENT_WRITE_TOOLS)(
    '%s: its response-filter fixture is a well-formed item (or batch)',
    (tool) => {
      // eslint-disable-next-line security/detect-object-injection -- closed tool list
      const fixture = TOOL_FIXTURES[tool];
      expect(
        BATCH_TOOLS.has(tool)
          ? isWriteBatchResult(fixture)
          : isWriteItemResult(fixture)
      ).toBe(true);
    }
  );

  const scope = {} as any;
  const contact = {
    id: 'c-1',
    type: 'Contact',
    properties: { first_name: 'Ada', last_name: 'Lovelace' },
  };

  it('add-note returns applied', async () => {
    const handler = createAddNoteHandler({
      agentReadService: { getEntity: vi.fn().mockResolvedValue(contact) },
      contactWorkflowService: {
        addNote: vi.fn().mockResolvedValue({ success: true }),
      },
    } as any);
    expectWriteResult(
      await handler({ contact_id: 'c-1', content: 'hi' } as any, { scope })
    );
  });

  it('record-interaction returns applied', async () => {
    const repo = {
      recordInteraction: vi.fn(),
      getLatestInteraction: vi.fn().mockReturnValue(null),
    };
    const handler = createRecordInteractionHandler({
      agentReadService: { getEntity: vi.fn().mockResolvedValue(contact) },
      repositoryManager: { getContactInteractionRepository: () => repo },
    } as any);
    expectWriteResult(
      await handler(
        {
          contact_id: 'c-1',
          occurred_at: '2026-11-01T00:00:00Z',
          source_ref: 'msg-1',
        } as any,
        { scope }
      )
    );
  });

  it('link-contacts returns proposed (Story 95.7)', async () => {
    const handler = createLinkContactsHandler({
      agentReadService: {
        getEntity: vi.fn().mockResolvedValue(contact),
        findRecordedPersonFact: vi.fn().mockResolvedValue(null),
      },
      relationProposalService: {
        findQueuedProposal: vi.fn().mockResolvedValue(null),
        propose: vi
          .fn()
          .mockResolvedValue({ status: 'created', suggestion_id: 'sug-1' }),
      },
    } as any);
    expectWriteResult(
      await handler({ from_id: 'c-1', to_id: 'c-2', type: 'knows' } as any, {
        scope,
      })
    );
  });

  it('remove-relation returns applied', async () => {
    const handler = createRemoveRelationHandler({
      relationshipService: {
        endRelation: vi.fn().mockResolvedValue({ success: true }),
      },
    } as any);
    expectWriteResult(
      await handler({ relation_id: 'r-1', ended_on: '2026-11-23' } as any, {
        scope,
      })
    );
  });
});
