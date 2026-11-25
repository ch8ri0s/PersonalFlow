// SPDX-License-Identifier: EUPL-1.2
/**
 * Privacy IPC Handlers using Factory Pattern
 * Story 6-4: Manage Consent Per Integration
 * Story 6-5: View Integration Data Access Descriptions
 * Story 6-6: View Audit Log
 * Story 6-10: No Telemetry by Default
 * Story 6-11: No Third-Party Data Transmission
 *
 * Handles consent management, integration manifest queries, audit log, telemetry,
 * and network allowlist verification.
 */
import { IPCHandlerFactory } from '../ipcHandlerFactory';
import type { PrivacyHandlerServices } from './privacy-services.types';
import { schemas } from '../../validation/schemas';
import { logger } from '../../../utils/logger';
import type { ConsentService } from '../../../services/kg/privacy/ConsentService';
import type { AuditLogService } from '../../../services/kg/privacy/AuditLogService';
import type { AgentHostGrantService } from '../../../services/kg/privacy/AgentHostGrantService';
import type { AssistantHostId } from '../../../shared/agentSurface/agentSurfaceTypes';
import type { ServiceResult } from '../../../utils/ServiceResultBuilder';
import {
  agentActivityCounterSince,
  buildAgentActivityWeeklyCounter,
} from '../../../shared/agentSurface/agentActivity';
import {
  restoreHost as restoreLedgerHostSessions,
  revokeHost as notifyLedgerHostRevoked,
} from '../../main/agentLedger';
import { TelemetryService } from '../../../services/kg/privacy/TelemetryService';
import { SecureConfigService } from '../../../services/kg/SecureConfigService';
import {
  getIntegrationManifest,
  getAllIntegrationManifests,
} from '../../../services/kg/privacy/IntegrationManifest';
import {
  getAllowedDomains,
  verifyRequest,
} from '../../../services/kg/privacy/NetworkAllowlistService';

/** Shared AuditLogService getter, available after registerPrivacyHandlers() */
let sharedGetAuditLogService: (() => AuditLogService) | null = null;
/** Shared TelemetryService getter, available after registerPrivacyHandlers() */
let sharedGetTelemetryService: (() => Promise<TelemetryService>) | null = null;

/** Returns the lazy AuditLogService getter created during privacy handler registration */
export function getSharedAuditLogService(): () => AuditLogService {
  if (!sharedGetAuditLogService) {
    throw new Error(
      'Privacy handlers must be registered before accessing shared AuditLogService'
    );
  }
  return sharedGetAuditLogService;
}

/** Returns the shared TelemetryService (single consent authority). Must be awaited. */
export function getSharedTelemetryService(): Promise<TelemetryService> {
  if (!sharedGetTelemetryService) {
    throw new Error(
      'Privacy handlers must be registered before accessing shared TelemetryService'
    );
  }
  return sharedGetTelemetryService();
}

export function registerPrivacyHandlers(
  factory: IPCHandlerFactory,
  services: PrivacyHandlerServices
): void {
  function getConsentService(): ConsentService {
    if (!services.consentService) {
      throw new Error(
        'ConsentService not available: must be injected from composition root'
      );
    }
    return services.consentService;
  }

  function getAuditLogService(): AuditLogService {
    if (!services.auditLogService) {
      throw new Error(
        'AuditLogService not available: must be injected from composition root'
      );
    }
    return services.auditLogService;
  }

  // Expose the getter for other handler modules
  sharedGetAuditLogService = getAuditLogService;

  /**
   * Story 71.3: the single per-host grant writer. `agent_host` consents and
   * grant configuration go through it, never through ConsentService's
   * generic methods (which refuse `agent_host`).
   */
  const requiresAgentHostGrants = {
    service: () => services.agentHostGrantService ?? null,
    error: 'Agent host grants not available',
  };

  /**
   * Story 71.4: after a committed revoke, tell the ledger so the host's live
   * sessions get `notify` and their next call returns `CONSENT_REVOKED`. The
   * gate already refuses from the cleared grant cache; a failure here is
   * logged and never fails the revoke.
   */
  function notifyLiveSessions(hostId: AssistantHostId): void {
    try {
      const sessions = notifyLedgerHostRevoked(hostId);
      logger.info('Agent host revoked; live sessions notified', {
        host_id: hostId,
        sessions,
      });
    } catch (error) {
      logger.warn('Could not notify the revoked host sessions', {
        host_id: hostId,
        error: error instanceof Error ? error.name : typeof error,
      });
    }
  }

  /**
   * Story 71.4: after a committed enable, clear the sticky revoke on the
   * host's still-open sessions so their next call runs. Logged, never fails
   * the enable.
   */
  function restoreLiveSessions(hostId: AssistantHostId): void {
    try {
      restoreLedgerHostSessions(hostId);
    } catch (error) {
      logger.warn('Could not restore the enabled host sessions', {
        host_id: hostId,
        error: error instanceof Error ? error.name : typeof error,
      });
    }
  }

  /**
   * Route an `agent_host` grant / revoke to the writer. The schema refine
   * already requires `host_id` for `agent_host`. Ignore on a pending host
   * is this same revoke (Story 71.4).
   */
  async function writeAgentHostConsent(
    action: 'grant' | 'revoke',
    hostId: AssistantHostId
  ) {
    const grants: AgentHostGrantService | null | undefined =
      services.agentHostGrantService;
    if (!grants) {
      return {
        success: false,
        error: 'Agent host grants not available',
        code: 'SERVICE_UNAVAILABLE' as const,
      };
    }
    const result =
      action === 'grant'
        ? await grants.enableHost(hostId)
        : await grants.revokeHost(hostId);
    if (!result.success) {
      throw new Error(result.error || `Failed to ${action} agent host consent`);
    }
    if (action === 'revoke') notifyLiveSessions(hostId);
    else restoreLiveSessions(hostId);
    return result;
  }

  let telemetryService: TelemetryService | null = null;
  let telemetryInitPromise: Promise<TelemetryService> | null = null;

  async function getTelemetryService(): Promise<TelemetryService> {
    if (telemetryService) return telemetryService;
    if (telemetryInitPromise) return telemetryInitPromise;

    telemetryInitPromise = (async () => {
      if (!services.db || !services.kgEntityService) {
        throw new Error(
          'TelemetryService not available: database or entity service not initialized'
        );
      }

      const secureConfig =
        services.secureConfigService ?? new SecureConfigService(services.db);
      if (!services.secureConfigService) {
        await secureConfig.initialize();
      }
      const svc = new TelemetryService(
        services.db,
        services.kgEntityService,
        getAuditLogService(),
        services.postHogAnalyticsService ?? undefined,
        secureConfig
      );
      await svc.initialize();
      telemetryService = svc;
      return svc;
    })().catch((err) => {
      // Clear cached promise on failure so next call retries
      telemetryInitPromise = null;
      throw err;
    });

    return telemetryInitPromise;
  }

  // Expose the getter for other handler modules (single consent authority)
  sharedGetTelemetryService = getTelemetryService;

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
    handler: async (params): Promise<ServiceResult<unknown>> => {
      if (params.integration_type === 'agent_host') {
        return writeAgentHostConsent(
          'grant',
          params.host_id as AssistantHostId
        );
      }
      const result = await getConsentService().grantConsent(
        params.integration_type,
        params.scopes,
        'user_granted'
      );
      if (!result.success) {
        throw new Error(result.error || 'Failed to grant consent');
      }
      return result;
    },
  });

  // Record a declined consent disclosure — audit only, no Consent entity
  // (Story 62.2, FR20)
  factory.register({
    channel: 'kg:privacy:declineConsent',
    schema: schemas.privacy.declineConsent,
    rateLimit: { maxRequests: 20, windowMs: 60000 },
    handler: async (params) => {
      const result = await getConsentService().recordDecline(
        params.integration_type,
        params.scopes
      );
      if (!result.success) {
        throw new Error(result.error || 'Failed to record consent decline');
      }
      return result;
    },
  });

  // Revoke consent for an integration
  factory.register({
    channel: 'kg:privacy:revokeConsent',
    schema: schemas.privacy.revokeConsent,
    rateLimit: { maxRequests: 20, windowMs: 60000 },
    handler: async (params): Promise<ServiceResult<unknown>> => {
      if (params.integration_type === 'agent_host') {
        return writeAgentHostConsent(
          'revoke',
          params.host_id as AssistantHostId
        );
      }
      const result = await getConsentService().revokeConsent(
        params.integration_type
      );
      if (!result.success) {
        throw new Error(result.error || 'Failed to revoke consent');
      }
      return result;
    },
  });

  // Story 71.3: one Assistant Host's grant (state, tool modes as an array).
  factory.register({
    channel: 'kg:privacy:getAgentHostGrant',
    schema: schemas.privacy.getAgentHostGrant,
    rateLimit: { maxRequests: 200, windowMs: 60000 },
    requires: requiresAgentHostGrants,
    handler: async (params, _event, _context, grants) =>
      grants.getGrant(params.host_id),
  });

  // Story 71.4: every known Assistant Host's grant (the settings host matrix).
  factory.register({
    channel: 'kg:privacy:listAgentHostGrants',
    schema: schemas.privacy.listAgentHostGrants,
    rateLimit: { maxRequests: 200, windowMs: 60000 },
    requires: requiresAgentHostGrants,
    handler: async (_params, _event, _context, grants) => grants.listGrants(),
  });

  // Story 71.3: change one Assistant Host's grant configuration.
  factory.register({
    channel: 'kg:privacy:updateAgentHostGrant',
    schema: schemas.privacy.updateAgentHostGrant,
    rateLimit: { maxRequests: 60, windowMs: 60000 },
    requires: requiresAgentHostGrants,
    handler: async (params, _event, _context, grants) =>
      grants.updateGrant(params),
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

  // Get audit log with filters and pagination (Story 6-6)
  factory.register({
    channel: 'kg:privacy:getAuditLog',
    schema: schemas.privacy.getAuditLog,
    rateLimit: { maxRequests: 100, windowMs: 60000 },
    handler: async (params) => {
      const result = await getAuditLogService().getAuditLog(
        params?.filters,
        params?.pagination
      );
      if (!result.success) {
        throw new Error(result.error || 'Failed to get audit log');
      }
      return result;
    },
  });

  // Story 71.6: Agent Activity — agent calls only, newest first, paged.
  factory.register({
    channel: 'kg:privacy:getAgentActivity',
    schema: schemas.privacy.getAgentActivity,
    rateLimit: { maxRequests: 200, windowMs: 60000 },
    handler: async (params) => {
      const result = await getAuditLogService().getAgentActivity(
        params?.filters,
        params?.pagination
      );
      if (!result.success) {
        throw new Error(result.error || 'Failed to get agent activity');
      }
      return result;
    },
  });

  // Story 71.6: the weekly local counter, from audit rows and grant state.
  factory.register({
    channel: 'kg:privacy:getAgentActivityCounter',
    schema: schemas.privacy.getAgentActivityCounter,
    rateLimit: { maxRequests: 200, windowMs: 60000 },
    requires: requiresAgentHostGrants,
    handler: async (_params, _event, _context, grants) => {
      const since = agentActivityCounterSince(new Date());
      const counts = await getAuditLogService().countSucceededAgentCalls(since);
      if (!counts.success || !counts.data) {
        throw new Error(counts.error || 'Failed to count agent activity');
      }
      const listed = await grants.listGrants();
      if (!listed.success || !listed.data) {
        throw new Error(listed.error || 'Failed to list agent hosts');
      }
      return {
        success: true,
        data: buildAgentActivityWeeklyCounter({
          succeeded: counts.data,
          grants: listed.data,
          since,
        }),
      };
    },
  });

  // Export audit log for compliance (Story 6-6)
  factory.register({
    channel: 'kg:privacy:exportAuditLog',
    schema: schemas.privacy.exportAuditLog,
    rateLimit: { maxRequests: 10, windowMs: 60000 },
    handler: async (params) => {
      const result = await getAuditLogService().exportAuditLog(
        params.format,
        params.date_range
      );
      if (!result.success) {
        throw new Error(result.error || 'Failed to export audit log');
      }
      return result;
    },
  });

  // Get telemetry status (Story 6-10)
  factory.register({
    channel: 'kg:privacy:getTelemetryStatus',
    schema: schemas.privacy.getTelemetryStatus,
    rateLimit: { maxRequests: 200, windowMs: 60000 },
    handler: async () => {
      const result = await (await getTelemetryService()).getTelemetryStatus();
      if (!result.success) {
        throw new Error(result.error || 'Failed to get telemetry status');
      }
      return result;
    },
  });

  // Set telemetry enabled/disabled (Story 6-10)
  factory.register({
    channel: 'kg:privacy:setTelemetryEnabled',
    schema: schemas.privacy.setTelemetryEnabled,
    rateLimit: { maxRequests: 20, windowMs: 60000 },
    handler: async (params) => {
      const result = await (
        await getTelemetryService()
      ).setTelemetryEnabled(params.enabled);
      if (!result.success) {
        throw new Error(result.error || 'Failed to set telemetry');
      }
      return result;
    },
  });

  // Get telemetry data description (Story 6-10)
  factory.register({
    channel: 'kg:privacy:getTelemetryDataDescription',
    schema: schemas.privacy.getTelemetryDataDescription,
    rateLimit: { maxRequests: 200, windowMs: 60000 },
    handler: async () => {
      const description = (
        await getTelemetryService()
      ).getTelemetryDataDescription();
      return { success: true, data: description };
    },
  });

  // Get network allowlist (Story 6-11)
  factory.register({
    channel: 'kg:privacy:getNetworkAllowlist',
    schema: schemas.privacy.getNetworkAllowlist,
    rateLimit: { maxRequests: 200, windowMs: 60000 },
    handler: async () => {
      const domains = getAllowedDomains();
      return { success: true, data: domains };
    },
  });

  // Verify a URL against the network allowlist (Story 6-11)
  factory.register({
    channel: 'kg:privacy:verifyRequest',
    schema: schemas.privacy.verifyRequest,
    rateLimit: { maxRequests: 500, windowMs: 60000 },
    handler: async (params) => {
      const allowed = verifyRequest(params.url);
      return { success: true, data: { url: params.url, allowed } };
    },
  });

  logger.info('Privacy handlers registered with factory');
}
