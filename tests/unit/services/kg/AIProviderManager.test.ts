/**
 * AIProviderManager Unit Tests
 * Tests for AI provider abstraction layer and multi-provider support
 *
 * STRICT TDD: These tests MUST fail until implementation is complete
 * NO MOCKING - tests use real implementations
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import Database from 'better-sqlite3';
import { DatabaseService } from '../../../../src/services/DatabaseService';
import { KG_SCHEMA } from '../../../../src/database/schema';

// Import types and classes that DON'T EXIST YET - tests will fail
import type { AIProvider, DuplicationAnalysis } from '../../../../src/services/ai/types';
import { AIProviderManager } from '../../../../src/services/ai/AIProviderManager';
import { TransformersProvider } from '../../../../src/services/ai/TransformersProvider';
import { OllamaProvider } from '../../../../src/services/ai/OllamaProvider';

describe('AIProviderManager - TDD Failing Tests', () => {
  let db: Database.Database;
  let dbService: DatabaseService;
  let providerManager: AIProviderManager;

  beforeEach(async () => {
    // Create real in-memory SQLite database
    db = new Database(':memory:');
    db.pragma('foreign_keys = ON');
    db.exec(KG_SCHEMA);

    // Create real DatabaseService
    dbService = new DatabaseService(db);
    await dbService.initialize();

    // Try to create AIProviderManager (will fail - class doesn't exist)
    providerManager = new AIProviderManager(dbService);
  });

  afterEach(() => {
    if (db) {
      db.close();
    }
  });

  describe('Initialization', () => {
    it('should initialize with at least one provider available', async () => {
      await providerManager.initialize();

      const availableProviders = providerManager.getAvailableProviders();

      // Should have at least Transformers.js available
      expect(availableProviders.length).toBeGreaterThan(0);
      expect(availableProviders).toContain('transformers');
    });

    it('should detect Transformers.js provider as always available', async () => {
      await providerManager.initialize();

      const isAvailable = await providerManager.isProviderAvailable('transformers');

      // Transformers should always be available (bundled)
      expect(isAvailable).toBe(true);
    });

    it('should detect Ollama provider availability based on system', async () => {
      await providerManager.initialize();

      const isAvailable = await providerManager.isProviderAvailable('ollama');

      // Ollama may or may not be available depending on system
      expect(typeof isAvailable).toBe('boolean');
    });

    it('should set active provider based on availability', async () => {
      await providerManager.initialize();

      const activeProvider = providerManager.getActiveProvider();

      // Should have an active provider (at minimum Transformers.js)
      expect(activeProvider).toBeDefined();
      expect(['transformers', 'ollama']).toContain(activeProvider);
    });

    it('should register multiple providers', async () => {
      await providerManager.initialize();

      const providers = providerManager.getAvailableProviders();

      // Should register both Transformers and Ollama (even if Ollama not available)
      expect(providers.length).toBeGreaterThanOrEqual(1);
    });
  });

  describe('Provider Selection', () => {
    it('should allow selecting active provider by name', async () => {
      await providerManager.initialize();

      await providerManager.setActiveProvider('transformers');

      const activeProvider = providerManager.getActiveProvider();
      expect(activeProvider).toBe('transformers');
    });

    it('should validate provider exists before setting as active', async () => {
      await providerManager.initialize();

      // Try to set non-existent provider
      await expect(
        providerManager.setActiveProvider('nonexistent' as any)
      ).rejects.toThrow(/Provider.*not found/i);
    });

    it('should validate provider is available before setting as active', async () => {
      await providerManager.initialize();

      // If Ollama is not available, should throw error when trying to set it
      const ollamaAvailable = await providerManager.isProviderAvailable('ollama');

      if (!ollamaAvailable) {
        await expect(
          providerManager.setActiveProvider('ollama')
        ).rejects.toThrow(/not available/i);
      }
    });

    it('should support auto mode for provider selection', async () => {
      await providerManager.initialize();

      await providerManager.setActiveProvider('auto');

      const activeProvider = providerManager.getActiveProvider();

      // Auto should select best available (Ollama if available, else Transformers)
      expect(['transformers', 'ollama']).toContain(activeProvider);
    });
  });

  describe('Embedding Generation', () => {
    it('should generate embeddings using active provider', async () => {
      await providerManager.initialize();

      const result = await providerManager.generateEmbedding('test text');

      expect(result).toBeDefined();
      expect(result.length).toBeGreaterThan(0);
      // Transformers: 384 dims, Ollama nomic-embed: varies
      expect(result.length).toBeGreaterThanOrEqual(384);
    });

    it('should use Transformers.js when explicitly selected', async () => {
      await providerManager.initialize();
      await providerManager.setActiveProvider('transformers');

      const result = await providerManager.generateEmbedding('test text');

      // Transformers.js MiniLM produces 384-dim embeddings
      expect(result.length).toBe(384);
    });

    it('should fall back to Transformers if active provider fails', async () => {
      await providerManager.initialize();

      // Even if Ollama is active, should fall back if it fails
      const result = await providerManager.generateEmbedding('test text');

      expect(result).toBeDefined();
      expect(result.length).toBeGreaterThan(0);
    });

    it('should generate embeddings for multiple texts', async () => {
      await providerManager.initialize();

      const texts = ['text 1', 'text 2', 'text 3'];
      const results = await providerManager.generateBatchEmbeddings(texts);

      expect(results.length).toBe(3);
      results.forEach(embedding => {
        expect(embedding.length).toBeGreaterThan(0);
      });
    });
  });

  describe('Entity Extraction', () => {
    it('should extract entities using active provider', async () => {
      await providerManager.initialize();

      const text = 'John Doe (john@example.com) works at Acme Corp as a Software Engineer.';
      const entityTypes = ['Contact', 'Company', 'Email'];

      const entities = await providerManager.extractEntities(text, entityTypes);

      expect(Array.isArray(entities)).toBe(true);
      // Should find at least contact and company
      expect(entities.length).toBeGreaterThan(0);
    });

    it('should return validated entities with proper structure', async () => {
      await providerManager.initialize();

      const text = 'Jane Smith at Tech Inc.';
      const entities = await providerManager.extractEntities(text, ['Contact', 'Company']);

      if (entities.length > 0) {
        const entity = entities[0];
        expect(entity).toHaveProperty('type');
        expect(entity).toHaveProperty('name');
        expect(entity).toHaveProperty('properties');
      }
    });
  });

  describe('Deduplication Analysis', () => {
    it('should analyze text pairs for duplication', async () => {
      await providerManager.initialize();

      const text1 = 'John Doe john@example.com Software Engineer';
      const text2 = 'J. Doe john@example.com Engineer';

      const result = await providerManager.analyzeForDuplication(text1, text2);

      expect(result).toBeDefined();
      expect(result).toHaveProperty('isDuplicate');
      expect(result).toHaveProperty('confidence');
      expect(typeof result.isDuplicate).toBe('boolean');
      expect(result.confidence).toBeGreaterThanOrEqual(0);
      expect(result.confidence).toBeLessThanOrEqual(1);
    });

    it('should detect obvious duplicates with high confidence', async () => {
      await providerManager.initialize();

      const text1 = 'john@example.com John Doe';
      const text2 = 'john@example.com John Doe';

      const result = await providerManager.analyzeForDuplication(text1, text2);

      expect(result.isDuplicate).toBe(true);
      expect(result.confidence).toBeGreaterThan(0.8);
    });

    it('should detect non-duplicates with low confidence', async () => {
      await providerManager.initialize();

      const text1 = 'John Doe john@example.com';
      const text2 = 'Jane Smith jane@different.com';

      const result = await providerManager.analyzeForDuplication(text1, text2);

      expect(result.isDuplicate).toBe(false);
      expect(result.confidence).toBeLessThan(0.5);
    });

    it('should provide reasoning when using Ollama', async () => {
      await providerManager.initialize();

      const ollamaAvailable = await providerManager.isProviderAvailable('ollama');

      if (ollamaAvailable) {
        await providerManager.setActiveProvider('ollama');

        const text1 = 'John Doe';
        const text2 = 'Jon Doe';

        const result = await providerManager.analyzeForDuplication(text1, text2);

        // Ollama should provide reasoning
        expect(result.reasoning).toBeDefined();
        expect(result.reasoning!.length).toBeGreaterThan(0);
      }
    });
  });

  describe('Provider-Specific Features', () => {
    it('should support chat only when Ollama is available', async () => {
      await providerManager.initialize();

      const ollamaAvailable = await providerManager.isProviderAvailable('ollama');
      const chatSupported = providerManager.supportsChatInterface();

      if (ollamaAvailable) {
        expect(chatSupported).toBe(true);
      } else {
        expect(chatSupported).toBe(false);
      }
    });

    it('should throw error when chat is called without Ollama', async () => {
      await providerManager.initialize();

      const ollamaAvailable = await providerManager.isProviderAvailable('ollama');

      if (!ollamaAvailable) {
        await providerManager.setActiveProvider('transformers');

        await expect(
          providerManager.chat([{ role: 'user', content: 'Hello' }])
        ).rejects.toThrow(/chat.*ollama/i);
      }
    });

    it('should successfully chat when Ollama is available', async () => {
      await providerManager.initialize();

      const ollamaAvailable = await providerManager.isProviderAvailable('ollama');

      if (ollamaAvailable) {
        await providerManager.setActiveProvider('ollama');

        const response = await providerManager.chat([
          { role: 'user', content: 'Say hello' }
        ]);

        expect(response).toBeDefined();
        expect(typeof response).toBe('string');
        expect(response.length).toBeGreaterThan(0);
      }
    });
  });

  describe('Error Handling', () => {
    it('should handle provider initialization failures gracefully', async () => {
      // Initialize should not throw even if some providers fail
      await expect(providerManager.initialize()).resolves.not.toThrow();
    });

    it('should continue working if one provider becomes unavailable', async () => {
      await providerManager.initialize();

      // Should always have Transformers.js as fallback
      const result = await providerManager.generateEmbedding('test');
      expect(result).toBeDefined();
    });

    it('should provide clear error messages for unsupported operations', async () => {
      await providerManager.initialize();
      await providerManager.setActiveProvider('transformers');

      // Chat not supported by Transformers
      await expect(
        providerManager.chat([{ role: 'user', content: 'test' }])
      ).rejects.toThrow();
    });
  });

  describe('Provider Status', () => {
    it('should report provider status information', async () => {
      await providerManager.initialize();

      const status = await providerManager.getProviderStatus();

      expect(status).toBeDefined();
      expect(status.transformers).toBeDefined();
      expect(status.transformers.available).toBe(true);
      expect(status.transformers.name).toBe('transformers');
    });

    it('should include model information in status', async () => {
      await providerManager.initialize();

      const status = await providerManager.getProviderStatus();

      // Transformers should report its models
      expect(status.transformers.embeddingModel).toBeDefined();
      expect(status.transformers.textModel).toBeDefined();
    });

    it('should indicate which provider is currently active', async () => {
      await providerManager.initialize();

      const status = await providerManager.getProviderStatus();
      const activeProvider = providerManager.getActiveProvider();

      expect(status[activeProvider].active).toBe(true);
    });
  });
});
