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
import { MainDatabaseService } from '../main/db/MainDatabaseService';
import { paths } from './appSetup';

// Import only types needed for serviceManager
import type { EntityService } from '../services/kg/EntityService.types';
import { EntityEmbeddingService } from '../services/kg/EntityEmbeddingService';
import { initializeAIConfig } from '../config/ai.config';
import { ActivityRegistryService } from '../services/kg/orchestration/ActivityRegistryService';
import { NoteFileService } from '../services/kg/NoteFileService';

// Import phase initialization functions from extracted module
import {
  initializeDatabaseAndSupport,
  initializeCoreKgServices,
  initializeIntelligenceServices,
  initializeWorkflowServices,
  initializeCSVImportServices,
  initializeUserServices,
  initializeIntegrationServices,
  createServicesObject,
} from './serviceInitialization';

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
let isInitializing = false;
let initializationComplete = false;

/**
 * Check if services are already initialized or initializing
 * Returns services if already available, null otherwise
 */
async function checkInitializationStatus(): Promise<Services | null> {
  if (isInitializing) {
    logger.info('KG services are already initializing, waiting...');
    while (isInitializing) {
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    return services!;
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
 * Initialize AI configuration and database
 */
async function initializeAIConfigAndDatabase(): Promise<MainDatabaseService> {
  initializeAIConfig();
  logger.info('AI configuration initialized');

  const db = new MainDatabaseService(paths.dbPath);
  await db.initialize();
  logger.info('Database initialized', { path: paths.dbPath });

  return db;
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

  // Phase 1: AI config and database
  const db = await initializeAIConfigAndDatabase();

  // Phase 2: Supporting services
  const {
    transactionManager,
    validationService,
    htmlParserService,
    structuredOutputValidator,
  } = await initializeDatabaseAndSupport(db);

  // Phase 3: Core KG services
  const { kgEntityService, kgRelationshipService, kgSearchService } =
    await initializeCoreKgServices(db, transactionManager);

  // Phase 4: Intelligence services
  const {
    entityEmbeddingService,
    kgIntelligenceService,
    repositoryManager,
    aiProcessManager,
    aiProviderManager,
  } = await initializeIntelligenceServices(db, {
    kgEntityService,
    kgRelationshipService,
    kgSearchService,
    htmlParserService,
    structuredOutputValidator,
  });

  // Phase 4.5: Inject EntityEmbeddingService into EntityService (after initialization)
  injectEntityEmbeddingService(kgEntityService, entityEmbeddingService);

  // Phase 5: User services
  const { kgSettingsService, kgUserService } = await initializeUserServices(
    db,
    kgEntityService,
    transactionManager
  );

  // Phase 5.5/5.6: Hardware compatibility check (Story 23.0)
  await applyHardwareProfile(kgSettingsService, aiProviderManager);

  // Phase 6: Integration services
  const {
    gmailService,
    gmailScanService,
    linkedinService,
    opikService,
    postHogService,
    appleSyncService,
    macContactsChangeService,
    writeBackQueueService,
    conflictDetectionService,
    navigationTrackingService,
    networkStatusService,
    offlineQueueService,
  } = await initializeIntegrationServices(db, {
    kgEntityService,
    kgRelationshipService,
    kgSearchService,
    kgSettingsService,
    transactionManager,
  });

  // Phase 7: Workflow services (after opikService)
  const {
    kgWorkflowService,
    kgEntityMergeService,
    kgContactWorkflowService,
    kgContactRelationService,
    kgDuplicateReviewService,
    contactHydrationService,
    deduplicationService,
  } = await initializeWorkflowServices(db, {
    kgEntityService,
    kgRelationshipService,
    kgSearchService,
    kgIntelligenceService,
    transactionManager,
    validationService,
    opikService,
  });

  // Phase 7.5: CSV Import services
  const {
    csvParserService,
    columnMappingService,
    duplicateDetectionService,
    bulkImportService,
  } = await initializeCSVImportServices(db, {
    repositoryManager,
    kgEntityService,
    kgRelationshipService,
    kgSearchService,
    validationService,
    transactionManager,
  });

  // Phase 7.7: Activity Registry (Story 15.1)
  const activityRegistryService = new ActivityRegistryService({ db: db.db });

  // Story 15.3: Wire activity registry into all workflow services
  gmailScanService.setActivityRegistry(activityRegistryService);
  bulkImportService.setActivityRegistry(activityRegistryService);
  deduplicationService.setActivityRegistry(activityRegistryService);
  kgIntelligenceService.setActivityRegistry(activityRegistryService);

  // Phase 7.8: Note File Service (Story 17.1) — notes stored as .md files on disk
  const noteFileService = new NoteFileService(paths.notesPath);
  logger.info('NoteFileService initialized', { notesDir: paths.notesPath });

  // Wire NoteFileService into ContactWorkflowService for atomic note operations
  kgContactWorkflowService.setNoteFileService(noteFileService);

  // Check for user-configured notes path override
  const storedNotesPath =
    await kgSettingsService?.getSetting('storage.notesPath');
  if (storedNotesPath?.success && storedNotesPath.data) {
    const customNotesPath = storedNotesPath.data as string;
    noteFileService.updateNotesDir(customNotesPath);
    logger.info('NoteFileService path overridden from settings', {
      notesDir: customNotesPath,
    });
  }

  // Phase 8: Create services object
  return createServicesObject(db, {
    kgEntityService,
    kgRelationshipService,
    kgSearchService,
    kgIntelligenceService,
    kgWorkflowService,
    kgEntityMergeService,
    kgContactWorkflowService,
    kgContactRelationService,
    kgDuplicateReviewService,
    contactHydrationService,
    kgSettingsService,
    kgUserService,
    gmailService,
    gmailScanService,
    linkedinService,
    opikService,
    postHogService,
    appleSyncService,
    macContactsChangeService,
    writeBackQueueService,
    conflictDetectionService,
    csvParserService,
    columnMappingService,
    duplicateDetectionService,
    bulkImportService,
    validationService,
    aiProcessManager,
    navigationTrackingService,
    networkStatusService,
    offlineQueueService,
    activityRegistryService,
    noteFileService,
  });
}

/**
 * Initialize ONLY the 7 core Knowledge Graph services
 */
export async function initializeServices(): Promise<Services> {
  const existingServices = await checkInitializationStatus();
  if (existingServices) {
    return existingServices;
  }

  isInitializing = true;

  try {
    services = await initializeAllServices();
    logInitializationSuccess();
    return services;
  } catch (error) {
    handleInitializationFailure(error);
  } finally {
    isInitializing = false;
  }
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
}

/**
 * Shutdown Knowledge Graph services in reverse dependency order
 */
async function shutdownKgServices(services: Services): Promise<void> {
  // WorkflowService depends on Entity, Relationship, Search, Intelligence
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

    // Phase 0.5: Shutdown MacContactsBridge helper process
    try {
      const { MacContactsBridge } =
        await import('./services/MacContactsBridge');
      await MacContactsBridge.getInstance().disable();
    } catch {
      // Ignore - bridge may not have been initialized
    }

    // Phase 1: Shutdown integration services (depend on KG services)
    await shutdownIntegrationServices(services);

    // Phase 2: Shutdown KG services in reverse dependency order
    await shutdownKgServices(services);

    // Phase 3: Shutdown database
    await shutdownDatabase(services);

    // Phase 4: Clear state
    services = null;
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
