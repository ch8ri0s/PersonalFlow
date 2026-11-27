// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 77.2 — the merge applier stores the added email with the type its
 * domain implies: `personal` on a public provider, `work` otherwise.
 */
import { describe, it, expect, vi } from 'vitest';
import {
  createProposalMergeApplier,
  emailTypeFor,
} from '../../../../src/electron/services/proposalMergeApply';

function deps() {
  return {
    entityService: {
      getEntity: vi.fn().mockResolvedValue({
        success: true,
        data: { id: 'c-1', type: 'Contact', properties: {}, is_current: 1 },
      }),
      createEntity: vi
        .fn()
        .mockResolvedValue({ success: true, data: { id: 'e-1' } }),
      queryEntities: vi.fn(),
      updateEntity: vi.fn(),
      markVerified: vi.fn(),
    },
    relationService: {
      queryRelations: vi.fn().mockResolvedValue({ success: true, data: [] }),
      createRelation: vi
        .fn()
        .mockResolvedValue({ success: true, data: { id: 'r-1' } }),
      endRelation: vi.fn(),
      updateRelation: vi.fn(),
    },
    observationRepository: { create: vi.fn() },
    transactionManager: { withTransaction: async (fn: any) => fn() },
    searchService: {
      findByEmail: vi.fn().mockResolvedValue({ success: true, data: [] }),
      findCompanyByDomain: vi.fn(),
      fullTextSearch: vi.fn(),
    },
  };
}

describe('proposal merge email type (Story 77.2)', () => {
  it('emailTypeFor: personal for a public provider, work otherwise', () => {
    expect(emailTypeFor('jane@gmail.com')).toBe('personal');
    expect(emailTypeFor('jane@acme.ch')).toBe('work');
  });

  it.each([
    ['jane@gmail.com', 'personal'],
    ['jane@acme.ch', 'work'],
  ])('stores and links %s as %s', async (email, type) => {
    const d = deps();
    const result = await createProposalMergeApplier(d as any)({
      target_entity_id: 'c-1',
      values: { email },
      actor: 'user-1',
    });
    expect(result).toEqual({ success: true });
    expect(d.entityService.createEntity).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'Email',
        data: expect.objectContaining({ address: email, type }),
      })
    );
    expect(d.relationService.createRelation).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'has_email',
        properties: { is_primary: false, type },
      })
    );
  });
});
