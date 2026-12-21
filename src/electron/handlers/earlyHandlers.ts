// SPDX-License-Identifier: EUPL-1.2
/**
 * Early IPC Handlers — registered before full service initialization.
 *
 * The renderer starts and immediately invokes IPC channels (polling for
 * readiness, loading settings, etc.) while the main process is still
 * initializing services. Without these stubs Electron throws
 * "No handler registered" errors for every early call.
 *
 * Each stub returns a safe default response. The factory-registered
 * handlers replace them once services are ready (IPCHandlerFactory
 * calls ipcMain.removeHandler before re-registering).
 */
import { ipcMain } from 'electron';
import InitializationManager from '../../main/initialization/InitializationManager';
import { logger } from '../../utils/logger';
import {
  deriveOnboardingStatus,
  readOnboardingStatus,
} from '../../services/kg/helpers/onboardingStatus';

/**
 * Register a lightweight onboarding handler using InitializationManager's DB.
 * Unblocks the renderer immediately (it needs kg:user:getOnboarding to exit
 * the loading spinner) instead of waiting for full service + handler init.
 *
 * It calls the same leaf reader as `UserService.getOnboardingStatus` (AD-32:
 * one onboarding-state reader); a read error answers `not_started`.
 *
 * This handler is replaced by the factory-registered version once full
 * service initialization completes.
 */
export function registerEarlyOnboardingHandler(): void {
  const initManager = InitializationManager.getInstance();
  const db = initManager.getDatabase();
  if (!db) return;

  ipcMain.handle('kg:user:getOnboarding', async () => {
    try {
      return { success: true, data: await readOnboardingStatus(db) };
    } catch {
      return { success: true, data: deriveOnboardingStatus(null) };
    }
  });
  logger.info('Early onboarding handler registered (pre-service-init)');
}

/**
 * Register lightweight stub handlers for IPC channels the renderer calls
 * before full service initialization completes.
 */
export function registerEarlyStubHandlers(): void {
  const stubs: Array<[string, () => any]> = [
    [
      'kg:system:isReady',
      () => ({
        success: true,
        data: {
          ready: false,
          coreServicesReady: false,
          availableServices: [],
          unavailableServices: [
            'entity',
            'relationship',
            'search',
            'intelligence',
            'settings',
            'user',
          ],
          totalServices: 6,
          services: {
            entity: false,
            relationship: false,
            search: false,
            intelligence: false,
            settings: false,
            user: false,
          },
        },
      }),
    ],
    [
      'kg:settings:getAll',
      () => ({
        success: false,
        error: 'Services initializing',
        code: 'SERVICE_UNAVAILABLE',
      }),
    ],
    [
      'app:getNetworkStatus',
      () => ({ success: true, data: { is_online: false } }),
    ],
    [
      'analytics:page',
      () => ({
        success: true,
        data: { tracked: false, reason: 'provider_not_active' },
      }),
    ],
  ];

  for (const [channel, handler] of stubs) {
    ipcMain.handle(channel, async () => handler());
  }

  logger.info(
    `Early stub handlers registered (pre-service-init): ${stubs.map(([ch]) => ch).join(', ')}`
  );
}
