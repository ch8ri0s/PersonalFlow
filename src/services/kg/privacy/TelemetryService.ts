// SPDX-License-Identifier: EUPL-1.2
/**
 * TelemetryService - Manages telemetry opt-in/out in the Knowledge Graph
 *
 * Telemetry is OFF by default. Users must explicitly opt in.
 * All telemetry code paths must check isTelemetryEnabled() before any network call.
 *
 * Story 6-10: No Telemetry by Default
 */
import { BaseService } from '../../BaseService';
import type { ServiceResult } from '../../../utils/ServiceResultBuilder';
import type { IDatabaseAccess } from '../../../types/IDatabaseAccess';
import type { Entity } from '../EntityService.types';
import { logger } from '../../../utils/logger';
import { safeExecute } from '../../../utils/modernErrorHandling';
import type { EntityServiceFacade } from '../EntityServiceFacade';
import type { AuditLogService } from './AuditLogService';
import { extractEntitiesFromResult } from '../../../utils/extractEntities';
import type { PostHogAnalyticsService } from '../../../types/services';
import type { SecureConfigService } from '../SecureConfigService';

/** Telemetry status as returned by the service */
export interface TelemetryStatus {
  enabled: boolean;
  opted_in_at: string | null;
  opted_out_at: string | null;
  provider_configured: boolean;
}

/** Description of what telemetry data is collected */
export interface TelemetryDataDescription {
  categories: TelemetryDataCategory[];
  notice: string;
}

export interface TelemetryDataCategory {
  name: string;
  description: string;
  examples: string[];
}

/** The setting key for telemetry preference */
const TELEMETRY_SETTING_KEY = 'telemetry_enabled';

/** Telemetry data description - honest and specific */
const TELEMETRY_DATA_DESCRIPTION: TelemetryDataDescription = {
  categories: [
    {
      name: 'feature_usage',
      description: 'Anonymous counts of which features are used',
      examples: [
        'Number of contacts created per session',
        'Which settings panels are visited',
        'Search frequency',
      ],
    },
    {
      name: 'app_info',
      description: 'Basic application and system information',
      examples: [
        'App version number',
        'Operating system type (macOS, Windows, Linux)',
        'Electron version',
      ],
    },
    {
      name: 'performance',
      description: 'Anonymous performance metrics',
      examples: [
        'App startup time',
        'Search response time',
        'Database query duration',
      ],
    },
    {
      name: 'errors',
      description: 'Anonymous error reports (no personal data)',
      examples: [
        'Error type and message',
        'Stack trace (code paths only)',
        'Feature area where error occurred',
      ],
    },
  ],
  notice:
    'No personal contact data, names, emails, or relationship information is ever collected. All data is anonymous and cannot be linked to your identity.',
};

export class TelemetryService extends BaseService {
  constructor(
    db: IDatabaseAccess,
    private entityService: EntityServiceFacade,
    private auditLogService?: AuditLogService,
    private postHogService?: PostHogAnalyticsService,
    private secureConfigService?: SecureConfigService
  ) {
    super('TelemetryService', db as any);
  }

  protected async initializeService(): Promise<void> {
    // Boot-time reconciliation: start PostHog if telemetry was previously enabled
    if (!this.postHogService || !this.secureConfigService) {
      return;
    }

    try {
      const result = await this.isTelemetryEnabled();
      if (result.success && result.data === true) {
        const credentials = await this.getPostHogCredentials();
        if (credentials) {
          await this.postHogService.start(
            credentials.api_key,
            credentials.host
          );
          logger.info('PostHog started via boot-time reconciliation');
        } else {
          logger.info('Telemetry enabled but PostHog API key not configured');
        }
      }
    } catch (error) {
      // Boot must not fail due to telemetry issues
      logger.warn('Boot-time telemetry reconciliation failed', {
        error: (error as Error).message,
      });
    }
  }

  /**
   * Check if telemetry is enabled
   * Returns false by default (off by default)
   */
  async isTelemetryEnabled(): Promise<ServiceResult<boolean>> {
    return safeExecute(
      async () => {
        const existing = await this.findTelemetrySetting();
        if (!existing) {
          return false;
        }
        return existing.properties?.value === true;
      },
      {
        service: this.serviceName,
        operation: 'isTelemetryEnabled',
      }
    );
  }

  /**
   * Enable or disable telemetry
   * Logs the consent change to AuditLogService
   */
  async setTelemetryEnabled(
    enabled: boolean
  ): Promise<ServiceResult<TelemetryStatus>> {
    return safeExecute(
      async () => {
        const now = new Date().toISOString();
        const existing = await this.findTelemetrySetting();

        if (existing) {
          await this.updateExistingSetting(existing, enabled, now);
        } else {
          await this.createNewSetting(enabled, now);
        }

        // Start or stop PostHog based on consent decision
        if (this.postHogService) {
          try {
            if (enabled) {
              const credentials = await this.getPostHogCredentials();
              if (credentials) {
                await this.postHogService.start(
                  credentials.api_key,
                  credentials.host
                );
              }
            } else if (this.postHogService.isClientLoaded()) {
              this.postHogService.stop();
            }
          } catch (error) {
            // Log but don't fail the main operation
            logger.warn('Failed to start/stop PostHog provider', {
              error: (error as Error).message,
            });
          }
        }

        await this.logConsentChange(enabled);

        const provider_configured = await this.isProviderConfigured();

        return {
          enabled,
          opted_in_at: enabled
            ? now
            : existing?.properties?.opted_in_at || null,
          opted_out_at: !enabled
            ? now
            : existing?.properties?.opted_out_at || null,
          provider_configured,
        };
      },
      {
        service: this.serviceName,
        operation: 'setTelemetryEnabled',
      }
    );
  }

  /**
   * Get current telemetry status
   */
  async getTelemetryStatus(): Promise<ServiceResult<TelemetryStatus>> {
    return safeExecute(
      async () => {
        const existing = await this.findTelemetrySetting();
        const provider_configured = await this.isProviderConfigured();

        if (!existing) {
          return {
            enabled: false,
            opted_in_at: null,
            opted_out_at: null,
            provider_configured,
          };
        }

        return {
          enabled: existing.properties?.value === true,
          opted_in_at: existing.properties?.opted_in_at || null,
          opted_out_at: existing.properties?.opted_out_at || null,
          provider_configured,
        };
      },
      {
        service: this.serviceName,
        operation: 'getTelemetryStatus',
      }
    );
  }

  /**
   * Get description of exactly what data would be collected
   */
  getTelemetryDataDescription(): TelemetryDataDescription {
    return TELEMETRY_DATA_DESCRIPTION;
  }

  // ==================== Private Helpers ====================

  /**
   * Check if the analytics provider (PostHog) is configured.
   * Returns only a boolean — never exposes the actual API key or host.
   */
  private async isProviderConfigured(): Promise<boolean> {
    if (!this.secureConfigService) {
      return false;
    }
    const api_key = await this.secureConfigService.getOAuthCredential(
      'posthog',
      'api_key'
    );
    return !!api_key;
  }

  /**
   * Retrieve PostHog credentials from SecureConfigService.
   * Returns null if secureConfigService is not injected or no API key is configured.
   */
  private async getPostHogCredentials(): Promise<{
    api_key: string;
    host: string;
  } | null> {
    if (!this.secureConfigService) {
      return null;
    }

    const api_key = await this.secureConfigService.getOAuthCredential(
      'posthog',
      'api_key'
    );
    if (!api_key) {
      return null;
    }

    const host =
      (await this.secureConfigService.getOAuthCredential('posthog', 'host')) ||
      'https://app.posthog.com';

    return { api_key, host };
  }

  /**
   * Update an existing telemetry setting entity
   */
  private async updateExistingSetting(
    existing: Entity,
    enabled: boolean,
    now: string
  ): Promise<void> {
    const updateResult = await this.entityService.updateEntity(existing.id, {
      properties: {
        key: TELEMETRY_SETTING_KEY,
        value: enabled,
        category: 'privacy',
        opted_in_at: enabled ? now : existing.properties?.opted_in_at || null,
        opted_out_at: !enabled
          ? now
          : existing.properties?.opted_out_at || null,
        last_modified: now,
      },
    });
    if (!updateResult.success) {
      throw new Error(
        updateResult.error || 'Failed to update telemetry setting'
      );
    }
  }

  /**
   * Create a new telemetry setting entity
   */
  private async createNewSetting(enabled: boolean, now: string): Promise<void> {
    const createResult = await this.entityService.createEntity('Setting', {
      key: TELEMETRY_SETTING_KEY,
      value: enabled,
      category: 'privacy',
      description: 'Anonymous usage telemetry opt-in preference',
      opted_in_at: enabled ? now : null,
      opted_out_at: !enabled ? now : null,
      last_modified: now,
    });
    if (!createResult.success) {
      throw new Error(
        createResult.error || 'Failed to create telemetry setting'
      );
    }
  }

  /**
   * Find the telemetry setting entity
   */
  private async findTelemetrySetting(): Promise<Entity | null> {
    const queryResult = await this.entityService.queryEntities(
      { type: 'Setting', properties: { key: TELEMETRY_SETTING_KEY } },
      { limit: 1 }
    );

    const entities = extractEntitiesFromResult(queryResult);
    return entities.length > 0 ? entities[0] : null;
  }

  /**
   * Log telemetry consent change to AuditLogService
   */
  private async logConsentChange(enabled: boolean): Promise<void> {
    if (!this.auditLogService) {
      return;
    }

    try {
      await this.auditLogService.logEvent(
        'consent_change',
        `Telemetry ${enabled ? 'enabled' : 'disabled'} by user`,
        {
          integration: 'telemetry',
          processed_locally: true,
          metadata_json: JSON.stringify({
            setting: TELEMETRY_SETTING_KEY,
            new_value: enabled,
          }),
        }
      );
    } catch (error) {
      // Log but don't fail the main operation
      logger.warn('Failed to log telemetry consent change to audit log', {
        error: (error as Error).message,
      });
    }
  }
}
