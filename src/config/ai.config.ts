/* eslint-disable security/detect-non-literal-fs-filename */
/**
 * Centralized AI/LLM Configuration for PersonalFlow CRM
 * Single source of truth for all AI provider settings and runtime switching
 */
import { readFileSync, existsSync } from 'fs';
import { join } from 'path';

export type AIProvider =
  | 'openai'
  | 'anthropic'
  | 'embedded'
  | 'local'
  | 'transformers';

export interface AIProviderConfig {
  provider: AIProvider;
  apiKey?: string;
  baseURL?: string;
  model: string;
  maxTokens: number;
  temperature: number;
  timeout: number;
  retries: number;
}

export interface VectorDBConfig {
  provider: 'embedded' | 'pinecone' | 'qdrant';
  dimension: number;
  metric: 'cosine' | 'euclidean' | 'dot';
  config: Record<string, any>;
}

export interface AIConfig {
  // Primary provider for text generation
  primary: AIProviderConfig;

  // Fallback providers in order of preference
  fallbacks: AIProviderConfig[];

  // Vector database configuration
  vectorDB: VectorDBConfig;

  // Embedding model configuration
  embeddings: {
    provider: AIProvider;
    model: string;
    dimension: number;
    maxBatchSize: number;
  };

  // Local transformers configuration
  transformers: {
    embeddingModel: string;
    textModel: string;
    cacheModels: boolean;
    modelsPath: string;
    quantized: boolean;
  };

  // Prompt configuration
  prompts: {
    baseDir: string;
    cache: boolean;
    reloadOnChange: boolean;
  };

  // Performance settings
  performance: {
    maxConcurrent: number;
    cacheEnabled: boolean;
    cacheTTL: number; // seconds
  };

  // Privacy settings
  privacy: {
    logPrompts: boolean;
    logResponses: boolean;
    shareErrorData: boolean;
  };
}

/**
 * Default AI configuration
 */
const DEFAULT_CONFIG: AIConfig = {
  primary: {
    provider: 'transformers',
    model: 'Xenova/flan-t5-base',
    maxTokens: 512,
    temperature: 0.3,
    timeout: 30000,
    retries: 3,
  },
  fallbacks: [
    {
      provider: 'openai',
      model: 'gpt-4o-mini',
      maxTokens: 4096,
      temperature: 0.7,
      timeout: 30000,
      retries: 3,
    },
  ],
  vectorDB: {
    provider: 'embedded',
    dimension: 384,
    metric: 'cosine',
    config: {
      indexType: 'flat',
      persistPath: './data/vector_store',
    },
  },
  embeddings: {
    provider: 'transformers',
    model: 'Xenova/all-MiniLM-L6-v2',
    dimension: 384,
    maxBatchSize: 32,
  },
  transformers: {
    embeddingModel: 'Xenova/all-MiniLM-L6-v2',
    textModel: 'Xenova/flan-t5-base',
    cacheModels: true,
    modelsPath: './models',
    quantized: true,
  },
  prompts: {
    baseDir: './prompts',
    cache: true,
    reloadOnChange: true,
  },
  performance: {
    maxConcurrent: 5,
    cacheEnabled: true,
    cacheTTL: 3600,
  },
  privacy: {
    logPrompts: false,
    logResponses: false,
    shareErrorData: false,
  },
};

/**
 * AI Configuration Manager
 */
export class AIConfigManager {
  private config: AIConfig;
  private listeners: Array<(config: AIConfig) => void> = [];

  constructor(initialConfig?: Partial<AIConfig>) {
    this.config = { ...DEFAULT_CONFIG, ...initialConfig };
  }

  /**
   * Get current configuration
   */
  getConfig(): AIConfig {
    return { ...this.config };
  }

  /**
   * Update configuration
   */
  updateConfig(updates: Partial<AIConfig>): void {
    this.config = { ...this.config, ...updates };
    this.notifyListeners();
  }

  /**
   * Switch primary AI provider
   */
  switchProvider(provider: AIProvider, apiKey?: string): void {
    const existingConfig = this.config.primary;

    this.config.primary = {
      ...existingConfig,
      provider,
      apiKey: apiKey || existingConfig.apiKey,
      model: this.getDefaultModel(provider),
    };

    this.notifyListeners();
  }

  /**
   * Get provider configuration by name
   */
  getProviderConfig(provider: AIProvider): AIProviderConfig | null {
    if (this.config.primary.provider === provider) {
      return this.config.primary;
    }

    return this.config.fallbacks.find((p) => p.provider === provider) || null;
  }

  /**
   * Add configuration change listener
   */
  onConfigChange(listener: (config: AIConfig) => void): () => void {
    this.listeners.push(listener);
    return () => {
      const index = this.listeners.indexOf(listener);
      if (index > -1) {
        this.listeners.splice(index, 1);
      }
    };
  }

  /**
   * Load YAML prompt from file system
   */
  loadPrompt(filename: string): string | null {
    try {
      const promptPath = join(this.config.prompts.baseDir, filename);
      if (!existsSync(promptPath)) {
        return null;
      }
      return readFileSync(promptPath, 'utf-8');
    } catch (error) {
      // Use proper logging instead of console
      if (typeof window !== 'undefined' && (window as any).logger) {
        (window as any).logger.warn(
          `Failed to load prompt ${filename}:`,
          error
        );
      }
      return null;
    }
  }

  /**
   * Check if provider is available (has API key if needed)
   */
  isProviderAvailable(provider: AIProvider): boolean {
    const config = this.getProviderConfig(provider);
    if (!config) return false;

    // Embedded, local, and transformers providers don't need API keys
    if (
      provider === 'embedded' ||
      provider === 'local' ||
      provider === 'transformers'
    ) {
      return true;
    }

    // External providers need API keys
    return !!config.apiKey;
  }

  /**
   * Get available providers in order of preference
   */
  getAvailableProviders(): AIProvider[] {
    const providers: AIProvider[] = [];

    if (this.isProviderAvailable(this.config.primary.provider)) {
      providers.push(this.config.primary.provider);
    }

    for (const fallback of this.config.fallbacks) {
      if (this.isProviderAvailable(fallback.provider)) {
        providers.push(fallback.provider);
      }
    }

    return providers;
  }

  private notifyListeners(): void {
    this.listeners.forEach((listener) => listener(this.config));
  }

  private getDefaultModel(provider: AIProvider): string {
    switch (provider) {
      case 'openai':
        return 'gpt-4o-mini';
      case 'anthropic':
        return 'claude-3-haiku-20240307';
      case 'embedded':
        return 'llama3.2-3b-instruct';
      case 'local':
        return 'llama3.2-3b-instruct';
      case 'transformers':
        return 'Xenova/flan-t5-base';
      default:
        return 'gpt-4o-mini';
    }
  }
}

/**
 * Global AI configuration instance
 */
export const aiConfig = new AIConfigManager();

/**
 * Environment-based configuration loader
 */
export function loadConfigFromEnvironment(): Partial<AIConfig> {
  const config: Partial<AIConfig> = {};

  // Load API keys from environment
  if (process.env.OPENAI_API_KEY) {
    config.primary = {
      ...DEFAULT_CONFIG.primary,
      provider: 'openai',
      apiKey: process.env.OPENAI_API_KEY,
    };
  }

  if (process.env.ANTHROPIC_API_KEY) {
    if (!config.primary) {
      config.primary = {
        ...DEFAULT_CONFIG.primary,
        provider: 'anthropic',
        apiKey: process.env.ANTHROPIC_API_KEY,
      };
    } else {
      config.fallbacks = [
        ...(config.fallbacks || DEFAULT_CONFIG.fallbacks),
        {
          provider: 'anthropic',
          model: 'claude-3-haiku-20240307',
          apiKey: process.env.ANTHROPIC_API_KEY,
          maxTokens: 4096,
          temperature: 0.7,
          timeout: 30000,
          retries: 3,
        },
      ];
    }
  }

  // Load vector DB settings
  if (process.env.VECTOR_DB_PROVIDER) {
    config.vectorDB = {
      ...DEFAULT_CONFIG.vectorDB,
      provider: process.env.VECTOR_DB_PROVIDER as any,
    };
  }

  // Load privacy settings
  if (process.env.AI_LOG_PROMPTS === 'true') {
    config.privacy = {
      ...DEFAULT_CONFIG.privacy,
      logPrompts: true,
    };
  }

  return config;
}

/**
 * Initialize AI configuration with environment variables
 */
export function initializeAIConfig(): void {
  const envConfig = loadConfigFromEnvironment();
  aiConfig.updateConfig(envConfig);
}
