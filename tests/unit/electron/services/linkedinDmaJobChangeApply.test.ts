// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
// @vitest-environment node
/**
 * linkedinDmaJobChangeApply tests (Story 59.3) — mirrors
 * `applyConfirmedConflict`'s test style: spy `applyProfileDiff`-deps,
 * assert the built params, and assert malformed payloads never reach the
 * engine.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { applyDmaJobChange } from '../../../../src/electron/services/linkedinDmaJobChangeApply';
import type { ApplyDiffDeps } from '../../../../src/electron/services/linkedinTabDiff';

function makeDeps(): {
  deps: ApplyDiffDeps;
  createEntity: ReturnType<typeof vi.fn>;
  createRelation: ReturnType<typeof vi.fn>;
  endRelation: ReturnType<typeof vi.fn>;
  updateRelation: ReturnType<typeof vi.fn>;
  updateEntity: ReturnType<typeof vi.fn>;
  markVerified: ReturnType<typeof vi.fn>;
  getEntity: ReturnType<typeof vi.fn>;
  queryRelations: ReturnType<typeof vi.fn>;
  observationCreate: ReturnType<typeof vi.fn>;
} {
  const createEntity = vi.fn().mockResolvedValue({
    success: true,
    data: {
      id: 'company-new',
      type: 'Company',
      name: 'NewCo',
      properties: { name: 'NewCo' },
    },
  });
  const createRelation = vi
    .fn()
    .mockResolvedValue({ success: true, data: { id: 'rel-new' } });
  const endRelation = vi.fn().mockResolvedValue({ success: true, data: {} });
  const updateRelation = vi.fn().mockResolvedValue({ success: true, data: {} });
  const updateEntity = vi.fn().mockResolvedValue({ success: true, data: {} });
  const markVerified = vi
    .fn()
    .mockResolvedValue({ success: true, data: { lastVerifiedAt: 'now' } });
  const getEntity = vi.fn().mockImplementation(async (id: string) => {
    if (id === 'company-old') {
      return {
        success: true,
        data: { id: 'company-old', type: 'Company', name: 'OldCo', properties: {} },
      };
    }
    return { success: true, data: null };
  });
  const queryRelations = vi.fn().mockResolvedValue({
    success: true,
    data: [
      {
        id: 'rel-1',
        from_entity_id: 'entity-1',
        to_entity_id: 'company-old',
        relation_type: 'works_at',
        valid_from: '2025-01-01T00:00:00Z',
        properties: { job_title: 'Engineer' },
      },
    ],
  });
  const observationCreate = vi.fn();

  const deps: ApplyDiffDeps = {
    entityService: {
      getEntity,
      createEntity,
      queryEntities: vi.fn().mockResolvedValue({ success: true, data: { entities: [] } }),
      updateEntity,
      markVerified,
    } as unknown as ApplyDiffDeps['entityService'],
    relationService: {
      queryRelations,
      createRelation,
      endRelation,
      updateRelation,
    } as unknown as ApplyDiffDeps['relationService'],
    observationRepository: { create: observationCreate },
    transactionManager: { withTransaction: (fn) => fn() },
  };

  return {
    deps,
    createEntity,
    createRelation,
    endRelation,
    updateRelation,
    updateEntity,
    markVerified,
    getEntity,
    queryRelations,
    observationCreate,
  };
}

describe('applyDmaJobChange', () => {
  let mocks: ReturnType<typeof makeDeps>;

  beforeEach(() => {
    mocks = makeDeps();
  });

  it('builds { contactId, applyCompany, applyJobTitle, sourceLabel: "linkedin_dma" } and delegates to the shared engine', async () => {
    const payload = {
      entity_id: 'entity-1',
      contact_id: 'entity-1',
      linkedin_dma: {
        old_company: 'OldCo',
        new_company: 'NewCo',
        old_position: 'Engineer',
        new_position: 'Senior Engineer',
      },
    };

    const result = await applyDmaJobChange(payload, mocks.deps);

    expect(result.success).toBe(true);
    // The rotation engine ran — createRelation was called for the new company.
    expect(mocks.createRelation).toHaveBeenCalledTimes(1);
    const relCall = mocks.createRelation.mock.calls[0][0];
    expect(relCall.type).toBe('works_at');
    // Every observation this apply writes carries the exact source label.
    expect(mocks.observationCreate).toHaveBeenCalled();
    const sources = mocks.observationCreate.mock.calls.map(
      (call) => call[0].source
    );
    expect(sources.every((s) => s === 'linkedin_dma')).toBe(true);
  });

  it('falls back to contact_id when entity_id is absent (coalesced 55.6 payload)', async () => {
    const payload = {
      contact_id: 'entity-1',
      sender_domain: 'newco.com',
      current_company: 'OldCo',
      current_company_id: 'company-old',
      linkedin_dma: {
        new_company: 'NewCo',
      },
    };

    const result = await applyDmaJobChange(payload, mocks.deps);

    expect(result.success).toBe(true);
    expect(mocks.queryRelations).toHaveBeenCalledWith(
      expect.objectContaining({ from_entity_id: 'entity-1' })
    );
  });

  it('returns a typed failure and never calls the engine when the payload is missing an id', async () => {
    const payload = {
      linkedin_dma: { new_company: 'NewCo' },
    };

    const result = await applyDmaJobChange(payload, mocks.deps);

    expect(result.success).toBe(false);
    expect((result as { error: string }).error).toBe(
      'LINKEDIN_DMA_JOB_CHANGE_PAYLOAD_INVALID'
    );
    expect(mocks.createRelation).not.toHaveBeenCalled();
    expect(mocks.queryRelations).not.toHaveBeenCalled();
  });

  it('returns a typed failure and never calls the engine when linkedin_dma has neither new_company nor new_position', async () => {
    const payload = {
      entity_id: 'entity-1',
      linkedin_dma: { old_company: 'OldCo' },
    };

    const result = await applyDmaJobChange(payload, mocks.deps);

    expect(result.success).toBe(false);
    expect((result as { error: string }).error).toBe(
      'LINKEDIN_DMA_JOB_CHANGE_PAYLOAD_INVALID'
    );
    expect(mocks.createRelation).not.toHaveBeenCalled();
  });

  it('returns a typed failure and never calls the engine when linkedin_dma is missing entirely', async () => {
    const payload = { entity_id: 'entity-1' };

    const result = await applyDmaJobChange(payload, mocks.deps);

    expect(result.success).toBe(false);
    expect((result as { error: string }).error).toBe(
      'LINKEDIN_DMA_JOB_CHANGE_PAYLOAD_INVALID'
    );
    expect(mocks.createRelation).not.toHaveBeenCalled();
  });
});
