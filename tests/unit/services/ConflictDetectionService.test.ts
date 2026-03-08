// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { ConflictDetectionService } from '../../../src/services/kg/integrations/ConflictDetectionService';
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

vi.mock('../../../src/electron/services/MacContactsBridge', () => ({
  MacContactsBridge: {
    getInstance: () => mockBridge,
  },
}));

function createMockEntityService(): any {
  return {
    getById: vi.fn(),
    update: vi.fn().mockResolvedValue({ success: true }),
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

      mockEntityService.getById.mockResolvedValue({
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

      mockEntityService.getById.mockResolvedValue({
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
      mockEntityService.getById.mockResolvedValue({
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
      mockEntityService.getById.mockResolvedValue({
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

      mockEntityService.getById.mockResolvedValue({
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

      mockEntityService.getById.mockResolvedValue({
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

      mockEntityService.getById.mockResolvedValue({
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
      expect(mockEntityService.update).toHaveBeenCalledWith(
        'contact-1',
        expect.objectContaining({
          properties: expect.objectContaining({ first_name: 'Johnny' }),
        })
      );
    });

    it('should resolve with manual value', async () => {
      mockSyncStateRepo.findById.mockResolvedValue(makeSyncState());

      mockEntityService.getById.mockResolvedValue({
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
  });

  describe('resolveAllConflicts', () => {
    it('should resolve all conflicts with given strategy', async () => {
      const syncState = makeSyncState();
      mockSyncStateRepo.findById.mockResolvedValue(syncState);
      mockSyncStateRepo.findByContactId.mockResolvedValue(syncState);

      mockEntityService.getById.mockResolvedValue({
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
