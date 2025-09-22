/**
 * TransformersService.ts
 * Provides access to local AI models using the @xenova/transformers library
 * This service uses async model loading with caching and progress tracking
 */

import { TransformersService as TransformersServiceInterface, ServiceResult } from '../../types/services';
import { TransformersOptions } from '../../types/serviceManager';
import { logger } from '../../utils/logger';
import { ServiceResultBuilder } from '../../utils/ServiceResultBuilder';
import {
  AsyncModelLoader,
  ModelLoadingProgress,
  ModelLoadingState,
} from './AsyncModelLoader';

// Define module types - these will be assigned during dynamic import
interface PretrainedOptions {
  quantized?: boolean;
  progress_callback?: (progress: any) => void;
  config?: any;
  cache_dir?: string;
  local_files_only?: boolean;
  revision?: string;
  model_file_name?: string;
}

// Define generation options type
interface GenerationOptions {
  max_new_tokens?: number;
  temperature?: number;
  do_sample?: boolean;
  [key: string]: any;
}

// Define model type
interface Model {
  id: string;
  name: string;
  description: string;
}

// Module-level variables for transformers
let transformers: {
  pipeline: (
    task: PipelineType,
    model?: string,
    options?: PretrainedOptions
  ) => Promise<any>;
  env: any;
} | null = null;

type PipelineType = 'text-generation' | 'text2text-generation' | string;

export class TransformersService implements TransformersServiceInterface {
  public initialized: boolean;
  public modelId: string;
  public cacheDir: string;
  public useLocalModels: boolean;
  private asyncModelLoader: AsyncModelLoader;
  private model: any = null;
  private preloadedModels: string[] = [
    'Xenova/LaMini-Flan-T5-248M', // Default instruction-tuned model
    // Removed distilgpt2 to reduce memory usage and startup time
  ];

  constructor(options?: TransformersOptions) {
    this.initialized = false;
    // Use LaMini-Flan-T5-248M - a much better instruction-tuned model
    // This model is specifically designed for following instructions and structured reasoning
    // Much better for deduplication, company extraction, and other complex tasks than DistilGPT-2
    this.modelId = options?.modelName || 'Xenova/LaMini-Flan-T5-248M';
    this.cacheDir = options?.cacheDir || './ai-models-cache';
    this.useLocalModels = options?.useLocalModels || false;
    this.asyncModelLoader = new AsyncModelLoader();

    // Set up progress logging
    this.asyncModelLoader.on('progress', (progress: ModelLoadingProgress) => {
      if (
        progress.state === ModelLoadingState.LOADING &&
        progress.progress % 20 === 0
      ) {
        logger.info(
          `Loading model ${progress.modelId}: ${progress.progress}% - ${progress.message}`
        );
      }
    });

    this.asyncModelLoader.on(
      'modelLoaded',
      (progress: ModelLoadingProgress) => {
        logger.info(`Successfully loaded model: ${progress.modelId}`);
      }
    );

    this.asyncModelLoader.on('modelError', (progress: ModelLoadingProgress) => {
      logger.error(
        `Failed to load model ${progress.modelId}: ${progress.error}`
      );
    });
  }

  /**
   * Initialize the transformers module and model
   */
  public async initialize(): Promise<void> {
    try {
      if (!this.useLocalModels) {
        logger.info('Local models disabled, skipping initialization');
        return;
      }

      await this.initializeModule();

      // Preload commonly used models in background
      if (this.preloadedModels.length > 0) {
        logger.info(
          `Starting background preload of ${this.preloadedModels.length} models`
        );
        await this.asyncModelLoader.preloadModels(
          this.preloadedModels.map((modelId) => ({
            modelId,
            pipelineType: this.determinePipelineType(modelId),
            options: { priority: 0.5, useBackground: true },
          }))
        );
      }

      logger.info(
        `TransformersService initialized with model: ${this.modelId}`
      );
      this.initialized = true;
    } catch (error) {
      logger.error('Failed to initialize TransformersService:', { error });
      throw error;
    }
  }

  public async shutdown(): Promise<void> {
    try {
      await this.asyncModelLoader.shutdown();
      this.model = null;
      this.initialized = false;
      logger.info('TransformersService shut down successfully');
    } catch (error) {
      logger.error('Error shutting down TransformersService:', { error });
    }
  }

  /**
   * Dynamically import the transformers module
   */
  public async initializeModule(): Promise<void> {
    try {
      // Use dynamic import to handle ESM module
      const module = await import('@xenova/transformers');
      transformers = {
        pipeline: module.pipeline as (
          task: PipelineType,
          model?: string,
          options?: PretrainedOptions
        ) => Promise<any>,
        env: module.env,
      };

      // Configure cache directory from options
      if (transformers) {
        transformers.env.cacheDir = this.cacheDir;
        
        // Suppress verbose ONNX runtime warnings about unused model parameters
        transformers.env.onnx = {
          logSeverityLevel: 3, // Only show errors (0=verbose, 1=info, 2=warning, 3=error, 4=fatal)
        };
        
        logger.info('Transformers module initialized with cache directory:', {
          cacheDir: this.cacheDir,
        });

        // Load the default model using async loader
        await this.loadModel(this.modelId);
      }
    } catch (error) {
      logger.error('Error importing @xenova/transformers:', { error });
      throw error;
    }
  }

  /**
   * Load a specific model using async loader
   * @param modelId - The model identifier
   */
  public async loadModel(modelId: string): Promise<void> {
    try {
      const pipelineType = this.determinePipelineType(modelId);

      logger.info(
        `Loading AI model: ${modelId} with pipeline: ${pipelineType}`
      );

      this.model = await this.asyncModelLoader.loadModel(
        modelId,
        pipelineType,
        {
          cacheDir: this.cacheDir,
          priority: 1,
          progressCallback: (progress) => {
            if (progress.progress % 25 === 0) {
              logger.info(
                `Loading progress for ${modelId}: ${progress.progress}% - ${progress.message}`
              );
            }
          },
        }
      );

      this.modelId = modelId;
      logger.info(
        `Model ${modelId} loaded successfully with ${pipelineType} pipeline`
      );
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : String(error);

      // Check for specific T5 compatibility error
      if (
        errorMessage.includes('Unsupported model type') ||
        errorMessage.includes('t5')
      ) {
        logger.error(
          `T5 model ${modelId} not compatible with text-generation. Please use a model designed for text generation.`
        );
        throw new Error(`Model ${modelId} is not compatible with text-generation pipeline`);
      }

      logger.error(`Error loading model ${modelId}:`, { error: errorMessage });
      throw new Error(`Failed to load model ${modelId}: ${errorMessage}`);
    }
  }

  public async pipeline(
    task: PipelineType,
    model?: string,
    options?: PretrainedOptions
  ): Promise<any> {
    if (!transformers) {
      throw new Error('Transformers module not initialized');
    }
    return transformers.pipeline(task, model, options);
  }

  /**
   * Generate text from a prompt
   * @param prompt - Input text prompt
   * @param options - Generation options
   * @returns Generated text
   */
  public async generateText(
    prompt: string,
    options: GenerationOptions = {}
  ): Promise<string> {
    try {
      await this.ensureModelLoaded();

      const defaultOptions: GenerationOptions = {
        max_new_tokens: 50,
        temperature: 0.7,
        do_sample: true,
      };

      const mergedOptions = { ...defaultOptions, ...options };
      const result = await this.model(prompt, mergedOptions);

      // Handle different model output formats
      let generatedText: string;
      if (Array.isArray(result)) {
        // Text-generation models return array with generated_text property
        generatedText = result[0].generated_text || result[0].text || String(result[0]);
      } else if (result?.generated_text) {
        // Some models return single object
        generatedText = result.generated_text;
      } else if (result?.text) {
        // Text2text models might return text property
        generatedText = result.text;
      } else {
        // Fallback
        generatedText = String(result);
      }

      return generatedText;
    } catch (error) {
      logger.error('Error generating text:', { error });
      throw error;
    }
  }

  /**
   * Generate embeddings from text using feature extraction pipeline
   * @param text - Input text to embed
   * @returns Float32Array embedding vector
   */
  public async generateEmbedding(text: string): Promise<Float32Array> {
    try {
      if (!transformers) {
        throw new Error('Transformers module not initialized');
      }

      // Use a lightweight embedding model
      const embedder = await transformers.pipeline(
        'feature-extraction',
        'Xenova/all-MiniLM-L6-v2', // Small, fast sentence embedding model
        {
          quantized: true,
          progress_callback: undefined, // Disable progress for faster loading
        }
      );

      // Generate embedding
      const result = await embedder(text, {
        pooling: 'mean', // Use mean pooling for sentence embeddings
        normalize: true, // Normalize embeddings for cosine similarity
      });

      // Convert result to Float32Array
      let embedding: Float32Array;
      if (result?.data && Array.isArray(result.data)) {
        embedding = new Float32Array(result.data);
      } else if (Array.isArray(result)) {
        // Handle different output formats
        const flatResult = result.flat();
        embedding = new Float32Array(flatResult);
      } else {
        throw new Error('Unexpected embedding result format');
      }

      logger.debug('Generated embedding', { 
        textLength: text.length, 
        embeddingDim: embedding.length 
      });

      return embedding;
    } catch (error) {
      logger.error('Error generating embedding:', { 
        error: error instanceof Error ? error.message : String(error),
        textLength: text.length 
      });
      throw error;
    }
  }

  /**
   * Calculate cosine similarity between two embeddings
   * @param embedding1 - First embedding vector
   * @param embedding2 - Second embedding vector
   * @returns Similarity score between 0 and 1
   */
  public static calculateCosineSimilarity(
    embedding1: Float32Array, 
    embedding2: Float32Array
  ): number {
    if (embedding1.length !== embedding2.length) {
      throw new Error('Embedding dimensions must match');
    }

    let dotProduct = 0;
    let norm1 = 0;
    let norm2 = 0;

    for (let i = 0; i < embedding1.length; i++) {
      dotProduct += embedding1[i] * embedding2[i];
      norm1 += embedding1[i] * embedding1[i];
      norm2 += embedding2[i] * embedding2[i];
    }

    const magnitude = Math.sqrt(norm1) * Math.sqrt(norm2);
    if (magnitude === 0) return 0;

    return dotProduct / magnitude;
  }

  /**
   * Clear the model cache
   * @returns Success status
   */
  public async clearCache(): Promise<boolean> {
    try {
      this.asyncModelLoader.clearCache();
      this.model = null;
      logger.info('Model cache cleared');
      return true;
    } catch (error) {
      logger.error('Error clearing model cache:', { error });
      return false;
    }
  }

  /**
   * Ensure the model is loaded before use
   */
  public async ensureModelLoaded(): Promise<void> {
    if (!this.model) {
      try {
        logger.info('Loading AI model...');
        if (!transformers) {
          await this.initializeModule();
          if (!transformers) {
            throw new Error('Failed to initialize transformers module');
          }
        }

        // Use async model loader for consistent loading
        await this.loadModel(this.modelId);

        logger.info('AI model loaded successfully');
        return;
      } catch (error) {
        logger.error('Error loading AI model:', { error });
        throw error;
      }
    }
    return;
  }
  /**
   * Determine the appropriate pipeline type for a model
   */
  private determinePipelineType(modelId: string): string {
    // Sentence transformer models (BERT-based) need feature-extraction pipeline
    if (
      modelId.toLowerCase().includes('sentence-transformers') ||
      modelId.toLowerCase().includes('all-minilm') ||
      modelId.toLowerCase().includes('bert') ||
      modelId.toLowerCase().includes('e5-') ||
      modelId.toLowerCase().includes('bge-') ||
      modelId.toLowerCase().includes('xenova/all-minilm')
    ) {
      return 'feature-extraction';
    }

    // T5 and LaMini models need text2text-generation pipeline
    if (
      modelId.toLowerCase().includes('t5') ||
      modelId.toLowerCase().includes('flan') ||
      modelId.toLowerCase().includes('lamini')
    ) {
      return 'text2text-generation';
    }

    // Default to text-generation for other models
    return 'text-generation';
  }

  /**
   * Get model loading status
   */
  public getLoadingStatus(): Map<string, any> {
    return this.asyncModelLoader.getLoadingStatus();
  }

  /**
   * Get cache information
   */
  public getCacheInfo(): Array<{
    modelId: string;
    size: number;
    lastAccessed: Date;
  }> {
    return this.asyncModelLoader.getCacheInfo();
  }

  /**
   * Preload additional models in background
   */
  public async preloadModels(modelIds: string[]): Promise<void> {
    try {
      const models = modelIds.map((modelId) => ({
        modelId,
        pipelineType: this.determinePipelineType(modelId),
        options: { priority: 0.3, useBackground: true },
      }));

      await this.asyncModelLoader.preloadModels(models);
    } catch (error) {
      logger.error('Error preloading models:', { error });
      throw error;
    }
  }
}

export default TransformersService;
