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

/**
 * Register a lightweight onboarding handler using InitializationManager's DB.
 * Unblocks the renderer immediately (it needs kg:user:getOnboarding to exit
 * the loading spinner) instead of waiting for full service + handler init.
 *
 * This handler is replaced by the factory-registered version once full
 * service initialization completes.
 *
 * @see UserService.getOnboardingStatus() for the canonical logic this mirrors
 */
export function registerEarlyOnboardingHandler(): void {
  const initManager = InitializationManager.getInstance();
  const db = initManager.getDatabase();
  if (!db) return;

  ipcMain.handle('kg:user:getOnboarding', async () => {
    try {
      const row = db.db
        .prepare(
          `
        SELECT json_extract(properties, '$.onboarding_completed') as completed,
               json_extract(properties, '$.onboarding_step') as step
        FROM entities
        WHERE type = 'User'
          AND json_extract(properties, '$.username') = 'admin'
          AND is_current = 1
        LIMIT 1
      `
        )
        .get() as
        | { completed: number | boolean | null; step: number | null }
        | undefined;

      const completed = row?.completed === 1 || row?.completed === true;
      const step = typeof row?.step === 'number' ? row.step : 0;

      return { success: true, data: { completed, step } };
    } catch {
      return { success: true, data: { completed: false, step: 0 } };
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
      'kg:settings:get-all',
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
