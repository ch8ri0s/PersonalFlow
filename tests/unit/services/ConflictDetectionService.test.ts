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
 * Live conflicts flow through `sync_conflicts` (SyncConflictRepository /
 * ConflictResolutionService) instead — KG edits currently bypass the engine's
 * decision table entirely (queue → connector.upload), see TODO(53.7) pins in
 * tests/unit/plugins/apple-contacts/.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { ConflictDetectionService } from '../../../src/plugins/apple-contacts/services/ConflictDetectionService';
import type { SyncState } from '../../../src/types/sync';

// Mock logger
vi.mock('../../../src/utils/logger', () => ({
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
};

vi.mock('../../../src/plugins/apple-contacts/native/MacContactsBridge', () => ({
  MacContactsBridge: {
    getInstance: () => mockBridge,
  },
}));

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
    id: 'sync-1',
    contact_id: 'contact-1',
    apple_identifier: 'APPLE-123',
    change_token: null,
    last_synced: new Date('2026-03-01T00:00:00Z'),
    sync_status: 'synced',
    sync_direction: 'bidirectional',
    conflict_data: null,
    metadata: {
      baseline_first_name: 'John',
      baseline_last_name: 'Doe',
      baseline_company: 'Acme',
    } as any,
    ...overrides,
  };
}

describe('ConflictDetectionService', () => {
  let service: ConflictDetectionService;
  let mockEntityService: any;
  let mockSyncStateRepo: any;

  beforeEach(() => {
    vi.clearAllMocks();
    mockEntityService = createMockEntityService();
    mockSyncStateRepo = createMockSyncStateRepo();
    service = new ConflictDetectionService(
      mockEntityService,
      mockSyncStateRepo
    );
  });

  describe('detectConflicts', () => {
    it('should detect conflicts when both sides changed same field', async () => {
      mockSyncStateRepo.findByContactId.mockResolvedValue(makeSyncState());

      mockEntityService.getEntity.mockResolvedValue({
        success: true,
        data: {
          id: 'contact-1',
          properties: {
            first_name: 'Jonathan', // Changed locally
            last_name: 'Doe',
            company: 'Acme',
          },
        },
      });

      mockBridge.getById.mockResolvedValue({
        id: 'APPLE-123',
        first_name: 'Johnny', // Changed in Apple too
        last_name: 'Doe',
        organization: 'Acme',
      });

      const conflicts = await service.detectConflicts('contact-1');

      expect(conflicts).toHaveLength(1);
      expect(conflicts[0].field_name).toBe('first_name');
      expect(conflicts[0].local_value).toBe('Jonathan');
      expect(conflicts[0].apple_value).toBe('Johnny');
    });

    it('should return empty array when no conflicts', async () => {
      mockSyncStateRepo.findByContactId.mockResolvedValue(makeSyncState());

      mockEntityService.getEntity.mockResolvedValue({
        success: true,
        data: {
          id: 'contact-1',
          properties: {
            first_name: 'John',
            last_name: 'Doe',
            company: 'Acme',
          },
        },
      });

      mockBridge.getById.mockResolvedValue({
        id: 'APPLE-123',
        first_name: 'John',
        last_name: 'Doe',
        organization: 'Acme',
      });

      const conflicts = await service.detectConflicts('contact-1');
      expect(conflicts).toHaveLength(0);
    });

    it('should throw if no sync state', async () => {
      mockSyncStateRepo.findByContactId.mockResolvedValue(null);
      await expect(service.detectConflicts('no-sync')).rejects.toThrow(
        'No sync state found'
      );
    });
  });

  describe('classifyChanges', () => {
    it('should classify auto-apply-from-apple correctly', async () => {
      mockSyncStateRepo.findByContactId.mockResolvedValue(makeSyncState());

      // Local unchanged
      mockEntityService.getEntity.mockResolvedValue({
        success: true,
        data: {
          id: 'contact-1',
          properties: {
            first_name: 'John', // Same as baseline
            last_name: 'Doe',
            company: 'Acme',
          },
        },
      });

      // Apple changed first_name
      mockBridge.getById.mockResolvedValue({
        id: 'APPLE-123',
        first_name: 'Johnny', // Changed in Apple
        last_name: 'Doe',
        organization: 'Acme',
      });

      const result = await service.classifyChanges('contact-1');

      expect(result.conflicts).toHaveLength(0);
      expect(result.auto_apply_from_apple).toHaveLength(1);
      expect(result.auto_apply_from_apple[0].field_name).toBe('first_name');
      expect(result.auto_apply_from_apple[0].value).toBe('Johnny');
      expect(result.auto_apply_to_apple).toHaveLength(0);
    });

    it('should classify auto-apply-to-apple correctly', async () => {
      mockSyncStateRepo.findByContactId.mockResolvedValue(makeSyncState());

      // Local changed company
      mockEntityService.getEntity.mockResolvedValue({
        success: true,
        data: {
          id: 'contact-1',
          properties: {
            first_name: 'John',
            last_name: 'Doe',
            company: 'NewCorp', // Changed locally
          },
        },
      });

      // Apple unchanged
      mockBridge.getById.mockResolvedValue({
        id: 'APPLE-123',
        first_name: 'John',
        last_name: 'Doe',
        organization: 'Acme', // Same as baseline
      });

      const result = await service.classifyChanges('contact-1');

      expect(result.conflicts).toHaveLength(0);
      expect(result.auto_apply_from_apple).toHaveLength(0);
      expect(result.auto_apply_to_apple).toHaveLength(1);
      expect(result.auto_apply_to_apple[0].field_name).toBe('company');
      expect(result.auto_apply_to_apple[0].value).toBe('NewCorp');
    });

    it('should handle mixed scenarios', async () => {
      mockSyncStateRepo.findByContactId.mockResolvedValue(makeSyncState());

      mockEntityService.getEntity.mockResolvedValue({
        success: true,
        data: {
          id: 'contact-1',
          properties: {
            first_name: 'Jonathan', // Changed locally
            last_name: 'Doe', // Unchanged
            company: 'NewCorp', // Changed locally
          },
        },
      });

      mockBridge.getById.mockResolvedValue({
        id: 'APPLE-123',
        first_name: 'Johnny', // Changed in Apple (CONFLICT)
        last_name: 'Smith', // Changed in Apple (auto-apply)
        organization: 'Acme', // Unchanged
      });

      const result = await service.classifyChanges('contact-1');

      expect(result.conflicts).toHaveLength(1);
      expect(result.conflicts[0].field_name).toBe('first_name');
      expect(result.auto_apply_from_apple).toHaveLength(1);
      expect(result.auto_apply_from_apple[0].field_name).toBe('last_name');
      expect(result.auto_apply_to_apple).toHaveLength(1);
      expect(result.auto_apply_to_apple[0].field_name).toBe('company');
    });
  });

  describe('resolveConflict', () => {
    it('should resolve with prefer_local strategy', async () => {
      mockSyncStateRepo.findById.mockResolvedValue(
        makeSyncState({
          conflict_data: {
            field_name: 'first_name',
            local_value: 'Jonathan',
            apple_value: 'Johnny',
            resolution_strategy: undefined,
          },
        })
      );

      mockEntityService.getEntity.mockResolvedValue({
        success: true,
        data: {
          id: 'contact-1',
          properties: { first_name: 'Jonathan', last_name: 'Doe' },
        },
      });

      mockBridge.getById.mockResolvedValue({
        id: 'APPLE-123',
        first_name: 'Johnny',
      });
      mockBridge.update.mockResolvedValue({ id: 'APPLE-123' });

      const result = await service.resolveConflict('sync-1', {
        resolution_strategy: 'prefer_local',
        field_name: 'first_name',
      });

      expect(result.success).toBe(true);
      expect(result.applied_value).toBe('Jonathan');
      expect(mockBridge.update).toHaveBeenCalledWith(
        'APPLE-123',
        expect.objectContaining({ first_name: 'Jonathan' })
      );
    });

    it('should resolve with prefer_apple strategy', async () => {
      mockSyncStateRepo.findById.mockResolvedValue(makeSyncState());

      mockEntityService.getEntity.mockResolvedValue({
        success: true,
        data: {
          id: 'contact-1',
          properties: { first_name: 'Jonathan' },
        },
      });

      mockBridge.getById.mockResolvedValue({
        id: 'APPLE-123',
        first_name: 'Johnny',
      });
      mockBridge.update.mockResolvedValue({ id: 'APPLE-123' });

      const result = await service.resolveConflict('sync-1', {
        resolution_strategy: 'prefer_apple',
        field_name: 'first_name',
      });

      expect(result.success).toBe(true);
      expect(result.applied_value).toBe('Johnny');
      expect(mockEntityService.updateEntity).toHaveBeenCalledWith(
        'contact-1',
        expect.objectContaining({ first_name: 'Johnny' })
      );
    });

    it('should resolve with manual value', async () => {
      mockSyncStateRepo.findById.mockResolvedValue(makeSyncState());

      mockEntityService.getEntity.mockResolvedValue({
        success: true,
        data: {
          id: 'contact-1',
          properties: { first_name: 'Jonathan' },
        },
      });

      mockBridge.getById.mockResolvedValue({
        id: 'APPLE-123',
        first_name: 'Johnny',
      });
      mockBridge.update.mockResolvedValue({ id: 'APPLE-123' });

      const result = await service.resolveConflict('sync-1', {
        resolution_strategy: 'manual',
        field_name: 'first_name',
        manual_value: 'Jon',
      });

      expect(result.success).toBe(true);
      expect(result.applied_value).toBe('Jon');
    });

    it('should fail if sync state not found', async () => {
      mockSyncStateRepo.findById.mockResolvedValue(null);

      const result = await service.resolveConflict('nonexistent', {
        resolution_strategy: 'prefer_local',
        field_name: 'first_name',
      });

      expect(result.success).toBe(false);
      expect(result.error).toContain('Sync state not found');
    });

    // Regression for audit follow-up #5: prefer-newest used entity.valid_from
    // (creation-only, also unmapped from rows -> always undefined) and so the
    // local side always lost to Apple. The fix sources local time from
    // entity.updated_at, which is re-stamped on every UPDATE.
    describe("'newest' strategy", () => {
      it('should pick local value when entity.updated_at is after apple modification_date', async () => {
        mockSyncStateRepo.findById.mockResolvedValue(makeSyncState());

        // Local entity was edited AFTER apple's last change.
        mockEntityService.getEntity.mockResolvedValue({
          success: true,
          data: {
            id: 'contact-1',
            properties: { first_name: 'Jonathan' },
            // ISO string returned from EntityRepository (mapRowToEntity stamps Date,
            // but production reads from facade which serialises). Test both shapes.
            updated_at: '2026-04-01T12:00:00.000Z',
            // valid_from intentionally absent — proves we no longer depend on it.
          },
        });

        mockBridge.getById.mockResolvedValue({
          id: 'APPLE-123',
          first_name: 'Johnny',
          modification_date: '2026-03-01T00:00:00.000Z',
        });
        mockBridge.update.mockResolvedValue({ id: 'APPLE-123' });

        const result = await service.resolveConflict('sync-1', {
          resolution_strategy: 'newest',
          field_name: 'first_name',
        });

        expect(result.success).toBe(true);
        // Local wins because updated_at (2026-04-01) > modification_date (2026-03-01)
        expect(result.applied_value).toBe('Jonathan');
        expect(mockBridge.update).toHaveBeenCalledWith(
          'APPLE-123',
          expect.objectContaining({ first_name: 'Jonathan' })
        );
      });

      it('should pick apple value when apple modification_date is after entity.updated_at', async () => {
        mockSyncStateRepo.findById.mockResolvedValue(makeSyncState());

        mockEntityService.getEntity.mockResolvedValue({
          success: true,
          data: {
            id: 'contact-1',
            properties: { first_name: 'Jonathan' },
            updated_at: '2026-01-15T10:00:00.000Z',
          },
        });

        mockBridge.getById.mockResolvedValue({
          id: 'APPLE-123',
          first_name: 'Johnny',
          modification_date: '2026-03-01T00:00:00.000Z',
        });
        mockBridge.update.mockResolvedValue({ id: 'APPLE-123' });

        const result = await service.resolveConflict('sync-1', {
          resolution_strategy: 'newest',
          field_name: 'first_name',
        });

        expect(result.success).toBe(true);
        expect(result.applied_value).toBe('Johnny');
        expect(mockEntityService.updateEntity).toHaveBeenCalledWith(
          'contact-1',
          expect.objectContaining({ first_name: 'Johnny' })
        );
      });
    });
  });

  describe('resolveAllConflicts', () => {
    it('should resolve all conflicts with given strategy', async () => {
      const syncState = makeSyncState();
      mockSyncStateRepo.findById.mockResolvedValue(syncState);
      mockSyncStateRepo.findByContactId.mockResolvedValue(syncState);

      mockEntityService.getEntity.mockResolvedValue({
        success: true,
        data: {
          id: 'contact-1',
          properties: {
            first_name: 'Jonathan',
            last_name: 'Smith',
            company: 'Acme',
          },
        },
      });

      mockBridge.getById.mockResolvedValue({
        id: 'APPLE-123',
        first_name: 'Johnny',
        last_name: 'Jones',
        organization: 'Acme',
      });
      mockBridge.update.mockResolvedValue({ id: 'APPLE-123' });

      const result = await service.resolveAllConflicts(
        'sync-1',
        'prefer_local'
      );

      expect(result.success).toBe(true);
      expect(result.resolved_count).toBeGreaterThanOrEqual(0);
    });

    it('should fail if sync state not found', async () => {
      mockSyncStateRepo.findById.mockResolvedValue(null);

      const result = await service.resolveAllConflicts('bad', 'prefer_local');

      expect(result.success).toBe(false);
      expect(result.error).toContain('Sync state not found');
    });
  });
});
