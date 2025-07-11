import * as SyncServiceModule from '../../../src/services/SyncService';
const SyncService = SyncServiceModule.default || SyncServiceModule;
import type { ContactService } from '../../../src/services/ContactService';
import type { SettingsService } from '../../../src/types/services';
import type { SyncStatus, SyncConfig } from '../../../src/types/sync';

// Mock dependencies
const mockContactService = {
  getAllContacts: jest.fn(),
  updateContact: jest.fn(),
  createContact: jest.fn(),
  deleteContact: jest.fn()
} as jest.Mocked<ContactService>;

const mockSettingsService = {
  get: jest.fn(),
  set: jest.fn(),
  getAll: jest.fn()
} as jest.Mocked<SettingsService>;

// Mock logger
jest.mock('../../../src/utils/logger', () => ({
  logger: {
    info: jest.fn(),
    error: jest.fn(),
    warn: jest.fn(),
    debug: jest.fn(),
  },
}));

// Mock events
const mockEmitter = {
  emit: jest.fn(),
  on: jest.fn(),
  off: jest.fn()
};

jest.mock('events', () => {
  return {
    EventEmitter: jest.fn().mockImplementation(() => mockEmitter)
  };
});

describe('SyncService', () => {
  let syncService: SyncService;

  beforeEach(() => {
    jest.clearAllMocks();
    
    // Reset mock implementations
    mockSettingsService.get.mockImplementation((key: string) => {
      const settings: Record<string, any> = {
        'sync.enabled': true,
        'sync.interval': 300000, // 5 minutes
        'sync.lastSync': null,
        'sync.cloudProvider': 'none'
      };
      return Promise.resolve(settings[key]);
    });
    
    syncService = new SyncService(mockContactService, mockSettingsService);
  });

  describe('initialization', () => {
    it('should initialize successfully', async () => {
      await expect(syncService.initialize()).resolves.toBeUndefined();
    });

    it('should load sync configuration on initialization', async () => {
      await syncService.initialize();
      
      expect(mockSettingsService.get).toHaveBeenCalledWith('sync.enabled');
      expect(mockSettingsService.get).toHaveBeenCalledWith('sync.interval');
    });

    it('should handle initialization errors', async () => {
      mockSettingsService.get.mockRejectedValue(new Error('Settings unavailable'));
      
      await expect(syncService.initialize()).rejects.toThrow('Settings unavailable');
    });
  });

  describe('getSyncStatus', () => {
    it('should return current sync status', async () => {
      const mockStatus: SyncStatus = {
        isEnabled: true,
        isRunning: false,
        lastSync: null,
        nextSync: null,
        errorCount: 0,
        lastError: null
      };

      const status = await syncService.getSyncStatus();
      
      expect(status).toMatchObject({
        isEnabled: expect.any(Boolean),
        isRunning: expect.any(Boolean),
        errorCount: expect.any(Number)
      });
    });

    it('should include last sync timestamp when available', async () => {
      const lastSyncTime = new Date();
      mockSettingsService.get.mockImplementation((key: string) => {
        if (key === 'sync.lastSync') return Promise.resolve(lastSyncTime.toISOString());
        return Promise.resolve(true);
      });
      
      await syncService.initialize();
      const status = await syncService.getSyncStatus();
      
      expect(status.lastSync).toBeDefined();
    });
  });

  describe('startSync', () => {
    beforeEach(async () => {
      await syncService.initialize();
    });

    it('should start sync when enabled', async () => {
      mockContactService.getAllContacts.mockResolvedValue({
        success: true,
        data: []
      });
      
      const result = await syncService.startSync();
      
      expect(result.success).toBe(true);
      expect(mockContactService.getAllContacts).toHaveBeenCalled();
    });

    it('should not start sync when disabled', async () => {
      mockSettingsService.get.mockImplementation((key: string) => {
        if (key === 'sync.enabled') return Promise.resolve(false);
        return Promise.resolve(null);
      });
      
      await syncService.initialize();
      const result = await syncService.startSync();
      
      expect(result.success).toBe(false);
      expect(result.error).toContain('disabled');
    });

    it('should not start sync if already running', async () => {
      mockContactService.getAllContacts.mockImplementation(() => 
        new Promise(resolve => setTimeout(() => resolve({ success: true, data: [] }), 100))
      );
      
      // Start first sync
      const firstSync = syncService.startSync();
      
      // Try to start second sync immediately
      const secondSync = await syncService.startSync();
      
      expect(secondSync.success).toBe(false);
      expect(secondSync.error).toContain('already running');
      
      // Wait for first sync to complete
      await firstSync;
    });

    it('should handle sync errors gracefully', async () => {
      mockContactService.getAllContacts.mockRejectedValue(new Error('Network error'));
      
      const result = await syncService.startSync();
      
      expect(result.success).toBe(false);
      expect(result.error).toBe('Network error');
    });

    it('should emit sync events', async () => {
      mockContactService.getAllContacts.mockResolvedValue({
        success: true,
        data: []
      });
      
      await syncService.startSync();
      
      expect(mockEmitter.emit).toHaveBeenCalledWith('sync-started');
      expect(mockEmitter.emit).toHaveBeenCalledWith('sync-completed', expect.any(Object));
    });
  });

  describe('stopSync', () => {
    it('should stop sync successfully', async () => {
      await syncService.initialize();
      
      const result = await syncService.stopSync();
      
      expect(result.success).toBe(true);
    });

    it('should cancel running sync operation', async () => {
      await syncService.initialize();
      
      mockContactService.getAllContacts.mockImplementation(() => 
        new Promise(resolve => setTimeout(() => resolve({ success: true, data: [] }), 1000))
      );
      
      // Start sync
      const syncPromise = syncService.startSync();
      
      // Stop sync immediately
      const stopResult = await syncService.stopSync();
      
      expect(stopResult.success).toBe(true);
      
      // Original sync should be cancelled or marked as stopped
      const syncResult = await syncPromise;
      expect(syncResult.success).toBe(false);
    });
  });

  describe('configureSyncSettings', () => {
    it('should update sync configuration', async () => {
      const newConfig: Partial<SyncConfig> = {
        enabled: false,
        interval: 600000, // 10 minutes
        cloudProvider: 'google-drive'
      };
      
      mockSettingsService.set.mockResolvedValue(undefined);
      
      const result = await syncService.configureSyncSettings(newConfig);
      
      expect(result.success).toBe(true);
      expect(mockSettingsService.set).toHaveBeenCalledWith('sync.enabled', false);
      expect(mockSettingsService.set).toHaveBeenCalledWith('sync.interval', 600000);
      expect(mockSettingsService.set).toHaveBeenCalledWith('sync.cloudProvider', 'google-drive');
    });

    it('should validate configuration values', async () => {
      const invalidConfig = {
        interval: -1000 // Invalid negative interval
      };
      
      const result = await syncService.configureSyncSettings(invalidConfig);
      
      expect(result.success).toBe(false);
      expect(result.error).toContain('validation');
    });

    it('should restart sync with new settings if currently running', async () => {
      await syncService.initialize();
      
      // Start sync
      mockContactService.getAllContacts.mockImplementation(() => 
        new Promise(resolve => setTimeout(() => resolve({ success: true, data: [] }), 100))
      );
      
      const syncPromise = syncService.startSync();
      
      // Update configuration
      const configResult = await syncService.configureSyncSettings({ interval: 600000 });
      
      expect(configResult.success).toBe(true);
      
      await syncPromise;
    });
  });

  describe('getLastSyncReport', () => {
    it('should return sync report when available', async () => {
      await syncService.initialize();
      
      // Perform a sync to generate a report
      mockContactService.getAllContacts.mockResolvedValue({
        success: true,
        data: []
      });
      
      await syncService.startSync();
      
      const report = await syncService.getLastSyncReport();
      
      expect(report).toBeDefined();
      expect(report).toMatchObject({
        timestamp: expect.any(Date),
        success: expect.any(Boolean),
        recordsProcessed: expect.any(Number)
      });
    });

    it('should return null when no sync has been performed', async () => {
      await syncService.initialize();
      
      const report = await syncService.getLastSyncReport();
      
      expect(report).toBeNull();
    });
  });

  describe('shutdown', () => {
    it('should shutdown gracefully', async () => {
      await syncService.initialize();
      
      await expect(syncService.shutdown()).resolves.toBeUndefined();
    });

    it('should stop any running sync before shutdown', async () => {
      await syncService.initialize();
      
      // Start a long-running sync
      mockContactService.getAllContacts.mockImplementation(() => 
        new Promise(resolve => setTimeout(() => resolve({ success: true, data: [] }), 1000))
      );
      
      const syncPromise = syncService.startSync();
      
      // Shutdown should stop the sync
      await syncService.shutdown();
      
      const syncResult = await syncPromise;
      expect(syncResult.success).toBe(false);
    });
  });
});
