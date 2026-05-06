// @vitest-environment node
// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  MacContactsChangeService,
  ChangeServiceDependencies,
} from '../../../../src/plugins/apple-contacts/services/MacContactsChangeService';
import type { DetectedChange } from '../../../../src/types/sync';

const mockLogger = vi.hoisted(() => ({
  info: vi.fn(),
  error: vi.fn(),
  warn: vi.fn(),
  debug: vi.fn(),
}));

vi.mock('../../../../src/utils/logger', () => ({
  logger: mockLogger,
}));

describe('MacContactsChangeService', () => {
  let service: MacContactsChangeService;
  let deps: ChangeServiceDependencies;

  const createPendingChange = (
    overrides: Partial<DetectedChange> = {}
  ): DetectedChange => ({
    id: 'change-1',
    sync_state_id: 'sync-1',
    contact_id: 'entity-1',
    contact_name: 'John Doe',
    change_type: 'field_update',
    field_diffs: [
      {
        field_name: 'family_name',
        old_value: 'Doe',
        new_value: 'Smith',
        is_company_change: false,
      },
    ],
    status: 'pending',
    detected_at: new Date().toISOString(),
    ...overrides,
  });

  beforeEach(() => {
    vi.clearAllMocks();

    deps = {
      changeDetector: {
        detectChanges: vi.fn().mockResolvedValue({ total: 0, changes: [] }),
        computeContactHash: vi.fn(),
        buildContactSnapshot: vi.fn(),
        buildFieldDiff: vi.fn(),
      } as any,
      changeQueueRepo: {
        save: vi.fn(),
        findById: vi.fn().mockResolvedValue(null),
        findPending: vi.fn().mockResolvedValue([]),
        findByContactId: vi.fn().mockResolvedValue([]),
        updateStatus: vi.fn(),
        getStats: vi.fn().mockResolvedValue({
          pending: 0,
          accepted: 0,
          ignored: 0,
          applied: 0,
        }),
        deleteByContactId: vi.fn(),
      } as any,
      syncStateRepo: {
        findById: vi.fn().mockResolvedValue(null),
        findByAppleId: vi.fn().mockResolvedValue(null),
        updateStatus: vi.fn(),
      } as any,
      entityService: {
        getById: vi.fn().mockResolvedValue({
          success: true,
          data: {
            id: 'entity-1',
            properties: { first_name: 'John', last_name: 'Doe' },
          },
        }),
        updateEntity: vi.fn().mockResolvedValue({ id: 'entity-1' }),
        createEntity: vi.fn().mockResolvedValue({ id: 'company-new' }),
        findByName: vi.fn().mockResolvedValue(null),
        deleteEntity: vi.fn().mockResolvedValue({ success: true }),
      },
      relationshipService: {
        getRelations: vi.fn().mockResolvedValue([]),
        updateRelation: vi.fn(),
        endRelation: vi.fn().mockResolvedValue({ success: true }),
        createRelation: vi.fn().mockImplementation((options) => {
          if (typeof options === 'string') {
            throw new Error(
              'createRelation expects CreateRelationOptions object, not positional args'
            );
          }
          return Promise.resolve({ success: true });
        }),
      },
      auditLogService: {
        logEvent: vi.fn().mockResolvedValue({ success: true }),
      },
    };

    service = new MacContactsChangeService(deps);
  });

  describe('detectChanges', () => {
    it('should delegate to changeDetector and return result', async () => {
      const mockResult = { total: 2, changes: [createPendingChange()] };
      (deps.changeDetector.detectChanges as any).mockResolvedValue(mockResult);

      const result = await service.detectChanges();

      expect(result.success).toBe(true);
      expect(result.data).toEqual(mockResult);
    });

    it('should return error on failure', async () => {
      (deps.changeDetector.detectChanges as any).mockRejectedValue(
        new Error('Bridge failed')
      );

      const result = await service.detectChanges();

      expect(result.success).toBe(false);
      expect(result.error).toContain('Bridge failed');
    });
  });

  describe('getDetectedChanges', () => {
    it('should return pending changes from queue', async () => {
      const changes = [createPendingChange()];
      (deps.changeQueueRepo.findPending as any).mockResolvedValue(changes);

      const result = await service.getDetectedChanges();

      expect(result.success).toBe(true);
      expect(result.data).toEqual(changes);
    });
  });

  describe('acceptChange', () => {
    it('should apply field changes and update status', async () => {
      const change = createPendingChange();
      (deps.changeQueueRepo.findById as any).mockResolvedValue(change);

      const result = await service.acceptChange('change-1');

      expect(result.success).toBe(true);
      expect(deps.entityService.updateEntity).toHaveBeenCalledWith(
        'entity-1',
        expect.objectContaining({ family_name: 'Smith' })
      );
      expect(deps.changeQueueRepo.updateStatus).toHaveBeenCalledWith(
        'change-1',
        'applied'
      );
    });

    it('should apply company changes with employment history', async () => {
      const change = createPendingChange({
        change_type: 'company_change',
        field_diffs: [
          {
            field_name: 'organization_name',
            old_value: 'Old Corp',
            new_value: 'New Corp',
            is_company_change: true,
          },
        ],
      });
      (deps.changeQueueRepo.findById as any).mockResolvedValue(change);
      (deps.relationshipService.getRelations as any).mockResolvedValue([
        { id: 'rel-old', is_current: true },
      ]);

      const result = await service.acceptChange('change-1');

      expect(result.success).toBe(true);
      // Old relationship ended via the canonical endRelation primitive
      // (atomic valid_to + is_current=0). updateRelation was previously used
      // here but silently dropped is_current and folded end_date into the
      // properties JSON — see BUG 2 in .scratch/apple-validity-audit.md.
      expect(deps.relationshipService.endRelation).toHaveBeenCalledWith(
        'rel-old',
        expect.any(String)
      );
      expect(deps.relationshipService.updateRelation).not.toHaveBeenCalled();
      // New company created
      expect(deps.entityService.createEntity).toHaveBeenCalledWith('Company', {
        name: 'New Corp',
      });
      // New relationship created
      expect(deps.relationshipService.createRelation).toHaveBeenCalledWith(
        expect.objectContaining({
          from: 'entity-1',
          to: 'company-new',
          type: 'works_at',
          properties: expect.objectContaining({ is_current: true }),
        })
      );
    });

    it('should use existing company if found', async () => {
      const change = createPendingChange({
        change_type: 'company_change',
        field_diffs: [
          {
            field_name: 'organization_name',
            old_value: 'Old Corp',
            new_value: 'Existing Corp',
            is_company_change: true,
          },
        ],
      });
      (deps.changeQueueRepo.findById as any).mockResolvedValue(change);
      (deps.entityService.findByName as any).mockResolvedValue({
        id: 'company-existing',
      });

      await service.acceptChange('change-1');

      expect(deps.entityService.createEntity).not.toHaveBeenCalled();
      expect(deps.relationshipService.createRelation).toHaveBeenCalledWith(
        expect.objectContaining({
          from: 'entity-1',
          to: 'company-existing',
          type: 'works_at',
          properties: expect.any(Object),
        })
      );
    });

    it('should log audit event on accept', async () => {
      const change = createPendingChange();
      (deps.changeQueueRepo.findById as any).mockResolvedValue(change);

      await service.acceptChange('change-1');

      expect(deps.auditLogService!.logEvent).toHaveBeenCalledWith(
        'sync',
        expect.stringContaining('John Doe'),
        expect.objectContaining({ integration: 'apple_contacts' })
      );
    });

    it('should return error for non-existent change', async () => {
      (deps.changeQueueRepo.findById as any).mockResolvedValue(null);

      const result = await service.acceptChange('nonexistent');

      expect(result.success).toBe(false);
      expect(result.error).toContain('not found');
    });

    // BUG 1 regression — see .scratch/apple-validity-audit.md.
    // Previously called updateEntity({ is_current: 0, valid_to }) which was a
    // silent no-op (those fields are not in EntityRepository.update()'s
    // allowlist; they got folded into the entity's properties JSON instead).
    it('should soft-delete entity via deleteEntity for "deleted" change_type', async () => {
      const change = createPendingChange({
        change_type: 'deleted',
        field_diffs: [],
      });
      (deps.changeQueueRepo.findById as any).mockResolvedValue(change);

      const result = await service.acceptChange('change-1');

      expect(result.success).toBe(true);
      expect(deps.entityService.deleteEntity).toHaveBeenCalledWith('entity-1');
      expect(deps.entityService.updateEntity).not.toHaveBeenCalled();
    });

    // BUG 2 regression — see .scratch/apple-validity-audit.md.
    // applyCompanyChange must close the old works_at via endRelation, never
    // updateRelation (which silently drops is_current and folds extras into
    // the properties JSON, leaving the relation visibly active).
    it('should end old works_at via endRelation, never updateRelation', async () => {
      const change = createPendingChange({
        change_type: 'company_change',
        field_diffs: [
          {
            field_name: 'organization_name',
            old_value: 'Old Corp',
            new_value: 'New Corp',
            is_company_change: true,
          },
        ],
      });
      (deps.changeQueueRepo.findById as any).mockResolvedValue(change);
      (deps.relationshipService.getRelations as any).mockResolvedValue([
        { id: 'rel-a', is_current: true },
        { id: 'rel-b', is_current: true },
      ]);

      const result = await service.acceptChange('change-1');

      expect(result.success).toBe(true);
      expect(deps.relationshipService.endRelation).toHaveBeenCalledTimes(2);
      expect(deps.relationshipService.endRelation).toHaveBeenCalledWith(
        'rel-a',
        expect.any(String)
      );
      expect(deps.relationshipService.endRelation).toHaveBeenCalledWith(
        'rel-b',
        expect.any(String)
      );
      expect(deps.relationshipService.updateRelation).not.toHaveBeenCalled();
    });
  });

  describe('ignoreChange', () => {
    it('should mark change as ignored', async () => {
      const result = await service.ignoreChange('change-1');

      expect(result.success).toBe(true);
      expect(deps.changeQueueRepo.updateStatus).toHaveBeenCalledWith(
        'change-1',
        'ignored'
      );
    });
  });

  describe('acceptAllChanges', () => {
    it('should accept all pending changes for a contact', async () => {
      const changes = [
        createPendingChange({ id: 'c1' }),
        createPendingChange({ id: 'c2' }),
        createPendingChange({
          id: 'c3',
          status: 'ignored',
        }),
      ];
      (deps.changeQueueRepo.findByContactId as any).mockResolvedValue(changes);
      // findById is called per acceptChange
      (deps.changeQueueRepo.findById as any)
        .mockResolvedValueOnce(changes[0])
        .mockResolvedValueOnce(changes[1]);

      const result = await service.acceptAllChanges('entity-1');

      expect(result.success).toBe(true);
      // Only pending changes accepted (2 out of 3)
      expect(deps.changeQueueRepo.updateStatus).toHaveBeenCalledTimes(2);
    });
  });

  describe('getChangeStats', () => {
    it('should return stats from repository', async () => {
      const stats = { pending: 3, accepted: 1, ignored: 2, applied: 5 };
      (deps.changeQueueRepo.getStats as any).mockResolvedValue(stats);

      const result = await service.getChangeStats();

      expect(result.success).toBe(true);
      expect(result.data).toEqual(stats);
    });
  });
});
