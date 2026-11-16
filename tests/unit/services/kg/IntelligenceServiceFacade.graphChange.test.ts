// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 80.3 (AD-28) — IntelligenceServiceFacade announces the writes it makes
 * outside the entity / relationship facades.
 *
 * - A career backfill's companies and works_at endpoints are announced by the
 *   facades it writes through; its provenance observations are not, so the
 *   facade announces the contact once the backfill committed.
 * - The backfill's suggestion repository and the gap-disposition service get
 *   the same port (their own emissions are covered by their suites).
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';

const backfillMock = vi.hoisted(() => ({
  backfill: vi.fn(),
  deps: null as Record<string, unknown> | null,
}));
const insightsMock = vi.hoisted(() => ({ ctorArgs: [] as unknown[] }));

vi.mock(
  '../../../../src/services/kg/intelligence/linkedin/CareerHistoryBackfillService',
  () => ({
    CareerHistoryBackfillService: class {
      constructor(deps: Record<string, unknown>) {
        backfillMock.deps = deps;
      }
      backfill(...args: unknown[]) {
        return backfillMock.backfill(...args);
      }
    },
  })
);

vi.mock('../../../../src/services/kg/intelligence', async (importOriginal) => {
  const actual =
    await importOriginal<
      typeof import('../../../../src/services/kg/intelligence')
    >();
  return {
    ...actual,
    InsightsService: class {
      constructor(...args: unknown[]) {
        insightsMock.ctorArgs = args;
      }
      initialize = vi.fn(async () => undefined);
    },
  };
});

vi.mock('../../../../src/utils/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import { IntelligenceServiceFacade } from '../../../../src/services/kg/IntelligenceServiceFacade';
import {
  NOOP_GRAPH_CHANGE_PORT,
  createRecordingGraphChangePort,
  type RecordingGraphChangePort,
} from '../../../../src/services/kg/graphChange';
import type { IDatabaseAccess } from '../../../../src/types/IDatabaseAccess';
import { createMockDatabase } from '../../../helpers/mockDatabase';

const BACKFILL_RESULT = {
  created: 1,
  skipped: 0,
  conflicts: 0,
  skippedCurrent: 0,
  skippedNoCompany: 0,
  createdCompanyIds: ['co-1'],
};

function makeFacade(port?: RecordingGraphChangePort) {
  const db = createMockDatabase() as unknown as IDatabaseAccess;
  return new IntelligenceServiceFacade(
    db,
    {} as any,
    {} as any,
    {} as any,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    { findById: vi.fn(), findAll: vi.fn() } as any,
    port ? { graphChangePort: port } : undefined
  );
}

describe('IntelligenceServiceFacade graph-change port (Story 80.3)', () => {
  let port: RecordingGraphChangePort;

  beforeEach(() => {
    vi.clearAllMocks();
    port = createRecordingGraphChangePort();
    backfillMock.deps = null;
  });

  it('announces the contact after a successful career backfill', async () => {
    backfillMock.backfill.mockResolvedValue(BACKFILL_RESULT);
    const facade = makeFacade(port);

    const result = await facade.backfillCareerHistory(
      'contact-1',
      { experiences: [] },
      { source: 'linkedin_enrichment' }
    );

    expect(result).toEqual({ success: true, data: BACKFILL_RESULT });
    expect(port.changes).toEqual([
      {
        entity_type: 'Contact',
        operation: 'updated',
        entity_ids: ['contact-1'],
      },
    ]);
  });

  it('announces nothing when the backfill fails (rolled back)', async () => {
    backfillMock.backfill.mockRejectedValue(new Error('boom'));
    const facade = makeFacade(port);

    const result = await facade.backfillCareerHistory(
      'contact-1',
      { experiences: [] },
      { source: 'linkedin_enrichment' }
    );

    expect(result.success).toBe(false);
    expect(port.changes).toEqual([]);
  });

  it('hands the port to the backfill suggestion repository and the gap-disposition service', async () => {
    backfillMock.backfill.mockResolvedValue(BACKFILL_RESULT);
    const facade = makeFacade(port);

    expect(insightsMock.ctorArgs[4]).toBe(port);

    await facade.backfillCareerHistory(
      'contact-1',
      { experiences: [] },
      { source: 'linkedin_enrichment' }
    );
    const suggestionRepo = backfillMock.deps!.suggestionRepo as {
      graphChangePort: unknown;
    };
    expect(suggestionRepo.graphChangePort).toBe(port);
  });

  it('defaults to the no-op port when none is injected', () => {
    makeFacade();
    expect(insightsMock.ctorArgs[4]).toBe(NOOP_GRAPH_CHANGE_PORT);
  });
});
