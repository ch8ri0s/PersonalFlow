import { describe, it, expect, beforeEach, vi } from 'vitest';
import { VectorService } from '../../../src/services/kg/VectorService';
import type { DatabaseService } from '../../../src/types/services';
import type { Entity } from '../../../src/services/kg/EntityServiceFacade';

// Mock database service
const mockDb = {
  db: {
    prepare: vi.fn(() => ({
      run: vi.fn(),
      get: vi.fn(),
      all: vi.fn(() => []),
    })),
    exec: vi.fn(),
  },
} as unknown as DatabaseService;

describe('VectorService', () => {
  let vectorService: VectorService;

  beforeEach(() => {
    vi.clearAllMocks();
    vectorService = new VectorService(mockDb);
  });

  describe('generateEntityEmbedding', () => {
    it('should generate embedding for a contact entity', async () => {
      const contact: Entity = {
        id: 'contact-1',
        type: 'Contact',
        name: 'John Doe',
        properties: {
          first_name: 'John',
          last_name: 'Doe',
          email: 'john@example.com',
          company: 'Acme Corp',
          title: 'Software Engineer',
        },
        confidence: 1.0,
        source: 'manual',
        is_current: true,
      };

      const result = await vectorService.generateEntityEmbedding(contact);

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data?.embedding).toBeInstanceOf(Float32Array);
      expect(result.data?.embedding.length).toBe(384);
      expect(result.data?.entityId).toBe('contact-1');
      expect(result.data?.model).toBe('all-MiniLM-L6-v2');
    });

    it('should generate embedding for a company entity', async () => {
      const company: Entity = {
        id: 'company-1',
        type: 'Company',
        name: 'Acme Corp',
        properties: {
          company_name: 'Acme Corporation',
          industry: 'Technology',
          description: 'Leading software company',
          company_size: '100-500',
        },
        confidence: 1.0,
        source: 'manual',
        is_current: true,
      };

      const result = await vectorService.generateEntityEmbedding(company);

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data?.embedding).toBeInstanceOf(Float32Array);
      expect(result.data?.entityId).toBe('company-1');
    });

    it('should cache embeddings for same entity', async () => {
      const entity: Entity = {
        id: 'entity-1',
        type: 'Contact',
        name: 'Test Entity',
        properties: { first_name: 'Test' },
        confidence: 1.0,
        source: 'manual',
        is_current: true,
      };

      const result1 = await vectorService.generateEntityEmbedding(entity);
      const result2 = await vectorService.generateEntityEmbedding(entity);

      expect(result1.data?.embedding).toBe(result2.data?.embedding);
    });
  });

  describe('calculateEntitySimilarity', () => {
    it('should calculate high similarity for similar contacts', async () => {
      const contact1: Entity = {
        id: 'contact-1',
        type: 'Contact',
        name: 'John Doe',
        properties: {
          first_name: 'John',
          last_name: 'Doe',
          company: 'Acme Corp',
        },
        confidence: 1.0,
        source: 'manual',
        is_current: true,
      };

      const contact2: Entity = {
        id: 'contact-2',
        type: 'Contact',
        name: 'John Doe',
        properties: {
          first_name: 'John',
          last_name: 'Doe',
          company: 'Acme Corporation',
        },
        confidence: 1.0,
        source: 'manual',
        is_current: true,
      };

      const result = await vectorService.calculateEntitySimilarity(
        contact1,
        contact2
      );

      expect(result.success).toBe(true);
      expect(result.data).toBeGreaterThan(0.7);
    });

    it('should calculate low similarity for different entities', async () => {
      const contact: Entity = {
        id: 'contact-1',
        type: 'Contact',
        name: 'John Doe',
        properties: {
          first_name: 'John',
          last_name: 'Doe',
        },
        confidence: 1.0,
        source: 'manual',
        is_current: true,
      };

      const company: Entity = {
        id: 'company-1',
        type: 'Company',
        name: 'XYZ Corp',
        properties: {
          company_name: 'XYZ Corporation',
          industry: 'Finance',
        },
        confidence: 1.0,
        source: 'manual',
        is_current: true,
      };

      const result = await vectorService.calculateEntitySimilarity(
        contact,
        company
      );

      expect(result.success).toBe(true);
      expect(result.data).toBeLessThan(0.3);
    });
  });

  describe('generateBatchEmbeddings', () => {
    it('should generate embeddings for multiple entities', async () => {
      const entities: Entity[] = [
        {
          id: 'entity-1',
          type: 'Contact',
          name: 'Entity 1',
          properties: { first_name: 'Entity', last_name: 'One' },
          confidence: 1.0,
          source: 'manual',
          is_current: true,
        },
        {
          id: 'entity-2',
          type: 'Contact',
          name: 'Entity 2',
          properties: { first_name: 'Entity', last_name: 'Two' },
          confidence: 1.0,
          source: 'manual',
          is_current: true,
        },
        {
          id: 'entity-3',
          type: 'Company',
          name: 'Entity 3',
          properties: { company_name: 'Entity Three Inc' },
          confidence: 1.0,
          source: 'manual',
          is_current: true,
        },
      ];

      const result = await vectorService.generateBatchEmbeddings(entities);

      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(3);
      result.data?.forEach((embeddingResult, index) => {
        expect(embeddingResult.entityId).toBe(entities[index].id);
        expect(embeddingResult.embedding).toBeInstanceOf(Float32Array);
      });
    });

    it('should handle large batches efficiently', async () => {
      const entities: Entity[] = Array.from({ length: 100 }, (_, i) => ({
        id: `entity-${i}`,
        type: 'Contact',
        name: `Entity ${i}`,
        properties: {
          first_name: `First${i}`,
          last_name: `Last${i}`,
        },
        confidence: 1.0,
        source: 'manual',
        is_current: true,
      }));

      const startTime = Date.now();
      const result = await vectorService.generateBatchEmbeddings(entities);
      const endTime = Date.now();

      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(100);
      expect(endTime - startTime).toBeLessThan(5000); // Should process 100 entities in less than 5 seconds
    });
  });

  describe('cosineSimilarity', () => {
    it('should calculate correct cosine similarity', () => {
      const vectorService = new VectorService(mockDb);

      // Test identical vectors
      const v1 = new Float32Array([1, 0, 0]);
      const v2 = new Float32Array([1, 0, 0]);
      const similarity1 = (vectorService as any).cosineSimilarity(v1, v2);
      expect(similarity1).toBeCloseTo(1.0);

      // Test orthogonal vectors
      const v3 = new Float32Array([1, 0, 0]);
      const v4 = new Float32Array([0, 1, 0]);
      const similarity2 = (vectorService as any).cosineSimilarity(v3, v4);
      expect(similarity2).toBeCloseTo(0.0);

      // Test opposite vectors
      const v5 = new Float32Array([1, 0, 0]);
      const v6 = new Float32Array([-1, 0, 0]);
      const similarity3 = (vectorService as any).cosineSimilarity(v5, v6);
      expect(similarity3).toBeCloseTo(-1.0);
    });

    it('should handle zero vectors', () => {
      const vectorService = new VectorService(mockDb);
      const v1 = new Float32Array([0, 0, 0]);
      const v2 = new Float32Array([1, 1, 1]);
      const similarity = (vectorService as any).cosineSimilarity(v1, v2);
      expect(similarity).toBe(0);
    });
  });

  describe('entityToText', () => {
    it('should convert contact entity to searchable text', () => {
      const vectorService = new VectorService(mockDb);
      const contact: Entity = {
        id: 'contact-1',
        type: 'Contact',
        name: 'John Doe',
        properties: {
          first_name: 'John',
          last_name: 'Doe',
          title: 'Software Engineer',
          company: 'Acme Corp',
          bio: 'Experienced developer',
          skills: ['JavaScript', 'TypeScript', 'React'],
        },
        confidence: 1.0,
        source: 'manual',
        is_current: true,
      };

      const text = (vectorService as any).entityToText(contact);

      expect(text).toContain('contact:John Doe');
      expect(text).toContain('name:John');
      expect(text).toContain('surname:Doe');
      expect(text).toContain('role:Software Engineer');
      expect(text).toContain('company:Acme Corp');
      expect(text).toContain('bio:Experienced developer');
      expect(text).toContain('skills:JavaScript TypeScript React');
    });

    it('should convert company entity to searchable text', () => {
      const vectorService = new VectorService(mockDb);
      const company: Entity = {
        id: 'company-1',
        type: 'Company',
        name: 'Acme Corp',
        properties: {
          company_name: 'Acme Corporation',
          industry: 'Technology',
          description: 'Leading tech company',
          products: ['Software', 'Hardware'],
          company_size: '100-500',
        },
        confidence: 1.0,
        source: 'manual',
        is_current: true,
      };

      const text = (vectorService as any).entityToText(company);

      expect(text).toContain('company:Acme Corp');
      expect(text).toContain('company:Acme Corporation');
      expect(text).toContain('industry:Technology');
      expect(text).toContain('about:Leading tech company');
      expect(text).toContain('products:Software Hardware');
      expect(text).toContain('size:100-500');
    });
  });
});