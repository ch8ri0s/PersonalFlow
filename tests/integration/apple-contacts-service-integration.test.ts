/**
 * Apple Contacts Service Integration Tests
 *
 * Tests the complete integration of AppleContactsSyncService with:
 * - Database operations and migrations
 * - Contact deduplication service
 * - MacContactsBridge mocking
 * - Sync state management
 * - Error handling and recovery
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { AppleContactsSyncService } from '../../src/services/sync/AppleContactsSyncService';
import { ContactService } from '../../src/services/ContactService';
import { ContactDeduplicationService } from '../../src/services/contact/ContactDeduplicationService';
import { MacContactsBridge } from '../../src/electron/services/MacContactsBridge';
import { TestDatabaseService } from '../__mocks__/TestDatabaseService';
import {
  AppleContactsMockData,
  AppleContactsTestPresets,
} from '../helpers/appleContactsMockData';
import { MockContactDeduplicationService } from '../helpers/ServiceMockFactory';

// Mock the MacContactsBridge
vi.mock('../../src/electron/services/MacContactsBridge');

describe('Apple Contacts Service Integration', () => {
  let syncService: AppleContactsSyncService;
  let contactService: ContactService;
  let deduplicationService: ContactDeduplicationService;
  let mockDatabase: TestDatabaseService;
  let mockBridge: any;

  beforeEach(async () => {
    // Set up test database
    mockDatabase = new TestDatabaseService(':memory:');
    await mockDatabase.initialize();

    // Create mock bridge with realistic responses
    mockBridge = {
      getStatus: vi.fn(),
      enable: vi.fn(),
      disable: vi.fn(),
      list: vi.fn(),
      bulkImport: vi.fn(),
      bulkExport: vi.fn(),
      getGroups: vi.fn(),
      getChanges: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    };

    // Mock the singleton instance
    vi.mocked(MacContactsBridge.getInstance).mockReturnValue(mockBridge);

    // Initialize services
    contactService = new EntityService(mockDatabase);
    await contactService.initialize();

    deduplicationService = new MockContactDeduplicationService() as any;
    await deduplicationService.initialize();

    syncService = new AppleContactsSyncService(
      mockDatabase,
      contactService,
      deduplicationService
    );

    await syncService.initialize();
  });

  afterEach(async () => {
    await syncService.shutdown();
    await contactService.shutdown();
    await deduplicationService.shutdown();
    await mockDatabase.close();
    vi.clearAllMocks();
  });

  describe('Service Initialization', () => {
    it('should create necessary database tables', async () => {
      // Check that sync tables exist
      const tables = await mockDatabase.all(`
        SELECT name FROM sqlite_master
        WHERE type='table' AND name LIKE 'apple_%'
      `);

      const tableNames = tables.map((t) => t.name);
      expect(tableNames).toContain('apple_sync_state');
      expect(tableNames).toContain('apple_sync_mapping');
      expect(tableNames).toContain('apple_sync_conflicts');
    });

    it('should load existing sync state', async () => {
      // Insert test sync state
      await mockDatabase.run(`
        INSERT INTO apple_sync_state
        (id, last_sync_token, last_sync_time, total_contacts, synced_contacts)
        VALUES (1, 'test_token', '2024-01-15T10:00:00Z', 50, 45)
      `);

      // Reinitialize service to load state
      const newSyncService = new AppleContactsSyncService(
        mockDatabase,
        contactService,
        deduplicationService
      );
      await newSyncService.initialize();

      const status = await newSyncService.getSyncStatus();
      expect(status.success).toBe(true);
      expect(status.data?.lastSyncToken).toBe('test_token');
      expect(status.data?.totalContacts).toBe(50);
      expect(status.data?.syncedContacts).toBe(45);

      await newSyncService.shutdown();
    });
  });

  describe('Import Flow Integration', () => {
    beforeEach(() => {
      // Mock authorized state
      mockBridge.getStatus.mockResolvedValue({
        platform: 'darwin',
        supported: true,
        authorized: true,
        connected: true,
      });
    });

    it('should import contacts successfully with deduplication', async () => {
      const testContacts = AppleContactsTestPresets.smallBatch();

      // Mock bulk import response
      mockBridge.bulkImport.mockResolvedValue({
        contacts: testContacts,
        total: testContacts.length,
        hasMore: false,
      });

      // Mock no duplicates found
      vi.mocked(deduplicationService.checkForDuplicates).mockResolvedValue({
        hasDuplicates: false,
        possibleDuplicates: [],
        confidence: 0.1,
        reasoning: 'No duplicates found',
      });

      const result = await syncService.importContacts({
        direction: 'import',
        batchSize: 10,
      });

      expect(result.success).toBe(true);
      expect(result.data?.imported).toBe(testContacts.length);
      expect(result.data?.conflicts).toBe(0);

      // Verify contacts were created in database
      const allContacts = await contactService.getAll();
      expect(allContacts.data?.length).toBe(testContacts.length);

      // Verify sync mappings were created
      const mappings = await mockDatabase.all(
        'SELECT * FROM apple_sync_mapping'
      );
      expect(mappings.length).toBe(testContacts.length);
    });

    it('should handle duplicate detection during import', async () => {
      const duplicateContacts = AppleContactsTestPresets.withDuplicates();

      mockBridge.bulkImport.mockResolvedValue({
        contacts: duplicateContacts,
        total: duplicateContacts.length,
        hasMore: false,
      });

      // First contact has no duplicates, second contact is a duplicate
      vi.mocked(deduplicationService.checkForDuplicates)
        .mockResolvedValueOnce({
          hasDuplicates: false,
          possibleDuplicates: [],
          confidence: 0.1,
          reasoning: 'No duplicates found',
        })
        .mockResolvedValueOnce({
          hasDuplicates: true,
          possibleDuplicates: [
            {
              id: '1',
              similarity: 0.92,
              firstName: duplicateContacts[0].first_name || '',
              lastName: duplicateContacts[0].last_name || '',
            },
          ],
          confidence: 0.92,
          reasoning: 'High similarity match found',
        });

      const result = await syncService.importContacts({
        direction: 'import',
        conflictResolution: 'local-wins', // Skip duplicates
      });

      expect(result.success).toBe(true);
      expect(result.data?.imported).toBeLessThan(duplicateContacts.length);
      expect(result.data?.conflicts).toBeGreaterThan(0);

      // Verify conflict was recorded
      const conflicts = await mockDatabase.all(
        'SELECT * FROM apple_sync_conflicts'
      );
      expect(conflicts.length).toBeGreaterThan(0);
    });

    it('should handle large dataset import with throttling', async () => {
      const largeDataset = AppleContactsTestPresets.largeBatch();
      const batchSize = 25;

      // Mock paginated responses
      let callCount = 0;
      mockBridge.bulkImport.mockImplementation(async (params) => {
        const offset = params?.offset || 0;
        const limit = params?.limit || batchSize;
        const batch = largeDataset.slice(offset, offset + limit);

        callCount++;

        return {
          contacts: batch,
          total: largeDataset.length,
          hasMore: offset + limit < largeDataset.length,
        };
      });

      // Mock no duplicates for performance
      vi.mocked(deduplicationService.checkForDuplicates).mockResolvedValue({
        hasDuplicates: false,
        possibleDuplicates: [],
        confidence: 0.1,
        reasoning: 'No duplicates found',
      });

      const startTime = Date.now();
      const result = await syncService.importContacts({
        direction: 'import',
        batchSize,
        throttleMs: 100, // Fast throttling for test
      });
      const duration = Date.now() - startTime;

      expect(result.success).toBe(true);
      expect(result.data?.imported).toBe(largeDataset.length);

      // Should have made multiple batch calls
      expect(callCount).toBeGreaterThan(1);

      // Should have taken time due to throttling
      expect(duration).toBeGreaterThan(100);

      // Verify all contacts imported
      const allContacts = await contactService.getAll();
      expect(allContacts.data?.length).toBe(largeDataset.length);
    });

    it('should handle import errors gracefully', async () => {
      const testContacts = AppleContactsTestPresets.smallBatch();

      // Mock partial failure
      mockBridge.bulkImport
        .mockResolvedValueOnce({
          contacts: testContacts.slice(0, 2),
          total: testContacts.length,
          hasMore: true,
        })
        .mockRejectedValueOnce(new Error('ContactsHelper crashed'));

      const result = await syncService.importContacts({
        direction: 'import',
      });

      expect(result.success).toBe(false);
      expect(result.error?.message).toContain('ContactsHelper crashed');

      // Should have partial data from first batch
      const allContacts = await contactService.getAll();
      expect(allContacts.data?.length).toBe(2); // Only first batch imported
    });

    it('should handle permission revocation during import', async () => {
      const testContacts = AppleContactsTestPresets.smallBatch();

      // Start authorized, then lose permission
      mockBridge.getStatus
        .mockResolvedValueOnce({
          platform: 'darwin',
          supported: true,
          authorized: true,
          connected: true,
        })
        .mockResolvedValue({
          platform: 'darwin',
          supported: true,
          authorized: false,
          connected: false,
        });

      mockBridge.bulkImport.mockRejectedValue(new Error('Permission denied'));

      const result = await syncService.importContacts({
        direction: 'import',
      });

      expect(result.success).toBe(false);
      expect(result.error?.message).toContain('Permission denied');
    });
  });

  describe('Export Flow Integration', () => {
    beforeEach(async () => {
      mockBridge.getStatus.mockResolvedValue({
        platform: 'darwin',
        supported: true,
        authorized: true,
        connected: true,
      });

      // Create test contacts in PersonalFlow
      const testContacts = [
        {
          first_name: 'Export',
          last_name: 'Test1',
          email: 'export1@example.com',
          company: 'Test Corp',
        },
        {
          first_name: 'Export',
          last_name: 'Test2',
          email: 'export2@example.com',
          phone: '+1-555-0123',
        },
      ];

      for (const contact of testContacts) {
        await contactService.create(contact);
      }
    });

    it('should export PersonalFlow contacts to Apple Contacts', async () => {
      mockBridge.bulkExport.mockResolvedValue({
        success: true,
        exported: 2,
        failed: 0,
        errors: [],
      });

      const result = await syncService.exportContacts({
        direction: 'export',
      });

      expect(result.success).toBe(true);
      expect(result.data?.exported).toBe(2);
      expect(result.data?.errors).toHaveLength(0);

      // Verify export was called with converted contacts
      expect(mockBridge.bulkExport).toHaveBeenCalledWith(
        expect.arrayContaining([
          expect.objectContaining({
            first_name: 'Export',
            last_name: 'Test1',
            organization: 'Test Corp',
          }),
          expect.objectContaining({
            first_name: 'Export',
            last_name: 'Test2',
          }),
        ])
      );
    });

    it('should handle export failures', async () => {
      mockBridge.bulkExport.mockResolvedValue({
        success: false,
        exported: 1,
        failed: 1,
        errors: ['Failed to create contact: invalid email format'],
      });

      const result = await syncService.exportContacts({
        direction: 'export',
      });

      expect(result.success).toBe(true); // Service succeeds even with partial failures
      expect(result.data?.exported).toBe(1);
      expect(result.data?.errors).toHaveLength(1);
    });
  });

  describe('Two-Way Sync Integration', () => {
    beforeEach(() => {
      mockBridge.getStatus.mockResolvedValue({
        platform: 'darwin',
        supported: true,
        authorized: true,
        connected: true,
      });
    });

    it('should perform complete two-way sync with change detection', async () => {
      const changedContacts = AppleContactsTestPresets.smallBatch().slice(0, 2);

      // Mock change detection
      mockBridge.getChanges.mockResolvedValue({
        contacts: changedContacts,
        deletes: ['deleted_contact_1'],
        nextToken: 'new_sync_token',
      });

      // Mock import/export flows
      mockBridge.bulkImport.mockResolvedValue({
        contacts: changedContacts,
        total: changedContacts.length,
        hasMore: false,
      });

      mockBridge.bulkExport.mockResolvedValue({
        success: true,
        exported: 0, // No new PersonalFlow contacts to export
        failed: 0,
        errors: [],
      });

      // Mock no duplicates
      vi.mocked(deduplicationService.checkForDuplicates).mockResolvedValue({
        hasDuplicates: false,
        possibleDuplicates: [],
        confidence: 0.1,
        reasoning: 'No duplicates found',
      });

      const result = await syncService.performTwoWaySync({
        direction: 'two-way',
      });

      expect(result.success).toBe(true);
      expect(result.data?.imported).toBe(changedContacts.length);
      expect(result.data?.exported).toBe(0);

      // Verify sync token was updated
      const syncStatus = await syncService.getSyncStatus();
      expect(syncStatus.data?.lastSyncToken).toBe('new_sync_token');
    });
  });

  describe('Conflict Resolution Integration', () => {
    it('should record and resolve conflicts properly', async () => {
      const conflictScenarios = AppleContactsTestPresets.conflictScenarios();

      // Create a PersonalFlow contact that will conflict
      const personalFlowContact = await contactService.create({
        first_name: 'John',
        last_name: 'Smith',
        email: 'john.smith@company.com',
        company: 'Tech Corp',
      });

      expect(personalFlowContact.success).toBe(true);

      mockBridge.getStatus.mockResolvedValue({
        platform: 'darwin',
        supported: true,
        authorized: true,
        connected: true,
      });

      mockBridge.bulkImport.mockResolvedValue({
        contacts: [conflictScenarios[0].appleContact],
        total: 1,
        hasMore: false,
      });

      // Mock duplicate detection that finds conflict
      vi.mocked(deduplicationService.checkForDuplicates).mockResolvedValue({
        hasDuplicates: true,
        possibleDuplicates: [
          {
            id: personalFlowContact.data!.id.toString(),
            similarity: 0.95,
            firstName: 'John',
            lastName: 'Smith',
          },
        ],
        confidence: 0.95,
        reasoning: 'High similarity match',
      });

      const result = await syncService.importContacts({
        direction: 'import',
        conflictResolution: 'manual', // Record conflicts for manual resolution
      });

      expect(result.success).toBe(true);
      expect(result.data?.conflicts).toBeGreaterThan(0);

      // Verify conflict was recorded in database
      const conflicts = await syncService.getUnresolvedConflicts();
      expect(conflicts.success).toBe(true);
      expect(conflicts.data).toHaveLength(1);

      const conflict = conflicts.data![0];
      expect(conflict.contactId).toBe(personalFlowContact.data!.id);

      // Resolve the conflict
      const resolution = await syncService.resolveConflict(
        conflict.id,
        'keep-local'
      );

      expect(resolution.success).toBe(true);

      // Verify conflict is marked as resolved
      const resolvedConflicts = await syncService.getUnresolvedConflicts();
      expect(resolvedConflicts.data).toHaveLength(0);
    });
  });

  describe('Database State Management', () => {
    it('should maintain sync state consistency', async () => {
      // Start a sync operation
      mockBridge.getStatus.mockResolvedValue({
        platform: 'darwin',
        supported: true,
        authorized: true,
        connected: true,
      });

      const testContacts = AppleContactsTestPresets.smallBatch();
      mockBridge.bulkImport.mockResolvedValue({
        contacts: testContacts,
        total: testContacts.length,
        hasMore: false,
      });

      vi.mocked(deduplicationService.checkForDuplicates).mockResolvedValue({
        hasDuplicates: false,
        possibleDuplicates: [],
        confidence: 0.1,
        reasoning: 'No duplicates found',
      });

      await syncService.importContacts({ direction: 'import' });

      // Verify sync state was updated
      const state = await mockDatabase.get(
        'SELECT * FROM apple_sync_state ORDER BY id DESC LIMIT 1'
      );
      expect(state).toBeTruthy();
      expect(state.sync_in_progress).toBe(0); // Should be complete
      expect(state.synced_contacts).toBe(testContacts.length);
      expect(state.last_sync_time).toBeTruthy();

      // Verify sync mappings exist
      const mappings = await mockDatabase.all(
        'SELECT * FROM apple_sync_mapping'
      );
      expect(mappings.length).toBe(testContacts.length);

      mappings.forEach((mapping) => {
        expect(mapping.contact_id).toBeTruthy();
        expect(mapping.apple_contact_id).toBeTruthy();
        expect(mapping.last_synced).toBeTruthy();
      });
    });

    it('should clean up properly on shutdown', async () => {
      // Import some data first
      mockBridge.getStatus.mockResolvedValue({
        platform: 'darwin',
        supported: true,
        authorized: true,
        connected: true,
      });

      const testContacts = AppleContactsTestPresets.smallBatch();
      mockBridge.bulkImport.mockResolvedValue({
        contacts: testContacts,
        total: testContacts.length,
        hasMore: false,
      });

      vi.mocked(deduplicationService.checkForDuplicates).mockResolvedValue({
        hasDuplicates: false,
        possibleDuplicates: [],
        confidence: 0.1,
        reasoning: 'No duplicates found',
      });

      await syncService.importContacts({ direction: 'import' });

      // Shutdown should save final state
      await syncService.shutdown();

      // Verify final state was saved
      const finalState = await mockDatabase.get(
        'SELECT * FROM apple_sync_state ORDER BY id DESC LIMIT 1'
      );
      expect(finalState.sync_in_progress).toBe(0);
      expect(finalState.updated_at).toBeTruthy();
    });
  });

  describe('Error Handling and Recovery', () => {
    it('should handle database errors gracefully', async () => {
      // Mock database failure
      const originalRun = mockDatabase.run;
      mockDatabase.run = vi
        .fn()
        .mockRejectedValue(new Error('Database locked'));

      mockBridge.getStatus.mockResolvedValue({
        platform: 'darwin',
        supported: true,
        authorized: true,
        connected: true,
      });

      const testContacts = AppleContactsTestPresets.smallBatch();
      mockBridge.bulkImport.mockResolvedValue({
        contacts: testContacts,
        total: testContacts.length,
        hasMore: false,
      });

      const result = await syncService.importContacts({ direction: 'import' });

      expect(result.success).toBe(false);
      expect(result.error?.message).toContain('Database');

      // Restore original function
      mockDatabase.run = originalRun;
    });

    it('should handle service unavailability', async () => {
      // Mock service not available
      const syncServiceWithoutDeps = new AppleContactsSyncService(mockDatabase);
      await syncServiceWithoutDeps.initialize();

      const result = await syncServiceWithoutDeps.importContacts({
        direction: 'import',
      });

      expect(result.success).toBe(false);
      expect(result.error?.message).toContain(
        'Required services not available'
      );

      await syncServiceWithoutDeps.shutdown();
    });
  });
});
