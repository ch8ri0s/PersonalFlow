// SPDX-License-Identifier: EUPL-1.2
/**
 * ConsentService - Manages per-integration consent in the Knowledge Graph
 *
 * Stores Consent entities and AuditLog entities for tracking user consent
 * decisions for each integration (Gmail, Mac Contacts, LinkedIn, etc.).
 *
 * Story 6-4: Manage Consent Per Integration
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
import { AsyncMutex } from '../../../utils/AsyncMutex';

/** Known integration types */
export type IntegrationType =
  | 'gmail'
  | 'mac_contacts'
  | 'linkedin'
  | 'ai_cloud_anthropic'
  | 'ai_cloud_openai'
  | 'ai_cloud_mistral';

/**
 * How a consent record came to exist (Story 62.1, FR18).
 *
 * `user_granted` means a human clicked Allow. `grandfathered` means the
 * startup backfill inferred consent from an integration that was already
 * connected before consent-on-activation existed — the app must never claim
 * the user clicked something they did not.
 */
export type ConsentSource = 'user_granted' | 'grandfathered';

/**
 * Actions recorded on a `consent_change` audit entry. Single source of truth —
 * `ConsentAuditEntry.action`, `getConsentHistory` and `createAuditEntry` all
 * use this type (Story 62.1 AC4).
 */
export type ConsentAuditAction = 'grant' | 'revoke' | 'grandfather' | 'decline';

/**
 * Past participle per action. Replaces the `${action}ed` template, which
 * rendered "grandfathereded" and "declineed".
 */
const AUDIT_ACTION_VERB: Record<ConsentAuditAction, string> = {
  grant: 'granted',
  revoke: 'revoked',
  grandfather: 'grandfathered',
  decline: 'declined',
};

/**
 * Serialises check-then-write per `integration_type`. MODULE level on purpose:
 * a single host `ConsentService` is constructed in `ElectronAdapter` and
 * injected via `PluginContext.consentService` / privacy handlers. Plugins
 * and handlers must not `new` it. An instance field would only serialise one
 * copy if a second construction slipped in. `IDatabaseAccess.withTransaction`
 * takes a SYNCHRONOUS callback and these writes are async, so a transaction
 * cannot serialise this.
 */
const consentWriteMutex = new AsyncMutex();

/**
 * Records written before Story 62.1 carry no `source`. They pre-date the
 * backfill, so they can only have come from an explicit in-app grant.
 */
function normalizeConsentSource(value: unknown): ConsentSource {
  return value === 'grandfathered' ? 'grandfathered' : 'user_granted';
}

/** Consent state for a single integration */
export interface IntegrationConsent {
  integration_type: IntegrationType;
  granted: boolean;
  scopes: string[];
  granted_at: string | null;
  revoked_at: string | null;
  /** Provenance of the grant (Story 62.1). */
  source: ConsentSource;
}

/** Outcome of an audit-only decline (Story 62.2). No Consent entity exists. */
export interface ConsentDecline {
  integration_type: IntegrationType;
  scopes: string[];
  declined_at: string;
}

/** Audit log entry for consent changes */
export interface ConsentAuditEntry {
  id: string;
  integration_type: IntegrationType;
  action: ConsentAuditAction;
  scopes: string[];
  timestamp: string;
}

/** Default scopes per integration */
const DEFAULT_SCOPES: Record<IntegrationType, string[]> = {
  gmail: ['read_emails', 'read_contacts', 'read_calendar'],
  mac_contacts: ['read_contacts', 'write_contacts'],
  linkedin: ['read_profile', 'read_connections'],
  ai_cloud_anthropic: ['text_generation'],
  ai_cloud_openai: ['text_generation'],
  ai_cloud_mistral: ['text_generation'],
};

export class ConsentService extends BaseService {
  constructor(
    db: IDatabaseAccess,
    private readonly entityService: EntityServiceFacade,
    private readonly auditLogService?: AuditLogService
  ) {
    super('ConsentService', db as any);
  }

  protected async initializeService(): Promise<void> {
    // No initialization required
  }

  /**
   * Grant consent for an integration
   * Creates or updates Consent entity and creates AuditLog entity
   */
  async grantConsent(
    integrationType: IntegrationType,
    scopes?: string[],
    source: ConsentSource = 'user_granted'
  ): Promise<ServiceResult<IntegrationConsent>> {
    return safeExecute(
      async () => {
        // The guard AND the write live inside one critical section — the
        // "already exists?" check is worthless if a concurrent call can slip
        // between it and the write (Story 62.1 AC12).
        const release = await consentWriteMutex.acquire(
          `consent:${integrationType}`
        );
        try {
          return await this.writeGrant(integrationType, scopes, source);
        } finally {
          release();
        }
      },
      {
        service: this.serviceName,
        operation: 'grantConsent',
      }
    );
  }

  /**
   * Check-then-write body of {@link grantConsent}. Callers MUST hold the
   * per-integration lock.
   */
  private async writeGrant(
    integrationType: IntegrationType,
    scopes: string[] | undefined,
    source: ConsentSource
  ): Promise<IntegrationConsent> {
    const resolvedScopes = scopes || DEFAULT_SCOPES[integrationType] || [];
    const now = new Date().toISOString();

    const existing = await this.findConsentEntity(integrationType);

    // AC3 — provenance never downgrades. A `grandfathered` write against an
    // existing record leaves it untouched and reports success: the update
    // branch below unconditionally restamps `granted_at`, which would rewrite
    // a genuine user grant as a machine inference. This is also what makes the
    // backfill idempotent (AC9) without a caller-side pre-check.
    if (existing && source === 'grandfathered') {
      return this.toIntegrationConsent(existing, integrationType);
    }

    const properties = {
      integration_type: integrationType,
      granted: true,
      scopes: resolvedScopes,
      granted_at: now,
      revoked_at: null,
      source,
    };

    if (existing) {
      const updateResult = await this.entityService.updateEntity(existing.id, {
        properties,
      });
      if (!updateResult.success) {
        throw new Error(updateResult.error || 'Failed to update consent');
      }
    } else {
      const createResult = await this.entityService.createEntity(
        'Consent',
        properties
      );
      if (!createResult.success) {
        throw new Error(createResult.error || 'Failed to create consent');
      }
    }

    await this.createAuditEntry(
      integrationType,
      source === 'grandfathered' ? 'grandfather' : 'grant',
      resolvedScopes
    );

    return {
      integration_type: integrationType,
      granted: true,
      scopes: resolvedScopes,
      granted_at: now,
      revoked_at: null,
      source,
    };
  }

  /**
   * Revoke consent for an integration
   * Updates Consent entity and creates AuditLog entity
   */
  async revokeConsent(
    integrationType: IntegrationType
  ): Promise<ServiceResult<IntegrationConsent>> {
    return safeExecute(
      async () => {
        const now = new Date().toISOString();
        const existing = await this.findConsentEntity(integrationType);

        if (!existing) {
          // No consent to revoke, return default state
          return {
            integration_type: integrationType,
            granted: false,
            scopes: [],
            granted_at: null,
            revoked_at: null,
            source: 'user_granted' as ConsentSource,
          };
        }

        const previousScopes = existing.properties?.scopes || [];

        // Update consent entity
        const updateResult = await this.entityService.updateEntity(
          existing.id,
          {
            properties: {
              integration_type: integrationType,
              granted: false,
              scopes: [],
              revoked_at: now,
            },
          }
        );
        if (!updateResult.success) {
          throw new Error(updateResult.error || 'Failed to revoke consent');
        }

        // Create audit log entry
        await this.createAuditEntry(integrationType, 'revoke', previousScopes);

        return {
          integration_type: integrationType,
          granted: false,
          scopes: [],
          granted_at: existing.properties?.granted_at || null,
          revoked_at: now,
          source: normalizeConsentSource(existing.properties?.source),
        };
      },
      {
        service: this.serviceName,
        operation: 'revokeConsent',
      }
    );
  }

  /**
   * Record that the user declined a consent disclosure (Story 62.2, FR20).
   *
   * Audit-only on purpose: a decline writes NO Consent entity. Minting a
   * `granted: false` record would make "a record exists" indistinguishable
   * from "the user answered Allow" for the activation gates 62.3/62.4 build
   * on, and would give the user a stored decision they never asked to keep.
   *
   * The audit write is best-effort, exactly as it is for grant and revoke:
   * `createAuditEntry` logs and swallows an AuditLogService failure rather
   * than failing the caller.
   */
  async recordDecline(
    integrationType: IntegrationType,
    scopes?: string[]
  ): Promise<ServiceResult<ConsentDecline>> {
    return safeExecute(
      async () => {
        const resolvedScopes = scopes || DEFAULT_SCOPES[integrationType] || [];

        await this.createAuditEntry(integrationType, 'decline', resolvedScopes);

        return {
          integration_type: integrationType,
          scopes: resolvedScopes,
          declined_at: new Date().toISOString(),
        };
      },
      {
        service: this.serviceName,
        operation: 'recordDecline',
      }
    );
  }

  /**
   * Get current consent state for a specific integration
   */
  async getConsent(
    integrationType: IntegrationType
  ): Promise<ServiceResult<IntegrationConsent>> {
    return safeExecute(
      async () => {
        const existing = await this.findConsentEntity(integrationType);

        if (!existing) {
          return {
            integration_type: integrationType,
            granted: false,
            scopes: [],
            granted_at: null,
            revoked_at: null,
            source: 'user_granted' as ConsentSource,
          };
        }

        return this.toIntegrationConsent(existing, integrationType);
      },
      {
        service: this.serviceName,
        operation: 'getConsent',
      }
    );
  }

  /**
   * Get all consent states for all integrations
   */
  async getAllConsents(): Promise<ServiceResult<IntegrationConsent[]>> {
    return safeExecute(
      async () => {
        const integrations = Object.keys(DEFAULT_SCOPES) as IntegrationType[];
        const consents: IntegrationConsent[] = [];

        for (const integration of integrations) {
          const result = await this.getConsent(integration);
          if (result.success && result.data) {
            consents.push(result.data);
          }
        }

        return consents;
      },
      {
        service: this.serviceName,
        operation: 'getAllConsents',
      }
    );
  }

  /**
   * Get consent change history for an integration (audit trail)
   */
  async getConsentHistory(
    integrationType: IntegrationType
  ): Promise<ServiceResult<ConsentAuditEntry[]>> {
    return safeExecute(
      async () => {
        const queryResult = await this.entityService.queryEntities({
          type: 'AuditLog',
          properties: {
            event_type: 'consent_change',
            integration: integrationType,
          },
        });

        const entities = extractEntitiesFromResult(queryResult);

        return entities.map((entity: Entity) => {
          // Parse metadata_json to recover action and scopes
          let action: ConsentAuditAction = 'grant';
          let scopes: string[] = [];
          if (entity.properties?.metadata_json) {
            try {
              const metadata = JSON.parse(entity.properties.metadata_json);
              action = metadata.action || 'grant';
              scopes = metadata.scopes || [];
            } catch {
              // Use defaults if metadata parsing fails
            }
          }

          return {
            id: entity.id,
            integration_type: integrationType,
            action,
            scopes,
            timestamp: entity.properties?.timestamp || entity.created_at,
          };
        });
      },
      {
        service: this.serviceName,
        operation: 'getConsentHistory',
      }
    );
  }

  /**
   * Check if consent is granted for a specific integration
   */
  async hasConsent(
    integrationType: IntegrationType
  ): Promise<ServiceResult<boolean>> {
    return safeExecute(
      async () => {
        const result = await this.getConsent(integrationType);
        return result.success && result.data?.granted === true;
      },
      {
        service: this.serviceName,
        operation: 'hasConsent',
      }
    );
  }

  // ==================== Private Helpers ====================

  /**
   * Project a stored Consent entity onto the public shape. Date strings are
   * validated because stored values may be corrupt from earlier versions.
   */
  private toIntegrationConsent(
    entity: Entity,
    integrationType: IntegrationType
  ): IntegrationConsent {
    const grantedAt = entity.properties?.granted_at;
    const revokedAt = entity.properties?.revoked_at;

    return {
      integration_type: entity.properties?.integration_type || integrationType,
      granted: entity.properties?.granted === true,
      scopes: entity.properties?.scopes || [],
      granted_at:
        typeof grantedAt === 'string' && !isNaN(Date.parse(grantedAt))
          ? grantedAt
          : null,
      revoked_at:
        typeof revokedAt === 'string' && !isNaN(Date.parse(revokedAt))
          ? revokedAt
          : null,
      source: normalizeConsentSource(entity.properties?.source),
    };
  }

  /**
   * Find existing consent entity for an integration
   */
  private async findConsentEntity(
    integrationType: IntegrationType
  ): Promise<Entity | null> {
    const queryResult = await this.entityService.queryEntities(
      { type: 'Consent', properties: { integration_type: integrationType } },
      { limit: 1 }
    );

    const entities = extractEntitiesFromResult(queryResult);
    return entities.length > 0 ? entities[0] : null;
  }

  /**
   * Log a consent change to the audit log
   */
  private async createAuditEntry(
    integrationType: IntegrationType,
    action: ConsentAuditAction,
    scopes: string[]
  ): Promise<void> {
    if (!this.auditLogService) {
      return;
    }

    try {
      await this.auditLogService.logEvent(
        'consent_change',
        `Consent ${AUDIT_ACTION_VERB[action]} for ${integrationType}`,
        {
          integration: integrationType,
          processed_locally: true,
          metadata_json: JSON.stringify({
            action,
            scopes,
          }),
        }
      );
    } catch (error) {
      // Log but don't fail the main operation if audit logging fails
      logger.warn('Failed to create consent audit entry', {
        integration_type: integrationType,
        action,
        error: (error as Error).message,
      });
    }
  }
}
