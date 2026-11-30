// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 77.2 — the relation-level apply helpers take an injected company
 * resolver: a resolver that lands on the current employer rotates nothing,
 * `createFirstEmployment` reports a failed lookup or link, and
 * `findOrCreateCompany` stamps the creating caller's source, data and user.
 */
import { describe, it, expect, vi } from 'vitest';
import {
  applyRelationLevelChanges,
  createFirstEmployment,
  findOrCreateCompany,
} from '../../../../src/electron/services/linkedinTabDiffRelationApply';

const NOW = '2026-11-30T10:00:00.000Z';

function deps() {
  return {
    entityService: {
      getEntity: vi.fn(),
      createEntity: vi.fn(async (o: { name: string }) => ({
        success: true,
        data: { id: 'company-new', type: 'Company', name: o.name },
      })),
      queryEntities: vi.fn(async () => ({
        success: true,
        data: { entities: [] },
      })),
      updateEntity: vi.fn(),
      markVerified: vi.fn(),
    },
    relationService: {
      queryRelations: vi.fn(),
      createRelation: vi.fn(async () => ({
        success: true,
        data: { id: 'rel-works-at' },
      })),
      endRelation: vi.fn(),
      updateRelation: vi.fn(),
    },
    observationRepository: { create: vi.fn() },
    transactionManager: { withTransaction: async (fn: any) => fn() },
  };
}

describe('applyRelationLevelChanges with a company resolver (Story 77.2)', () => {
  it('rotates nothing when the resolver matches the current employer', async () => {
    const d = deps();
    const resolveCompany = vi.fn(async () => ({
      success: true,
      data: { id: 'company-acme', type: 'Company' } as never,
    }));
    const result = await applyRelationLevelChanges({
      contactId: 'contact-1',
      deltas: { company: 'Acme Holding SA', jobTitle: null },
      current: {
        relationId: 'rel-current',
        company: { id: 'company-acme', name: 'Acme' },
        jobTitle: 'CTO',
      },
      deps: d as never,
      now: NOW,
      source: 'agent_proposal_merge_x',
      resolveCompany,
    });
    expect(resolveCompany).toHaveBeenCalledWith('Acme Holding SA');
    expect(result).toEqual({
      success: true,
      observationsCreated: 0,
      relationsChanged: 1,
    });
    expect(d.relationService.endRelation).not.toHaveBeenCalled();
    expect(d.relationService.createRelation).not.toHaveBeenCalled();
  });
});

describe('createFirstEmployment (Story 77.2)', () => {
  const base = {
    contactId: 'contact-1',
    company: 'Acme',
    now: NOW,
    source: 'agent_proposal_merge_x',
  };

  it('creates the first works_at with the job title and one observation', async () => {
    const d = deps();
    const result = await createFirstEmployment({
      ...base,
      jobTitle: 'CTO',
      deps: d as never,
    });
    expect(result).toEqual({
      success: true,
      observationsCreated: 1,
      relationsChanged: 1,
    });
    expect(d.relationService.createRelation).toHaveBeenCalledWith({
      from: 'contact-1',
      to: 'company-new',
      type: 'works_at',
      properties: {
        is_current: true,
        start_date: '2026-11-30',
        valid_from: NOW,
        job_title: 'CTO',
      },
      source: 'agent_proposal_merge_x',
    });
  });

  it('returns the resolver error when the company cannot be resolved', async () => {
    const d = deps();
    const result = await createFirstEmployment({
      ...base,
      jobTitle: null,
      deps: d as never,
      resolveCompany: async () => ({ success: false, error: 'SEARCH_DOWN' }),
    });
    expect(result).toEqual({ success: false, error: 'SEARCH_DOWN' });
    expect(d.relationService.createRelation).not.toHaveBeenCalled();
  });

  it('defaults the lookup error when the resolver gives none', async () => {
    const result = await createFirstEmployment({
      ...base,
      jobTitle: null,
      deps: deps() as never,
      resolveCompany: async () => ({ success: true, data: undefined }),
    });
    expect(result).toEqual({ success: false, error: 'COMPANY_LOOKUP_FAILED' });
  });

  it('fails when the works_at cannot be created', async () => {
    const d = deps();
    d.relationService.createRelation.mockResolvedValueOnce({
      success: false,
    } as never);
    const result = await createFirstEmployment({
      ...base,
      jobTitle: null,
      deps: d as never,
    });
    expect(result).toEqual({
      success: false,
      error: 'CREATE_WORKS_AT_FAILED',
    });
    expect(d.observationRepository.create).not.toHaveBeenCalled();
  });

  it('passes the link error through', async () => {
    const d = deps();
    d.relationService.createRelation.mockResolvedValueOnce({
      success: false,
      error: 'FK_FAILED',
    } as never);
    const result = await createFirstEmployment({
      ...base,
      jobTitle: null,
      deps: d as never,
    });
    expect(result).toEqual({ success: false, error: 'FK_FAILED' });
  });
});

describe('findOrCreateCompany create options (Story 77.2)', () => {
  it('stamps the caller source, extra data and user on a created company', async () => {
    const d = deps();
    await findOrCreateCompany(' Acme ', d.entityService as never, {
      source: 'suggestion_approval',
      data: { domain: 'acme.ch' },
      userId: 'agent:claude-desktop',
    });
    expect(d.entityService.createEntity).toHaveBeenCalledWith({
      type: 'Company',
      name: 'Acme',
      data: { domain: 'acme.ch', name: 'Acme' },
      source: 'suggestion_approval',
      userId: 'agent:claude-desktop',
    });
  });

  it('keeps the linkedin_diff source and no user by default', async () => {
    const d = deps();
    await findOrCreateCompany('Acme', d.entityService as never);
    expect(d.entityService.createEntity).toHaveBeenCalledWith({
      type: 'Company',
      name: 'Acme',
      data: { name: 'Acme' },
      source: 'linkedin_diff',
    });
  });
});
