// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 77.3: propose-batch — 1–500 people in one call, one 77.1 result per
 * item in input order, each through propose-contact's own per-item path.
 * Called directly with stub services (the ledger path; the dispatcher fills
 * `caller`).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../../../../../src/utils/logger', () => ({
  logger: { warn: vi.fn(), info: vi.fn(), debug: vi.fn(), error: vi.fn() },
}));

const { yieldSpy } = vi.hoisted(() => ({ yieldSpy: vi.fn() }));
vi.mock('../../../../../../src/utils/yieldToEventLoop', () => ({
  yieldToEventLoop: () => {
    yieldSpy();
    return Promise.resolve();
  },
}));

import { createProposeBatchHandler } from '../../../../../../src/mcp/plugins/contacts/tools/proposeBatch';
import { PROPOSE_BATCH } from '../../../../../../src/mcp/catalog/entries';
import {
  isWriteBatchResult,
  writeResultAuditReason,
} from '../../../../../../src/mcp/catalog/writeResults';

const caller = {
  host_id: 'claude-code',
  session_id: 'sess-1',
  at: '2026-11-27T10:00:00.000Z',
};
const scope = { scope: 'token' } as any;

/** A one-contact pipeline run that created `id`. */
function created(id: string) {
  return {
    success: true,
    data: {
      total_discovered: 1,
      suggestions_created: 1,
      duplicates_skipped: 0,
      noise_filtered: 0,
      pending_cap_refused: 0,
      suggestion_ids: [id],
      outcomes: [{ status: 'created', suggestion_id: id }],
    },
  };
}

function cappedRun() {
  return {
    success: true,
    data: {
      total_discovered: 1,
      suggestions_created: 0,
      duplicates_skipped: 0,
      noise_filtered: 0,
      pending_cap_refused: 1,
      suggestion_ids: [],
      outcomes: [{ status: 'pending_cap' }],
    },
  };
}

describe('propose-batch (Story 77.3)', () => {
  let pipeline: any;
  let services: any;
  let created_count: number;

  async function call(args: Record<string, unknown>, withCaller = true) {
    const handler = createProposeBatchHandler(services, {
      loadPipeline: async () => pipeline,
      loadCompanyExtractor: async () => ({
        extractCompanyFromEmail: () => null,
      }),
    });
    const result = await handler(args as any, {
      scope,
      ...(withCaller ? { caller } : {}),
    });
    return {
      result,
      body: result.isError ? null : JSON.parse(result.content[0].text),
    };
  }

  beforeEach(() => {
    yieldSpy.mockClear();
    created_count = 0;
    pipeline = {
      processDiscoveredContacts: vi.fn(async () =>
        created(`sug-${++created_count}`)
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
        getEntity: vi.fn().mockResolvedValue(null),
      },
      aiSuggestionRepository: {
        findWithOptions: vi.fn().mockResolvedValue([]),
      },
    };
  });

  it('mixed batch: one result per item, in input order, with 77.1 codes and the 77.2 flag', async () => {
    services.agentReadService.resolveContactIdByEmail.mockImplementation(
      async (_scope: unknown, email: string) =>
        email === 'known@acme.example'
          ? { status: 'visible', id: 'c-known' }
          : { status: 'none' }
    );
    services.aiSuggestionRepository.findWithOptions.mockImplementation(
      async (opts: any) =>
        opts.status === 'pending'
          ? [{ id: 'sug-pending', payload: { email: 'waiting@x.example' } }]
          : [{ id: 'sug-gone', payload: { email: 'gone@x.example' } }]
    );
    services.proposalDuplicateMatcher.findPossibleDuplicate.mockImplementation(
      async (_scope: unknown, person: { email: string }) =>
        person.email === 'jon.smith@new.example' ? 'c-john' : null
    );

    const { result, body } = await call({
      origin: 'host_connector',
      items: [
        { email: 'new@x.example', name: 'New Person' },
        { email: 'known@acme.example' },
        { email: 'waiting@x.example' },
        { email: 'gone@x.example' },
        { email: 'jon.smith@new.example', name: 'Jon Smith' },
      ],
    });

    expect(result.isError).toBeUndefined();
    expect(body.results).toEqual([
      {
        index: 0,
        email: 'new@x.example',
        result: 'proposed',
        suggestion_id: 'sug-1',
      },
      {
        index: 1,
        email: 'known@acme.example',
        result: 'refused',
        reason: 'already_contact',
        contact: { id: 'c-known' },
      },
      {
        index: 2,
        email: 'waiting@x.example',
        result: 'refused',
        reason: 'already_pending',
        suggestion_id: 'sug-pending',
      },
      {
        index: 3,
        email: 'gone@x.example',
        result: 'refused',
        reason: 'dismissed',
      },
      {
        index: 4,
        email: 'jon.smith@new.example',
        result: 'proposed',
        suggestion_id: 'sug-2',
        possible_duplicate_of: 'c-john',
      },
    ]);
    expect(body.counts).toEqual({
      proposed: 2,
      refused_by_reason: {
        already_contact: 1,
        already_pending: 1,
        dismissed: 1,
      },
      errors: 0,
    });
    expect(typeof body.message).toBe('string');
    expect(isWriteBatchResult(body)).toBe(true);
    // Compact JSON: one shared message, no per-item message or legacy status.
    expect(result.content[0].text).not.toContain('\n');
    expect(result.content[0].text).not.toContain('legacy_status');
    for (const item of body.results) expect(item).not.toHaveProperty('message');
  });

  it('stamps every proposal with propose-batch provenance and the call origin', async () => {
    await call({
      origin: 'host_connector',
      items: [{ email: 'a@x.example' }, { email: 'b@x.example' }],
    });
    const stamps = pipeline.processDiscoveredContacts.mock.calls.map(
      (c: any[]) => c[3]
    );
    expect(stamps).toEqual([
      {
        provenance: {
          host_id: 'claude-code',
          session_id: 'sess-1',
          tool: 'propose-batch',
          origin: 'host_connector',
          at: caller.at,
        },
      },
      expect.objectContaining({
        provenance: expect.objectContaining({ tool: 'propose-batch' }),
      }),
    ]);
    expect(pipeline.processDiscoveredContacts.mock.calls[0][2]).toBe(
      'agent:claude-code'
    );
  });

  it('reads the pending / dismissed sets and the blocklist once per batch, not per item', async () => {
    const items = Array.from({ length: 30 }, (_, i) => ({
      email: `p${i}@x.example`,
    }));
    const { body } = await call({ items });

    expect(body.results).toHaveLength(30);
    // One pending scan and one dismissed scan for the whole call (the
    // pipeline's id lookup is not needed: it returns the id). Before each
    // write, only rows created since those reads are re-checked, for that
    // one address.
    const calls =
      services.aiSuggestionRepository.findWithOptions.mock.calls.map(
        (c: any[]) => c[0]
      );
    const wide = calls.filter((o: any) => o.limit === 10000);
    expect(wide.map((o: any) => o.status).sort()).toEqual([
      'dismissed',
      'pending',
    ]);
    const rechecks = calls.filter((o: any) => o.createdSince);
    expect(rechecks).toHaveLength(30);
    expect(rechecks[0]).toMatchObject({
      status: ['pending', 'deferred'],
      payloadEmail: 'p0@x.example',
    });
    expect(calls).toHaveLength(32);
    expect(
      services.suggestionBlocklist.findBlockedEmails
    ).toHaveBeenCalledTimes(1);
    expect(
      services.suggestionBlocklist.findBlockedEmails.mock.calls[0][0]
    ).toHaveLength(30);
    // The pipeline never scans either: each run gets the prefetched set.
    for (const c of pipeline.processDiscoveredContacts.mock.calls) {
      expect(c[4]).toEqual({ existing: expect.any(Set) });
    }
  });

  it('runs items one after another, yielding to the event loop between them', async () => {
    let inFlight = 0;
    let maxInFlight = 0;
    pipeline.processDiscoveredContacts.mockImplementation(async () => {
      inFlight++;
      maxInFlight = Math.max(maxInFlight, inFlight);
      await new Promise((resolve) => setTimeout(resolve, 1));
      inFlight--;
      return created(`sug-${++created_count}`);
    });
    await call({
      items: [
        { email: 'a@x.example' },
        { email: 'b@x.example' },
        { email: 'c@x.example' },
      ],
    });
    expect(maxInFlight).toBe(1);
    expect(yieldSpy).toHaveBeenCalledTimes(2);
  });

  it('over limit: 501 items refuse the whole call over_limit and write nothing', async () => {
    const items = Array.from({ length: 501 }, (_, i) => ({
      email: `p${i}@x.example`,
    }));
    const { result, body } = await call({ items });

    expect(result.isError).toBeUndefined();
    expect(body).toMatchObject({
      result: 'refused',
      reason: 'over_limit',
      results: [],
      counts: { proposed: 0, refused_by_reason: {}, errors: 0 },
    });
    expect(isWriteBatchResult(body)).toBe(true);
    expect(writeResultAuditReason(result)).toBe('over_limit');
    expect(pipeline.processDiscoveredContacts).not.toHaveBeenCalled();
    expect(
      services.aiSuggestionRepository.findWithOptions
    ).not.toHaveBeenCalled();
    expect(
      services.agentReadService.resolveContactIdByEmail
    ).not.toHaveBeenCalled();
  });

  it('accepts exactly 500 items', async () => {
    const items = Array.from({ length: 500 }, (_, i) => ({
      email: `p${i}@x.example`,
    }));
    const { body } = await call({ items });
    expect(body.results).toHaveLength(500);
    expect(body.counts.proposed).toBe(500);
  });

  it('malformed item: refused invalid on its own; the others still run', async () => {
    const { body } = await call({
      items: [
        { email: 'a@x.example' },
        { email: 'b@x.example' },
        { name: 'No Email' },
        { email: 'not-an-address' },
        'just a string',
        { email: 'c@x.example' },
      ],
    });

    expect(body.results.map((r: any) => [r.index, r.result, r.reason])).toEqual(
      [
        [0, 'proposed', undefined],
        [1, 'proposed', undefined],
        [2, 'refused', 'invalid'],
        [3, 'refused', 'invalid'],
        [4, 'refused', 'invalid'],
        [5, 'proposed', undefined],
      ]
    );
    // The first schema issue explains each refusal, never the item's values.
    expect(body.results[2].error).toMatch(/^email: /);
    expect(body.results[3].error).toMatch(/^email: /);
    expect(body.results[3].error).not.toContain('not-an-address');
    expect(typeof body.results[4].error).toBe('string');
    expect(body.counts.errors).toBe(3);
    expect(pipeline.processDiscoveredContacts).toHaveBeenCalledTimes(3);
  });

  it("repeat in batch: the second occurrence is already_pending with the first one's id", async () => {
    const { body } = await call({
      items: [
        { email: 'ada@x.example' },
        { email: 'bob@x.example' },
        { email: 'carl@x.example' },
        { email: 'ADA@x.example' },
      ],
    });

    expect(body.results[0]).toMatchObject({
      result: 'proposed',
      suggestion_id: 'sug-1',
    });
    expect(body.results[3]).toEqual({
      index: 3,
      email: 'ada@x.example',
      result: 'refused',
      reason: 'already_pending',
      suggestion_id: 'sug-1',
    });
    expect(pipeline.processDiscoveredContacts).toHaveBeenCalledTimes(3);
  });

  it('repeat of an item that was refused: already_pending, without an id', async () => {
    services.agentReadService.resolveContactIdByEmail.mockResolvedValue({
      status: 'visible',
      id: 'c-1',
    });
    const { body } = await call({
      items: [{ email: 'ada@x.example' }, { email: 'ada@x.example' }],
    });
    expect(body.results[1]).toEqual({
      index: 1,
      email: 'ada@x.example',
      result: 'refused',
      reason: 'already_pending',
    });
  });

  it('blocklisted only: dismissed even with no dismissed suggestion row', async () => {
    services.suggestionBlocklist.findBlockedEmails.mockResolvedValue(
      new Set(['blocked@x.example'])
    );
    const { body } = await call({
      items: [{ email: 'Blocked@x.example' }, { email: 'ok@x.example' }],
    });

    expect(body.results[0]).toEqual({
      index: 0,
      email: 'blocked@x.example',
      result: 'refused',
      reason: 'dismissed',
    });
    expect(body.results[1].result).toBe('proposed');
    expect(pipeline.processDiscoveredContacts).toHaveBeenCalledTimes(1);
  });

  it('hidden owner: refused dismissed, the contact never named', async () => {
    services.agentReadService.resolveContactIdByEmail.mockResolvedValue({
      status: 'hidden',
    });
    const { result, body } = await call({
      items: [{ email: 'carl@secret.example' }],
    });

    expect(body.results).toEqual([
      {
        index: 0,
        email: 'carl@secret.example',
        result: 'refused',
        reason: 'dismissed',
      },
    ]);
    expect(services.agentReadService.getEntity).not.toHaveBeenCalled();
    expect(body.results[0]).not.toHaveProperty('contact');
    expect(result.content[0].text).not.toContain('"contact"');
  });

  it('cap reached mid-batch: earlier items proposed, later refused pending_cap, audited pending_cap', async () => {
    pipeline.processDiscoveredContacts.mockImplementation(async () =>
      created_count < 2 ? created(`sug-${++created_count}`) : cappedRun()
    );
    const { result, body } = await call({
      items: [
        { email: 'a@x.example' },
        { email: 'b@x.example' },
        { email: 'c@x.example' },
        { email: 'd@x.example' },
      ],
    });

    expect(body.results.map((r: any) => r.reason ?? r.result)).toEqual([
      'proposed',
      'proposed',
      'pending_cap',
      'pending_cap',
    ]);
    expect(body.counts).toEqual({
      proposed: 2,
      refused_by_reason: { pending_cap: 2 },
      errors: 0,
    });
    expect(body.message).toContain('500');
    expect(writeResultAuditReason(result)).toBe('pending_cap');
    // After the first capped item, later new people skip all the work.
    expect(pipeline.processDiscoveredContacts).toHaveBeenCalledTimes(3);
    expect(
      services.agentReadService.resolveContactIdByEmail
    ).toHaveBeenCalledTimes(3);
    expect(
      services.proposalDuplicateMatcher.findPossibleDuplicate
    ).toHaveBeenCalledTimes(3);
  });

  it('a pending card queued for an address after the reads stops a second one', async () => {
    // Another host or the Gmail scan queues waiting@ while the batch runs:
    // the prefetch did not see it, the write-time re-check does.
    services.aiSuggestionRepository.findWithOptions.mockImplementation(
      async (opts: any) =>
        opts.createdSince && opts.payloadEmail === 'late@x.example'
          ? [{ id: 'sug-late', payload: { email: 'late@x.example' } }]
          : []
    );
    const { body } = await call({
      items: [{ email: 'a@x.example' }, { email: 'late@x.example' }],
    });
    expect(body.results[1]).toEqual({
      index: 1,
      email: 'late@x.example',
      result: 'refused',
      reason: 'already_pending',
      suggestion_id: 'sug-late',
    });
    expect(pipeline.processDiscoveredContacts).toHaveBeenCalledTimes(1);
    const recheck =
      services.aiSuggestionRepository.findWithOptions.mock.calls.find(
        (c: any[]) => c[0].payloadEmail === 'late@x.example'
      )[0];
    expect(typeof recheck.createdSince).toBe('string');
  });

  it('created but its id not read back: proposed without an id, with the error; a repeat stays id-less', async () => {
    pipeline.processDiscoveredContacts.mockResolvedValue({
      success: true,
      data: {
        total_discovered: 1,
        suggestions_created: 1,
        duplicates_skipped: 0,
        noise_filtered: 0,
        outcomes: [{ status: 'created', suggestion_id: null }],
      },
    });
    const { body } = await call({
      items: [{ email: 'ada@x.example' }, { email: 'ada@x.example' }],
    });
    expect(body.results[0]).toEqual({
      index: 0,
      email: 'ada@x.example',
      result: 'proposed',
      error: expect.stringContaining('Do not re-propose'),
    });
    expect(body.results[1]).toEqual({
      index: 1,
      email: 'ada@x.example',
      result: 'refused',
      reason: 'already_pending',
    });
    expect(body.counts).toMatchObject({ proposed: 1, errors: 1 });
    expect(body.message).toContain('1 item(s) carry an error');
    expect(isWriteBatchResult(body)).toBe(true);
  });

  it('a batch with no capped item is not audited pending_cap', async () => {
    const { result } = await call({ items: [{ email: 'a@x.example' }] });
    expect(writeResultAuditReason(result)).toBeNull();
  });

  it('noise is refused invalid, a failed write is refused with its error', async () => {
    pipeline.processDiscoveredContacts
      .mockResolvedValueOnce({
        success: true,
        data: {
          total_discovered: 1,
          suggestions_created: 0,
          duplicates_skipped: 0,
          noise_filtered: 1,
          outcomes: [{ status: 'noise' }],
        },
      })
      .mockResolvedValueOnce({
        success: true,
        data: {
          total_discovered: 1,
          suggestions_created: 0,
          duplicates_skipped: 0,
          noise_filtered: 0,
          outcomes: [{ status: 'failed' }],
        },
      });
    const { body } = await call({
      items: [{ email: 'noreply@x.example' }, { email: 'ada@x.example' }],
    });

    expect(body.results[0]).toEqual({
      index: 0,
      email: 'noreply@x.example',
      result: 'refused',
      reason: 'invalid',
    });
    expect(body.results[1]).toMatchObject({
      index: 1,
      result: 'refused',
      reason: 'invalid',
      error: expect.stringContaining('could not be created'),
    });
    expect(body.counts.errors).toBe(1);
    expect(body.message).toContain('carry an error');
    expect(isWriteBatchResult(body)).toBe(true);
  });

  it('an item that throws is refused with its error; the rest still run', async () => {
    services.agentReadService.resolveContactIdByEmail
      .mockRejectedValueOnce(new Error('Connection lost'))
      .mockResolvedValue({ status: 'none' });
    const { body } = await call({
      items: [{ email: 'a@x.example' }, { email: 'b@x.example' }],
    });
    expect(body.results[0]).toMatchObject({
      result: 'refused',
      reason: 'invalid',
      error: expect.stringContaining('Connection lost'),
    });
    expect(body.results[1].result).toBe('proposed');
  });

  it('a pipeline that cannot load fails the whole call before any write', async () => {
    const handler = createProposeBatchHandler(services, {
      loadPipeline: () => Promise.reject(new Error('electron-log unavailable')),
    });
    const result = await handler({ items: [{ email: 'a@x.example' }] } as any, {
      scope,
      caller,
    });
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain('electron-log unavailable');
    expect(
      services.agentReadService.resolveContactIdByEmail
    ).not.toHaveBeenCalled();
  });

  it('headless (no caller): files under the legacy source, unstamped', async () => {
    await call({ items: [{ email: 'a@x.example' }] }, false);
    const [, , source, stamp] =
      pipeline.processDiscoveredContacts.mock.calls[0];
    expect(source).toBe('mcp-agent');
    expect(stamp).toBeUndefined();
  });
});

describe('propose-batch input schema (Story 77.3)', () => {
  it('needs at least one item and has no maximum (the handler enforces 500)', () => {
    expect(PROPOSE_BATCH.input.safeParse({ items: [] }).success).toBe(false);
    expect(PROPOSE_BATCH.input.safeParse({}).success).toBe(false);
    expect(
      PROPOSE_BATCH.input.safeParse({ items: new Array(501).fill({}) }).success
    ).toBe(true);
  });

  it('never refuses an unknown origin', () => {
    const parsed = PROPOSE_BATCH.input.safeParse({
      items: [{ email: 'a@x.example' }],
      origin: 'foo',
    });
    expect(parsed.success).toBe(true);
    expect(parsed.data?.origin).toBeUndefined();
  });
});
