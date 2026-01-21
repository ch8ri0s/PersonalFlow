import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { RelationshipHelperService } from '../../../../../src/services/kg/relationship/RelationshipHelperService';
import type { DatabaseService } from '../../../../../src/types/services';
import {
  createTestDatabaseService,
  createTestEntity,
  cleanTestDatabase,
} from '../../../../helpers/test-database';

// Unmock better-sqlite3 for these tests - we need real database
vi.unmock('better-sqlite3');

/**
 * RelationshipHelperService Test Suite
 *
 * TDD RED PHASE: Tests for helper methods extracted from RelationshipService.
 *
 * Test Coverage:
 * 1. Symmetric relationship creation
 * 2. Relationship replacement (atomic swap)
 * 3. Relationship cloning
 * 4. Relationship merging
 * 5. Contact method helpers (email, phone)
 * 6. Company linkage helpers
 * 7. Meeting participation
 * 8. Entity tagging
 */
describe('RelationshipHelperService', () => {
  let service: RelationshipHelperService;
  let testDb: DatabaseService;

  beforeEach(async () => {
    testDb = createTestDatabaseService();
    service = new RelationshipHelperService(testDb);
    await service.initialize();

    // Create common test entities
    createTestEntity(testDb, 'contact-1', 'Contact');
    createTestEntity(testDb, 'contact-2', 'Contact');
    createTestEntity(testDb, 'email-1', 'Email');
    createTestEntity(testDb, 'email-2', 'Email');
    createTestEntity(testDb, 'phone-1', 'Phone');
    createTestEntity(testDb, 'company-1', 'Company');
    createTestEntity(testDb, 'company-2', 'Company');
    createTestEntity(testDb, 'meeting-1', 'Meeting');
    createTestEntity(testDb, 'tag-1', 'Tag');
  });

  afterEach(() => {
    cleanTestDatabase(testDb);
    vi.clearAllMocks();
  });

  describe('Symmetric Relationships', () => {
    it('should create bidirectional colleague_of relationship', async () => {
      const result = await service.createSymmetricRelation({
        entity1: 'contact-1',
        entity2: 'contact-2',
        type: 'colleague_of',
        properties: { since: '2024-01-01' },
      });

      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(2);
      expect(result.data?.[0].relation_type).toBe('colleague_of');
      expect(result.data?.[1].relation_type).toBe('colleague_of');
    });

    it('should create symmetric relationships with different directions', async () => {
      const result = await service.createSymmetricRelation({
        entity1: 'person-a',
        entity2: 'person-b',
        type: 'knows',
      });

      expect(result.success).toBe(true);
      const [rel1, rel2] = result.data || [];
      expect(rel1.from_entity_id).toBe('person-a');
      expect(rel1.to_entity_id).toBe('person-b');
      expect(rel2.from_entity_id).toBe('person-b');
      expect(rel2.to_entity_id).toBe('person-a');
    });
  });

  describe('Relationship Replacement', () => {
    it('should replace old relationship with new one atomically', async () => {
      const result = await service.replaceRelationship({
        from: 'contact-1',
        oldTo: 'email-old',
        newTo: 'email-new',
        type: 'has_email',
        properties: { is_primary: true },
      });

      expect(result.success).toBe(true);
    });

    it('should handle replacement when old relationship does not exist', async () => {
      const result = await service.replaceRelationship({
        from: 'contact-1',
        oldTo: 'non-existent',
        newTo: 'email-new',
        type: 'has_email',
      });

      expect(result.success).toBe(true);
    });
  });

  describe('Relationship Cloning', () => {
    it('should clone relationship to new entity', async () => {
      const result = await service.cloneRelationship('relation-id-123', 'contact-new');

      expect(result.success).toBe(true);
    });
  });

  describe('Relationship Merging', () => {
    it('should merge relationships from multiple sources', async () => {
      const result = await service.mergeRelationships({
        sourceEntityIds: ['contact-1', 'contact-2'],
        targetEntityId: 'contact-merged',
        relationTypes: ['has_email', 'has_phone'],
      });

      expect(result.success).toBe(true);
      expect(result.data).toHaveProperty('merged');
      expect(result.data).toHaveProperty('skipped');
    });
  });

  describe('Email Helpers', () => {
    it('should add email to contact', async () => {
      const result = await service.addEmailToContact(
        'contact-1',
        'john@example.com',
        'work',
        true
      );

      expect(result.success).toBe(true);
      expect(result.data?.relation_type).toBe('has_email');
    });

    it('should handle primary email flag', async () => {
      const result = await service.addEmailToContact(
        'contact-1',
        'primary@example.com',
        'personal',
        true
      );

      expect(result.success).toBe(true);
      expect(result.data?.properties).toHaveProperty('is_primary', true);
    });
  });

  describe('Phone Helpers', () => {
    it('should add phone to contact', async () => {
      const result = await service.addPhoneToContact(
        'contact-1',
        '+1234567890',
        'mobile',
        true
      );

      expect(result.success).toBe(true);
      expect(result.data?.relation_type).toBe('has_phone');
    });
  });

  describe('Company Linkage', () => {
    it('should link contact to company', async () => {
      const result = await service.linkContactToCompany(
        'contact-1',
        'company-1',
        'Software Engineer'
      );

      expect(result.success).toBe(true);
      expect(result.data?.relation_type).toBe('works_at');
    });

    it('should update contact company', async () => {
      const result = await service.updateContactCompany(
        'contact-1',
        'company-old',
        'company-new',
        'Senior Engineer'
      );

      expect(result.success).toBe(true);
    });
  });

  describe('Meeting Participation', () => {
    it('should add participant to meeting', async () => {
      const result = await service.addParticipantToMeeting('meeting-1', 'contact-1');

      expect(result.success).toBe(true);
      expect(result.data?.relation_type).toBe('participated_in');
    });
  });

  describe('Entity Tagging', () => {
    it('should tag entity', async () => {
      const result = await service.tagEntity('contact-1', 'tag-vip');

      expect(result.success).toBe(true);
      expect(result.data?.relation_type).toBe('tagged_with');
    });
  });
});
