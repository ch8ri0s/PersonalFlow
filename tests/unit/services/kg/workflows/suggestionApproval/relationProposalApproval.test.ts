// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 95.7 — the `new_relation` applier: creates the proposed person
 * relation through the relationship facade (context kept, the user as
 * actor); a duplicate is an approved no-op carrying the stored relation; any
 * other refusal or a malformed payload throws (the suggestion stays pending).
 */
import { describe, it, expect, vi } from 'vitest';
import {
  ACCEPTED_AS_DUPLICATE_KEY,
  readRelationProposal,
  relationProposalApplier,
} from '../../../../../../src/services/kg/workflows/suggestionApproval/relationProposalApproval';
import { SUGGESTION_APPLIERS } from '../../../../../../src/services/kg/workflows/suggestionApproval/suggestionAppliers';
import type { ApplierContext } from '../../../../../../src/services/kg/workflows/suggestionApproval/applierPrimitives';

const STORED = {
  from_entity_id: 'ben',
  from_name: 'Ben Ortiz',
  to_entity_id: 'ana',
  to_name: 'Ana Ruiz',
  relation_type: 'manages',
  is_ended: true,
};

function ctx(
  payload: Record<string, unknown>,
  createRelation = vi
    .fn()
    .mockResolvedValue({ success: true, data: { id: 'rel-1' } })
): ApplierContext & { createRelation: typeof createRelation } {
  return {
    suggestion: {
      id: 's-1',
      suggestionType: 'new_relation',
      payload,
      confidence: 0.5,
      status: 'pending',
      sourceContext: 'agent:claude-desktop',
      createdAt: '2026-12-30T00:00:00.000Z',
      updatedAt: '2026-12-30T00:00:00.000Z',
    },
    user_id: 'user-1',
    actor: 'agent:claude-desktop',
    deps: {
      entityService: { createEntity: vi.fn() } as never,
      relationshipService: { createRelation },
    },
    createRelation,
  };
}

const PAYLOAD = {
  from_id: 'ana',
  to_id: 'ben',
  relation_type: 'reports_to',
  context: 'Ben runs her team',
  provenance: { host_id: 'claude-desktop' },
};

describe('relationProposalApplier (Story 95.7)', () => {
  it('is the registered applier of new_relation', () => {
    expect(SUGGESTION_APPLIERS.new_relation).toBe(relationProposalApplier);
  });

  it('creates the relation with its context, attributed to the proposing assistant (ctx.actor)', async () => {
    const c = ctx(PAYLOAD);
    const outcome = await relationProposalApplier(c);

    expect(c.createRelation).toHaveBeenCalledWith({
      from: 'ana',
      to: 'ben',
      type: 'reports_to',
      properties: { context: 'Ben runs her team' },
      source: 'suggestion_approval',
      userId: 'agent:claude-desktop',
    });
    expect(outcome).toEqual({
      result: { relation: { id: 'rel-1' } },
      touched: [{ entity_id: 'rel-1', change: 'created', before: null }],
    });
  });

  it('sends no context when the proposal has none', async () => {
    const c = ctx({ from_id: 'ana', to_id: 'ben', relation_type: 'knows' });
    await relationProposalApplier(c);
    expect(c.createRelation.mock.calls[0][0].properties).toEqual({});
  });

  it('approves a duplicate as a no-op carrying the stored relation', async () => {
    const c = ctx(
      PAYLOAD,
      vi.fn().mockResolvedValue({
        success: false,
        error: 'Ana Ruiz and Ben Ortiz are already recorded: …',
        code: 'DUPLICATE_RELATION',
        details: STORED,
      })
    );
    const outcome = await relationProposalApplier(c);
    expect(outcome).toEqual({
      result: { duplicate: STORED },
      touched: [],
      payload_patch: { [ACCEPTED_AS_DUPLICATE_KEY]: STORED },
    });
  });

  it('throws on any other refusal, so the suggestion stays pending', async () => {
    const c = ctx(
      PAYLOAD,
      vi
        .fn()
        .mockResolvedValue({ success: false, error: 'knows links two people' })
    );
    await expect(relationProposalApplier(c)).rejects.toThrow(
      'Failed to create the proposed relation: knows links two people'
    );
  });

  it('throws on a duplicate code without readable details', async () => {
    const c = ctx(
      PAYLOAD,
      vi.fn().mockResolvedValue({
        success: false,
        error: 'dup',
        code: 'DUPLICATE_RELATION',
        details: { from_entity_id: 'ben' },
      })
    );
    await expect(relationProposalApplier(c)).rejects.toThrow(
      'Failed to create the proposed relation: dup'
    );
  });

  it('throws when the relationship service is not wired', async () => {
    const c = ctx(PAYLOAD);
    c.deps = { entityService: c.deps.entityService };
    await expect(relationProposalApplier(c)).rejects.toThrow(
      'relationshipService is required'
    );
  });
});

describe('readRelationProposal', () => {
  it.each([
    [{ to_id: 'b', relation_type: 'knows' }, 'missing from_id or to_id'],
    [{ from_id: 'a', to_id: ' ', relation_type: 'knows' }, 'missing from_id'],
    [{ from_id: 'a', to_id: 'b', relation_type: 'works_at' }, 'no person'],
    [{ from_id: 'a', to_id: 'b' }, 'no person'],
  ])('refuses %j', (payload, message) => {
    expect(() => readRelationProposal(payload)).toThrow(message);
  });

  it('trims the context and drops a blank one', () => {
    expect(
      readRelationProposal({
        from_id: 'a',
        to_id: 'b',
        relation_type: 'knows',
        context: '  hi  ',
      })
    ).toEqual({
      from_id: 'a',
      to_id: 'b',
      relation_type: 'knows',
      context: 'hi',
    });
    expect(
      readRelationProposal({
        from_id: 'a',
        to_id: 'b',
        relation_type: 'knows',
        context: '   ',
      })
    ).toEqual({ from_id: 'a', to_id: 'b', relation_type: 'knows' });
  });
});
