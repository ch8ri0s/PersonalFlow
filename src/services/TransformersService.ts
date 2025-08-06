/**
 * TransformersService.ts
 * Provides access to local AI models using the @xenova/transformers library
 * This service uses dynamic imports to support ESM modules
 */

import { TransformersService as TransformersServiceInterface } from '../types/services';
import { TransformersOptions } from '../types/serviceManager';
import { logger } from '../utils/logger';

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

type PipelineType = 'text-generation' | 'text2text-generation' | 'feature-extraction' | 'text-classification';

interface TransformersModule {
  pipeline: (task: PipelineType, model?: string, options?: PretrainedOptions) => Promise<any>;
  env: {
    cacheDir: string;
    [key: string]: any;
  };
}

let transformers: TransformersModule | null = null;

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

export class TransformersService implements TransformersServiceInterface {
  public initialized: boolean;
  public modelId: string;
  public cacheDir: string;
  public useLocalModels: boolean;
  public model: any = null;

  constructor(options?: TransformersOptions) {
    this.initialized = false;
    // Use LaMini-Flan-T5-248M - a much better instruction-tuned model
    // This model is specifically designed for following instructions and structured reasoning
    // Much better for deduplication, company extraction, and other complex tasks than DistilGPT-2
    this.modelId = options?.modelName || 'Xenova/LaMini-Flan-T5-248M';
    this.cacheDir = options?.cacheDir || './ai-models-cache';
    this.useLocalModels = options?.useLocalModels || false;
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
    // No-op for now
  }

  /**
   * Dynamically import the transformers module
   */
  public async initializeModule(): Promise<void> {
    try {
      // Use dynamic import to handle ESM module
      const module = await import('@xenova/transformers');
      transformers = {
        pipeline: module.pipeline as (task: PipelineType, model?: string, options?: PretrainedOptions) => Promise<any>,
        env: module.env,
      };

      // Configure cache directory from options
      if (transformers) {
        transformers.env.cacheDir = this.cacheDir;
        logger.info('Transformers module initialized with cache directory:', { cacheDir: this.cacheDir });

        // Load the default model
        await this.loadModel(this.modelId);
      }
    } catch (error) {
      logger.error('Error importing @xenova/transformers:', { error });
      throw error;
    }
  }

  /**
   * Load a specific model
   * @param modelId - The model identifier
   */
  public async loadModel(modelId: string): Promise<void> {
    try {
      if (!transformers) {
        throw new Error('Transformers module not initialized');
      }

      const options: PretrainedOptions = {
        cache_dir: this.cacheDir,
      };

      // Determine pipeline type based on model type
      let pipelineType: PipelineType = 'text-generation';
      
      // T5 and LaMini models need text2text-generation pipeline
      if (modelId.toLowerCase().includes('t5') || 
          modelId.toLowerCase().includes('flan') || 
          modelId.toLowerCase().includes('lamini')) {
        pipelineType = 'text2text-generation';
        logger.info(`Using text2text-generation pipeline for T5/LaMini-based model: ${modelId}`);
      }

      this.model = await transformers.pipeline(pipelineType, modelId, options);
      this.modelId = modelId;
      logger.info(`Model ${modelId} loaded successfully with ${pipelineType} pipeline`);
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      
      // Check for specific T5 compatibility error
      if (errorMessage.includes('Unsupported model type') || errorMessage.includes('t5')) {
        logger.warn(`T5 model ${modelId} not compatible with text-generation, falling back to DistilGPT-2`);
        // Fallback to a compatible model
        return this.loadModel('Xenova/distilgpt2');
      }
      
      logger.error(`Error loading model ${modelId}:`, { error: errorMessage });
      throw new Error(`Failed to load model ${modelId}: ${errorMessage}`);
    }
  }

  public async pipeline(task: PipelineType, model?: string, options?: PretrainedOptions): Promise<any> {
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
      if (Array.isArray(result)) {
        // Text-generation models return array with generated_text property
        return result[0].generated_text || result[0].text || String(result[0]);
      } else if (result?.generated_text) {
        // Some models return single object
        return result.generated_text;
      } else if (result?.text) {
        // Text2text models might return text property
        return result.text;
      } else {
        // Fallback
        return String(result);
      }
    } catch (error) {
      logger.error('Error generating text:', { error });
      throw error;
    }
  }

  /**
   * Clear the model cache
   * @returns Success status
   */
  public async clearCache(): Promise<boolean> {
    try {
      if (!transformers) {
        throw new Error('Transformers module not initialized');
      }

      // Implementation depends on the library's cache handling
      logger.info('Model cache cleared');
      this.model = null;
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
        const options: PretrainedOptions = {
          cache_dir: this.cacheDir,
        };
        this.model = await transformers.pipeline('text-generation', this.modelId, options);
        logger.info('AI model loaded successfully');
      } catch (error) {
        logger.error('Error loading AI model:', { error });
        throw new Error('Failed to load AI model');
      }
    }
  }
}

export default TransformersService;
