import { describe, it, expect, beforeEach, vi } from 'vitest';
import { EmploymentRelationshipManager } from '../../../src/services/contact/EmploymentRelationshipManager';
import KnowledgeGraphService from '../../../src/services/KnowledgeGraphService';

describe('EmploymentRelationshipManager', () => {
  let employmentManager: EmploymentRelationshipManager;
  let mockKnowledgeGraphService: any;

  beforeEach(() => {
    mockKnowledgeGraphService = {
      getRelations: vi.fn(),
      updateRelation: vi.fn(),
      createRelation: vi.fn()
    };

    employmentManager = new EmploymentRelationshipManager(mockKnowledgeGraphService);
  });

  describe('manageEmploymentRelationships', () => {
    it('should create new employment relationship when no existing ones exist', async () => {
      mockKnowledgeGraphService.getRelations.mockResolvedValue({
        success: true,
        data: []
      });

      mockKnowledgeGraphService.createRelation.mockResolvedValue({
        success: true,
        data: { id: 'new-employment-1' }
      });

      const result = await employmentManager.manageEmploymentRelationships(
        'contact-1',
        'company-1',
        'Software Engineer'
      );

      expect(result.success).toBe(true);
      expect(result.data?.relationshipId).toBe('new-employment-1');
      expect(result.data?.previousRelationshipsUpdated).toBe(0);

      expect(mockKnowledgeGraphService.createRelation).toHaveBeenCalledWith({
        from_entity_id: 'contact-1',
        to_entity_id: 'company-1',
        relation_type: 'EMPLOYMENT',
        is_bidirectional: false,
        confidence_score: 95,
        metadata: {
          title: 'Software Engineer',
          startDate: expect.any(String),
          status: 'current'
        }
      });
    });

    it('should convert existing employment to previous and create new one', async () => {
      const existingRelation = {
        id: 'existing-employment-1',
        from_entity_id: 'contact-1',
        to_entity_id: 'old-company-1',
        relation_type: 'EMPLOYMENT',
        metadata: { title: 'Junior Developer', status: 'current' }
      };

      mockKnowledgeGraphService.getRelations.mockResolvedValue({
        success: true,
        data: [existingRelation]
      });

      mockKnowledgeGraphService.updateRelation.mockResolvedValue({
        success: true
      });

      mockKnowledgeGraphService.createRelation.mockResolvedValue({
        success: true,
        data: { id: 'new-employment-1' }
      });

      const result = await employmentManager.manageEmploymentRelationships(
        'contact-1',
        'new-company-1',
        'Senior Developer'
      );

      expect(result.success).toBe(true);
      expect(result.data?.relationshipId).toBe('new-employment-1');
      expect(result.data?.previousRelationshipsUpdated).toBe(1);

      // Verify existing relationship was updated to previous
      expect(mockKnowledgeGraphService.updateRelation).toHaveBeenCalledWith(
        'existing-employment-1',
        {
          relation_type: 'PREVIOUS_EMPLOYMENT',
          metadata: {
            title: 'Junior Developer',
            status: 'previous',
            endDate: expect.any(String)
          }
        }
      );

      // Verify new relationship was created
      expect(mockKnowledgeGraphService.createRelation).toHaveBeenCalledWith({
        from_entity_id: 'contact-1',
        to_entity_id: 'new-company-1',
        relation_type: 'EMPLOYMENT',
        is_bidirectional: false,
        confidence_score: 95,
        metadata: {
          title: 'Senior Developer',
          startDate: expect.any(String),
          status: 'current'
        }
      });
    });

    it('should handle multiple existing employment relationships', async () => {
      const existingRelations = [
        {
          id: 'employment-1',
          from_entity_id: 'contact-1',
          to_entity_id: 'company-1',
          relation_type: 'EMPLOYMENT',
          metadata: { title: 'Developer', status: 'current' }
        },
        {
          id: 'employment-2',
          from_entity_id: 'contact-1',
          to_entity_id: 'company-2',
          relation_type: 'EMPLOYMENT',
          metadata: { title: 'Consultant', status: 'current' }
        }
      ];

      mockKnowledgeGraphService.getRelations.mockResolvedValue({
        success: true,
        data: existingRelations
      });

      mockKnowledgeGraphService.updateRelation.mockResolvedValue({
        success: true
      });

      mockKnowledgeGraphService.createRelation.mockResolvedValue({
        success: true,
        data: { id: 'new-employment-1' }
      });

      const result = await employmentManager.manageEmploymentRelationships(
        'contact-1',
        'new-company-1',
        'Senior Architect'
      );

      expect(result.success).toBe(true);
      expect(result.data?.previousRelationshipsUpdated).toBe(2);

      // Verify both existing relationships were updated
      expect(mockKnowledgeGraphService.updateRelation).toHaveBeenCalledTimes(2);
    });

    it('should handle errors gracefully', async () => {
      mockKnowledgeGraphService.getRelations.mockRejectedValue(
        new Error('Database connection failed')
      );

      const result = await employmentManager.manageEmploymentRelationships(
        'contact-1',
        'company-1',
        'Developer'
      );

      expect(result.success).toBe(false);
      expect(result.error).toContain('Employment relationship management failed');
    });

    it('should continue if updating previous relationships fails', async () => {
      const existingRelation = {
        id: 'existing-employment-1',
        from_entity_id: 'contact-1',
        to_entity_id: 'old-company-1',
        relation_type: 'EMPLOYMENT',
        metadata: { title: 'Developer' }
      };

      mockKnowledgeGraphService.getRelations.mockResolvedValue({
        success: true,
        data: [existingRelation]
      });

      mockKnowledgeGraphService.updateRelation.mockResolvedValue({
        success: false
      });

      mockKnowledgeGraphService.createRelation.mockResolvedValue({
        success: true,
        data: { id: 'new-employment-1' }
      });

      const result = await employmentManager.manageEmploymentRelationships(
        'contact-1',
        'company-1',
        'Senior Developer'
      );

      expect(result.success).toBe(true);
      expect(result.data?.relationshipId).toBe('new-employment-1');
      expect(result.data?.previousRelationshipsUpdated).toBe(0); // Failed to update
    });
  });

  describe('createEmploymentRelationship', () => {
    it('should delegate to manageEmploymentRelationships', async () => {
      mockKnowledgeGraphService.getRelations.mockResolvedValue({
        success: true,
        data: []
      });

      mockKnowledgeGraphService.createRelation.mockResolvedValue({
        success: true,
        data: { id: 'employment-1' }
      });

      const result = await employmentManager.createEmploymentRelationship(
        'contact-1',
        'company-1',
        'Developer'
      );

      expect(result.success).toBe(true);
      expect(result.data?.relationshipId).toBe('employment-1');
    });

    it('should handle failures from manage method', async () => {
      mockKnowledgeGraphService.getRelations.mockRejectedValue(
        new Error('Service unavailable')
      );

      const result = await employmentManager.createEmploymentRelationship(
        'contact-1',
        'company-1',
        'Developer'
      );

      expect(result.success).toBe(false);
      expect(result.error).toContain('Employment relationship management failed');
    });
  });
});