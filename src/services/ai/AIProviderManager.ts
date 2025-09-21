/**
 * AI Provider Manager
 *
 * Manages AI provider selection, routing, and fallback logic
 */

import { logger } from '../../utils/logger';
import { ServiceResult } from '../../types/services';
import { ServiceResultBuilder } from '../../utils/ServiceResultBuilder';
import type { SettingsService } from '../../types/services';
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
 * AIProviderManager handles provider selection and routing
 */
export class AIProviderManager {
  private config: AIConfiguration;
  private providers: Map<AIProvider, AIProviderClient | null> = new Map();
  private providerStatus: Map<AIProvider, ProviderStatus> = new Map();
  private settingsService: SettingsService | null = null;

  constructor(config?: Partial<AIConfiguration>) {
    this.config = { ...DEFAULT_AI_CONFIG, ...config };
    this.initializeProviderStatus();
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
   * Route generation request to appropriate provider
   */
  async routeGeneration(
    prompt: string,
    options?: AIGenerationOptions
  ): Promise<ServiceResult<AIResponse>> {
    try {
      const provider = await this.selectProvider(options);
      const client = this.providers.get(provider);

      if (!client) {
        return ServiceResultBuilder.error(
          `No client available for provider: ${provider}`
        );
      }

      const result = await client.generate(prompt, options);

      if (result.success) {
        this.recordProviderSuccess(provider);
      } else {
        this.recordProviderFailure(provider, result.error || 'Unknown error');
      }

      return result;
    } catch (error) {
      logger.error('[AIProviderManager] Failed to route generation', { error });
      return ServiceResultBuilder.error(
        error instanceof Error ? error.message : 'Failed to route AI generation'
      );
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
}