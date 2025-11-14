import { describe, it, expect, beforeEach, vi, Mock } from 'vitest';
import { AppleContactsSyncService } from '../../../src/services/sync/AppleContactsSyncService';
import { MacContactsBridge } from '../../../src/electron/services/MacContactsBridge';
import { ContactService } from '../../../src/services/ContactService';
import { ContactDeduplicationService } from '../../../src/services/contact/ContactDeduplicationService';
import { DatabaseService } from '../../../src/types/services';

// Mock MacContactsBridge
vi.mock('../../../src/electron/services/MacContactsBridge', () => ({
  MacContactsBridge: {
    getInstance: vi.fn(() => ({
      getStatus: vi.fn(),
      bulkImport: vi.fn(),
      bulkExport: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
      getChanges: vi.fn(),
      getGroups: vi.fn()
    }))
  }
}));

describe('AppleContactsSyncService', () => {
  let service: AppleContactsSyncService;
  let mockDb: DatabaseService;
  let mockContactService: ContactService;
  let mockDeduplicationService: ContactDeduplicationService;
  let mockBridge: any;

  beforeEach(() => {
    // Create mock database
    mockDb = {
      isConnected: vi.fn(() => true),
      initialize: vi.fn(),
      run: vi.fn(),
      get: vi.fn(),
      all: vi.fn(),
      runAsync: vi.fn().mockResolvedValue(undefined),
      getAsync: vi.fn().mockResolvedValue(null),
      allAsync: vi.fn().mockResolvedValue([]),
      beginTransaction: vi.fn(),
      commitTransaction: vi.fn(),
      rollbackTransaction: vi.fn(),
      close: vi.fn()
    } as unknown as DatabaseService;

    // Create mock services
    mockContactService = {
      create: vi.fn(),
      update: vi.fn(),
      getAll: vi.fn()
    } as unknown as ContactService;

    mockDeduplicationService = {
      checkForDuplicates: vi.fn()
    } as unknown as ContactDeduplicationService;

    // Get mock bridge instance
    mockBridge = MacContactsBridge.getInstance();

    // Create service instance
    service = new AppleContactsSyncService(
      mockDb,
      mockContactService,
      mockDeduplicationService
    );
  });

  describe('initialize', () => {
    it('should initialize sync tables', async () => {
      await service.initialize();

      // Verify tables are created
      expect(mockDb.run).toHaveBeenCalledWith(
        expect.stringContaining('CREATE TABLE IF NOT EXISTS apple_sync_state')
      );
      expect(mockDb.run).toHaveBeenCalledWith(
        expect.stringContaining('CREATE TABLE IF NOT EXISTS apple_sync_mapping')
      );
      expect(mockDb.run).toHaveBeenCalledWith(
        expect.stringContaining('CREATE TABLE IF NOT EXISTS apple_sync_conflicts')
      );
    });

    it('should load sync state if exists', async () => {
      const mockState = {
        last_sync_token: 'token123',
        last_sync_time: '2025-09-21T10:00:00Z',
        sync_in_progress: 0,
        total_contacts: 100,
        synced_contacts: 50
      };

      (mockDb.get as Mock).mockResolvedValue(mockState);

      await service.initialize();

      expect(mockDb.get).toHaveBeenCalledWith(
        'SELECT * FROM apple_sync_state ORDER BY id DESC LIMIT 1'
      );
    });
  });

  describe('importContacts', () => {
    beforeEach(async () => {
      await service.initialize();
    });

    it('should check Apple Contacts permission before import', async () => {
      mockBridge.getStatus.mockResolvedValue({
        authorized: false,
        connected: false
      });

      const result = await service.importContacts();

      expect(result.success).toBe(false);
      expect(result.error).toContain('permission not granted');
    });

    it('should import contacts with deduplication', async () => {
      mockBridge.getStatus.mockResolvedValue({
        authorized: true,
        connected: true
      });

      mockBridge.bulkImport.mockResolvedValue({
        contacts: [
          {
            id: 'apple1',
            first_name: 'John',
            last_name: 'Doe',
            methods: [
              { method_type: 'email', value: 'john@example.com', is_primary: true }
            ]
          }
        ],
        total: 1,
        hasMore: false
      });

      (mockDeduplicationService.checkForDuplicates as Mock).mockResolvedValue({
        hasDuplicates: false,
        possibleDuplicates: []
      });

      (mockContactService.create as Mock).mockResolvedValue({
        success: true,
        data: { id: 1, first_name: 'John', last_name: 'Doe' }
      });

      const result = await service.importContacts();

      expect(result.success).toBe(true);
      expect(result.data?.imported).toBe(1);
      expect(mockContactService.create).toHaveBeenCalled();
    });

    it('should handle duplicates during import', async () => {
      mockBridge.getStatus.mockResolvedValue({
        authorized: true,
        connected: true
      });

      mockBridge.bulkImport.mockResolvedValue({
        contacts: [
          {
            id: 'apple1',
            first_name: 'John',
            last_name: 'Doe',
            methods: []
          }
        ],
        total: 1,
        hasMore: false
      });

      (mockDeduplicationService.checkForDuplicates as Mock).mockResolvedValue({
        hasDuplicates: true,
        possibleDuplicates: [
          { id: '123', name: 'John Doe' }
        ]
      });

      const result = await service.importContacts({
        direction: 'import',
        conflictResolution: 'local-wins'
      });

      expect(result.success).toBe(true);
      expect(mockContactService.create).not.toHaveBeenCalled();
    });

    it('should respect batch size and throttling', async () => {
      mockBridge.getStatus.mockResolvedValue({
        authorized: true,
        connected: true
      });

      // Mock multiple batches
      mockBridge.bulkImport
        .mockResolvedValueOnce({
          contacts: new Array(2).fill({ id: 'apple1', first_name: 'Test' }),
          total: 4,
          hasMore: true
        })
        .mockResolvedValueOnce({
          contacts: new Array(2).fill({ id: 'apple2', first_name: 'Test' }),
          total: 4,
          hasMore: false
        });

      (mockDeduplicationService.checkForDuplicates as Mock).mockResolvedValue({
        hasDuplicates: false,
        possibleDuplicates: []
      });

      (mockContactService.create as Mock).mockResolvedValue({
        success: true,
        data: { id: 1 }
      });

      const startTime = Date.now();
      const result = await service.importContacts({
        direction: 'import',
        batchSize: 2,
        throttleMs: 100
      });

      const duration = Date.now() - startTime;

      expect(result.success).toBe(true);
      expect(result.data?.imported).toBe(4);
      expect(duration).toBeGreaterThanOrEqual(100); // At least one throttle delay
    });
  });

  describe('exportContacts', () => {
    beforeEach(async () => {
      await service.initialize();
    });

    it('should export PersonalFlow contacts to Apple Contacts', async () => {
      mockBridge.getStatus.mockResolvedValue({
        authorized: true,
        connected: true
      });

      (mockContactService.getAll as Mock).mockResolvedValue({
        success: true,
        data: [
          {
            id: 1,
            first_name: 'Jane',
            last_name: 'Smith',
            email: 'jane@example.com',
            phone: '555-1234'
          }
        ]
      });

      mockBridge.bulkExport.mockResolvedValue({
        success: true,
        exported: 1,
        failed: 0
      });

      const result = await service.exportContacts();

      expect(result.success).toBe(true);
      expect(result.data?.exported).toBe(1);
      expect(mockBridge.bulkExport).toHaveBeenCalledWith(
        expect.arrayContaining([
          expect.objectContaining({
            id: 'pf_1',
            first_name: 'Jane',
            last_name: 'Smith'
          })
        ])
      );
    });
  });

  describe('performTwoWaySync', () => {
    beforeEach(async () => {
      await service.initialize();
    });

    it('should perform bidirectional sync', async () => {
      mockBridge.getStatus.mockResolvedValue({
        authorized: true,
        connected: true
      });

      mockBridge.getChanges.mockResolvedValue({
        contacts: [],
        deletes: [],
        nextToken: 'new-token'
      });

      mockBridge.bulkImport.mockResolvedValue({
        contacts: [],
        total: 0,
        hasMore: false
      });

      (mockContactService.getAll as Mock).mockResolvedValue({
        success: true,
        data: []
      });

      const result = await service.performTwoWaySync();

      expect(result.success).toBe(true);
      expect(mockBridge.getChanges).toHaveBeenCalled();
    });
  });

  describe('conflict resolution', () => {
    beforeEach(async () => {
      await service.initialize();
    });

    it('should get unresolved conflicts', async () => {
      const mockConflicts = [
        {
          id: 1,
          contact_id: 123,
          apple_contact_id: 'apple1',
          field: 'email',
          local_value: 'old@example.com',
          remote_value: 'new@example.com',
          resolved: 0
        }
      ];

      (mockDb.all as Mock).mockResolvedValue(mockConflicts);

      const result = await service.getUnresolvedConflicts();

      expect(result.success).toBe(true);
      expect(result.data).toEqual(mockConflicts);
    });

    it('should resolve conflicts', async () => {
      await service.resolveConflict('1', 'keep-local');

      expect(mockDb.run).toHaveBeenCalledWith(
        expect.stringContaining('UPDATE apple_sync_conflicts'),
        ['keep-local', '1']
      );
    });
  });

  describe('getSyncStatus', () => {
    beforeEach(async () => {
      await service.initialize();
    });

    it('should return current sync status with conflict count', async () => {
      (mockDb.get as Mock).mockResolvedValue({ count: 3 });

      const result = await service.getSyncStatus();

      expect(result.success).toBe(true);
      expect(result.data).toMatchObject({
        syncInProgress: false,
        conflicts: 3
      });
    });
  });
});