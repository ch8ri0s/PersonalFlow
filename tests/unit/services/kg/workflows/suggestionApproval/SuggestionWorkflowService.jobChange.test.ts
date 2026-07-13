// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { SuggestionWorkflowService } from '../../../../../../src/services/kg/workflows/suggestionApproval/SuggestionWorkflowService';
import type { AISuggestion } from '../../../../../../src/repositories/AISuggestionRepository';
import type { AddSuppressionInput } from '../../../../../../src/repositories/JobChangeHintSuppressionRepository.types';

/**
 * Story 55.6 — accept/dismiss of a `job_change` hint, unit-tested with fully
 * mocked collaborators (native-module-free). Accept marks the suggestion
 * approved and mutates NO entity/relation (never-silent-edit). Dismiss writes
 * the `(contact_id, sender_domain)` suppression and does NOT touch the email
 * blocklist.
 */

function jobChangeSuggestion(): AISuggestion {
  return {
    id: 's-jc',
    suggestionType: 'job_change',
    payload: {
      contact_id: 'c-jane',
      sender_domain: 'newco.com',
      current_company: 'OldCo',
      current_company_id: 'company-old',
    },
    confidence: 0.6,
    status: 'pending',
    sourceContext: 'job_change_domain_v1',
    createdAt: '',
    updatedAt: '',
  } as AISuggestion;
}

interface Mocks {
  service: SuggestionWorkflowService;
  createEntity: ReturnType<typeof vi.fn>;
  createRelation: ReturnType<typeof vi.fn>;
  addToBlocklist: ReturnType<typeof vi.fn>;
  addSuppression: ReturnType<typeof vi.fn>;
  approve: ReturnType<typeof vi.fn>;
  dismiss: ReturnType<typeof vi.fn>;
}

function makeService(): Mocks {
  const suggestion = jobChangeSuggestion();
  const createEntity = vi.fn();
  const createRelation = vi.fn();
  const addToBlocklist = vi.fn();
  const addSuppression = vi.fn<[AddSuppressionInput], void>();
  const approve = vi.fn(async () => ({ ...suggestion, status: 'approved' }));
  const dismiss = vi.fn(async () => ({ ...suggestion, status: 'dismissed' }));

  const suggestionRepo = {
    findByIdAsEntity: vi.fn(async () => suggestion),
    approve,
    dismiss,
    createAuditEntry: vi.fn(async () => undefined),
  } as never;

  const blocklist = { addToBlocklist } as never;

  const service = new SuggestionWorkflowService(
    undefined, // db — transaction methods are optional-chained
    suggestionRepo,
    blocklist,
    {
      entityService: { createEntity },
      relationshipService: { createRelation },
      jobChangeHintSuppressionRepo: { addSuppression },
    }
  );

  return {
    service,
    createEntity,
    createRelation,
    addToBlocklist,
    addSuppression,
    approve,
    dismiss,
  };
}

describe('SuggestionWorkflowService — job_change (Story 55.6)', () => {
  let m: Mocks;

  beforeEach(() => {
    m = makeService();
  });

  it('accept marks the hint approved and creates/mutates NO entity or relation', async () => {
    const result = await m.service.approveSuggestion('s-jc', 'user-1');

    expect(result.success).toBe(true);
    expect(result.data?.suggestion.status).toBe('approved');
    expect(m.approve).toHaveBeenCalledWith('s-jc', 'user-1');
    // Never-silent-edit: no entity created, no works_at/relation written.
    expect(m.createEntity).not.toHaveBeenCalled();
    expect(m.createRelation).not.toHaveBeenCalled();
    // No entity in the result — nothing was created.
    expect(result.data?.entity).toBeUndefined();
    expect(result.data?.relation).toBeUndefined();
  });

  it('dismiss writes the (contact_id, sender_domain) suppression, not the email blocklist', async () => {
    const result = await m.service.dismissSuggestion('s-jc', 'user-1');

    expect(result.success).toBe(true);
    expect(m.dismiss).toHaveBeenCalledWith('s-jc', 'user-1');
    expect(m.addSuppression).toHaveBeenCalledTimes(1);
    expect(m.addSuppression).toHaveBeenCalledWith({
      contact_id: 'c-jane',
      sender_domain: 'newco.com',
      dismissed_by: 'user-1',
      suggestion_id: 's-jc',
    });
    // The job-change branch must NOT fall through to the email blocklist.
    expect(m.addToBlocklist).not.toHaveBeenCalled();
  });
});
