// SPDX-License-Identifier: EUPL-1.2
/**
 * ⚠️ DO NOT EXTEND — legacy `apple_sync_state` conflict pipeline.
 *
 * The producer of the `conflict_data` these tests exercise
 * (`MacContactsChangeDetector`) was deleted in Story 53.6, so nothing in
 * production writes new conflicts into this id-space anymore; the
 * `macContacts:resolveConflict`/`resolveAllConflicts` channels still exist
 * and operate on it, which is the only reason this file survives. Scheduled
 * for deletion together with those channels in Story 53.7 Task 7.2.
 * TODO(53.7): delete this file when the legacy conflict channels are removed.
 */
/**
 * Audit Logging Tests for ConflictDetectionService (Story 9.3)
 *
 * Verifies that conflict resolutions produce audit-quality log entries
 * with the correct strategy, field details, and sync state identifiers.
 *
 * The service currently logs via `logger.info` / `logger.error` rather than
 * a dedicated AuditLogService.  These tests assert on those log calls and
 * on the conflict_data persisted to the sync-state record, which together
 * form the audit trail for conflict resolution events.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { ConflictDetectionService } from '../../../src/plugins/apple-contacts/services/ConflictDetectionService';
import type { SyncState } from '../../../src/types/sync';

// ---------------------------------------------------------------------------
// Mocks
// ---------------------------------------------------------------------------

const mockLogger = vi.hoisted(() => ({
  info: vi.fn(),
  error: vi.fn(),
  warn: vi.fn(),
  debug: vi.fn(),
}));

vi.mock('../../../src/utils/logger', () => ({
  logger: mockLogger,
}));

const mockBridge = {
  getById: vi.fn(),
  update: vi.fn(),
};

vi.mock('../../../src/plugins/apple-contacts/native/MacContactsBridge', () => ({
  MacContactsBridge: {
    getInstance: () => mockBridge,
  },
}));

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function createMockEntityService(): any {
  return {
    getEntity: vi.fn(),
    updateEntity: vi.fn().mockResolvedValue({ success: true }),
  };
}

function createMockSyncStateRepo(): any {
  return {
    findByContactId: vi.fn(),
    findById: vi.fn(),
    save: vi.fn(),
  };
}

function makeSyncState(overrides: Partial<SyncState> = {}): SyncState {
  return {
    id: 'a0000000-0000-4000-a000-000000000001',
    contact_id: 'a0000000-0000-4000-a000-000000000002',
    apple_identifier: 'APPLE-AUDIT-1',
    change_token: null,
    last_synced: new Date('2026-03-01T00:00:00Z'),
    sync_status: 'conflict',
    sync_direction: 'bidirectional',
    conflict_data: {
      field_name: 'first_name',
      local_value: 'Jonathan',
      apple_value: 'Johnny',
    },
    metadata: {
      baseline_first_name: 'John',
      baseline_last_name: 'Doe',
      baseline_company: 'Acme',
    } as any,
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('ConflictDetectionService — Audit Logging', () => {
  let service: ConflictDetectionService;
  let mockEntityService: ReturnType<typeof createMockEntityService>;
  let mockSyncStateRepo: ReturnType<typeof createMockSyncStateRepo>;

  beforeEach(() => {
    vi.clearAllMocks();
    mockEntityService = createMockEntityService();
    mockSyncStateRepo = createMockSyncStateRepo();
    service = new ConflictDetectionService(
      mockEntityService,
      mockSyncStateRepo
    );
  });

  // -----------------------------------------------------------------------
  // resolveConflict — audit trail
  // -----------------------------------------------------------------------

  describe('resolveConflict audit trail', () => {
    it('should log an info entry containing syncStateId, strategy, and fieldName after successful resolution', async () => {
      const syncState = makeSyncState();
      mockSyncStateRepo.findById.mockResolvedValue(syncState);

      mockEntityService.getEntity.mockResolvedValue({
        success: true,
        data: {
          id: syncState.contact_id,
          properties: { first_name: 'Jonathan', last_name: 'Doe' },
        },
      });

      mockBridge.getById.mockResolvedValue({
        id: 'APPLE-AUDIT-1',
        first_name: 'Johnny',
        last_name: 'Doe',
      });
      mockBridge.update.mockResolvedValue({ id: 'APPLE-AUDIT-1' });

      await service.resolveConflict(syncState.id, {
        resolution_strategy: 'prefer_local',
        field_name: 'first_name',
      });

      // Verify audit-quality log entry
      expect(mockLogger.info).toHaveBeenCalledWith(
        'Conflict resolved',
        expect.objectContaining({
          syncStateId: syncState.id,
          fieldName: 'first_name',
          strategy: 'prefer_local',
        })
      );
    });

    it('should persist resolution strategy in sync state conflict_data', async () => {
      const syncState = makeSyncState();
      mockSyncStateRepo.findById.mockResolvedValue(syncState);

      mockEntityService.getEntity.mockResolvedValue({
        success: true,
        data: {
          id: syncState.contact_id,
          properties: { first_name: 'Jonathan', last_name: 'Doe' },
        },
      });

      mockBridge.getById.mockResolvedValue({
        id: 'APPLE-AUDIT-1',
        first_name: 'Johnny',
        last_name: 'Doe',
      });
      mockBridge.update.mockResolvedValue({ id: 'APPLE-AUDIT-1' });

      await service.resolveConflict(syncState.id, {
        resolution_strategy: 'prefer_apple',
        field_name: 'first_name',
      });

      expect(mockSyncStateRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({
          sync_status: 'synced',
          conflict_data: expect.objectContaining({
            field_name: 'first_name',
            resolution_strategy: 'prefer_apple',
            local_value: 'Jonathan',
            apple_value: 'Johnny',
          }),
        })
      );
    });

    it('should record the chosen manual value in the audit trail', async () => {
      const syncState = makeSyncState();
      mockSyncStateRepo.findById.mockResolvedValue(syncState);

      mockEntityService.getEntity.mockResolvedValue({
        success: true,
        data: {
          id: syncState.contact_id,
          properties: { first_name: 'Jonathan' },
        },
      });

      mockBridge.getById.mockResolvedValue({
        id: 'APPLE-AUDIT-1',
        first_name: 'Johnny',
      });
      mockBridge.update.mockResolvedValue({ id: 'APPLE-AUDIT-1' });

      const result = await service.resolveConflict(syncState.id, {
        resolution_strategy: 'manual',
        field_name: 'first_name',
        manual_value: 'Jon',
      });

      expect(result.success).toBe(true);
      expect(result.applied_value).toBe('Jon');

      // The logger records the strategy used
      expect(mockLogger.info).toHaveBeenCalledWith(
        'Conflict resolved',
        expect.objectContaining({
          strategy: 'manual',
        })
      );
    });

    it('should log an error entry when resolution fails', async () => {
      const syncState = makeSyncState();
      mockSyncStateRepo.findById.mockResolvedValue(syncState);

      mockEntityService.getEntity.mockResolvedValue({
        success: true,
        data: {
          id: syncState.contact_id,
          properties: { first_name: 'Jonathan' },
        },
      });

      // Bridge throws during update
      mockBridge.getById.mockResolvedValue({
        id: 'APPLE-AUDIT-1',
        first_name: 'Johnny',
      });
      mockBridge.update.mockRejectedValue(new Error('Bridge write failed'));

      const result = await service.resolveConflict(syncState.id, {
        resolution_strategy: 'prefer_local',
        field_name: 'first_name',
      });

      expect(result.success).toBe(false);
      expect(result.error).toContain('Bridge write failed');

      expect(mockLogger.error).toHaveBeenCalledWith(
        'Failed to resolve conflict',
        expect.objectContaining({
          syncStateId: syncState.id,
          error: expect.stringContaining('Bridge write failed'),
        })
      );
    });

    it('should include the correct syncStateId even when the field comes from conflict_data', async () => {
      const syncState = makeSyncState({
        conflict_data: {
          field_name: 'last_name',
          local_value: 'Smith',
          apple_value: 'Jones',
        },
      });
      mockSyncStateRepo.findById.mockResolvedValue(syncState);

      mockEntityService.getEntity.mockResolvedValue({
        success: true,
        data: {
          id: syncState.contact_id,
          properties: { first_name: 'John', last_name: 'Smith' },
        },
      });

      mockBridge.getById.mockResolvedValue({
        id: 'APPLE-AUDIT-1',
        first_name: 'John',
        last_name: 'Jones',
      });
      mockBridge.update.mockResolvedValue({ id: 'APPLE-AUDIT-1' });

      // Resolve using field from conflict_data (no explicit field_name in resolution)
      await service.resolveConflict(syncState.id, {
        resolution_strategy: 'prefer_local',
      });

      expect(mockLogger.info).toHaveBeenCalledWith(
        'Conflict resolved',
        expect.objectContaining({
          syncStateId: syncState.id,
          fieldName: 'last_name',
          strategy: 'prefer_local',
        })
      );
    });

    it('should update sync_status to synced in the saved state for audit record', async () => {
      const syncState = makeSyncState({ sync_status: 'conflict' });
      mockSyncStateRepo.findById.mockResolvedValue(syncState);

      mockEntityService.getEntity.mockResolvedValue({
        success: true,
        data: {
          id: syncState.contact_id,
          properties: { first_name: 'Jonathan' },
        },
      });

      mockBridge.getById.mockResolvedValue({
        id: 'APPLE-AUDIT-1',
        first_name: 'Johnny',
      });
      mockBridge.update.mockResolvedValue({ id: 'APPLE-AUDIT-1' });

      await service.resolveConflict(syncState.id, {
        resolution_strategy: 'newest',
        field_name: 'first_name',
      });

      const savedArg = mockSyncStateRepo.save.mock.calls[0][0];
      expect(savedArg.sync_status).toBe('synced');
      expect(savedArg.last_synced).toBeInstanceOf(Date);
    });
  });

  // -----------------------------------------------------------------------
  // resolveAllConflicts — audit trail
  // -----------------------------------------------------------------------

  describe('resolveAllConflicts audit trail', () => {
    it('should log one audit entry per resolved field', async () => {
      const syncState = makeSyncState();
      mockSyncStateRepo.findById.mockResolvedValue(syncState);
      mockSyncStateRepo.findByContactId.mockResolvedValue(syncState);

      // Entity with two fields changed from baseline
      mockEntityService.getEntity.mockResolvedValue({
        success: true,
        data: {
          id: syncState.contact_id,
          properties: {
            first_name: 'Jonathan', // changed from baseline John
            last_name: 'Smith', // changed from baseline Doe
            company: 'Acme', // unchanged
          },
        },
      });

      // Apple also changed both fields differently
      mockBridge.getById.mockResolvedValue({
        id: 'APPLE-AUDIT-1',
        first_name: 'Johnny', // changed from baseline John
        last_name: 'Jones', // changed from baseline Doe
        organization: 'Acme', // unchanged
      });
      mockBridge.update.mockResolvedValue({ id: 'APPLE-AUDIT-1' });

      const result = await service.resolveAllConflicts(
        syncState.id,
        'prefer_local'
      );

      expect(result.success).toBe(true);
      expect(result.resolved_count).toBe(2);

      // Each resolved field should produce a logger.info call
      const infoCalls = mockLogger.info.mock.calls.filter(
        ([msg]: [string]) => msg === 'Conflict resolved'
      );
      expect(infoCalls).toHaveLength(2);

      // Verify each call has the correct structure
      const loggedFields = infoCalls.map(
        ([, data]: [string, any]) => data.fieldName
      );
      expect(loggedFields).toContain('first_name');
      expect(loggedFields).toContain('last_name');

      // All calls should reference the same syncStateId
      for (const [, data] of infoCalls) {
        expect(data.syncStateId).toBe(syncState.id);
        expect(data.strategy).toBe('prefer_local');
      }
    });

    it('should log zero audit entries when there are no conflicts', async () => {
      const syncState = makeSyncState();
      mockSyncStateRepo.findById.mockResolvedValue(syncState);
      mockSyncStateRepo.findByContactId.mockResolvedValue(syncState);

      // No changes from baseline
      mockEntityService.getEntity.mockResolvedValue({
        success: true,
        data: {
          id: syncState.contact_id,
          properties: {
            first_name: 'John',
            last_name: 'Doe',
            company: 'Acme',
          },
        },
      });

      mockBridge.getById.mockResolvedValue({
        id: 'APPLE-AUDIT-1',
        first_name: 'John',
        last_name: 'Doe',
        organization: 'Acme',
      });

      const result = await service.resolveAllConflicts(
        syncState.id,
        'prefer_apple'
      );

      expect(result.success).toBe(true);
      expect(result.resolved_count).toBe(0);

      const conflictResolveCalls = mockLogger.info.mock.calls.filter(
        ([msg]: [string]) => msg === 'Conflict resolved'
      );
      expect(conflictResolveCalls).toHaveLength(0);
    });

    it('should not log audit entries for non-conflicting auto-apply changes', async () => {
      const syncState = makeSyncState();
      mockSyncStateRepo.findById.mockResolvedValue(syncState);
      mockSyncStateRepo.findByContactId.mockResolvedValue(syncState);

      // Only Apple changed first_name (auto-apply, not a conflict)
      mockEntityService.getEntity.mockResolvedValue({
        success: true,
        data: {
          id: syncState.contact_id,
          properties: {
            first_name: 'John', // same as baseline
            last_name: 'Doe',
            company: 'Acme',
          },
        },
      });

      mockBridge.getById.mockResolvedValue({
        id: 'APPLE-AUDIT-1',
        first_name: 'Johnny', // only Apple changed
        last_name: 'Doe',
        organization: 'Acme',
      });

      const result = await service.resolveAllConflicts(
        syncState.id,
        'prefer_local'
      );

      // No conflicts means resolved_count = 0 and no audit logs
      expect(result.resolved_count).toBe(0);
      const conflictResolveCalls = mockLogger.info.mock.calls.filter(
        ([msg]: [string]) => msg === 'Conflict resolved'
      );
      expect(conflictResolveCalls).toHaveLength(0);
    });

    it('should return error and zero resolved_count when sync state is missing', async () => {
      mockSyncStateRepo.findById.mockResolvedValue(null);

      const result = await service.resolveAllConflicts(
        'a0000000-0000-4000-a000-000000000099',
        'prefer_apple'
      );

      expect(result.success).toBe(false);
      expect(result.resolved_count).toBe(0);
      expect(result.error).toContain('Sync state not found');
    });
  });

  // -----------------------------------------------------------------------
  // Audit data completeness
  // -----------------------------------------------------------------------

  describe('audit data completeness', () => {
    it('should persist both local and apple values alongside chosen strategy in conflict_data', async () => {
      const syncState = makeSyncState();
      mockSyncStateRepo.findById.mockResolvedValue(syncState);

      mockEntityService.getEntity.mockResolvedValue({
        success: true,
        data: {
          id: syncState.contact_id,
          properties: { first_name: 'Jonathan', company: 'NewCorp' },
        },
      });

      mockBridge.getById.mockResolvedValue({
        id: 'APPLE-AUDIT-1',
        first_name: 'Johnny',
        organization: 'OldCorp',
      });
      mockBridge.update.mockResolvedValue({ id: 'APPLE-AUDIT-1' });

      await service.resolveConflict(syncState.id, {
        resolution_strategy: 'prefer_local',
        field_name: 'first_name',
      });

      const savedState = mockSyncStateRepo.save.mock.calls[0][0];
      expect(savedState.conflict_data).toEqual({
        local_value: 'Jonathan',
        apple_value: 'Johnny',
        field_name: 'first_name',
        resolution_strategy: 'prefer_local',
      });
    });

    it('should not call logger.info with Conflict resolved when resolution fails at entity lookup', async () => {
      mockSyncStateRepo.findById.mockResolvedValue(
        makeSyncState({ contact_id: null })
      );

      const result = await service.resolveConflict(
        'a0000000-0000-4000-a000-000000000001',
        {
          resolution_strategy: 'prefer_local',
          field_name: 'first_name',
        }
      );

      expect(result.success).toBe(false);

      const conflictResolveCalls = mockLogger.info.mock.calls.filter(
        ([msg]: [string]) => msg === 'Conflict resolved'
      );
      expect(conflictResolveCalls).toHaveLength(0);
    });

    it('should not call logger.info with Conflict resolved for an unknown field', async () => {
      const syncState = makeSyncState();
      mockSyncStateRepo.findById.mockResolvedValue(syncState);

      mockEntityService.getEntity.mockResolvedValue({
        success: true,
        data: {
          id: syncState.contact_id,
          properties: { first_name: 'John' },
        },
      });

      mockBridge.getById.mockResolvedValue({
        id: 'APPLE-AUDIT-1',
        first_name: 'John',
      });

      const result = await service.resolveConflict(syncState.id, {
        resolution_strategy: 'prefer_local',
        field_name: 'nonexistent_field',
      });

      expect(result.success).toBe(false);
      expect(result.error).toContain('Unknown field');

      const conflictResolveCalls = mockLogger.info.mock.calls.filter(
        ([msg]: [string]) => msg === 'Conflict resolved'
      );
      expect(conflictResolveCalls).toHaveLength(0);
    });
  });
});
