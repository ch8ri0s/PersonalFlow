// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 77.2 — "Merge into existing" is reached through the facade and the
 * workflow service: the request is forwarded with the reviewer's id, and the
 * write actor is the agent for an agent proposal, the reviewer otherwise.
 */
import { describe, it, expect, vi } from 'vitest';
import { SuggestionWorkflowService } from '../../../../../../src/services/kg/workflows/suggestionApproval/SuggestionWorkflowService';
import { SuggestionApprovalServiceFacade } from '../../../../../../src/services/kg/workflows/suggestionApproval/SuggestionApprovalServiceFacade';
import type { AISuggestion } from '../../../../../../src/repositories/AISuggestionRepository';

function proposal(sourceContext: string): AISuggestion {
  return {
    id: 's-merge',
    suggestionType: 'contact',
    payload: {
      first_name: 'Jane',
      possible_duplicate_of: 'contact-existing',
    },
    confidence: 0.8,
    status: 'pending',
    sourceContext,
    createdAt: '',
    updatedAt: '',
  } as AISuggestion;
}

function service(suggestion: AISuggestion | null) {
  const applier = vi.fn(async () => ({ success: true }));
  const svc = new SuggestionWorkflowService(
    undefined,
    {
      findByIdAsEntity: vi.fn(async () => suggestion),
      approve: vi.fn(async () => ({ ...suggestion, status: 'approved' })),
      recordApprovalRow: vi.fn(),
    } as never,
    {} as never,
    {
      entityService: {},
      relationshipService: {},
      proposalMergeApplier: applier,
    } as never
  );
  return { svc, applier };
}

const REQUEST = {
  suggestion_id: 's-merge',
  target_entity_id: 'contact-existing',
  fields: { name: true },
};

describe('SuggestionWorkflowService.mergeIntoExisting (Story 77.2)', () => {
  it.each([
    ['agent:claude-desktop', 'agent:claude-desktop'],
    ['gmail_scan', 'user-1'],
  ])('writes a %s proposal as %s', async (source, actor) => {
    const { svc, applier } = service(proposal(source));
    const result = await svc.mergeIntoExisting(REQUEST, 'user-1');
    expect(result.success).toBe(true);
    expect(result.data?.target_entity_id).toBe('contact-existing');
    expect(applier).toHaveBeenCalledWith({
      target_entity_id: 'contact-existing',
      values: { first_name: 'Jane', last_name: null },
      actor,
    });
  });

  it('passes a refusal through unchanged', async () => {
    const { svc, applier } = service(null);
    const result = await svc.mergeIntoExisting(REQUEST, 'user-1');
    expect(result).toEqual({
      success: false,
      error: 'Only a pending or deferred contact proposal can be merged',
      code: 'NOT_PENDING_CONTACT',
    });
    expect(applier).not.toHaveBeenCalled();
  });
});

describe('SuggestionApprovalServiceFacade.mergeIntoExisting (Story 77.2)', () => {
  it('delegates to the workflow service with the reviewer id', async () => {
    const facade = new SuggestionApprovalServiceFacade(
      {} as never,
      { entityService: {}, relationshipService: {} } as never
    );
    const expected = {
      success: true,
      data: { target_entity_id: 'contact-existing' },
    };
    const merge = vi
      .spyOn(SuggestionWorkflowService.prototype, 'mergeIntoExisting')
      .mockResolvedValue(expected as never);
    const result = await facade.mergeIntoExisting(REQUEST, 'user-1');
    expect(result).toBe(expected);
    expect(merge).toHaveBeenCalledWith(REQUEST, 'user-1');
    merge.mockRestore();
  });
});
