// SPDX-License-Identifier: EUPL-1.2
/* eslint-disable max-lines */
/**
 * Opik Observability Service for Knowledge Graph
 * LLM observability and tracing integrated with KG architecture
 */

import { logger } from '../../../utils/logger';
import type { EntityType, EntityService } from '../EntityService.types';
import type { SettingsService } from '../SettingsService';
import type { IDatabaseAccess } from '../../../types/IDatabaseAccess';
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

/**
 * Opik API trace payload format
 * Based on Opik REST API specification
 */
interface OpikApiTracePayload {
  id: string;
  project_name?: string;
  name: string;
  start_time: string; // ISO timestamp
  end_time?: string; // ISO timestamp
  input: any;
  output?: any;
  metadata?: Record<string, any>;
  tags?: string[];
  error_info?: string;
}

/**
 * Opik API error response
 */
interface OpikApiError {
  error: string;
  message?: string;
  status?: number;
}

/**
 * Configuration for tracking LLM calls
 */
export interface LLMCallConfig {
  operation: string;
  provider: string;
  model: string;
  input: any;
  output: any;
  metadata?: Record<string, any>;
}

export class OpikService {
  private enabled: boolean = false;
  private traces: Map<string, OpikTrace> = new Map();
  private spans: Map<string, OpikSpan> = new Map();
  private apiKey: string | null = null;
  private endpoint: string;
  private projectName: string = 'PersonalFlow_CRM';
  private entityService: EntityService;
  private settingsService: SettingsService;
  private secureConfigService: SecureConfigService;
  private consentChecked: boolean = false;
  private loggingStartedAt: Date | null = null;
  private initialized: boolean = false;

  // Retry configuration for API calls
  private readonly MAX_RETRIES = 3;
  private readonly INITIAL_RETRY_DELAY_MS = 1000;
  private readonly MAX_RETRY_DELAY_MS = 10000;

  constructor(
    entityService: EntityService,
    settingsService: SettingsService,
    db: IDatabaseAccess
  ) {
    if (!entityService)
      throw new Error('EntityService is required for OpikService');
    if (!settingsService)
      throw new Error('SettingsService is required for OpikService');
    if (!db) throw new Error('IDatabaseAccess is required for OpikService');

    this.entityService = entityService;
    this.settingsService = settingsService;
    // db is injected explicitly (canonical IDatabaseAccess) rather than reached
    // through the sibling entityService's protected field.
    this.secureConfigService = new SecureConfigService(db);
    this.endpoint = 'http://localhost:5173'; // Default endpoint
    // DO NOT call initialize() here - must be called explicitly
  }

  async initialize(): Promise<void> {
    if (this.initialized) {
      logger.warn('OpikService already initialized');
      return;
    }
    this.apiKey = await this.secureConfigService.getOAuthCredential(
      'opik',
      'api_key'
    );
    this.endpoint =
      (await this.secureConfigService.getOAuthCredential('opik', 'endpoint')) ||
      'http://localhost:5173';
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
      const hasConsent = await this.hasExistingConsent();
      if (!hasConsent) {
        await this.createConsentEntity();
      }
      this.consentChecked = true;
    } catch (error) {
      logger.error('Failed to check/create Opik consent:', {
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  /**
   * Check if consent entity exists
   */
  private async hasExistingConsent(): Promise<boolean> {
    const consents = await this.entityService.queryEntities({
      type: 'Consent',
      properties: { consent_type: 'opik_observability' },
    });
    return !!(
      consents.success &&
      consents.data &&
      consents.data.entities.length > 0
    );
  }

  /**
   * Create consent entity
   */
  private async createConsentEntity(): Promise<void> {
    await this.entityService.createEntity('Consent', {
      consent_type: 'opik_observability',
      granted: true,
      purpose: 'LLM observability and performance monitoring',
      data_categories: [
        'performance_metrics',
        'llm_traces',
        'system_telemetry',
      ],
      granted_at: new Date(),
      revocable: true,
      integration_name: 'Opik',
      auto_granted: true,
      notice: 'Opik observability enabled for development and debugging',
    });
    logger.info('Created Opik observability consent entity');
    this.loggingStartedAt = new Date();
    logger.info(
      `Opik logging started at: ${this.loggingStartedAt.toISOString()}`
    );
  }

  /**
   * Revoke consent and disable Opik
   */
  async revokeConsent(): Promise<void> {
    if (!this.entityService) return;

    try {
      const consents = await this.entityService.queryEntities({
        type: 'Consent',
        properties: { consent_type: 'opik_observability', granted: true },
      });

      if (
        consents.success &&
        consents.data &&
        consents.data.entities.length > 0
      ) {
        await this.revokeConsentEntities(consents.data.entities);
      }

      this.enabled = false;
      logger.info('Opik observability consent revoked');
    } catch (error) {
      logger.error('Failed to revoke Opik consent:', {
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  /**
   * Revoke consent entities
   */
  private async revokeConsentEntities(consents: any[]): Promise<void> {
    for (const consent of consents) {
      await this.entityService.updateEntity(consent.id, {
        granted: false,
        revoked_at: new Date(),
        revoked_reason: 'User disabled Opik observability',
      });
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
      logger.info(
        `Opik logging started at: ${this.loggingStartedAt.toISOString()}`
      );
    }

    const traceId = `trace_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;

    const trace: OpikTrace = {
      id: traceId,
      name,
      input,
      metadata,
      startTime: new Date(),
      tags: ['kg_operation'],
    };

    this.traces.set(traceId, trace);

    logger.debug('Opik trace started', { traceId, name });
    return traceId;
  }

  // End a trace
  async endTrace(traceId: string, output?: any, error?: string): Promise<void> {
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
      metadata,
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
  async trackLLMCall(config: LLMCallConfig): Promise<void> {
    if (!this.enabled) return;

    const { operation, provider, model, input, output, metadata } = config;

    const traceId = await this.startTrace(`llm_${operation}`, input, {
      provider,
      model,
      ...metadata,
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

    const traceId = await this.startTrace(
      `vector_${operation}`,
      {
        entity_type: entityType,
      },
      metadata
    );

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
      duration_ms: duration,
    });

    await this.endTrace(traceId, { result_count: resultCount });
  }

  /**
   * Send trace to Opik server via REST API
   * Implements retry logic with exponential backoff for transient failures
   */
  private async sendToOpik(trace: OpikTrace): Promise<void> {
    if (!this.apiKey || !this.endpoint) {
      logger.warn('Cannot send trace to Opik: missing API key or endpoint');
      return;
    }

    const payload = this.transformTraceToApiPayload(trace);
    let lastError: Error | null = null;

    for (let attempt = 0; attempt < this.MAX_RETRIES; attempt++) {
      const result = await this.attemptTraceSend(trace, payload, attempt);
      if (result.success) {
        return;
      }
      if (result.shouldThrow) {
        throw result.error;
      }
      lastError = result.error || null;
    }

    this.throwAfterRetriesExhausted(trace.id, lastError);
  }

  /**
   * Attempt a single trace transmission
   */
  private async attemptTraceSend(
    trace: OpikTrace,
    payload: OpikApiTracePayload,
    attempt: number
  ): Promise<{ success: boolean; shouldThrow?: boolean; error?: Error }> {
    const url = `${this.endpoint}/v1/traces`;

    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      });

      if (response.ok) {
        this.logSuccessfulTrace(trace, attempt);
        return { success: true };
      }

      return this.processHttpError(response, attempt);
    } catch (error) {
      return this.processNetworkError(error as Error, attempt);
    }
  }

  /**
   * Process HTTP error and determine action
   */
  private async processHttpError(
    response: Response,
    attempt: number
  ): Promise<{ success: boolean; shouldThrow?: boolean; error?: Error }> {
    const action = await this.handleHttpError(response, attempt);
    if (action.type === 'throw') {
      return { success: false, shouldThrow: true, error: action.error };
    }
    await this.sleep(action.delay);
    return { success: false, error: action.error };
  }

  /**
   * Process network error and determine action
   */
  private async processNetworkError(
    error: Error,
    attempt: number
  ): Promise<{ success: boolean; shouldThrow?: boolean; error?: Error }> {
    const result = await this.handleNetworkError(error, attempt);
    if (result.shouldThrow) {
      return { success: false, shouldThrow: true, error };
    }
    return { success: false, error: result.error };
  }

  /**
   * Handle network errors during trace transmission
   */
  private async handleNetworkError(
    error: Error,
    attempt: number
  ): Promise<{ shouldThrow: boolean; shouldContinue: boolean; error: Error }> {
    if (this.isNonRetryableError(error)) {
      return { shouldThrow: true, shouldContinue: false, error };
    }

    if (attempt < this.MAX_RETRIES - 1) {
      const delay = this.calculateBackoffDelay(attempt);
      logger.warn('Failed to send trace to Opik, retrying...', {
        attempt: attempt + 1,
        error: error.message,
        retryAfterMs: delay,
      });
      await this.sleep(delay);
      return { shouldThrow: false, shouldContinue: true, error };
    }

    return { shouldThrow: false, shouldContinue: false, error };
  }

  /**
   * Throw error after all retries exhausted
   */
  private throwAfterRetriesExhausted(
    traceId: string,
    lastError: Error | null
  ): never {
    logger.error('Failed to send trace to Opik after all retries', {
      traceId,
      attempts: this.MAX_RETRIES,
      lastError: lastError?.message,
    });
    throw lastError || new Error('Unknown error sending trace to Opik');
  }

  /**
   * Log successful trace transmission
   */
  private logSuccessfulTrace(trace: OpikTrace, attempt: number): void {
    logger.debug('Successfully sent trace to Opik', {
      traceId: trace.id,
      duration: trace.endTime
        ? trace.endTime.getTime() - trace.startTime.getTime()
        : 0,
      attempt: attempt + 1,
    });
  }

  /**
   * Handle HTTP error responses and determine retry action
   */
  private async handleHttpError(
    response: Response,
    attempt: number
  ): Promise<
    | { type: 'throw'; error: Error }
    | { type: 'retry'; delay: number; error?: Error }
  > {
    // Authentication errors - don't retry
    if (response.status === 401 || response.status === 403) {
      const errorData = await this.parseErrorResponse(response);
      return {
        type: 'throw',
        error: new Error(
          `Opik authentication failed: ${errorData.message || 'Unauthorized'}`
        ),
      };
    }

    // Rate limit - use retry-after header if available
    if (response.status === 429) {
      const retryAfter = response.headers.get('retry-after');
      const delay = retryAfter
        ? parseInt(retryAfter, 10) * 1000
        : this.calculateBackoffDelay(attempt);
      logger.warn('Opik rate limit exceeded, retrying...', {
        attempt: attempt + 1,
        retryAfterMs: delay,
      });
      return { type: 'retry', delay };
    }

    // Server error - retry with backoff
    if (response.status >= 500 && attempt < this.MAX_RETRIES - 1) {
      const errorData = await this.parseErrorResponse(response);
      const error = new Error(
        `Opik server error: ${errorData.message || response.statusText}`
      );
      const delay = this.calculateBackoffDelay(attempt);
      logger.warn('Opik server error, retrying...', {
        attempt: attempt + 1,
        error: error.message,
        retryAfterMs: delay,
      });
      return { type: 'retry', delay, error };
    }

    // Client error (4xx) or final server error - don't retry
    const errorData = await this.parseErrorResponse(response);
    return {
      type: 'throw',
      error: new Error(
        `Opik API error (${response.status}): ${errorData.message || response.statusText}`
      ),
    };
  }

  /**
   * Check if an error is non-retryable
   */
  private isNonRetryableError(error: Error): boolean {
    return (
      error instanceof TypeError || error.message.includes('authentication')
    );
  }

  /**
   * Transform internal OpikTrace to Opik API payload format
   */
  private transformTraceToApiPayload(trace: OpikTrace): OpikApiTracePayload {
    return {
      id: trace.id,
      project_name: this.projectName,
      name: trace.name,
      start_time: trace.startTime.toISOString(),
      end_time: trace.endTime?.toISOString(),
      input: trace.input,
      output: trace.output,
      metadata: trace.metadata,
      tags: trace.tags,
      error_info: trace.error,
    };
  }

  /**
   * Parse error response from Opik API
   */
  private async parseErrorResponse(response: Response): Promise<OpikApiError> {
    try {
      const data = await response.json();
      return {
        error: data.error || 'Unknown error',
        message: data.message || data.error || response.statusText,
        status: response.status,
      };
    } catch {
      return {
        error: 'Failed to parse error response',
        message: response.statusText,
        status: response.status,
      };
    }
  }

  /**
   * Calculate exponential backoff delay with jitter
   */
  private calculateBackoffDelay(attempt: number): number {
    const exponentialDelay = Math.min(
      this.INITIAL_RETRY_DELAY_MS * Math.pow(2, attempt),
      this.MAX_RETRY_DELAY_MS
    );
    // Add jitter (±25%) to avoid thundering herd
    const jitter = exponentialDelay * 0.25 * (Math.random() * 2 - 1);
    return Math.floor(exponentialDelay + jitter);
  }

  /**
   * Sleep for specified milliseconds
   */
  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  // Get metrics summary
  getMetrics(): Record<string, any> {
    return {
      enabled: this.enabled,
      active_traces: this.traces.size,
      active_spans: this.spans.size,
    };
  }

  // Flush all pending traces
  async flush(): Promise<void> {
    if (!this.enabled) return;

    for (const [traceId] of this.traces) {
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
        properties: { consent_type: 'opik_observability', granted: true },
      });

      return !!(
        consents.success &&
        consents.data &&
        consents.data.entities.length > 0
      );
    } catch (error) {
      logger.error('Failed to check Opik consent:', {
        error: error instanceof Error ? error.message : String(error),
      });
      return false;
    }
  }

  isEnabled(): boolean {
    return this.enabled;
  }
}
