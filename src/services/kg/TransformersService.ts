/**
 * Transformers.js Service for Local AI Models
 * Provides local embeddings and text generation using Xenova/transformers
 */
import { BaseService } from '../BaseService';
import type { ServiceResult } from '../../types/services';
import type { DatabaseService } from '../../types/services';
import { safeExecute } from '../../utils/modernErrorHandling';
import type { Entity } from './EntityService';

export interface TransformersConfig {
  useLocalModels: boolean;
  embeddingModel?: string;
  textModel?: string;
  cacheModels?: boolean;
  modelsPath?: string;
}

export interface EmbeddingResult {
  embedding: Float32Array;
  model: string;
  dimensions: number;
}

export interface TextGenerationOptions {
  max_new_tokens?: number;
  temperature?: number;
  do_sample?: boolean;
  top_p?: number;
  return_full_text?: boolean;
  return_json?: boolean;
  json_schema?: any;
}

export class TransformersService extends BaseService {
  protected initialized: boolean = false;
  private pipeline: any = null;
  private embeddingPipeline: any = null;
  private textGenerationPipeline: any = null;

  private readonly config: TransformersConfig = {
    useLocalModels: true,
    embeddingModel: 'Xenova/all-MiniLM-L6-v2',
    textModel: 'Xenova/flan-t5-base',
    cacheModels: true,
    modelsPath: './models',
  };

  constructor(db: DatabaseService, config?: Partial<TransformersConfig>) {
    super('TransformersService', db);
    this.config = { ...this.config, ...config };
  }

  protected async initializeService(): Promise<void> {
    if (this.initialized) return;

    try {
      // Dynamically import transformers.js
      const { pipeline, env } = await import('@xenova/transformers');
      this.pipeline = pipeline;

      // Configure transformers environment
      if (this.config.cacheModels && this.config.modelsPath) {
        env.cacheDir = this.config.modelsPath;
        env.allowLocalModels = true;
      }

      // Initialize pipelines lazily (will be created on first use)
      this.initialized = true;
      const logger = (await import('../../utils/logger')).logger;
      logger.info('TransformersService initialized successfully');
    } catch (error) {
      const logger = (await import('../../utils/logger')).logger;
      logger.error('Failed to initialize TransformersService:', error as Error);
      throw error;
    }
  }

  /**
   * Generate embeddings using local model
   */
  async generateEmbedding(
    text: string
  ): Promise<ServiceResult<EmbeddingResult>> {
    return safeExecute(
      async () => {
        await this.ensureInitializedInternal();

        // Lazily create embedding pipeline
        if (!this.embeddingPipeline) {
          this.embeddingPipeline = await this.pipeline(
            'feature-extraction',
            this.config.embeddingModel,
            { quantized: true }
          );
        }

        // Generate embeddings
        const output = await this.embeddingPipeline(text, {
          pooling: 'mean',
          normalize: true,
        });

        // Convert to Float32Array
        const embedding = new Float32Array(output.data);

        return {
          embedding,
          model: this.config.embeddingModel!,
          dimensions: embedding.length,
        };
      },
      {
        service: this.serviceName,
        operation: 'generateEmbedding',
      }
    );
  }

  /**
   * Generate embeddings for multiple texts in batch
   */
  async generateBatchEmbeddings(
    texts: string[]
  ): Promise<ServiceResult<EmbeddingResult[]>> {
    return safeExecute(
      async () => {
        await this.ensureInitializedInternal();

        // Process in batches to avoid memory issues
        const batchSize = 32;
        const results: EmbeddingResult[] = [];

        for (let i = 0; i < texts.length; i += batchSize) {
          const batch = texts.slice(i, i + batchSize);
          const batchResults = await Promise.all(
            batch.map((text) => this.generateEmbedding(text))
          );

          for (const result of batchResults) {
            if (result.data) {
              results.push(result.data);
            }
          }
        }

        return results;
      },
      {
        service: this.serviceName,
        operation: 'generateBatchEmbeddings',
      }
    );
  }

  /**
   * Generate text using local LLM model
   */
  async generateText(
    prompt: string,
    options: TextGenerationOptions = {}
  ): Promise<ServiceResult<string>> {
    return safeExecute(
      async () => {
        await this.ensureInitializedInternal();

        // Lazily create text generation pipeline
        if (!this.textGenerationPipeline) {
          this.textGenerationPipeline = await this.pipeline(
            'text2text-generation',
            this.config.textModel,
            {
              quantized: true,
              // Better configuration for Flan-T5-base
              revision: 'main',
              cache_dir: this.config.modelsPath,
            }
          );
        }

        // Enhanced prompt for JSON output if requested
        let enhancedPrompt = prompt;
        if (options.return_json) {
          enhancedPrompt = `${prompt}\n\nPlease provide your response in valid JSON format.`;
        }

        // Generate text with improved settings for Flan-T5-base
        const output = await this.textGenerationPipeline(enhancedPrompt, {
          max_new_tokens: options.max_new_tokens || 200,
          temperature: options.temperature || 0.3,
          do_sample: options.do_sample !== false,
          top_p: options.top_p || 0.95,
          repetition_penalty: 1.1,
          return_full_text: options.return_full_text || false,
        });

        // Extract generated text
        let generatedText = output[0].generated_text || '';

        // Clean up the output (remove input prompt if included)
        if (
          !options.return_full_text &&
          generatedText.startsWith(enhancedPrompt)
        ) {
          generatedText = generatedText.substring(enhancedPrompt.length).trim();
        }

        // Try to parse JSON if requested
        if (options.return_json) {
          try {
            const jsonMatch = generatedText.match(/\{.*\}/s);
            if (jsonMatch) {
              JSON.parse(jsonMatch[0]); // Validate JSON
              return jsonMatch[0];
            }
          } catch (error) {
            // If JSON parsing fails, return raw text with warning
            const logger = (await import('../../utils/logger')).logger;
            logger.warn(
              'Failed to parse JSON from LLM output:',
              error as Error
            );
          }
        }

        return generatedText;
      },
      {
        service: this.serviceName,
        operation: 'generateText',
      }
    );
  }

  /**
   * Extract structured entities from text using the LLM
   */
  async extractEntitiesWithLLM(
    text: string,
    entityTypes: string[] = ['Contact', 'Company', 'Email', 'Phone']
  ): Promise<ServiceResult<any[]>> {
    return safeExecute(
      async () => {
        const prompt = `Extract ${entityTypes.join(', ')} entities from the following text.
        Return a JSON array with objects containing type, name, and properties fields.

        Text: ${text.substring(0, 1000)}...

        Example output:
        [{"type": "Contact", "name": "John Doe", "properties": {"first_name": "John", "last_name": "Doe", "email": "john@example.com"}},
         {"type": "Company", "name": "Acme Corp", "properties": {"company_name": "Acme Corp", "industry": "Technology"}}]`;

        const result = await this.generateText(prompt, {
          max_new_tokens: 300,
          temperature: 0.1,
          return_json: true,
        });

        if (result.data) {
          try {
            const entities = JSON.parse(result.data);
            return Array.isArray(entities) ? entities : [entities];
          } catch (error) {
            const logger = (await import('../../utils/logger')).logger;
            logger.warn(
              'Failed to parse entity extraction JSON:',
              error as Error
            );
            return [];
          }
        }

        return [];
      },
      {
        service: this.serviceName,
        operation: 'extractEntitiesWithLLM',
      }
    );
  }

  /**
   * Generate embedding for an entity
   */
  async generateEntityEmbedding(
    entity: Entity
  ): Promise<ServiceResult<EmbeddingResult>> {
    return safeExecute(
      async () => {
        // Create searchable text from entity
        const text = this.entityToText(entity);

        // Generate embedding
        const result = await this.generateEmbedding(text);

        if (result.data) {
          // Store embedding in database
          await this.storeEmbedding(entity.id, result.data);
        }

        return result.data!;
      },
      {
        service: this.serviceName,
        operation: 'generateEntityEmbedding',
      }
    );
  }

  /**
   * Find similar entities using cosine similarity
   */
  async findSimilar(
    embedding: Float32Array,
    limit: number = 10,
    threshold: number = 0.7
  ): Promise<ServiceResult<Array<{ entityId: string; similarity: number }>>> {
    return safeExecute(
      async () => {
        // Get all entities with embeddings
        const stmt = (this.db as any).db.prepare(`
          SELECT id, embedding, embedding_dimensions
          FROM entities
          WHERE embedding IS NOT NULL
          LIMIT 1000
        `);

        const entities = stmt.all();
        const results: Array<{ entityId: string; similarity: number }> = [];

        for (const entity of entities) {
          if (!entity.embedding) continue;

          // Convert buffer to Float32Array
          const storedEmbedding = new Float32Array(
            entity.embedding.buffer.slice(
              entity.embedding.byteOffset,
              entity.embedding.byteOffset + entity.embedding.byteLength
            )
          );

          // Calculate cosine similarity
          const similarity = this.cosineSimilarity(embedding, storedEmbedding);

          if (similarity >= threshold) {
            results.push({
              entityId: entity.id,
              similarity,
            });
          }
        }

        // Sort by similarity and limit results
        return results
          .sort((a, b) => b.similarity - a.similarity)
          .slice(0, limit);
      },
      {
        service: this.serviceName,
        operation: 'findSimilar',
      }
    );
  }

  /**
   * Analyze text for entity deduplication
   */
  async analyzeForDuplication(
    entity1Text: string,
    entity2Text: string
  ): Promise<
    ServiceResult<{
      isDuplicate: boolean;
      confidence: number;
      reasoning: string;
    }>
  > {
    return safeExecute(
      async () => {
        // Generate prompt for deduplication analysis
        const prompt = `Analyze if these entities are duplicates:
Entity 1: ${entity1Text}
Entity 2: ${entity2Text}

Are these the same entity? Answer with YES or NO and a confidence score (0-1).`;

        // Use text generation for analysis
        const result = await this.generateText(prompt, {
          max_new_tokens: 50,
          temperature: 0.1,
          do_sample: true,
        });

        if (!result.data) {
          return {
            isDuplicate: false,
            confidence: 0,
            reasoning: 'Analysis failed',
          };
        }

        // Parse response
        const response = result.data.toLowerCase();
        const isDuplicate = response.includes('yes');

        // Extract confidence (simple heuristic)
        let confidence = 0.5;
        if (response.includes('definitely') || response.includes('certainly')) {
          confidence = 0.95;
        } else if (
          response.includes('likely') ||
          response.includes('probably')
        ) {
          confidence = 0.75;
        } else if (
          response.includes('possibly') ||
          response.includes('maybe')
        ) {
          confidence = 0.55;
        } else if (
          response.includes('unlikely') ||
          response.includes('doubtful')
        ) {
          confidence = 0.25;
        }

        return {
          isDuplicate,
          confidence,
          reasoning: result.data,
        };
      },
      {
        service: this.serviceName,
        operation: 'analyzeForDuplication',
      }
    );
  }

  /**
   * Store embedding in database
   */
  private async storeEmbedding(
    entityId: string,
    embeddingResult: EmbeddingResult
  ): Promise<void> {
    const buffer = Buffer.from(embeddingResult.embedding.buffer);

    const stmt = (this.db as any).db.prepare(`
      UPDATE entities
      SET embedding = ?,
          embedding_model = ?,
          embedding_version = '2.0',
          embedding_generated_at = CURRENT_TIMESTAMP,
          embedding_dimensions = ?
      WHERE id = ?
    `);

    stmt.run(
      buffer,
      embeddingResult.model,
      embeddingResult.dimensions,
      entityId
    );
  }

  /**
   * Convert entity to searchable text
   */
  private entityToText(entity: Entity): string {
    const parts: string[] = [entity.name, entity.type];

    // Add key properties based on entity type
    if (entity.type === 'Contact') {
      const { first_name, last_name, email, company, title } =
        entity.properties;
      if (first_name) parts.push(first_name);
      if (last_name) parts.push(last_name);
      if (email) parts.push(email);
      if (company) parts.push(company);
      if (title) parts.push(title);
    } else if (entity.type === 'Company') {
      const { company_name, industry, description, website } =
        entity.properties;
      if (company_name) parts.push(company_name);
      if (industry) parts.push(industry);
      if (description) parts.push(description);
      if (website) parts.push(website);
    } else if (entity.type === 'Email') {
      const { address } = entity.properties;
      if (address) parts.push(address);
    }

    // Add any tags or categories
    if (entity.properties.tags) {
      parts.push(...entity.properties.tags);
    }

    return parts.filter(Boolean).join(' ');
  }

  /**
   * Calculate cosine similarity between two vectors
   */
  private cosineSimilarity(a: Float32Array, b: Float32Array): number {
    if (a.length !== b.length) return 0;

    let dotProduct = 0;
    let normA = 0;
    let normB = 0;

    for (let i = 0; i < a.length; i++) {
      dotProduct += a[i] * b[i];
      normA += a[i] * a[i];
      normB += b[i] * b[i];
    }

    normA = Math.sqrt(normA);
    normB = Math.sqrt(normB);

    if (normA === 0 || normB === 0) return 0;

    return dotProduct / (normA * normB);
  }

  /**
   * Ensure service is initialized
   */
  private async ensureInitializedInternal(): Promise<void> {
    if (!this.initialized) {
      await this.initializeService();
    }
  }

  protected async ensureInitialized(): Promise<ServiceResult<void>> {
    return safeExecute(
      async () => {
        await this.ensureInitializedInternal();
      },
      {
        service: this.serviceName,
        operation: 'ensureInitialized',
      }
    );
  }

  protected async execute<T>(
    operation: () => Promise<T> | T,
    operationName: string
  ): Promise<ServiceResult<T>> {
    return this.withErrorHandling(async () => operation(), operationName);
  }

  /**
   * Clean up resources
   */
  async cleanup(): Promise<void> {
    this.embeddingPipeline = null;
    this.textGenerationPipeline = null;
    this.initialized = false;
  }
}
