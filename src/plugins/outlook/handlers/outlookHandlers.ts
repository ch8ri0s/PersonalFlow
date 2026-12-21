// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * Outlook IPC handlers — Story 54.1 (connect / status / disconnect) and
 * Story 54.2 (`outlook:sync` — manual "Sync now" — and `outlook:getSyncStatus`)
 * and Story 54.3 (`outlook:getSyncHealth` — the read-only health readout).
 * `outlook:setAppRegistration` keeps the Microsoft application (client) id
 * the user enters while approving the sync.
 *
 * Registered through `ctx.ipcFactory` (Zod schema + rate limit per channel).
 * Payloads are snake_case. There is deliberately no `outlook:completeOAuth`:
 * the loopback callback finishes the flow in the main process and the plugin
 * broadcasts `outlook:oauth:completed` instead.
 */
import { z } from 'zod';
import { logger } from '../../../utils/logger';
import type { ServiceResult } from '../../../utils/ServiceResultBuilder';
import type { PluginContext } from '../../core/types';
import type {
  OutlookOAuthService,
  OutlookOAuthStartData,
} from '../services/oauth/OutlookOAuthService';
import type { OutlookClientIdSource } from '../services/oauth/OutlookAppRegistrationStore';
import type { OutlookIntegrationEntity } from '../services/oauth/outlookOAuthEntities';
import type {
  OutlookSyncData,
  OutlookSyncRunner,
  OutlookSyncStatusData,
} from '../sync/OutlookSyncRunner';
import type { OutlookSyncHealthData } from '../sync/outlookSyncHealth';

/** The slice of the OAuth service the handlers drive. */
export type OutlookHandlerOAuth = Pick<
  OutlookOAuthService,
  | 'startOAuthFlow'
  | 'setAppRegistration'
  | 'getAppRegistration'
  | 'isConfigured'
  | 'getIntegration'
  | 'hasStoredCredentials'
  | 'isAuthenticated'
  | 'reconcileMissingCredentials'
  | 'disconnect'
>;

/** The slice of the sync runner the handlers drive. */
export type OutlookHandlerSync = Pick<
  OutlookSyncRunner,
  'runNow' | 'getStatus' | 'getHealth'
>;

export interface OutlookHandlerServices {
  outlookOAuthService: OutlookHandlerOAuth | null;
  /** Story 54.2 — absent/null when the host wired no contact sync. */
  outlookSyncRunner?: OutlookHandlerSync | null;
  /**
   * Called after an app registration is saved, so the plugin can register
   * the connector it skipped at load while no client id was known.
   */
  onAppRegistrationSaved?: () => void;
}

export interface OutlookStatusData {
  /**
   * False until a Microsoft application (client) id is known — entered while
   * approving the sync, or the build-time development fallback. The renderer
   * then asks for it in the approval dialog before connecting.
   */
  configured: boolean;
  connected: boolean;
  authenticated: boolean;
  reason?: string;
  integration_id?: string;
  email?: string;
}

export interface OutlookDisconnectData {
  disconnected: boolean;
  reason?: string;
  integration_id?: string;
}

const emptyPayloadSchema = z.object({});
const appRegistrationSchema = z.object({
  client_id: z.string().trim().min(1).max(64),
  tenant: z.string().trim().max(255).optional(),
});
const SERVICE_UNAVAILABLE = 'Outlook service not available';
const SYNC_UNAVAILABLE = 'Outlook contact sync not available';

function notConnected(
  reason: string,
  extra: Partial<OutlookStatusData> & { configured: boolean }
): ServiceResult<OutlookStatusData> {
  return {
    success: true,
    data: { connected: false, authenticated: false, reason, ...extra },
  };
}

/**
 * Status ladder: no service → no integration → entity not `connected` →
 * keychain blob gone (reconcile, "Reconnect required") → connected. Every
 * branch carries `configured`.
 */
async function getOutlookStatus(
  service: OutlookHandlerOAuth | null
): Promise<ServiceResult<OutlookStatusData>> {
  if (!service) {
    return notConnected('Service not available', { configured: false });
  }

  const configured = await service.isConfigured();
  const integration = await service.getIntegration();
  if (!integration) {
    return notConnected('No integration configured', { configured });
  }

  const status = integration.properties?.status;
  if (status !== 'connected') {
    return notConnected(`OAuth ${status ?? 'pending'}`, {
      configured,
      integration_id: integration.id,
    });
  }

  const email = integration.properties?.user_email as string | undefined;
  if (!(await service.hasStoredCredentials(integration.id))) {
    await service.reconcileMissingCredentials(integration.id);
    return notConnected('Reconnect required', {
      configured,
      integration_id: integration.id,
      email,
    });
  }

  return {
    success: true,
    data: {
      configured,
      connected: true,
      authenticated: await service.isAuthenticated(integration.id),
      integration_id: integration.id,
      email,
    },
  };
}

/**
 * The app registration in use, so the approval dialog can show back what the
 * user entered and let them correct it. A build-time id is reported by its
 * source only: it is not the user's to edit.
 */
export interface OutlookAppRegistrationData {
  client_id_source: OutlookClientIdSource | null;
  client_id?: string;
  tenant?: string;
}

async function getOutlookAppRegistration(
  service: OutlookHandlerOAuth | null
): Promise<ServiceResult<OutlookAppRegistrationData>> {
  if (!service) return { success: false, error: SERVICE_UNAVAILABLE };
  const entered = await service.getAppRegistration();
  if (entered) {
    return { success: true, data: { client_id_source: 'user', ...entered } };
  }
  const builtIn = await service.isConfigured();
  return {
    success: true,
    data: { client_id_source: builtIn ? 'build' : null },
  };
}

async function disconnectOutlook(
  service: OutlookHandlerOAuth | null
): Promise<ServiceResult<OutlookDisconnectData>> {
  if (!service) return { success: false, error: SERVICE_UNAVAILABLE };

  // A failed lookup must surface as a failed Disconnect — never as "nothing
  // to disconnect", which would clear the card while the grant survives.
  let integration: OutlookIntegrationEntity | null;
  try {
    integration = await service.getIntegration();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    logger.error('Outlook disconnect: integration lookup failed', {
      error: message,
    });
    return { success: false, error: message || 'Failed to disconnect Outlook' };
  }
  if (!integration) {
    return {
      success: true,
      data: { disconnected: false, reason: 'No integration configured' },
    };
  }

  const result = await service.disconnect(integration.id);
  if (!result.success) {
    return {
      success: false,
      error: result.error || 'Failed to disconnect Outlook',
    };
  }
  return {
    success: true,
    data: { disconnected: true, integration_id: integration.id },
  };
}

function registerAll(
  factory: PluginContext['ipcFactory'],
  services: OutlookHandlerServices,
  registered: string[]
): void {
  factory.register({
    channel: 'outlook:getStatus',
    schema: emptyPayloadSchema,
    rateLimit: { maxRequests: 60, windowMs: 60000 }, // 60 per minute
    handler: () => getOutlookStatus(services.outlookOAuthService),
  });
  registered.push('outlook:getStatus');

  factory.register({
    channel: 'outlook:startOAuth',
    schema: emptyPayloadSchema,
    rateLimit: { maxRequests: 5, windowMs: 60000 }, // 5 per minute
    // A consent refusal comes back as `{success:false, code, error}` with
    // `CONSENT_REQUIRED` / `CONSENT_UNAVAILABLE` — passed through unchanged.
    handler: async (): Promise<ServiceResult<OutlookOAuthStartData>> => {
      const service = services.outlookOAuthService;
      if (!service) return { success: false, error: SERVICE_UNAVAILABLE };
      return service.startOAuthFlow();
    },
  });
  registered.push('outlook:startOAuth');

  factory.register({
    channel: 'outlook:setAppRegistration',
    schema: appRegistrationSchema,
    rateLimit: { maxRequests: 10, windowMs: 60000 }, // 10 per minute
    handler: async (
      params
    ): Promise<ServiceResult<{ client_id_source: OutlookClientIdSource }>> => {
      const service = services.outlookOAuthService;
      if (!service) return { success: false, error: SERVICE_UNAVAILABLE };
      const result = await service.setAppRegistration(params);
      if (result.success) services.onAppRegistrationSaved?.();
      return result;
    },
  });
  registered.push('outlook:setAppRegistration');

  factory.register({
    channel: 'outlook:getAppRegistration',
    schema: emptyPayloadSchema,
    rateLimit: { maxRequests: 60, windowMs: 60000 }, // 60 per minute
    handler: () => getOutlookAppRegistration(services.outlookOAuthService),
  });
  registered.push('outlook:getAppRegistration');

  factory.register({
    channel: 'outlook:disconnect',
    schema: emptyPayloadSchema,
    rateLimit: { maxRequests: 5, windowMs: 60000 }, // 5 per minute
    handler: () => disconnectOutlook(services.outlookOAuthService),
  });
  registered.push('outlook:disconnect');

  // Story 54.2 — "Sync now". Single-flight in the runner: a second click
  // while a run is in flight gets that run's result. A skip (not connected,
  // consent refused, sign-in expired) is a success carrying the reason.
  factory.register({
    channel: 'outlook:sync',
    schema: emptyPayloadSchema,
    rateLimit: { maxRequests: 10, windowMs: 60000 }, // 10 per minute
    handler: (): Promise<ServiceResult<OutlookSyncData>> => {
      const runner = services.outlookSyncRunner;
      if (!runner) {
        return Promise.resolve({ success: false, error: SYNC_UNAVAILABLE });
      }
      return runner.runNow();
    },
  });
  registered.push('outlook:sync');

  factory.register({
    channel: 'outlook:getSyncStatus',
    schema: emptyPayloadSchema,
    rateLimit: { maxRequests: 60, windowMs: 60000 }, // 60 per minute
    handler: (): Promise<ServiceResult<OutlookSyncStatusData>> => {
      const runner = services.outlookSyncRunner;
      if (!runner) {
        return Promise.resolve({ success: false, error: SYNC_UNAVAILABLE });
      }
      return runner.getStatus();
    },
  });
  registered.push('outlook:getSyncStatus');

  // Story 54.3 — read-only sync health (null data when not connected).
  factory.register({
    channel: 'outlook:getSyncHealth',
    schema: emptyPayloadSchema,
    rateLimit: { maxRequests: 60, windowMs: 60000 }, // 60 per minute
    handler: (): Promise<ServiceResult<OutlookSyncHealthData | null>> => {
      const runner = services.outlookSyncRunner;
      if (!runner) {
        return Promise.resolve({ success: false, error: SYNC_UNAVAILABLE });
      }
      return runner.getHealth();
    },
  });
  registered.push('outlook:getSyncHealth');
}

/**
 * Register the Outlook channels; returns the registered channel names. If a
 * registration throws, the channels registered so far are unregistered
 * before rethrowing, so a partial load never leaves a live channel behind.
 */
export function registerOutlookHandlers(
  factory: PluginContext['ipcFactory'],
  services: OutlookHandlerServices
): string[] {
  const registered: string[] = [];
  try {
    registerAll(factory, services, registered);
  } catch (error) {
    for (const channel of registered) factory.unregister(channel);
    throw error;
  }
  logger.info('Outlook handlers registered with factory', {
    count: registered.length,
  });
  return registered;
}
