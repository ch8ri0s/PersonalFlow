import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// Mock fs and os modules
vi.mock('fs', () => ({
  mkdirSync: vi.fn(),
  existsSync: vi.fn().mockReturnValue(false),
}));

vi.mock('os', () => ({
  homedir: vi.fn().mockReturnValue('/home/testuser'),
}));

// Hoisted mock objects for assertions
const mockBootstrapRegistry = vi.hoisted(() => vi.fn());
const mockBootstrapAdapter = vi.hoisted(() => vi.fn());
const mockShutdownRegistry = vi.hoisted(() =>
  vi.fn().mockResolvedValue(undefined)
);

const fakeMcpServices = vi.hoisted(() => ({
  infrastructure: {
    db: { fake: 'db', isReadOnly: vi.fn(() => false) },
    repositoryManager: {
      fake: 'repoManager',
      getCrmSummaryRepository: vi.fn(() => ({ fake: 'crmSummaryRepo' })),
      getAgentScopeRepository: vi.fn(() => ({ fake: 'agentScopeRepo' })),
      getDuplicateGroupRepository: vi.fn(() => ({
        fake: 'duplicateGroupRepo',
      })),
    },
    transactionManager: { fake: 'txManager' },
    validationService: {},
    htmlParserService: {},
    structuredOutputValidator: {},
  },
  kgCore: {
    entityService: { fake: 'entityService', onEntityEvent: vi.fn() },
    relationshipService: { fake: 'relationshipService' },
    searchService: { fake: 'searchService' },
  },
  workflows: {
    entityMergeService: { fake: 'entityMergeService' },
    contactWorkflowService: {
      fake: 'contactWorkflowService',
      setDuplicateDetectionService: vi.fn(),
    },
    contactRelationService: {},
    duplicateReviewService: {},
    contactHydrationService: {},
    deduplicationService: { fake: 'deduplicationService' },
  },
  userSettings: {
    settingsService: { fake: 'settingsService' },
    userService: {},
  },
  noteFileService: { fake: 'noteFileService' },
}));

vi.mock('../../../src/core/composition/CoreServiceRegistry', () => ({
  CoreServiceRegistry: class MockCoreServiceRegistry {
    bootstrap = mockBootstrapRegistry.mockResolvedValue({
      infrastructure: fakeMcpServices.infrastructure,
      kgCore: fakeMcpServices.kgCore,
      workflows: fakeMcpServices.workflows,
      userSettings: fakeMcpServices.userSettings,
    });
    shutdown = mockShutdownRegistry;
  },
}));

vi.mock('../../../src/core/composition/adapters/McpAdapter', () => ({
  McpAdapter: class MockMcpAdapter {
    bootstrap = mockBootstrapAdapter.mockResolvedValue(fakeMcpServices);
  },
}));

const mockSetHistoricalDedupSweep = vi.hoisted(() => vi.fn());
vi.mock('../../../src/services/kg/workflows/DuplicateDetectionService', () => ({
  DuplicateDetectionService: class MockDuplicateDetectionService {
    initialize = vi.fn().mockResolvedValue(undefined);
    setHistoricalDedupSweep = mockSetHistoricalDedupSweep;
    fake = 'duplicateDetectionService';
  },
}));

// DW-304: the sweep the automatic duplicate check runs on.
const mockSweepCtor = vi.hoisted(() => vi.fn());
vi.mock(
  '../../../src/services/kg/workflows/deduplication/HistoricalDedupSweep',
  () => ({
    HistoricalDedupSweep: class MockHistoricalDedupSweep {
      fake = 'historicalDedupSweep';
      constructor(...args: unknown[]) {
        mockSweepCtor(...args);
      }
    },
  })
);

// Story 32.8: the gap engine is built from container services; a failure must
// not take the boot down.
const mockInsightsCtor = vi.hoisted(() => vi.fn());
const mockInsightsInitialize = vi.hoisted(() =>
  vi.fn().mockResolvedValue(undefined)
);
vi.mock('../../../src/services/kg/intelligence/InsightsService', () => ({
  InsightsService: class MockInsightsService {
    initialize = mockInsightsInitialize;
    fake = 'insightsService';
    constructor(...args: unknown[]) {
      mockInsightsCtor(...args);
    }
  },
}));

import {
  resolveDbPath,
  resolveNotesDir,
  headlessInit,
} from '../../../src/mcp/headlessInit';
import { mkdirSync } from 'fs';
import { AuditLogService } from '../../../src/services/kg/privacy/AuditLogService';

describe('MCP headlessInit', () => {
  const original_env = { ...process.env };

  beforeEach(() => {
    vi.clearAllMocks();
    delete process.env.PERSONALFLOW_DB_PATH;
    delete process.env.PERSONALFLOW_NOTES_DIR;
  });

  afterEach(() => {
    process.env = { ...original_env };
  });

  describe('resolveDbPath', () => {
    it('returns CLI path when provided', () => {
      expect(resolveDbPath('/custom/path/db.sqlite')).toBe(
        '/custom/path/db.sqlite'
      );
    });

    it('returns env var path when set', () => {
      process.env.PERSONALFLOW_DB_PATH = '/env/path/db.sqlite';
      expect(resolveDbPath()).toBe('/env/path/db.sqlite');
    });

    it('prefers CLI path over env var', () => {
      process.env.PERSONALFLOW_DB_PATH = '/env/path/db.sqlite';
      expect(resolveDbPath('/cli/path/db.sqlite')).toBe('/cli/path/db.sqlite');
    });

    it('defaults to ~/.personalflow/data/database.db', () => {
      const result = resolveDbPath();
      expect(result).toBe('/home/testuser/.personalflow/data/database.db');
    });

    it('creates default directory with recursive flag', () => {
      resolveDbPath();
      expect(mkdirSync).toHaveBeenCalledWith(
        '/home/testuser/.personalflow/data',
        { recursive: true }
      );
    });

    it('does not create directory when CLI path provided', () => {
      resolveDbPath('/custom/path/db.sqlite');
      expect(mkdirSync).not.toHaveBeenCalled();
    });
  });

  describe('resolveNotesDir', () => {
    it('returns env var path when set', () => {
      process.env.PERSONALFLOW_NOTES_DIR = '/custom/notes';
      expect(resolveNotesDir()).toBe('/custom/notes');
    });

    it('defaults to ~/.personalflow/notes', () => {
      expect(resolveNotesDir()).toBe('/home/testuser/.personalflow/notes');
    });

    it('creates default directory', () => {
      resolveNotesDir();
      expect(mkdirSync).toHaveBeenCalledWith(
        '/home/testuser/.personalflow/notes',
        { recursive: true }
      );
    });

    it('does not create directory when env var set', () => {
      process.env.PERSONALFLOW_NOTES_DIR = '/custom/notes';
      resolveNotesDir();
      expect(mkdirSync).not.toHaveBeenCalled();
    });
  });

  describe('headlessInit', () => {
    it('returns a ServiceContainer with all required services', async () => {
      const container = await headlessInit('/tmp/test.db');

      expect(container).toHaveProperty('db');
      expect(container).toHaveProperty('repositoryManager');
      expect(container).toHaveProperty('transactionManager');
      expect(container).toHaveProperty('entityService');
      expect(container).toHaveProperty('relationshipService');
      expect(container).toHaveProperty('searchService');
      expect(container).toHaveProperty('settingsService');
      expect(container).toHaveProperty('noteFileService');
      expect(container).toHaveProperty('duplicateDetectionService');
      expect(container).toHaveProperty('entityMergeService');
      expect(container).toHaveProperty('contactWorkflowService');
      expect(container).toHaveProperty('contactRelationService');
    });

    it('builds the two Story 70.2 members the tools use instead of db', async () => {
      const container = await headlessInit('/tmp/test.db');

      expect(
        fakeMcpServices.infrastructure.repositoryManager.getCrmSummaryRepository
      ).toHaveBeenCalled();
      expect(typeof container.crmSummaryService.getCrmSummaryCounts).toBe(
        'function'
      );
      expect(typeof container.tagNormalizationService.normalizeEntityTags).toBe(
        'function'
      );
    });

    it('bootstraps CoreServiceRegistry with dbPath and busyTimeout', async () => {
      await headlessInit('/tmp/test.db');
      expect(mockBootstrapRegistry).toHaveBeenCalledWith({
        dbPath: '/tmp/test.db',
        busyTimeout: 5000,
      });
    });

    it('bootstraps McpAdapter with shared services and notesDir', async () => {
      await headlessInit('/tmp/test.db');
      expect(mockBootstrapAdapter).toHaveBeenCalledWith(
        expect.objectContaining({
          infrastructure: fakeMcpServices.infrastructure,
          kgCore: fakeMcpServices.kgCore,
        }),
        '/home/testuser/.personalflow/notes'
      );
    });

    it('maps McpServices to flat ServiceContainer correctly', async () => {
      const container = await headlessInit('/tmp/test.db');

      expect(container.db).toBe(fakeMcpServices.infrastructure.db);
      expect(container.repositoryManager).toBe(
        fakeMcpServices.infrastructure.repositoryManager
      );
      expect(container.transactionManager).toBe(
        fakeMcpServices.infrastructure.transactionManager
      );
      expect(container.entityService).toBe(
        fakeMcpServices.kgCore.entityService
      );
      expect(container.relationshipService).toBe(
        fakeMcpServices.kgCore.relationshipService
      );
      expect(container.searchService).toBe(
        fakeMcpServices.kgCore.searchService
      );
      expect(container.settingsService).toBe(
        fakeMcpServices.userSettings.settingsService
      );
      expect(container.noteFileService).toBe(fakeMcpServices.noteFileService);
      expect(container.duplicateDetectionService).toBeDefined();
      expect((container.duplicateDetectionService as any).fake).toBe(
        'duplicateDetectionService'
      );
      expect(container.entityMergeService).toBe(
        fakeMcpServices.workflows.entityMergeService
      );
      expect(container.contactWorkflowService).toBe(
        fakeMcpServices.workflows.contactWorkflowService
      );
      expect(container.contactRelationService).toBe(
        fakeMcpServices.workflows.contactRelationService
      );
    });

    it('audits through AuditLogService when the database is writable', async () => {
      const container = await headlessInit('/tmp/test.db');

      expect(container.auditLogService).toBeInstanceOf(AuditLogService);
    });

    it('swaps in a non-writing audit sink when the database is read-only (AD-2)', async () => {
      fakeMcpServices.infrastructure.db.isReadOnly.mockReturnValueOnce(true);
      const stderr = vi.spyOn(console, 'error').mockImplementation(() => {});

      const container = await headlessInit('/tmp/test.db');

      expect(container.auditLogService).not.toBeInstanceOf(AuditLogService);
      await expect(
        container.auditLogService.logEvent('data_access', 'x')
      ).resolves.toEqual({ success: true });
      stderr.mockRestore();
    });

    it('wires the automatic duplicate check when the database is writable (DW-304)', async () => {
      const container = await headlessInit('/tmp/test.db');

      expect(mockSweepCtor).toHaveBeenCalledWith(
        expect.objectContaining({
          db: fakeMcpServices.infrastructure.db,
          entityMergeService: fakeMcpServices.workflows.entityMergeService,
          blockingKeyService: expect.anything(),
          duplicateGroupRepo: expect.anything(),
          sourceRecordRepo: expect.anything(),
        })
      );
      expect(mockSetHistoricalDedupSweep).toHaveBeenCalledWith(
        expect.objectContaining({ fake: 'historicalDedupSweep' })
      );
      expect(
        fakeMcpServices.workflows.contactWorkflowService
          .setDuplicateDetectionService
      ).toHaveBeenCalledWith(container.duplicateDetectionService);
    });

    it('redacts a deleted Contact from the suggestion audit when writable (DW-335)', async () => {
      await headlessInit('/tmp/test.db');

      expect(
        fakeMcpServices.kgCore.entityService.onEntityEvent
      ).toHaveBeenCalledWith('deleted', expect.any(Function));
    });

    it('does not subscribe the audit redaction on a read-only database (DW-335, AD-2)', async () => {
      fakeMcpServices.infrastructure.db.isReadOnly.mockReturnValueOnce(true);
      const stderr = vi.spyOn(console, 'error').mockImplementation(() => {});

      await headlessInit('/tmp/test.db');

      expect(
        fakeMcpServices.kgCore.entityService.onEntityEvent
      ).not.toHaveBeenCalled();
      stderr.mockRestore();
    });

    it('wires neither the sweep nor the check on a read-only database (DW-304, AD-2)', async () => {
      fakeMcpServices.infrastructure.db.isReadOnly.mockReturnValueOnce(true);
      const stderr = vi.spyOn(console, 'error').mockImplementation(() => {});

      await headlessInit('/tmp/test.db');

      expect(mockSweepCtor).not.toHaveBeenCalled();
      expect(mockSetHistoricalDedupSweep).not.toHaveBeenCalled();
      expect(
        fakeMcpServices.workflows.contactWorkflowService
          .setDuplicateDetectionService
      ).not.toHaveBeenCalled();
      stderr.mockRestore();
    });

    it('builds insightsService from the container services (Story 32.8)', async () => {
      const container = await headlessInit('/tmp/test.db');

      expect(mockInsightsCtor).toHaveBeenCalledWith(
        fakeMcpServices.infrastructure.db,
        fakeMcpServices.kgCore.entityService,
        fakeMcpServices.kgCore.searchService,
        fakeMcpServices.kgCore.relationshipService
      );
      expect(mockInsightsInitialize).toHaveBeenCalled();
      expect((container.insightsService as any)?.fake).toBe('insightsService');
    });

    it.each([
      [
        'construction throws',
        () =>
          mockInsightsCtor.mockImplementationOnce(() => {
            throw new Error('ctor boom');
          }),
        'ctor boom',
      ],
      [
        'initialize rejects',
        () =>
          mockInsightsInitialize.mockRejectedValueOnce(new Error('init boom')),
        'init boom',
      ],
    ])(
      'boots without insightsService when %s, logging to stderr',
      async (_label, arrange, message) => {
        arrange();
        const stderr = vi.spyOn(console, 'error').mockImplementation(() => {});

        const container = await headlessInit('/tmp/test.db');

        expect(container.insightsService).toBeUndefined();
        expect(container.entityService).toBe(
          fakeMcpServices.kgCore.entityService
        );
        expect(stderr).toHaveBeenCalledWith(expect.stringContaining(message));
        expect(mockShutdownRegistry).not.toHaveBeenCalled();
        stderr.mockRestore();
      }
    );

    it('creates parent directory for custom db path', async () => {
      await headlessInit('/custom/dir/test.db');
      expect(mkdirSync).toHaveBeenCalledWith('/custom/dir', {
        recursive: true,
      });
    });

    it('propagates McpAdapter.bootstrap failure and shuts down registry', async () => {
      mockBootstrapAdapter.mockRejectedValueOnce(new Error('adapter failure'));
      await expect(headlessInit('/tmp/test.db')).rejects.toThrow(
        'adapter failure'
      );
      expect(mockShutdownRegistry).toHaveBeenCalled();
    });

    it('propagates registry bootstrap failure', async () => {
      mockBootstrapRegistry.mockRejectedValueOnce(
        new Error('db bootstrap failed')
      );
      await expect(headlessInit('/tmp/test.db')).rejects.toThrow(
        'db bootstrap failed'
      );
    });
  });
});
