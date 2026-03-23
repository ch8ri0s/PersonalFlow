import { describe, it, expect } from 'vitest';
import {
  buildEmbeddingText,
  normalizeText,
  hasEmbeddableContent,
  getKeyFieldsForType,
  extractKeyFieldValues,
  EMBEDDING_KEY_FIELDS,
} from '../../../../../../src/services/kg/intelligence/embedding/text-builder';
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

describe('text-builder', () => {
  describe('buildEmbeddingText', () => {
    it('should build text for Contact entity', () => {
      const entity = createEntity('Contact', 'John Doe', {
        first_name: 'John',
        last_name: 'Doe',
        job_title: 'Software Engineer',
        bio: 'Full-stack developer',
      });

      const text = buildEmbeddingText(entity);

      expect(text).toContain('contact');
      expect(text).toContain('john doe');
      expect(text).toContain('software engineer');
      expect(text).toContain('full-stack developer');
    });

    it('should build text for Company entity', () => {
      const entity = createEntity('Company', 'TechCorp', {
        industry: 'Software',
        description: 'Enterprise solutions provider',
        website: 'https://www.techcorp.com',
      });

      const text = buildEmbeddingText(entity);

      expect(text).toContain('company');
      expect(text).toContain('techcorp');
      expect(text).toContain('software');
      expect(text).toContain('enterprise solutions provider');
      expect(text).toContain('techcorp.com');
    });

    it('should handle missing properties gracefully', () => {
      const entity = createEntity('Contact', 'Jane', {});

      const text = buildEmbeddingText(entity);

      expect(text).toContain('contact');
      expect(text).toContain('jane');
      expect(text).not.toContain('undefined');
    });

    it('should handle Note entity', () => {
      const entity = createEntity('Note', 'Meeting Notes', {
        content: 'Important meeting notes',
        summary: 'Quarterly review',
      });

      const text = buildEmbeddingText(entity);

      expect(text).toContain('note');
      expect(text).toContain('important meeting notes');
      expect(text).toContain('quarterly review');
    });

    it('should handle Email entity', () => {
      const entity = createEntity('Email', 'john.doe@example.com', {
        address: 'john.doe@example.com',
      });

      const text = buildEmbeddingText(entity);

      expect(text).toContain('email');
      expect(text).toContain('john.doe@example.com');
    });

    it('should handle unknown entity types', () => {
      const entity = createEntity('CustomType', null, {
        some_field: 'some value',
      });

      const text = buildEmbeddingText(entity);

      expect(text).toContain('customtype');
      // No key fields defined, so only entity type is included
    });

    it('should skip invalid website URLs', () => {
      const entity = createEntity('Company', 'Corp', {
        website: 'not-a-valid-url',
      });

      const text = buildEmbeddingText(entity);

      expect(text).toContain('corp');
      expect(text).not.toContain('not-a-valid-url');
    });

    it('should handle null name', () => {
      const entity = createEntity('Contact', null, {
        first_name: 'John',
        last_name: 'Doe',
      });

      const text = buildEmbeddingText(entity);

      expect(text).toContain('contact');
      expect(text).toContain('john');
      expect(text).toContain('doe');
    });
  });

  describe('normalizeText', () => {
    it('should lowercase text', () => {
      expect(normalizeText('HELLO WORLD')).toBe('hello world');
    });

    it('should remove excessive whitespace', () => {
      expect(normalizeText('hello   world')).toBe('hello world');
      expect(normalizeText('  hello  world  ')).toBe('hello world');
    });

    it('should truncate to max length', () => {
      const longText = 'a'.repeat(2000);
      const result = normalizeText(longText);
      expect(result.length).toBeLessThanOrEqual(1000);
    });

    it('should handle empty string', () => {
      expect(normalizeText('')).toBe('');
    });

    it('should handle newlines and tabs', () => {
      expect(normalizeText('hello\nworld\ttab')).toBe('hello world tab');
    });
  });

  describe('hasEmbeddableContent', () => {
    it('should return true for entity with name', () => {
      const entity = createEntity('Contact', 'John Doe', {});

      expect(hasEmbeddableContent(entity)).toBe(true);
    });

    it('should return true for entity with key properties', () => {
      const entity = createEntity('Contact', null, {
        first_name: 'John',
        last_name: 'Doe',
      });

      expect(hasEmbeddableContent(entity)).toBe(true);
    });

    it('should return false for entity without content', () => {
      const entity = createEntity('Contact', null, {});

      expect(hasEmbeddableContent(entity)).toBe(false);
    });

    it('should return false for entity with only short values', () => {
      const entity = createEntity('Contact', 'J', {}); // Name too short

      expect(hasEmbeddableContent(entity)).toBe(false);
    });

    it('should return true for entity with bio', () => {
      const entity = createEntity('Contact', null, {
        bio: 'Software engineer with 10 years experience',
      });

      expect(hasEmbeddableContent(entity)).toBe(true);
    });

    it('should return false for unknown entity type without name', () => {
      const entity = createEntity('UnknownType', null, {
        some_field: 'some value',
      });

      expect(hasEmbeddableContent(entity)).toBe(false);
    });
  });

  describe('getKeyFieldsForType', () => {
    it('should return key fields for Contact', () => {
      const fields = getKeyFieldsForType('Contact');
      expect(fields).toEqual(['first_name', 'last_name', 'job_title', 'bio']);
    });

    it('should return key fields for Company', () => {
      const fields = getKeyFieldsForType('Company');
      expect(fields).toEqual(['name', 'industry', 'description', 'sector']);
    });

    it('should return key fields for Note', () => {
      const fields = getKeyFieldsForType('Note');
      expect(fields).toEqual(['content', 'summary']);
    });

    it('should return empty array for unknown type', () => {
      const fields = getKeyFieldsForType('UnknownType');
      expect(fields).toEqual([]);
    });
  });

  describe('extractKeyFieldValues', () => {
    it('should extract key field values for Contact', () => {
      const entity = createEntity('Contact', 'John Doe', {
        first_name: 'John',
        last_name: 'Doe',
        job_title: 'Engineer',
        email: 'john@example.com', // Not a key field
      });

      const values = extractKeyFieldValues(entity);

      expect(values.first_name).toBe('John');
      expect(values.last_name).toBe('Doe');
      expect(values.job_title).toBe('Engineer');
      expect(values.bio).toBeUndefined();
      expect((values as any).email).toBeUndefined();
      expect(values._name).toBe('John Doe'); // Name is included as special field
    });

    it('should handle missing properties', () => {
      const entity = createEntity('Contact', null, {});

      const values = extractKeyFieldValues(entity);

      // Only undefined values, no key fields filled
      expect(values._name).toBeUndefined();
    });
  });

  describe('EMBEDDING_KEY_FIELDS', () => {
    it('should have entries for main entity types', () => {
      expect(EMBEDDING_KEY_FIELDS.Contact).toBeDefined();
      expect(EMBEDDING_KEY_FIELDS.Company).toBeDefined();
      expect(EMBEDDING_KEY_FIELDS.Note).toBeDefined();
      expect(EMBEDDING_KEY_FIELDS.Email).toBeDefined();
      expect(EMBEDDING_KEY_FIELDS.Phone).toBeDefined();
      expect(EMBEDDING_KEY_FIELDS.Tag).toBeDefined();
    });
  });
});
