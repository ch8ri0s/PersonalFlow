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

/** Known integration types */
export type IntegrationType =
  | 'gmail'
  | 'mac_contacts'
  | 'linkedin'
  | 'ai_cloud_anthropic'
  | 'ai_cloud_openai'
  | 'ai_cloud_mistral';

/** Consent state for a single integration */
export interface IntegrationConsent {
  integration_type: IntegrationType;
  granted: boolean;
  scopes: string[];
  granted_at: string | null;
  revoked_at: string | null;
}

/** Audit log entry for consent changes */
export interface ConsentAuditEntry {
  id: string;
  integration_type: IntegrationType;
  action: 'grant' | 'revoke';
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
    private entityService: EntityServiceFacade,
    private auditLogService?: AuditLogService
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
    scopes?: string[]
  ): Promise<ServiceResult<IntegrationConsent>> {
    return safeExecute(
      async () => {
        const resolvedScopes = scopes || DEFAULT_SCOPES[integrationType] || [];
        const now = new Date().toISOString();

        // Check for existing consent
        const existing = await this.findConsentEntity(integrationType);

        if (existing) {
          // Update existing consent
          const updateResult = await this.entityService.updateEntity(
            existing.id,
            {
              properties: {
                integration_type: integrationType,
                granted: true,
                scopes: resolvedScopes,
                granted_at: now,
                revoked_at: null,
              },
            }
          );
          if (!updateResult.success) {
            throw new Error(updateResult.error || 'Failed to update consent');
          }
        } else {
          // Create new consent entity
          const createResult = await this.entityService.createEntity(
            'Consent',
            {
              integration_type: integrationType,
              granted: true,
              scopes: resolvedScopes,
              granted_at: now,
              revoked_at: null,
            }
          );
          if (!createResult.success) {
            throw new Error(createResult.error || 'Failed to create consent');
          }
        }

        // Create audit log entry
        await this.createAuditEntry(integrationType, 'grant', resolvedScopes);

        return {
          integration_type: integrationType,
          granted: true,
          scopes: resolvedScopes,
          granted_at: now,
          revoked_at: null,
        };
      },
      {
        service: this.serviceName,
        operation: 'grantConsent',
      }
    );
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
        };
      },
      {
        service: this.serviceName,
        operation: 'revokeConsent',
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
          };
        }

        // Validate date strings — stored values may be corrupt from earlier versions
        const grantedAt = existing.properties?.granted_at;
        const revokedAt = existing.properties?.revoked_at;

        return {
          integration_type:
            existing.properties?.integration_type || integrationType,
          granted: existing.properties?.granted === true,
          scopes: existing.properties?.scopes || [],
          granted_at:
            typeof grantedAt === 'string' && !isNaN(Date.parse(grantedAt))
              ? grantedAt
              : null,
          revoked_at:
            typeof revokedAt === 'string' && !isNaN(Date.parse(revokedAt))
              ? revokedAt
              : null,
        };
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
          let action: 'grant' | 'revoke' = 'grant';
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
    action: 'grant' | 'revoke',
    scopes: string[]
  ): Promise<void> {
    if (!this.auditLogService) {
      return;
    }

    try {
      await this.auditLogService.logEvent(
        'consent_change',
        `Consent ${action}ed for ${integrationType}`,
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
