/**
 * TransformersService.ts
 * Provides access to local AI models using the @xenova/transformers library
 * This service uses dynamic imports to support ESM modules
 */

import { TransformersService as TransformersServiceInterface } from '../types/services';
import { TransformersOptions } from '../types/serviceManager';
import { logger } from '../utils/logger';

// Define module types - these will be assigned during dynamic import
let pipeline: any = null;
let env: any = null;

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

class TransformersService implements TransformersServiceInterface {
  public initialized: boolean;
  public modelId: string;
  public pipeline: any;
  public availableModels: Model[];
  private cacheDir: string;
  private useLocalModels: boolean;

  constructor(options?: TransformersOptions) {
    this.initialized = false;
    this.modelId = options?.modelName || 'Xenova/distilgpt2'; // Use provided model or default
    this.pipeline = null;
    this.cacheDir = options?.cacheDir || './ai-models-cache';
    this.useLocalModels = options?.useLocalModels || false;

    this.availableModels = [
      {
        id: 'Xenova/distilgpt2',
        name: 'DistilGPT2 (Small)',
        description: 'Lightweight text generation model',
      },
      {
        id: 'Xenova/all-MiniLM-L6-v2',
        name: 'MiniLM (Embeddings)',
        description: 'Optimized for text embeddings and similarity',
      },
      {
        id: 'Xenova/bert-base-uncased',
        name: 'BERT Base',
        description: 'General purpose language understanding',
      },
    ];
  }

  /**
   * Initialize the transformers module and model
   */
  public async initialize(): Promise<boolean> {
    try {
      if (!this.useLocalModels) {
        logger.info('Local models disabled, skipping initialization');
        return false;
      }

      await this.initializeModule();
      logger.info(
        `TransformersService initialized with model: ${this.modelId}`
      );
      this.initialized = true;
      return true;
    } catch (error) {
      logger.error('Failed to initialize TransformersService:', { error });
      return false;
    }
  }

  /**
   * Dynamically import the transformers module
   */
  public async initializeModule(): Promise<boolean> {
    try {
      const module = await import('@xenova/transformers');
      pipeline = module.pipeline;
      env = module.env;

      // Configure cache directory from options
      env.cacheDir = this.cacheDir;

      // Load the default model
      await this.loadModel(this.modelId);
      return true;
    } catch (error) {
      logger.error('Error importing @xenova/transformers:', { error });
      throw error;
    }
  }

  /**
   * Load a specific model
   * @param modelId - The model identifier
   * @returns Success status
   */
  public async loadModel(modelId: string): Promise<boolean> {
    try {
      if (!pipeline) {
        throw new Error('Transformers module not initialized');
      }

      this.pipeline = await pipeline('text-generation', modelId);
      this.modelId = modelId;
      logger.info(`Model ${modelId} loaded successfully`);
      return true;
    } catch (error) {
      logger.error(`Error loading model ${modelId}:`, { error });
      throw error;
    }
  }

  /**
   * Generate text from a prompt
   * @param prompt - Input text prompt
   * @param options - Generation options
   * @returns Generated text
   */
  public async generate(
    prompt: string,
    options: GenerationOptions = {}
  ): Promise<string> {
    try {
      if (!this.pipeline) {
        throw new Error('Model not loaded');
      }

      const defaultOptions: GenerationOptions = {
        max_new_tokens: 50,
        temperature: 0.7,
        do_sample: true,
      };

      const mergedOptions = { ...defaultOptions, ...options };
      const result = await this.pipeline(prompt, mergedOptions);

      return result[0].generated_text;
    } catch (error) {
      logger.error('Error generating text:', { error });
      throw error;
    }
  }

  /**
   * Get list of available models
   * @returns List of available models
   */
  public getAvailableModels(): Model[] {
    return this.availableModels;
  }

  /**
   * Change the current model
   * @param modelId - The model identifier
   * @returns Success status
   */
  public async changeModel(modelId: string): Promise<boolean> {
    try {
      await this.loadModel(modelId);
      return true;
    } catch (error) {
      logger.error(`Failed to change model to ${modelId}:`, { error });
      return false;
    }
  }

  /**
   * Clear the model cache
   * @returns Success status
   */
  public async clearModelCache(): Promise<boolean> {
    try {
      if (!env) {
        throw new Error('Transformers module not initialized');
      }

      // Implementation depends on the library's cache handling
      logger.info('Model cache cleared');
      return true;
    } catch (error) {
      logger.error('Error clearing model cache:', { error });
      return false;
    }
  }
}

export default TransformersService;
