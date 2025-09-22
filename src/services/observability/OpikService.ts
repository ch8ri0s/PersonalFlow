/**
 * Opik Service - Refactored with Decomposed Modules
 *
 * Main service orchestrator that uses the decomposed modules for
 * maintainability while preserving backward compatibility.
 */

import { logger } from '../../utils/logger';
import { BaseService } from '../BaseService';
import { ServiceResult } from '../../types/services';
import { SettingsService } from '../../types/services';
import { ServiceResultBuilder } from '../../utils/ServiceResultBuilder';
import { PrivacyCompliantAnalyticsService } from '../analytics/PrivacyCompliantAnalyticsService';

// Import decomposed modules
import {
  OpikConfiguration,
  OpikTrace,
  TraceMetrics,
  DEFAULT_OPIK_CONFIG,
  OpikError,
  CircuitBreakerState,
} from './opik/types';
import {
  OpikCircuitBreaker,
  CircuitBreakerStatus,
} from './opik/CircuitBreaker';
import {
  OpikClientManager,
  ClientManagerStatus,
} from './opik/OpikClientManager';
import {
  OpikTraceManager,
  CreateTraceParams,
  UpdateTraceParams,
  LogFeedbackParams,
} from './opik/TraceManager';

/**
 * OpikService handles LLM observability and evaluation
 *
 * This refactored version uses decomposed modules for better maintainability
 * while preserving the same public API for backward compatibility.
 */
export class OpikService extends BaseService {
  private config: OpikConfiguration;
  private circuitBreaker: OpikCircuitBreaker;
  private clientManager: OpikClientManager;
  private traceManager: OpikTraceManager;
  private flushTimer: ReturnType<typeof setInterval> | null = null;

  constructor(
    private settingsService: SettingsService,
    private analyticsService?: PrivacyCompliantAnalyticsService
  ) {
    super('OpikService');

    // Initialize with proper configuration
    this.config = {
      ...DEFAULT_OPIK_CONFIG,
      enabled: DEFAULT_OPIK_CONFIG.enabled ?? false,
    };
    this.circuitBreaker = new OpikCircuitBreaker(this.config.circuitBreaker);
    this.clientManager = new OpikClientManager(
      this.config,
      this.circuitBreaker
    );
    this.traceManager = new OpikTraceManager(this.clientManager, this.config);
  }

  /**
   * Initialize the service and load configuration
   */
  protected async initializeService(): Promise<void> {
    logger.info('[Opik] Initializing Opik Service');

    await this.loadConfiguration();

    logger.info('[Opik] Configuration loaded', {
      enabled: this.config.enabled,
      hasApiKey: !!this.config.apiKey,
      endpoint: this.config.endpoint,
      projectName: this.config.projectName,
      workspace: this.config.workspace,
    });

    if (this.config.enabled && this.config.apiKey) {
      logger.info('[Opik] Attempting to initialize Opik client');
      await this.clientManager.initialize();
      this.startFlushTimer();
    } else {
      logger.warn(
        '[Opik] Service not enabled or missing configuration - skipping client initialization',
        {
          enabled: this.config.enabled,
          hasApiKey: !!this.config.apiKey,
        }
      );
    }
  }

  /**
   * Load configuration from settings and environment
   */
  private async loadConfiguration(): Promise<void> {
    try {
      const settings = await this.settingsService.getAll();

      this.config = {
        ...DEFAULT_OPIK_CONFIG,
        enabled: settings.opikEnabled === true,
        apiKey: process.env.OPIK_API_KEY || undefined,
        endpoint: process.env.OPIK_URL_OVERRIDE || DEFAULT_OPIK_CONFIG.endpoint,
        projectName:
          process.env.OPIK_PROJECT_NAME || DEFAULT_OPIK_CONFIG.projectName,
        workspace: process.env.OPIK_WORKSPACE || DEFAULT_OPIK_CONFIG.workspace,
      };

      // Update components with new configuration
      await this.clientManager.updateConfiguration(this.config);
      this.traceManager = new OpikTraceManager(this.clientManager, this.config);

      logger.info('Opik configuration loaded', {
        enabled: this.config.enabled,
        hasApiKey: !!this.config.apiKey,
        projectName: this.config.projectName,
        endpoint: this.config.endpoint,
      });
    } catch (error) {
      logger.error('Failed to load Opik configuration', { error });
      this.config.enabled = false;
    }
  }

  /**
   * Create a new trace for LLM operations
   */
  async createTrace(params: CreateTraceParams): Promise<{ id: string } | null> {
    logger.debug('[Opik] createTrace called', {
      name: params.name,
      isEnabled: this.isEnabled(),
      hasAnalyticsConsent: this.analyticsService
        ? this.analyticsService.hasConsent()
        : false,
    });

    if (!this.isEnabled()) {
      logger.warn('[Opik] Trace not created - service disabled', {
        name: params.name,
      });
      return null;
    }

    // Check privacy consent before creating traces
    if (this.analyticsService && !this.analyticsService.hasConsent()) {
      logger.info('[Opik] Trace not created - analytics consent not given', {
        name: params.name,
      });
      return null;
    }

    return await this.traceManager.createTrace(params);
  }

  /**
   * Update an existing trace with completion data
   */
  async updateTrace(params: UpdateTraceParams): Promise<boolean> {
    if (!this.isEnabled()) {
      logger.warn('[Opik] Trace not updated - service disabled', {
        traceId: params.traceId,
      });
      return false;
    }

    return await this.traceManager.updateTrace(params);
  }

  /**
   * Log feedback score for a trace
   */
  async logFeedback(params: LogFeedbackParams): Promise<boolean> {
    if (!this.isEnabled()) {
      logger.warn('[Opik] Feedback not logged - service disabled', {
        traceId: params.traceId,
      });
      return false;
    }

    return await this.traceManager.logFeedback(params);
  }

  /**
   * Trace an LLM conversation with automatic completion
   */
  async traceLLMConversation(params: {
    prompt: string;
    response: string;
    model?: string;
    metadata?: Record<string, any>;
    tags?: string[];
  }): Promise<{ id: string } | null> {
    const { prompt, response, model, metadata, tags } = params;

    // Create initial trace
    const trace = await this.createTrace({
      name: 'llm-conversation',
      input: { prompt, model },
      metadata: {
        ...metadata,
        model: model || 'unknown',
        conversationType: 'prompt-response',
      },
      tags: ['llm-conversation', ...(tags || [])],
    });

    if (!trace) {
      return null;
    }

    // Update with response
    await this.updateTrace({
      traceId: trace.id,
      output: { response },
      endTime: new Date(),
    });

    return trace;
  }

  /**
   * Get current configuration
   */
  getConfiguration(): OpikConfiguration {
    return { ...this.config };
  }

  /**
   * Update Opik configuration
   */
  async updateConfiguration(
    config: Partial<OpikConfiguration>
  ): Promise<ServiceResult<OpikConfiguration>> {
    try {
      const settings: any = {};

      // Only save user preferences, not API keys or configuration
      // API keys and configuration should come from environment variables
      if (config.enabled !== undefined) settings.opikEnabled = config.enabled;

      const result = await this.settingsService.saveSettings(settings);
      if (!result.success) {
        return ServiceResultBuilder.error(
          result.error || 'Failed to save settings'
        );
      }

      // Reload configuration
      await this.loadConfiguration();

      // Restart flush timer if needed
      if (this.config.enabled && !this.flushTimer) {
        this.startFlushTimer();
      } else if (!this.config.enabled && this.flushTimer) {
        this.stopFlushTimer();
      }

      logger.info('Opik configuration updated', this.config);
      return ServiceResultBuilder.success(this.config);
    } catch (error) {
      logger.error('Failed to update Opik configuration', { error });
      return ServiceResultBuilder.fromError(
        error,
        'Failed to update Opik configuration'
      );
    }
  }

  /**
   * Check if Opik is enabled and properly configured
   */
  isEnabled(): boolean {
    return this.config.enabled && this.clientManager.isReady();
  }

  /**
   * Get circuit breaker status for monitoring
   */
  getCircuitBreakerStatus(): CircuitBreakerStatus {
    return this.circuitBreaker.getStatus();
  }

  /**
   * Get client manager status
   */
  getClientStatus(): ClientManagerStatus {
    return this.clientManager.getStatus();
  }

  /**
   * Get trace metrics
   */
  getTraceMetrics(): TraceMetrics {
    return this.traceManager.getMetrics();
  }

  /**
   * Reset trace metrics
   */
  resetMetrics(): void {
    this.traceManager.resetMetrics();
  }

  /**
   * Manually flush pending traces
   */
  async flush(): Promise<void> {
    await this.traceManager.flush();
  }

  /**
   * Start automatic flushing of pending traces
   */
  private startFlushTimer(): void {
    if (this.flushTimer) {
      clearInterval(this.flushTimer);
    }

    const intervalMs =
      this.config.flushIntervalMs || DEFAULT_OPIK_CONFIG.flushIntervalMs!;

    this.flushTimer = setInterval(async () => {
      try {
        await this.flush();
        logger.debug('[Opik] Automatic flush completed');
      } catch (error) {
        logger.error('[Opik] Automatic flush failed', { error });
      }
    }, intervalMs);

    logger.info('[Opik] Flush timer started', { intervalMs });
  }

  /**
   * Stop automatic flushing
   */
  private stopFlushTimer(): void {
    if (this.flushTimer) {
      clearInterval(this.flushTimer);
      this.flushTimer = null;
      logger.info('[Opik] Flush timer stopped');
    }
  }

  /**
   * Service shutdown cleanup
   */
  protected async shutdownService(): Promise<void> {
    logger.info('[Opik] Shutting down Opik service');

    this.stopFlushTimer();

    try {
      await this.flush();
      await this.clientManager.disconnect();
      logger.info('[Opik] Service shutdown completed successfully');
    } catch (error) {
      logger.error('[Opik] Error during service shutdown', { error });
      throw error;
    }
  }

  // Backward compatibility methods

  /**
   * @deprecated Use createTrace instead
   */
  async trace(params: CreateTraceParams): Promise<{ id: string } | null> {
    logger.warn(
      '[Opik] Using deprecated trace method. Use createTrace instead.'
    );
    return this.createTrace(params);
  }

  /**
   * @deprecated Use updateTrace instead
   */
  async updateTraceWithCompletion(
    traceId: string,
    output: any,
    metadata?: Record<string, any>
  ): Promise<boolean> {
    logger.warn(
      '[Opik] Using deprecated updateTraceWithCompletion method. Use updateTrace instead.'
    );
    return this.updateTrace({
      traceId,
      output,
      metadata,
      endTime: new Date(),
    });
  }

  /**
   * @deprecated Use logFeedback instead
   */
  async logFeedbackScore(
    traceId: string,
    score: number,
    name?: string
  ): Promise<boolean> {
    logger.warn(
      '[Opik] Using deprecated logFeedbackScore method. Use logFeedback instead.'
    );
    return this.logFeedback({
      traceId,
      score,
      name: name || 'quality',
    });
  }
}
