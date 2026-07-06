/**
 * MergeOperationsService Unit Tests
 *
 * Tests for selective relation merging during contact merge operations.
 * TDD: Tests written before implementation.
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { MergeOperationsService } from '../../../../../../src/services/kg/workflows/merge/MergeOperationsService';
import type { ServiceResult } from '../../../../../../src/types/services';
import type { Relation } from '../../../../../../src/services/kg/RelationshipService.types';

// Mock relationship service
function createMockRelationshipService() {
  const relations: Relation[] = [];

  return {
    _relations: relations,
    _setRelations: (newRelations: Relation[]) => {
      relations.length = 0;
      relations.push(...newRelations);
    },

    getEntityRelations: vi.fn(
      async (
        entityId: string,
        _direction: 'incoming' | 'outgoing' | 'both'
      ): Promise<ServiceResult<Relation[]>> => {
        const entityRelations = relations.filter(
          (r) =>
            r.from_entity_id === entityId || r.to_entity_id === entityId
        );
        return { success: true, data: entityRelations };
      }
    ),

    relationExists: vi.fn(
      async (
        _from: string,
        _to: string,
        _type: string
      ): Promise<ServiceResult<boolean>> => {
        return { success: true, data: false };
      }
    ),

    createRelation: vi.fn(
      async (options: {
        from: string;
        to: string;
        type: string;
        properties?: Record<string, any>;
      }): Promise<ServiceResult<Relation>> => {
        const newRelation: Relation = {
          id: `rel-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
          from_entity_id: options.from,
          to_entity_id: options.to,
          relation_type: options.type,
          properties: options.properties,
          is_current: true,
        };
        return { success: true, data: newRelation };
      }
    ),

    deleteRelation: vi.fn(async (_id: string): Promise<ServiceResult<void>> => {
      return { success: true, data: undefined };
    }),

    updateRelation: vi.fn(
      async (
        id: string,
        updates: Partial<Relation>
      ): Promise<ServiceResult<Relation>> => {
        const relation = relations.find((r) => r.id === id);
        if (relation) {
          Object.assign(relation, updates);
        }
        return { success: true, data: relation || null };
      }
    ),
  };
}

describe('MergeOperationsService', () => {
  let service: MergeOperationsService;
  let mockRelationshipService: ReturnType<typeof createMockRelationshipService>;

  beforeEach(() => {
    mockRelationshipService = createMockRelationshipService();
    service = new MergeOperationsService(mockRelationshipService);
  });

  describe('mergeRelationsSelectively', () => {
    const representativeId = 'contact-rep';
    const duplicateId1 = 'contact-dup1';
    const duplicateId2 = 'contact-dup2';

    it('should re-link selected emails from duplicate to representative', async () => {
      // Setup: duplicate has an email that is selected
      const emailEntityId = 'email-1';
      mockRelationshipService._setRelations([
        {
          id: 'rel-1',
          from_entity_id: duplicateId1,
          to_entity_id: emailEntityId,
          relation_type: 'has_email',
          properties: { value: 'john@example.com', type: 'work' },
          is_current: true,
        },
      ]);

      const result = await service.mergeRelationsSelectively(
        representativeId,
        [duplicateId1],
        [emailEntityId], // selected email
        [] // no phones selected
      );

      expect(result.data).toBeDefined();
      expect(result.data!.transferred_email_ids).toContain(emailEntityId);
      expect(result.data!.transferred_count).toBe(1);

      // Verify createRelation was called with representative as from_entity
      expect(mockRelationshipService.createRelation).toHaveBeenCalledWith(
        expect.objectContaining({
          from: representativeId,
          to: emailEntityId,
          type: 'has_email',
        })
      );
    });

    it('should re-link selected phones from duplicate to representative', async () => {
      const phoneEntityId = 'phone-1';
      mockRelationshipService._setRelations([
        {
          id: 'rel-2',
          from_entity_id: duplicateId1,
          to_entity_id: phoneEntityId,
          relation_type: 'has_phone',
          properties: { value: '+1234567890', type: 'mobile' },
          is_current: true,
        },
      ]);

      const result = await service.mergeRelationsSelectively(
        representativeId,
        [duplicateId1],
        [], // no emails selected
        [phoneEntityId] // selected phone
      );

      expect(result.data).toBeDefined();
      expect(result.data!.transferred_phone_ids).toContain(phoneEntityId);
      expect(result.data!.transferred_count).toBe(1);

      expect(mockRelationshipService.createRelation).toHaveBeenCalledWith(
        expect.objectContaining({
          from: representativeId,
          to: phoneEntityId,
          type: 'has_phone',
        })
      );
    });

    it('should delete non-selected emails (sets is_current = 0)', async () => {
      const selectedEmailId = 'email-selected';
      const nonSelectedEmailId = 'email-not-selected';

      mockRelationshipService._setRelations([
        {
          id: 'rel-selected',
          from_entity_id: duplicateId1,
          to_entity_id: selectedEmailId,
          relation_type: 'has_email',
          properties: { value: 'selected@example.com' },
          is_current: true,
        },
        {
          id: 'rel-not-selected',
          from_entity_id: duplicateId1,
          to_entity_id: nonSelectedEmailId,
          relation_type: 'has_email',
          properties: { value: 'notselected@example.com' },
          is_current: true,
        },
      ]);

      const result = await service.mergeRelationsSelectively(
        representativeId,
        [duplicateId1],
        [selectedEmailId], // only selected email
        []
      );

      expect(result.data).toBeDefined();
      expect(result.data!.deleted_email_ids).toContain(nonSelectedEmailId);
      expect(result.data!.deleted_count).toBe(1);
      expect(result.data!.transferred_count).toBe(1);
    });

    it('should delete non-selected phones (sets is_current = 0)', async () => {
      const selectedPhoneId = 'phone-selected';
      const nonSelectedPhoneId = 'phone-not-selected';

      mockRelationshipService._setRelations([
        {
          id: 'rel-phone-selected',
          from_entity_id: duplicateId1,
          to_entity_id: selectedPhoneId,
          relation_type: 'has_phone',
          properties: { value: '+1111111111' },
          is_current: true,
        },
        {
          id: 'rel-phone-not-selected',
          from_entity_id: duplicateId1,
          to_entity_id: nonSelectedPhoneId,
          relation_type: 'has_phone',
          properties: { value: '+2222222222' },
          is_current: true,
        },
      ]);

      const result = await service.mergeRelationsSelectively(
        representativeId,
        [duplicateId1],
        [],
        [selectedPhoneId] // only selected phone
      );

      expect(result.data).toBeDefined();
      expect(result.data!.deleted_phone_ids).toContain(nonSelectedPhoneId);
      expect(result.data!.deleted_count).toBe(1);
    });

    it('should preserve emails already on representative', async () => {
      const repEmailId = 'email-rep';
      const dupEmailId = 'email-dup';

      mockRelationshipService._setRelations([
        // Representative's email (should be preserved without re-creation)
        {
          id: 'rel-rep-email',
          from_entity_id: representativeId,
          to_entity_id: repEmailId,
          relation_type: 'has_email',
          properties: { value: 'rep@example.com' },
          is_current: true,
        },
        // Duplicate's email (should be transferred)
        {
          id: 'rel-dup-email',
          from_entity_id: duplicateId1,
          to_entity_id: dupEmailId,
          relation_type: 'has_email',
          properties: { value: 'dup@example.com' },
          is_current: true,
        },
      ]);

      const result = await service.mergeRelationsSelectively(
        representativeId,
        [duplicateId1],
        [repEmailId, dupEmailId], // both selected
        []
      );

      expect(result.data).toBeDefined();
      // Only duplicate's email should be transferred (rep's email already exists)
      expect(result.data!.transferred_email_ids).toContain(dupEmailId);
      // Rep's email should NOT be in transferred list (already on representative)
      expect(result.data!.transferred_email_ids).not.toContain(repEmailId);
    });

    it('should handle empty selection arrays', async () => {
      mockRelationshipService._setRelations([
        {
          id: 'rel-email',
          from_entity_id: duplicateId1,
          to_entity_id: 'email-1',
          relation_type: 'has_email',
          properties: { value: 'test@example.com' },
          is_current: true,
        },
        {
          id: 'rel-phone',
          from_entity_id: duplicateId1,
          to_entity_id: 'phone-1',
          relation_type: 'has_phone',
          properties: { value: '+1234567890' },
          is_current: true,
        },
      ]);

      const result = await service.mergeRelationsSelectively(
        representativeId,
        [duplicateId1],
        [], // no emails selected
        [] // no phones selected
      );

      expect(result.data).toBeDefined();
      // All emails and phones should be deleted
      expect(result.data!.deleted_email_ids).toContain('email-1');
      expect(result.data!.deleted_phone_ids).toContain('phone-1');
      expect(result.data!.deleted_count).toBe(2);
      expect(result.data!.transferred_count).toBe(0);
    });

    it('should return counts of transferred and deleted relations', async () => {
      mockRelationshipService._setRelations([
        // From duplicate 1
        {
          id: 'rel-1',
          from_entity_id: duplicateId1,
          to_entity_id: 'email-1',
          relation_type: 'has_email',
          properties: { value: 'dup1-1@example.com' },
          is_current: true,
        },
        {
          id: 'rel-2',
          from_entity_id: duplicateId1,
          to_entity_id: 'email-2',
          relation_type: 'has_email',
          properties: { value: 'dup1-2@example.com' },
          is_current: true,
        },
        // From duplicate 2
        {
          id: 'rel-3',
          from_entity_id: duplicateId2,
          to_entity_id: 'phone-1',
          relation_type: 'has_phone',
          properties: { value: '+1111111111' },
          is_current: true,
        },
        {
          id: 'rel-4',
          from_entity_id: duplicateId2,
          to_entity_id: 'phone-2',
          relation_type: 'has_phone',
          properties: { value: '+2222222222' },
          is_current: true,
        },
      ]);

      const result = await service.mergeRelationsSelectively(
        representativeId,
        [duplicateId1, duplicateId2],
        ['email-1'], // Select 1 of 2 emails
        ['phone-1'] // Select 1 of 2 phones
      );

      expect(result.data).toBeDefined();
      expect(result.data!.transferred_count).toBe(2); // 1 email + 1 phone transferred
      expect(result.data!.deleted_count).toBe(2); // 1 email + 1 phone deleted

      expect(result.data!.transferred_email_ids).toEqual(['email-1']);
      expect(result.data!.transferred_phone_ids).toEqual(['phone-1']);
      expect(result.data!.deleted_email_ids).toEqual(['email-2']);
      expect(result.data!.deleted_phone_ids).toEqual(['phone-2']);
    });

    it('should handle multiple duplicates', async () => {
      mockRelationshipService._setRelations([
        {
          id: 'rel-1',
          from_entity_id: duplicateId1,
          to_entity_id: 'email-dup1',
          relation_type: 'has_email',
          properties: { value: 'dup1@example.com' },
          is_current: true,
        },
        {
          id: 'rel-2',
          from_entity_id: duplicateId2,
          to_entity_id: 'email-dup2',
          relation_type: 'has_email',
          properties: { value: 'dup2@example.com' },
          is_current: true,
        },
      ]);

      const result = await service.mergeRelationsSelectively(
        representativeId,
        [duplicateId1, duplicateId2], // Multiple duplicates
        ['email-dup1', 'email-dup2'], // Select both emails
        []
      );

      expect(result.data).toBeDefined();
      expect(result.data!.transferred_count).toBe(2);
      expect(result.data!.transferred_email_ids).toContain('email-dup1');
      expect(result.data!.transferred_email_ids).toContain('email-dup2');
    });
  });

  describe('failure paths (merge atomicity)', () => {
    const representativeId = 'contact-rep';
    const duplicateId = 'contact-dup1';
    const emailRelation = {
      id: 'rel-1',
      from_entity_id: duplicateId,
      to_entity_id: 'email-1',
      relation_type: 'has_email',
      properties: { value: 'john@example.com' },
      is_current: true,
    };

    it('does not delete the original relation when re-create fails (selective merge)', async () => {
      mockRelationshipService._setRelations([emailRelation]);
      mockRelationshipService.createRelation.mockResolvedValueOnce({
        success: false,
        error: 'insert failed',
      });

      await expect(
        service.mergeRelationsSelectively(
          representativeId,
          [duplicateId],
          ['email-1'],
          []
        )
      ).rejects.toThrow(/Failed to transfer relation rel-1/);

      expect(mockRelationshipService.deleteRelation).not.toHaveBeenCalled();
    });

    it('propagates a failed delete of the original relation (selective merge)', async () => {
      mockRelationshipService._setRelations([emailRelation]);
      mockRelationshipService.deleteRelation.mockResolvedValueOnce({
        success: false,
        error: 'delete failed',
      });

      await expect(
        service.mergeRelationsSelectively(
          representativeId,
          [duplicateId],
          ['email-1'],
          []
        )
      ).rejects.toThrow(/Failed to delete original relation rel-1/);
    });

    it('does not delete the original relation when re-create fails (transferEntityRelations)', async () => {
      mockRelationshipService._setRelations([emailRelation]);
      mockRelationshipService.createRelation.mockResolvedValueOnce({
        success: false,
        error: 'insert failed',
      });

      await expect(
        service.transferEntityRelations(duplicateId, representativeId)
      ).rejects.toThrow(/Failed to transfer relation rel-1/);

      expect(mockRelationshipService.deleteRelation).not.toHaveBeenCalled();
    });

    it('propagates a failed delete of an unselected relation', async () => {
      mockRelationshipService._setRelations([emailRelation]);
      mockRelationshipService.deleteRelation.mockResolvedValueOnce({
        success: false,
        error: 'delete failed',
      });

      await expect(
        service.mergeRelationsSelectively(
          representativeId,
          [duplicateId],
          [], // email NOT selected -> delete path
          []
        )
      ).rejects.toThrow(/Failed to delete unselected relation rel-1/);
    });
  });
});
