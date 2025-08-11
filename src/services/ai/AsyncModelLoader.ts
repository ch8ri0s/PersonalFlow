import { logger } from '../../utils/logger';
import { EventEmitter } from 'events';

/**
 * Model loading states
 */
export enum ModelLoadingState {
  IDLE = 'idle',
  LOADING = 'loading',
  LOADED = 'loaded',
  ERROR = 'error',
  CACHED = 'cached',
}

/**
 * Model loading progress information
 */
export interface ModelLoadingProgress {
  modelId: string;
  state: ModelLoadingState;
  progress: number; // 0-100
  message: string;
  error?: string;
  startTime?: number;
  endTime?: number;
  downloadedMB?: number;
  totalMB?: number;
}

/**
 * Model loading options
 */
export interface ModelLoadingOptions {
  priority?: number; // Higher priority models load first
  maxRetries?: number;
  timeout?: number; // milliseconds
  cacheDir?: string;
  quantized?: boolean;
  useBackground?: boolean; // Load in background without blocking
  progressCallback?: (progress: ModelLoadingProgress) => void;
}

/**
 * Model cache entry
 */
interface ModelCacheEntry {
  model: any;
  loadTime: number;
  lastAccessed: number;
  modelId: string;
  size: number; // estimated size in MB
}

/**
 * Model loading queue item
 */
interface QueueItem {
  modelId: string;
  options: ModelLoadingOptions;
  promise: Promise<any>;
  resolve: (model: any) => void;
  reject: (error: Error) => void;
  priority: number;
  retryCount: number;
}

/**
 * AsyncModelLoader - Handles asynchronous AI model loading with caching,
 * queuing, and progress tracking
 */
export class AsyncModelLoader extends EventEmitter {
  private modelCache = new Map<string, ModelCacheEntry>();
  private loadingQueue: QueueItem[] = [];
  private currentlyLoading = new Map<string, ModelLoadingProgress>();
  private maxCacheSize = 2; // Maximum number of models to keep in memory
  private maxCacheSizeMB = 1024; // Maximum cache size in MB
  private isProcessingQueue = false;
  private transformersModule: any = null;

  constructor() {
    super();
    this.setMaxListeners(50); // Allow more listeners for progress tracking
  }

  /**
   * Initialize the transformers module if not already loaded
   */
  private async initializeTransformers(): Promise<void> {
    if (this.transformersModule) {
      return;
    }

    try {
      logger.info('Initializing @xenova/transformers module...');
      const module = await import('@xenova/transformers');
      this.transformersModule = {
        pipeline: module.pipeline,
        env: module.env,
      };
      logger.info('Transformers module initialized successfully');
    } catch (error) {
      logger.error('Failed to initialize transformers module:', { error });
      throw new Error('Failed to initialize AI model loader');
    }
  }

  /**
   * Load a model asynchronously with optional caching and queuing
   */
  async loadModel(
    modelId: string,
    pipelineType: string = 'text-generation',
    options: ModelLoadingOptions = {}
  ): Promise<any> {
    const defaultOptions: ModelLoadingOptions = {
      priority: 1,
      maxRetries: 3,
      timeout: 300000, // 5 minutes
      quantized: true,
      useBackground: false,
      ...options,
    };

    // Check if model is already cached and recently accessed
    if (this.isModelCached(modelId)) {
      const cached = this.modelCache.get(modelId)!;
      cached.lastAccessed = Date.now();
      logger.info(`Using cached model: ${modelId}`);

      this.emitProgress(modelId, {
        modelId,
        state: ModelLoadingState.CACHED,
        progress: 100,
        message: 'Model loaded from cache',
      });

      return cached.model;
    }

    // Check if model is currently loading
    if (this.currentlyLoading.has(modelId)) {
      logger.info(
        `Model ${modelId} is already loading, waiting for completion...`
      );
      return this.waitForModelLoading(modelId);
    }

    // Add to loading queue
    return this.enqueueModelLoading(modelId, pipelineType, defaultOptions);
  }

  /**
   * Preload models in the background
   */
  async preloadModels(
    models: Array<{
      modelId: string;
      pipelineType?: string;
      options?: ModelLoadingOptions;
    }>
  ): Promise<void> {
    logger.info(`Starting background preload of ${models.length} models`);

    const preloadPromises = models.map(
      ({ modelId, pipelineType = 'text-generation', options = {} }) =>
        this.loadModel(modelId, pipelineType, {
          ...options,
          useBackground: true,
          priority: options.priority || 0.5, // Lower priority for background loading
        }).catch((error) => {
          logger.warn(`Failed to preload model ${modelId}:`, { error });
          return null;
        })
    );

    await Promise.allSettled(preloadPromises);
    logger.info('Background model preloading completed');
  }

  /**
   * Check if a model is cached and valid
   */
  private isModelCached(modelId: string): boolean {
    const cached = this.modelCache.get(modelId);
    if (!cached) return false;

    // Check if cache entry is too old (24 hours)
    const maxAge = 24 * 60 * 60 * 1000;
    if (Date.now() - cached.loadTime > maxAge) {
      this.modelCache.delete(modelId);
      return false;
    }

    return true;
  }

  /**
   * Wait for a model that's currently loading
   */
  private async waitForModelLoading(modelId: string): Promise<any> {
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        reject(new Error(`Timeout waiting for model ${modelId} to load`));
      }, 300000); // 5 minute timeout

      const onComplete = (progress: ModelLoadingProgress) => {
        if (progress.modelId === modelId) {
          clearTimeout(timeout);
          this.removeListener('modelLoaded', onComplete);
          this.removeListener('modelError', onError);

          if (
            progress.state === ModelLoadingState.LOADED &&
            this.isModelCached(modelId)
          ) {
            resolve(this.modelCache.get(modelId)!.model);
          } else if (progress.state === ModelLoadingState.ERROR) {
            reject(new Error(progress.error || 'Model loading failed'));
          }
        }
      };

      const onError = (progress: ModelLoadingProgress) => {
        if (progress.modelId === modelId) {
          clearTimeout(timeout);
          this.removeListener('modelLoaded', onComplete);
          this.removeListener('modelError', onError);
          reject(new Error(progress.error || 'Model loading failed'));
        }
      };

      this.on('modelLoaded', onComplete);
      this.on('modelError', onError);
    });
  }

  /**
   * Add model loading request to queue
   */
  private async enqueueModelLoading(
    modelId: string,
    pipelineType: string,
    options: ModelLoadingOptions
  ): Promise<any> {
    return new Promise((resolve, reject) => {
      const queueItem: QueueItem = {
        modelId,
        options: { ...options, pipelineType } as any,
        promise: Promise.resolve(),
        resolve,
        reject,
        priority: options.priority || 1,
        retryCount: 0,
      };

      // Store pipeline type in options
      (queueItem.options as any).pipelineType = pipelineType;

      this.loadingQueue.push(queueItem);

      // Sort queue by priority (higher priority first)
      this.loadingQueue.sort((a, b) => b.priority - a.priority);

      logger.info(
        `Added model ${modelId} to loading queue (position: ${this.loadingQueue.length}, priority: ${options.priority})`
      );

      // Process queue if not already processing
      this.processQueue();
    });
  }

  /**
   * Process the model loading queue
   */
  private async processQueue(): Promise<void> {
    if (this.isProcessingQueue || this.loadingQueue.length === 0) {
      return;
    }

    this.isProcessingQueue = true;
    logger.info(
      `Processing model loading queue (${this.loadingQueue.length} items)`
    );

    try {
      while (this.loadingQueue.length > 0) {
        const queueItem = this.loadingQueue.shift()!;
        await this.processQueueItem(queueItem);
      }
    } catch (error) {
      logger.error('Error processing model loading queue:', { error });
    } finally {
      this.isProcessingQueue = false;
    }
  }

  /**
   * Process a single queue item
   */
  private async processQueueItem(queueItem: QueueItem): Promise<void> {
    const { modelId, options, resolve, reject } = queueItem;
    const pipelineType = (options as any).pipelineType || 'text-generation';

    try {
      // Check cache once more in case it was loaded while in queue
      if (this.isModelCached(modelId)) {
        const cached = this.modelCache.get(modelId)!;
        cached.lastAccessed = Date.now();
        resolve(cached.model);
        return;
      }

      // Start loading
      const model = await this.performModelLoading(
        modelId,
        pipelineType,
        options
      );
      resolve(model);
    } catch (error) {
      // Retry logic
      if (queueItem.retryCount < (options.maxRetries || 3)) {
        queueItem.retryCount++;
        logger.warn(
          `Retrying model loading for ${modelId} (attempt ${queueItem.retryCount})`
        );

        // Add back to queue with lower priority
        queueItem.priority = Math.max(0, queueItem.priority - 0.1);
        this.loadingQueue.unshift(queueItem);
        return;
      }

      logger.error(
        `Failed to load model ${modelId} after ${queueItem.retryCount} retries:`,
        { error }
      );
      reject(error as Error);
    }
  }

  /**
   * Perform the actual model loading
   */
  private async performModelLoading(
    modelId: string,
    pipelineType: string,
    options: ModelLoadingOptions
  ): Promise<any> {
    const startTime = Date.now();

    // Initialize progress tracking
    const progress: ModelLoadingProgress = {
      modelId,
      state: ModelLoadingState.LOADING,
      progress: 0,
      message: 'Initializing model loading...',
      startTime,
    };

    this.currentlyLoading.set(modelId, progress);
    this.emitProgress(modelId, progress);

    try {
      // Initialize transformers if needed
      await this.initializeTransformers();

      progress.progress = 10;
      progress.message = 'Downloading model files...';
      this.emitProgress(modelId, progress);

      // Set up progress callback
      const progressCallback = (downloadProgress: any) => {
        if (downloadProgress.progress !== undefined) {
          progress.progress = 10 + downloadProgress.progress * 0.8; // 10-90%
          progress.message = `Downloading: ${downloadProgress.file || 'model files'}`;

          if (downloadProgress.loaded && downloadProgress.total) {
            progress.downloadedMB =
              Math.round((downloadProgress.loaded / (1024 * 1024)) * 100) / 100;
            progress.totalMB =
              Math.round((downloadProgress.total / (1024 * 1024)) * 100) / 100;
          }

          this.emitProgress(modelId, progress);

          // Call user-provided progress callback
          if (options.progressCallback) {
            options.progressCallback(progress);
          }
        }
      };

      // Configure model loading options
      const modelOptions: any = {
        cache_dir: options.cacheDir || './ai-models-cache',
        quantized: options.quantized,
        progress_callback: progressCallback,
      };

      // Load the model
      logger.info(
        `Loading AI model: ${modelId} with pipeline: ${pipelineType}`
      );
      const model = await this.transformersModule.pipeline(
        pipelineType,
        modelId,
        modelOptions
      );

      progress.progress = 95;
      progress.message = 'Finalizing model initialization...';
      this.emitProgress(modelId, progress);

      // Cache the model
      await this.cacheModel(modelId, model);

      // Complete loading
      const endTime = Date.now();
      progress.state = ModelLoadingState.LOADED;
      progress.progress = 100;
      progress.message = `Model loaded successfully in ${endTime - startTime}ms`;
      progress.endTime = endTime;

      this.currentlyLoading.delete(modelId);
      this.emitProgress(modelId, progress);
      this.emit('modelLoaded', progress);

      logger.info(
        `Successfully loaded model ${modelId} in ${endTime - startTime}ms`
      );
      return model;
    } catch (error) {
      const endTime = Date.now();
      progress.state = ModelLoadingState.ERROR;
      progress.error = error instanceof Error ? error.message : String(error);
      progress.message = `Failed to load model: ${progress.error}`;
      progress.endTime = endTime;

      this.currentlyLoading.delete(modelId);
      this.emitProgress(modelId, progress);
      this.emit('modelError', progress);

      throw error;
    }
  }

  /**
   * Cache a loaded model
   */
  private async cacheModel(modelId: string, model: any): Promise<void> {
    const estimatedSize = 100; // Rough estimate in MB - could be improved with actual size calculation

    // Check if we need to free up cache space
    await this.evictCacheIfNeeded(estimatedSize);

    const cacheEntry: ModelCacheEntry = {
      model,
      loadTime: Date.now(),
      lastAccessed: Date.now(),
      modelId,
      size: estimatedSize,
    };

    this.modelCache.set(modelId, cacheEntry);
    logger.info(`Cached model ${modelId} (estimated size: ${estimatedSize}MB)`);
  }

  /**
   * Evict models from cache if needed
   */
  private async evictCacheIfNeeded(newModelSize: number): Promise<void> {
    const currentCacheSize = Array.from(this.modelCache.values()).reduce(
      (total, entry) => total + entry.size,
      0
    );

    // Check if we exceed size limits
    if (
      this.modelCache.size >= this.maxCacheSize ||
      currentCacheSize + newModelSize > this.maxCacheSizeMB
    ) {
      // Sort by last accessed time (oldest first)
      const entries = Array.from(this.modelCache.entries()).sort(
        ([, a], [, b]) => a.lastAccessed - b.lastAccessed
      );

      // Remove oldest entries
      let freedSize = 0;
      const toRemove: string[] = [];

      for (const [modelId, entry] of entries) {
        toRemove.push(modelId);
        freedSize += entry.size;

        // Stop if we've freed enough space and are under the count limit
        if (
          this.modelCache.size - toRemove.length < this.maxCacheSize &&
          currentCacheSize - freedSize + newModelSize <= this.maxCacheSizeMB
        ) {
          break;
        }
      }

      // Remove selected entries
      toRemove.forEach((modelId) => {
        this.modelCache.delete(modelId);
        logger.info(`Evicted model from cache: ${modelId}`);
      });

      if (toRemove.length > 0) {
        logger.info(
          `Freed ${freedSize}MB of cache space by removing ${toRemove.length} models`
        );
      }
    }
  }

  /**
   * Emit progress event
   */
  private emitProgress(modelId: string, progress: ModelLoadingProgress): void {
    this.emit('progress', progress);
    this.emit(`progress:${modelId}`, progress);
  }

  /**
   * Get current loading status for all models
   */
  getLoadingStatus(): Map<string, ModelLoadingProgress> {
    return new Map(this.currentlyLoading);
  }

  /**
   * Get cached models info
   */
  getCacheInfo(): Array<{ modelId: string; size: number; lastAccessed: Date }> {
    return Array.from(this.modelCache.entries()).map(([modelId, entry]) => ({
      modelId,
      size: entry.size,
      lastAccessed: new Date(entry.lastAccessed),
    }));
  }

  /**
   * Clear specific model from cache
   */
  clearModelFromCache(modelId: string): boolean {
    const result = this.modelCache.delete(modelId);
    if (result) {
      logger.info(`Cleared model from cache: ${modelId}`);
    }
    return result;
  }

  /**
   * Clear all cached models
   */
  clearCache(): void {
    const modelCount = this.modelCache.size;
    this.modelCache.clear();
    logger.info(`Cleared all cached models (${modelCount} models removed)`);
  }

  /**
   * Cancel loading for a specific model
   */
  cancelModelLoading(modelId: string): boolean {
    // Remove from queue
    const queueIndex = this.loadingQueue.findIndex(
      (item) => item.modelId === modelId
    );
    if (queueIndex !== -1) {
      const queueItem = this.loadingQueue.splice(queueIndex, 1)[0];
      queueItem.reject(new Error('Model loading cancelled'));
      logger.info(`Cancelled queued model loading: ${modelId}`);
      return true;
    }

    // If currently loading, we can't really cancel it, but we can mark it
    if (this.currentlyLoading.has(modelId)) {
      logger.warn(`Cannot cancel model loading in progress: ${modelId}`);
      return false;
    }

    return false;
  }

  /**
   * Get queue status
   */
  getQueueStatus(): Array<{
    modelId: string;
    priority: number;
    retryCount: number;
  }> {
    return this.loadingQueue.map((item) => ({
      modelId: item.modelId,
      priority: item.priority,
      retryCount: item.retryCount,
    }));
  }

  /**
   * Shutdown the model loader
   */
  async shutdown(): Promise<void> {
    logger.info('Shutting down AsyncModelLoader...');

    // Cancel all queued loads
    this.loadingQueue.forEach((item) => {
      item.reject(new Error('Model loader shutting down'));
    });
    this.loadingQueue = [];

    // Clear cache
    this.clearCache();

    // Clear current loading states
    this.currentlyLoading.clear();

    this.removeAllListeners();
    logger.info('AsyncModelLoader shut down complete');
  }
}
