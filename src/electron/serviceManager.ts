// SPDX-License-Identifier: EUPL-1.2
/**
 * Knowledge Graph Service Manager - TRUE KG-first Architecture
 *
 * Initializes ONLY the 7 core Knowledge Graph services.
 * No more legacy relational services.
 */

import { app } from 'electron';
import { logger, logError } from '../utils/logger';
import { showErrorDialog } from './windowManager';
import { Services } from '../types/serviceManager';
import { paths } from './appSetup';

// Import only types needed for serviceManager
import type { EntityService } from '../services/kg/EntityService.types';
import { EntityEmbeddingService } from '../services/kg/EntityEmbeddingService';
import { initializeAIConfig } from '../config/ai.config';

// Composition root
import { CoreServiceRegistry } from '../core/composition/CoreServiceRegistry';
import { ElectronAdapter } from '../core/composition/adapters/ElectronAdapter';
import { toLegacyServices } from '../core/composition/legacyBridge';
import type { ElectronServices } from '../core/composition/types';
import InitializationManager from '../main/initialization/InitializationManager';

import type { AIProviderManager } from '../services/ai/AIProviderManager';
import type { HardwareProfile } from '../services/ai/HardwareCompatibilityService';

/** Module-level lock to prevent concurrent hardware checks (P-4 race condition fix). */
let hardwareCheckInProgress = false;

/**
 * Pending hardware recommendation profile to send to the renderer once it's ready.
 * Solves P-3: IPC event lost if renderer hasn't mounted listeners yet.
 */
let pendingHardwareRecommendation: HardwareProfile | null = null;

/** Expose pending recommendation for the IPC handler to poll. */
export function consumePendingHardwareRecommendation(): HardwareProfile | null {
  const profile = pendingHardwareRecommendation;
  pendingHardwareRecommendation = null;
  return profile;
}

/**
 * Apply stored hardware-check AI provider preference and run first-launch check if needed.
 * (Story 23.0) Extracted to keep initializeAllServices within complexity limits.
 */
async function applyHardwareProfile(
  kgSettingsService: any,
  aiProviderManager: AIProviderManager
): Promise<void> {
  if (!kgSettingsService) {
    logger.debug('Settings service not available, skipping hardware profile');
    return;
  }

  // Read both settings in parallel (no data dependency between them)
  const [prefResult, hwProfileResult] = await Promise.all([
    kgSettingsService.getSetting('ai_provider_preference').catch(() => null),
    kgSettingsService.getSetting('ai_hardware_profile').catch(() => null),
  ]);

  // Phase 5.5: Apply stored provider preference
  if (prefResult?.success && prefResult.data) {
    const pref = prefResult.data as string;
    if (pref === 'ollama' || pref === 'auto' || pref === 'transformers') {
      try {
        await aiProviderManager.setActiveProvider(pref);
        logger.info(
          `AI provider preference applied from hardware profile: ${pref}`
        );
      } catch (error) {
        logger.debug('AI provider preference not applied (will use default)', {
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }
  }

  // Phase 5.6: First-launch hardware check (background, non-blocking)
  if (!hwProfileResult?.data) {
    if (hardwareCheckInProgress) {
      logger.debug('Hardware check already in progress, skipping');
      return;
    }
    hardwareCheckInProgress = true;

    import('../services/ai/HardwareCompatibilityService')
      .then(async ({ HardwareCompatibilityService }) => {
        const hwService = new HardwareCompatibilityService({
          getGpuInfoFn: () => app.getGPUInfo('complete'),
        });
        const profile = await hwService.assessCompatibility();

        const providerPref: 'auto' | 'ollama' | 'transformers' =
          profile.verdict === 'ollama-recommended' ? 'ollama' : 'auto';

        try {
          await kgSettingsService.setSetting({
            key: 'ai_hardware_profile',
            value: JSON.stringify(profile),
            category: 'ai',
          });
          await kgSettingsService.setSetting({
            key: 'ai_provider_preference',
            value: providerPref,
            category: 'ai',
          });
        } catch (persistError) {
          logger.error('Failed to persist hardware profile on first launch', {
            error:
              persistError instanceof Error
                ? persistError.message
                : String(persistError),
          });
          // Continue — profile was detected, notification can still be sent
        }

        try {
          await aiProviderManager.setActiveProvider(providerPref);
        } catch (providerError) {
          logger.warn(
            'Failed to apply AI provider preference from hardware check',
            {
              preference: providerPref,
              error:
                providerError instanceof Error
                  ? providerError.message
                  : String(providerError),
            }
          );
        }

        if (profile.verdict === 'ollama-recommended') {
          // Try to send immediately; if no window yet, store for polling (P-3 fix)
          const { BrowserWindow } = await import('electron');
          const win = BrowserWindow.getAllWindows()[0];
          if (win && !win.isDestroyed()) {
            win.webContents.send('ai:hardware-recommendation', profile);
          } else {
            pendingHardwareRecommendation = profile;
          }
        }

        logger.info('First-launch hardware check complete', {
          verdict: profile.verdict,
          ram_gb: profile.total_ram_gb,
        });
      })
      .catch((error) => {
        logger.error('First-launch hardware detection failed (non-fatal)', {
          error: error instanceof Error ? error.message : String(error),
        });
      })
      .finally(() => {
        hardwareCheckInProgress = false;
      });
  }
}

// Service instances
let services: Services | null = null;
/**
 * Strongly-typed composition-root output. Populated alongside `services` so
 * callers migrating off the legacy bag (Epic A3) can read the canonical
 * `ElectronServices` tree directly.
 */
let electronServices: ElectronServices | null = null;
let initializationComplete = false;
/** Stored promise so concurrent callers await the same work — no spin-wait needed. */
let initializationPromise: Promise<Services> | null = null;
/** Stored registry instance so shutdown() can delegate to it. */
let activeRegistry: CoreServiceRegistry | null = null;

/**
 * Check if services are already initialized or initializing.
 * Returns services if already available, or awaits the in-flight promise.
 */
async function checkInitializationStatus(): Promise<Services | null> {
  if (initializationPromise) {
    logger.info('KG services are already initializing, waiting...');
    return initializationPromise;
  }

  if (initializationComplete && services) {
    logger.info('KG services already initialized');
    return services;
  }

  return null;
}

/**
 * Handle initialization failure
 */
function handleInitializationFailure(error: unknown): never {
  logError('Failed to initialize KG services:', error);
  showErrorDialog(
    'Service Initialization Failed',
    'Failed to initialize Knowledge Graph services. The application will now exit.'
  );
  app.quit();
  throw error;
}

/**
 * Log successful initialization completion
 */
function logInitializationSuccess(): void {
  initializationComplete = true;
  logger.info(
    'Knowledge Graph services initialized successfully - TRUE KG-first architecture active'
  );
  logger.info('Legacy services are null - only KG services are active');
}

/**
 * Inject EntityEmbeddingService into EntityService after initialization
 */
function injectEntityEmbeddingService(
  kgEntityService: EntityService,
  entityEmbeddingService: EntityEmbeddingService
): void {
  if (
    typeof (kgEntityService as any).setEntityEmbeddingService === 'function'
  ) {
    (kgEntityService as any).setEntityEmbeddingService(entityEmbeddingService);
  } else {
    // Fallback for EntityServiceFacade (doesn't have setter yet)
    (kgEntityService as any).entityEmbeddingService = entityEmbeddingService;
    logger.info(
      'EntityEmbeddingService injected into EntityService (fallback mode)'
    );
  }
}

/**
 * Initialize all services in proper order
 */
async function initializeAllServices(): Promise<Services> {
  logger.info('Starting Knowledge Graph service initialization...');

  // Phase 1: AI config
  initializeAIConfig();
  logger.info('AI configuration initialized');

  // Phase 2-4: Shared services via CoreServiceRegistry
  // skipSharedWorkflows=true: ElectronAdapter builds its own workflow instances
  // with AI dependencies wired in — building shared ones would be wasted work.
  // Reuse InitializationManager's DB to avoid double initialization.
  const initManager = InitializationManager.getInstance();
  const existingDb = initManager.getDatabase();
  const registry = new CoreServiceRegistry();
  activeRegistry = registry;
  const shared = await registry.bootstrap({
    dbPath: paths.dbPath,
    db: existingDb ?? undefined,
    skipSharedWorkflows: true,
  });

  // Phase 5-7: Electron-specific services via ElectronAdapter
  const adapter = new ElectronAdapter();
  const electron = await adapter.bootstrap(shared, {
    notesPath: paths.notesPath,
  });

  // Phase 4.5: Inject EntityEmbeddingService (after intelligence init)
  injectEntityEmbeddingService(
    electron.kgCore.entityService,
    electron.intelligence.entityEmbeddingService
  );

  // Phase 5.5/5.6: Hardware compatibility check (Story 23.0)
  await applyHardwareProfile(
    electron.userSettings.settingsService,
    electron.intelligence.aiProviderManager
  );

  // Phase 7.7: Wire activity registry into workflow services (Story 15.3)
  // Note: gmailScanService wired inside GmailPlugin.onLoad() (Story 34.2)
  (electron.csvImport.bulkImportService as any).setActivityRegistry(
    electron.activityRegistryService
  );
  (electron.workflows.deduplicationService as any).setActivityRegistry(
    electron.activityRegistryService
  );
  (electron.intelligence.intelligenceService as any).setActivityRegistry(
    electron.activityRegistryService
  );

  // Phase 7.8: Wire NoteFileService into ContactWorkflowService
  (electron.workflows.contactWorkflowService as any).setNoteFileService(
    electron.noteFileService
  );

  // Check for user-configured notes path override
  const storedNotesPath =
    await electron.userSettings.settingsService?.getSetting(
      'storage.notesPath'
    );
  if (storedNotesPath?.success && storedNotesPath.data) {
    const customNotesPath = storedNotesPath.data as string;
    (electron.noteFileService as any).updateNotesDir(customNotesPath);
    logger.info('NoteFileService path overridden from settings', {
      notesDir: customNotesPath,
    });
  }

  // Capture typed container for callers migrating off the legacy bag (Epic A3).
  electronServices = electron;

  // Phase 8: Map to legacy Services bag for handler compatibility
  return toLegacyServices(electron);
}

/**
 * Initialize ONLY the 7 core Knowledge Graph services
 */
export async function initializeServices(): Promise<Services> {
  const existingServices = await checkInitializationStatus();
  if (existingServices) {
    return existingServices;
  }

  initializationPromise = initializeAllServices().then(
    (result) => {
      services = result;
      logInitializationSuccess();
      initializationPromise = null;
      return result;
    },
    (error) => {
      initializationPromise = null;
      activeRegistry = null;
      handleInitializationFailure(error);
    }
  );

  return initializationPromise!;
}

/**
 * Get initialized services
 */
export function getServices(): Services | null {
  if (!initializationComplete || !services) {
    logger.warn('Attempted to get services before KG initialization');
    return null;
  }
  return services;
}

/**
 * Get the strongly-typed ElectronServices tree (Epic A3 migration accessor).
 *
 * Prefer this over {@link getServices} for new code. Once all callers migrate
 * (Epic A3d/e), `getServices` and `toLegacyServices` will be removed.
 */
export function getElectronServices(): ElectronServices | null {
  if (!initializationComplete || !electronServices) {
    logger.warn('Attempted to get electron services before KG initialization');
    return null;
  }
  return electronServices;
}

/**
 * Shutdown AI Process Manager
 */
async function shutdownAIProcessManager(services: Services): Promise<void> {
  if (
    services.aiProcessManager &&
    typeof services.aiProcessManager.shutdown === 'function'
  ) {
    await services.aiProcessManager.shutdown();
    logger.info('AI Process Manager shutdown complete');
  }
}

/**
 * Shutdown integration services (PostHog, Opik)
 */
async function shutdownIntegrationServices(services: Services): Promise<void> {
  if (
    services.autoSyncScheduler &&
    typeof services.autoSyncScheduler.stop === 'function'
  ) {
    services.autoSyncScheduler.stop();
  }
  if (
    services.postHogAnalyticsService &&
    typeof services.postHogAnalyticsService.stop === 'function'
  ) {
    services.postHogAnalyticsService.stop();
  }
  if (
    services.opikService &&
    typeof services.opikService.flush === 'function'
  ) {
    await services.opikService.flush();
  }
  if (services.pluginRegistry) {
    await services.pluginRegistry.unloadAll();
  }
}

/**
 * Shutdown Knowledge Graph services in reverse dependency order
 */
async function shutdownKgServices(services: Services): Promise<void> {
  // AIWorkflowService depends on Entity, Relationship, Search, Intelligence
  if (services.kgWorkflowService) {
    await services.kgWorkflowService.shutdown();
  }

  // IntelligenceService depends on Entity, Relationship, Search
  if (services.kgIntelligenceService) {
    await services.kgIntelligenceService.shutdown();
  }

  // UserService depends on Entity, Settings
  if (services.kgUserService) {
    await services.kgUserService.shutdown();
  }

  // SettingsService depends on Entity
  if (services.kgSettingsService) {
    await services.kgSettingsService.shutdown();
  }

  // SearchService depends on DB
  if (services.kgSearchService) {
    await services.kgSearchService.shutdown();
  }

  // RelationshipService depends on DB
  if (services.kgRelationshipService) {
    await services.kgRelationshipService.shutdown();
  }

  // EntityService depends on DB
  if (services.kgEntityService) {
    await services.kgEntityService.shutdown();
  }
}

/**
 * Shutdown database and clear service state
 */
async function shutdownDatabase(services: Services): Promise<void> {
  if (services.db && typeof (services.db as any).close === 'function') {
    await (services.db as any).close();
  }
}

/**
 * Shutdown all KG services
 */
export async function shutdownServices(): Promise<void> {
  if (!services) {
    logger.info('No KG services to shutdown');
    return;
  }

  logger.info('Shutting down Knowledge Graph services...');

  try {
    // Phase 0: Shutdown AI Process Manager first (independent worker process)
    await shutdownAIProcessManager(services);

    // Phase 0.5: MacContactsBridge shutdown is handled by AppleContactsPlugin.onUnload() (Story 36.1)

    // Phase 1: Shutdown integration services (depend on KG services)
    await shutdownIntegrationServices(services);

    // Phase 2: Shutdown KG services in reverse dependency order
    await shutdownKgServices(services);

    // Phase 3: Shutdown database via registry (closes DB + clears registry state)
    if (activeRegistry) {
      await activeRegistry.shutdown();
      activeRegistry = null;
    } else {
      await shutdownDatabase(services);
    }

    // Phase 4: Clear state
    services = null;
    electronServices = null;
    initializationComplete = false;

    logger.info('Knowledge Graph services shutdown complete');
  } catch (error) {
    logError('Error during KG service shutdown:', error);
  }
}

/**
 * Get service manager status
 */
export function getServiceManagerStatus(): {
  initialized: boolean;
  services: string[];
} {
  return {
    initialized: initializationComplete,
    services: services
      ? Object.keys(services).filter(
          (key) => services![key as keyof Services] !== null
        )
      : [],
  };
}

// Re-export for backward compatibility
export const serviceManager = {
  initializeServices,
  getServices,
  shutdownServices,
  getServiceManagerStatus,
};
