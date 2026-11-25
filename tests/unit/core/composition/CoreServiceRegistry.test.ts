// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect, vi, beforeEach } from 'vitest';

// ---------------------------------------------------------------------------
// Shared mock instances — vi.hoisted() so vi.mock factories can reference them
// ---------------------------------------------------------------------------
const {
  mockDb,
  mockRepositoryManager,
  mockTransactionManager,
  mockValidationService,
  mockHtmlParserService,
  mockStructuredOutputValidator,
  mockEntityService,
  mockRelationshipService,
  mockSearchService,
  mockSettingsService,
  mockUserService,
  mockUserEmailService,
  mockEntityMergeService,
  mockContactWorkflowService,
  mockContactRelationService,
  mockDuplicateReviewService,
  mockContactHydrationService,
  mockDeduplicationService,
  mockDuplicateGroupRepo,
  mockMergeHistoryRepo,
  mockSnapshotRepo,
  mockInitializeCoreKgServices,
} = vi.hoisted(() => {
  const mockDb = {
    db: { pragma: vi.fn() },
    initialize: vi.fn().mockResolvedValue(undefined),
    close: vi.fn().mockResolvedValue(undefined),
    setPragma: vi.fn(),
  };
  const mockRepositoryManager = {
    initialize: vi.fn().mockResolvedValue(undefined),
    getEntityRepository: vi.fn().mockReturnValue({}),
  };
  const mockTransactionManager = {};
  const mockValidationService = {};
  const mockHtmlParserService = {
    initialize: vi.fn().mockResolvedValue(undefined),
  };
  const mockStructuredOutputValidator = {
    initialize: vi.fn().mockResolvedValue(undefined),
  };
  const mockEntityService = {
    initialize: vi.fn().mockResolvedValue(undefined),
  };
  const mockRelationshipService = {
    initialize: vi.fn().mockResolvedValue(undefined),
  };
  const mockSearchService = {
    initialize: vi.fn().mockResolvedValue(undefined),
  };
  const mockSettingsService = {
    initialize: vi.fn().mockResolvedValue(undefined),
  };
  const mockUserService = {
    initialize: vi.fn().mockResolvedValue(undefined),
  };
  const mockUserEmailService = {
    initialize: vi.fn().mockResolvedValue(undefined),
  };
  const mockEntityMergeService = {
    initialize: vi.fn().mockResolvedValue(undefined),
    /** DW-301: the deps each construction received. */
    ctorDeps: vi.fn(),
  };
  const mockContactWorkflowService = {
    initialize: vi.fn().mockResolvedValue(undefined),
  };
  const mockContactRelationService = {
    initialize: vi.fn().mockResolvedValue(undefined),
  };
  const mockDuplicateReviewService = {
    initialize: vi.fn().mockResolvedValue(undefined),
  };
  const mockContactHydrationService = {
    initialize: vi.fn().mockResolvedValue(undefined),
  };
  const mockDeduplicationService = {
    initialize: vi.fn().mockResolvedValue(undefined),
  };
  const mockDuplicateGroupRepo = {};
  const mockMergeHistoryRepo = {};
  const mockSnapshotRepo = {};
  const mockInitializeCoreKgServices = vi.fn().mockResolvedValue({
    kgEntityService: mockEntityService,
    kgRelationshipService: mockRelationshipService,
    kgSearchService: mockSearchService,
  });

  return {
    mockDb,
    mockRepositoryManager,
    mockTransactionManager,
    mockValidationService,
    mockHtmlParserService,
    mockStructuredOutputValidator,
    mockEntityService,
    mockRelationshipService,
    mockSearchService,
    mockSettingsService,
    mockUserService,
    mockUserEmailService,
    mockEntityMergeService,
    mockContactWorkflowService,
    mockContactRelationService,
    mockDuplicateReviewService,
    mockContactHydrationService,
    mockDeduplicationService,
    mockDuplicateGroupRepo,
    mockMergeHistoryRepo,
    mockSnapshotRepo,
    mockInitializeCoreKgServices,
  };
});

// ---------------------------------------------------------------------------
// vi.mock declarations — use class syntax per MEMORY.md
// ---------------------------------------------------------------------------
vi.mock('../../../../src/main/db/MainDatabaseService', () => ({
  MainDatabaseService: class {
    db = mockDb.db;
    initialize = mockDb.initialize;
    close = mockDb.close;
    setPragma = mockDb.setPragma;
  },
}));

vi.mock('../../../../src/repositories/RepositoryManager', () => ({
  RepositoryManager: class {
    initialize = mockRepositoryManager.initialize;
    getEntityRepository = mockRepositoryManager.getEntityRepository;
  },
}));

vi.mock('../../../../src/services/kg/TransactionManager', () => ({
  TransactionManager: class {
    constructor() {
      Object.assign(this, mockTransactionManager);
    }
  },
}));

vi.mock('../../../../src/services/kg/ValidationService', () => ({
  ValidationService: class {
    constructor() {
      Object.assign(this, mockValidationService);
    }
  },
}));

vi.mock('../../../../src/services/kg/HTMLParserService', () => ({
  HTMLParserService: class {
    initialize = mockHtmlParserService.initialize;
  },
}));

vi.mock('../../../../src/services/kg/StructuredOutputValidator', () => ({
  StructuredOutputValidator: class {
    initialize = mockStructuredOutputValidator.initialize;
  },
}));

vi.mock('../../../../src/services/kg/SettingsService', () => ({
  SettingsService: class {
    initialize = mockSettingsService.initialize;
  },
}));

vi.mock('../../../../src/services/kg/UserService', () => ({
  UserService: class {
    initialize = mockUserService.initialize;
  },
}));

vi.mock('../../../../src/services/kg/users/UserEmailService', () => ({
  UserEmailService: class {
    initialize = mockUserEmailService.initialize;
  },
}));

vi.mock('../../../../src/services/kg/workflows/EntityMergeService', () => ({
  EntityMergeService: class {
    initialize = mockEntityMergeService.initialize;
    constructor(_db: unknown, deps: unknown) {
      mockEntityMergeService.ctorDeps(deps);
    }
  },
}));

vi.mock('../../../../src/services/kg/workflows/ContactWorkflowService', () => ({
  ContactWorkflowService: class {
    initialize = mockContactWorkflowService.initialize;
  },
}));

vi.mock('../../../../src/services/kg/workflows/ContactRelationService', () => ({
  ContactRelationService: class {
    initialize = mockContactRelationService.initialize;
  },
}));

vi.mock('../../../../src/services/kg/workflows/DuplicateReviewService', () => ({
  DuplicateReviewService: class {
    initialize = mockDuplicateReviewService.initialize;
  },
}));

vi.mock('../../../../src/services/kg/contacts/ContactHydrationService', () => ({
  ContactHydrationService: class {
    initialize = mockContactHydrationService.initialize;
  },
}));

vi.mock(
  '../../../../src/services/kg/workflows/deduplication/DeduplicationService',
  () => ({
    DeduplicationService: class {
      initialize = mockDeduplicationService.initialize;
    },
  })
);

vi.mock('../../../../src/repositories/DuplicateGroupRepository', () => ({
  DuplicateGroupRepository: class {
    constructor() {
      Object.assign(this, mockDuplicateGroupRepo);
    }
  },
}));

vi.mock('../../../../src/repositories/MergeHistoryRepository', () => ({
  MergeHistoryRepository: class {
    constructor() {
      Object.assign(this, mockMergeHistoryRepo);
    }
  },
}));

vi.mock('../../../../src/repositories/ContactSnapshotRepository', () => ({
  ContactSnapshotRepository: class {
    constructor() {
      Object.assign(this, mockSnapshotRepo);
    }
  },
}));

vi.mock('../../../../src/services/kg/EntityServiceFacade', () => ({
  EntityServiceFacade: class {},
}));

vi.mock('../../../../src/electron/initialization/core-services', () => ({
  initializeCoreKgServices: mockInitializeCoreKgServices,
}));

vi.mock('../../../../src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
    debug: vi.fn(),
  },
}));

// ---------------------------------------------------------------------------
// Import under test (AFTER all vi.mock calls)
// ---------------------------------------------------------------------------
import { CoreServiceRegistry } from '../../../../src/core/composition/CoreServiceRegistry';

describe('CoreServiceRegistry', () => {
  let registry: CoreServiceRegistry;

  beforeEach(() => {
    vi.clearAllMocks();
    registry = new CoreServiceRegistry();
  });

  // Story 80.1 (AD-28): the composition root injects the GraphChangePort.
  // Compositions that pass none (MCP headless, CLI, tests) get the no-op.
  it('AC-010: injects the no-op GraphChangePort when the caller passes none', async () => {
    const { NOOP_GRAPH_CHANGE_PORT } =
      await import('../../../../src/services/kg/graphChange');
    const services = await registry.bootstrap({ dbPath: '/tmp/test.db' });

    expect(services.infrastructure.graphChangePort).toBe(
      NOOP_GRAPH_CHANGE_PORT
    );
  });

  it('AC-010: injects the caller-supplied GraphChangePort (Electron composition)', async () => {
    const port = { emit: vi.fn() };
    const services = await registry.bootstrap({
      dbPath: '/tmp/test.db',
      graphChangePort: port,
    });

    expect(services.infrastructure.graphChangePort).toBe(port);
  });

  // Story 80.2: the entity and relationship facades announce their own
  // writes, so the injected port must reach initializeCoreKgServices.
  it('passes the injected GraphChangePort to the core KG facades', async () => {
    const port = { emit: vi.fn() };
    await registry.bootstrap({ dbPath: '/tmp/test.db', graphChangePort: port });

    expect(mockInitializeCoreKgServices).toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      expect.anything(),
      { graphChangePort: port }
    );
  });

  it('gives EntityMergeService the stored-state blocking-key service (DW-301)', async () => {
    await registry.bootstrap({ dbPath: '/tmp/test.db' });

    expect(mockEntityMergeService.ctorDeps).toHaveBeenCalledTimes(1);
    const deps = mockEntityMergeService.ctorDeps.mock.calls[0][0];
    expect(deps.blockingKeyService).toBeDefined();
    expect(typeof deps.blockingKeyService.recomputeForEntity).toBe('function');
    expect(typeof deps.blockingKeyService.removeForEntity).toBe('function');
  });

  it('bootstrap returns SharedServices with all domain containers', async () => {
    const services = await registry.bootstrap({ dbPath: '/tmp/test.db' });

    expect(services.infrastructure).toBeDefined();
    expect(services.infrastructure.db).toBeDefined();
    expect(services.infrastructure.transactionManager).toBeDefined();
    expect(services.infrastructure.validationService).toBeDefined();
    expect(services.infrastructure.repositoryManager).toBeDefined();
    expect(services.infrastructure.htmlParserService).toBeDefined();
    expect(services.infrastructure.structuredOutputValidator).toBeDefined();

    expect(services.kgCore).toBeDefined();
    expect(services.kgCore.entityService).toBeDefined();
    expect(services.kgCore.relationshipService).toBeDefined();
    expect(services.kgCore.searchService).toBeDefined();

    expect(services.workflows).toBeDefined();
    expect(services.workflows.entityMergeService).toBeDefined();
    expect(services.workflows.contactWorkflowService).toBeDefined();
    expect(services.workflows.contactRelationService).toBeDefined();
    expect(services.workflows.duplicateReviewService).toBeDefined();
    expect(services.workflows.contactHydrationService).toBeDefined();
    expect(services.workflows.deduplicationService).toBeDefined();

    expect(services.userSettings).toBeDefined();
    expect(services.userSettings.settingsService).toBeDefined();
    expect(services.userSettings.userService).toBeDefined();
  });

  it('delegates to initializeCoreKgServices for KG core', async () => {
    await registry.bootstrap({ dbPath: '/tmp/test.db' });

    expect(mockInitializeCoreKgServices).toHaveBeenCalledTimes(1);
  });

  it('applies busy_timeout when option is set', async () => {
    await registry.bootstrap({ dbPath: '/tmp/test.db', busyTimeout: 5000 });

    expect(mockDb.setPragma).toHaveBeenCalledWith('busy_timeout = 5000');
  });

  it('does not apply busy_timeout when option is not set', async () => {
    await registry.bootstrap({ dbPath: '/tmp/test.db' });

    expect(mockDb.setPragma).not.toHaveBeenCalled();
  });

  it('floors fractional busyTimeout to integer', async () => {
    await registry.bootstrap({ dbPath: '/tmp/test.db', busyTimeout: 3.7 });
    expect(mockDb.setPragma).toHaveBeenCalledWith('busy_timeout = 3');
  });

  it('allows busyTimeout of 0', async () => {
    await registry.bootstrap({ dbPath: '/tmp/test.db', busyTimeout: 0 });
    expect(mockDb.setPragma).toHaveBeenCalledWith('busy_timeout = 0');
  });

  it.each([
    ['negative', -1],
    ['NaN', NaN],
    ['Infinity', Infinity],
  ])('throws for invalid busyTimeout: %s', async (_label, value) => {
    await expect(
      registry.bootstrap({ dbPath: '/tmp/test.db', busyTimeout: value })
    ).rejects.toThrow('invalid busyTimeout');
    // Validation fires before DB is opened — no cleanup needed, db never initialised
    expect(mockDb.initialize).not.toHaveBeenCalled();
    expect(mockDb.close).not.toHaveBeenCalled();
  });

  it('getSharedServices throws before bootstrap', () => {
    expect(() => registry.getSharedServices()).toThrow(
      'CoreServiceRegistry has not been bootstrapped'
    );
  });

  it('shutdown closes the database', async () => {
    await registry.bootstrap({ dbPath: '/tmp/test.db' });
    await registry.shutdown();

    expect(mockDb.close).toHaveBeenCalled();
  });

  it('getSharedServices throws after shutdown', async () => {
    await registry.bootstrap({ dbPath: '/tmp/test.db' });
    await registry.shutdown();

    expect(() => registry.getSharedServices()).toThrow(
      'CoreServiceRegistry has not been bootstrapped'
    );
  });

  it('double bootstrap throws without shutdown', async () => {
    await registry.bootstrap({ dbPath: '/tmp/test.db' });

    await expect(
      registry.bootstrap({ dbPath: '/tmp/test.db' })
    ).rejects.toThrow(
      'CoreServiceRegistry is already bootstrapped — call shutdown() first'
    );
  });

  it('skipSharedWorkflows returns empty workflows object and skips workflow init', async () => {
    const services = await registry.bootstrap({
      dbPath: '/tmp/test.db',
      skipSharedWorkflows: true,
    });

    // Workflows container exists but is empty (adapter will replace it)
    expect(services.workflows).toBeDefined();
    // No workflow service initialize() calls should have been made
    expect(mockEntityMergeService.initialize).not.toHaveBeenCalled();
    expect(mockContactWorkflowService.initialize).not.toHaveBeenCalled();
    expect(mockDeduplicationService.initialize).not.toHaveBeenCalled();
    // Other phases still ran
    expect(services.infrastructure.db).toBeDefined();
    expect(services.kgCore.entityService).toBeDefined();
    expect(services.userSettings.settingsService).toBeDefined();
  });

  it('getSharedServices throws when bootstrapped with skipSharedWorkflows', async () => {
    await registry.bootstrap({
      dbPath: '/tmp/test.db',
      skipSharedWorkflows: true,
    });
    expect(() => registry.getSharedServices()).toThrow(
      'skipSharedWorkflows=true'
    );
  });

  it('cleans up and re-throws when bootstrap fails mid-way', async () => {
    mockInitializeCoreKgServices.mockRejectedValueOnce(
      new Error('KG init failed')
    );

    await expect(
      registry.bootstrap({ dbPath: '/tmp/test.db' })
    ).rejects.toThrow('KG init failed');

    // DB should have been closed during cleanup
    expect(mockDb.close).toHaveBeenCalled();
    // Registry should be usable again after failure
    mockInitializeCoreKgServices.mockResolvedValueOnce({
      kgEntityService: mockEntityService,
      kgRelationshipService: mockRelationshipService,
      kgSearchService: mockSearchService,
    });
    await expect(
      registry.bootstrap({ dbPath: '/tmp/test.db' })
    ).resolves.toBeDefined();
  });
});
