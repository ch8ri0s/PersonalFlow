// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 77.2 — "Merge into existing", unit-tested with mocked collaborators
 * (native-module-free): which proposed values a ticked field selects, every
 * refusal (nothing written, no transaction opened or it is rolled back), the
 * happy path (one transaction, approve, announce, audit rows with their
 * before-values) and the failure branches. The real-SQLite behaviour is
 * covered by tests/integration/kg/suggestion-merge-into-existing.test.ts.
 */
import { describe, it, expect, vi } from 'vitest';
import {
  chosenMergeValues,
  mergeProposalIntoExisting,
  type ProposalMergeContext,
  type ProposalMergeRequest,
} from '../../../../../../src/services/kg/workflows/suggestionApproval/proposalMerge';
import type { AISuggestion } from '../../../../../../src/repositories/AISuggestionRepository';
import type { ProposalMergeApplier } from '../../../../../../src/services/kg/workflows/suggestionApproval/SuggestionApproval.types';
import { createRecordingGraphChangePort } from '../../../../../../src/services/kg/graphChange';

const TARGET = 'contact-existing';

function proposal(overrides: Partial<AISuggestion> = {}): AISuggestion {
  return {
    id: 's-merge',
    suggestionType: 'contact',
    payload: {
      first_name: ' Jane ',
      last_name: 'Doe',
      email: 'Jane.Doe@Acme.CH',
      company: {
        company_name: 'Acme',
        domain: 'acme.ch',
        matched_company_id: 'company-acme',
      },
      possible_duplicate_of: TARGET,
    },
    confidence: 0.8,
    status: 'pending',
    sourceContext: 'gmail_scan',
    createdAt: '',
    updatedAt: '',
    ...overrides,
  } as AISuggestion;
}

function fakeDb() {
  const calls: string[] = [];
  return {
    calls,
    beginTransaction: vi.fn(() => calls.push('begin')),
    commitTransaction: vi.fn(() => calls.push('commit')),
    rollbackTransaction: vi.fn(() => calls.push('rollback')),
  };
}

interface Harness {
  ctx: ProposalMergeContext;
  db: ReturnType<typeof fakeDb>;
  approve: ReturnType<typeof vi.fn>;
  recordApprovalRow: ReturnType<typeof vi.fn>;
  applier: ReturnType<typeof vi.fn>;
  port: ReturnType<typeof createRecordingGraphChangePort>;
}

function harness(
  opts: {
    suggestion?: AISuggestion | null;
    applier?: ProposalMergeApplier | null;
    approved?: AISuggestion | null;
    snapshots?: ProposalMergeContext['snapshots'] | 'none';
    withPort?: boolean;
  } = {}
): Harness {
  const suggestion =
    opts.suggestion === undefined ? proposal() : opts.suggestion;
  const db = fakeDb();
  const approve = vi.fn(async () =>
    opts.approved === undefined
      ? ({ ...proposal(), status: 'approved' } as AISuggestion)
      : opts.approved
  );
  const recordApprovalRow = vi.fn();
  const applier = vi.fn(
    opts.applier ?? (async () => ({ success: true }) as const)
  );
  const port = createRecordingGraphChangePort();

  let call = 0;
  const defaultSnapshots = {
    watermark: vi.fn(() => ({ entities: 10, relations: 4 })),
    rowsCreatedSince: vi.fn(() => [
      { table: 'relations', id: 'rel-new-email' },
    ]),
    snapshotEntityNeighbourhood: vi.fn(() =>
      call++ === 0
        ? [
            {
              table: 'entities',
              id: TARGET,
              row: { id: TARGET, first_name: 'J.' },
            },
          ]
        : [
            {
              table: 'entities',
              id: TARGET,
              row: { id: TARGET, first_name: 'Jane' },
            },
          ]
    ),
  };

  const ctx: ProposalMergeContext = {
    db: db as never,
    suggestionRepo: {
      findByIdAsEntity: vi.fn(async () => suggestion),
      approve,
      recordApprovalRow,
    } as never,
    snapshots:
      opts.snapshots === 'none'
        ? undefined
        : ((opts.snapshots ?? defaultSnapshots) as never),
    deps: {
      entityService: {} as never,
      relationshipService: {} as never,
      ...(opts.applier === null ? {} : { proposalMergeApplier: applier }),
      ...(opts.withPort === false ? {} : { graphChangePort: port }),
    } as never,
  };
  return { ctx, db, approve, recordApprovalRow, applier, port };
}

function request(
  overrides: Partial<ProposalMergeRequest> = {}
): ProposalMergeRequest {
  return {
    suggestion_id: 's-merge',
    target_entity_id: TARGET,
    fields: { name: true, email: true, company: true },
    user_id: 'user-1',
    actorFor: () => 'agent:claude-desktop',
    ...overrides,
  };
}

describe('chosenMergeValues (Story 77.2)', () => {
  const payload = proposal().payload as Record<string, unknown>;

  it('reads every ticked field from the payload, trimmed and lower-cased', () => {
    expect(
      chosenMergeValues(payload, { name: true, email: true, company: true })
    ).toEqual({
      first_name: 'Jane',
      last_name: 'Doe',
      email: 'jane.doe@acme.ch',
      company: 'Acme',
      company_domain: 'acme.ch',
      company_id: 'company-acme',
    });
  });

  it('selects nothing when no field is ticked', () => {
    expect(chosenMergeValues(payload, {})).toEqual({});
    expect(
      chosenMergeValues(payload, { name: false, email: false, company: false })
    ).toEqual({});
  });

  it('keeps a missing half of the name as null', () => {
    expect(
      chosenMergeValues({ first_name: '', last_name: 'Doe' }, { name: true })
    ).toEqual({ first_name: null, last_name: 'Doe' });
  });

  it('skips the name when both halves are blank or not strings', () => {
    expect(
      chosenMergeValues({ first_name: '   ', last_name: 42 }, { name: true })
    ).toEqual({});
  });

  it('skips a ticked email or company the payload does not carry', () => {
    expect(
      chosenMergeValues({ email: '  ' }, { email: true, company: true })
    ).toEqual({});
    expect(
      chosenMergeValues({ company: { domain: 'acme.ch' } }, { company: true })
    ).toEqual({});
  });

  it('leaves out the company domain and id when the payload has none', () => {
    expect(
      chosenMergeValues({ company: { name: 'Globex' } }, { company: true })
    ).toEqual({ company: 'Globex' });
  });
});

describe('mergeProposalIntoExisting — refusals (Story 77.2)', () => {
  it.each([
    ['no such suggestion', null],
    ['an approved suggestion', proposal({ status: 'approved' })],
    ['a dismissed suggestion', proposal({ status: 'dismissed' })],
    [
      'a suggestion whose kind does not resolve',
      proposal({ suggestionType: 'merge_duplicate' as never }),
    ],
  ])('refuses %s as NOT_PENDING_CONTACT', async (_label, suggestion) => {
    const h = harness({ suggestion });
    const result = await mergeProposalIntoExisting(h.ctx, request());
    expect(result).toEqual({
      success: false,
      error: 'Only a pending or deferred contact proposal can be merged',
      code: 'NOT_PENDING_CONTACT',
    });
    expect(h.db.calls).toEqual([]);
    expect(h.applier).not.toHaveBeenCalled();
  });

  it.each([
    ['another contact', 'contact-other'],
    ['an empty target', ''],
  ])('refuses %s as NOT_FLAGGED_TARGET', async (_label, target) => {
    const h = harness();
    const result = await mergeProposalIntoExisting(
      h.ctx,
      request({ target_entity_id: target })
    );
    expect(result).toEqual({
      success: false,
      error:
        'The proposal is not flagged as a possible duplicate of this contact',
      code: 'NOT_FLAGGED_TARGET',
    });
    expect(h.db.calls).toEqual([]);
  });

  it('refuses a proposal without a payload as NOT_FLAGGED_TARGET', async () => {
    const h = harness({
      suggestion: proposal({ payload: undefined as never }),
    });
    const result = await mergeProposalIntoExisting(h.ctx, request());
    expect(result.code).toBe('NOT_FLAGGED_TARGET');
  });

  it('refuses when no field is chosen as NO_FIELDS', async () => {
    const h = harness();
    const result = await mergeProposalIntoExisting(
      h.ctx,
      request({ fields: {} })
    );
    expect(result).toEqual({
      success: false,
      error: 'Choose at least one field to merge',
      code: 'NO_FIELDS',
    });
    expect(h.db.calls).toEqual([]);
  });

  it.each(['TARGET_NOT_FOUND', 'EMAIL_OWNED_BY_OTHER'] as const)(
    'rolls back and returns the applier refusal %s',
    async (code) => {
      const h = harness({
        applier: async () => ({ success: false, code }),
      });
      const result = await mergeProposalIntoExisting(h.ctx, request());
      expect(result.success).toBe(false);
      expect(result.code).toBe(code);
      expect(h.db.calls).toEqual(['begin', 'rollback']);
      expect(h.approve).not.toHaveBeenCalled();
      expect(h.recordApprovalRow).not.toHaveBeenCalled();
      expect(h.port.changes).toEqual([]);
    }
  );
});

describe('mergeProposalIntoExisting — apply (Story 77.2)', () => {
  it('applies, approves, announces and audits in one transaction', async () => {
    const h = harness();
    const result = await mergeProposalIntoExisting(h.ctx, request());

    expect(result.success).toBe(true);
    expect(result.data?.target_entity_id).toBe(TARGET);
    expect(result.data?.suggestion.status).toBe('approved');
    expect(h.db.calls).toEqual(['begin', 'commit']);
    expect(h.applier).toHaveBeenCalledWith({
      target_entity_id: TARGET,
      values: {
        first_name: 'Jane',
        last_name: 'Doe',
        email: 'jane.doe@acme.ch',
        company: 'Acme',
        company_domain: 'acme.ch',
        company_id: 'company-acme',
      },
      actor: 'agent:claude-desktop',
    });
    expect(h.approve).toHaveBeenCalledWith('s-merge', 'user-1');
    expect(h.port.changes).toEqual([
      { entity_type: 'Contact', operation: 'updated', entity_ids: [TARGET] },
    ]);
    expect(h.recordApprovalRow.mock.calls.map((c) => c[0])).toEqual([
      {
        suggestion_id: 's-merge',
        action: 'entity_created',
        user_id: 'user-1',
        entity_id: 'rel-new-email',
        before_json: null,
      },
      {
        suggestion_id: 's-merge',
        action: 'entity_updated',
        user_id: 'user-1',
        entity_id: TARGET,
        before_json: {
          table: 'entities',
          row: { id: TARGET, first_name: 'J.' },
        },
      },
    ]);
  });

  it('accepts a deferred proposal and only the ticked field', async () => {
    const h = harness({ suggestion: proposal({ status: 'deferred' }) });
    const result = await mergeProposalIntoExisting(
      h.ctx,
      request({ fields: { email: true } })
    );
    expect(result.success).toBe(true);
    expect(h.applier.mock.calls[0][0].values).toEqual({
      email: 'jane.doe@acme.ch',
    });
  });

  it('audits only changed rows when the watermark is empty', async () => {
    const snapshots = {
      watermark: vi.fn(() => ({})),
      rowsCreatedSince: vi.fn(() => [{ table: 'entities', id: 'never' }]),
      snapshotEntityNeighbourhood: vi.fn(() => [
        { table: 'relations', id: 'rel-1', row: { id: 'rel-1' } },
      ]),
    };
    const h = harness({ snapshots: snapshots as never });
    const result = await mergeProposalIntoExisting(h.ctx, request());
    expect(result.success).toBe(true);
    expect(snapshots.rowsCreatedSince).not.toHaveBeenCalled();
    expect(h.recordApprovalRow).not.toHaveBeenCalled();
  });

  it('audits a row the merge deleted with its before-value', async () => {
    let call = 0;
    const snapshots = {
      watermark: vi.fn(() => ({})),
      rowsCreatedSince: vi.fn(() => []),
      snapshotEntityNeighbourhood: vi.fn(() =>
        call++ === 0
          ? [{ table: 'relations', id: 'rel-old', row: { id: 'rel-old' } }]
          : []
      ),
    };
    const h = harness({ snapshots: snapshots as never });
    await mergeProposalIntoExisting(h.ctx, request());
    expect(h.recordApprovalRow).toHaveBeenCalledWith({
      suggestion_id: 's-merge',
      action: 'entity_deleted',
      user_id: 'user-1',
      entity_id: 'rel-old',
      before_json: { table: 'relations', row: { id: 'rel-old' } },
    });
  });

  it('works without snapshots, a database or a graph change port', async () => {
    const h = harness({ snapshots: 'none', withPort: false });
    const ctx = { ...h.ctx, db: undefined };
    const result = await mergeProposalIntoExisting(ctx, request());
    expect(result.success).toBe(true);
    expect(h.recordApprovalRow).not.toHaveBeenCalled();
    expect(h.port.changes).toEqual([]);
  });
});

describe('mergeProposalIntoExisting — failures roll back (Story 77.2)', () => {
  it('fails when no merge applier is wired', async () => {
    const h = harness({ applier: null });
    const result = await mergeProposalIntoExisting(h.ctx, request());
    expect(result).toEqual({
      success: false,
      error: 'proposalMergeApplier is required to merge a proposal',
    });
    expect(h.db.calls).toEqual(['begin', 'rollback']);
  });

  it('returns the applier error when it fails without a refusal code', async () => {
    const h = harness({
      applier: async () => ({ success: false, error: 'diff engine broke' }),
    });
    const result = await mergeProposalIntoExisting(h.ctx, request());
    expect(result).toEqual({ success: false, error: 'diff engine broke' });
    expect(h.db.calls).toEqual(['begin', 'rollback']);
    expect(h.approve).not.toHaveBeenCalled();
  });

  it('uses a default message when the applier fails silently', async () => {
    const h = harness({ applier: async () => ({ success: false }) });
    const result = await mergeProposalIntoExisting(h.ctx, request());
    expect(result).toEqual({
      success: false,
      error: 'Failed to merge into the contact',
    });
  });

  it('fails and rolls back when the status flip returns nothing', async () => {
    const h = harness({ approved: null });
    const result = await mergeProposalIntoExisting(h.ctx, request());
    expect(result).toEqual({
      success: false,
      error: 'Failed to update suggestion status',
    });
    expect(h.db.calls).toEqual(['begin', 'rollback']);
    expect(h.recordApprovalRow).not.toHaveBeenCalled();
  });

  it('stringifies a non-Error throw', async () => {
    const h = harness({
      applier: async () => {
        throw 'kaput';
      },
    });
    const result = await mergeProposalIntoExisting(h.ctx, request());
    expect(result).toEqual({ success: false, error: 'kaput' });
    expect(h.db.calls).toEqual(['begin', 'rollback']);
  });
});
