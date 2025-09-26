/**
 * Test suite for upgraded TransformersService
 * Tests new Flan-T5-base model integration and structured output capabilities
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { TransformersService } from '../TransformersService';

// Mock the @xenova/transformers module
vi.mock('@xenova/transformers', () => ({
  pipeline: vi.fn(),
  env: {
    cacheDir: '',
    allowLocalModels: false,
  },
}));

describe('TransformersService - Upgraded', () => {
  let service: TransformersService;
  let mockPipeline: any;
  let mockTextPipeline: any;
  let mockEmbeddingPipeline: any;

  beforeEach(async () => {
    // Setup mock pipelines
    mockTextPipeline = vi.fn();
    mockEmbeddingPipeline = vi.fn();
    mockPipeline = vi.fn().mockImplementation((task, model) => {
      if (task === 'text2text-generation') {
        return Promise.resolve(mockTextPipeline);
      } else if (task === 'feature-extraction') {
        return Promise.resolve(mockEmbeddingPipeline);
      }
      return Promise.resolve(vi.fn());
    });

    const { pipeline } = await import('@xenova/transformers');
    vi.mocked(pipeline).mockImplementation(mockPipeline);

    // Create service with upgraded configuration
    service = new TransformersService(null as any, {
      useLocalModels: true,
      embeddingModel: 'Xenova/all-MiniLM-L6-v2',
      textModel: 'Xenova/flan-t5-base',
      cacheModels: true,
      modelsPath: './test-models',
    });
  });

  describe('initialization', () => {
    it('should initialize with Flan-T5-base model configuration', async () => {
      await service.initialize();
      expect(service.isInitialized()).toBe(true);
    });
  });

  describe('generateText with upgraded model', () => {
    it('should generate text with improved settings for Flan-T5-base', async () => {
      await service.initialize();

      mockTextPipeline.mockResolvedValue([
        {
          generated_text:
            'John Doe is a software engineer at Acme Corporation.',
        },
      ]);

      const result = await service.generateText(
        "Extract the person's name and company from: John works at Acme.",
        {
          max_new_tokens: 100,
          temperature: 0.3,
        }
      );

      expect(result.success).toBe(true);
      expect(result.data).toBe(
        'John Doe is a software engineer at Acme Corporation.'
      );
      expect(mockTextPipeline).toHaveBeenCalledWith(
        expect.any(String),
        expect.objectContaining({
          max_new_tokens: 100,
          temperature: 0.3,
          repetition_penalty: 1.1,
        })
      );
    });

    it('should request JSON output when return_json is true', async () => {
      await service.initialize();

      const jsonResponse = '{"name": "John Doe", "company": "Acme Corp"}';
      mockTextPipeline.mockResolvedValue([
        {
          generated_text: `Extract person data:
        ${jsonResponse}

        This information was extracted from the text.`,
        },
      ]);

      const result = await service.generateText('Extract person data', {
        return_json: true,
        temperature: 0.1,
      });

      expect(result.success).toBe(true);
      expect(result.data).toBe(jsonResponse);
      expect(mockTextPipeline).toHaveBeenCalledWith(
        expect.stringContaining(
          'Please provide your response in valid JSON format'
        ),
        expect.any(Object)
      );
    });

    it('should clean up output text properly', async () => {
      await service.initialize();

      const prompt = 'Extract entities from: John Doe works at Google.';
      const fullResponse = `${prompt}

      The entities are: John Doe (person), Google (company).`;

      mockTextPipeline.mockResolvedValue([
        {
          generated_text: fullResponse,
        },
      ]);

      const result = await service.generateText(prompt, {
        return_full_text: false,
      });

      expect(result.success).toBe(true);
      expect(result.data).not.toContain(prompt);
      expect(result.data).toContain('The entities are:');
    });

    it('should handle malformed JSON gracefully', async () => {
      await service.initialize();

      mockTextPipeline.mockResolvedValue([
        {
          generated_text: 'Here is some {invalid json content',
        },
      ]);

      const result = await service.generateText('Extract data', {
        return_json: true,
      });

      expect(result.success).toBe(true);
      expect(result.data).toContain('invalid json content');
    });
  });

  describe('extractEntitiesWithLLM', () => {
    it('should extract structured entities using the LLM', async () => {
      await service.initialize();

      const entitiesJson = JSON.stringify([
        {
          type: 'Contact',
          name: 'John Doe',
          properties: {
            first_name: 'John',
            last_name: 'Doe',
            email: 'john@example.com',
          },
        },
        {
          type: 'Company',
          name: 'Acme Corp',
          properties: {
            company_name: 'Acme Corp',
            industry: 'Technology',
          },
        },
      ]);

      mockTextPipeline.mockResolvedValue([
        {
          generated_text: `Extracted entities: ${entitiesJson}`,
        },
      ]);

      const result = await service.extractEntitiesWithLLM(
        'John Doe (john@example.com) works at Acme Corp, a technology company.',
        ['Contact', 'Company']
      );

      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(2);
      expect(result.data?.[0]).toMatchObject({
        type: 'Contact',
        name: 'John Doe',
      });
      expect(result.data?.[1]).toMatchObject({
        type: 'Company',
        name: 'Acme Corp',
      });
    });

    it('should handle invalid JSON in entity extraction', async () => {
      await service.initialize();

      mockTextPipeline.mockResolvedValue([
        {
          generated_text: 'Invalid response format',
        },
      ]);

      const result = await service.extractEntitiesWithLLM('Some text');
      expect(result.success).toBe(true);
      expect(result.data).toEqual([]);
    });

    it('should return single entity as array', async () => {
      await service.initialize();

      const singleEntity = JSON.stringify({
        type: 'Contact',
        name: 'Jane Smith',
        properties: { first_name: 'Jane', last_name: 'Smith' },
      });

      mockTextPipeline.mockResolvedValue([
        {
          generated_text: singleEntity,
        },
      ]);

      const result = await service.extractEntitiesWithLLM('Jane Smith');
      expect(result.success).toBe(true);
      expect(Array.isArray(result.data)).toBe(true);
      expect(result.data).toHaveLength(1);
    });
  });

  describe('embedding generation', () => {
    it('should generate embeddings with all-MiniLM-L6-v2', async () => {
      await service.initialize();

      const mockEmbedding = new Float32Array([0.1, 0.2, 0.3, 0.4]);
      mockEmbeddingPipeline.mockResolvedValue({
        data: mockEmbedding,
      });

      const result = await service.generateEmbedding('Test text');

      expect(result.success).toBe(true);
      expect(result.data?.embedding).toBeInstanceOf(Float32Array);
      expect(result.data?.model).toBe('Xenova/all-MiniLM-L6-v2');
      expect(result.data?.dimensions).toBe(4);
    });
  });

  describe('batch processing', () => {
    it('should process embeddings in batches', async () => {
      await service.initialize();

      const mockEmbedding = new Float32Array([0.1, 0.2]);
      mockEmbeddingPipeline.mockResolvedValue({
        data: mockEmbedding,
      });

      // Create 100 texts to test batching
      const texts = Array.from({ length: 100 }, (_, i) => `Text ${i}`);

      const result = await service.generateBatchEmbeddings(texts);

      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(100);
      expect(mockEmbeddingPipeline).toHaveBeenCalled();
    });
  });

  describe('deduplication analysis', () => {
    it('should analyze entities for deduplication with improved model', async () => {
      await service.initialize();

      mockTextPipeline.mockResolvedValue([
        {
          generated_text:
            'YES, these are the same entity with high confidence.',
        },
      ]);

      const result = await service.analyzeForDuplication(
        'John Doe, Software Engineer at Google',
        'John Doe, Engineer at Google Inc.'
      );

      expect(result.success).toBe(true);
      expect(result.data?.isDuplicate).toBe(true);
      expect(result.data?.confidence).toBeGreaterThan(0.5);
      expect(result.data?.reasoning).toContain('same entity');
    });

    it('should detect non-duplicates', async () => {
      await service.initialize();

      mockTextPipeline.mockResolvedValue([
        {
          generated_text: 'NO, these are different entities.',
        },
      ]);

      const result = await service.analyzeForDuplication(
        'John Smith at Apple',
        'Jane Doe at Google'
      );

      expect(result.success).toBe(true);
      expect(result.data?.isDuplicate).toBe(false);
    });

    it('should handle analysis failures gracefully', async () => {
      await service.initialize();

      mockTextPipeline.mockRejectedValue(new Error('Model error'));

      const result = await service.analyzeForDuplication('Text 1', 'Text 2');

      expect(result.success).toBe(false);
      expect(result.error).toContain('Model error');
    });
  });

  describe('model configuration', () => {
    it('should use correct model paths and settings', async () => {
      const service = new TransformersService(null as any, {
        useLocalModels: true,
        embeddingModel: 'Xenova/all-MiniLM-L6-v2',
        textModel: 'Xenova/flan-t5-base',
        cacheModels: true,
        modelsPath: './custom-models',
      });

      await service.initialize();

      // Trigger text generation to ensure pipeline is created
      mockTextPipeline.mockResolvedValue([{ generated_text: 'test' }]);
      await service.generateText('test');

      expect(mockPipeline).toHaveBeenCalledWith(
        'text2text-generation',
        'Xenova/flan-t5-base',
        expect.objectContaining({
          quantized: true,
          revision: 'main',
          cache_dir: './custom-models',
        })
      );
    });
  });

  describe('error handling', () => {
    it('should handle pipeline creation errors', async () => {
      mockPipeline.mockRejectedValue(new Error('Failed to load model'));

      const result = await service.generateText('test');

      expect(result.success).toBe(false);
      expect(result.error).toContain('Failed to load model');
    });

    it('should handle generation errors gracefully', async () => {
      await service.initialize();
      mockTextPipeline.mockRejectedValue(new Error('Generation failed'));

      const result = await service.generateText('test');

      expect(result.success).toBe(false);
      expect(result.error).toContain('Generation failed');
    });
  });

  describe('cleanup', () => {
    it('should cleanup resources properly', async () => {
      await service.initialize();
      await service.cleanup();

      expect(service.isInitialized()).toBe(false);
    });
  });
});
