import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// We need to test resolveDbPath and resolveNotesDir without actually creating files
// Mock fs and os modules
vi.mock('fs', () => ({
  mkdirSync: vi.fn(),
  existsSync: vi.fn().mockReturnValue(false),
}));

vi.mock('os', () => ({
  homedir: vi.fn().mockReturnValue('/home/testuser'),
}));

// Use hoisted mock objects so we can assert on them
const mock_pragma = vi.hoisted(() => vi.fn());

// Mock all the service imports to prevent real DB initialization
// CRITICAL: Use class syntax (not vi.fn().mockImplementation) for constructable mocks
vi.mock('../../../src/main/db/MainDatabaseService', () => ({
  MainDatabaseService: class MockMainDatabaseService {
    initialize = vi.fn().mockResolvedValue(undefined);
    close = vi.fn().mockResolvedValue(undefined);
    db = { pragma: mock_pragma };
  },
}));
vi.mock('../../../src/repositories/RepositoryManager', () => ({
  RepositoryManager: class MockRepositoryManager {
    initialize = vi.fn().mockResolvedValue(undefined);
  },
}));
vi.mock('../../../src/services/kg/TransactionManager', () => ({
  TransactionManager: class MockTransactionManager {},
}));
vi.mock('../../../src/services/kg/ValidationService', () => ({
  ValidationService: class MockValidationService {},
}));
vi.mock('../../../src/services/kg/SettingsService', () => ({
  SettingsService: class MockSettingsService {
    initialize = vi.fn().mockResolvedValue(undefined);
  },
}));
vi.mock('../../../src/services/kg/NoteFileService', () => ({
  NoteFileService: class MockNoteFileService {},
}));
vi.mock('../../../src/electron/initialization/core-services', () => ({
  initializeCoreKgServices: vi.fn().mockResolvedValue({
    kgEntityService: {},
    kgRelationshipService: {},
    kgSearchService: {},
  }),
}));
vi.mock('../../../src/services/kg/workflows/EntityMergeService', () => ({
  EntityMergeService: class MockEntityMergeService {
    initialize = vi.fn().mockResolvedValue(undefined);
  },
}));
vi.mock('../../../src/services/kg/workflows/ContactWorkflowService', () => ({
  ContactWorkflowService: class MockContactWorkflowService {
    initialize = vi.fn().mockResolvedValue(undefined);
  },
}));
vi.mock('../../../src/services/kg/workflows/ContactRelationService', () => ({
  ContactRelationService: class MockContactRelationService {
    initialize = vi.fn().mockResolvedValue(undefined);
  },
}));
vi.mock('../../../src/services/kg/workflows/DuplicateDetectionService', () => ({
  DuplicateDetectionService: class MockDuplicateDetectionService {
    initialize = vi.fn().mockResolvedValue(undefined);
  },
}));
vi.mock('../../../src/repositories/MergeHistoryRepository', () => ({
  MergeHistoryRepository: class MockMergeHistoryRepository {},
}));
vi.mock('../../../src/repositories/ContactSnapshotRepository', () => ({
  ContactSnapshotRepository: class MockContactSnapshotRepository {},
}));

import {
  resolveDbPath,
  resolveNotesDir,
  headlessInit,
} from '../../../src/mcp/headlessInit';
import { mkdirSync } from 'fs';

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
    });

    it('sets busy_timeout pragma on the database', async () => {
      await headlessInit('/tmp/test.db');
      expect(mock_pragma).toHaveBeenCalledWith('busy_timeout = 5000');
    });

    it('creates parent directory for custom db path', async () => {
      await headlessInit('/custom/dir/test.db');
      expect(mkdirSync).toHaveBeenCalledWith('/custom/dir', {
        recursive: true,
      });
    });
  });
});
