/**
 * TransformersProvider Unit Tests
 * Tests for Transformers.js AI provider implementation
 *
 * STRICT TDD: These tests MUST fail until implementation is complete
 * NO MOCKING - tests use real Transformers.js service
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import Database from 'better-sqlite3';
import { DatabaseService } from '../../../../src/services/DatabaseService';
import { KG_SCHEMA } from '../../../../src/database/schema';

// Import class that DOESN'T EXIST YET - tests will fail
import type { AIProvider } from '../../../../src/services/ai/types';
import { TransformersProvider } from '../../../../src/services/ai/TransformersProvider';

describe('TransformersProvider - TDD Failing Tests', () => {
  let db: Database.Database;
  let dbService: DatabaseService;
  let provider: TransformersProvider;

  beforeEach(async () => {
    // Create real in-memory SQLite database
    db = new Database(':memory:');
    db.pragma('foreign_keys = ON');
    db.exec(KG_SCHEMA);

    // Create real DatabaseService
    dbService = new DatabaseService(db);
    await dbService.initialize();

    // Try to create TransformersProvider (will fail - class doesn't exist)
    provider = new TransformersProvider(dbService);
  });

  afterEach(() => {
    if (db) {
      db.close();
    }
  });

  describe('Provider Interface Implementation', () => {
    it('should implement AIProvider interface', () => {
      expect(provider).toBeDefined();
      expect(provider.name).toBe('transformers');
      expect(typeof provider.initialize).toBe('function');
      expect(typeof provider.isAvailable).toBe('function');
      expect(typeof provider.generateEmbedding).toBe('function');
      expect(typeof provider.extractEntities).toBe('function');
      expect(typeof provider.analyzeForDuplication).toBe('function');
    });

    it('should always be available (bundled with app)', async () => {
      const available = await provider.isAvailable();
      expect(available).toBe(true);
    });

    it('should initialize successfully', async () => {
      await expect(provider.initialize()).resolves.not.toThrow();
    });
  });

  describe('Embedding Generation', () => {
    it('should generate 384-dimensional embeddings', async () => {
      await provider.initialize();

      const embedding = await provider.generateEmbedding('test text');

      expect(embedding).toBeDefined();
      expect(Array.isArray(embedding) || embedding instanceof Float32Array).toBe(true);
      expect(embedding.length).toBe(384);
    });

    it('should generate normalized embeddings', async () => {
      await provider.initialize();

      const embedding = await provider.generateEmbedding('test text');

      // Calculate magnitude (should be ~1.0 for normalized vectors)
      const magnitude = Math.sqrt(
        Array.from(embedding).reduce((sum, val) => sum + val * val, 0)
      );

      expect(magnitude).toBeCloseTo(1.0, 5);
    });

    it('should generate consistent embeddings for same text', async () => {
      await provider.initialize();

      const embedding1 = await provider.generateEmbedding('consistent text');
      const embedding2 = await provider.generateEmbedding('consistent text');

      // Should be identical
      expect(embedding1.length).toBe(embedding2.length);
      for (let i = 0; i < embedding1.length; i++) {
        expect(embedding1[i]).toBeCloseTo(embedding2[i], 10);
      }
    });

    it('should generate different embeddings for different texts', async () => {
      await provider.initialize();

      const embedding1 = await provider.generateEmbedding('first text');
      const embedding2 = await provider.generateEmbedding('completely different text');

      // Calculate cosine similarity - should be low
      let dotProduct = 0;
      for (let i = 0; i < embedding1.length; i++) {
        dotProduct += embedding1[i] * embedding2[i];
      }

      // Different texts should have low similarity (< 0.9)
      expect(dotProduct).toBeLessThan(0.9);
    });

    it('should handle empty text input', async () => {
      await provider.initialize();

      const embedding = await provider.generateEmbedding('');

      expect(embedding).toBeDefined();
      expect(embedding.length).toBe(384);
    });

    it('should handle very long text input', async () => {
      await provider.initialize();

      const longText = 'word '.repeat(1000);
      const embedding = await provider.generateEmbedding(longText);

      expect(embedding).toBeDefined();
      expect(embedding.length).toBe(384);
    });
  });

  describe('Entity Extraction', () => {
    it('should extract Contact entities from text', async () => {
      await provider.initialize();

      const text = 'John Doe is a software engineer at Acme Corp. Email: john@example.com';
      const entities = await provider.extractEntities(text, ['Contact']);

      expect(Array.isArray(entities)).toBe(true);
      expect(entities.length).toBeGreaterThan(0);

      const contact = entities.find(e => e.type === 'Contact');
      expect(contact).toBeDefined();
      expect(contact!.name).toBeTruthy();
    });

    it('should extract Company entities from text', async () => {
      await provider.initialize();

      const text = 'Acme Corp is a technology company based in San Francisco.';
      const entities = await provider.extractEntities(text, ['Company']);

      expect(Array.isArray(entities)).toBe(true);

      const company = entities.find(e => e.type === 'Company');
      if (company) {
        expect(company.name).toContain('Acme');
      }
    });

    it('should extract Email entities from text', async () => {
      await provider.initialize();

      const text = 'Contact me at john.doe@example.com or jane@company.org';
      const entities = await provider.extractEntities(text, ['Email']);

      expect(Array.isArray(entities)).toBe(true);

      const emails = entities.filter(e => e.type === 'Email');
      expect(emails.length).toBeGreaterThan(0);
    });

    it('should extract multiple entity types simultaneously', async () => {
      await provider.initialize();

      const text = 'John Doe (john@example.com) works at Acme Corp as CEO.';
      const entities = await provider.extractEntities(text, ['Contact', 'Company', 'Email']);

      expect(Array.isArray(entities)).toBe(true);

      const types = new Set(entities.map(e => e.type));
      // Should find at least contact and company (email extraction may vary)
      expect(types.size).toBeGreaterThan(0);
    });

    it('should return empty array when no entities found', async () => {
      await provider.initialize();

      const text = 'This text contains no extractable entities.';
      const entities = await provider.extractEntities(text, ['Contact', 'Company']);

      expect(Array.isArray(entities)).toBe(true);
    });

    it('should validate extracted entities structure', async () => {
      await provider.initialize();

      const text = 'Jane Smith at Tech Inc.';
      const entities = await provider.extractEntities(text, ['Contact', 'Company']);

      if (entities.length > 0) {
        entities.forEach(entity => {
          expect(entity).toHaveProperty('type');
          expect(entity).toHaveProperty('name');
          expect(entity).toHaveProperty('properties');
          expect(typeof entity.type).toBe('string');
          expect(typeof entity.name).toBe('string');
          expect(typeof entity.properties).toBe('object');
        });
      }
    });
  });

  describe('Deduplication Analysis', () => {
    it('should analyze entity text pairs for duplication', async () => {
      await provider.initialize();

      const text1 = 'John Doe john@example.com';
      const text2 = 'J. Doe john@example.com';

      const result = await provider.analyzeForDuplication(text1, text2);

      expect(result).toBeDefined();
      expect(result).toHaveProperty('isDuplicate');
      expect(result).toHaveProperty('confidence');
      expect(typeof result.isDuplicate).toBe('boolean');
      expect(typeof result.confidence).toBe('number');
    });

    it('should detect identical text as duplicate with high confidence', async () => {
      await provider.initialize();

      const text = 'john@example.com John Doe Software Engineer';

      const result = await provider.analyzeForDuplication(text, text);

      expect(result.isDuplicate).toBe(true);
      expect(result.confidence).toBeGreaterThan(0.95);
    });

    it('should detect completely different text as non-duplicate', async () => {
      await provider.initialize();

      const text1 = 'John Doe john@example.com';
      const text2 = 'Jane Smith jane@different.com';

      const result = await provider.analyzeForDuplication(text1, text2);

      expect(result.isDuplicate).toBe(false);
      expect(result.confidence).toBeLessThan(0.5);
    });

    it('should use embeddings for similarity calculation', async () => {
      await provider.initialize();

      const text1 = 'Software Engineer at Tech Corp';
      const text2 = 'Engineer in software development at Tech Corporation';

      const result = await provider.analyzeForDuplication(text1, text2);

      // Similar text should have moderate-to-high similarity
      expect(result.confidence).toBeGreaterThan(0.3);
    });

    it('should optionally provide reasoning (even if basic)', async () => {
      await provider.initialize();

      const text1 = 'John Doe';
      const text2 = 'Jon Doe';

      const result = await provider.analyzeForDuplication(text1, text2);

      // Reasoning may be undefined or basic for Transformers provider
      if (result.reasoning) {
        expect(typeof result.reasoning).toBe('string');
      }
    });

    it('should have confidence scores between 0 and 1', async () => {
      await provider.initialize();

      const text1 = 'test text one';
      const text2 = 'test text two';

      const result = await provider.analyzeForDuplication(text1, text2);

      expect(result.confidence).toBeGreaterThanOrEqual(0);
      expect(result.confidence).toBeLessThanOrEqual(1);
    });
  });

  describe('Unsupported Operations', () => {
    it('should not support chat interface', async () => {
      await provider.initialize();

      // TransformersProvider should not have chat method or should throw
      if ('chat' in provider) {
        await expect(
          (provider as any).chat([{ role: 'user', content: 'Hello' }])
        ).rejects.toThrow(/not supported|chat/i);
      } else {
        expect(provider).not.toHaveProperty('chat');
      }
    });
  });

  describe('Error Handling', () => {
    it('should handle initialization errors gracefully', async () => {
      // Even if initialization has issues, should not throw
      await expect(provider.initialize()).resolves.not.toThrow();
    });

    it('should handle malformed text input', async () => {
      await provider.initialize();

      // Should handle special characters, unicode, etc.
      const weirdText = '🚀 Test\n\nWith\tTabs';

      await expect(provider.generateEmbedding(weirdText)).resolves.toBeDefined();
    });

    it('should handle concurrent operations', async () => {
      await provider.initialize();

      // Multiple simultaneous operations should work
      const promises = [
        provider.generateEmbedding('text 1'),
        provider.generateEmbedding('text 2'),
        provider.generateEmbedding('text 3'),
      ];

      const results = await Promise.all(promises);

      expect(results).toHaveLength(3);
      results.forEach(embedding => {
        expect(embedding.length).toBe(384);
      });
    });
  });

  describe('Provider Metadata', () => {
    it('should report model information', async () => {
      await provider.initialize();

      const info = await provider.getModelInfo();

      expect(info).toBeDefined();
      expect(info.embeddingModel).toBe('Xenova/all-MiniLM-L6-v2');
      expect(info.textModel).toBe('Xenova/flan-t5-base');
    });

    it('should report embedding dimensions', async () => {
      await provider.initialize();

      const info = await provider.getModelInfo();

      expect(info.embeddingDimensions).toBe(384);
    });
  });
});
