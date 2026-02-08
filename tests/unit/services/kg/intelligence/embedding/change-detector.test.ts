import { describe, it, expect } from 'vitest';
import {
  detectEmbeddingChange,
  hasExistingEmbedding,
  getEmbeddingStatus,
  calculateEmbeddingPriority,
  sortEntitiesByPriority,
} from '../../../../../../src/services/kg/intelligence/embedding/change-detector';
import type { Entity } from '../../../../../../src/services/kg/EntityService.types';

// Helper to create a full Entity object
function createEntity(
  type: string,
  name: string | null,
  properties: Record<string, any>
): Entity {
  return {
    id: `ent-${Math.random().toString(36).slice(2)}`,
    type: type as any,
    name,
    properties,
    confidence: 1.0,
    is_current: 1,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    deleted_at: null,
  };
}

describe('change-detector', () => {
  describe('detectEmbeddingChange', () => {
    it('should detect name change', () => {
      const oldEntity = createEntity('Contact', 'John Doe', {});
      const newEntity = createEntity('Contact', 'Jane Doe', {});

      const result = detectEmbeddingChange(oldEntity, newEntity);

      expect(result.requiresReembedding).toBe(true);
      expect(result.changedFields).toContain('name');
    });

    it('should detect first_name property change', () => {
      const oldEntity = createEntity('Contact', null, {
        first_name: 'John',
        last_name: 'Doe',
      });
      const newEntity = createEntity('Contact', null, {
        first_name: 'Jane',
        last_name: 'Doe',
      });

      const result = detectEmbeddingChange(oldEntity, newEntity);

      expect(result.requiresReembedding).toBe(true);
      expect(result.changedFields).toContain('first_name');
    });

    it('should detect last_name property change', () => {
      const oldEntity = createEntity('Contact', null, {
        first_name: 'John',
        last_name: 'Doe',
      });
      const newEntity = createEntity('Contact', null, {
        first_name: 'John',
        last_name: 'Smith',
      });

      const result = detectEmbeddingChange(oldEntity, newEntity);

      expect(result.requiresReembedding).toBe(true);
      expect(result.changedFields).toContain('last_name');
    });

    it('should detect job_title change', () => {
      const oldEntity = createEntity('Contact', 'John', {
        job_title: 'Engineer',
      });
      const newEntity = createEntity('Contact', 'John', {
        job_title: 'Manager',
      });

      const result = detectEmbeddingChange(oldEntity, newEntity);

      expect(result.requiresReembedding).toBe(true);
      expect(result.changedFields).toContain('job_title');
    });

    it('should detect bio change', () => {
      const oldEntity = createEntity('Contact', 'John', { bio: 'Developer' });
      const newEntity = createEntity('Contact', 'John', { bio: 'Architect' });

      const result = detectEmbeddingChange(oldEntity, newEntity);

      expect(result.requiresReembedding).toBe(true);
      expect(result.changedFields).toContain('bio');
    });

    it('should detect multiple field changes', () => {
      const oldEntity = createEntity('Contact', 'John', {
        first_name: 'John',
        last_name: 'Doe',
      });
      const newEntity = createEntity('Contact', 'Jane', {
        first_name: 'Jane',
        last_name: 'Smith',
      });

      const result = detectEmbeddingChange(oldEntity, newEntity);

      expect(result.requiresReembedding).toBe(true);
      expect(result.changedFields).toContain('name');
      expect(result.changedFields).toContain('first_name');
      expect(result.changedFields).toContain('last_name');
    });

    it('should not detect change for non-key fields', () => {
      const oldEntity = createEntity('Contact', 'John', {
        email: 'old@example.com',
      });
      const newEntity = createEntity('Contact', 'John', {
        email: 'new@example.com',
      });

      const result = detectEmbeddingChange(oldEntity, newEntity);

      expect(result.requiresReembedding).toBe(false);
      expect(result.changedFields).toHaveLength(0);
    });

    it('should not detect change for identical entities', () => {
      const oldEntity = createEntity('Contact', 'John Doe', {
        first_name: 'John',
        last_name: 'Doe',
      });
      const newEntity = createEntity('Contact', 'John Doe', {
        first_name: 'John',
        last_name: 'Doe',
      });

      const result = detectEmbeddingChange(oldEntity, newEntity);

      expect(result.requiresReembedding).toBe(false);
      expect(result.changedFields).toHaveLength(0);
    });

    it('should ignore whitespace differences', () => {
      const oldEntity = createEntity('Contact', 'John ', {
        first_name: 'John ',
      });
      const newEntity = createEntity('Contact', 'John', { first_name: 'John' });

      const result = detectEmbeddingChange(oldEntity, newEntity);

      expect(result.requiresReembedding).toBe(false);
    });

    it('should ignore case differences', () => {
      const oldEntity = createEntity('Contact', 'JOHN', { first_name: 'JOHN' });
      const newEntity = createEntity('Contact', 'john', { first_name: 'john' });

      const result = detectEmbeddingChange(oldEntity, newEntity);

      expect(result.requiresReembedding).toBe(false);
    });

    it('should detect field added', () => {
      const oldEntity = createEntity('Contact', 'John', {});
      const newEntity = createEntity('Contact', 'John', { bio: 'Developer' });

      const result = detectEmbeddingChange(oldEntity, newEntity);

      expect(result.requiresReembedding).toBe(true);
      expect(result.changedFields).toContain('bio');
    });

    it('should detect field removed', () => {
      const oldEntity = createEntity('Contact', 'John', { bio: 'Developer' });
      const newEntity = createEntity('Contact', 'John', {});

      const result = detectEmbeddingChange(oldEntity, newEntity);

      expect(result.requiresReembedding).toBe(true);
      expect(result.changedFields).toContain('bio');
    });

    it('should detect type change', () => {
      const oldEntity = createEntity('Contact', 'John', {});
      const newEntity = createEntity('Company', 'John Corp', {});

      const result = detectEmbeddingChange(oldEntity, newEntity);

      expect(result.requiresReembedding).toBe(true);
      expect(result.changedFields).toContain('type');
    });

    it('should handle Company entities', () => {
      const oldEntity = createEntity('Company', 'TechCorp', {
        industry: 'Software',
      });
      const newEntity = createEntity('Company', 'TechCorp', {
        industry: 'Hardware',
      });

      const result = detectEmbeddingChange(oldEntity, newEntity);

      expect(result.requiresReembedding).toBe(true);
      expect(result.changedFields).toContain('industry');
    });

    it('should return not required for unknown entity type', () => {
      const oldEntity = createEntity('UnknownType', null, { field1: 'value1' });
      const newEntity = createEntity('UnknownType', null, { field1: 'value2' });

      const result = detectEmbeddingChange(oldEntity, newEntity);

      expect(result.requiresReembedding).toBe(false);
      expect(result.reason).toBe('No key fields for entity type');
    });
  });

  describe('hasExistingEmbedding', () => {
    it('should return true for ready status', () => {
      const entity = {
        ...createEntity('Contact', 'John', {}),
        embedding_status: 'ready',
      };
      expect(hasExistingEmbedding(entity)).toBe(true);
    });

    it('should return true for complete status', () => {
      const entity = {
        ...createEntity('Contact', 'John', {}),
        embedding_status: 'complete',
      };
      expect(hasExistingEmbedding(entity)).toBe(true);
    });

    it('should return false for pending status', () => {
      const entity = {
        ...createEntity('Contact', 'John', {}),
        embedding_status: 'pending',
      };
      expect(hasExistingEmbedding(entity)).toBe(false);
    });

    it('should return false for failed status', () => {
      const entity = {
        ...createEntity('Contact', 'John', {}),
        embedding_status: 'failed',
      };
      expect(hasExistingEmbedding(entity)).toBe(false);
    });

    it('should return false for none status', () => {
      const entity = {
        ...createEntity('Contact', 'John', {}),
        embedding_status: 'none',
      };
      expect(hasExistingEmbedding(entity)).toBe(false);
    });
  });

  describe('getEmbeddingStatus', () => {
    it('should return ready for ready status', () => {
      const entity = {
        ...createEntity('Contact', 'John', {}),
        embedding_status: 'ready',
      };
      expect(getEmbeddingStatus(entity)).toBe('ready');
    });

    it('should return ready for complete status', () => {
      const entity = {
        ...createEntity('Contact', 'John', {}),
        embedding_status: 'complete',
      };
      expect(getEmbeddingStatus(entity)).toBe('ready');
    });

    it('should return pending for pending status', () => {
      const entity = {
        ...createEntity('Contact', 'John', {}),
        embedding_status: 'pending',
      };
      expect(getEmbeddingStatus(entity)).toBe('pending');
    });

    it('should return pending for processing status', () => {
      const entity = {
        ...createEntity('Contact', 'John', {}),
        embedding_status: 'processing',
      };
      expect(getEmbeddingStatus(entity)).toBe('pending');
    });

    it('should return failed for failed status', () => {
      const entity = {
        ...createEntity('Contact', 'John', {}),
        embedding_status: 'failed',
      };
      expect(getEmbeddingStatus(entity)).toBe('failed');
    });

    it('should return none for none status', () => {
      const entity = {
        ...createEntity('Contact', 'John', {}),
        embedding_status: 'none',
      };
      expect(getEmbeddingStatus(entity)).toBe('none');
    });

    it('should return none for missing status', () => {
      const entity = createEntity('Contact', 'John', {});
      expect(getEmbeddingStatus(entity)).toBe('none');
    });
  });

  describe('calculateEmbeddingPriority', () => {
    it('should give higher priority to user-created entities', () => {
      const entity = createEntity('Contact', 'John', {});

      const userCreatedPriority = calculateEmbeddingPriority(entity, true);
      const importedPriority = calculateEmbeddingPriority(entity, false);

      expect(userCreatedPriority).toBeGreaterThan(importedPriority);
    });

    it('should give higher priority to entities with more filled fields', () => {
      const entityFull = createEntity('Contact', 'John Doe', {
        first_name: 'John',
        last_name: 'Doe',
        job_title: 'Engineer',
        bio: 'Developer',
      });
      const entityMinimal = createEntity('Contact', 'John', {});

      const fullPriority = calculateEmbeddingPriority(entityFull, false);
      const minimalPriority = calculateEmbeddingPriority(entityMinimal, false);

      expect(fullPriority).toBeGreaterThan(minimalPriority);
    });

    it('should return 0 for entity without embeddable fields', () => {
      const entity = createEntity('Contact', null, {});

      const priority = calculateEmbeddingPriority(entity, false);

      expect(priority).toBe(0);
    });

    it('should combine user-created and field bonuses', () => {
      const entity = createEntity('Contact', 'John Doe', {
        first_name: 'John',
        last_name: 'Doe',
      });

      const userCreatedPriority = calculateEmbeddingPriority(entity, true);

      // Base 100 for user-created + 30 for 3 fields (name + first_name + last_name)
      expect(userCreatedPriority).toBe(130);
    });
  });

  describe('sortEntitiesByPriority', () => {
    it('should sort entities by priority (highest first)', () => {
      const entity1 = createEntity('Contact', 'Low', {});
      const entity2 = createEntity('Contact', 'High Priority', {
        bio: 'More content',
      });
      const entity3 = createEntity('Contact', 'Medium', {
        first_name: 'Medium',
      });

      const input = [
        { entity: entity1, isUserCreated: false },
        { entity: entity2, isUserCreated: false },
        { entity: entity3, isUserCreated: false },
      ];

      const sorted = sortEntitiesByPriority(input);

      expect(sorted[0]).toBe(entity2); // name + bio = 2 fields
      expect(sorted[1]).toBe(entity3); // name + first_name = 2 fields (but bio > first_name?)
    });

    it('should prioritize user-created over imported', () => {
      const userEntity = createEntity('Contact', 'User', {});
      const importedEntity = createEntity('Contact', 'Imported', {
        bio: 'More content',
      });

      const input = [
        { entity: importedEntity, isUserCreated: false },
        { entity: userEntity, isUserCreated: true },
      ];

      const sorted = sortEntitiesByPriority(input);

      expect(sorted[0]).toBe(userEntity); // User-created gets +100
    });

    it('should handle empty array', () => {
      const sorted = sortEntitiesByPriority([]);
      expect(sorted).toHaveLength(0);
    });

    it('should handle single entity', () => {
      const entity = createEntity('Contact', 'John', {});
      const input = [{ entity, isUserCreated: true }];

      const sorted = sortEntitiesByPriority(input);

      expect(sorted).toHaveLength(1);
      expect(sorted[0]).toBe(entity);
    });
  });
});
