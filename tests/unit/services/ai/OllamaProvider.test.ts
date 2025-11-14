/**
 * OllamaProvider Unit Tests
 * Tests for Ollama AI provider implementation
 *
 * STRICT TDD: These tests MUST fail until implementation is complete
 * NO MOCKING - tests use real Ollama service (if available)
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import Database from 'better-sqlite3';
import { DatabaseService } from '../../../../src/services/DatabaseService';
import { KG_SCHEMA } from '../../../../src/database/schema';

// Import class that DOESN'T EXIST YET - tests will fail
import type { AIProvider } from '../../../../src/services/ai/types';
import { OllamaProvider } from '../../../../src/services/ai/OllamaProvider';

describe('OllamaProvider - TDD Failing Tests', () => {
  let db: Database.Database;
  let dbService: DatabaseService;
  let provider: OllamaProvider;
  let ollamaAvailable: boolean;

  beforeEach(async () => {
    // Create real in-memory SQLite database
    db = new Database(':memory:');
    db.pragma('foreign_keys = ON');
    db.exec(KG_SCHEMA);

    // Create real DatabaseService
    dbService = new DatabaseService(db);
    await dbService.initialize();

    // Try to create OllamaProvider (will fail - class doesn't exist)
    provider = new OllamaProvider(dbService);

    // Check if Ollama is actually available on the system
    ollamaAvailable = await provider.isAvailable();
  });

  afterEach(() => {
    if (db) {
      db.close();
    }
  });

  describe('Provider Interface Implementation', () => {
    it('should implement AIProvider interface', () => {
      expect(provider).toBeDefined();
      expect(provider.name).toBe('ollama');
      expect(typeof provider.initialize).toBe('function');
      expect(typeof provider.isAvailable).toBe('function');
      expect(typeof provider.generateEmbedding).toBe('function');
      expect(typeof provider.extractEntities).toBe('function');
      expect(typeof provider.analyzeForDuplication).toBe('function');
      expect(typeof provider.chat).toBe('function');
    });

    it('should detect if Ollama is available on system', async () => {
      const available = await provider.isAvailable();

      // Should return boolean based on whether localhost:11434 responds
      expect(typeof available).toBe('boolean');
    });

    it('should initialize successfully when Ollama is available', async () => {
      if (ollamaAvailable) {
        await expect(provider.initialize()).resolves.not.toThrow();
      } else {
        // Should handle gracefully when not available
        await expect(provider.initialize()).resolves.not.toThrow();
      }
    });

    it('should check for system Ollama at localhost:11434', async () => {
      const available = await provider.isAvailable();

      // Should attempt to connect to default Ollama port
      expect(typeof available).toBe('boolean');
    });
  });

  describe('Embedding Generation', () => {
    it('should generate embeddings when Ollama is available', async () => {
      if (!ollamaAvailable) {
        return; // Skip if Ollama not available
      }

      await provider.initialize();

      const embedding = await provider.generateEmbedding('test text');

      expect(embedding).toBeDefined();
      expect(Array.isArray(embedding) || embedding instanceof Float32Array).toBe(true);
      expect(embedding.length).toBeGreaterThan(0);
    });

    it('should use nomic-embed-text model by default', async () => {
      if (!ollamaAvailable) return;

      await provider.initialize();

      const modelInfo = await provider.getModelInfo();

      expect(modelInfo.embeddingModel).toContain('nomic-embed');
    });

    it('should generate consistent embeddings for same text', async () => {
      if (!ollamaAvailable) return;

      await provider.initialize();

      const embedding1 = await provider.generateEmbedding('consistent text');
      const embedding2 = await provider.generateEmbedding('consistent text');

      // Should be identical or very close
      expect(embedding1.length).toBe(embedding2.length);

      // Calculate similarity
      let dotProduct = 0;
      for (let i = 0; i < embedding1.length; i++) {
        dotProduct += embedding1[i] * embedding2[i];
      }

      // Should be very similar (>0.99)
      expect(dotProduct).toBeGreaterThan(0.99);
    });

    it('should handle empty text input', async () => {
      if (!ollamaAvailable) return;

      await provider.initialize();

      const embedding = await provider.generateEmbedding('');

      expect(embedding).toBeDefined();
      expect(embedding.length).toBeGreaterThan(0);
    });

    it('should handle very long text input', async () => {
      if (!ollamaAvailable) return;

      await provider.initialize();

      const longText = 'word '.repeat(1000);
      const embedding = await provider.generateEmbedding(longText);

      expect(embedding).toBeDefined();
      expect(embedding.length).toBeGreaterThan(0);
    });

    it('should throw meaningful error when Ollama unavailable', async () => {
      if (ollamaAvailable) return;

      await provider.initialize();

      await expect(
        provider.generateEmbedding('test')
      ).rejects.toThrow(/ollama.*not available|not running/i);
    });
  });

  describe('Entity Extraction', () => {
    it('should extract entities using Llama model', async () => {
      if (!ollamaAvailable) return;

      await provider.initialize();

      const text = 'John Doe (john@example.com) works at Acme Corp as CEO.';
      const entities = await provider.extractEntities(text, ['Contact', 'Company', 'Email']);

      expect(Array.isArray(entities)).toBe(true);
      expect(entities.length).toBeGreaterThan(0);

      // Llama should extract contact at minimum
      const types = entities.map(e => e.type);
      expect(types).toContain('Contact');
    });

    it('should return structured entities with proper validation', async () => {
      if (!ollamaAvailable) return;

      await provider.initialize();

      const text = 'Jane Smith works at Tech Inc.';
      const entities = await provider.extractEntities(text, ['Contact', 'Company']);

      entities.forEach(entity => {
        expect(entity).toHaveProperty('type');
        expect(entity).toHaveProperty('name');
        expect(entity).toHaveProperty('properties');
        expect(typeof entity.type).toBe('string');
        expect(typeof entity.name).toBe('string');
        expect(typeof entity.properties).toBe('object');
      });
    });

    it('should use JSON structured output from Llama', async () => {
      if (!ollamaAvailable) return;

      await provider.initialize();

      const text = 'Contact: john@example.com, Company: Acme Corp';
      const entities = await provider.extractEntities(text, ['Contact', 'Company', 'Email']);

      // Should return valid entity structures (parsed from JSON)
      expect(Array.isArray(entities)).toBe(true);
    });

    it('should handle extraction errors gracefully', async () => {
      if (!ollamaAvailable) return;

      await provider.initialize();

      // Even with empty/malformed text, should return empty array
      const entities = await provider.extractEntities('', ['Contact']);

      expect(Array.isArray(entities)).toBe(true);
    });

    it('should support custom entity types', async () => {
      if (!ollamaAvailable) return;

      await provider.initialize();

      const text = 'Meeting scheduled for 2024-01-15 at 2pm via Zoom';
      const entities = await provider.extractEntities(text, ['Meeting', 'VideoConferencePlatform']);

      expect(Array.isArray(entities)).toBe(true);
    });
  });

  describe('Deduplication Analysis', () => {
    it('should analyze entities with embeddings + LLM reasoning', async () => {
      if (!ollamaAvailable) return;

      await provider.initialize();

      const text1 = 'John Doe john@example.com';
      const text2 = 'J. Doe john@example.com';

      const result = await provider.analyzeForDuplication(text1, text2);

      expect(result).toBeDefined();
      expect(result).toHaveProperty('isDuplicate');
      expect(result).toHaveProperty('confidence');
      expect(result).toHaveProperty('reasoning');
      expect(typeof result.reasoning).toBe('string');
      expect(result.reasoning!.length).toBeGreaterThan(0);
    });

    it('should provide detailed reasoning for duplicates', async () => {
      if (!ollamaAvailable) return;

      await provider.initialize();

      const text1 = 'john@example.com John Doe';
      const text2 = 'john@example.com J. Doe';

      const result = await provider.analyzeForDuplication(text1, text2);

      // Ollama should provide explanation
      expect(result.reasoning).toBeTruthy();
      expect(result.reasoning).toContain('email' || 'same' || 'duplicate');
    });

    it('should combine embedding similarity with LLM analysis', async () => {
      if (!ollamaAvailable) return;

      await provider.initialize();

      const text1 = 'Software Engineer';
      const text2 = 'Engineer in software';

      const result = await provider.analyzeForDuplication(text1, text2);

      // Should use both embeddings and LLM reasoning
      expect(result.confidence).toBeGreaterThanOrEqual(0);
      expect(result.confidence).toBeLessThanOrEqual(1);
      expect(result.reasoning).toBeDefined();
    });

    it('should detect obvious duplicates with high confidence', async () => {
      if (!ollamaAvailable) return;

      await provider.initialize();

      const text = 'identical text';

      const result = await provider.analyzeForDuplication(text, text);

      expect(result.isDuplicate).toBe(true);
      expect(result.confidence).toBeGreaterThan(0.9);
    });

    it('should detect non-duplicates with reasoning', async () => {
      if (!ollamaAvailable) return;

      await provider.initialize();

      const text1 = 'John Doe john@example.com';
      const text2 = 'Jane Smith jane@different.com';

      const result = await provider.analyzeForDuplication(text1, text2);

      expect(result.isDuplicate).toBe(false);
      expect(result.reasoning).toBeTruthy();
    });
  });

  describe('Chat Interface', () => {
    it('should support chat interface with Llama model', async () => {
      if (!ollamaAvailable) return;

      await provider.initialize();

      const response = await provider.chat([
        { role: 'user', content: 'Say hello' }
      ]);

      expect(response).toBeDefined();
      expect(typeof response).toBe('string');
      expect(response.length).toBeGreaterThan(0);
    });

    it('should maintain conversation context', async () => {
      if (!ollamaAvailable) return;

      await provider.initialize();

      const messages = [
        { role: 'user', content: 'My name is John' },
        { role: 'assistant', content: 'Hello John!' },
        { role: 'user', content: 'What is my name?' }
      ];

      const response = await provider.chat(messages);

      // Should reference John in response
      expect(response.toLowerCase()).toContain('john');
    });

    it('should handle multi-turn conversations', async () => {
      if (!ollamaAvailable) return;

      await provider.initialize();

      const response1 = await provider.chat([
        { role: 'user', content: 'Count to 3' }
      ]);

      expect(response1).toBeDefined();

      const response2 = await provider.chat([
        { role: 'user', content: 'Count to 3' },
        { role: 'assistant', content: response1 },
        { role: 'user', content: 'Now count backwards' }
      ]);

      expect(response2).toBeDefined();
    });

    it('should support system prompts', async () => {
      if (!ollamaAvailable) return;

      await provider.initialize();

      const response = await provider.chat([
        { role: 'system', content: 'You are a helpful CRM assistant. Always be concise.' },
        { role: 'user', content: 'Explain what a contact is' }
      ]);

      expect(response).toBeDefined();
      expect(response.length).toBeGreaterThan(0);
    });

    it('should throw error when Ollama unavailable', async () => {
      if (ollamaAvailable) return;

      await provider.initialize();

      await expect(
        provider.chat([{ role: 'user', content: 'test' }])
      ).rejects.toThrow(/ollama.*not available/i);
    });
  });

  describe('Model Management', () => {
    it('should check if required models are available', async () => {
      if (!ollamaAvailable) return;

      await provider.initialize();

      const hasEmbeddingModel = await provider.isModelAvailable('nomic-embed-text');
      const hasChatModel = await provider.isModelAvailable('llama3');

      expect(typeof hasEmbeddingModel).toBe('boolean');
      expect(typeof hasChatModel).toBe('boolean');
    });

    it('should list available models', async () => {
      if (!ollamaAvailable) return;

      await provider.initialize();

      const models = await provider.listAvailableModels();

      expect(Array.isArray(models)).toBe(true);
    });

    it('should report model information', async () => {
      if (!ollamaAvailable) return;

      await provider.initialize();

      const info = await provider.getModelInfo();

      expect(info).toBeDefined();
      expect(info.embeddingModel).toBeDefined();
      expect(info.chatModel).toBeDefined();
    });

    it('should allow specifying custom models', async () => {
      if (!ollamaAvailable) return;

      // Create provider with custom config
      const customProvider = new OllamaProvider(dbService, {
        embeddingModel: 'nomic-embed-text',
        chatModel: 'llama3',
        host: 'http://localhost:11434'
      });

      await customProvider.initialize();

      const info = await customProvider.getModelInfo();
      expect(info.embeddingModel).toBe('nomic-embed-text');
      expect(info.chatModel).toBe('llama3');
    });
  });

  describe('Error Handling', () => {
    it('should handle Ollama service unavailable', async () => {
      if (ollamaAvailable) return;

      await provider.initialize();

      await expect(
        provider.generateEmbedding('test')
      ).rejects.toThrow();
    });

    it('should handle model not found errors', async () => {
      if (!ollamaAvailable) return;

      await provider.initialize();

      // Try to use non-existent model
      const customProvider = new OllamaProvider(dbService, {
        embeddingModel: 'nonexistent-model'
      });

      await customProvider.initialize();

      await expect(
        customProvider.generateEmbedding('test')
      ).rejects.toThrow(/model.*not found/i);
    });

    it('should handle network errors gracefully', async () => {
      // Create provider pointing to non-existent host
      const badProvider = new OllamaProvider(dbService, {
        host: 'http://localhost:99999'
      });

      const available = await badProvider.isAvailable();
      expect(available).toBe(false);
    });

    it('should handle concurrent requests', async () => {
      if (!ollamaAvailable) return;

      await provider.initialize();

      const promises = [
        provider.generateEmbedding('text 1'),
        provider.generateEmbedding('text 2'),
        provider.generateEmbedding('text 3'),
      ];

      const results = await Promise.all(promises);

      expect(results).toHaveLength(3);
      results.forEach(embedding => {
        expect(embedding.length).toBeGreaterThan(0);
      });
    });
  });

  describe('Performance', () => {
    it('should generate embeddings reasonably fast', async () => {
      if (!ollamaAvailable) return;

      await provider.initialize();

      const startTime = Date.now();
      await provider.generateEmbedding('test text for performance');
      const endTime = Date.now();

      // Should complete in reasonable time (< 5 seconds)
      expect(endTime - startTime).toBeLessThan(5000);
    });

    it('should handle batch operations efficiently', async () => {
      if (!ollamaAvailable) return;

      await provider.initialize();

      const texts = Array.from({ length: 10 }, (_, i) => `text ${i}`);

      const startTime = Date.now();
      const results = await Promise.all(
        texts.map(text => provider.generateEmbedding(text))
      );
      const endTime = Date.now();

      expect(results).toHaveLength(10);

      // Should handle 10 requests in reasonable time
      expect(endTime - startTime).toBeLessThan(30000);
    });
  });
});
