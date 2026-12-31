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
import type { Entity } from '../../../../../../src/services/kg/EntityService.types';

// Mock relationship service
function createMockRelationshipService() {
  const relations: Relation[] = [];

  return {
    _relations: relations,
    _setRelations: (newRelations: Relation[]) => {
      relations.length = 0;
      relations.push(...newRelations);
    },

    // Honours `direction` the way RelationQueryRepository.getEntityRelationsByDirection
    // does. An earlier version ignored it and returned both sides for every
    // call, which let a caller ask for 'outgoing' and still be handed incoming
    // edges — a divergence from production these tests could never catch.
    getEntityRelations: vi.fn(
      async (
        entityId: string,
        direction: 'incoming' | 'outgoing' | 'both'
      ): Promise<ServiceResult<Relation[]>> => {
        const matchesDirection = (r: Relation): boolean => {
          if (direction === 'outgoing') return r.from_entity_id === entityId;
          if (direction === 'incoming') return r.to_entity_id === entityId;
          return r.from_entity_id === entityId || r.to_entity_id === entityId;
        };
        const entityRelations = relations.filter(
          (r) => r.is_current !== false && matchesDirection(r)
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

    // DW-1317: the selection covers the representative's own methods too.
    it("drops the representative's own unselected email, phone and meeting id, and keeps its selected ones", async () => {
      mockRelationshipService._setRelations([
        {
          id: 'rel-rep-old-email',
          from_entity_id: representativeId,
          to_entity_id: 'email-old',
          relation_type: 'has_email',
          properties: {},
          is_current: true,
        },
        {
          id: 'rel-rep-kept-email',
          from_entity_id: representativeId,
          to_entity_id: 'email-kept',
          relation_type: 'has_email',
          properties: {},
          is_current: true,
        },
        {
          id: 'rel-rep-phone',
          from_entity_id: representativeId,
          to_entity_id: 'phone-old',
          relation_type: 'has_phone',
          properties: {},
          is_current: true,
        },
        {
          id: 'rel-rep-meeting',
          from_entity_id: representativeId,
          to_entity_id: 'meeting-old',
          relation_type: 'has_meeting_id',
          properties: {},
          is_current: true,
        },
        {
          id: 'rel-rep-company',
          from_entity_id: representativeId,
          to_entity_id: 'company-1',
          relation_type: 'works_at',
          properties: {},
          is_current: true,
        },
      ]);

      const result = await service.mergeRelationsSelectively(
        representativeId,
        [duplicateId1],
        ['email-kept'],
        [],
        []
      );

      expect(result.data!.deleted_email_ids).toEqual(['email-old']);
      expect(result.data!.deleted_phone_ids).toEqual(['phone-old']);
      expect(result.data!.deleted_meeting_ids).toEqual(['meeting-old']);
      expect(result.data!.deleted_count).toBe(3);
      const deleted = mockRelationshipService.deleteRelation.mock.calls.map(
        (call: unknown[]) => call[0]
      );
      expect(deleted).toEqual(
        expect.arrayContaining([
          'rel-rep-old-email',
          'rel-rep-phone',
          'rel-rep-meeting',
        ])
      );
      expect(deleted).not.toContain('rel-rep-kept-email');
      expect(deleted).not.toContain('rel-rep-company');
    });

    it("keeps the representative's meeting ids when the caller sends no meeting selection", async () => {
      mockRelationshipService._setRelations([
        {
          id: 'rel-rep-meeting',
          from_entity_id: representativeId,
          to_entity_id: 'meeting-rep',
          relation_type: 'has_meeting_id',
          properties: {},
          is_current: true,
        },
        {
          id: 'rel-rep-email',
          from_entity_id: representativeId,
          to_entity_id: 'email-rep',
          relation_type: 'has_email',
          properties: {},
          is_current: true,
        },
      ]);

      const result = await service.mergeRelationsSelectively(
        representativeId,
        [duplicateId1],
        [],
        []
      );

      expect(result.data!.deleted_meeting_ids).toEqual([]);
      expect(result.data!.deleted_email_ids).toEqual(['email-rep']);
    });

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

    it('should re-link selected meeting IDs from duplicate to representative', async () => {
      const meetingEntityId = 'meeting-1';
      mockRelationshipService._setRelations([
        {
          id: 'rel-meeting',
          from_entity_id: duplicateId1,
          to_entity_id: meetingEntityId,
          relation_type: 'has_meeting_id',
          properties: { value: 'zoom-abc', platform: 'zoom' },
          is_current: true,
        },
      ]);

      const result = await service.mergeRelationsSelectively(
        representativeId,
        [duplicateId1],
        [],
        [],
        [meetingEntityId]
      );

      expect(result.data).toBeDefined();
      expect(result.data!.transferred_meeting_ids).toContain(meetingEntityId);
      expect(result.data!.transferred_count).toBe(1);
      expect(mockRelationshipService.createRelation).toHaveBeenCalledWith(
        expect.objectContaining({
          from: representativeId,
          to: meetingEntityId,
          type: 'has_meeting_id',
        })
      );
    });

    it('should delete non-selected meeting IDs (sets is_current = 0)', async () => {
      const selectedMeetingId = 'meeting-selected';
      const nonSelectedMeetingId = 'meeting-not-selected';

      mockRelationshipService._setRelations([
        {
          id: 'rel-meeting-selected',
          from_entity_id: duplicateId1,
          to_entity_id: selectedMeetingId,
          relation_type: 'has_meeting_id',
          properties: { value: 'zoom-keep' },
          is_current: true,
        },
        {
          id: 'rel-meeting-not-selected',
          from_entity_id: duplicateId1,
          to_entity_id: nonSelectedMeetingId,
          relation_type: 'has_meeting_id',
          properties: { value: 'zoom-drop' },
          is_current: true,
        },
      ]);

      const result = await service.mergeRelationsSelectively(
        representativeId,
        [duplicateId1],
        [],
        [],
        [selectedMeetingId]
      );

      expect(result.data).toBeDefined();
      expect(result.data!.deleted_meeting_ids).toContain(nonSelectedMeetingId);
      expect(result.data!.transferred_meeting_ids).toContain(selectedMeetingId);
      expect(result.data!.deleted_count).toBe(1);
      expect(result.data!.transferred_count).toBe(1);
    });

    it('should preserve meeting IDs already on representative', async () => {
      const repMeetingId = 'meeting-rep';
      const dupMeetingId = 'meeting-dup';

      mockRelationshipService._setRelations([
        {
          id: 'rel-rep-meeting',
          from_entity_id: representativeId,
          to_entity_id: repMeetingId,
          relation_type: 'has_meeting_id',
          properties: { value: 'zoom-rep' },
          is_current: true,
        },
        {
          id: 'rel-dup-meeting',
          from_entity_id: duplicateId1,
          to_entity_id: dupMeetingId,
          relation_type: 'has_meeting_id',
          properties: { value: 'zoom-dup' },
          is_current: true,
        },
      ]);

      const result = await service.mergeRelationsSelectively(
        representativeId,
        [duplicateId1],
        [],
        [],
        [repMeetingId, dupMeetingId]
      );

      expect(result.data).toBeDefined();
      expect(result.data!.transferred_meeting_ids).toContain(dupMeetingId);
      expect(result.data!.transferred_meeting_ids).not.toContain(repMeetingId);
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

    it('fails the merge when existing representative relations cannot be loaded', async () => {
      mockRelationshipService.getEntityRelations.mockResolvedValueOnce({
        success: false,
        error: 'db locked',
      });

      await expect(
        service.mergeRelationsSelectively(
          representativeId,
          [duplicateId],
          ['email-1'],
          []
        )
      ).rejects.toThrow(/Failed to load existing relations of contact-rep/);
    });

    it('fails the merge when duplicate relations cannot be loaded', async () => {
      mockRelationshipService.getEntityRelations
        .mockResolvedValueOnce({ success: true, data: [] })
        .mockResolvedValueOnce({ success: false, error: 'db locked' });

      await expect(
        service.mergeRelationsSelectively(
          representativeId,
          [duplicateId],
          ['email-1'],
          []
        )
      ).rejects.toThrow(/Failed to load relations of contact-dup1/);
    });
  });

  describe('mergeRelationsSelectively remaining relations', () => {
    it('transfers notes and employment that field selection does not list', async () => {
      mockRelationshipService._setRelations([
        {
          id: 'rel-note',
          from_entity_id: 'contact-dup',
          to_entity_id: 'note-1',
          relation_type: 'has_note',
          properties: {},
          is_current: true,
        },
        {
          id: 'rel-job',
          from_entity_id: 'contact-dup',
          to_entity_id: 'company-acme',
          relation_type: 'works_at',
          properties: { title: 'Engineer', is_current: true },
          is_current: true,
        },
        {
          id: 'rel-email',
          from_entity_id: 'contact-dup',
          to_entity_id: 'email-1',
          relation_type: 'has_email',
          properties: { value: 'ada@example.com' },
          is_current: true,
        },
      ]);

      const result = await service.mergeRelationsSelectively(
        'contact-rep',
        ['contact-dup'],
        ['email-1'],
        []
      );

      expect(result.success).toBe(true);
      expect(mockRelationshipService.createRelation).toHaveBeenCalledWith(
        expect.objectContaining({
          from: 'contact-rep',
          to: 'note-1',
          type: 'has_note',
        })
      );
      expect(mockRelationshipService.createRelation).toHaveBeenCalledWith(
        expect.objectContaining({
          from: 'contact-rep',
          to: 'company-acme',
          type: 'works_at',
        })
      );
      const emailCreates =
        mockRelationshipService.createRelation.mock.calls.filter(
          (call: [{ type?: string }]) => call[0]?.type === 'has_email'
        );
      expect(emailCreates).toHaveLength(1);
      expect(mockRelationshipService.deleteRelation).toHaveBeenCalledWith(
        'rel-note'
      );
      expect(mockRelationshipService.deleteRelation).toHaveBeenCalledWith(
        'rel-job'
      );
    });
  });

  describe('transferEntityRelations same-edge property fill', () => {
    const representativeId = 'contact-rep';
    const duplicateId = 'contact-dup';
    const companyId = 'company-acme';

    beforeEach(() => {
      mockRelationshipService.relationExists.mockImplementation(
        async (from: string, to: string, type: string) => ({
          success: true,
          data:
            from === representativeId &&
            to === companyId &&
            type === 'works_at',
        })
      );
    });

    it('fills empty works_at title and is_current onto the surviving edge', async () => {
      mockRelationshipService._setRelations([
        {
          id: 'rel-rep-job',
          from_entity_id: representativeId,
          to_entity_id: companyId,
          relation_type: 'works_at',
          properties: {},
          is_current: true,
        },
        {
          id: 'rel-dup-job',
          from_entity_id: duplicateId,
          to_entity_id: companyId,
          relation_type: 'works_at',
          properties: { title: 'Senior Engineer', is_current: true },
          is_current: true,
        },
      ]);

      const transferred = await service.transferEntityRelations(
        duplicateId,
        representativeId
      );

      expect(transferred).toBe(0);
      expect(mockRelationshipService.createRelation).not.toHaveBeenCalled();
      expect(mockRelationshipService.updateRelation).toHaveBeenCalledWith(
        'rel-rep-job',
        { properties: { title: 'Senior Engineer', is_current: true } }
      );
      expect(mockRelationshipService.deleteRelation).toHaveBeenCalledWith(
        'rel-dup-job'
      );
    });

    it('promotes is_current without overwriting a surviving title', async () => {
      mockRelationshipService._setRelations([
        {
          id: 'rel-rep-job',
          from_entity_id: representativeId,
          to_entity_id: companyId,
          relation_type: 'works_at',
          properties: { title: 'Engineer' },
          is_current: true,
        },
        {
          id: 'rel-dup-job',
          from_entity_id: duplicateId,
          to_entity_id: companyId,
          relation_type: 'works_at',
          properties: { title: 'Senior Engineer', is_current: true },
          is_current: true,
        },
      ]);

      await service.transferEntityRelations(duplicateId, representativeId);

      expect(mockRelationshipService.updateRelation).toHaveBeenCalledWith(
        'rel-rep-job',
        { properties: { title: 'Engineer', is_current: true } }
      );
    });

    it('does not overwrite a non-empty surviving title when is_current is already set', async () => {
      mockRelationshipService._setRelations([
        {
          id: 'rel-rep-job',
          from_entity_id: representativeId,
          to_entity_id: companyId,
          relation_type: 'works_at',
          properties: { title: 'Engineer', is_current: true },
          is_current: true,
        },
        {
          id: 'rel-dup-job',
          from_entity_id: duplicateId,
          to_entity_id: companyId,
          relation_type: 'works_at',
          properties: { title: 'Senior Engineer', is_current: true },
          is_current: true,
        },
      ]);

      await service.transferEntityRelations(duplicateId, representativeId);

      expect(mockRelationshipService.updateRelation).not.toHaveBeenCalled();
      expect(mockRelationshipService.deleteRelation).toHaveBeenCalledWith(
        'rel-dup-job'
      );
    });

    it('fails the merge when the reported surviving edge cannot be found', async () => {
      // relationExists says rep -[works_at]-> Acme is live, but no such row is
      // readable. Falling through would delete the duplicate's edge and lose
      // its properties, so the merge must abort instead.
      mockRelationshipService._setRelations([
        {
          id: 'rel-dup-job',
          from_entity_id: duplicateId,
          to_entity_id: companyId,
          relation_type: 'works_at',
          properties: { title: 'Senior Engineer', is_current: true },
          is_current: true,
        },
      ]);

      await expect(
        service.transferEntityRelations(duplicateId, representativeId)
      ).rejects.toThrow(/reports an existing works_at/);

      expect(mockRelationshipService.deleteRelation).not.toHaveBeenCalled();
    });

    it('fails the merge when the surviving edge cannot be loaded', async () => {
      mockRelationshipService._setRelations([
        {
          id: 'rel-dup-job',
          from_entity_id: duplicateId,
          to_entity_id: companyId,
          relation_type: 'works_at',
          properties: { title: 'Senior Engineer' },
          is_current: true,
        },
      ]);
      // First call loads the duplicate's relations; the second is the
      // survivor lookup inside the fill.
      mockRelationshipService.getEntityRelations.mockImplementationOnce(
        async () => ({
          success: true,
          data: [
            {
              id: 'rel-dup-job',
              from_entity_id: duplicateId,
              to_entity_id: companyId,
              relation_type: 'works_at',
              properties: { title: 'Senior Engineer' },
              is_current: true,
            } as Relation,
          ],
        })
      );
      mockRelationshipService.getEntityRelations.mockImplementationOnce(
        async () => ({ success: false, error: 'db unavailable' })
      );

      await expect(
        service.transferEntityRelations(duplicateId, representativeId)
      ).rejects.toThrow(/Failed to load existing works_at on merge target/);

      expect(mockRelationshipService.deleteRelation).not.toHaveBeenCalled();
    });

    it('does not delete the duplicate edge when filling the survivor fails', async () => {
      mockRelationshipService._setRelations([
        {
          id: 'rel-rep-job',
          from_entity_id: representativeId,
          to_entity_id: companyId,
          relation_type: 'works_at',
          properties: {},
          is_current: true,
        },
        {
          id: 'rel-dup-job',
          from_entity_id: duplicateId,
          to_entity_id: companyId,
          relation_type: 'works_at',
          properties: { title: 'Senior Engineer', is_current: true },
          is_current: true,
        },
      ]);
      mockRelationshipService.updateRelation.mockResolvedValueOnce({
        success: false,
        error: 'update failed',
      });

      await expect(
        service.transferEntityRelations(duplicateId, representativeId)
      ).rejects.toThrow(/Failed to merge properties onto existing relation/);

      expect(mockRelationshipService.deleteRelation).not.toHaveBeenCalled();
    });
  });
});

/**
 * mergeProperties — the method the source-of-truth map names as the authority
 * for stored merge VALUES (it wins over GoldenRecordBuilder's provenance rows).
 * The fills-only guard and the strict confidence comparison are each one
 * character away from silent, irreversible data loss on every auto-merge, so
 * these tests pin the exact surviving value per strategy rather than "a merge
 * happened".
 */
describe('MergeOperationsService.mergeProperties', () => {
  let service: MergeOperationsService;

  const entity = (
    id: string,
    properties: Record<string, unknown>,
    confidence?: number
  ): Entity =>
    ({
      id,
      type: 'Contact',
      name: id,
      properties,
      ...(confidence === undefined ? {} : { confidence }),
    }) as unknown as Entity;

  beforeEach(() => {
    // relationshipService is unused by mergeProperties; a bare stub suffices.
    service = new MergeOperationsService({} as unknown as never);
  });

  describe("strategy 'properties' (fills-only)", () => {
    it('keeps the primary value and never overwrites it from a duplicate', () => {
      const primary = entity('primary', { email: 'a@x.com' });
      const duplicate = entity('dup', {
        email: 'b@x.com',
        phone: '+41790000000',
      });

      const merged = service.mergeProperties(
        primary,
        [duplicate],
        'properties'
      );

      // Primary's existing value survives; the empty phone is filled in.
      expect(merged.email).toBe('a@x.com');
      expect(merged.phone).toBe('+41790000000');
    });

    it('fills a field that is empty-string on the primary', () => {
      const primary = entity('primary', { email: '' });
      const duplicate = entity('dup', { email: 'b@x.com' });

      const merged = service.mergeProperties(
        primary,
        [duplicate],
        'properties'
      );

      expect(merged.email).toBe('b@x.com');
    });

    it('fills nested dedupe_keys the survivor does not already own', () => {
      const primary = entity('primary', {
        email: 'ada@x.com',
        dedupe_keys: { email_keys: ['ada-hash'], generated_at: 't1' },
      });
      const duplicate = entity('dup', {
        linkedin_url: 'https://linkedin.com/in/ada',
        dedupe_keys: {
          email_keys: ['other-hash'],
          linkedin_url_key: 'ada-li-hash',
          generated_at: 't2',
        },
      });

      const merged = service.mergeProperties(
        primary,
        [duplicate],
        'properties'
      );

      expect(merged.linkedin_url).toBe('https://linkedin.com/in/ada');
      expect(merged.dedupe_keys).toEqual({
        email_keys: ['ada-hash'],
        linkedin_url_key: 'ada-li-hash',
        generated_at: 't1',
      });
    });
  });

  describe("strategy 'confidence'", () => {
    it('overwrites with the duplicate only when its confidence is strictly higher', () => {
      const primary = entity('primary', { email: 'a@x.com' }, 0.5);
      const duplicate = entity('dup', { email: 'b@x.com' }, 0.9);

      const merged = service.mergeProperties(
        primary,
        [duplicate],
        'confidence'
      );

      expect(merged.email).toBe('b@x.com');
    });

    it('keeps the primary value on an equal-confidence tie (strict > guard)', () => {
      const primary = entity('primary', { email: 'a@x.com' }, 0.8);
      const duplicate = entity('dup', { email: 'b@x.com' }, 0.8);

      const merged = service.mergeProperties(
        primary,
        [duplicate],
        'confidence'
      );

      // A `>`→`>=` regression would let equal-confidence duplicates clobber
      // the primary non-deterministically.
      expect(merged.email).toBe('a@x.com');
    });

    it('does not fill empty primary fields when both sides default to confidence 1.0', () => {
      // Historical sweep used to call this strategy. EntityCRUD defaults
      // confidence to 1.0, so the strict `>` guard never copies
      // duplicate-only scalars and they vanish with the soft-deleted loser.
      const primary = entity('primary', { first_name: 'Ada' }, 1);
      const duplicate = entity(
        'dup',
        { first_name: 'Ada', linkedin_url: 'https://linkedin.com/in/ada' },
        1
      );

      const merged = service.mergeProperties(
        primary,
        [duplicate],
        'confidence'
      );

      expect(merged.first_name).toBe('Ada');
      expect(merged.linkedin_url).toBeUndefined();
    });
  });

  describe('customProperties (FieldSelections map)', () => {
    it("resolves a value that is an entity ID to that entity's field value", () => {
      const primary = entity('primary', { email: 'a@x.com' });
      const duplicate = entity('dup', { email: 'b@x.com' });

      // Selecting the duplicate's id for `email` must pull the duplicate's
      // actual email, not store the literal id string.
      const merged = service.mergeProperties(primary, [duplicate], 'manual', {
        email: duplicate.id,
      });

      expect(merged.email).toBe('b@x.com');
    });

    it('uses a non-entity-ID value as a literal', () => {
      const primary = entity('primary', { nickname: 'Bobby' });
      const duplicate = entity('dup', {});

      const merged = service.mergeProperties(primary, [duplicate], 'manual', {
        nickname: 'Rob',
      });

      expect(merged.nickname).toBe('Rob');
    });
  });
});
