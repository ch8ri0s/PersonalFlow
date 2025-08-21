import { logger } from '../utils/logger';
import { BaseService } from './BaseService';
import { ServiceResult } from '../types/services';
import { SettingsService } from '../types/services';
import { withApiErrorHandling, withServiceErrorHandling, createErrorContext } from '../utils/errorHandling';
import { ServiceResultBuilder } from '../utils/ServiceResultBuilder';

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
}

/**
 * OpikService handles LLM observability and evaluation
 */
export class OpikService extends BaseService {
  private client: OpikClient | null = null;
  private config: OpikConfiguration;
  private settingsService: SettingsService;

  constructor(settingsService: SettingsService) {
    super('OpikService');
    this.settingsService = settingsService;
    this.config = {
      enabled: false,
      projectName: 'PersonalFlow-CRM',
      workspace: 'default'
    };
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
  async createTrace(
    name: string,
    input: any,
    metadata?: Record<string, any>,
    tags?: string[]
  ): Promise<ServiceResult<string | null>> {
    logger.debug('[Opik] createTrace called', {
      name,
      input: typeof input === 'object' ? JSON.stringify(input).substring(0, 100) : String(input).substring(0, 100),
      metadata,
      tags,
      isEnabled: this.isEnabled(),
      hasClient: !!this.client
    });

    if (!this.isEnabled()) {
      logger.warn('[Opik] Trace not created - service disabled', { name });
      return ServiceResultBuilder.success(null);
    }

    if (!this.client) {
      logger.warn('[Opik] Trace not created - client not initialized', { name });
      return ServiceResultBuilder.success(null);
    }

    const result = await withApiErrorHandling(
      async () => {
        const trace = {
          name,
          input,
          startTime: new Date(),
          metadata: {
            ...metadata,
            service: 'PersonalFlow-CRM',
            version: process.env.npm_package_version || '1.0.5'
          },
          tags: ['personalflow-crm', ...(tags || [])]
        };

        logger.info('[Opik] Creating trace', { 
          name, 
          traceDataSize: JSON.stringify(trace).length,
          tags: trace.tags,
          metadataKeys: Object.keys(trace.metadata)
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
      ? ServiceResultBuilder.success(result.data || null)
      : ServiceResultBuilder.fromError(result.error, 'Failed to create Opik trace');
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
      metadata,
      isEnabled: this.isEnabled(),
      hasClient: !!this.client
    });

    if (!this.isEnabled()) {
      logger.warn('[Opik] LLM call not logged - service disabled', { model, provider });
      return ServiceResultBuilder.success(undefined);
    }

    if (!this.client) {
      logger.warn('[Opik] LLM call not logged - client not initialized', { model, provider });
      return ServiceResultBuilder.success(undefined);
    }

    const result = await withApiErrorHandling(
      async () => {
        const trace = {
          name: `${provider}:${model}`,
          input: { prompt },
          output: { response },
          startTime: new Date(Date.now() - (metadata.latencyMs || 0)),
          endTime: new Date(),
          metadata: {
            model,
            provider,
            temperature: metadata.temperature,
            maxTokens: metadata.maxTokens,
            inputTokens: metadata.inputTokens,
            outputTokens: metadata.outputTokens,
            totalTokens: metadata.totalTokens,
            cost: metadata.cost,
            latencyMs: metadata.latencyMs,
            contactId: metadata.contactId,
            feature: metadata.feature,
            service: 'PersonalFlow-CRM'
          },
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