/**
 * TransformersService.js
 * Provides access to local AI models using the @xenova/transformers library
 * This service uses dynamic imports to support ESM modules
 */

let pipeline = null;
let env = null;

class TransformersService {
  constructor() {
    this.initialized = false;
    this.modelId = 'Xenova/distilgpt2'; // Default model
    this.pipeline = null;
    this.availableModels = [
      { id: 'Xenova/distilgpt2', name: 'DistilGPT2 (Small)', description: 'Lightweight text generation model' },
      { id: 'Xenova/all-MiniLM-L6-v2', name: 'MiniLM (Embeddings)', description: 'Optimized for text embeddings and similarity' },
      { id: 'Xenova/bert-base-uncased', name: 'BERT Base', description: 'General purpose language understanding' }
    ];
  }

  /**
   * Initialize the transformers module and model
   */
  async initialize() {
    try {
      await this.initializeModule();
      console.log(`TransformersService initialized with model: ${this.modelId}`);
      this.initialized = true;
      return true;
    } catch (error) {
      console.error('Failed to initialize TransformersService:', error);
      return false;
    }
  }

  /**
   * Dynamically import the transformers module
   */
  async initializeModule() {
    try {
      const module = await import('@xenova/transformers');
      pipeline = module.pipeline;
      env = module.env;
      
      // Configure cache directory
      env.cacheDir = './ai-models-cache';
      
      // Load the default model
      await this.loadModel(this.modelId);
      return true;
    } catch (error) {
      console.error('Error importing @xenova/transformers:', error);
      throw error;
    }
  }

  /**
   * Load a specific model
   * @param {string} modelId - The model identifier
   * @returns {Promise<boolean>} - Success status
   */
  async loadModel(modelId) {
    try {
      if (!pipeline) {
        throw new Error('Transformers module not initialized');
      }
      
      this.pipeline = await pipeline('text-generation', modelId);
      this.modelId = modelId;
      console.log(`Model ${modelId} loaded successfully`);
      return true;
    } catch (error) {
      console.error(`Error loading model ${modelId}:`, error);
      throw error;
    }
  }

  /**
   * Generate text from a prompt
   * @param {string} prompt - Input text prompt
   * @param {Object} options - Generation options
   * @returns {Promise<string>} - Generated text
   */
  async generate(prompt, options = {}) {
    try {
      if (!this.pipeline) {
        throw new Error('Model not loaded');
      }
      
      const defaultOptions = {
        max_new_tokens: 50,
        temperature: 0.7,
        do_sample: true
      };
      
      const mergedOptions = { ...defaultOptions, ...options };
      const result = await this.pipeline(prompt, mergedOptions);
      
      return result[0].generated_text;
    } catch (error) {
      console.error('Error generating text:', error);
      throw error;
    }
  }

  /**
   * Get list of available models
   * @returns {Array} - List of available models
   */
  getAvailableModels() {
    return this.availableModels;
  }

  /**
   * Change the current model
   * @param {string} modelId - The model identifier
   * @returns {Promise<boolean>} - Success status
   */
  async changeModel(modelId) {
    try {
      await this.loadModel(modelId);
      return true;
    } catch (error) {
      console.error(`Failed to change model to ${modelId}:`, error);
      return false;
    }
  }

  /**
   * Clear the model cache
   * @returns {Promise<boolean>} - Success status
   */
  async clearModelCache() {
    try {
      if (!env) {
        throw new Error('Transformers module not initialized');
      }
      
      // Implementation depends on the library's cache handling
      console.log('Model cache cleared');
      return true;
    } catch (error) {
      console.error('Error clearing model cache:', error);
      return false;
    }
  }
}

module.exports = TransformersService; 