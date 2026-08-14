// SPDX-License-Identifier: EUPL-1.2
/**
 * GDPR Consent sub-service.
 *
 * Owns the four consent-record CRUD/query methods extracted from the
 * monolithic `SettingsService` in Phase 2.6a:
 *   - recordConsent
 *   - hasConsent
 *   - getUserConsents
 *   - revokeConsent
 *
 * Behavior, logging, error wrapping, and method signatures are preserved
 * verbatim — this is a structural move only. `entityService` stays as
 * `any` until Phase 3.1.
 */

import { BaseService } from '../../../BaseService';
import type { ServiceResult } from '../../../../utils/ServiceResultBuilder';
import type { IDatabaseAccess } from '../../../../types/IDatabaseAccess';
import { safeExecute } from '../../../../utils/modernErrorHandling';
import { extractEntities } from '../helpers/extractEntities';
import type {
  ConsentEntity,
  ConsentOptions,
  GdprConsentServiceServices,
} from './GdprConsentService.types';

export class GdprConsentService extends BaseService {
  private readonly entityService: any;

  constructor(db: IDatabaseAccess, services: GdprConsentServiceServices) {
    super('GdprConsentService', db as any);
    this.entityService = services.entityService;
  }

  // No boot-time work — the Facade owns initializeDefaultSettings via
  // AppSettingsService. This stub satisfies BaseService's abstract member.
  protected async initializeService(): Promise<void> {
    /* noop */
  }

  /**
   * Record user consent
   */
  async recordConsent(
    options: ConsentOptions
  ): Promise<ServiceResult<ConsentEntity>> {
    return safeExecute(
      async () => {
        const {
          consent_type,
          granted,
          purpose,
          user_id,
          expires_at,
          metadata,
        } = options;

        // Check if consent already exists
        const existingResult = await this.entityService.queryEntities(
          {
            type: 'Consent',
            properties: { consent_type, user_id },
            limit: 1,
          },
          {
            service: this.serviceName,
            operation: 'recordConsent',
          }
        );

        const now = new Date();
        const consentData = {
          user_id,
          consent_type,
          granted,
          purpose,
          granted_at: granted ? now.toISOString() : undefined,
          revoked_at: granted ? undefined : now.toISOString(),
          expires_at: expires_at?.toISOString(),
          metadata,
          legal_basis: 'explicit_consent',
          last_updated: now.toISOString(),
        };

        const existingConsentEntities = extractEntities(existingResult);
        if (existingConsentEntities.length > 0) {
          // Update existing consent
          const existing = existingConsentEntities[0];
          const updateResult = await this.entityService.updateEntity({
            id: existing.id,
            data: consentData,
            userId: user_id,
          });

          return updateResult.data as ConsentEntity;
        } else {
          // Create new consent record
          const createResult = await this.entityService.createEntity({
            type: 'Consent',
            name: `${user_id} consent: ${consent_type}`,
            data: consentData,
            userId: user_id,
          });

          return createResult.data as ConsentEntity;
        }
      },
      {
        service: this.serviceName,
        operation: 'recordConsent',
      }
    );
  }

  /**
   * Check if user has granted specific consent
   */
  async hasConsent(
    consentType: string,
    userId: string
  ): Promise<ServiceResult<boolean>> {
    return safeExecute(
      async () => {
        const searchResult = await this.entityService.queryEntities(
          {
            type: 'Consent',
            properties: { consent_type: consentType, user_id: userId },
            limit: 1,
          },
          {
            service: this.serviceName,
            operation: 'hasConsent',
          }
        );

        const entities = extractEntities(searchResult);
        if (entities.length > 0) {
          const consent = entities[0] as ConsentEntity;
          const now = new Date();

          // Check if consent is granted and not expired
          return (
            consent.properties.granted &&
            (!consent.properties.expires_at ||
              new Date(consent.properties.expires_at) > now)
          );
        }

        return false;
      },
      {
        service: this.serviceName,
        operation: 'operation',
      }
    );
  }

  /**
   * Get all consent records for a user
   */
  async getUserConsents(
    userId: string
  ): Promise<ServiceResult<ConsentEntity[]>> {
    return safeExecute(
      async () => {
        const searchResult = await this.entityService.queryEntities(
          {
            type: 'Consent',
            properties: { user_id: userId },
          },
          {
            service: this.serviceName,
            operation: 'getUserConsents',
          }
        );

        return extractEntities(searchResult) as ConsentEntity[];
      },
      {
        service: this.serviceName,
        operation: 'operation',
      }
    );
  }

  /**
   * Revoke consent
   */
  async revokeConsent(
    consentType: string,
    userId: string
  ): Promise<ServiceResult<void>> {
    return safeExecute(
      async () => {
        const existingResult = await this.entityService.queryEntities(
          {
            type: 'Consent',
            properties: { consent_type: consentType, user_id: userId },
            limit: 1,
          },
          {
            service: this.serviceName,
            operation: 'revokeConsent',
          }
        );

        const existingRevokeEntities = extractEntities(existingResult);
        if (existingRevokeEntities.length > 0) {
          const existing = existingRevokeEntities[0];
          await this.entityService.updateEntity(
            {
              id: existing.id,
              data: {
                ...existing.properties,
                granted: false,
                revoked_at: new Date().toISOString(),
                last_updated: new Date().toISOString(),
              },
              userId: userId,
            },
            {
              service: this.serviceName,
              operation: 'operation',
            }
          );
        }
      },
      {
        service: this.serviceName,
        operation: 'revokeConsent',
      }
    );
  }
}
