/**
 * Privacy IPC Handlers using Factory Pattern
 * Story 6-4: Manage Consent Per Integration
 * Story 6-5: View Integration Data Access Descriptions
 *
 * Handles consent management and integration manifest queries
 */
import { IPCHandlerFactory } from '../ipcHandlerFactory';
import { Services } from '../../../types/serviceManager';
import { schemas } from '../../validation/schemas';
import { logger } from '../../../utils/logger';
import { ConsentService } from '../../../services/kg/privacy/ConsentService';
import {
  getIntegrationManifest,
  getAllIntegrationManifests,
} from '../../../services/kg/privacy/IntegrationManifest';

export function registerPrivacyHandlers(
  factory: IPCHandlerFactory,
  services: Services
): void {
  // Lazily create ConsentService from available services
  let consentService: ConsentService | null = null;

  function getConsentService(): ConsentService {
    if (!consentService && services.db && services.kgEntityService) {
      consentService = new ConsentService(services.db, services.kgEntityService);
    }
    if (!consentService) {
      throw new Error('ConsentService not available: database or entity service not initialized');
    }
    return consentService;
  }

  // Get all integration consent states
  factory.register({
    channel: 'kg:privacy:getConsents',
    schema: schemas.privacy.getConsents,
    rateLimit: { maxRequests: 100, windowMs: 60000 },
    handler: async () => {
      const result = await getConsentService().getAllConsents();
      if (!result.success) {
        throw new Error(result.error || 'Failed to get consents');
      }
      return result;
    },
  });

  // Grant consent for an integration
  factory.register({
    channel: 'kg:privacy:grantConsent',
    schema: schemas.privacy.grantConsent,
    rateLimit: { maxRequests: 20, windowMs: 60000 },
    handler: async (params) => {
      const result = await getConsentService().grantConsent(
        params.integration_type,
        params.scopes
      );
      if (!result.success) {
        throw new Error(result.error || 'Failed to grant consent');
      }
      return result;
    },
  });

  // Revoke consent for an integration
  factory.register({
    channel: 'kg:privacy:revokeConsent',
    schema: schemas.privacy.revokeConsent,
    rateLimit: { maxRequests: 20, windowMs: 60000 },
    handler: async (params) => {
      const result = await getConsentService().revokeConsent(
        params.integration_type
      );
      if (!result.success) {
        throw new Error(result.error || 'Failed to revoke consent');
      }
      return result;
    },
  });

  // Get consent state for a specific integration
  factory.register({
    channel: 'kg:privacy:getConsent',
    schema: schemas.privacy.getConsent,
    rateLimit: { maxRequests: 200, windowMs: 60000 },
    handler: async (params) => {
      const result = await getConsentService().getConsent(
        params.integration_type
      );
      if (!result.success) {
        throw new Error(result.error || 'Failed to get consent');
      }
      return result;
    },
  });

  // Get consent history (audit trail) for an integration
  factory.register({
    channel: 'kg:privacy:getConsentHistory',
    schema: schemas.privacy.getConsentHistory,
    rateLimit: { maxRequests: 50, windowMs: 60000 },
    handler: async (params) => {
      const result = await getConsentService().getConsentHistory(
        params.integration_type
      );
      if (!result.success) {
        throw new Error(result.error || 'Failed to get consent history');
      }
      return result;
    },
  });

  // Check if consent is granted for a specific integration
  factory.register({
    channel: 'kg:privacy:hasConsent',
    schema: schemas.privacy.hasConsent,
    rateLimit: { maxRequests: 500, windowMs: 60000 },
    handler: async (params) => {
      const result = await getConsentService().hasConsent(
        params.integration_type
      );
      if (!result.success) {
        throw new Error(result.error || 'Failed to check consent');
      }
      return result;
    },
  });

  // Get manifest for a single integration (Story 6-5)
  factory.register({
    channel: 'kg:privacy:getIntegrationManifest',
    schema: schemas.privacy.getIntegrationManifest,
    rateLimit: { maxRequests: 200, windowMs: 60000 },
    handler: async (params) => {
      const manifest = getIntegrationManifest(params.integration_type);
      if (!manifest) {
        return {
          success: false,
          error: `Unknown integration type: ${params.integration_type}`,
        };
      }
      return { success: true, data: manifest };
    },
  });

  // Get all integration manifests (Story 6-5)
  factory.register({
    channel: 'kg:privacy:getIntegrationManifests',
    schema: schemas.privacy.getIntegrationManifests,
    rateLimit: { maxRequests: 100, windowMs: 60000 },
    handler: async () => {
      const manifests = getAllIntegrationManifests();
      return { success: true, data: manifests };
    },
  });

  logger.info('Privacy handlers registered with factory');
}
