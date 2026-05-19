// SPDX-License-Identifier: EUPL-1.2
// @vitest-environment node
/**
 * Tests for `linkedinTabDiff` — Story 44.3 + Story 44.4.
 *
 * Story 44.3 shipped the original 2-field diff (`company`,
 * `job_title`) on the works_at relation. Story 44.4 added two more
 * fields (`headline`, `location`) stored on the contact entity
 * itself. This file covers the 44.4 additions including the
 * **double-observation guard** that prevents the IPC layer's
 * auto-observation hook (Story 44.2 P10) from firing alongside the
 * apply-diff transaction's explicit observation.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  applyProfileDiff,
  computeProfileDiff,
  type ApplyDiffDeps,
  type EntityWriteServiceLike,
  type ObservationWriteLike,
  type RelationshipServiceLike,
  type TransactionLike,
} from '../../../../src/electron/services/linkedinTabDiff';

// ─────────────────────────────────────────────────────────────────────
// computeProfileDiff
// ─────────────────────────────────────────────────────────────────────

describe('computeProfileDiff — Story 44.4 (headline + location)', () => {
  const baseLinkedIn = {
    company: null,
    jobTitle: null,
    headline: null,
    location: null,
  };

  it('returns empty diff when LinkedIn has no readable fields', () => {
    expect(
      computeProfileDiff({
        linkedin: baseLinkedIn,
        stored: null,
        storedContact: null,
      })
    ).toEqual([]);
  });

  it('detects a headline change against the contact-entity scalars', () => {
    const diff = computeProfileDiff({
      linkedin: { ...baseLinkedIn, headline: 'VP Engineering at Acme' },
      stored: null,
      storedContact: { headline: 'Software engineer', location: null },
    });
    expect(diff).toEqual([
      {
        field: 'headline',
        stored: 'Software engineer',
        linkedin: 'VP Engineering at Acme',
      },
    ]);
  });

  it('detects a location change', () => {
    const diff = computeProfileDiff({
      linkedin: { ...baseLinkedIn, location: 'Paris, France' },
      stored: null,
      storedContact: { headline: null, location: 'Lyon, France' },
    });
    expect(diff).toEqual([
      { field: 'location', stored: 'Lyon, France', linkedin: 'Paris, France' },
    ]);
  });

  it('ignores headline when LinkedIn returns null (defensive against one-sided selector failure)', () => {
    const diff = computeProfileDiff({
      linkedin: baseLinkedIn,
      stored: null,
      storedContact: { headline: 'Old headline', location: null },
    });
    expect(diff).toEqual([]);
  });

  it('treats case-insensitive matches as no-diff', () => {
    const diff = computeProfileDiff({
      linkedin: { ...baseLinkedIn, headline: 'helping STARTUPS scale' },
      stored: null,
      storedContact: { headline: 'Helping startups scale', location: null },
    });
    expect(diff).toEqual([]);
  });

  it('omits storedContact = backwards-compatible with 44.3 callers', () => {
    const diff = computeProfileDiff({
      linkedin: { ...baseLinkedIn, headline: 'New tagline' },
      stored: null,
    });
    // headline present but storedContact absent → treated as
    // (LinkedIn populated AND stored null), which is a difference.
    expect(diff).toEqual([
      { field: 'headline', stored: null, linkedin: 'New tagline' },
    ]);
  });
});

// ─────────────────────────────────────────────────────────────────────
// applyProfileDiff — Story 44.4 contact-scalar branches
// ─────────────────────────────────────────────────────────────────────

interface MockDeps {
  deps: ApplyDiffDeps;
  updateEntity: ReturnType<typeof vi.fn>;
  getEntity: ReturnType<typeof vi.fn>;
  observationCreate: ReturnType<typeof vi.fn>;
}

function makeMockDeps(contactProps: Record<string, unknown> = {}): MockDeps {
  const observationCreate = vi.fn();
  const getEntity = vi.fn().mockResolvedValue({
    success: true,
    data: {
      id: 'contact-123',
      type: 'Contact',
      name: 'Olivier Schaer',
      properties: contactProps,
      confidence: 1,
      is_current: 1,
    },
  });
  const updateEntity = vi.fn().mockResolvedValue({
    success: true,
    data: {
      id: 'contact-123',
      type: 'Contact',
      name: 'Olivier Schaer',
      properties: contactProps,
      confidence: 1,
      is_current: 1,
    },
  });
  const entityService: EntityWriteServiceLike = {
    getEntity,
    createEntity: vi.fn(),
    queryEntities: vi.fn(),
    updateEntity,
  };
  const relationService: RelationshipServiceLike = {
    getContactRelations: vi.fn(),
    endRelation: vi.fn(),
    createRelation: vi.fn(),
    updateRelation: vi.fn(),
  };
  const observationRepository: ObservationWriteLike = {
    create: observationCreate,
  };
  // Pass-through transaction — runs the fn immediately. Mirrors the
  // production behaviour of the SQLite better-sqlite3 transaction
  // wrapper for the purposes of orchestration tests.
  const transactionManager: TransactionLike = {
    withTransaction: async (fn) => fn(),
  };
  return {
    deps: {
      entityService,
      relationService,
      observationRepository,
      transactionManager,
    },
    updateEntity,
    getEntity,
    observationCreate,
  };
}

describe('applyProfileDiff — Story 44.4 contact-scalar branches', () => {
  let mock: MockDeps;

  beforeEach(() => {
    mock = makeMockDeps({ headline: 'Old headline', location: 'Old city' });
  });

  it('writes headline + location via entityService.updateEntity in a single call (coalesces)', async () => {
    const result = await applyProfileDiff(
      {
        contactId: 'contact-123',
        applyHeadline: 'New tagline',
        applyLocation: 'Paris, France',
      },
      mock.deps
    );

    expect(result.success).toBe(true);
    expect(mock.updateEntity).toHaveBeenCalledTimes(1);
    const [calledId, calledUpdates] = mock.updateEntity.mock.calls[0];
    expect(calledId).toBe('contact-123');
    expect(calledUpdates).toEqual({
      properties: {
        headline: 'New tagline',
        location: 'Paris, France',
      },
    });
    // 2 observations: one per applied contact-scalar field.
    expect(mock.observationCreate).toHaveBeenCalledTimes(2);
  });

  it('writes headline only when location is omitted', async () => {
    const result = await applyProfileDiff(
      { contactId: 'contact-123', applyHeadline: 'New tagline' },
      mock.deps
    );

    expect(result.success).toBe(true);
    expect(mock.updateEntity).toHaveBeenCalledTimes(1);
    const [, calledUpdates] = mock.updateEntity.mock.calls[0];
    expect(calledUpdates.properties).toEqual({ headline: 'New tagline' });
    expect(mock.observationCreate).toHaveBeenCalledTimes(1);
  });

  it('skips contact-update when LinkedIn value matches stored (case-insensitive)', async () => {
    const result = await applyProfileDiff(
      {
        contactId: 'contact-123',
        // Same as stored 'Old headline' up to casing → no-op.
        applyHeadline: 'OLD HEADLINE',
      },
      mock.deps
    );

    expect(result.success).toBe(true);
    expect(mock.updateEntity).not.toHaveBeenCalled();
    expect(mock.observationCreate).not.toHaveBeenCalled();
  });

  it('emits the contact-scalar observation with prior + next values', async () => {
    await applyProfileDiff(
      { contactId: 'contact-123', applyHeadline: 'New tagline' },
      mock.deps
    );
    const [observationArg] = mock.observationCreate.mock.calls[0];
    expect(observationArg).toMatchObject({
      entity_id: 'contact-123',
      observation_type: 'linkedin_diff_applied',
      category: 'integration',
      content: expect.stringContaining('headline'),
      properties: {
        field: 'headline',
        prior_value: 'Old headline',
        new_value: 'New tagline',
      },
    });
    // Source includes the timestamp prefix.
    expect(observationArg.source).toMatch(/^linkedin_diff_/);
  });

  it('returns LINKEDIN_DIFF_CONTACT_NOT_FOUND when the entity lookup fails', async () => {
    mock.getEntity.mockResolvedValueOnce({ success: true, data: null });

    const result = await applyProfileDiff(
      { contactId: 'contact-123', applyHeadline: 'New tagline' },
      mock.deps
    );

    expect(result.success).toBe(false);
    if (!result.success)
      expect(result.error).toBe('LINKEDIN_DIFF_CONTACT_NOT_FOUND');
    expect(mock.updateEntity).not.toHaveBeenCalled();
  });

  it('treats all-fields-omitted as the no-changes path (records linkedin_diff_checked observation)', async () => {
    const result = await applyProfileDiff(
      { contactId: 'contact-123' },
      mock.deps
    );

    expect(result.success).toBe(true);
    if (result.success) expect(result.data.noChangesRecorded).toBe(true);
    expect(mock.updateEntity).not.toHaveBeenCalled();
    // One observation: linkedin_diff_checked timestamp.
    expect(mock.observationCreate).toHaveBeenCalledTimes(1);
    const [observationArg] = mock.observationCreate.mock.calls[0];
    expect(observationArg.observation_type).toBe('linkedin_diff_checked');
  });
});

// ─────────────────────────────────────────────────────────────────────
// Double-observation guard (Story 44.2 P10 integration)
// ─────────────────────────────────────────────────────────────────────

describe('applyProfileDiff — Story 44.2 P10 double-observation guard', () => {
  it('never passes an `observation:` payload to entityService.updateEntity', async () => {
    // Background: Story 44.2 P10 made `kg:entity:update` auto-write an
    // observation when the IPC caller attaches an `observation:`
    // payload. If 44.4's apply-diff handler accidentally forwarded its
    // observation through that hook AND via its own explicit
    // ObservationRepository.create call, every applied headline/location
    // change would produce duplicate audit rows.
    //
    // The diff service goes through `entityService.updateEntity(id,
    // EntityUpdateData)` — a type that has no `observation` field. This
    // test asserts the runtime call shape: every updateEntity invocation
    // must carry only `properties` + entity-level keys, never an
    // `observation` field.
    const mock = makeMockDeps({ headline: 'Old', location: 'Lyon' });

    await applyProfileDiff(
      {
        contactId: 'contact-123',
        applyHeadline: 'New tagline',
        applyLocation: 'Paris',
      },
      mock.deps
    );

    expect(mock.updateEntity).toHaveBeenCalled();
    for (const [, updates] of mock.updateEntity.mock.calls) {
      expect(updates).not.toHaveProperty('observation');
      // Defensive: same guard at the properties level.
      const props = (updates as { properties?: Record<string, unknown> })
        .properties;
      if (props) expect(props).not.toHaveProperty('observation');
    }
  });
});
