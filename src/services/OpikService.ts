import { logger } from '../utils/logger';
import { BaseService } from './BaseService';
import { ServiceResult } from '../types/services';
import { SettingsService } from '../types/services';
import { withApiErrorHandling, withServiceErrorHandling, createErrorContext } from '../utils/errorHandling';
import { ServiceResultBuilder } from '../utils/ServiceResultBuilder';
import { PrivacyCompliantAnalyticsService } from './PrivacyCompliantAnalyticsService';

// Type definitions for when Opik is installed
interface OpikConfig {
  apiKey: string;
  baseUrl: string;
}

interface OpikClient {
  trace(data: any): Promise<string>;
  updateTrace(traceId: string, data: any): Promise<void>;
  createDataset(data: any): Promise<{ id: string }>;
  logFeedbackScore(traceId: string, score: any): Promise<void>;
  getOrCreateProject(data: any): Promise<any>;
  flush(): Promise<void>;
}

export interface OpikTrace {
  id: string;
  name: string;
  input: any;
  output: any;
  startTime: Date;
  endTime?: Date;
  metadata?: Record<string, any>;
  tags?: string[];
  feedbackScores?: Array<{
    name: string;
    value: number;
    reason?: string;
  }>;
}

export interface OpikConfiguration {
  enabled: boolean;
  apiKey?: string;
  endpoint?: string;
  projectName?: string;
  workspace?: string;
  // Circuit breaker configuration
  circuitBreaker?: {
    enabled: boolean;
    failureThreshold: number;
    recoveryTimeoutMs: number;
    monitorWindowMs: number;
  };
  // Batch configuration
  batchSize?: number;
  flushIntervalMs?: number;
  retryAttempts?: number;
  timeoutMs?: number;
}

// Circuit breaker states
enum CircuitBreakerState {
  CLOSED = 'CLOSED',    // Normal operation
  OPEN = 'OPEN',        // Blocking calls
  HALF_OPEN = 'HALF_OPEN' // Testing recovery
}

class OpikCircuitBreaker {
  private state: CircuitBreakerState = CircuitBreakerState.CLOSED;
  private failureCount = 0;
  private lastFailureTime = 0;
  private readonly failureThreshold: number;
  private readonly recoveryTimeoutMs: number;
  private readonly monitorWindowMs: number;

  constructor(config: OpikConfiguration['circuitBreaker']) {
    this.failureThreshold = config?.failureThreshold || 5;
    this.recoveryTimeoutMs = config?.recoveryTimeoutMs || 60000; // 1 minute
    this.monitorWindowMs = config?.monitorWindowMs || 300000; // 5 minutes
  }

  async execute<T>(operation: () => Promise<T>): Promise<T | null> {
    if (this.state === CircuitBreakerState.OPEN) {
      if (Date.now() - this.lastFailureTime > this.recoveryTimeoutMs) {
        this.state = CircuitBreakerState.HALF_OPEN;
        logger.info('OpikCircuitBreaker: Attempting recovery (HALF_OPEN)');
      } else {
        // Circuit is open, fail fast
        return null;
      }
    }

    try {
      const result = await operation();
      this.onSuccess();
      return result;
    } catch (error) {
      this.onFailure();
      throw error;
    }
  }

  private onSuccess(): void {
    this.failureCount = 0;
    this.state = CircuitBreakerState.CLOSED;
  }

  private onFailure(): void {
    this.failureCount++;
    this.lastFailureTime = Date.now();

    if (this.failureCount >= this.failureThreshold) {
      this.state = CircuitBreakerState.OPEN;
      logger.warn(`OpikCircuitBreaker: Circuit opened after ${this.failureCount} failures`);
    }
  }

  getState(): CircuitBreakerState {
    return this.state;
  }

  isCallAllowed(): boolean {
    return this.state !== CircuitBreakerState.OPEN;
  }

  reset(): void {
    this.state = CircuitBreakerState.CLOSED;
    this.failureCount = 0;
    this.lastFailureTime = 0;
  }
}

/**
 * OpikService handles LLM observability and evaluation
 */
export class OpikService extends BaseService {
  private client: OpikClient | null = null;
  private config: OpikConfiguration;
  private settingsService: SettingsService;
  private analyticsService: PrivacyCompliantAnalyticsService | null = null;
  private circuitBreaker: OpikCircuitBreaker;
  private pendingTraces: Map<string, any> = new Map();
  private flushTimer: NodeJS.Timeout | null = null;

  constructor(settingsService: SettingsService, analyticsService?: PrivacyCompliantAnalyticsService) {
    super('OpikService');
    this.settingsService = settingsService;
    this.analyticsService = analyticsService || null;
    this.config = {
      enabled: false,
      projectName: 'PersonalFlow-CRM',
      workspace: 'default',
      circuitBreaker: {
        enabled: true,
        failureThreshold: 5,
        recoveryTimeoutMs: 60000,
        monitorWindowMs: 300000
      },
      batchSize: 10,
      flushIntervalMs: 5000,
      retryAttempts: 3,
      timeoutMs: 10000
    };
    this.circuitBreaker = new OpikCircuitBreaker(this.config.circuitBreaker);
  }

  /**
   * Sanitize strings to remove potential PII
   */
  private sanitizeString(text: string): string {
    if (!text || typeof text !== 'string') return text;

    return text
      // Remove email addresses
      .replace(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Z|a-z]{2,}\b/g, '[EMAIL_REDACTED]')
      // Remove phone numbers (basic patterns)
      .replace(/\b\d{3}[-.]?\d{3}[-.]?\d{4}\b/g, '[PHONE_REDACTED]')
      .replace(/\b\(\d{3}\)\s?\d{3}[-.]?\d{4}\b/g, '[PHONE_REDACTED]')
      // Remove URLs
      .replace(/https?:\/\/(www\.)?[-a-zA-Z0-9@:%._\+~#=]{1,256}\.[a-zA-Z0-9()]{1,6}\b([-a-zA-Z0-9()@:%_\+.~#?&//=]*)/g, '[URL_REDACTED]')
      // Remove potential names (simple heuristic - capitalized words)
      .replace(/\b[A-Z][a-z]{2,}\s+[A-Z][a-z]{2,}\b/g, '[NAME_REDACTED]');
  }

  /**
   * Sanitize objects recursively to remove PII
   */
  private sanitizeObject(obj: any): any {
    if (!obj || typeof obj !== 'object') {
      return typeof obj === 'string' ? this.sanitizeString(obj) : obj;
    }

    if (Array.isArray(obj)) {
      return obj.map(item => this.sanitizeObject(item));
    }

    const sanitized: any = {};
    for (const [key, value] of Object.entries(obj)) {
      // Skip potentially sensitive keys entirely
      if (['contactId', 'email', 'phone', 'firstName', 'lastName', 'fullName'].includes(key)) {
        sanitized[key] = '[REDACTED]';
      } else if (typeof value === 'string') {
        sanitized[key] = this.sanitizeString(value);
      } else if (typeof value === 'object') {
        sanitized[key] = this.sanitizeObject(value);
      } else {
        sanitized[key] = value;
      }
    }
    return sanitized;
  }

  protected async initializeService(): Promise<void> {
    logger.info('[Opik] Initializing Opik Service');
    
    await this.loadConfiguration();
    
    logger.info('[Opik] Configuration loaded', {
      enabled: this.config.enabled,
      hasApiKey: !!this.config.apiKey,
      apiKeyPrefix: this.config.apiKey ? this.config.apiKey.substring(0, 10) + '...' : null,
      endpoint: this.config.endpoint,
      projectName: this.config.projectName,
      workspace: this.config.workspace
    });
    
    if (this.config.enabled && this.config.apiKey) {
      logger.info('[Opik] Attempting to initialize Opik client');
      await this.initializeOpikClient();
    } else {
      logger.warn('[Opik] Service not enabled or missing configuration - skipping client initialization', {
        enabled: this.config.enabled,
        hasApiKey: !!this.config.apiKey
      });
    }
  }

  private async loadConfiguration(): Promise<void> {
    try {
      const settings = await this.settingsService.getAll();
      
      this.config = {
        enabled: settings.opikEnabled || false,
        apiKey: process.env.OPIK_API_KEY || undefined,
        endpoint: process.env.OPIK_URL_OVERRIDE || 'https://www.comet.com/opik/api',
        projectName: process.env.OPIK_PROJECT_NAME || 'PersonalFlow-CRM',
        workspace: process.env.OPIK_WORKSPACE || 'default'
      };

      logger.info('Opik configuration loaded', {
        enabled: this.config.enabled,
        hasApiKey: !!this.config.apiKey,
        projectName: this.config.projectName,
        endpoint: this.config.endpoint
      });
    } catch (error) {
      logger.error('Failed to load Opik configuration', { error });
      this.config.enabled = false;
    }
  }

  private async initializeOpikClient(): Promise<void> {
    try {
      // Dynamic import to handle when opik package is not installed
      let opikModule: any;
      try {
        // Use a safer dynamic import approach
        const { createRequire } = require('module');
        const customRequire = createRequire(__filename);
        opikModule = customRequire('opik');
      } catch (importError) {
        logger.info('Opik package not installed, skipping client initialization');
        this.client = null;
        this.config.enabled = false;
        return;
      }

      const { Opik } = opikModule;
      
      const opikConfig: OpikConfig = {
        apiKey: this.config.apiKey!,
        baseUrl: this.config.endpoint!,
      };

      this.client = new Opik(opikConfig) as OpikClient;
      
      // Test connection
      await this.client.getOrCreateProject({ name: this.config.projectName! });
      
      logger.info('Opik client initialized successfully', {
        projectName: this.config.projectName,
        endpoint: this.config.endpoint
      });
    } catch (error) {
      logger.error('Failed to initialize Opik client', { error });
      this.client = null;
      this.config.enabled = false;
    }
  }

  /**
   * Create a new trace for LLM operations
   */
  async createTrace(params: {
    name: string;
    input?: any;
    metadata?: Record<string, any>;
    tags?: string[];
  }): Promise<{ id: string } | null> {
    const { name, input, metadata, tags } = params;
    logger.debug('[Opik] createTrace called', {
      name,
      input: typeof input === 'object' ? JSON.stringify(input).substring(0, 100) : String(input).substring(0, 100),
      metadata,
      tags,
      isEnabled: this.isEnabled(),
      hasClient: !!this.client,
      hasAnalyticsConsent: this.analyticsService ? this.analyticsService.hasConsent() : false
    });

    if (!this.isEnabled()) {
      logger.warn('[Opik] Trace not created - service disabled', { name });
      return null;
    }

    if (!this.client) {
      logger.warn('[Opik] Trace not created - client not initialized', { name });
      return null;
    }

    // Check privacy consent before creating traces
    if (this.analyticsService && !this.analyticsService.hasConsent()) {
      logger.info('[Opik] Trace not created - analytics consent not given', { name });
      return null;
    }

    // Use circuit breaker for external Opik API calls
    const traceId = await this.circuitBreaker.execute(async () => {
      const result = await withApiErrorHandling(
        async () => {
          // Sanitize input and metadata to remove PII
          const sanitizedInput = this.sanitizeObject(input);
          const sanitizedMetadata = this.sanitizeObject({
            ...metadata,
            service: 'PersonalFlow-CRM',
            version: process.env.npm_package_version || '1.0.5'
          });

          const trace = {
            name,
            input: sanitizedInput,
            startTime: new Date(),
            metadata: sanitizedMetadata,
            tags: ['personalflow-crm', ...(tags || [])]
          };

          logger.info('[Opik] Creating trace', { 
            name, 
            traceDataSize: JSON.stringify(trace).length,
            tags: trace.tags,
            metadataKeys: Object.keys(trace.metadata),
            circuitBreakerState: this.circuitBreaker.getState()
          });

          const traceId = await this.client!.trace(trace);
          
          logger.info('[Opik] Trace created successfully', { traceId, name });
          return traceId;
        },
        createErrorContext('create Opik trace', 'OpikService', { 
          name,
          tagsCount: tags?.length || 0,
          hasMetadata: !!metadata 
        }),
        'Opik API'
      );

      return result.success 
        ? result.data || null
        : null;
    });

    if (traceId === null) {
      // Circuit breaker is open or API call failed
      logger.warn('[Opik] Trace creation blocked by circuit breaker or API failure', { 
        name,
        circuitBreakerState: this.circuitBreaker.getState()
      });
      return null; // Graceful degradation
    }

    return { id: traceId };
  }

  /**
   * Update runtime Opik configuration
   */
  async updateConfiguration(newConfig: Partial<OpikConfiguration>): Promise<void> {
    logger.info('[Opik] Updating configuration', { 
      currentConfig: this.config,
      newConfig 
    });

    // Update configuration
    this.config = { ...this.config, ...newConfig };

    // Reinitialize circuit breaker if circuit breaker config changed
    if (newConfig.circuitBreaker) {
      this.circuitBreaker = new OpikCircuitBreaker(this.config.circuitBreaker);
      logger.info('[Opik] Circuit breaker reconfigured', {
        failureThreshold: this.config.circuitBreaker?.failureThreshold,
        recoveryTimeoutMs: this.config.circuitBreaker?.recoveryTimeoutMs
      });
    }

    // Update flush timer if interval changed
    if (newConfig.flushIntervalMs && this.flushTimer) {
      clearInterval(this.flushTimer);
      this.startFlushTimer();
    }

    // Reinitialize client if API settings changed
    if (newConfig.apiKey || newConfig.endpoint || newConfig.enabled !== undefined) {
      await this.initialize();
    }

    // Save configuration to settings service
    try {
      await this.settingsService.updateSetting('opik', this.config);
      logger.info('[Opik] Configuration saved to settings');
    } catch (error) {
      logger.warn('[Opik] Failed to save configuration to settings', { error });
    }
  }

  /**
   * Get current configuration
   */
  getConfiguration(): OpikConfiguration {
    return { ...this.config }; // Return copy to prevent external mutation
  }

  /**
   * Get circuit breaker status for monitoring
   */
  getCircuitBreakerStatus(): {
    state: string;
    isCallAllowed: boolean;
    failureCount: number;
  } {
    return {
      state: this.circuitBreaker.getState(),
      isCallAllowed: this.circuitBreaker.isCallAllowed(),
      failureCount: (this.circuitBreaker as any).failureCount || 0
    };
  }

  /**
   * Start automatic flushing of pending traces
   */
  private startFlushTimer(): void {
    if (this.flushTimer) {
      clearInterval(this.flushTimer);
    }

    const intervalMs = this.config.flushIntervalMs || 5000;
    this.flushTimer = setInterval(async () => {
      try {
        await this.flushPendingTraces();
      } catch (error) {
        logger.warn('[Opik] Failed to flush pending traces', { error });
      }
    }, intervalMs);
  }

  /**
   * Flush pending traces to Opik
   */
  private async flushPendingTraces(): Promise<void> {
    if (this.pendingTraces.size === 0) return;

    const traces = Array.from(this.pendingTraces.values());
    if (traces.length === 0) return;

    logger.debug('[Opik] Flushing pending traces', { count: traces.length });

    // Use circuit breaker for batch operations
    await this.circuitBreaker.execute(async () => {
      if (this.client) {
        await this.client.flush();
        this.pendingTraces.clear();
        logger.info('[Opik] Successfully flushed pending traces', { count: traces.length });
      }
      return null;
    });
  }

  /**
   * Complete a trace with output and optional feedback
   */
  async completeTrace(
    traceId: string,
    output: any,
    metadata?: Record<string, any>,
    feedbackScores?: Array<{ name: string; value: number; reason?: string }>
  ): Promise<ServiceResult<void>> {
    if (!this.isEnabled() || !traceId) {
      return ServiceResultBuilder.success(undefined);
    }

    const result = await withApiErrorHandling(
      async () => {
        await this.client!.updateTrace(traceId, {
          output,
          endTime: new Date(),
          metadata,
          feedbackScores
        });

        logger.debug('Opik trace completed', { traceId });
      },
      createErrorContext('complete Opik trace', 'OpikService', { 
        traceId,
        hasOutput: !!output,
        hasFeedback: !!feedbackScores 
      }),
      'Opik API'
    );

    if (!result.success) {
      logger.error('Failed to complete Opik trace', { error: result.error, traceId });
      return ServiceResultBuilder.fromError(result.error, 'Failed to complete Opik trace');
    }

    return ServiceResultBuilder.success(undefined);
  }

  /**
   * Log an LLM call with automatic tracing
   */
  async logLLMCall(
    model: string,
    provider: string,
    prompt: string,
    response: string,
    metadata: {
      temperature?: number;
      maxTokens?: number;
      inputTokens?: number;
      outputTokens?: number;
      totalTokens?: number;
      cost?: number;
      latencyMs?: number;
      contactId?: string;
      feature?: string;
    }
  ): Promise<ServiceResult<void>> {
    logger.debug('[Opik] logLLMCall called', {
      model,
      provider,
      promptLength: prompt.length,
      responseLength: response.length,
      metadata: { ...metadata, contactId: metadata.contactId ? '[REDACTED]' : undefined },
      isEnabled: this.isEnabled(),
      hasClient: !!this.client,
      hasAnalyticsConsent: this.analyticsService ? this.analyticsService.hasConsent() : false
    });

    if (!this.isEnabled()) {
      logger.warn('[Opik] LLM call not logged - service disabled', { model, provider });
      return ServiceResultBuilder.success(undefined);
    }

    if (!this.client) {
      logger.warn('[Opik] LLM call not logged - client not initialized', { model, provider });
      return ServiceResultBuilder.success(undefined);
    }

    // Check privacy consent before logging LLM calls
    if (this.analyticsService && !this.analyticsService.hasConsent()) {
      logger.info('[Opik] LLM call not logged - analytics consent not given', { model, provider });
      return ServiceResultBuilder.success(undefined);
    }

    const result = await withApiErrorHandling(
      async () => {
        // Sanitize prompt and response to remove PII
        const sanitizedInput = { prompt: this.sanitizeString(prompt) };
        const sanitizedOutput = { response: this.sanitizeString(response) };
        
        // Sanitize metadata, excluding contactId entirely for privacy
        const sanitizedMetadata = {
          model,
          provider,
          temperature: metadata.temperature,
          maxTokens: metadata.maxTokens,
          inputTokens: metadata.inputTokens,
          outputTokens: metadata.outputTokens,
          totalTokens: metadata.totalTokens,
          cost: metadata.cost,
          latencyMs: metadata.latencyMs,
          // Never send contactId to external services
          feature: metadata.feature,
          service: 'PersonalFlow-CRM'
        };

        const trace = {
          name: `${provider}:${model}`,
          input: sanitizedInput,
          output: sanitizedOutput,
          startTime: new Date(Date.now() - (metadata.latencyMs || 0)),
          endTime: new Date(),
          metadata: sanitizedMetadata,
          tags: ['llm-call', provider, model, metadata.feature || 'unknown'].filter(Boolean)
        };

        logger.info('[Opik] Logging LLM call', { 
          model, 
          provider, 
          feature: metadata.feature,
          tokens: metadata.totalTokens,
          cost: metadata.cost,
          latency: metadata.latencyMs,
          traceDataSize: JSON.stringify(trace).length
        });

        await this.client!.trace(trace);
        
        logger.info('[Opik] LLM call logged successfully', { 
          model, 
          provider, 
          feature: metadata.feature,
          tokens: metadata.totalTokens 
        });
      },
      createErrorContext('log LLM call', 'OpikService', { 
        model,
        provider,
        feature: metadata.feature,
        tokens: metadata.totalTokens
      }),
      'Opik API'
    );

    if (!result.success) {
      logger.error('[Opik] Failed to log LLM call', { 
        error: result.error, 
        model, 
        provider 
      });
      return ServiceResultBuilder.fromError(result.error, 'Failed to log LLM call');
    }

    return ServiceResultBuilder.success(undefined);
  }

  /**
   * Create evaluation dataset
   */
  async createDataset(
    name: string,
    description?: string
  ): Promise<ServiceResult<string | null>> {
    if (!this.isEnabled()) {
      return ServiceResultBuilder.success(null);
    }

    const result = await withApiErrorHandling(
      async () => {
        const dataset = await this.client!.createDataset({
          name,
          description
        });

        logger.info('Opik dataset created', { name, datasetId: dataset.id });
        return dataset.id;
      },
      createErrorContext('create Opik dataset', 'OpikService', { 
        name,
        hasDescription: !!description 
      }),
      'Opik API'
    );

    return result.success 
      ? ServiceResultBuilder.success(result.data || null)
      : ServiceResultBuilder.fromError(result.error, 'Failed to create Opik dataset');
  }

  /**
   * Add feedback score to a trace
   */
  async addFeedbackScore(
    traceId: string,
    name: string,
    value: number,
    reason?: string
  ): Promise<ServiceResult<void>> {
    if (!this.isEnabled() || !traceId) {
      return ServiceResultBuilder.success(undefined);
    }

    const result = await withApiErrorHandling(
      async () => {
        await this.client!.logFeedbackScore(traceId, {
          name,
          value,
          reason
        });

        logger.debug('Feedback score added to Opik trace', { traceId, name, value });
      },
      createErrorContext('add feedback score', 'OpikService', { 
        traceId,
        scoreName: name,
        scoreValue: value 
      }),
      'Opik API'
    );

    if (!result.success) {
      logger.error('Failed to add feedback score to Opik trace', { error: result.error, traceId });
      return ServiceResultBuilder.fromError(result.error, 'Failed to add feedback score');
    }

    return ServiceResultBuilder.success(undefined);
  }

  /**
   * Enable/disable Opik service
   */
  async setEnabled(enabled: boolean): Promise<ServiceResult<boolean>> {
    try {
      const result = await this.settingsService.saveSettings({ opikEnabled: enabled });
      if (!result.success) {
        return ServiceResultBuilder.error(result.error || 'Failed to save settings');
      }
      
      this.config.enabled = enabled;

      if (enabled && this.config.apiKey && !this.client) {
        await this.initializeOpikClient();
      }

      logger.info(`Opik service ${enabled ? 'enabled' : 'disabled'}`);
      return ServiceResultBuilder.success(enabled);
    } catch (error) {
      logger.error('Failed to update Opik enabled state', { error });
      return ServiceResultBuilder.fromError(
        error,
        `Failed to ${enabled ? 'enable' : 'disable'} Opik service`
      );
    }
  }

  /**
   * Update Opik configuration
   */
  async updateConfiguration(config: Partial<OpikConfiguration>): Promise<ServiceResult<OpikConfiguration>> {
    try {
      const settings: any = {};
      
      // Only save user preferences, not API keys or configuration
      // API keys and configuration should come from environment variables
      if (config.enabled !== undefined) settings.opikEnabled = config.enabled;

      const result = await this.settingsService.saveSettings(settings);
      if (!result.success) {
        return ServiceResultBuilder.error(result.error || 'Failed to save settings');
      }
      
      // Reload configuration
      await this.loadConfiguration();
      
      // Reinitialize client if needed
      if (this.config.enabled && this.config.apiKey) {
        await this.initializeOpikClient();
      }

      logger.info('Opik configuration updated', this.config);
      return ServiceResultBuilder.success(this.config);
    } catch (error) {
      logger.error('Failed to update Opik configuration', { error });
      return ServiceResultBuilder.fromError(error, 'Failed to update Opik configuration');
    }
  }

  /**
   * Get current configuration
   */
  getConfiguration(): OpikConfiguration {
    return { ...this.config };
  }

  /**
   * Check if Opik is enabled and properly configured
   */
  isEnabled(): boolean {
    return this.config.enabled && !!this.client;
  }

  /**
   * Get Opik tracking decorator for functions
   */
  getTrackingDecorator() {
    if (!this.isEnabled()) {
      // Return a no-op decorator if Opik is disabled
      return (target: any, propertyKey: string, descriptor: PropertyDescriptor) => {
        return descriptor;
      };
    }

    // Return the track decorator when available
    try {
      // Use createRequire to safely import the module without eval
      const { createRequire } = require('module');
      const customRequire = createRequire(__filename);
      const opikModule = customRequire('opik');
      return opikModule.track;
    } catch (error) {
      logger.warn('Opik track decorator not available', { error });
      return (target: any, propertyKey: string, descriptor: PropertyDescriptor) => {
        return descriptor;
      };
    }
  }

  /**
   * Shutdown and cleanup
   */
  async shutdown(): Promise<void> {
    const result = await withServiceErrorHandling(
      async () => {
        if (this.client) {
          // Flush any pending traces
          await this.client.flush();
          this.client = null;
        }
        
        logger.info('Opik service shut down');
      },
      createErrorContext('shutdown', 'OpikService')
    );

    if (!result.success) {
      logger.error('Error during Opik service shutdown', { error: result.error });
    }
  }
} 