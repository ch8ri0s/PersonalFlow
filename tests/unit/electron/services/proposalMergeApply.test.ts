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

// ─────────────────────────────────────────────────────────────────────
// Refusals, the email-ownership path and the name / company engine
// ─────────────────────────────────────────────────────────────────────

const CONTACT = {
  id: 'c-1',
  type: 'Contact',
  properties: { first_name: 'J.', last_name: 'Doe' },
  is_current: 1,
};

function engineDeps(
  opts: {
    entities?: Record<string, unknown>;
    emailEntities?: Array<{ id: string }>;
    emailOwner?: string;
    companiesByDomain?: Array<{ id: string }>;
  } = {}
) {
  const d = deps();
  const entities: Record<string, unknown> = {
    'c-1': CONTACT,
    ...opts.entities,
  };
  d.entityService.getEntity = vi.fn(async (id: string) =>
    entities[id]
      ? { success: true, data: entities[id] }
      : { success: false, error: 'NOT_FOUND' }
  );
  d.entityService.createEntity = vi.fn(async (o: { type: string }) => ({
    success: true,
    data: { id: `${o.type.toLowerCase()}-new`, type: o.type, properties: {} },
  }));
  d.entityService.queryEntities = vi.fn(async () => ({
    success: true,
    data: { entities: [] },
  }));
  d.entityService.updateEntity = vi.fn(async () => ({
    success: true,
    data: CONTACT,
  }));
  d.relationService.queryRelations = vi.fn(
    async (q: { relation_type: string }) => ({
      success: true,
      data:
        q.relation_type === 'has_email' && opts.emailOwner
          ? [{ from_entity_id: opts.emailOwner }]
          : [],
    })
  );
  d.searchService.findByEmail = vi.fn(async () => ({
    success: true,
    data: opts.emailEntities ?? [],
  }));
  d.searchService.findCompanyByDomain = vi.fn(async () => ({
    success: true,
    data: opts.companiesByDomain ?? [],
  }));
  d.searchService.fullTextSearch = vi.fn(async () => ({
    success: true,
    data: [],
  }));
  return d;
}

function worksAt(d: ReturnType<typeof deps>): Record<string, unknown> {
  const call = d.relationService.createRelation.mock.calls.find(
    (c: any[]) => c[0].type === 'works_at'
  );
  return call?.[0];
}

describe('proposal merge applier (Story 77.2)', () => {
  it.each([
    ['a missing target', {}, 'c-missing'],
    [
      'a soft-deleted contact',
      { 'c-gone': { ...CONTACT, id: 'c-gone', is_current: 0 } },
      'c-gone',
    ],
    [
      'a target that is not a contact',
      { 'co-1': { id: 'co-1', type: 'Company', properties: {} } },
      'co-1',
    ],
  ])('refuses %s as TARGET_NOT_FOUND', async (_label, entities, target) => {
    const d = engineDeps({ entities });
    const result = await createProposalMergeApplier(d as any)({
      target_entity_id: target,
      values: { email: 'jane@acme.ch', first_name: 'Jane' },
      actor: 'user-1',
    });
    expect(result).toEqual({ success: false, code: 'TARGET_NOT_FOUND' });
    expect(d.entityService.createEntity).not.toHaveBeenCalled();
    expect(d.relationService.createRelation).not.toHaveBeenCalled();
  });

  it('refuses an email another contact owns before writing anything', async () => {
    const d = engineDeps({
      emailEntities: [{ id: 'email-9' }],
      emailOwner: 'c-other',
    });
    const result = await createProposalMergeApplier(d as any)({
      target_entity_id: 'c-1',
      values: { email: 'jane@acme.ch', first_name: 'Jane' },
      actor: 'user-1',
    });
    expect(result).toEqual({ success: false, code: 'EMAIL_OWNED_BY_OTHER' });
    expect(d.entityService.createEntity).not.toHaveBeenCalled();
    expect(d.relationService.createRelation).not.toHaveBeenCalled();
    expect(d.entityService.updateEntity).not.toHaveBeenCalled();
  });

  it('does nothing for an email the target already owns', async () => {
    const d = engineDeps({
      emailEntities: [{ id: 'email-1' }],
      emailOwner: 'c-1',
    });
    const result = await createProposalMergeApplier(d as any)({
      target_entity_id: 'c-1',
      values: { email: 'jane@acme.ch' },
      actor: 'user-1',
    });
    expect(result).toEqual({ success: true });
    expect(d.entityService.createEntity).not.toHaveBeenCalled();
    expect(d.relationService.createRelation).not.toHaveBeenCalled();
  });

  it('links an existing unowned email entity instead of creating one', async () => {
    const d = engineDeps({ emailEntities: [{ id: 'email-orphan' }] });
    const result = await createProposalMergeApplier(d as any)({
      target_entity_id: 'c-1',
      values: { email: 'jane@acme.ch' },
      actor: 'agent:claude-desktop',
    });
    expect(result).toEqual({ success: true });
    expect(d.entityService.createEntity).not.toHaveBeenCalled();
    expect(d.relationService.createRelation).toHaveBeenCalledWith({
      from: 'c-1',
      to: 'email-orphan',
      type: 'has_email',
      properties: { is_primary: false, type: 'work' },
      source: 'suggestion_approval',
      userId: 'agent:claude-desktop',
    });
  });

  it.each([
    [{ success: false, error: 'DB_LOCKED' }, 'DB_LOCKED'],
    [{ success: true, data: null }, 'Failed to create the email'],
  ])('throws when the email cannot be created (%o)', async (created, msg) => {
    const d = engineDeps();
    d.entityService.createEntity = vi.fn(async () => created) as never;
    await expect(
      createProposalMergeApplier(d as any)({
        target_entity_id: 'c-1',
        values: { email: 'jane@acme.ch' },
        actor: 'user-1',
      })
    ).rejects.toThrow(msg);
  });

  it.each([
    [{ success: false, error: 'FK_FAILED' }, 'FK_FAILED'],
    [{ success: false }, 'Failed to link the email'],
  ])('throws when the email cannot be linked (%o)', async (linked, msg) => {
    const d = engineDeps();
    d.relationService.createRelation = vi.fn(async () => linked) as never;
    await expect(
      createProposalMergeApplier(d as any)({
        target_entity_id: 'c-1',
        values: { email: 'jane@acme.ch' },
        actor: 'user-1',
      })
    ).rejects.toThrow(msg);
  });

  it('writes the name through the diff engine with merge provenance', async () => {
    const d = engineDeps();
    const result = await createProposalMergeApplier(d as any)({
      target_entity_id: 'c-1',
      values: { first_name: 'Jane', last_name: null },
      actor: 'user-1',
    });
    expect(result).toEqual({ success: true });
    expect(d.entityService.updateEntity).toHaveBeenCalledWith('c-1', {
      properties: { first_name: 'Jane' },
    });
    expect(d.observationRepository.create).toHaveBeenCalledWith(
      expect.objectContaining({
        source: expect.stringMatching(/^agent_proposal_merge_\d{4}-/),
      })
    );
    expect(d.entityService.markVerified).not.toHaveBeenCalled();
  });

  it('links the proposal matched company as the first works_at', async () => {
    const d = engineDeps({
      entities: {
        'company-acme': {
          id: 'company-acme',
          type: 'Company',
          properties: { name: 'Acme' },
        },
      },
    });
    const result = await createProposalMergeApplier(d as any)({
      target_entity_id: 'c-1',
      values: { company: 'Acme', company_id: 'company-acme' },
      actor: 'user-1',
    });
    expect(result).toEqual({ success: true });
    expect(d.searchService.findCompanyByDomain).not.toHaveBeenCalled();
    expect(d.entityService.createEntity).not.toHaveBeenCalled();
    expect(worksAt(d)).toEqual(
      expect.objectContaining({ from: 'c-1', to: 'company-acme' })
    );
  });

  it('links an existing company found by domain', async () => {
    const d = engineDeps({
      entities: {
        'company-found': {
          id: 'company-found',
          type: 'Company',
          properties: { name: 'Acme SA' },
        },
      },
      companiesByDomain: [{ id: 'company-found' }],
    });
    const result = await createProposalMergeApplier(d as any)({
      target_entity_id: 'c-1',
      values: { company: 'Acme', company_domain: 'acme.ch' },
      actor: 'user-1',
    });
    expect(result).toEqual({ success: true });
    expect(d.searchService.findCompanyByDomain).toHaveBeenCalledWith('acme.ch');
    expect(d.entityService.createEntity).not.toHaveBeenCalled();
    expect(worksAt(d)).toEqual(
      expect.objectContaining({ to: 'company-found' })
    );
  });

  it('creates the company with its domain when nothing matches', async () => {
    const d = engineDeps();
    const result = await createProposalMergeApplier(d as any)({
      target_entity_id: 'c-1',
      values: {
        company: 'Newco',
        company_domain: 'newco.io',
        company_id: 'company-deleted',
      },
      actor: 'agent:claude-desktop',
    });
    expect(result).toEqual({ success: true });
    expect(d.entityService.createEntity).toHaveBeenCalledWith({
      type: 'Company',
      name: 'Newco',
      data: { domain: 'newco.io', name: 'Newco' },
      source: 'suggestion_approval',
      userId: 'agent:claude-desktop',
    });
    expect(worksAt(d)).toEqual(expect.objectContaining({ to: 'company-new' }));
  });

  it('creates a company without a domain when the proposal has none', async () => {
    const d = engineDeps();
    await createProposalMergeApplier(d as any)({
      target_entity_id: 'c-1',
      values: { company: 'Newco' },
      actor: 'user-1',
    });
    expect(d.entityService.createEntity).toHaveBeenCalledWith(
      expect.objectContaining({ data: { name: 'Newco' } })
    );
  });

  it('returns the engine error when the company step fails', async () => {
    const d = engineDeps();
    d.entityService.queryEntities = vi.fn(async () => ({
      success: false,
      error: 'QUERY_FAILED',
    })) as never;
    const result = await createProposalMergeApplier(d as any)({
      target_entity_id: 'c-1',
      values: { company: 'Newco' },
      actor: 'user-1',
    });
    expect(result).toEqual({ success: false, error: 'QUERY_FAILED' });
  });
});
