// SPDX-License-Identifier: EUPL-1.2
/**
 * Opik Observability Service for Knowledge Graph
 * LLM observability and tracing integrated with KG architecture
 *
 * Internals are split across the ./opik subdirectory:
 *   - OpikService.types.ts : shared trace/span/payload type definitions
 *   - OpikTraceSender.ts    : HTTP transport + retry/backoff machinery
 * This module owns the public API surface, consent lifecycle and in-memory
 * trace/span bookkeeping, delegating network transmission to OpikTraceSender.
 */

import { logger } from '../../../utils/logger';
import type { EntityType, EntityService } from '../EntityService.types';
import type { SettingsService } from '../SettingsService';
import type { IDatabaseAccess } from '../../../types/IDatabaseAccess';
import { SecureConfigService } from '../SecureConfigService';
import { OpikTraceSender } from './opik/OpikTraceSender';
import type { OpikSpan, OpikTrace } from './opik/OpikService.types';

// Re-export public-facing types so existing importers stay untouched.
export type {
  LLMCallConfig,
  OpikApiError,
  OpikApiTracePayload,
  OpikSpan,
  OpikTrace,
} from './opik/OpikService.types';

import type { LLMCallConfig } from './opik/OpikService.types';

/**
 * Explicit opt-in setting for Opik trace transmission.
 * Seeded to `false` by AppSettingsService.defaultPrivacySettings.
 */
const OPIK_OPT_IN_SETTING = 'privacy.opikEnabled';

/**
 * Property bag of the `opik_observability` Consent entity written when the
 * user opts in. Exported as the single source shared by the private writer
 * and the consent-revoke-gate integration test, so the test cannot drift
 * from what production actually persists. Deliberately carries no
 * `integration_type` — it must never read as an activation consent.
 */
export function buildOpikConsentProperties(): Record<string, unknown> {
  return {
    consent_type: 'opik_observability',
    granted: true,
    purpose: 'LLM observability and performance monitoring',
    data_categories: ['performance_metrics', 'llm_traces', 'system_telemetry'],
    granted_at: new Date(),
    revocable: true,
    integration_name: 'Opik',
    auto_granted: false,
    granted_via: OPIK_OPT_IN_SETTING,
    notice: 'Opik observability enabled for development and debugging',
  };
}

export class OpikService {
  private enabled: boolean = false;
  private readonly traces: Map<string, OpikTrace> = new Map();
  private readonly spans: Map<string, OpikSpan> = new Map();
  private apiKey: string | null = null;
  private endpoint: string;
  private readonly projectName: string = 'PersonalFlow_CRM';
  private readonly entityService: EntityService;
  private readonly settingsService: SettingsService;
  private readonly secureConfigService: SecureConfigService;
  private consentChecked: boolean = false;
  private loggingStartedAt: Date | null = null;
  private initialized: boolean = false;
  private readonly traceSender: OpikTraceSender;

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
    // Sender reads credentials lazily so initialize() can populate them later.
    this.traceSender = new OpikTraceSender(() => ({
      apiKey: this.apiKey,
      endpoint: this.endpoint,
      projectName: this.projectName,
    }));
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

    // An API key is necessary but NOT sufficient. Opik traces carry LLM inputs
    // and outputs (i.e. contact data), so transmission requires an explicit
    // user opt-in via the `privacy.opikEnabled` setting, which is seeded false.
    // Story 6-10: nothing leaves the app until the user turns it on.
    const optedIn = await this.isOptedIn();
    this.enabled = !!this.apiKey && optedIn;

    if (this.enabled) {
      await this.recordConsent();
      logger.info('Opik observability initialized (user opted in)');
    } else if (this.apiKey && !optedIn) {
      logger.info(
        'Opik observability disabled (privacy.opikEnabled is off — no traces sent)'
      );
    } else {
      logger.info('Opik observability disabled (no API key)');
    }

    this.initialized = true;
  }

  /**
   * Read the explicit opt-in setting. Fails closed: any missing service,
   * missing setting, or read error means "not opted in".
   */
  private async isOptedIn(): Promise<boolean> {
    if (!this.settingsService) return false;

    try {
      const result = await this.settingsService.getSetting(OPIK_OPT_IN_SETTING);
      return result.success && result.data === true;
    } catch (error) {
      logger.warn('Failed to read Opik opt-in setting; assuming disabled', {
        error: error instanceof Error ? error.message : String(error),
      });
      return false;
    }
  }

  /**
   * Record the consent entity that documents an opt-in that already happened.
   *
   * Only ever called once `privacy.opikEnabled` is true — this writes down the
   * user's decision, it does not manufacture one.
   */
  private async recordConsent(): Promise<void> {
    if (!this.entityService || this.consentChecked) return;

    try {
      const hasConsent = await this.hasExistingConsent();
      if (!hasConsent) {
        await this.createConsentEntity();
      }
      this.consentChecked = true;
    } catch (error) {
      logger.error('Failed to record Opik consent:', {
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
    await this.entityService.createEntity(
      'Consent',
      buildOpikConsentProperties()
    );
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
        await this.traceSender.sendToOpik(trace);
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
    // Fail closed: with no way to verify consent, assume there is none.
    if (!this.entityService) return false;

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
