// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { SuggestionWorkflowService } from '../../../../../../src/services/kg/workflows/suggestionApproval/SuggestionWorkflowService';
import type { AISuggestion } from '../../../../../../src/repositories/AISuggestionRepository';
import type { AddSuppressionInput } from '../../../../../../src/repositories/JobChangeHintSuppressionRepository.types';
import { createRecordingGraphChangePort } from '../../../../../../src/services/kg/graphChange';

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

/**
 * Story 59.3 — DMA job-change routing. A `job_change` suggestion carrying
 * `payload.linkedin_dma` (standalone OR coalesced into a 55.6 hint) must
 * route through the injected `linkedInDmaJobChangeApplier`, NOT the plain
 * 55.6 no-op path above.
 */
function dmaJobChangeSuggestion(): AISuggestion {
  return {
    id: 's-dma',
    suggestionType: 'job_change',
    payload: {
      kind: 'linkedin_dma_job_change',
      entity_id: 'entity-1',
      contact_id: 'entity-1',
      current_company: 'OldCo',
      linkedin_dma: {
        old_company: 'OldCo',
        new_company: 'NewCo',
        old_position: 'Engineer',
        new_position: 'Senior Engineer',
        prev_snapshot_date: '2026-01-01T00:00:00.000Z',
        next_snapshot_date: '2026-02-01T00:00:00.000Z',
        remote_id: 'url:linkedin.com/in/jane',
        source: 'linkedin_dma',
        dedup_key: 'entity-1|newco|senior engineer',
      },
    },
    confidence: 0.9,
    status: 'pending',
    sourceContext: 'job_change_linkedin_dma_v1',
    createdAt: '',
    updatedAt: '',
  } as AISuggestion;
}

describe('SuggestionWorkflowService — linkedin_dma job_change (Story 59.3)', () => {
  it('routes a standalone DMA job-change suggestion through the injected applier', async () => {
    const suggestion = dmaJobChangeSuggestion();
    const applier = vi.fn(async () => ({ success: true }));
    const approve = vi.fn(async () => ({ ...suggestion, status: 'approved' }));
    const suggestionRepo = {
      findByIdAsEntity: vi.fn(async () => suggestion),
      approve,
      createAuditEntry: vi.fn(async () => undefined),
    } as never;
    const graphChangePort = createRecordingGraphChangePort();

    const service = new SuggestionWorkflowService(
      undefined,
      suggestionRepo,
      { addToBlocklist: vi.fn() } as never,
      {
        entityService: { createEntity: vi.fn() },
        linkedInDmaJobChangeApplier: applier,
        graphChangePort,
      }
    );

    const result = await service.approveSuggestion('s-dma', 'user-1');

    expect(result.success).toBe(true);
    expect(applier).toHaveBeenCalledWith(suggestion.payload);
    expect(approve).toHaveBeenCalledWith('s-dma', 'user-1');
    expect(result.data?.suggestion.status).toBe('approved');
    // The contact (payload `contact_id`) is announced through the port.
    expect(graphChangePort.changes).toEqual([
      {
        entity_type: 'Contact',
        operation: 'updated',
        entity_ids: ['entity-1'],
      },
    ]);
  });

  it('approving a COALESCED hint (top-level contact_id only) applies the DMA change and announces that contact', async () => {
    const base = jobChangeSuggestion();
    const coalesced = {
      ...base,
      id: 's-coalesced-approve',
      payload: {
        ...base.payload,
        linkedin_dma: dmaJobChangeSuggestion().payload.linkedin_dma,
      },
    } as AISuggestion;
    expect(coalesced.payload).not.toHaveProperty('entity_id');
    const applier = vi.fn(async () => ({ success: true }));
    const suggestionRepo = {
      findByIdAsEntity: vi.fn(async () => coalesced),
      approve: vi.fn(async () => ({ ...coalesced, status: 'approved' })),
    } as never;
    const graphChangePort = createRecordingGraphChangePort();

    const service = new SuggestionWorkflowService(
      undefined,
      suggestionRepo,
      { addToBlocklist: vi.fn() } as never,
      {
        entityService: { createEntity: vi.fn() },
        linkedInDmaJobChangeApplier: applier,
        graphChangePort,
      }
    );

    const result = await service.approveSuggestion(
      's-coalesced-approve',
      'user-1'
    );

    expect(result.success).toBe(true);
    expect(applier).toHaveBeenCalledWith(coalesced.payload);
    expect(graphChangePort.changes).toEqual([
      {
        entity_type: 'Contact',
        operation: 'updated',
        entity_ids: [base.payload.contact_id],
      },
    ]);
  });

  it('a plain 55.6 hint (no linkedin_dma evidence) still no-ops through the old path, never the DMA applier', async () => {
    const suggestion = jobChangeSuggestion();
    const applier = vi.fn(async () => ({ success: true }));
    const approve = vi.fn(async () => ({ ...suggestion, status: 'approved' }));
    const suggestionRepo = {
      findByIdAsEntity: vi.fn(async () => suggestion),
      approve,
      createAuditEntry: vi.fn(async () => undefined),
    } as never;

    const service = new SuggestionWorkflowService(
      undefined,
      suggestionRepo,
      { addToBlocklist: vi.fn() } as never,
      {
        entityService: { createEntity: vi.fn() },
        linkedInDmaJobChangeApplier: applier,
      }
    );

    const result = await service.approveSuggestion('s-jc', 'user-1');

    expect(result.success).toBe(true);
    expect(applier).not.toHaveBeenCalled();
    expect(approve).toHaveBeenCalledWith('s-jc', 'user-1');
  });

  it('dismissing a COALESCED hint (sender_domain + linkedin_dma) writes the suppression and never invokes the DMA applier', async () => {
    // A 55.6 hint the DMA diff coalesced evidence into: BOTH the
    // (contact_id, sender_domain) pair AND the linkedin_dma block present.
    const coalesced = {
      ...jobChangeSuggestion(),
      id: 's-coalesced',
      payload: {
        ...jobChangeSuggestion().payload,
        linkedin_dma: {
          old_company: 'OldCo',
          new_company: 'NewCo',
          old_position: 'Engineer',
          new_position: 'Senior Engineer',
          prev_snapshot_date: '2026-01-01T00:00:00.000Z',
          next_snapshot_date: '2026-02-01T00:00:00.000Z',
          remote_id: 'url:linkedin.com/in/jane',
          source: 'linkedin_dma',
          dedup_key: 'c-jane|newco|senior engineer',
        },
      },
    } as AISuggestion;

    const applier = vi.fn(async () => ({ success: true }));
    const addSuppression = vi.fn();
    const addToBlocklist = vi.fn();
    const dismiss = vi.fn(async () => ({ ...coalesced, status: 'dismissed' }));
    const suggestionRepo = {
      findByIdAsEntity: vi.fn(async () => coalesced),
      dismiss,
      createAuditEntry: vi.fn(async () => undefined),
    } as never;

    const service = new SuggestionWorkflowService(
      undefined,
      suggestionRepo,
      { addToBlocklist } as never,
      {
        entityService: { createEntity: vi.fn() },
        linkedInDmaJobChangeApplier: applier,
        jobChangeHintSuppressionRepo: { addSuppression },
      }
    );

    const result = await service.dismissSuggestion('s-coalesced', 'user-1');

    expect(result.success).toBe(true);
    expect(dismiss).toHaveBeenCalledWith('s-coalesced', 'user-1');
    expect(addSuppression).toHaveBeenCalledTimes(1);
    expect(addSuppression).toHaveBeenCalledWith({
      contact_id: 'c-jane',
      sender_domain: 'newco.com',
      dismissed_by: 'user-1',
      suggestion_id: 's-coalesced',
    });
    // Dismissal is never an apply: the DMA applier must not run, and the
    // email blocklist path must not be taken either.
    expect(applier).not.toHaveBeenCalled();
    expect(addToBlocklist).not.toHaveBeenCalled();
  });

  it('throws (leaving the suggestion pending) when the DMA applier is unwired', async () => {
    const suggestion = dmaJobChangeSuggestion();
    const approve = vi.fn();
    const suggestionRepo = {
      findByIdAsEntity: vi.fn(async () => suggestion),
      approve,
      createAuditEntry: vi.fn(async () => undefined),
    } as never;

    const service = new SuggestionWorkflowService(
      undefined,
      suggestionRepo,
      { addToBlocklist: vi.fn() } as never,
      {
        entityService: { createEntity: vi.fn() },
        // linkedInDmaJobChangeApplier intentionally omitted.
      }
    );

    const result = await service.approveSuggestion('s-dma', 'user-1');

    expect(result.success).toBe(false);
    expect(approve).not.toHaveBeenCalled();
  });
});
