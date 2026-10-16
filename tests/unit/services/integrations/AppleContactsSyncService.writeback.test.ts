// SPDX-License-Identifier: EUPL-1.2
import {
  grantedMacContactsConsent,
  makeMacContactsSettingsFake,
} from '../../../helpers/consent-stub';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { AppleContactsSyncService } from '../../../../src/plugins/apple-contacts/services/AppleContactsSyncService';
import type {
  WriteBackQueueRepository,
  WriteBackEntry,
} from '../../../../src/plugins/apple-contacts/repositories/WriteBackQueueRepository';

// Mock logger
vi.mock('../../../../src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
    debug: vi.fn(),
  },
}));

// Mock MacContactsBridge
const mockBridge = {
  getById: vi.fn(),
  update: vi.fn(),
  getStatus: vi.fn().mockResolvedValue({ authorized: true }),
};

vi.mock(
  '../../../../src/plugins/apple-contacts/native/MacContactsBridge',
  () => ({
    MacContactsBridge: {
      getInstance: () => mockBridge,
    },
  })
);

// Mock PlatformChecker
vi.mock('../../../../src/utils/PlatformChecker', () => ({
  PlatformChecker: class {
    isDarwin() {
      return true;
    }
  },
}));

// Mock AppleSyncStateRepository
const mockSyncStateRepo = {
  findByContactId: vi.fn(),
  findByAppleId: vi.fn(),
  findById: vi.fn(),
  findAll: vi.fn(),
  findPendingConflicts: vi.fn(),
  save: vi.fn(),
  updateStatus: vi.fn(),
  delete: vi.fn(),
  deleteByContactId: vi.fn(),
  getStats: vi.fn(),
};

vi.mock(
  '../../../../src/plugins/apple-contacts/repositories/AppleSyncStateRepository',
  () => ({
    AppleSyncStateRepository: class {
      findByContactId = mockSyncStateRepo.findByContactId;
      findByAppleId = mockSyncStateRepo.findByAppleId;
      findById = mockSyncStateRepo.findById;
      findAll = mockSyncStateRepo.findAll;
      findPendingConflicts = mockSyncStateRepo.findPendingConflicts;
      save = mockSyncStateRepo.save;
      updateStatus = mockSyncStateRepo.updateStatus;
      delete = mockSyncStateRepo.delete;
      deleteByContactId = mockSyncStateRepo.deleteByContactId;
      getStats = mockSyncStateRepo.getStats;
    },
  })
);

function createMockDb(): any {
  return {
    prepare: vi.fn().mockReturnValue({
      run: vi.fn(),
      get: vi.fn(),
      all: vi.fn().mockReturnValue([]),
    }),
  };
}

function createMockEntityService(): any {
  return {
    getEntity: vi.fn(),
    create: vi.fn(),
    updateEntity: vi.fn(),
  };
}

function createMockRelationshipService(): any {
  return { create: vi.fn() };
}

function createMockSearchService(): any {
  return { search: vi.fn() };
}

function createMockTransactionManager(): any {
  return {
    runInTransaction: vi.fn().mockImplementation(async (fn: any) => fn()),
  };
}

function createMockWriteBackRepo(): WriteBackQueueRepository {
  return {
    enqueue: vi.fn(),
    dequeue: vi.fn().mockResolvedValue([]),
    markCompleted: vi.fn(),
    markFailed: vi.fn(),
    getQueueStats: vi.fn().mockResolvedValue({
      pending: 0,
      processing: 0,
      completed: 0,
      failed: 0,
      total: 0,
    }),
    retryFailed: vi.fn().mockResolvedValue(0),
    findByContactId: vi.fn().mockResolvedValue([]),
  } as unknown as WriteBackQueueRepository;
}

describe('AppleContactsSyncService - Write-Back (Story 9.3)', () => {
  let service: AppleContactsSyncService;
  let mockEntityService: any;
  let mockWriteBackRepo: WriteBackQueueRepository;

  beforeEach(() => {
    vi.clearAllMocks();

    mockEntityService = createMockEntityService();
    mockWriteBackRepo = createMockWriteBackRepo();

    service = new AppleContactsSyncService(
      createMockDb(),
      mockEntityService,
      createMockRelationshipService(),
      createMockSearchService(),
      createMockTransactionManager(),
      undefined,
      grantedMacContactsConsent
    );
    service.setWriteBackRepo(mockWriteBackRepo);
    // Both write-back gates are re-checked inside the service: the
    // `macContacts.writeBackEnabled` toggle and (Story 62.4) the mac_contacts
    // consent. These Story 9.3 tests exercise the sync mechanics, so both are
    // granted; the gates' own refusal paths are covered in
    // tests/unit/plugins/apple-contacts/services/AppleContactsWriteBack.test.ts.
    // The fake switches on the KEY -- the backfill seal and the write-back
    // toggle are independent axes and must not collapse into one boolean.
    service.setSettingsService(
      makeMacContactsSettingsFake({ defaultValue: true }) as any
    );
  });

  describe('syncContactToApple', () => {
    it('should sync changed fields to Apple Contacts', async () => {
      mockEntityService.getEntity.mockResolvedValue({
        success: true,
        data: {
          id: 'contact-1',
          properties: {
            first_name: 'Jonathan',
            last_name: 'Doe',
            company: 'Acme',
          },
        },
      });

      mockSyncStateRepo.findByContactId.mockResolvedValue({
        id: 'sync-1',
        contact_id: 'contact-1',
        apple_identifier: 'APPLE-123',
        sync_status: 'synced',
        sync_direction: 'from_apple',
        last_synced: new Date(),
        metadata: {},
      });

      mockBridge.getById.mockResolvedValue({
        id: 'APPLE-123',
        first_name: 'John',
        last_name: 'Doe',
        organization: 'Acme',
      });

      mockBridge.update.mockResolvedValue({
        id: 'APPLE-123',
        first_name: 'Jonathan',
      });

      const result = await service.syncContactToApple('contact-1');

      expect(result.success).toBe(true);
      expect(result.data?.synced_fields).toContain('first_name');
      expect(result.data?.synced_fields).not.toContain('last_name'); // unchanged
      expect(mockBridge.update).toHaveBeenCalledWith(
        'APPLE-123',
        expect.objectContaining({ first_name: 'Jonathan' })
      );
      expect(mockSyncStateRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({
          sync_direction: 'to_apple',
          sync_status: 'synced',
        })
      );
    });

    it('should return empty synced_fields when nothing changed', async () => {
      mockEntityService.getEntity.mockResolvedValue({
        success: true,
        data: {
          id: 'contact-1',
          properties: { first_name: 'John', last_name: 'Doe' },
        },
      });

      mockSyncStateRepo.findByContactId.mockResolvedValue({
        id: 'sync-1',
        contact_id: 'contact-1',
        apple_identifier: 'APPLE-123',
        sync_status: 'synced',
        sync_direction: 'from_apple',
        last_synced: new Date(),
        metadata: {},
      });

      mockBridge.getById.mockResolvedValue({
        id: 'APPLE-123',
        first_name: 'John',
        last_name: 'Doe',
      });

      const result = await service.syncContactToApple('contact-1');

      expect(result.success).toBe(true);
      expect(result.data?.synced_fields).toEqual([]);
      expect(mockBridge.update).not.toHaveBeenCalled();
    });

    it('should fail if contact not found', async () => {
      mockEntityService.getEntity.mockResolvedValue({
        success: false,
        error: 'Not found',
      });

      const result = await service.syncContactToApple('nonexistent');

      expect(result.success).toBe(false);
      expect(result.error).toContain('Contact not found');
    });

    it('should fail if no sync state or source record exists', async () => {
      mockEntityService.getEntity.mockResolvedValue({
        success: true,
        data: { id: 'c1', properties: {} },
      });
      mockSyncStateRepo.findByContactId.mockResolvedValue(null);

      const result = await service.syncContactToApple('c1');

      expect(result.success).toBe(false);
      // Story 53.6 (AC3): the legacy apple_sync_state lookup is now only one
      // of two ident-resolution paths (the other being the 52.1 source
      // record layer) -- this asserts neither resolved an ident.
      expect(result.error).toContain('No Apple sync record found');
    });

    it('should handle permission revocation error', async () => {
      mockEntityService.getEntity.mockResolvedValue({
        success: true,
        data: { id: 'c1', properties: { first_name: 'X' } },
      });
      mockSyncStateRepo.findByContactId.mockResolvedValue({
        id: 's1',
        contact_id: 'c1',
        apple_identifier: 'A1',
        sync_status: 'synced',
        sync_direction: 'from_apple',
        last_synced: new Date(),
        metadata: {},
      });
      mockBridge.getById.mockResolvedValue({ id: 'A1', first_name: 'Y' });
      mockBridge.update.mockRejectedValue(
        new Error('errAEEventNotPermitted -1743')
      );

      const result = await service.syncContactToApple('c1');

      expect(result.success).toBe(false);
      expect(result.error).toContain('Permission revoked');
    });
  });

  describe('processWriteBackQueue', () => {
    it('should process queued entries and return results', async () => {
      const entries: WriteBackEntry[] = [
        {
          id: 'entry-1',
          contact_id: 'contact-1',
          apple_identifier: 'APPLE-123',
          field_name: 'first_name',
          old_value: 'John',
          new_value: 'Jonathan',
          queued_at: '2026-03-08T00:00:00.000Z',
          processed_at: null,
          status: 'processing',
          retry_count: 0,
          error_message: null,
        },
      ];
      vi.mocked(mockWriteBackRepo.dequeue).mockResolvedValue(entries);

      // Mock successful sync
      mockEntityService.getEntity.mockResolvedValue({
        success: true,
        data: {
          id: 'contact-1',
          properties: { first_name: 'Jonathan' },
        },
      });
      mockSyncStateRepo.findByContactId.mockResolvedValue({
        id: 's1',
        contact_id: 'contact-1',
        apple_identifier: 'APPLE-123',
        sync_status: 'synced',
        sync_direction: 'from_apple',
        last_synced: new Date(),
        metadata: {},
      });
      mockBridge.getById.mockResolvedValue({
        id: 'APPLE-123',
        first_name: 'John',
      });
      mockBridge.update.mockResolvedValue({
        id: 'APPLE-123',
        first_name: 'Jonathan',
      });

      const result = await service.processWriteBackQueue();

      expect(result.success).toBe(true);
      expect(result.data?.processed).toBe(1);
      expect(result.data?.succeeded).toBe(1);
      expect(result.data?.failed).toBe(0);
      expect(mockWriteBackRepo.markCompleted).toHaveBeenCalledWith('entry-1');
    });

    it('should return error when repo not configured', async () => {
      const svc = new AppleContactsSyncService(
        createMockDb(),
        createMockEntityService(),
        createMockRelationshipService(),
        createMockSearchService(),
        createMockTransactionManager(),
        undefined,
        grantedMacContactsConsent
      );
      // NOT setting writeBackRepo

      const result = await svc.processWriteBackQueue();

      expect(result.success).toBe(false);
      expect(result.error).toContain('not configured');
    });

    it('should handle partial failures', async () => {
      const entries: WriteBackEntry[] = [
        {
          id: 'entry-1',
          contact_id: 'contact-ok',
          apple_identifier: 'A1',
          field_name: 'first_name',
          old_value: 'A',
          new_value: 'B',
          queued_at: '2026-03-08T00:00:00.000Z',
          processed_at: null,
          status: 'processing',
          retry_count: 0,
          error_message: null,
        },
        {
          id: 'entry-2',
          contact_id: 'contact-fail',
          apple_identifier: 'A2',
          field_name: 'first_name',
          old_value: 'C',
          new_value: 'D',
          queued_at: '2026-03-08T00:00:01.000Z',
          processed_at: null,
          status: 'processing',
          retry_count: 0,
          error_message: null,
        },
      ];
      vi.mocked(mockWriteBackRepo.dequeue).mockResolvedValue(entries);

      // First succeeds, second fails
      mockEntityService.getEntity
        .mockResolvedValueOnce({
          success: true,
          data: { id: 'contact-ok', properties: { first_name: 'B' } },
        })
        .mockResolvedValueOnce({ success: false, error: 'Not found' });

      mockSyncStateRepo.findByContactId.mockResolvedValue({
        id: 's1',
        contact_id: 'contact-ok',
        apple_identifier: 'A1',
        sync_status: 'synced',
        sync_direction: 'from_apple',
        last_synced: new Date(),
        metadata: {},
      });
      mockBridge.getById.mockResolvedValue({ id: 'A1', first_name: 'A' });
      mockBridge.update.mockResolvedValue({ id: 'A1', first_name: 'B' });

      const result = await service.processWriteBackQueue();

      expect(result.success).toBe(true);
      expect(result.data?.succeeded).toBe(1);
      expect(result.data?.failed).toBe(1);
      expect(mockWriteBackRepo.markCompleted).toHaveBeenCalledWith('entry-1');
      expect(mockWriteBackRepo.markFailed).toHaveBeenCalledWith(
        'entry-2',
        expect.any(String)
      );
    });

    it('should return zeros when queue is empty', async () => {
      vi.mocked(mockWriteBackRepo.dequeue).mockResolvedValue([]);

      const result = await service.processWriteBackQueue();

      expect(result.success).toBe(true);
      expect(result.data).toEqual({
        processed: 0,
        succeeded: 0,
        failed: 0,
        deferred: 0,
      });
    });
  });

  // Story 53.7 Task 7.0: prove `writeBackDeps` is composed with the REAL
  // `ContactHydrationService` (not left unwired) -- a mock-echo would just
  // assert `contactHydration` is present on the deps object; this instead
  // drives an actual `syncContactToApple()` call through a SQL-shaped mock db
  // so the assertion only passes if the real hydration query path ran.
  describe('contactHydration composition (Story 53.7 Task 7.0)', () => {
    function createSqlAwareMockDb(hydrationRows: unknown[]): any {
      // `ContactRelationRepository` (via `BaseRepository.prepare()`) reaches
      // through `db.db.prepare(...)` -- the raw better-sqlite3 handle, NOT
      // `IDatabaseAccess.prepare()` -- while every other repo here
      // (`ContactSourceRecordRepository`, `AppleSyncStateRepository`, ...)
      // calls `db.prepare(...)` directly. Both must be wired for a real
      // `ContactHydrationService` to actually run in this test.
      const statementFor = (sql: string) => ({
        run: vi.fn(),
        get: vi.fn(),
        all: vi.fn(() =>
          sql.includes('FROM relations r') ? hydrationRows : []
        ),
      });
      return {
        prepare: vi.fn(statementFor),
        db: { prepare: vi.fn(statementFor) },
      };
    }

    it('diffs KG-hydrated emails against Apple through the real ContactHydrationService', async () => {
      const hydrationRows = [
        {
          contact_id: 'contact-1',
          relation_type: 'has_email',
          relation_properties: JSON.stringify({
            is_primary: true,
            type: 'work',
          }),
          entity_id: 'email-1',
          entity_name: null,
          entity_properties: JSON.stringify({ address: 'jane@newco.com' }),
        },
      ];
      const db = createSqlAwareMockDb(hydrationRows);
      const entityService = createMockEntityService();
      entityService.getEntity.mockResolvedValue({
        success: true,
        data: { id: 'contact-1', properties: {} },
      });

      const svc = new AppleContactsSyncService(
        db,
        entityService,
        createMockRelationshipService(),
        createMockSearchService(),
        createMockTransactionManager(),
        undefined,
        grantedMacContactsConsent
      );
      svc.setWriteBackRepo(createMockWriteBackRepo());
      // Grant the reconciled write-back consent gate (Side A guarantee) so this
      // Task 7.0 hydration-composition test reaches the emails diff.
      svc.setSettingsService({
        ...makeMacContactsSettingsFake({ defaultValue: true }),
      } as any);

      mockSyncStateRepo.findByContactId.mockResolvedValue({
        id: 'sync-1',
        contact_id: 'contact-1',
        apple_identifier: 'APPLE-1',
        sync_status: 'synced',
        sync_direction: 'from_apple',
        last_synced: new Date(),
        metadata: {},
      });
      // No `first_name`/etc. fields -- keeps the scalar FIELD_MAP diff a
      // no-op so the assertion below isolates the emails diff.
      mockBridge.getById.mockResolvedValue({ id: 'APPLE-1', methods: [] });
      mockBridge.update.mockResolvedValue({ id: 'APPLE-1' });

      const result = await svc.syncContactToApple('contact-1');

      expect(result.success).toBe(true);
      expect(result.data?.synced_fields).toContain('emails');
      expect(mockBridge.update).toHaveBeenCalledWith(
        'APPLE-1',
        expect.objectContaining({
          emails: [{ value: 'jane@newco.com', label: 'work' }],
        })
      );
    });

    it('is a no-op when the contact has no KG email/phone relations', async () => {
      const db = createSqlAwareMockDb([]);
      const entityService = createMockEntityService();
      entityService.getEntity.mockResolvedValue({
        success: true,
        data: { id: 'contact-1', properties: {} },
      });

      const svc = new AppleContactsSyncService(
        db,
        entityService,
        createMockRelationshipService(),
        createMockSearchService(),
        createMockTransactionManager(),
        undefined,
        grantedMacContactsConsent
      );
      svc.setWriteBackRepo(createMockWriteBackRepo());
      // Grant the reconciled write-back consent gate (Side A guarantee) so this
      // Task 7.0 no-op test reaches the (empty) methods diff.
      svc.setSettingsService({
        ...makeMacContactsSettingsFake({ defaultValue: true }),
      } as any);

      mockSyncStateRepo.findByContactId.mockResolvedValue({
        id: 'sync-1',
        contact_id: 'contact-1',
        apple_identifier: 'APPLE-1',
        sync_status: 'synced',
        sync_direction: 'from_apple',
        last_synced: new Date(),
        metadata: {},
      });
      mockBridge.getById.mockResolvedValue({ id: 'APPLE-1', methods: [] });

      const result = await svc.syncContactToApple('contact-1');

      expect(result.success).toBe(true);
      expect(result.data?.synced_fields).toEqual([]);
      expect(mockBridge.update).not.toHaveBeenCalled();
    });
  });

  describe('getWriteBackQueueStats', () => {
    it('should return queue stats', async () => {
      const stats = {
        pending: 3,
        processing: 1,
        completed: 10,
        failed: 2,
        total: 16,
      };
      vi.mocked(mockWriteBackRepo.getQueueStats).mockResolvedValue(stats);

      const result = await service.getWriteBackQueueStats();

      expect(result.success).toBe(true);
      expect(result.data).toEqual(stats);
    });

    it('should return error when repo not configured', async () => {
      const svc = new AppleContactsSyncService(
        createMockDb(),
        createMockEntityService(),
        createMockRelationshipService(),
        createMockSearchService(),
        createMockTransactionManager(),
        undefined,
        grantedMacContactsConsent
      );

      const result = await svc.getWriteBackQueueStats();

      expect(result.success).toBe(false);
    });
  });
});
