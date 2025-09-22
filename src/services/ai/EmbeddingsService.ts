import { logger } from '../../utils/logger';
import { ServiceResult } from '../../types/services';
import { ServiceResultBuilder } from '../../utils/ServiceResultBuilder';
import TransformersService from './TransformersService';

export interface EmbeddingVector {
  values: Float32Array;
  dim: number;
  modelId: string;
}

/**
 * Local-only embeddings via @xenova/transformers feature-extraction.
 * Defaults to a small sentence model for speed and quality.
 */
export class EmbeddingsService {
  private transformers: TransformersService;
  private modelId: string;
  private featurePipeline: any | null = null;

  constructor(transformersService: TransformersService, modelId: string = 'intfloat/e5-small-v2') {
    this.transformers = transformersService;
    this.modelId = modelId;
  }

  /**
   * Embed a text string and L2-normalize the result.
   */
  async embedText(text: string): Promise<ServiceResult<EmbeddingVector>> {
    try {
      logger.debug('Starting embedText', { 
        textLength: text?.length || 0,
        modelId: this.modelId,
        hasPipeline: !!this.featurePipeline
      });
      
      const pipelineResult = await this.ensureFeaturePipeline();
      if (!pipelineResult.success) {
        return pipelineResult;
      }
      
      const pipeline = pipelineResult.data;
      
      // Validate pipeline again
      if (!pipeline) {
        return ServiceResultBuilder.error('Pipeline is null/undefined after initialization');
      }
      
      if (typeof pipeline !== 'function') {
        return ServiceResultBuilder.error(`Pipeline is not a function, type: ${typeof pipeline}`);
      }
      
      const input = (text || '').trim();
      if (!input) {
        logger.debug('Empty input text, returning zero vector');
        const zeroVector = { values: new Float32Array(384).fill(0), dim: 384, modelId: this.modelId };
        return ServiceResultBuilder.success(zeroVector);
      }
      
      logger.debug('Calling pipeline with input', { inputLength: input.length });
      const output = await pipeline(input);
      
      logger.debug('Pipeline output received', { 
        outputType: typeof output,
        isArray: Array.isArray(output),
        outputLength: Array.isArray(output) ? output.length : 'N/A'
      });
      
      // output may be nested arrays (sequence x dim). Mean-pool if needed.
      const arr: number[] = Array.isArray(output)
        ? (Array.isArray(output[0]) ? meanPool(output as number[][]) : (output as number[]))
        : (output?.data || output?.values || []);
      
      if (!arr || arr.length === 0) {
        logger.warn('Pipeline returned empty result, using zero vector');
        const zeroVector = { values: new Float32Array(384).fill(0), dim: 384, modelId: this.modelId };
        return ServiceResultBuilder.success(zeroVector);
      }
      
      const vec = l2normalize(new Float32Array(arr));
      logger.debug('Successfully generated embedding', { 
        vectorDim: vec.length,
        vectorNorm: Math.sqrt(vec.reduce((sum, val) => sum + val * val, 0))
      });
      
      const result = { values: vec, dim: vec.length, modelId: this.modelId };
      return ServiceResultBuilder.success(result);
    } catch (error) {
      const errorMsg = error instanceof Error ? error.message : String(error);
      const errorStack = error instanceof Error ? error.stack : undefined;
      
      logger.error('Failed to embed text', { 
        error: errorMsg,
        stack: errorStack,
        text: text?.substring(0, 100),
        modelId: this.modelId,
        transformersInitialized: this.transformers?.initialized,
        hasPipeline: !!this.featurePipeline
      });
      
      // Return a zero vector as fallback rather than an error
      const fallbackVector = { values: new Float32Array(384).fill(0), dim: 384, modelId: this.modelId };
      return ServiceResultBuilder.success(fallbackVector);
    }
  }

  /**
   * Embed a contact by composing salient fields.
   */
  async embedContact(contact: {
    first_name?: string;
    last_name?: string;
    emails?: Array<{ value?: string } | string>;
    phones?: Array<{ value?: string } | string>;
    company?: string;
    job_title?: string;
    notes?: string;
  }): Promise<ServiceResult<EmbeddingVector>> {
    try {
      const parts: string[] = [];
      if (contact.first_name || contact.last_name) parts.push(`${contact.first_name || ''} ${contact.last_name || ''}`.trim());
      const emails = (contact.emails || []).map((e: any) => (typeof e === 'string' ? e : e?.value)).filter(Boolean);
      const phones = (contact.phones || []).map((p: any) => (typeof p === 'string' ? p : p?.value)).filter(Boolean);
      if (emails.length) parts.push(emails.join(' '));
      if (phones.length) parts.push(phones.join(' '));
      if (contact.company) parts.push(contact.company);
      if (contact.job_title) parts.push(contact.job_title);
      if (contact.notes) parts.push(contact.notes);
      const text = parts.join(' | ');
      return this.embedText(text);
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      logger.error('Failed to embed contact', { error: errorMessage, contact });
      return ServiceResultBuilder.error(errorMessage);
    }
  }

  private async ensureFeaturePipeline(): Promise<ServiceResult<any>> {
    if (this.featurePipeline) {
      return ServiceResultBuilder.success(this.featurePipeline);
    }
    
    try {
      logger.debug(`Initializing feature-extraction pipeline for model: ${this.modelId}`);
      
      // Ensure transformers service is properly initialized
      if (!this.transformers) {
        return ServiceResultBuilder.error('TransformersService is not initialized');
      }
      
      // Check if transformers service is initialized
      if (!this.transformers.initialized) {
        logger.debug('TransformersService not initialized, attempting to initialize...');
        await this.transformers.initialize();
      }
      
      // Ensure pipeline method is available
      if (typeof this.transformers.pipeline !== 'function') {
        return ServiceResultBuilder.error('TransformersService pipeline method is not available');
      }
      
      // Build a feature-extraction pipeline for the chosen model
      const cacheDir = this.transformers.cacheDir || './ai-models-cache';
      logger.debug(`Using cache directory: ${cacheDir}`);
      
      const pipeline = await this.transformers.pipeline('feature-extraction' as any, this.modelId, {
        cache_dir: cacheDir,
      } as any);
      
      // Validate pipeline was created successfully
      if (!pipeline) {
        return ServiceResultBuilder.error('Pipeline creation returned null/undefined');
      }
      
      if (typeof pipeline !== 'function') {
        return ServiceResultBuilder.error(`Pipeline is not a function, got: ${typeof pipeline}`);
      }
      
      this.featurePipeline = pipeline;
      logger.info(`Feature-extraction pipeline initialized successfully for ${this.modelId}`);
      return ServiceResultBuilder.success(this.featurePipeline);
      
    } catch (e) {
      const errorMsg = e instanceof Error ? e.message : String(e);
      logger.error('Failed to initialize feature-extraction pipeline', { 
        error: errorMsg,
        modelId: this.modelId,
        transformersInitialized: !!this.transformers,
        transformersServiceInitialized: this.transformers?.initialized,
        transformersType: typeof this.transformers,
        hasPipelineMethod: this.transformers ? typeof this.transformers.pipeline : 'N/A',
        stack: e instanceof Error ? e.stack : undefined
      });
      
      return ServiceResultBuilder.error(`Feature extraction pipeline failed: ${errorMsg}`);
    }
  }
}

function meanPool(nested: number[][]): number[] {
  if (!nested.length) return [];
  const dim = nested[0].length;
  const acc = new Array(dim).fill(0);
  for (const row of nested) {
    for (let i = 0; i < dim; i++) acc[i] += row[i] || 0;
  }
  const inv = 1 / nested.length;
  for (let i = 0; i < dim; i++) acc[i] *= inv;
  return acc;
}

function l2normalize(vec: Float32Array): Float32Array {
  let sum = 0;
  for (let i = 0; i < vec.length; i++) sum += vec[i] * vec[i];
  const norm = Math.sqrt(sum) || 1;
  const out = new Float32Array(vec.length);
  for (let i = 0; i < vec.length; i++) out[i] = vec[i] / norm;
  return out;
}

export default EmbeddingsService;


