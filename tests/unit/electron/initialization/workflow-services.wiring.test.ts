// SPDX-License-Identifier: EUPL-1.2
/**
 * `initializeWorkflowServices` composition wiring (Lot O):
 *  - DW-301: the merge service gets the stored-state blocking-key service,
 *    the same instance the historical sweep uses;
 *  - DW-303: the contact workflow gets the host graph-change port.
 * Every service constructor is mocked; the test reads the deps it received.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const ctorDeps = vi.hoisted(() => ({
  merge: vi.fn(),
  contactWorkflow: vi.fn(),
  sweep: vi.fn(),
}));
const keyService = vi.hoisted(() => ({
  recomputeForEntities: vi.fn(),
  recomputeForEntity: vi.fn(),
  removeForEntity: vi.fn(),
}));

vi.mock('../../../../src/utils/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

function initializable() {
  return class {
    initialize = vi.fn().mockResolvedValue(undefined);
  };
}

vi.mock('../../../../src/services/kg/AIWorkflowService', () => ({
  AIWorkflowService: initializable(),
}));
vi.mock('../../../../src/services/kg/workflows/ContactRelationService', () => ({
  ContactRelationService: initializable(),
}));
vi.mock('../../../../src/services/kg/workflows/DuplicateReviewService', () => ({
  DuplicateReviewService: initializable(),
}));
vi.mock(
  '../../../../src/services/kg/workflows/deduplication/DeduplicationService',
  () => ({ DeduplicationService: initializable() })
);
vi.mock('../../../../src/services/kg/contacts/ContactHydrationService', () => ({
  ContactHydrationService: initializable(),
}));
vi.mock('../../../../src/services/kg/workflows/EntityMergeService', () => ({
  EntityMergeService: class {
    initialize = vi.fn().mockResolvedValue(undefined);
    constructor(_db: unknown, deps: unknown) {
      ctorDeps.merge(deps);
    }
  },
}));
vi.mock('../../../../src/services/kg/workflows/ContactWorkflowService', () => ({
  ContactWorkflowService: class {
    initialize = vi.fn().mockResolvedValue(undefined);
    constructor(services: unknown) {
      ctorDeps.contactWorkflow(services);
    }
  },
}));
vi.mock(
  '../../../../src/services/kg/workflows/deduplication/HistoricalDedupSweep',
  () => ({
    HistoricalDedupSweep: class {
      constructor(deps: unknown) {
        ctorDeps.sweep(deps);
      }
    },
  })
);
vi.mock(
  '../../../../src/services/kg/workflows/deduplication/blocking/createStoredStateBlockingKeyService',
  () => ({ createStoredStateBlockingKeyService: vi.fn(() => keyService) })
);

import { initializeWorkflowServices } from '../../../../src/electron/initialization/workflow-services';

describe('initializeWorkflowServices wiring (DW-301, DW-303)', () => {
  beforeEach(() => vi.clearAllMocks());

  async function init(graphChangePort?: { emit: () => void }) {
    await initializeWorkflowServices({} as never, {
      kgEntityService: {} as never,
      kgRelationshipService: {} as never,
      kgSearchService: {} as never,
      kgIntelligenceService: {} as never,
      transactionManager: {} as never,
      validationService: {} as never,
      opikService: {} as never,
      graphChangePort,
    });
  }

  it('gives the merge service the same blocking-key service as the sweep', async () => {
    await init();

    const mergeDeps = ctorDeps.merge.mock.calls[0][0];
    const sweepDeps = ctorDeps.sweep.mock.calls[0][0];
    expect(mergeDeps.blockingKeyService).toBe(keyService);
    expect(sweepDeps.blockingKeyService).toBe(keyService);
  });

  it('gives the contact workflow the host graph-change port', async () => {
    const port = { emit: vi.fn() };
    await init(port);

    expect(ctorDeps.contactWorkflow.mock.calls[0][0].graphChangePort).toBe(
      port
    );
  });
});
