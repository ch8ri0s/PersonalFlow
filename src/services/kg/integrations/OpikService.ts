/**
 * Opik Observability Service for Knowledge Graph
 * LLM observability and tracing integrated with KG architecture
 */

import { logger } from '../../../utils/logger';
import type { EntityType, EntityService } from '../EntityService';
import type { SettingsService } from '../SettingsService';
import { SecureConfigService } from '../SecureConfigService';

interface OpikTrace {
  id: string;
  name: string;
  input: any;
  output?: any;
  metadata?: Record<string, any>;
  startTime: Date;
  endTime?: Date;
  error?: string;
  tags?: string[];
}

interface OpikSpan {
  id: string;
  traceId: string;
  name: string;
  startTime: Date;
  endTime?: Date;
  metadata?: Record<string, any>;
}

export class OpikService {
  private enabled: boolean = false;
  private traces: Map<string, OpikTrace> = new Map();
  private spans: Map<string, OpikSpan> = new Map();
  private apiKey: string | null = null;
  private endpoint: string;
  private entityService: EntityService;
  private settingsService: SettingsService;
  private secureConfigService: SecureConfigService;
  private consentChecked: boolean = false;
  private loggingStartedAt: Date | null = null;
  private initialized: boolean = false;

  constructor(entityService: EntityService, settingsService: SettingsService) {
    if (!entityService) throw new Error('EntityService is required for OpikService');
    if (!settingsService) throw new Error('SettingsService is required for OpikService');

    this.entityService = entityService;
    this.settingsService = settingsService;
    this.secureConfigService = new SecureConfigService((entityService as any).db);
    this.endpoint = 'http://localhost:5173'; // Default endpoint
    // DO NOT call initialize() here - must be called explicitly
  }

  async initialize(): Promise<void> {
    if (this.initialized) {
      logger.warn('OpikService already initialized');
      return;
    }
    this.apiKey = await this.secureConfigService.getOAuthCredential('opik', 'api_key');
    this.endpoint = await this.secureConfigService.getOAuthCredential('opik', 'endpoint') || 'http://localhost:5173';
    this.enabled = !!this.apiKey;

    if (this.enabled) {
      // Check for consent if services are available
      if (this.entityService && this.settingsService) {
        await this.checkOrCreateConsent();
      }
      logger.info('Opik observability initialized');
    } else {
      logger.info('Opik observability disabled (no API key)');
    }

    this.initialized = true;
  }

  /**
   * Check for existing consent or create new one
   */
  private async checkOrCreateConsent(): Promise<void> {
    if (!this.entityService || this.consentChecked) return;

    try {
      // Check for existing consent
      const consents = await this.entityService.queryEntities({
        type: 'Consent',
        properties: { consent_type: 'opik_observability' }
      });

      if (!consents.success || !consents.data || consents.data.length === 0) {
        // Create consent entity
        await this.entityService.createEntity({
          type: 'Consent',
          data: {
            consent_type: 'opik_observability',
            granted: true,
            purpose: 'LLM observability and performance monitoring',
            data_categories: ['performance_metrics', 'llm_traces', 'system_telemetry'],
            granted_at: new Date(),
            revocable: true,
            integration_name: 'Opik',
            auto_granted: true, // Auto-granted based on API key presence
            notice: 'Opik observability enabled for development and debugging'
          }
        } as any);
        logger.info('Created Opik observability consent entity');
        this.loggingStartedAt = new Date();
        logger.info(`Opik logging started at: ${this.loggingStartedAt.toISOString()}`);
      }

      this.consentChecked = true;
    } catch (error) {
      logger.error('Failed to check/create Opik consent:', error as any);
    }
  }

  /**
   * Revoke consent and disable Opik
   */
  async revokeConsent(): Promise<void> {
    if (!this.entityService) return;

    try {
      const consents = await this.entityService.queryEntities({
        type: 'Consent',
        properties: { consent_type: 'opik_observability', granted: true }
      });

      if (consents.success && consents.data && consents.data.length > 0) {
        for (const consent of consents.data) {
          await this.entityService.updateEntity({
            id: consent.id,
            data: {
              granted: false,
              revoked_at: new Date(),
              revoked_reason: 'User disabled Opik observability'
            }
          });
        }
      }

      this.enabled = false;
      logger.info('Opik observability consent revoked');
    } catch (error) {
      logger.error('Failed to revoke Opik consent:', error as any);
    }
  }

  // Start a trace for KG operations
  async startTrace(
    name: string,
    input: any,
    metadata?: Record<string, any>
  ): Promise<string> {
    // Check consent before logging - if no consent, no logs
    if (!this.enabled) return 'disabled';

    // Check consent status
    const hasConsent = await this.hasOpikConsent();
    if (!hasConsent) {
      // No consent = no logs
      return 'no-consent';
    }

    // Ensure logging timestamp is recorded
    if (!this.loggingStartedAt) {
      this.loggingStartedAt = new Date();
      logger.info(`Opik logging started at: ${this.loggingStartedAt.toISOString()}`);
    }

    const traceId = `trace_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;

    const trace: OpikTrace = {
      id: traceId,
      name,
      input,
      metadata,
      startTime: new Date(),
      tags: ['kg_operation']
    };

    this.traces.set(traceId, trace);

    logger.debug('Opik trace started', { traceId, name });
    return traceId;
  }

  // End a trace
  async endTrace(
    traceId: string,
    output?: any,
    error?: string
  ): Promise<void> {
    if (!this.enabled) return;

    const trace = this.traces.get(traceId);
    if (!trace) return;

    trace.output = output;
    trace.error = error;
    trace.endTime = new Date();

    // In production, send to Opik server
    if (this.apiKey && this.endpoint) {
      try {
        await this.sendToOpik(trace);
      } catch (error) {
        logger.error('Failed to send trace to Opik', error as Error);
      }
    }

    this.traces.delete(traceId);
    logger.debug('Opik trace ended', { traceId });
  }

  // Create a span within a trace
  async startSpan(
    traceId: string,
    name: string,
    metadata?: Record<string, any>
  ): Promise<string> {
    if (!this.enabled) return 'disabled';

    const spanId = `span_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;

    const span: OpikSpan = {
      id: spanId,
      traceId,
      name,
      startTime: new Date(),
      metadata
    };

    this.spans.set(spanId, span);
    return spanId;
  }

  // End a span
  async endSpan(spanId: string): Promise<void> {
    if (!this.enabled) return;

    const span = this.spans.get(spanId);
    if (!span) return;

    span.endTime = new Date();
    this.spans.delete(spanId);
  }

  // Track LLM calls for KG operations
  async trackLLMCall(
    operation: string,
    provider: string,
    model: string,
    input: any,
    output: any,
    metadata?: Record<string, any>
  ): Promise<void> {
    if (!this.enabled) return;

    const traceId = await this.startTrace(`llm_${operation}`, input, {
      provider,
      model,
      ...metadata
    });

    await this.endTrace(traceId, output);
  }

  // Track vector operations
  async trackVectorOperation(
    operation: 'generate' | 'search' | 'store',
    entityType: EntityType,
    metadata?: Record<string, any>
  ): Promise<void> {
    if (!this.enabled) return;

    const traceId = await this.startTrace(`vector_${operation}`, {
      entity_type: entityType
    }, metadata);

    await this.endTrace(traceId, { success: true });
  }

  // Track search operations
  async trackSearchOperation(
    searchType: string,
    query: any,
    resultCount: number,
    duration: number
  ): Promise<void> {
    if (!this.enabled) return;

    const traceId = await this.startTrace(`search_${searchType}`, query, {
      result_count: resultCount,
      duration_ms: duration
    });

    await this.endTrace(traceId, { result_count: resultCount });
  }

  // Send trace to Opik server (placeholder - implement based on Opik API)
  private async sendToOpik(trace: OpikTrace): Promise<void> {
    // In production, implement actual Opik API call
    logger.debug('Would send to Opik', {
      traceId: trace.id,
      duration: trace.endTime ?
        (trace.endTime.getTime() - trace.startTime.getTime()) : 0
    });
  }

  // Get metrics summary
  getMetrics(): Record<string, any> {
    return {
      enabled: this.enabled,
      active_traces: this.traces.size,
      active_spans: this.spans.size
    };
  }

  // Flush all pending traces
  async flush(): Promise<void> {
    if (!this.enabled) return;

    for (const [traceId, trace] of this.traces) {
      await this.endTrace(traceId, null, 'Flushed on shutdown');
    }
  }

  /**
   * Check if Opik consent is granted
   */
  private async hasOpikConsent(): Promise<boolean> {
    if (!this.entityService) return this.enabled;

    try {
      const consents = await this.entityService.queryEntities({
        type: 'Consent',
        properties: { consent_type: 'opik_observability', granted: true }
      });

      return !!(consents.success && consents.data && consents.data.length > 0);
    } catch (error) {
      logger.error('Failed to check Opik consent:', error as any);
      return false;
    }
  }

  isEnabled(): boolean {
    return this.enabled;
  }
}