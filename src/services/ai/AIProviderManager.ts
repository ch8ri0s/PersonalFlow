/**
 * AI Provider Manager
 *
 * Manages AI provider selection, routing, and fallback logic
 */

import { logger } from '../../utils/logger';
import { ServiceResult } from '../../types/services';
import { ServiceResultBuilder } from '../../utils/ServiceResultBuilder';
import type { SettingsService } from '../../types/services';
import { BaseService } from '../BaseService';
import {
  AIProvider,
  AIConfiguration,
  APIKeyConfig,
  AIProviderClient,
  AIGenerationOptions,
  AIResponse,
  DEFAULT_AI_CONFIG,
} from './types';

/**
 * Provider status tracking
 */
interface ProviderStatus {
  available: boolean;
  lastError?: string;
  lastCheck: Date;
  failureCount: number;
}

/**
 * Rate limiting configuration
 */
interface RateLimitConfig {
  maxRequestsPerMinute: number;
  maxRequestsPerHour: number;
  maxConcurrentRequests: number;
  burstLimit: number;
}

/**
 * Rate limit tracking
 */
interface RateLimitTracker {
  minuteWindow: { count: number; resetTime: Date };
  hourWindow: { count: number; resetTime: Date };
  currentConcurrent: number;
  burstCount: number;
  burstResetTime: Date;
  lastRequestTime: Date;
}

/**
 * AIProviderManager handles provider selection and routing
 */
export class AIProviderManager extends BaseService {
  private config: AIConfiguration;
  private providers: Map<AIProvider, AIProviderClient | null> = new Map();
  private providerStatus: Map<AIProvider, ProviderStatus> = new Map();
  private settingsService: SettingsService | null = null;
  private rateLimitTrackers: Map<AIProvider, RateLimitTracker> = new Map();
  private requestQueue: Array<{ resolve: Function; reject: Function; request: () => Promise<any> }> = [];
  private isProcessingQueue = false;

  // Default rate limits (can be overridden per provider)
  private readonly defaultRateLimits: RateLimitConfig = {
    maxRequestsPerMinute: 20,
    maxRequestsPerHour: 100,
    maxConcurrentRequests: 3,
    burstLimit: 5,
  };

  // Provider-specific rate limits
  private readonly providerRateLimits: Map<AIProvider, RateLimitConfig> = new Map([
    [AIProvider.OPENAI, {
      maxRequestsPerMinute: 60,
      maxRequestsPerHour: 500,
      maxConcurrentRequests: 5,
      burstLimit: 10,
    }],
    [AIProvider.ANTHROPIC, {
      maxRequestsPerMinute: 50,
      maxRequestsPerHour: 400,
      maxConcurrentRequests: 4,
      burstLimit: 8,
    }],
    [AIProvider.LOCAL, {
      maxRequestsPerMinute: 100,
      maxRequestsPerHour: 1000,
      maxConcurrentRequests: 10,
      burstLimit: 20,
    }],
  ]);

  constructor(config?: Partial<AIConfiguration>) {
    super('AIProviderManager');
    this.config = { ...DEFAULT_AI_CONFIG, ...config };
    this.initializeProviderStatus();
    this.initializeRateLimitTrackers();
  }

  /**
   * Service-specific initialization logic
   */
  protected async initializeService(): Promise<void> {
    logger.info('[AIProviderManager] Initializing AI Provider Manager');
    // Provider initialization happens via registerProvider calls from AIService
  }

  /**
   * Initialize provider status tracking
   */
  private initializeProviderStatus(): void {
    Object.values(AIProvider).forEach((provider) => {
      this.providerStatus.set(provider, {
        available: false,
        lastCheck: new Date(),
        failureCount: 0,
      });
    });
  }

  /**
   * Initialize rate limit trackers for each provider
   */
  private initializeRateLimitTrackers(): void {
    const now = new Date();
    Object.values(AIProvider).forEach((provider) => {
      this.rateLimitTrackers.set(provider, {
        minuteWindow: { count: 0, resetTime: new Date(now.getTime() + 60000) },
        hourWindow: { count: 0, resetTime: new Date(now.getTime() + 3600000) },
        currentConcurrent: 0,
        burstCount: 0,
        burstResetTime: new Date(now.getTime() + 1000),
        lastRequestTime: now,
      });
    });
  }

  /**
   * Set settings service for dynamic configuration
   */
  setSettingsService(settingsService: SettingsService | null): void {
    this.settingsService = settingsService;
  }

  /**
   * Update API keys configuration
   */
  updateApiKeys(apiKeys: APIKeyConfig): void {
    this.config.apiKeys = { ...this.config.apiKeys, ...apiKeys };
    logger.info('[AIProviderManager] API keys updated', {
      hasOpenAI: !!apiKeys.openai,
      hasAnthropic: !!apiKeys.anthropic,
    });
  }

  /**
   * Register a provider client
   */
  registerProvider(provider: AIProvider, client: AIProviderClient | null): void {
    this.providers.set(provider, client);
    if (client) {
      this.providerStatus.set(provider, {
        available: true,
        lastCheck: new Date(),
        failureCount: 0,
      });
      logger.info(`[AIProviderManager] Registered provider: ${provider}`);
    }
  }

  /**
   * Get a provider client
   */
  getProvider(provider: AIProvider): AIProviderClient | null {
    return this.providers.get(provider) || null;
  }

  /**
   * Select the best available provider based on options
   */
  async selectProvider(options?: AIGenerationOptions): Promise<AIProvider> {
    // If specific provider requested and available, use it
    if (options?.provider) {
      const client = this.providers.get(options.provider);
      if (client && this.isProviderAvailable(options.provider)) {
        return options.provider;
      }
      logger.warn(`[AIProviderManager] Requested provider ${options.provider} not available`);
    }

    // If useLocal is specified, prefer local
    if (options?.useLocal) {
      if (this.isProviderAvailable(AIProvider.LOCAL)) {
        return AIProvider.LOCAL;
      }
    }

    // Try to get provider from settings
    if (this.settingsService) {
      try {
        const settings = await this.settingsService.getAll();
        const preferredProvider = settings.aiModel as AIProvider;
        if (preferredProvider && this.isProviderAvailable(preferredProvider)) {
          return preferredProvider;
        }
      } catch (error) {
        logger.warn('[AIProviderManager] Failed to get settings', { error });
      }
    }

    // Fallback order: OpenAI -> Anthropic -> Local
    const fallbackOrder = [AIProvider.OPENAI, AIProvider.ANTHROPIC, AIProvider.LOCAL];
    for (const provider of fallbackOrder) {
      if (this.isProviderAvailable(provider)) {
        logger.info(`[AIProviderManager] Using fallback provider: ${provider}`);
        return provider;
      }
    }

    // Default to local if nothing else available
    return AIProvider.LOCAL;
  }

  /**
   * Check if a provider is available
   */
  isProviderAvailable(provider: AIProvider): boolean {
    const client = this.providers.get(provider);
    const status = this.providerStatus.get(provider);

    if (!client) return false;

    // Check if provider has been failing too much
    if (status && status.failureCount >= (this.config.circuitBreaker?.maxFailures || 3)) {
      const resetTime = new Date(
        status.lastCheck.getTime() + (this.config.circuitBreaker?.resetTimeout || 60000)
      );
      if (new Date() < resetTime) {
        return false; // Still in circuit breaker timeout
      }
      // Reset failure count after timeout
      status.failureCount = 0;
    }

    // Check API key availability for cloud providers
    switch (provider) {
      case AIProvider.OPENAI:
        return !!this.config.apiKeys.openai;
      case AIProvider.ANTHROPIC:
        return !!this.config.apiKeys.anthropic;
      case AIProvider.LOCAL:
        return true; // Local is always "available" to try
      default:
        return false;
    }
  }

  /**
   * Record provider failure
   */
  recordProviderFailure(provider: AIProvider, error: string): void {
    const status = this.providerStatus.get(provider);
    if (status) {
      status.failureCount++;
      status.lastError = error;
      status.lastCheck = new Date();
      status.available = status.failureCount < (this.config.circuitBreaker?.maxFailures || 3);

      logger.warn(`[AIProviderManager] Provider ${provider} failure recorded`, {
        failureCount: status.failureCount,
        error,
      });
    }
  }

  /**
   * Record provider success
   */
  recordProviderSuccess(provider: AIProvider): void {
    const status = this.providerStatus.get(provider);
    if (status) {
      status.failureCount = 0;
      status.lastCheck = new Date();
      status.available = true;
      delete status.lastError;
    }
  }

  /**
   * Check if rate limit is exceeded for a provider
   */
  private isRateLimited(provider: AIProvider): { limited: boolean; reason?: string; retryAfter?: number } {
    const tracker = this.rateLimitTrackers.get(provider);
    if (!tracker) {
      return { limited: false };
    }

    const now = new Date();
    const limits = this.providerRateLimits.get(provider) || this.defaultRateLimits;

    // Reset windows if needed
    if (now >= tracker.minuteWindow.resetTime) {
      tracker.minuteWindow = { count: 0, resetTime: new Date(now.getTime() + 60000) };
    }
    if (now >= tracker.hourWindow.resetTime) {
      tracker.hourWindow = { count: 0, resetTime: new Date(now.getTime() + 3600000) };
    }
    if (now >= tracker.burstResetTime) {
      tracker.burstCount = 0;
      tracker.burstResetTime = new Date(now.getTime() + 1000);
    }

    // Check concurrent requests limit
    if (tracker.currentConcurrent >= limits.maxConcurrentRequests) {
      return {
        limited: true,
        reason: `Concurrent request limit exceeded (${limits.maxConcurrentRequests})`,
        retryAfter: 100, // Retry in 100ms
      };
    }

    // Check burst limit (requests within 1 second)
    if (tracker.burstCount >= limits.burstLimit) {
      const retryAfter = tracker.burstResetTime.getTime() - now.getTime();
      return {
        limited: true,
        reason: `Burst limit exceeded (${limits.burstLimit} requests/second)`,
        retryAfter: Math.max(retryAfter, 0),
      };
    }

    // Check minute window
    if (tracker.minuteWindow.count >= limits.maxRequestsPerMinute) {
      const retryAfter = tracker.minuteWindow.resetTime.getTime() - now.getTime();
      return {
        limited: true,
        reason: `Minute rate limit exceeded (${limits.maxRequestsPerMinute} requests/minute)`,
        retryAfter: Math.max(retryAfter, 0),
      };
    }

    // Check hour window
    if (tracker.hourWindow.count >= limits.maxRequestsPerHour) {
      const retryAfter = tracker.hourWindow.resetTime.getTime() - now.getTime();
      return {
        limited: true,
        reason: `Hourly rate limit exceeded (${limits.maxRequestsPerHour} requests/hour)`,
        retryAfter: Math.max(retryAfter, 0),
      };
    }

    return { limited: false };
  }

  /**
   * Increment rate limit counters
   */
  private incrementRateLimitCounters(provider: AIProvider): void {
    const tracker = this.rateLimitTrackers.get(provider);
    if (tracker) {
      const now = new Date();
      tracker.minuteWindow.count++;
      tracker.hourWindow.count++;
      tracker.currentConcurrent++;
      tracker.burstCount++;
      tracker.lastRequestTime = now;

      logger.debug(`[AIProviderManager] Rate limit counters incremented for ${provider}`, {
        minute: tracker.minuteWindow.count,
        hour: tracker.hourWindow.count,
        concurrent: tracker.currentConcurrent,
        burst: tracker.burstCount,
      });
    }
  }

  /**
   * Decrement concurrent request counter
   */
  private decrementConcurrentCounter(provider: AIProvider): void {
    const tracker = this.rateLimitTrackers.get(provider);
    if (tracker && tracker.currentConcurrent > 0) {
      tracker.currentConcurrent--;
    }
  }

  /**
   * Process queued requests when rate limits allow
   */
  private async processRequestQueue(): Promise<void> {
    if (this.isProcessingQueue || this.requestQueue.length === 0) {
      return;
    }

    this.isProcessingQueue = true;

    while (this.requestQueue.length > 0) {
      const nextRequest = this.requestQueue[0];

      try {
        const result = await nextRequest.request();
        nextRequest.resolve(result);
        this.requestQueue.shift();
      } catch (error) {
        nextRequest.reject(error);
        this.requestQueue.shift();
      }

      // Small delay between queued requests
      await new Promise(resolve => setTimeout(resolve, 100));
    }

    this.isProcessingQueue = false;
  }

  /**
   * Route generation request to appropriate provider
   */
  async routeGeneration(
    prompt: string,
    options?: AIGenerationOptions
  ): Promise<ServiceResult<AIResponse>> {
    try {
      const provider = await this.selectProvider(options);

      // Check rate limits
      const rateLimitCheck = this.isRateLimited(provider);
      if (rateLimitCheck.limited) {
        // If we should queue the request
        if (options?.queueIfRateLimited) {
          logger.info(`[AIProviderManager] Request queued due to rate limit: ${rateLimitCheck.reason}`);

          return new Promise((resolve, reject) => {
            this.requestQueue.push({
              resolve,
              reject,
              request: () => this.executeGeneration(provider, prompt, options),
            });

            // Start processing queue after a delay
            setTimeout(() => this.processRequestQueue(), rateLimitCheck.retryAfter || 100);
          });
        }

        logger.warn(`[AIProviderManager] Rate limit exceeded for ${provider}`, {
          reason: rateLimitCheck.reason,
          retryAfter: rateLimitCheck.retryAfter,
        });

        return ServiceResultBuilder.error(
          `Rate limit exceeded: ${rateLimitCheck.reason}. Retry after ${rateLimitCheck.retryAfter}ms`
        );
      }

      // Execute the generation
      return await this.executeGeneration(provider, prompt, options);
    } catch (error) {
      logger.error('[AIProviderManager] Failed to route generation', { error });
      return ServiceResultBuilder.error(
        error instanceof Error ? error.message : 'Failed to route AI generation'
      );
    }
  }

  /**
   * Execute generation request with rate limit tracking
   */
  private async executeGeneration(
    provider: AIProvider,
    prompt: string,
    options?: AIGenerationOptions
  ): Promise<ServiceResult<AIResponse>> {
    const client = this.providers.get(provider);

    if (!client) {
      return ServiceResultBuilder.error(
        `No client available for provider: ${provider}`
      );
    }

    // Increment rate limit counters
    this.incrementRateLimitCounters(provider);

    try {
      const result = await client.generate(prompt, options);

      if (result.success) {
        this.recordProviderSuccess(provider);
      } else {
        this.recordProviderFailure(provider, result.error || 'Unknown error');
      }

      return result;
    } finally {
      // Always decrement concurrent counter
      this.decrementConcurrentCounter(provider);
    }
  }

  /**
   * Get provider health status
   */
  getProviderHealth(): Record<string, any> {
    const health: Record<string, any> = {};

    this.providerStatus.forEach((status, provider) => {
      health[provider] = {
        available: status.available && this.isProviderAvailable(provider),
        failureCount: status.failureCount,
        lastCheck: status.lastCheck.toISOString(),
        lastError: status.lastError,
        hasApiKey: this.hasApiKey(provider),
      };
    });

    return health;
  }

  /**
   * Check if provider has API key configured
   */
  private hasApiKey(provider: AIProvider): boolean {
    switch (provider) {
      case AIProvider.OPENAI:
        return !!this.config.apiKeys.openai;
      case AIProvider.ANTHROPIC:
        return !!this.config.apiKeys.anthropic;
      case AIProvider.LOCAL:
        return true; // Local doesn't need API key
      default:
        return false;
    }
  }

  /**
   * Get model configuration for a provider
   */
  getModelConfig(provider: AIProvider): string {
    switch (provider) {
      case AIProvider.OPENAI:
        return this.config.modelMap.openai;
      case AIProvider.ANTHROPIC:
        return this.config.modelMap.anthropic;
      case AIProvider.LOCAL:
        return this.config.modelMap.local || 'default';
      default:
        return 'unknown';
    }
  }

  /**
   * Validate all provider configurations
   */
  async validateConfigurations(): Promise<Map<AIProvider, boolean>> {
    const validations = new Map<AIProvider, boolean>();

    for (const [provider, client] of this.providers.entries()) {
      if (client) {
        try {
          const isValid = await client.validateConfiguration();
          validations.set(provider, isValid);

          if (!isValid) {
            this.recordProviderFailure(provider, 'Configuration validation failed');
          }
        } catch (error) {
          validations.set(provider, false);
          this.recordProviderFailure(
            provider,
            error instanceof Error ? error.message : 'Validation error'
          );
        }
      } else {
        validations.set(provider, false);
      }
    }

    return validations;
  }

  /**
   * Graceful shutdown
   */
  async shutdown(): Promise<void> {
    logger.info('[AIProviderManager] Shutting down AI Provider Manager');

    // Clear request queue
    while (this.requestQueue.length > 0) {
      const request = this.requestQueue.shift();
      if (request) {
        request.reject(new Error('Service shutting down'));
      }
    }

    // Clear all rate limit trackers
    this.rateLimitTrackers.clear();

    // Clear provider status
    this.providerStatus.clear();

    // Disconnect all providers
    this.providers.clear();

    this.initialized = false;
    logger.info('[AIProviderManager] Shutdown complete');
  }
}