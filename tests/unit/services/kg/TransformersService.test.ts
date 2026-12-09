/**
 * TransformersService Unit Tests
 * Tests for local AI model operations using Transformers.js
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { TransformersService } from '../../../../src/services/kg/TransformersService';
import type { DatabaseService } from '../../../../src/types/services';
import { createMockDatabase } from '../../../helpers/mockDatabase';
import { buildPromptServicesOverPipeline } from '../../../helpers/promptServicesOverPipeline';
import type { Entity } from '../../../../src/services/kg/EntityServiceFacade';

// Mock @huggingface/transformers module
vi.mock('@huggingface/transformers', () => ({
  pipeline: vi.fn(),
  env: {
    cacheDir: '',
    allowLocalModels: false,
  },
}));

describe('TransformersService', () => {
  let transformersService: TransformersService;
  let mockDb: any;
  let mockPipeline: any;
  let mockEmbeddingPipeline: any;
  let mockTextGenerationPipeline: any;

  beforeEach(async () => {
    // Setup mock database
    mockDb = createMockDatabase();

    // Mock embedding pipeline
    mockEmbeddingPipeline = vi.fn().mockResolvedValue({
      data: new Float32Array(384).fill(0.5), // Mock 384-dim embedding
    });

    // Mock text generation pipeline (Gemma chat-style output)
    mockTextGenerationPipeline = vi.fn().mockResolvedValue([
      {
        generated_text: [
          {
            role: 'assistant',
            content: 'This is a generated summary of the input text.',
          },
        ],
      },
    ]);

    // Mock pipeline factory function
    mockPipeline = vi.fn().mockImplementation((task: string) => {
      if (task === 'feature-extraction') {
        return Promise.resolve(mockEmbeddingPipeline);
      } else if (task === 'text-generation') {
        return Promise.resolve(mockTextGenerationPipeline);
      }
      return Promise.resolve(vi.fn());
    });

    // Mock the transformers module
    const { pipeline } = await import('@huggingface/transformers');
    (pipeline as any).mockImplementation(mockPipeline);

    // Initialize service
    transformersService = new TransformersService(mockDb as DatabaseService, {
      useLocalModels: true,
      embeddingModel: 'Xenova/all-MiniLM-L6-v2',
      textModel: 'onnx-community/gemma-3-1b-it-ONNX',
      cacheModels: true,
      modelsPath: './test-models',
    });

    await transformersService.initialize();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe('Service Initialization', () => {
    it('should initialize with models loaded', async () => {
      expect(transformersService).toBeDefined();

      // Verify pipeline was imported
      const { pipeline } = await import('@huggingface/transformers');
      expect(pipeline).toBeDefined();
    });

    it('should handle models not available (offline mode)', async () => {
      // Test that service returns appropriate error when models fail to load
      // by mocking embedding pipeline to fail

      mockEmbeddingPipeline.mockRejectedValueOnce(
        new Error('Models not available')
      );

      const result = await transformersService.generateEmbedding('test');

      // Should return error in ServiceResult
      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
    });

    it('should check isAvailable() status', async () => {
      // Service should be initialized and available
      expect(transformersService).toBeDefined();

      // Since service is properly mocked, operations should succeed
      const result = await transformersService.generateEmbedding('test');

      // With proper mocking, this should succeed
      // The service catches errors and returns ServiceResult with success: false
      expect(result).toBeDefined();
      expect(result.success).toBeDefined();
    });
  });

  describe('Text Generation (Gemma)', () => {
    it('should generate text from prompt using chat format', async () => {
      const prompt = 'Summarize: John Doe is a software engineer at Acme Corp.';

      const result = await transformersService.generateText(prompt);

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(typeof result.data).toBe('string');
      // Gemma uses chat message format: [{role: 'user', content: prompt}]
      expect(mockTextGenerationPipeline).toHaveBeenCalledWith(
        [{ role: 'user', content: prompt }],
        expect.objectContaining({
          max_new_tokens: 200,
          temperature: 0.3,
          return_full_text: false,
        })
      );
    });

    it('should handle long prompts (truncation)', async () => {
      const longPrompt = 'Summarize: ' + 'word '.repeat(1000); // Very long prompt

      mockTextGenerationPipeline.mockResolvedValue([
        {
          generated_text: [
            { role: 'assistant', content: 'Summary of long text.' },
          ],
        },
      ]);

      const result = await transformersService.generateText(longPrompt, {
        max_new_tokens: 100,
      });

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(mockTextGenerationPipeline).toHaveBeenCalled();
    });

    it('should return structured output', async () => {
      const jsonOutput = JSON.stringify({
        name: 'John Doe',
        title: 'Software Engineer',
      });

      mockTextGenerationPipeline.mockResolvedValue([
        {
          generated_text: [{ role: 'assistant', content: jsonOutput }],
        },
      ]);

      const result = await transformersService.generateText(
        'Extract person info from text',
        {
          return_json: true,
          max_new_tokens: 150,
        }
      );

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();

      // Should be valid JSON
      expect(() => JSON.parse(result.data!)).not.toThrow();
    });

    it('should handle generation errors', async () => {
      mockTextGenerationPipeline.mockRejectedValue(
        new Error('Generation failed')
      );

      const result = await transformersService.generateText('Test prompt');

      expect(result.success).toBe(false);
      expect(result.error).toContain('Generation failed');
    });
  });

  describe('Embedding Generation (MiniLM)', () => {
    it('should generate 384-dim embeddings', async () => {
      const text = 'John Doe Software Engineer';

      const result = await transformersService.generateEmbedding(text);

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data!.embedding).toBeInstanceOf(Float32Array);
      expect(result.data!.dimensions).toBe(384);
      expect(result.data!.model).toBe('Xenova/all-MiniLM-L6-v2');

      expect(mockEmbeddingPipeline).toHaveBeenCalledWith(
        text,
        expect.objectContaining({
          pooling: 'mean',
          normalize: true,
        })
      );
    });

    it('should batch embedding generation', async () => {
      const texts = [
        'John Doe',
        'Jane Smith',
        'Acme Corp',
        'Software Engineer',
      ];

      // Pipeline now receives the full batch array and returns a flat
      // Float32Array of shape [batchSize * dims]
      mockEmbeddingPipeline.mockResolvedValue({
        data: new Float32Array(384 * texts.length).fill(0.7),
      });

      const result = await transformersService.generateBatchEmbeddings(texts);

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data!.length).toBe(texts.length);

      // All embeddings should have correct dimensions
      result.data!.forEach((embeddingResult) => {
        expect(embeddingResult.embedding).toBeInstanceOf(Float32Array);
        expect(embeddingResult.dimensions).toBe(384);
      });

      // Pipeline should be called once with the full batch, not per-text
      expect(mockEmbeddingPipeline).toHaveBeenCalledTimes(1);
      expect(mockEmbeddingPipeline).toHaveBeenCalledWith(texts, {
        pooling: 'mean',
        normalize: true,
      });
    });

    it('should normalize embeddings', async () => {
      const mockEmbedding = new Float32Array(384);
      // Set some values (should be normalized by pipeline)
      for (let i = 0; i < 10; i++) {
        mockEmbedding[i] = Math.random();
      }

      mockEmbeddingPipeline.mockResolvedValue({
        data: mockEmbedding,
      });

      const result = await transformersService.generateEmbedding('test text');

      expect(result.success).toBe(true);
      expect(result.data!.embedding).toBeDefined();

      // Verify normalization was requested in pipeline call
      expect(mockEmbeddingPipeline).toHaveBeenCalledWith(
        'test text',
        expect.objectContaining({
          normalize: true,
        })
      );
    });

    it('should handle empty text input', async () => {
      mockEmbeddingPipeline.mockResolvedValue({
        data: new Float32Array(384).fill(0),
      });

      const result = await transformersService.generateEmbedding('');

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      // Should still return valid embedding (likely zeros)
    });
  });

  describe('Performance & Memory', () => {
    it('should handle batch processing efficiently', async () => {
      const batchSize = 100;
      const texts = Array.from({ length: batchSize }, (_, i) => `Text ${i}`);

      mockEmbeddingPipeline.mockResolvedValue({
        data: new Float32Array(384).fill(0.5),
      });

      const startTime = Date.now();
      const result = await transformersService.generateBatchEmbeddings(texts);
      const endTime = Date.now();

      expect(result.success).toBe(true);
      expect(result.data!.length).toBe(batchSize);

      // Should process in reasonable time (< 10s for mocked operations)
      expect(endTime - startTime).toBeLessThan(10000);
    });

    it('should clean up model resources on shutdown', async () => {
      await transformersService.cleanup();

      // Verify pipelines are cleaned up
      const result = await transformersService.generateEmbedding('test');

      // Should reinitialize pipeline
      expect(result.success).toBe(true);
    });
  });

  describe('Entity Embedding Integration', () => {
    it('should generate and store entity embedding', async () => {
      const entity: Entity = {
        id: 'entity-123',
        type: 'Contact',
        name: 'John Doe',
        properties: {
          first_name: 'John',
          last_name: 'Doe',
          email: 'john@example.com',
          title: 'Software Engineer',
        },
        is_current: 1,
        created_at: new Date(),
      };

      mockEmbeddingPipeline.mockResolvedValue({
        data: new Float32Array(384).fill(0.6),
      });

      mockDb.db.prepare().run.mockReturnValue({ changes: 1 });

      const result = await transformersService.generateEntityEmbedding(entity);

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data!.embedding).toBeInstanceOf(Float32Array);

      // Should have stored embedding in database
      expect(mockDb.db.prepare).toHaveBeenCalled();
    });

    it('should convert entity to searchable text', async () => {
      const contact: Entity = {
        id: 'contact-1',
        type: 'Contact',
        name: 'John Doe',
        properties: {
          first_name: 'John',
          last_name: 'Doe',
          email: 'john@example.com',
          company: 'Acme Corp',
          title: 'CEO',
        },
        is_current: 1,
        created_at: new Date(),
      };

      mockEmbeddingPipeline.mockResolvedValue({
        data: new Float32Array(384).fill(0.5),
      });

      const result = await transformersService.generateEntityEmbedding(contact);

      expect(result.success).toBe(true);

      // Verify embedding pipeline was called with combined text
      expect(mockEmbeddingPipeline).toHaveBeenCalled();
      const callArgs = mockEmbeddingPipeline.mock.calls[0];
      const combinedText = callArgs[0];

      // Should include key fields
      expect(combinedText).toContain('John Doe');
      expect(combinedText).toContain('Contact');
    });
  });

  describe('LLM generation is no longer exposed (Story 91.1, AD-29)', () => {
    it('does not expose LLM extraction, sender classification or dedup analysis', () => {
      const facade = transformersService as unknown as Record<string, unknown>;
      expect(facade.extractEntitiesWithLLM).toBeUndefined();
      expect(facade.classifySenderWithLLM).toBeUndefined();
      expect(facade.analyzeForDuplication).toBeUndefined();
    });
  });

  // The prompt services below now run on Ollama through the generation
  // port in production; their prompt/parse contract is driven here over the
  // same mocked pipeline.
  describe('LLM Entity Extraction', () => {
    it('should extract entities using LLM', async () => {
      const text =
        'John Doe (john@example.com) works at Acme Corp as a Software Engineer.';
      const expectedJson = JSON.stringify([
        {
          type: 'Contact',
          name: 'John Doe',
          properties: {
            first_name: 'John',
            last_name: 'Doe',
            email: 'john@example.com',
            title: 'Software Engineer',
          },
        },
        {
          type: 'Company',
          name: 'Acme Corp',
          properties: {
            company_name: 'Acme Corp',
          },
        },
      ]);

      mockTextGenerationPipeline.mockResolvedValue([
        {
          generated_text: [{ role: 'assistant', content: expectedJson }],
        },
      ]);

      const result = await buildPromptServicesOverPipeline(
        mockTextGenerationPipeline
      ).extractEntitiesWithLLM(text, ['Contact', 'Company']);

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(Array.isArray(result.data)).toBe(true);
      expect(result.data!.length).toBeGreaterThan(0);
    });

    it('returns a typed failure on persistently malformed JSON — never a silent [] (Story 51.3)', async () => {
      // mockResolvedValue answers BOTH the first attempt and the single
      // retry with the same malformed output.
      mockTextGenerationPipeline.mockResolvedValue([
        {
          generated_text: [
            { role: 'assistant', content: 'This is not valid JSON {broken' },
          ],
        },
      ]);

      const result = await buildPromptServicesOverPipeline(
        mockTextGenerationPipeline
      ).extractEntitiesWithLLM('Some text');

      // Pre-51.3 this was success+[] — indistinguishable from a genuine
      // zero-entity extraction. Now it is a typed validation failure.
      expect(result.success).toBe(false);
      expect(result.error).toContain('entity_extraction_validation_failed');
      expect(mockTextGenerationPipeline).toHaveBeenCalledTimes(2);
    });
  });

  describe('Deduplication Analysis', () => {
    // Story 51.4: the model now answers with the JSON contract
    // {is_duplicate, confidence, matched_fields, conflicting_fields,
    // reasoning} instead of the retired YES/NO substring vote.
    it('should analyze entities for duplication', async () => {
      const entity1Text = 'John Doe john@example.com Software Engineer';
      const entity2Text = 'J. Doe john@example.com Engineer';

      mockTextGenerationPipeline.mockResolvedValue([
        {
          generated_text: [
            {
              role: 'assistant',
              content: JSON.stringify({
                is_duplicate: true,
                confidence: 0.95,
                matched_fields: ['email', 'name'],
                conflicting_fields: [],
                reasoning: 'Same email address and matching surname.',
              }),
            },
          ],
        },
      ]);

      const result = await buildPromptServicesOverPipeline(
        mockTextGenerationPipeline
      ).analyzeForDuplication(entity1Text, entity2Text);

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data!.isDuplicate).toBe(true);
      expect(result.data!.confidence).toBeGreaterThan(0.5);
      expect(result.data!.reasoning).toBeDefined();
    });

    it('should detect non-duplicates', async () => {
      const entity1Text = 'John Doe john@example.com';
      const entity2Text = 'Jane Smith jane@different.com';

      mockTextGenerationPipeline.mockResolvedValue([
        {
          generated_text: [
            {
              role: 'assistant',
              content: JSON.stringify({
                is_duplicate: false,
                confidence: 0.9,
                matched_fields: [],
                conflicting_fields: ['name', 'email'],
                reasoning: 'Different names and different email addresses.',
              }),
            },
          ],
        },
      ]);

      const result = await buildPromptServicesOverPipeline(
        mockTextGenerationPipeline
      ).analyzeForDuplication(entity1Text, entity2Text);

      expect(result.success).toBe(true);
      expect(result.data!.isDuplicate).toBe(false);
    });

    it('should provide confidence scores', async () => {
      const entity1Text = 'John Doe';
      const entity2Text = 'Jon Doe';

      mockTextGenerationPipeline.mockResolvedValue([
        {
          generated_text: [
            {
              role: 'assistant',
              content: JSON.stringify({
                is_duplicate: true,
                confidence: 0.75,
                matched_fields: ['name'],
                conflicting_fields: [],
                reasoning:
                  'Likely the same person; Jon is a typo or short form.',
              }),
            },
          ],
        },
      ]);

      const result = await buildPromptServicesOverPipeline(
        mockTextGenerationPipeline
      ).analyzeForDuplication(entity1Text, entity2Text);

      expect(result.success).toBe(true);
      expect(result.data!.confidence).toBeGreaterThan(0);
      expect(result.data!.confidence).toBeLessThanOrEqual(1);
    });
  });

  describe('Error Handling & Edge Cases', () => {
    it('should handle pipeline initialization failure', async () => {
      // Test that pipeline creation errors are caught and returned as ServiceResult
      mockPipeline.mockRejectedValueOnce(new Error('Model load failed'));

      // Create new pipeline will fail
      const newService = new TransformersService(mockDb as DatabaseService);
      await newService.initialize();

      // Try to generate - pipeline creation will fail
      const result = await newService.generateEmbedding('test');

      // Should return error in ServiceResult (not throw)
      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
    });

    it('should handle embedding generation errors', async () => {
      mockEmbeddingPipeline.mockRejectedValue(new Error('Embedding failed'));

      const result = await transformersService.generateEmbedding('test');

      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
    });

    it('should handle text generation errors', async () => {
      mockTextGenerationPipeline.mockRejectedValue(
        new Error('Generation failed')
      );

      const result = await transformersService.generateText('test prompt');

      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
    });

    it('should handle very large batch sizes', async () => {
      const largeBatch = Array.from({ length: 1000 }, (_, i) => `Text ${i}`);

      mockEmbeddingPipeline.mockResolvedValue({
        data: new Float32Array(384).fill(0.5),
      });

      const result =
        await transformersService.generateBatchEmbeddings(largeBatch);

      expect(result.success).toBe(true);
      expect(result.data!.length).toBe(1000);
    });

    it('should handle empty entity properties', async () => {
      const emptyEntity: Entity = {
        id: 'entity-1',
        type: 'Contact',
        name: '',
        properties: {},
        is_current: 1,
        created_at: new Date(),
      };

      mockEmbeddingPipeline.mockResolvedValue({
        data: new Float32Array(384).fill(0),
      });

      const result =
        await transformersService.generateEntityEmbedding(emptyEntity);

      expect(result.success).toBe(true);
      // Should handle gracefully
    });
  });
});
