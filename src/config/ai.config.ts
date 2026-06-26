// SPDX-License-Identifier: EUPL-1.2
/* eslint-disable security/detect-non-literal-fs-filename */
/**
 * Centralized AI/LLM Configuration for PersonalFlow CRM
 * Single source of truth for all AI provider settings and runtime switching
 */
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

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
    dtype: string;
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

  // Embedding queue settings
  embeddingQueue: {
    /**
     * Maximum queue size before rejecting new requests
     * @default 100
     */
    maxSize: number;
    /**
     * Number of embeddings to process in each batch
     * @default 10
     */
    batchSize: number;
    /**
     * Estimated milliseconds per embedding (for progress calculation)
     * @default 100
     */
    msPerEmbedding: number;
    /**
     * Delay between batches to prevent UI blocking (ms)
     * @default 10
     */
    batchDelayMs: number;
  };

  // Provider health and fallback settings
  providerHealth: {
    /**
     * Cache TTL for provider availability checks (ms)
     * @default 30000 (30 seconds)
     */
    cacheTTLMs: number;
    /**
     * Interval for periodic provider availability retry (ms)
     * @default 60000 (60 seconds)
     */
    retryIntervalMs: number;
    /**
     * Timeout for provider health check (ms)
     * @default 5000 (5 seconds)
     */
    healthCheckTimeoutMs: number;
  };

  // Suggestion management settings
  suggestions: {
    /**
     * Days before a pending suggestion is considered stale
     * @default 7
     */
    staleDays: number;
    /**
     * Days before archiving stale suggestions
     * @default 30
     */
    archiveDays: number;
    /**
     * Default reason for auto-archived suggestions
     * @default 'auto_expired'
     */
    autoArchiveReason: string;
    /**
     * Maximum suggestions to process in archival batch
     * @default 100
     */
    archiveBatchSize: number;
    /**
     * Refresh interval for suggestions inbox (ms)
     * @default 60000 (1 minute)
     */
    refreshIntervalMs: number;
    /**
     * Default limit for suggestion queries
     * @default 50
     */
    defaultQueryLimit: number;
  };

  // Confidence thresholds
  confidence: {
    /**
     * Minimum confidence for high-confidence suggestions (0-1)
     * @default 0.8
     */
    highThreshold: number;
    /**
     * Maximum confidence for low-confidence suggestions (0-1)
     * @default 0.6
     */
    lowThreshold: number;
    /**
     * Minimum confidence for auto-approval consideration (0-1)
     * @default 0.95
     */
    autoApprovalThreshold: number;
  };
}

/**
 * Default AI configuration
 */
const DEFAULT_CONFIG: AIConfig = {
  primary: {
    provider: 'transformers',
    model: 'onnx-community/gemma-3-1b-it-ONNX',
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
    textModel: 'onnx-community/gemma-3-1b-it-ONNX',
    cacheModels: true,
    modelsPath: './models',
    dtype: 'q4',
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
  embeddingQueue: {
    maxSize: 100,
    batchSize: 10,
    msPerEmbedding: 100,
    batchDelayMs: 10,
  },
  providerHealth: {
    cacheTTLMs: 30000, // 30 seconds
    retryIntervalMs: 60000, // 60 seconds
    healthCheckTimeoutMs: 5000, // 5 seconds
  },
  suggestions: {
    staleDays: 7,
    archiveDays: 30,
    autoArchiveReason: 'auto_expired',
    archiveBatchSize: 100,
    refreshIntervalMs: 60000, // 1 minute
    defaultQueryLimit: 50,
  },
  confidence: {
    highThreshold: 0.8,
    lowThreshold: 0.6,
    autoApprovalThreshold: 0.95,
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
        return 'onnx-community/gemma-3-1b-it-ONNX';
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

/**
 * Get centralized AI configuration values
 * Use this to access magic numbers instead of hardcoding them
 */
export function getAIConfigDefaults() {
  return {
    // Embedding queue
    EMBEDDING_QUEUE_MAX_SIZE: DEFAULT_CONFIG.embeddingQueue.maxSize,
    EMBEDDING_BATCH_SIZE: DEFAULT_CONFIG.embeddingQueue.batchSize,
    EMBEDDING_MS_PER_ITEM: DEFAULT_CONFIG.embeddingQueue.msPerEmbedding,
    EMBEDDING_BATCH_DELAY_MS: DEFAULT_CONFIG.embeddingQueue.batchDelayMs,

    // Provider health
    PROVIDER_CACHE_TTL_MS: DEFAULT_CONFIG.providerHealth.cacheTTLMs,
    PROVIDER_RETRY_INTERVAL_MS: DEFAULT_CONFIG.providerHealth.retryIntervalMs,
    PROVIDER_HEALTH_CHECK_TIMEOUT_MS:
      DEFAULT_CONFIG.providerHealth.healthCheckTimeoutMs,

    // Suggestions
    SUGGESTION_STALE_DAYS: DEFAULT_CONFIG.suggestions.staleDays,
    SUGGESTION_ARCHIVE_DAYS: DEFAULT_CONFIG.suggestions.archiveDays,
    SUGGESTION_AUTO_ARCHIVE_REASON:
      DEFAULT_CONFIG.suggestions.autoArchiveReason,
    SUGGESTION_ARCHIVE_BATCH_SIZE: DEFAULT_CONFIG.suggestions.archiveBatchSize,
    SUGGESTION_REFRESH_INTERVAL_MS:
      DEFAULT_CONFIG.suggestions.refreshIntervalMs,
    SUGGESTION_DEFAULT_LIMIT: DEFAULT_CONFIG.suggestions.defaultQueryLimit,

    // Confidence thresholds
    CONFIDENCE_HIGH: DEFAULT_CONFIG.confidence.highThreshold,
    CONFIDENCE_LOW: DEFAULT_CONFIG.confidence.lowThreshold,
    CONFIDENCE_AUTO_APPROVAL: DEFAULT_CONFIG.confidence.autoApprovalThreshold,
  };
}

/**
 * Configuration documentation for developers
 */
export function getAIConfigDocumentation(): string {
  const config = aiConfig.getConfig();
  return `
AI CONFIGURATION DOCUMENTATION
==============================

EMBEDDING QUEUE SETTINGS:
-------------------------
  maxSize: ${config.embeddingQueue.maxSize}           - Maximum queue size before rejecting
  batchSize: ${config.embeddingQueue.batchSize}          - Items per processing batch
  msPerEmbedding: ${config.embeddingQueue.msPerEmbedding}     - Estimated ms per embedding (for ETA)
  batchDelayMs: ${config.embeddingQueue.batchDelayMs}        - Delay between batches (prevents UI block)

PROVIDER HEALTH SETTINGS:
-------------------------
  cacheTTLMs: ${config.providerHealth.cacheTTLMs}       - Cache duration for availability checks
  retryIntervalMs: ${config.providerHealth.retryIntervalMs}  - Interval for retry attempts
  healthCheckTimeoutMs: ${config.providerHealth.healthCheckTimeoutMs} - Timeout for health checks

SUGGESTION SETTINGS:
--------------------
  staleDays: ${config.suggestions.staleDays}            - Days before marking as stale
  archiveDays: ${config.suggestions.archiveDays}          - Days before auto-archival
  archiveBatchSize: ${config.suggestions.archiveBatchSize}   - Items per archival batch
  refreshIntervalMs: ${config.suggestions.refreshIntervalMs} - Inbox refresh interval

CONFIDENCE THRESHOLDS:
----------------------
  highThreshold: ${config.confidence.highThreshold}       - Minimum for "high confidence" (${config.confidence.highThreshold * 100}%)
  lowThreshold: ${config.confidence.lowThreshold}        - Maximum for "low confidence" (${config.confidence.lowThreshold * 100}%)
  autoApprovalThreshold: ${config.confidence.autoApprovalThreshold} - Minimum for auto-approval (${config.confidence.autoApprovalThreshold * 100}%)

ENVIRONMENT VARIABLES:
----------------------
  AI_EMBEDDING_QUEUE_MAX_SIZE
  AI_EMBEDDING_BATCH_SIZE
  AI_PROVIDER_CACHE_TTL_MS
  AI_PROVIDER_RETRY_INTERVAL_MS
  AI_SUGGESTION_STALE_DAYS
  AI_SUGGESTION_ARCHIVE_DAYS
  AI_CONFIDENCE_HIGH_THRESHOLD
  AI_CONFIDENCE_LOW_THRESHOLD
`;
}
