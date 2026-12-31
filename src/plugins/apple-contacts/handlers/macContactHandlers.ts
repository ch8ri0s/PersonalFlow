// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * macOS Contacts IPC Handlers using Factory Pattern
 * Migrated from macContactHandlers.ts with Zod validation and rate limiting
 */
import type { IPCHandlerFactory } from '../../../electron/handlers/ipcHandlerFactory';
import type {
  MacContactHandlerHooks,
  MacContactHandlerServices,
} from './handler-services.types';
import type { AppleContactsSyncService } from '../services/AppleContactsSyncService';
import { consentRefusal } from '../services/AppleContactsWriteBack';
import { openContactsPrivacySettings } from './openContactsPrivacySettings';
import { schemas } from '../../../electron/validation/schemas';
import { logger } from '../../../utils/logger';

/**
 * Display names used in `${X} not initialized` error messages so the exact
 * strings the existing renderer-side tests assert against are preserved.
 * Keys must stay in sync with MacContactHandlerServices.
 */
const SERVICE_DISPLAY_NAMES: Record<keyof MacContactHandlerServices, string> = {
  appleSyncService: 'AppleContactsSyncService',
  writeBackQueueService: 'WriteBackQueueService',
  autoSyncScheduler: 'AppleContactsAutoSyncScheduler',
  kgSettingsService: 'SettingsService',
};

/**
 * Assert the named service is initialized — throws with the exact display
 * string the existing tests assert against if not. Uses a TypeScript
 * assertion clause so that callers can keep using `services.X.method()`
 * downstream without an intermediate alias; TS narrows `services[K]` to
 * non-null after the call returns.
 *
 * The throw is caught by each handler's `try { ... } catch (error: any)
 * { return { success: false, error: error.message }; }` wrapper, producing
 * exactly the same `{ success: false, error: "<DisplayName> not
 * initialized" }` response shape the previous inline null-guards produced.
 * This collapses 24 six-line guard blocks into 24 single-line calls.
 */
function assertService<K extends keyof MacContactHandlerServices>(
  services: MacContactHandlerServices,
  key: K
): asserts services is MacContactHandlerServices &
  Record<K, NonNullable<MacContactHandlerServices[K]>> {
  if (!services[key]) {
    throw new Error(`${SERVICE_DISPLAY_NAMES[key]} not initialized`);
  }
}

/**
 * Story 62.4 `mac_contacts` consent gate for the handlers that reach the
 * native bridge themselves (`requestPermission` runs `bridge.enable()`, the
 * dev-only `viewContacts` runs `bridge.list()`). Read in the MAIN process at
 * CALL time, never memoised. Returns the shared {@link consentRefusal}
 * (logging the refused `channel` and code), or `null` when consent allows.
 */
async function macContactsConsentRefusal(
  appleSyncService: Pick<AppleContactsSyncService, 'checkMacContactsConsent'>,
  channel: string
): Promise<ReturnType<typeof consentRefusal> | null> {
  const decision = await appleSyncService.checkMacContactsConsent();
  if (decision === 'allow') return null;
  logger.info(`${channel} refused: mac_contacts consent refused`, {
    code: decision,
  });
  return consentRefusal(decision);
}

// Helper function for status handlers
function registerStatusHandlers(
  factory: IPCHandlerFactory,
  services: MacContactHandlerServices
): void {
  factory.register({
    channel: 'macContacts:getStatus',
    schema: schemas.macContacts.getStatus,
    rateLimit: { maxRequests: 60, windowMs: 60000 },
    handler: async () => {
      try {
        assertService(services, 'appleSyncService');
        return await services.appleSyncService.getStatus();
      } catch (error: any) {
        logger.error('macContacts:getStatus error:', error);
        return { success: false, error: error.message };
      }
    },
  });

  factory.register({
    channel: 'macContacts:getPermissionStatus',
    schema: schemas.macContacts.getPermissionStatus,
    rateLimit: { maxRequests: 60, windowMs: 60000 },
    handler: async () => {
      try {
        assertService(services, 'appleSyncService');
        return await services.appleSyncService.getPermissionStatus();
      } catch (error: any) {
        logger.error('macContacts:getPermissionStatus error:', error);
        return { success: false, error: error.message };
      }
    },
  });

  // Debug handler for viewing contacts (DEV only)
  factory.register({
    channel: 'macContacts:viewContacts',
    schema: schemas.macContacts.getStatus, // Reuse empty schema
    rateLimit: { maxRequests: 10, windowMs: 60000 },
    handler: async () => {
      try {
        assertService(services, 'appleSyncService');

        // Only allow in development mode
        if (process.env.NODE_ENV !== 'development') {
          return {
            success: false,
            error: 'Debug feature only available in development',
          };
        }

        const refusal = await macContactsConsentRefusal(
          services.appleSyncService,
          'macContacts:viewContacts'
        );
        if (refusal) return refusal;

        const bridge = (
          services.appleSyncService as any
        ).getMacContactsBridge();
        if (!bridge) {
          return { success: false, error: 'MacContactsBridge not available' };
        }

        const contacts = await bridge.list();
        return {
          success: true,
          data: {
            contacts,
            count: contacts.length,
          },
        };
      } catch (error: any) {
        logger.error('macContacts:viewContacts error:', error);
        return { success: false, error: error.message };
      }
    },
  });
}

// Helper function for permission handlers
function registerPermissionHandlers(
  factory: IPCHandlerFactory,
  services: MacContactHandlerServices,
  hooks: MacContactHandlerHooks
): void {
  factory.register({
    channel: 'macContacts:disconnect',
    schema: schemas.macContacts.disconnect,
    rateLimit: { maxRequests: 5, windowMs: 60000 },
    handler: async () => {
      try {
        assertService(services, 'appleSyncService');
        return await services.appleSyncService.disconnect();
      } catch (error: any) {
        logger.error('[IPC Handler] macContacts:disconnect error:', error);
        return { success: false, error: error.message };
      }
    },
  });

  factory.register({
    channel: 'macContacts:requestPermission',
    schema: schemas.macContacts.requestPermission,
    rateLimit: { maxRequests: 5, windowMs: 60000 },
    handler: async () => {
      try {
        logger.info('[IPC Handler] macContacts:requestPermission called');

        assertService(services, 'appleSyncService');

        const refusal = await macContactsConsentRefusal(
          services.appleSyncService,
          'macContacts:requestPermission'
        );
        if (refusal) return refusal;

        const result = await services.appleSyncService.requestPermission();
        logger.debug('macContacts:requestPermission result', {
          success: result.success,
        });
        // DW-262: a grant made mid-session starts the poll and the live watch
        // now instead of at the next app start. Not awaited: the reply does
        // not wait on the helper.
        if (result.success && result.data?.granted === true) {
          void hooks.onPermissionGranted?.();
        }
        return result;
      } catch (error: any) {
        logger.error(
          '[IPC Handler] macContacts:requestPermission error:',
          error
        );
        return { success: false, error: error.message };
      }
    },
  });
}

// DW-1326: the "Open System Settings" buttons (onboarding and Settings).
// No service guard: the button shows when Contacts access is refused, so
// the pane must open whatever state the sync service is in.
function registerPrivacySettingsHandler(
  factory: IPCHandlerFactory,
  hooks: MacContactHandlerHooks
): void {
  factory.register({
    channel: 'macContacts:openPrivacySettings',
    schema: schemas.macContacts.openPrivacySettings,
    rateLimit: { maxRequests: 10, windowMs: 60000 },
    handler: () =>
      openContactsPrivacySettings({
        platform: process.platform,
        openExternal: hooks.openSystemUrl,
      }),
  });
}

// Helper function for sync handlers
function registerSyncHandlers(
  factory: IPCHandlerFactory,
  services: MacContactHandlerServices
): void {
  factory.register({
    channel: 'macContacts:import',
    schema: schemas.macContacts.import,
    rateLimit: { maxRequests: 2, windowMs: 60000 },
    handler: async (params) => {
      try {
        assertService(services, 'appleSyncService');
        return await services.appleSyncService.importContacts(params);
      } catch (error: any) {
        logger.error('macContacts:import error:', error);
        return { success: false, error: error.message };
      }
    },
  });

  factory.register({
    channel: 'macContacts:sync',
    schema: schemas.macContacts.sync,
    rateLimit: { maxRequests: 5, windowMs: 60000 },
    handler: async (params) => {
      try {
        assertService(services, 'appleSyncService');
        return await services.appleSyncService.syncContacts(params);
      } catch (error: any) {
        logger.error('macContacts:sync error:', error);
        return { success: false, error: error.message };
      }
    },
  });
}

// Helper function for sync state handlers
function registerSyncStateHandlers(
  factory: IPCHandlerFactory,
  services: MacContactHandlerServices
): void {
  factory.register({
    channel: 'macContacts:getSyncStates',
    schema: schemas.macContacts.getSyncStates,
    rateLimit: { maxRequests: 60, windowMs: 60000 },
    handler: async (params) => {
      try {
        assertService(services, 'appleSyncService');
        return await services.appleSyncService.getSyncStates(params);
      } catch (error: any) {
        logger.error('macContacts:getSyncStates error:', error);
        return { success: false, error: error.message };
      }
    },
  });

  factory.register({
    channel: 'macContacts:resetAllImports',
    schema: schemas.macContacts.resetAllImports,
    rateLimit: { maxRequests: 2, windowMs: 60000 },
    handler: async () => {
      try {
        assertService(services, 'appleSyncService');
        return await services.appleSyncService.resetAllImports();
      } catch (error: any) {
        logger.error('macContacts:resetAllImports error:', error);
        return { success: false, error: error.message };
      }
    },
  });

  factory.register({
    channel: 'macContacts:deleteSyncState',
    schema: schemas.macContacts.deleteSyncState,
    rateLimit: { maxRequests: 30, windowMs: 60000 },
    handler: async (params) => {
      try {
        assertService(services, 'appleSyncService');
        return await services.appleSyncService.deleteSyncState(
          params.syncStateId
        );
      } catch (error: any) {
        logger.error('macContacts:deleteSyncState error:', error);
        return { success: false, error: error.message };
      }
    },
  });
}

// Helper function for auto-sync scheduler handler (Story 9-5)
function registerAutoSyncHandler(
  factory: IPCHandlerFactory,
  services: MacContactHandlerServices
): void {
  factory.register({
    channel: 'macContacts:setAutoSync',
    schema: schemas.macContacts.setAutoSync,
    rateLimit: { maxRequests: 10, windowMs: 60000 },
    handler: async (params) => {
      try {
        assertService(services, 'kgSettingsService');
        const settingResult = await services.kgSettingsService.setSetting({
          key: 'macContacts.autoSyncEnabled',
          value: params.enabled,
        });
        if (!settingResult?.success) {
          return {
            success: false,
            error: settingResult?.error || 'Failed to update setting',
          };
        }
        if (services.autoSyncScheduler) {
          await services.autoSyncScheduler.onSettingChanged(params.enabled);
        }
        return { success: true, data: { enabled: params.enabled } };
      } catch (error: any) {
        logger.error('macContacts:setAutoSync error:', error);
        return { success: false, error: error.message };
      }
    },
  });

  factory.register({
    channel: 'macContacts:setSyncInterval',
    schema: schemas.macContacts.setSyncInterval,
    rateLimit: { maxRequests: 10, windowMs: 60000 },
    handler: async (params) => {
      try {
        assertService(services, 'kgSettingsService');
        const settingResult = await services.kgSettingsService.setSetting({
          key: 'macContacts.syncIntervalMinutes',
          value: params.minutes,
        });
        if (!settingResult?.success) {
          return {
            success: false,
            error: settingResult?.error || 'Failed to update setting',
          };
        }
        if (services.autoSyncScheduler) {
          await services.autoSyncScheduler.setPollIntervalMs(
            params.minutes * 60_000
          );
        }
        return { success: true, data: { minutes: params.minutes } };
      } catch (error: any) {
        logger.error('macContacts:setSyncInterval error:', error);
        return { success: false, error: error.message };
      }
    },
  });
}

// Helper function for the sync-health readout (Story 53.6, AC4/Task 4.3 —
// seed of UX-DR5). Thin: delegates entirely to appleSyncService.getSyncHealth().
function registerSyncHealthHandler(
  factory: IPCHandlerFactory,
  services: MacContactHandlerServices
): void {
  factory.register({
    channel: 'macContacts:getSyncHealth',
    schema: schemas.macContacts.getSyncHealth,
    rateLimit: { maxRequests: 60, windowMs: 60000 },
    handler: async () => {
      try {
        assertService(services, 'appleSyncService');
        return await services.appleSyncService.getSyncHealth();
      } catch (error: any) {
        logger.error('macContacts:getSyncHealth error:', error);
        return { success: false, error: error.message };
      }
    },
  });
}

// Helper: quarantine retry handler (Story 53.7 Task 5.4). Un-quarantines one
// ident (params.ident) or every currently-quarantined ident (no ident given)
// so the engine's next run retries them.
function registerRetryQuarantinedHandler(
  factory: IPCHandlerFactory,
  services: MacContactHandlerServices
): void {
  factory.register({
    channel: 'macContacts:retryQuarantined',
    schema: schemas.macContacts.retryQuarantined,
    rateLimit: { maxRequests: 10, windowMs: 60000 },
    handler: async (params) => {
      try {
        assertService(services, 'appleSyncService');
        return await services.appleSyncService.retryQuarantined(params.ident);
      } catch (error: any) {
        logger.error('macContacts:retryQuarantined error:', error);
        return { success: false, error: error.message };
      }
    },
  });
}

// Helper: check if write-back is enabled via settings
async function isWriteBackEnabled(
  services: MacContactHandlerServices
): Promise<boolean> {
  const result = await services.kgSettingsService?.getSetting(
    'macContacts.writeBackEnabled'
  );
  return result?.success === true && result?.data === true;
}

// Helper function for write-back and conflict resolution handlers (Story 9-3)
function registerWriteBackHandlers(
  factory: IPCHandlerFactory,
  services: MacContactHandlerServices
): void {
  factory.register({
    channel: 'macContacts:getWriteBackStatus',
    schema: schemas.macContacts.getWriteBackStatus,
    rateLimit: { maxRequests: 60, windowMs: 60000 },
    handler: async () => {
      try {
        assertService(services, 'appleSyncService');
        return await services.appleSyncService.getWriteBackQueueStats();
      } catch (error: any) {
        logger.error('macContacts:getWriteBackStatus error:', error);
        return { success: false, error: error.message };
      }
    },
  });

  factory.register({
    channel: 'macContacts:processWriteBackQueue',
    schema: schemas.macContacts.processWriteBackQueue,
    rateLimit: { maxRequests: 5, windowMs: 60000 },
    handler: async (params) => {
      try {
        assertService(services, 'appleSyncService');
        if (!(await isWriteBackEnabled(services))) {
          return { success: false, error: 'Write-back is not enabled' };
        }
        return await services.appleSyncService.processWriteBackQueue(params);
      } catch (error: any) {
        logger.error('macContacts:processWriteBackQueue error:', error);
        return { success: false, error: error.message };
      }
    },
  });

  factory.register({
    channel: 'macContacts:retryFailedWriteBacks',
    schema: schemas.macContacts.retryFailedWriteBacks,
    rateLimit: { maxRequests: 5, windowMs: 60000 },
    handler: async (params) => {
      try {
        assertService(services, 'appleSyncService');
        if (!(await isWriteBackEnabled(services))) {
          return { success: false, error: 'Write-back is not enabled' };
        }
        const maxRetries = params.maxRetries ?? 3;
        if (services.writeBackQueueService) {
          await services.writeBackQueueService.retryFailed(maxRetries);
        }
        return await services.appleSyncService.processWriteBackQueue();
      } catch (error: any) {
        logger.error('macContacts:retryFailedWriteBacks error:', error);
        return { success: false, error: error.message };
      }
    },
  });
}

export function registerMacContactHandlers(
  factory: IPCHandlerFactory,
  services: MacContactHandlerServices,
  hooks: MacContactHandlerHooks = {}
): void {
  registerStatusHandlers(factory, services);
  registerPermissionHandlers(factory, services, hooks);
  registerPrivacySettingsHandler(factory, hooks);
  registerSyncHandlers(factory, services);
  registerSyncStateHandlers(factory, services);
  registerAutoSyncHandler(factory, services);
  registerSyncHealthHandler(factory, services);
  registerRetryQuarantinedHandler(factory, services);
  registerWriteBackHandlers(factory, services);
  logger.info('macOS Contact handlers registered with factory');
}
