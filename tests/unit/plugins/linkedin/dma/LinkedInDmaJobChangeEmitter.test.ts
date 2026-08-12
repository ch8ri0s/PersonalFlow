// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
// @vitest-environment node
/**
 * LinkedInDmaJobChangeEmitter tests (Story 59.3). Native-module-free —
 * mocked suggestion repo, no db, no network.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  LinkedInDmaJobChangeEmitter,
  LINKEDIN_DMA_JOB_CHANGE_SOURCE_CONTEXT,
  LINKEDIN_DMA_JOB_CHANGE_CONFIDENCE,
  type LinkedInDmaJobChangeSuggestionRepoLike,
} from '../../../../../src/plugins/linkedin/dma/LinkedInDmaJobChangeEmitter';
import type { JobChange } from '../../../../../src/plugins/linkedin/dma/LinkedInDmaSnapshotDiff';
import { JOB_CHANGE_SOURCE_CONTEXT } from '../../../../../src/services/kg/workflows/JobChangeHintService';
import type { AISuggestion } from '../../../../../src/repositories/aiSuggestion/AISuggestion.types';

function jobChange(overrides: Partial<JobChange> = {}): JobChange {
  return {
    remoteId: 'url:linkedin.com/in/jane',
    entityId: 'entity-1',
    oldCompany: 'OldCo',
    oldPosition: 'Engineer',
    newCompany: 'NewCo',
    newPosition: 'Senior Engineer',
    prevSnapshotDate: '2026-01-01T00:00:00.000Z',
    nextSnapshotDate: '2026-02-01T00:00:00.000Z',
    ...overrides,
  };
}

function suggestion(overrides: Partial<AISuggestion> = {}): AISuggestion {
  return {
    id: 'sug-1',
    suggestionType: 'job_change',
    payload: {},
    confidence: 0.6,
    status: 'pending',
    createdAt: '',
    updatedAt: '',
    ...overrides,
  } as AISuggestion;
}

interface Mocks {
  repo: LinkedInDmaJobChangeSuggestionRepoLike;
  create: ReturnType<typeof vi.fn>;
  findWithOptions: ReturnType<typeof vi.fn>;
  updatePayload: ReturnType<typeof vi.fn>;
}

function makeRepo(): Mocks {
  const create = vi.fn().mockResolvedValue({ id: 'sug-new' });
  const findWithOptions = vi.fn().mockResolvedValue([]);
  const updatePayload = vi.fn().mockResolvedValue(null);
  return {
    repo: { create, findWithOptions, updatePayload },
    create,
    findWithOptions,
    updatePayload,
  };
}

describe('LinkedInDmaJobChangeEmitter', () => {
  let mocks: Mocks;
  let emitter: LinkedInDmaJobChangeEmitter;

  beforeEach(() => {
    mocks = makeRepo();
    emitter = new LinkedInDmaJobChangeEmitter({ suggestionRepo: mocks.repo });
  });

  it('creates a standalone suggestion with the exact snake_case payload shape', async () => {
    const summary = await emitter.emit([jobChange()]);

    expect(summary).toEqual({ created: 1, coalesced: 0, skipped: 0 });
    expect(mocks.create).toHaveBeenCalledTimes(1);
    const call = mocks.create.mock.calls[0][0];
    expect(call.suggestionType).toBe('job_change');
    expect(call.sourceContext).toBe(LINKEDIN_DMA_JOB_CHANGE_SOURCE_CONTEXT);
    expect(call.confidence).toBe(LINKEDIN_DMA_JOB_CHANGE_CONFIDENCE);
    expect(call.payload).toMatchObject({
      kind: 'linkedin_dma_job_change',
      entity_id: 'entity-1',
      contact_id: 'entity-1',
      current_company: 'OldCo',
      linkedin_dma: {
        old_company: 'OldCo',
        old_position: 'Engineer',
        new_company: 'NewCo',
        new_position: 'Senior Engineer',
        prev_snapshot_date: '2026-01-01T00:00:00.000Z',
        next_snapshot_date: '2026-02-01T00:00:00.000Z',
        remote_id: 'url:linkedin.com/in/jane',
        source: 'linkedin_dma',
      },
    });
    expect(call.payload.linkedin_dma.dedup_key).toBe(
      'entity-1|newco|senior engineer'
    );
  });

  it('does not create a second event for the same change emitted twice (scan A)', async () => {
    // First call creates it for real (mocked create), then the idempotency
    // scan for the SECOND call sees the just-created row.
    const change = jobChange();
    await emitter.emit([change]);
    const createdPayload = mocks.create.mock.calls[0][0].payload;
    mocks.findWithOptions.mockResolvedValueOnce([
      suggestion({
        id: 'sug-new',
        sourceContext: LINKEDIN_DMA_JOB_CHANGE_SOURCE_CONTEXT,
        payload: createdPayload,
      }),
    ]);

    const summary = await emitter.emit([change]);
    expect(summary).toEqual({ created: 0, coalesced: 0, skipped: 1 });
    expect(mocks.create).toHaveBeenCalledTimes(1);
  });

  /**
   * No-resurrection guard for scans over this emitter's OWN standalone
   * events: the mock filters by `opts.status` like the real repo would, so a
   * re-introduced `status: 'pending'` in scan A would make the terminal row
   * invisible and the test would FAIL on an unexpected `create` call (no
   * mock-echo: the row is only returned when the query doesn't filter it
   * out).
   */
  function mockStandaloneRow(status: 'dismissed' | 'approved'): void {
    const dedupKey = 'entity-1|newco|senior engineer';
    const row = suggestion({
      id: `sug-${status}`,
      status,
      sourceContext: LINKEDIN_DMA_JOB_CHANGE_SOURCE_CONTEXT,
      payload: {
        entity_id: 'entity-1',
        linkedin_dma: { dedup_key: dedupKey },
      },
    });
    mocks.findWithOptions.mockImplementation(async (opts: any) => {
      if (opts.sourceContext !== LINKEDIN_DMA_JOB_CHANGE_SOURCE_CONTEXT) {
        return [];
      }
      // Behave like the real repository: an opts.status filter excludes
      // rows in any other status.
      if (opts.status !== undefined && opts.status !== row.status) return [];
      return [row];
    });
  }

  function expectScanAOmitsStatusFilter(): void {
    const scanACall = mocks.findWithOptions.mock.calls[0][0];
    expect(scanACall).toEqual(
      expect.objectContaining({
        sourceContext: LINKEDIN_DMA_JOB_CHANGE_SOURCE_CONTEXT,
      })
    );
    // AC7: scan A must see ALL statuses — a `status` key here would let a
    // dismissed/approved event be resurrected.
    expect(Object.keys(scanACall)).not.toContain('status');
  }

  it('does not resurrect after the standalone suggestion was dismissed', async () => {
    mockStandaloneRow('dismissed');

    const summary = await emitter.emit([jobChange()]);
    expect(summary).toEqual({ created: 0, coalesced: 0, skipped: 1 });
    expect(mocks.create).not.toHaveBeenCalled();
    expectScanAOmitsStatusFilter();
  });

  it('does not resurrect after the standalone suggestion was approved', async () => {
    mockStandaloneRow('approved');

    const summary = await emitter.emit([jobChange()]);
    expect(summary).toEqual({ created: 0, coalesced: 0, skipped: 1 });
    expect(mocks.create).not.toHaveBeenCalled();
    expectScanAOmitsStatusFilter();
  });

  it('coalesces into a pending 55.6 hint for the same entity instead of creating a standalone event', async () => {
    const change = jobChange();
    mocks.findWithOptions.mockImplementation(async (opts: any) => {
      if (opts.sourceContext === LINKEDIN_DMA_JOB_CHANGE_SOURCE_CONTEXT) {
        return [];
      }
      if (opts.sourceContext === JOB_CHANGE_SOURCE_CONTEXT && opts.status === 'pending') {
        return [
          suggestion({
            id: 'hint-1',
            sourceContext: JOB_CHANGE_SOURCE_CONTEXT,
            payload: {
              contact_id: 'entity-1',
              sender_domain: 'newco.com',
              current_company: 'OldCo',
              current_company_id: 'company-old',
            },
          }),
        ];
      }
      return [];
    });

    const summary = await emitter.emit([change]);
    expect(summary).toEqual({ created: 0, coalesced: 1, skipped: 0 });
    expect(mocks.create).not.toHaveBeenCalled();
    expect(mocks.updatePayload).toHaveBeenCalledTimes(1);
    const [id, payload] = mocks.updatePayload.mock.calls[0];
    expect(id).toBe('hint-1');
    expect(payload).toMatchObject({
      contact_id: 'entity-1',
      sender_domain: 'newco.com',
      linkedin_dma: {
        new_company: 'NewCo',
        source: 'linkedin_dma',
      },
    });
  });

  it('skips when the 55.6 hint already carries this exact dedup_key (scan B)', async () => {
    const change = jobChange();
    const dedupKey = 'entity-1|newco|senior engineer';
    mocks.findWithOptions.mockImplementation(async (opts: any) => {
      if (opts.sourceContext === LINKEDIN_DMA_JOB_CHANGE_SOURCE_CONTEXT) {
        return [];
      }
      if (opts.sourceContext === JOB_CHANGE_SOURCE_CONTEXT) {
        return [
          suggestion({
            id: 'hint-1',
            status: 'approved',
            sourceContext: JOB_CHANGE_SOURCE_CONTEXT,
            payload: {
              contact_id: 'entity-1',
              linkedin_dma: { dedup_key: dedupKey },
            },
          }),
        ];
      }
      return [];
    });

    const summary = await emitter.emit([change]);
    expect(summary).toEqual({ created: 0, coalesced: 0, skipped: 1 });
    expect(mocks.create).not.toHaveBeenCalled();
    expect(mocks.updatePayload).not.toHaveBeenCalled();
  });
});
