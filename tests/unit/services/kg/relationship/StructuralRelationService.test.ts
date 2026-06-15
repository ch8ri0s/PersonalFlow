// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { StructuralRelationService } from '../../../../../src/services/kg/relationship/StructuralRelationService';
import type {
  StructuralRelationServiceLike,
  StructuralEntityServiceLike,
  StructuralSearchServiceLike,
} from '../../../../../src/services/kg/relationship/StructuralRelationService';

vi.mock('../../../../../src/utils/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

// ── helpers ──────────────────────────────────────────────────────────────────

function makeRelationService(
  overrides: Partial<StructuralRelationServiceLike> = {}
): StructuralRelationServiceLike {
  return {
    relationExists: vi.fn().mockResolvedValue({ success: true, data: false }),
    createRelation: vi.fn().mockResolvedValue({ success: true, data: {} }),
    ...overrides,
  };
}

function makeEntityService(
  createdId = 'entity-id-1',
  overrides: Partial<StructuralEntityServiceLike> = {}
): StructuralEntityServiceLike {
  return {
    createEntity: vi
      .fn()
      .mockResolvedValue({ success: true, data: { id: createdId } }),
    ...overrides,
  };
}

function makeSearchService(
  results: Array<{ id: string; name?: string }> = [],
  overrides: Partial<StructuralSearchServiceLike> = {}
): StructuralSearchServiceLike {
  return {
    searchByName: vi.fn().mockResolvedValue({ success: true, data: results }),
    ...overrides,
  };
}

// ── classification tests ─────────────────────────────────────────────────────

describe('StructuralRelationService.wireRelations — classification', () => {
  it('creates works_at for company field', async () => {
    const relations = makeRelationService();
    const entities = makeEntityService('company-1');
    const search = makeSearchService();
    const svc = new StructuralRelationService(relations, entities, search);

    const result = await svc.wireRelations({
      entityId: 'contact-1',
      fields: { company: 'Acme Corp' },
      source: 'csv-import',
    });

    expect(result.created).toBe(1);
    expect(result.skipped).toBe(0);
    expect(relations.createRelation).toHaveBeenCalledWith(
      expect.objectContaining({
        from: 'contact-1',
        to: 'company-1',
        type: 'works_at',
        confidence: 1.0,
        tier: 'structural',
        source: 'csv-import',
      })
    );
  });

  it('creates has_email for email field', async () => {
    const relations = makeRelationService();
    const entities = makeEntityService('email-1');
    const search = makeSearchService();
    const svc = new StructuralRelationService(relations, entities, search);

    const result = await svc.wireRelations({
      entityId: 'contact-1',
      fields: { email: 'alice@example.com' },
      source: 'csv-import',
    });

    expect(result.created).toBe(1);
    expect(relations.createRelation).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'has_email',
        tier: 'structural',
      })
    );
  });

  it('creates has_phone for phone field', async () => {
    const relations = makeRelationService();
    const entities = makeEntityService('phone-1');
    const search = makeSearchService();
    const svc = new StructuralRelationService(relations, entities, search);

    const result = await svc.wireRelations({
      entityId: 'contact-1',
      fields: { phone: '+41 77 435 39 34' },
      source: 'csv-import',
    });

    expect(result.created).toBe(1);
    expect(relations.createRelation).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'has_phone', tier: 'structural' })
    );
  });

  it('creates has_social_profile for linkedin_url field', async () => {
    const relations = makeRelationService();
    const entities = makeEntityService('profile-1');
    const search = makeSearchService();
    const svc = new StructuralRelationService(relations, entities, search);

    const result = await svc.wireRelations({
      entityId: 'contact-1',
      fields: { linkedin_url: 'https://linkedin.com/in/alice' },
      source: 'linkedin-import',
    });

    expect(result.created).toBe(1);
    expect(relations.createRelation).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'has_social_profile',
        tier: 'structural',
      })
    );
  });

  it('ignores unmapped fields (e.g. first_name)', async () => {
    const relations = makeRelationService();
    const entities = makeEntityService();
    const search = makeSearchService();
    const svc = new StructuralRelationService(relations, entities, search);

    const result = await svc.wireRelations({
      entityId: 'contact-1',
      fields: { first_name: 'Alice', last_name: 'Smith' },
      source: 'csv-import',
    });

    expect(result.created).toBe(0);
    expect(relations.createRelation).not.toHaveBeenCalled();
  });

  it('skips empty/undefined field values', async () => {
    const relations = makeRelationService();
    const entities = makeEntityService();
    const search = makeSearchService();
    const svc = new StructuralRelationService(relations, entities, search);

    const result = await svc.wireRelations({
      entityId: 'contact-1',
      fields: { company: '', email: undefined },
      source: 'csv-import',
    });

    expect(result.created).toBe(0);
    expect(relations.createRelation).not.toHaveBeenCalled();
  });
});

// ── idempotency ───────────────────────────────────────────────────────────────

describe('StructuralRelationService.wireRelations — idempotency', () => {
  it('skips existing relation on second call; no duplicate created', async () => {
    const entityId = 'contact-1';
    const companyId = 'company-1';

    const relations = makeRelationService({
      relationExists: vi
        .fn()
        .mockResolvedValueOnce({ success: true, data: false }) // first call: does not exist
        .mockResolvedValueOnce({ success: true, data: true }), // second call: already exists
    });
    const entities = makeEntityService(companyId);
    const search = makeSearchService();
    const svc = new StructuralRelationService(relations, entities, search);

    const payload = {
      entityId,
      fields: { company: 'Acme Corp' },
      source: 'csv-import',
    };

    const first = await svc.wireRelations(payload);
    expect(first.created).toBe(1);
    expect(first.skipped).toBe(0);

    const second = await svc.wireRelations(payload);
    expect(second.created).toBe(0);
    expect(second.skipped).toBe(1);

    expect(relations.createRelation).toHaveBeenCalledTimes(1);
  });
});

// ── error isolation ───────────────────────────────────────────────────────────

describe('StructuralRelationService.wireRelations — error isolation', () => {
  it('counts errors for failing fields but continues processing remaining fields', async () => {
    const entityId = 'contact-1';

    const relations: StructuralRelationServiceLike = {
      relationExists: vi.fn().mockResolvedValue({ success: true, data: false }),
      createRelation: vi
        .fn()
        .mockRejectedValueOnce(new Error('DB constraint')) // email fails
        .mockResolvedValueOnce({ success: true, data: {} }), // phone succeeds
    };
    const entities = makeEntityService('entity-id');
    const search = makeSearchService();
    const svc = new StructuralRelationService(relations, entities, search);

    const result = await svc.wireRelations({
      entityId,
      fields: { email: 'alice@example.com', phone: '+1234567890' },
      source: 'csv-import',
    });

    expect(result.errors).toBe(1);
    expect(result.created).toBe(1);
    expect(result.skipped).toBe(0);
  });
});

// ── company resolution ────────────────────────────────────────────────────────

describe('StructuralRelationService — company resolution', () => {
  it('reuses an existing company found by exact name match', async () => {
    const existingCompanyId = 'company-existing';
    const relations = makeRelationService();
    const entities = makeEntityService('should-not-be-created');
    const search = makeSearchService([
      { id: existingCompanyId, name: 'Acme Corp' },
    ]);
    const svc = new StructuralRelationService(relations, entities, search);

    await svc.wireRelations({
      entityId: 'contact-1',
      fields: { company: 'Acme Corp' },
      source: 'csv-import',
    });

    expect(entities.createEntity).not.toHaveBeenCalled();
    expect(relations.createRelation).toHaveBeenCalledWith(
      expect.objectContaining({ to: existingCompanyId })
    );
  });

  it('normalizes company name (collapses whitespace)', async () => {
    const relations = makeRelationService();
    const entities = makeEntityService('company-new');
    const search = makeSearchService();
    const svc = new StructuralRelationService(relations, entities, search);

    await svc.wireRelations({
      entityId: 'contact-1',
      fields: { company: '  Acme   Corp  ' },
      source: 'csv-import',
    });

    expect(entities.createEntity).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'Company',
        name: 'Acme Corp',
      })
    );
  });
});

// ── zero AI invocations (AC6) ─────────────────────────────────────────────────

describe('StructuralRelationService — zero AI invocations (AC6)', () => {
  beforeEach(() => vi.clearAllMocks());

  it('invokes no inference or AI methods when wiring relations', async () => {
    const { RelationshipInferenceService } = await import(
      '../../../../../src/services/kg/relationship/RelationshipInferenceService'
    );
    const inferSpy = vi.spyOn(
      RelationshipInferenceService.prototype,
      'inferConnections'
    );
    const promoteSpy = vi.spyOn(
      RelationshipInferenceService.prototype,
      'promoteInferred'
    );

    const svc = new StructuralRelationService(
      makeRelationService(),
      makeEntityService('c-1'),
      makeSearchService()
    );

    await svc.wireRelations({
      entityId: 'contact-1',
      fields: { company: 'Test Corp', email: 'test@test.com' },
      source: 'csv-import',
    });

    expect(inferSpy).not.toHaveBeenCalled();
    expect(promoteSpy).not.toHaveBeenCalled();

    inferSpy.mockRestore();
    promoteSpy.mockRestore();
  });
});
