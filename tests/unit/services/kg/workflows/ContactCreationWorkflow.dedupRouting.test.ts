/**
 * ContactCreationWorkflow — UnifiedDedupMatcher routing (Story 52.4, Phase 3)
 *
 * Verifies that the creation-time auto-merge DECISION (trySimilarityDedup)
 * routes through UnifiedDedupMatcher when one is wired:
 *  - a same-source (e.g. LinkedIn re-capture) high-score candidate is
 *    downgraded to 'review' by the matcher and must NOT be auto-merged
 *    (AC5 / UU-2: same-source records never silently join).
 *  - a cross-source high-score candidate clears the 'auto' band and IS
 *    auto-merged.
 *  - when no matcher is wired (existing callers), the pre-52.4 behavior
 *    (unconditional merge of the best raw-similarity match) is preserved.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ContactCreationWorkflow } from '../../../../../src/services/kg/workflows/contactWorkflow/creation/ContactCreationWorkflow';
import { UnifiedDedupMatcher } from '../../../../../src/services/kg/workflows/deduplication/scoring/UnifiedDedupMatcher';
import type { ContactCreationWorkflowServices } from '../../../../../src/services/kg/workflows/contactWorkflow/creation/ContactCreationWorkflow.types';

// The existing candidate is itself a LinkedIn-captured contact — tests vary
// the NEW contact's `source` to exercise the same-source vs. cross-source
// band downgrade (`resolveSameSource` needs BOTH sides' source to compare).
const CANDIDATE_ENTITY = {
  id: 'existing-contact-1',
  type: 'Contact',
  properties: {
    first_name: 'Jane',
    last_name: 'Doe',
    email: 'jane.doe@example.com',
    company: 'Acme Corp',
    source: 'linkedin',
  },
  is_current: 1,
  created_at: '2024-01-01',
  updated_at: '2024-01-01',
};

function buildServices(
  overrides: Partial<ContactCreationWorkflowServices> = {}
): ContactCreationWorkflowServices {
  const entityService: any = {
    createEntity: vi.fn().mockResolvedValue({
      success: true,
      data: { id: 'new-contact-1', type: 'Contact', properties: {} },
    }),
    updateEntity: vi.fn().mockResolvedValue({
      success: true,
      data: {
        id: CANDIDATE_ENTITY.id,
        type: 'Contact',
        properties: { ...CANDIDATE_ENTITY.properties, company: 'Acme Corp' },
      },
    }),
    batchGet: vi.fn().mockResolvedValue({ success: true, data: [] }),
  };

  const searchService: any = {
    findDuplicates: vi.fn().mockResolvedValue({
      success: true,
      data: [{ entity: CANDIDATE_ENTITY, similarity: 0.95 }],
    }),
  };

  const transactionManager: any = {
    withTransaction: vi.fn(async (fn: any) => fn({})),
  };

  const validationService: any = {
    getRegion: vi.fn().mockReturnValue('US'),
    validateContactForm: vi
      .fn()
      .mockResolvedValue({ isValid: true, errors: [] }),
  };

  const contactRelationService: any = {
    createContactRelations: vi.fn().mockResolvedValue([]),
  };

  return {
    entityService,
    searchService,
    transactionManager,
    validationService,
    contactRelationService,
    ...overrides,
  };
}

describe('ContactCreationWorkflow - UnifiedDedupMatcher routing (Story 52.4 Phase 3)', () => {
  let services: ContactCreationWorkflowServices;

  beforeEach(() => {
    services = buildServices();
  });

  it('does NOT auto-merge a same-source high-score candidate (AC5 / UU-2)', async () => {
    const unifiedMatcher = new UnifiedDedupMatcher();
    const workflow = new ContactCreationWorkflow({
      ...services,
      unifiedMatcher,
    });

    const result = await workflow.createContact({
      contact_data: {
        first_name: 'Jane',
        last_name: 'Doe',
        email: 'jane.doe@example.com',
        company: 'Acme Corp',
        source: 'linkedin',
      },
      auto_deduplicate: true,
      auto_merge: true,
    });

    expect(result.success).toBe(true);
    // Same-source recapture: the matcher downgrades an otherwise-auto band
    // to 'review', so the workflow must create a NEW contact, not merge.
    expect((services.entityService as any).createEntity).toHaveBeenCalled();
    expect((services.entityService as any).updateEntity).not.toHaveBeenCalled();
    expect(result.data!.was_merged).toBe(false);
    expect(result.data!.duplicates_found.length).toBeGreaterThan(0);
    expect(result.data!.warnings.length).toBeGreaterThan(0);
  });

  it('auto-merges a cross-source high-score candidate', async () => {
    const unifiedMatcher = new UnifiedDedupMatcher();
    const workflow = new ContactCreationWorkflow({
      ...services,
      unifiedMatcher,
    });

    const result = await workflow.createContact({
      contact_data: {
        first_name: 'Jane',
        last_name: 'Doe',
        email: 'jane.doe@example.com',
        company: 'Acme Corp',
        // A scalar field the candidate lacks, so the 50.6 reconciler has a
        // fill and the auto-merge writes an update (post-merge with Story 50.6:
        // an empty-fill auto-merge skips the update).
        job_title: 'Engineer',
        source: 'gmail',
      },
      auto_deduplicate: true,
      auto_merge: true,
    });

    expect(result.success).toBe(true);
    expect((services.entityService as any).updateEntity).toHaveBeenCalled();
    expect((services.entityService as any).createEntity).not.toHaveBeenCalled();
    expect(result.data!.was_merged).toBe(true);
    expect(result.data!.contact!.id).toBe(CANDIDATE_ENTITY.id);
  });

  it('falls back to unconditional merge when no matcher is wired (pre-52.4 behavior)', async () => {
    // No `unifiedMatcher` passed — existing callers (e.g. ContactWorkflowService
    // unit tests that construct the workflow without one) must keep their
    // pre-Phase-3 auto-merge-on-best-raw-similarity-match behavior.
    const workflow = new ContactCreationWorkflow(services);

    const result = await workflow.createContact({
      contact_data: {
        first_name: 'Jane',
        last_name: 'Doe',
        email: 'jane.doe@example.com',
        company: 'Acme Corp',
        // Fillable scalar the candidate lacks (see cross-source test above).
        job_title: 'Engineer',
        source: 'linkedin', // same source as candidate — irrelevant w/o a matcher
      },
      auto_deduplicate: true,
      auto_merge: true,
    });

    expect(result.success).toBe(true);
    expect((services.entityService as any).updateEntity).toHaveBeenCalled();
    expect(result.data!.was_merged).toBe(true);
  });

  it('uses the review-threshold floor (not the old 0.7 literal) for candidate generation', async () => {
    const unifiedMatcher = new UnifiedDedupMatcher();
    const workflow = new ContactCreationWorkflow({
      ...services,
      unifiedMatcher,
    });

    await workflow.createContact({
      contact_data: {
        first_name: 'Jane',
        last_name: 'Doe',
        email: 'jane.doe@example.com',
        source: 'gmail',
      },
      auto_deduplicate: true,
      auto_merge: false,
    });

    const call = (services.searchService as any).findDuplicates.mock
      .calls[0][0];
    expect(call.similarity_threshold).toBe(0.65);
    expect(call.similarity_threshold).not.toBe(0.7);
  });
});
