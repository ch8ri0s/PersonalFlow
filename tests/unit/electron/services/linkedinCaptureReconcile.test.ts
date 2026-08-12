// SPDX-License-Identifier: EUPL-1.2
// @vitest-environment node
/**
 * Tests for `linkedinCaptureReconcile` — Story 50.5.
 *
 * Routes a matched LinkedIn capture's company/job_title/location through
 * the shared diff/apply engine (Story 44.3/44.4): fields LinkedIn reports
 * that aren't already stored ("fills") auto-apply; fields that disagree
 * with an already-stored value ("conflicts") queue to the Review Inbox
 * instead of being silently overwritten. Everything happens inside one
 * transaction so a mid-apply or suggestion-queue failure rolls back
 * applies AND queued suggestions together.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  reconcileCapture,
  applyConfirmedConflict,
  classifyDiffEntries,
  type CaptureContactData,
  type ReconcileCaptureDeps,
} from '../../../../src/electron/services/linkedinCaptureReconcile';
import { logger } from '../../../../src/utils/logger';
import type {
  EntityWriteServiceLike,
  ObservationWriteLike,
  RelationshipServiceLike,
  TransactionLike,
} from '../../../../src/electron/services/linkedinTabDiff';
import type { SuggestionQueueLike } from '../../../../src/electron/services/linkedinCaptureReconcileTypes';

// ─────────────────────────────────────────────────────────────────────
// Mock deps factory
// ─────────────────────────────────────────────────────────────────────

interface CurrentEmploymentFixture {
  relationId: string;
  companyId: string;
  companyName: string;
  jobTitle: string | null;
}

interface MockSetup {
  deps: ReconcileCaptureDeps;
  getEntity: ReturnType<typeof vi.fn>;
  queryRelations: ReturnType<typeof vi.fn>;
  queryEntities: ReturnType<typeof vi.fn>;
  createEntity: ReturnType<typeof vi.fn>;
  createRelation: ReturnType<typeof vi.fn>;
  endRelation: ReturnType<typeof vi.fn>;
  updateRelation: ReturnType<typeof vi.fn>;
  updateEntity: ReturnType<typeof vi.fn>;
  markVerified: ReturnType<typeof vi.fn>;
  observationCreate: ReturnType<typeof vi.fn>;
  suggestionCreate: ReturnType<typeof vi.fn>;
  suggestionFindWithOptions: ReturnType<typeof vi.fn>;
}

function makeMockDeps(
  options: {
    contactProps?: Record<string, unknown>;
    currentEmployment?: CurrentEmploymentFixture | null;
    newCompanyId?: string;
    newCompanyName?: string;
  } = {}
): MockSetup {
  const {
    contactProps = {},
    currentEmployment = null,
    newCompanyId = 'company-acme',
    newCompanyName = 'Acme Corp',
  } = options;

  const observationCreate = vi.fn();
  const suggestionCreate = vi.fn().mockResolvedValue({ id: 'sug-1' });
  const suggestionFindWithOptions = vi.fn().mockResolvedValue([]);

  const queryRelations = vi.fn().mockResolvedValue(
    currentEmployment
      ? {
          success: true,
          data: [
            {
              id: currentEmployment.relationId,
              from_entity_id: 'contact-123',
              to_entity_id: currentEmployment.companyId,
              relation_type: 'works_at',
              valid_from: '2025-01-01T00:00:00Z',
              properties: { job_title: currentEmployment.jobTitle },
            },
          ],
        }
      : { success: true, data: [] }
  );

  const getEntity = vi.fn().mockImplementation(async (id: string) => {
    if (id === 'contact-123') {
      return {
        success: true,
        data: {
          id: 'contact-123',
          type: 'Contact',
          name: 'Jane Doe',
          properties: contactProps,
          confidence: 1,
          is_current: 1,
        },
      };
    }
    if (currentEmployment && id === currentEmployment.companyId) {
      return {
        success: true,
        data: {
          id: currentEmployment.companyId,
          type: 'Company',
          name: currentEmployment.companyName,
          properties: { name: currentEmployment.companyName },
          confidence: 1,
          is_current: 1,
        },
      };
    }
    if (id === newCompanyId) {
      return {
        success: true,
        data: {
          id: newCompanyId,
          type: 'Company',
          name: newCompanyName,
          properties: { name: newCompanyName },
          confidence: 1,
          is_current: 1,
        },
      };
    }
    return { success: true, data: null };
  });

  // No pre-existing match by name — findOrCreateCompany falls through to createEntity.
  const queryEntities = vi
    .fn()
    .mockResolvedValue({ success: true, data: { entities: [] } });
  const createEntity = vi.fn().mockResolvedValue({
    success: true,
    data: {
      id: newCompanyId,
      type: 'Company',
      name: newCompanyName,
      properties: { name: newCompanyName },
      confidence: 1,
      is_current: 1,
    },
  });

  const createRelation = vi
    .fn()
    .mockResolvedValue({ success: true, data: { id: 'rel-new' } });
  const endRelation = vi.fn().mockResolvedValue({ success: true, data: {} });
  const updateRelation = vi.fn().mockResolvedValue({ success: true, data: {} });
  const updateEntity = vi.fn().mockResolvedValue({
    success: true,
    data: { id: 'contact-123', properties: contactProps },
  });

  const markVerified = vi.fn().mockResolvedValue({
    success: true,
    data: { lastVerifiedAt: '2026-07-12T00:00:00.000Z' },
  });
  const entityService: EntityWriteServiceLike = {
    getEntity,
    createEntity,
    queryEntities,
    updateEntity,
    markVerified,
  };
  const relationService: RelationshipServiceLike = {
    getContactRelations: vi.fn(),
    queryRelations,
    endRelation,
    createRelation,
    updateRelation,
  };
  const observationRepository: ObservationWriteLike = {
    create: observationCreate,
  };
  // Pass-through transaction — mirrors production's better-sqlite3
  // transaction wrapper for orchestration-test purposes.
  const transactionManager: TransactionLike = {
    withTransaction: async (fn) => fn(),
  };
  const suggestionQueue: SuggestionQueueLike = {
    create: suggestionCreate,
    findWithOptions: suggestionFindWithOptions,
  };

  return {
    deps: {
      entityService,
      relationService,
      observationRepository,
      transactionManager,
      suggestionQueue,
    },
    getEntity,
    queryRelations,
    queryEntities,
    createEntity,
    createRelation,
    endRelation,
    updateRelation,
    updateEntity,
    markVerified,
    observationCreate,
    suggestionCreate,
    suggestionFindWithOptions,
  };
}

function makeCapture(
  overrides: Partial<CaptureContactData> = {}
): CaptureContactData {
  return { first_name: 'Jane', last_name: 'Doe', ...overrides };
}

beforeEach(() => {
  vi.clearAllMocks();
});

// ─────────────────────────────────────────────────────────────────────
// 1. Company fill — no current employment, capture has a company
// ─────────────────────────────────────────────────────────────────────

describe('reconcileCapture — company fill (Branch A)', () => {
  it('creates the first works_at relation, no endRelation, and records provenance', async () => {
    const mock = makeMockDeps({ currentEmployment: null });
    const capture = makeCapture({ company: 'Acme Corp' });

    const result = await reconcileCapture('contact-123', capture, mock.deps);

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.appliedFields).toContain('company');
      expect(result.data.queuedConflicts).toBe(0);
    }

    expect(mock.createRelation).toHaveBeenCalledTimes(1);
    expect(mock.createRelation.mock.calls[0][0]).toEqual(
      expect.objectContaining({
        from: 'contact-123',
        to: 'company-acme',
        type: 'works_at',
        properties: expect.objectContaining({ is_current: true }),
      })
    );
    // Story 56.1: capture-created works_at must seed `start_date` (feeds the
    // works_at_start_date VIRTUAL column) as a DATE-shaped YYYY-MM-DD value.
    const branchAProps = mock.createRelation.mock.calls[0][0]
      .properties as Record<string, unknown>;
    expect(branchAProps.start_date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(mock.endRelation).not.toHaveBeenCalled();

    const observationArgs = mock.observationCreate.mock.calls.map((c) => c[0]);
    const companyObservation = observationArgs.find(
      (o) => o.properties?.field === 'company'
    );
    expect(companyObservation).toMatchObject({
      entity_id: 'contact-123',
      observation_type: 'linkedin_diff_applied',
      properties: {
        field: 'company',
        prior_value: null,
        new_value: 'Acme Corp',
        relation_id: 'rel-new',
      },
    });
    expect(companyObservation.source).toMatch(/^linkedin_capture_/);

    expect(mock.suggestionCreate).not.toHaveBeenCalled();
  });
});

// ─────────────────────────────────────────────────────────────────────
// 2. Company conflict — an active employment already exists
// ─────────────────────────────────────────────────────────────────────

describe('reconcileCapture — company conflict (queues, never overwrites)', () => {
  it('queues a linkedin_field_conflict suggestion and writes no relation', async () => {
    const mock = makeMockDeps({
      currentEmployment: {
        relationId: 'rel-1',
        companyId: 'company-initech',
        companyName: 'Initech',
        jobTitle: 'Engineer',
      },
    });
    const capture = makeCapture({ company: 'Acme Corp' });

    const result = await reconcileCapture('contact-123', capture, mock.deps);

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.conflictFields).toContain('company');
      expect(result.data.queuedConflicts).toBe(1);
    }

    expect(mock.createRelation).not.toHaveBeenCalled();
    expect(mock.endRelation).not.toHaveBeenCalled();
    expect(mock.updateRelation).not.toHaveBeenCalled();

    // No 'company' field observation — only the no-op linkedin_diff_checked.
    const companyObservation = mock.observationCreate.mock.calls
      .map((c) => c[0])
      .find((o) => o.properties?.field === 'company');
    expect(companyObservation).toBeUndefined();

    expect(mock.suggestionCreate).toHaveBeenCalledTimes(1);
    const [suggestionInput] = mock.suggestionCreate.mock.calls[0];
    expect(suggestionInput).toMatchObject({
      suggestionType: 'contact',
      confidence: 1,
      sourceContext: 'linkedin_capture',
      payload: {
        kind: 'linkedin_field_conflict',
        entity_id: 'contact-123',
        field: 'company',
        prior_value: 'Initech',
        new_value: 'Acme Corp',
        first_name: 'Jane',
        last_name: 'Doe',
      },
    });
    expect(suggestionInput.payload.source).toMatch(/^linkedin_capture_/);
  });
});

// ─────────────────────────────────────────────────────────────────────
// 3. Empty capture company vs. stored — nothing happens
// ─────────────────────────────────────────────────────────────────────

describe('reconcileCapture — no-op when the capture has nothing new', () => {
  it('records only the linkedin_diff_checked observation', async () => {
    const mock = makeMockDeps({
      currentEmployment: {
        relationId: 'rel-1',
        companyId: 'company-acme',
        companyName: 'Acme Corp',
        jobTitle: 'Engineer',
      },
    });
    // No company/job_title/location in the capture at all.
    const capture = makeCapture();

    const result = await reconcileCapture('contact-123', capture, mock.deps);

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.appliedFields).toEqual([]);
      expect(result.data.conflictFields).toEqual([]);
      expect(result.data.queuedConflicts).toBe(0);
    }

    expect(mock.createRelation).not.toHaveBeenCalled();
    expect(mock.endRelation).not.toHaveBeenCalled();
    expect(mock.updateRelation).not.toHaveBeenCalled();
    expect(mock.updateEntity).not.toHaveBeenCalled();
    expect(mock.suggestionCreate).not.toHaveBeenCalled();

    expect(mock.observationCreate).toHaveBeenCalledTimes(1);
    expect(mock.observationCreate.mock.calls[0][0].observation_type).toBe(
      'linkedin_diff_checked'
    );
  });
});

// ─────────────────────────────────────────────────────────────────────
// 4. Location fill / conflict
// ─────────────────────────────────────────────────────────────────────

describe('reconcileCapture — location', () => {
  it('fill: writes the contact scalar and records provenance', async () => {
    const mock = makeMockDeps({ contactProps: { location: null } });
    const capture = makeCapture({ location: 'Paris, France' });

    const result = await reconcileCapture('contact-123', capture, mock.deps);

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.appliedFields).toContain('location');
    }
    expect(mock.updateEntity).toHaveBeenCalledTimes(1);
    expect(mock.updateEntity.mock.calls[0][1]).toEqual({
      properties: { location: 'Paris, France' },
    });
    const locationObservation = mock.observationCreate.mock.calls
      .map((c) => c[0])
      .find((o) => o.properties?.field === 'location');
    expect(locationObservation).toMatchObject({
      properties: {
        field: 'location',
        prior_value: null,
        new_value: 'Paris, France',
      },
    });
  });

  it('conflict: queues a suggestion and never calls updateEntity', async () => {
    const mock = makeMockDeps({ contactProps: { location: 'Lyon, France' } });
    const capture = makeCapture({ location: 'Paris, France' });

    const result = await reconcileCapture('contact-123', capture, mock.deps);

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.conflictFields).toContain('location');
    }
    expect(mock.updateEntity).not.toHaveBeenCalled();
    expect(mock.suggestionCreate).toHaveBeenCalledTimes(1);
    expect(mock.suggestionCreate.mock.calls[0][0].payload).toMatchObject({
      field: 'location',
      prior_value: 'Lyon, France',
      new_value: 'Paris, France',
    });
  });
});

// ─────────────────────────────────────────────────────────────────────
// 5. job_title fill — with vs. without a current employment
// ─────────────────────────────────────────────────────────────────────

describe('reconcileCapture — job_title fill', () => {
  it('with a current employment: patches the existing relation', async () => {
    const mock = makeMockDeps({
      currentEmployment: {
        relationId: 'rel-1',
        companyId: 'company-acme',
        companyName: 'Acme Corp',
        jobTitle: null,
      },
    });
    // Company matches stored (case-insensitive) — not a diff; only
    // job_title is new.
    const capture = makeCapture({
      company: 'acme corp',
      job_title: 'Staff Engineer',
    });

    const result = await reconcileCapture('contact-123', capture, mock.deps);

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.appliedFields).toContain('job_title');
    }
    expect(mock.updateRelation).toHaveBeenCalledWith('rel-1', {
      properties: { job_title: 'Staff Engineer' },
    });
    expect(mock.createRelation).not.toHaveBeenCalled();
    expect(mock.endRelation).not.toHaveBeenCalled();
  });

  it('with no current employment and no company fill: skips the title and warns', async () => {
    const mock = makeMockDeps({ currentEmployment: null });
    const capture = makeCapture({ job_title: 'Staff Engineer' });

    const result = await reconcileCapture('contact-123', capture, mock.deps);

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.appliedFields).not.toContain('job_title');
    }
    expect(mock.updateRelation).not.toHaveBeenCalled();
    expect(mock.createRelation).not.toHaveBeenCalled();
    expect(vi.mocked(logger.warn)).toHaveBeenCalled();
  });
});

// ─────────────────────────────────────────────────────────────────────
// 6. Atomicity — a mid-transaction failure rolls back the WHOLE call
// ─────────────────────────────────────────────────────────────────────

describe('reconcileCapture — atomic rollback', () => {
  it('maps a suggestionQueue.create rejection to the generic failure code', async () => {
    const mock = makeMockDeps({
      currentEmployment: {
        relationId: 'rel-1',
        companyId: 'company-initech',
        companyName: 'Initech',
        jobTitle: 'Engineer',
      },
    });
    mock.suggestionCreate.mockRejectedValue(new Error('disk I/O error'));
    // A company conflict so queueConflicts actually calls create().
    const capture = makeCapture({ company: 'Acme Corp' });

    const result = await reconcileCapture('contact-123', capture, mock.deps);

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error).toBe('LINKEDIN_CAPTURE_RECONCILE_FAILED');
    }
  });

  it('rolls back an already-applied fill when a later step throws', async () => {
    const mock = makeMockDeps({ currentEmployment: null });
    // Company fill succeeds, but the location contact-scalar update
    // (which runs after, still inside the same transaction) fails.
    mock.updateEntity.mockRejectedValue(new Error('disk I/O error'));
    const capture = makeCapture({
      company: 'Acme Corp',
      location: 'Paris, France',
    });

    const result = await reconcileCapture('contact-123', capture, mock.deps);

    expect(mock.createRelation).toHaveBeenCalled();
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error).toBe('LINKEDIN_CAPTURE_RECONCILE_FAILED');
    }
  });
});

// ─────────────────────────────────────────────────────────────────────
// 7. Idempotency — never double-queue the same conflict
// ─────────────────────────────────────────────────────────────────────

describe('reconcileCapture — conflict idempotency', () => {
  it('does not re-queue a matching pending suggestion (case-insensitive)', async () => {
    const mock = makeMockDeps({
      currentEmployment: {
        relationId: 'rel-1',
        companyId: 'company-initech',
        companyName: 'Initech',
        jobTitle: 'Engineer',
      },
    });
    mock.suggestionFindWithOptions.mockResolvedValue([
      {
        id: 'sug-existing',
        suggestionType: 'contact',
        status: 'pending',
        confidence: 1,
        payload: {
          kind: 'linkedin_field_conflict',
          entity_id: 'contact-123',
          field: 'company',
          prior_value: 'Initech',
          new_value: 'ACME CORP',
          source: 'linkedin_capture_2026-01-01T00:00:00.000Z',
          timestamp: '2026-01-01T00:00:00.000Z',
        },
        sourceContext: 'linkedin_capture',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
    ]);
    const capture = makeCapture({ company: 'Acme Corp' });

    const result = await reconcileCapture('contact-123', capture, mock.deps);

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.queuedConflicts).toBe(0);
    }
    expect(mock.suggestionCreate).not.toHaveBeenCalled();
  });

  it('scopes the idempotency scan to the target contact via entityId (patch)', async () => {
    // Patch: the scan is scoped to ONE contact in the SQL layer (entityId
    // filter) rather than post-filtering a capped page — so the target's
    // conflict is still found even when other contacts have >LIMIT queued
    // suggestions. We assert the query carries entityId (not a mock-echo):
    // the repo mock returns [] so a re-queue WOULD happen if the scope were
    // wrong, but the scoped query is what prevents the scroll-off in prod.
    const mock = makeMockDeps({
      currentEmployment: {
        relationId: 'rel-1',
        companyId: 'company-initech',
        companyName: 'Initech',
        jobTitle: 'Engineer',
      },
    });
    const capture = makeCapture({ company: 'Acme Corp' });

    await reconcileCapture('contact-123', capture, mock.deps);

    expect(mock.suggestionFindWithOptions).toHaveBeenCalledWith(
      expect.objectContaining({
        entityId: 'contact-123',
        suggestionType: 'contact',
        sourceContext: 'linkedin_capture',
        status: ['pending', 'deferred'],
      })
    );
  });

  it('still detects the target contact conflict when the pending set is the target only', async () => {
    // Even at scale (other contacts flooding the table), the scoped query
    // returns ONLY the target's rows — mocked here as the matching pending
    // suggestion — so the conflict is recognized and NOT re-queued.
    const mock = makeMockDeps({
      currentEmployment: {
        relationId: 'rel-1',
        companyId: 'company-initech',
        companyName: 'Initech',
        jobTitle: 'Engineer',
      },
    });
    mock.suggestionFindWithOptions.mockResolvedValue([
      {
        id: 'sug-target',
        suggestionType: 'contact',
        status: 'pending',
        confidence: 1,
        payload: {
          kind: 'linkedin_field_conflict',
          entity_id: 'contact-123',
          field: 'company',
          prior_value: 'Initech',
          new_value: 'Acme Corp',
          source: 'linkedin_capture_2026-01-01T00:00:00.000Z',
          timestamp: '2026-01-01T00:00:00.000Z',
        },
        sourceContext: 'linkedin_capture',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
    ]);
    const capture = makeCapture({ company: 'Acme Corp' });

    const result = await reconcileCapture('contact-123', capture, mock.deps);

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.queuedConflicts).toBe(0);
    }
    expect(mock.suggestionCreate).not.toHaveBeenCalled();
  });

  it('queues again when the new_value differs from the pending suggestion', async () => {
    const mock = makeMockDeps({
      currentEmployment: {
        relationId: 'rel-1',
        companyId: 'company-initech',
        companyName: 'Initech',
        jobTitle: 'Engineer',
      },
    });
    mock.suggestionFindWithOptions.mockResolvedValue([
      {
        id: 'sug-existing',
        suggestionType: 'contact',
        status: 'pending',
        confidence: 1,
        payload: {
          kind: 'linkedin_field_conflict',
          entity_id: 'contact-123',
          field: 'company',
          prior_value: 'Initech',
          new_value: 'Some Other Company',
          source: 'linkedin_capture_2026-01-01T00:00:00.000Z',
          timestamp: '2026-01-01T00:00:00.000Z',
        },
        sourceContext: 'linkedin_capture',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
    ]);
    const capture = makeCapture({ company: 'Acme Corp' });

    const result = await reconcileCapture('contact-123', capture, mock.deps);

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.queuedConflicts).toBe(1);
    }
    expect(mock.suggestionCreate).toHaveBeenCalledTimes(1);
  });
});

// ─────────────────────────────────────────────────────────────────────
// 8. applyConfirmedConflict — approve-side counterpart
// ─────────────────────────────────────────────────────────────────────

describe('applyConfirmedConflict', () => {
  it('company payload: rotates works_at (endRelation + createRelation) with a review source label', async () => {
    const mock = makeMockDeps({
      currentEmployment: {
        relationId: 'rel-1',
        companyId: 'company-initech',
        companyName: 'Initech',
        jobTitle: 'Engineer',
      },
    });
    const payload = {
      kind: 'linkedin_field_conflict',
      entity_id: 'contact-123',
      field: 'company',
      prior_value: 'Initech',
      new_value: 'Acme Corp',
    };

    const result = await applyConfirmedConflict(payload, mock.deps);

    expect(result.success).toBe(true);
    expect(mock.endRelation).toHaveBeenCalledWith('rel-1', expect.any(String));
    expect(mock.createRelation).toHaveBeenCalledTimes(1);
    expect(mock.createRelation.mock.calls[0][0]).toEqual(
      expect.objectContaining({ to: 'company-acme', type: 'works_at' })
    );
    // Story 56.1: the rotated works_at must seed a DATE-shaped `start_date`
    // (feeds works_at_start_date VIRTUAL column) alongside legacy valid_from.
    const rotatedProps = mock.createRelation.mock.calls[0][0]
      .properties as Record<string, unknown>;
    expect(rotatedProps.start_date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    const observationArgs = mock.observationCreate.mock.calls.map((c) => c[0]);
    const companyObservation = observationArgs.find(
      (o) => o.properties?.field === 'company'
    );
    expect(companyObservation.source).toMatch(/^linkedin_capture_review_/);
  });

  it('returns an error for a malformed payload', async () => {
    const mock = makeMockDeps();

    const result = await applyConfirmedConflict(
      { kind: 'linkedin_field_conflict', entity_id: 'contact-123' },
      mock.deps
    );

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error).toBe('LINKEDIN_CAPTURE_CONFLICT_PAYLOAD_INVALID');
    }
    expect(mock.createRelation).not.toHaveBeenCalled();
    expect(mock.endRelation).not.toHaveBeenCalled();
  });
});

// ─────────────────────────────────────────────────────────────────────
// 8b. Story 55.1 AC4 — capture apply is a verification event
// ─────────────────────────────────────────────────────────────────────

describe('reconcileCapture — markVerified on the capture-apply path (Story 55.1 AC4)', () => {
  it('a Branch-B apply (job_title patch through runApplyDiff) stamps markVerified once', async () => {
    const mock = makeMockDeps({
      currentEmployment: {
        relationId: 'rel-1',
        companyId: 'company-acme',
        companyName: 'Acme Corp',
        jobTitle: null,
      },
    });
    const capture = makeCapture({
      company: 'acme corp',
      job_title: 'Staff Engineer',
    });

    const result = await reconcileCapture('contact-123', capture, mock.deps);

    expect(result.success).toBe(true);
    expect(mock.markVerified).toHaveBeenCalledTimes(1);
    expect(mock.markVerified).toHaveBeenCalledWith(
      'contact-123',
      expect.stringMatching(/^\d{4}-\d{2}-\d{2}T.*Z$/)
    );
  });

  it('a location-only fill stamps markVerified', async () => {
    const mock = makeMockDeps({ contactProps: { location: null } });
    const capture = makeCapture({ location: 'Paris, France' });

    const result = await reconcileCapture('contact-123', capture, mock.deps);

    expect(result.success).toBe(true);
    expect(mock.markVerified).toHaveBeenCalledTimes(1);
    expect(mock.markVerified).toHaveBeenCalledWith(
      'contact-123',
      expect.any(String)
    );
  });

  it('a capture with nothing new is still a verification event (no-changes check stamps)', async () => {
    const mock = makeMockDeps({
      currentEmployment: {
        relationId: 'rel-1',
        companyId: 'company-acme',
        companyName: 'Acme Corp',
        jobTitle: 'Engineer',
      },
    });
    const capture = makeCapture(); // no company/job_title/location at all

    const result = await reconcileCapture('contact-123', capture, mock.deps);

    expect(result.success).toBe(true);
    // The check-against-source happened (linkedin_diff_checked observation),
    // so the contact is stamped verified even though nothing changed.
    expect(mock.markVerified).toHaveBeenCalledTimes(1);
  });

  it('KNOWN GAP: a Branch-A company-only fill does NOT stamp markVerified (pins current behavior)', async () => {
    // Branch A (first works_at, no prior employment, no location fill) writes
    // the relation via createInitialEmployment WITHOUT routing through
    // runApplyDiff — the only place the verification stamp lives — so this
    // apply path currently skips the Story 55.1 stamp. Pinned deliberately:
    // if someone fixes AC4 for Branch A, this test must be flipped to
    // toHaveBeenCalledTimes(1) rather than left silently green.
    const mock = makeMockDeps({ currentEmployment: null });
    const capture = makeCapture({ company: 'Acme Corp' });

    const result = await reconcileCapture('contact-123', capture, mock.deps);

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.appliedFields).toContain('company');
    }
    expect(mock.markVerified).not.toHaveBeenCalled();
  });
});

// ─────────────────────────────────────────────────────────────────────
// 9. Soft-deleted / missing contact guard (patch 7)
// ─────────────────────────────────────────────────────────────────────

describe('reconcileCapture — missing/soft-deleted contact', () => {
  it('bails with LINKEDIN_CAPTURE_ENTITY_NOT_FOUND when getEntity has no data', async () => {
    const mock = makeMockDeps();
    // getEntity succeeds but returns null data (deleted/missing) for the
    // contact — treating that as `{}` empty scalars would convert conflicts
    // into blind fills on a deleted contact.
    mock.getEntity.mockResolvedValue({ success: true, data: null });
    const capture = makeCapture({ location: 'Paris, France' });

    const result = await reconcileCapture('contact-123', capture, mock.deps);

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error).toBe('LINKEDIN_CAPTURE_ENTITY_NOT_FOUND');
    }
    expect(mock.updateEntity).not.toHaveBeenCalled();
    expect(mock.createRelation).not.toHaveBeenCalled();
    expect(mock.suggestionCreate).not.toHaveBeenCalled();
  });
});

// ─────────────────────────────────────────────────────────────────────
// 10. Stored-side whitespace symmetry (patch 8)
// ─────────────────────────────────────────────────────────────────────

describe('reconcileCapture — stored-side whitespace is normalized', () => {
  it('stored "Acme " vs captured "Acme" is not a conflict (location scalar)', async () => {
    // A stored value equal-but-for-trailing-whitespace must not surface as
    // a conflict. computeProfileDiff trims both sides, so no diff entry is
    // produced at all → no fill, no conflict, no queued suggestion.
    const mock = makeMockDeps({ contactProps: { location: 'Paris ' } });
    const capture = makeCapture({ location: 'Paris' });

    const result = await reconcileCapture('contact-123', capture, mock.deps);

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.conflictFields).not.toContain('location');
      expect(result.data.appliedFields).not.toContain('location');
      expect(result.data.queuedConflicts).toBe(0);
    }
    expect(mock.updateEntity).not.toHaveBeenCalled();
    expect(mock.suggestionCreate).not.toHaveBeenCalled();
  });

  it('classifyDiffEntries treats a whitespace-only stored value as a fill', () => {
    // Direct unit check on the exported classifier: a diff entry whose
    // stored side is whitespace-only normalizes to null → fill, never a
    // conflict (defensive belt to the upstream trim).
    const { fills, conflicts } = classifyDiffEntries([
      { field: 'location', stored: '   ', linkedin: 'Paris' },
      { field: 'company', stored: 'Initech', linkedin: 'Acme' },
    ]);
    expect(fills.map((f) => f.field)).toEqual(['location']);
    expect(conflicts.map((c) => c.field)).toEqual(['company']);
  });
});

// ─────────────────────────────────────────────────────────────────────
// 11. Post-commit provenance flush (patch 2)
// ─────────────────────────────────────────────────────────────────────

describe('reconcileCapture — Branch A provenance flush after commit', () => {
  it('reports provenanceIncompleteFields (and keeps the apply) when an observation write throws', async () => {
    const mock = makeMockDeps({ currentEmployment: null });
    // The Branch-A relation write succeeds inside the transaction, but the
    // post-commit provenance observation write throws. The apply must stand;
    // the field is surfaced rather than silently lost or rolled back.
    mock.observationCreate.mockImplementation(() => {
      throw new Error('disk I/O error');
    });
    const capture = makeCapture({ company: 'Acme Corp' });

    const result = await reconcileCapture('contact-123', capture, mock.deps);

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.appliedFields).toContain('company');
      expect(result.data.provenanceIncompleteFields).toContain('company');
    }
    // The relation apply committed — the failing observation did NOT roll it back.
    expect(mock.createRelation).toHaveBeenCalledTimes(1);
    expect(vi.mocked(logger.error)).toHaveBeenCalled();
  });

  it('has an empty provenanceIncompleteFields on the happy path', async () => {
    const mock = makeMockDeps({ currentEmployment: null });
    const capture = makeCapture({ company: 'Acme Corp' });

    const result = await reconcileCapture('contact-123', capture, mock.deps);

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.provenanceIncompleteFields).toEqual([]);
    }
  });
});
