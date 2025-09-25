/**
 * IPC Handlers index file
 * Consolidates and registers all IPC handlers from individual modules
 */
// @ts-nocheck
/* eslint-disable max-lines */
import { IpcMain, BrowserWindow } from 'electron';
import { logger } from '../../utils/logger';
import { registerContactHandlers as _registerContactHandlers } from './contact';
import { registerUserHandlers } from './userHandlers';
import { registerSystemHandlers } from './systemHandlers';
import { registerExportHandlers } from './exportHandlers';
import { registerSyncHandlers } from './syncHandlers';
import { registerReportingHandlers } from './reportingHandlers';
import { registerNoteHandlers } from './noteHandlers';
import { registerMigrationHandlers } from './migrationHandlers';
import { registerAIHandlers } from './aiHandlers';
// import { registerLinkedInScraperHandlers } from './LinkedInScraperHandlers'; // Removed - service no longer available
import { registerPublicLinkedInHandlers } from './publicLinkedInHandlers';
import { registerKeychainHandlers } from './keychainHandlers';
import { registerCompanyServiceHandlers } from './companyServiceHandlers';
// import { registerKnowledgeGraphHandlers } from './knowledgeGraphHandlers'; // Removed - using unifiedKG handler
import { registerGmailHandlers } from './gmailHandlers';
import { registerAnalyticsHandlers } from './analyticsHandlers';
import { registerPostHogHandlers } from './postHogHandlers';
import { registerEnrichmentHandlers } from './enrichmentHandlers';
import {
  registerBiometricHandlers,
  initializeBiometricService,
} from './biometricHandlers';
import { registerPromptHandlers } from './promptHandlers';
import { registerPerformanceHandlers } from './performanceHandlers';
import { registerContactDeduplicationHandlers } from './contactDeduplicationHandlers';
import { registerCompanyAutocompleteHandlers } from './companyAutocompleteHandlers';
import { registerOpikHandlers } from './opikHandlers';
// import registerContactCreationMonitoringHandlers from './contactCreationMonitoringHandlers'; // Removed - replaced with privacy-compliant analytics
import HandlerRegistry from './HandlerRegistry';
import { registerContactWorkflowHandlers } from './contactWorkflowHandlers';
import { registerStreamlinedContactHandlers } from './streamlinedContactHandlers';
import { Services } from '../../types/services';
import { registerIntelligenceHandlers as registerContactIntelligenceHandlers } from './contact/intelligence';
import { registerContactsNativeHandlers } from './contactsNativeHandlers';
import { registerUnifiedKGHandler } from './unifiedKGHandler';
// Import Knowledge Graph handlers
import { registerEntityHandlers } from './kg/entityHandlers';
import { registerRelationHandlers } from './kg/relationHandlers';
import { registerSearchHandlers } from './kg/searchHandlers';
import { registerWorkflowHandlers } from './kg/workflowHandlers';
import { registerSettingsHandlers } from './kg/settingsHandlers';
import { registerUserHandlers as registerKGUserHandlers } from './kg/userHandlers';
import { registerIntelligenceHandlers } from './kg/intelligenceHandlers';
import { UnifiedHandlerFactory as HandlerFactory } from './UnifiedHandlerFactory';
import { registerSecurityHandlers } from './securityHandlers';
import {
  initializeCompanyIntelligenceHandlers,
  cleanupCompanyIntelligenceHandlers,
} from './companyIntelligenceHandlers';

// Import the HandlerDependencyValidator for retryable handler registration
import {
  HandlerDependencyValidator,
  HandlerRegistration as RetryableHandlerRegistration,
} from './HandlerDependencyValidator';

// Define types for handler registration
interface HandlerRegistration {
  name: string;
  register: () => any | Promise<any>; // Support both sync and async handlers
  requires: string[];
  retryable?: boolean; // Whether this handler should retry if services aren't available
}

/**
 * Register all IPC handlers for the application
 * @param {Electron.IpcMain} ipcMain - The Electron IPC main instance
 * @param {Object} services - Object containing all initialized services
 * @param {BrowserWindow} mainWindow - The main application window
 * @returns {Promise<boolean>} True if all handlers registered successfully
 */
// eslint-disable-next-line max-lines-per-function, complexity
export async function registerAllHandlers(
  ipcMain: IpcMain,
  services: Services,
  mainWindow: BrowserWindow
): Promise<boolean> {
  const registeredHandlers = new Set<string>();

  try {
    // Validate required parameters
    if (!ipcMain) {
      throw new Error('ipcMain instance is required');
    }
    if (!services) {
      throw new Error('Services object is required');
    }
    if (!mainWindow) {
      throw new Error('Main window reference is required');
    }

    // Log available services for debugging
    logger.info(
      'Available services for handler registration: ' +
        Object.keys(services).join(', ')
    );

    // Register handlers in dependency order
    const handlerRegistrations: HandlerRegistration[] = [
      {
        name: 'security',
        register: () => {
          logger.info('Registering security handlers');
          registerSecurityHandlers(ipcMain);
          return ['app:lock', 'app:unlock', 'app:security-status', 'app:is-locked',
                  'app:configure-security', 'secure:store', 'secure:retrieve',
                  'secure:delete', 'security:get-csp-nonce', 'security:validate-migration'];
        },
        requires: [], // Security is standalone
      },
      {
        name: 'system',
        register: () => registerSystemHandlers(ipcMain, services),
        requires: ['settingsService', 'db'],
      },
      {
        name: 'unifiedKG',
        register: () => {
          logger.info('Registering unified Knowledge Graph handler');
          const kgEvents = registerUnifiedKGHandler(ipcMain, services);
          logger.info('Unified KG handler registered successfully', {
            events: kgEvents,
          });
          return kgEvents;
        },
        requires: ['contactService', 'knowledgeGraphService'],
      },
      {
        name: 'user',
        register: () =>
          services.userService && registerUserHandlers(ipcMain, services),
        requires: ['userService'],
      },
      {
        name: 'contact',
        register: async () => {
          if (!services.contactService) {
            logger.error(
              'Contact service not available during handler registration'
            );
            return [];
          }
          logger.info('Registering contact handlers through HandlerRegistry', {
            contactServiceAvailable: !!services.contactService,
          });

          // Note: Fallback handlers removed - using retry mechanism instead

          // Use the unified HandlerRegistry system
          const registryResult = await HandlerRegistry.registerAll(
            ipcMain,
            services,
            {
              contact: true,
              // Disable other services to avoid conflicts during contact registration
              user: false,
              ai: false,
              linkedInScraper: false,
              companyTracking: false,
              contactEnhancement: false,
              contactIntelligence: false,
            }
          );

          const contactHandlers = registryResult.entities
            .filter((entity) => entity.entityName === 'Contact')
            .flatMap((entity) => entity.registeredEvents);

          logger.info('Contact handlers registered through HandlerRegistry', {
            handlers: contactHandlers,
            totalHandlers: registryResult.totalHandlers,
          });

          return contactHandlers;
        },
        requires: ['contactService'],
      },
      {
        name: 'streamlinedContact',
        register: () => {
          if (
            !services.contactService ||
            !services.companyService ||
            !services.knowledgeGraphService
          ) {
            logger.warn(
              'Required services not available for streamlined contact handlers',
              {
                hasContactService: !!services.contactService,
                hasCompanyService: !!services.companyService,
                hasKnowledgeGraphService: !!services.knowledgeGraphService,
                hasDeduplicationService: !!services.contactDeduplicationService,
              }
            );
            // Still register handlers even if deduplication is missing - we have fallbacks
            if (
              !services.contactService ||
              !services.companyService ||
              !services.knowledgeGraphService
            ) {
              return [];
            }
          }
          logger.info('Registering streamlined contact handlers');
          const events = registerStreamlinedContactHandlers();
          logger.info('Streamlined contact handlers registered', { events });
          return events;
        },
        requires: ['contactService', 'companyService', 'knowledgeGraphService'],
      },
      {
        name: 'contactIntelligence',
        register: () => {
          logger.info('Registering contact intelligence handlers', {
            hasContactService: !!services.contactService,
            hasContactIntelligenceService:
              !!services.contactIntelligenceService,
          });

          // Always register the handlers - they will provide fallbacks if the service isn't available
          const events = registerContactIntelligenceHandlers(
            ipcMain,
            services as any
          );

          // Also register fallback intelligence handlers if ContactIntelligenceService isn't available
          if (!services.contactIntelligenceService) {
            logger.warn(
              'ContactIntelligenceService not available, registering fallback handlers'
            );

            // Fallback findDuplicates handler
            try {
              const fallbackFindDuplicates = HandlerFactory.createCustomHandler(
                ipcMain,
                'intelligence:findDuplicates',
                async (contactId?: string) => {
                  logger.info(
                    'Using fallback duplicate detection (ContactIntelligenceService not available)'
                  );

                  if (!services.contactService) {
                    throw new Error('Contact service not available');
                  }

                  // Simple fallback: no duplicates found
                  return {
                    success: true,
                    data: [],
                    message:
                      'Duplicate detection service not available - enhanced features will be available after initialization',
                  };
                },
                {
                  context: 'Contact Intelligence (Fallback)',
                  operation: 'Find Duplicates',
                }
              );
              events.push(fallbackFindDuplicates);

              // Fallback mergeDuplicates handler
              const fallbackMergeDuplicates =
                HandlerFactory.createCustomHandler(
                  ipcMain,
                  'intelligence:mergeDuplicates',
                  async (duplicateId: string) => {
                    logger.info(
                      'Using fallback merge duplicates (ContactIntelligenceService not available)'
                    );
                    throw new Error(
                      'Merge duplicates service not available - enhanced features will be available after initialization'
                    );
                  },
                  {
                    context: 'Contact Intelligence (Fallback)',
                    operation: 'Merge Duplicates',
                  }
                );
              events.push(fallbackMergeDuplicates);

              logger.info('Fallback intelligence handlers registered', {
                events: [
                  'intelligence:findDuplicates',
                  'intelligence:mergeDuplicates',
                ],
              });
            } catch (error) {
              logger.error(
                'Failed to register fallback intelligence handlers',
                { error }
              );
            }
          }

          logger.info('Contact intelligence handlers registered', { events });
          return events;
        },
        requires: [], // No hard requirements - we provide fallbacks
      },
      {
        name: 'note',
        register: () =>
          services.contactService && registerNoteHandlers(ipcMain, services),
        requires: ['contactService'],
      },
      {
        name: 'export',
        register: () =>
          services.contactService &&
          registerExportHandlers(ipcMain, services, mainWindow),
        requires: ['contactService'],
      },
      {
        name: 'sync',
        register: () =>
          services.syncService && registerSyncHandlers(ipcMain, services),
        requires: ['syncService'],
        retryable: true, // Background service - should retry
      },
      {
        name: 'reporting',
        register: () =>
          services.reportingService &&
          registerReportingHandlers(ipcMain, services as any),
        requires: ['reportingService'],
      },
      {
        name: 'migration',
        register: () => registerMigrationHandlers(ipcMain, services),
        requires: ['db'],
      },
      {
        name: 'ai',
        register: () =>
          services.aiService &&
          services.transformersService &&
          registerAIHandlers(ipcMain),
        requires: ['aiService', 'transformersService'],
        retryable: true, // Background services - should retry
      },
      // {
      //   name: 'linkedin',
      //   register: () => registerLinkedInScraperHandlers(ipcMain, services),
      //   requires: [],
      // }, // Removed - linkedInScraperService no longer available
      {
        name: 'publicLinkedIn',
        register: () =>
          services.publicLinkedInScraperService &&
          registerPublicLinkedInHandlers(),
        requires: ['publicLinkedInScraperService'],
        retryable: true, // Background service - should retry
      },
      {
        name: 'keychain',
        register: () => registerKeychainHandlers(ipcMain),
        requires: [],
      },
      {
        name: 'companyService',
        register: () => {
          if (!services.companyService || !services.db) {
            logger.warn(
              'Company service or database not available for company service handlers',
              {
                hasCompanyService: !!services.companyService,
                hasDb: !!services.db,
              }
            );
            return [];
          }
          logger.info(
            'Registering company service handlers with DI-managed service'
          );
          try {
            const companyEvents = registerCompanyServiceHandlers(
              ipcMain,
              services.db,
              services.companyService
            );
            logger.info('Company service handlers registered successfully', {
              events: companyEvents,
              eventCount: companyEvents.length,
            });
            return companyEvents;
          } catch (error) {
            logger.error('Failed to register company service handlers', {
              error,
            });
            return [];
          }
        },
        requires: ['companyService', 'db'],
      },
      // Removed knowledgeGraph handler - using unifiedKG handler instead to avoid duplicates
      {
        name: 'gmail',
        register: () => {
          logger.info('Attempting to register Gmail handlers', {
            gmailServiceExists: !!services.gmailService,
            gmailServiceType: typeof services.gmailService,
            gmailServiceConstructor: services.gmailService?.constructor?.name,
            gmailServiceValue: services.gmailService,
            allServiceKeys: Object.keys(services).filter(
              (key) => services[key as keyof Services] !== null
            ),
            servicesObjectKeys: Object.keys(services),
            gmailServiceKey: 'gmailService' in services ? 'present' : 'missing',
          });

          if (!services.gmailService) {
            logger.error(
              'Gmail service not available during handler registration. Gmail handlers will NOT be registered.',
              {
                servicesAvailable: Object.keys(services).filter(
                  (key) => services[key as keyof Services] !== null
                ),
                gmailServiceValue: services.gmailService,
                gmailServiceUndefined: services.gmailService === undefined,
                gmailServiceNull: services.gmailService === null,
              }
            );
            return [];
          }

          logger.info(
            'Gmail service is available, proceeding with handler registration'
          );
          const handlers = registerGmailHandlers(ipcMain, services);
          logger.info('Gmail handlers registration completed', {
            registeredHandlers: handlers,
            handlerCount: handlers.length,
          });
          return handlers;
        },
        requires: ['gmailService'],
      },
      {
        name: 'analytics',
        register: () => {
          logger.info('Registering Analytics handlers');
          const analyticsEvents = registerAnalyticsHandlers(ipcMain);
          logger.info('Analytics handlers registered', {
            events: analyticsEvents,
          });
          return analyticsEvents;
        },
        requires: [], // Analytics is optional - can work without other services
      },
      {
        name: 'posthog',
        register: () => {
          if (!services.postHogAnalyticsService) {
            logger.warn(
              'PostHog analytics service not available during handler registration'
            );
            return [];
          }
          logger.info('Registering PostHog handlers');
          const postHogEvents = registerPostHogHandlers(ipcMain);
          logger.info('PostHog handlers registered successfully', {
            events: postHogEvents,
          });
          return postHogEvents;
        },
        requires: ['postHogAnalyticsService'],
      },
      {
        name: 'enrichment',
        register: () => {
          if (!services.contactEnhancementService || !services.db) {
            logger.warn(
              'Enrichment service or database not available during handler registration'
            );
            return [];
          }
          logger.info('Registering enrichment handlers');
          const handlers = registerEnrichmentHandlers(ipcMain);
          logger.info('Enrichment handlers registered', { handlers });
          return handlers;
        },
        requires: ['contactEnhancementService', 'db'],
      },
      {
        name: 'biometric',
        register: () => {
          if (!services.db) {
            logger.warn('Database not available for biometric authentication');
            return [];
          }
          logger.info(
            'Initializing and registering biometric authentication handlers'
          );
          try {
            // Initialize the biometric service with the database
            initializeBiometricService(services.db);

            // Register the handlers
            const biometricEvents = registerBiometricHandlers(ipcMain);

            logger.info('Biometric authentication handlers registered', {
              events: biometricEvents,
            });
            return biometricEvents;
          } catch (error) {
            logger.error(
              'Failed to register biometric authentication handlers',
              { error }
            );
            return [];
          }
        },
        requires: ['db'],
      },
      {
        name: 'prompts',
        register: () => {
          if (!services.promptManager) {
            logger.warn(
              'PromptManager not available during handler registration'
            );
            return [];
          }
          logger.info('Registering prompt handlers');
          const handlers = registerPromptHandlers(ipcMain, services);
          logger.info('Prompt handlers registered', { handlers });
          return handlers;
        },
        requires: ['promptManager'],
      },
      {
        name: 'performance',
        register: () => {
          if (!services.performanceMonitoringService) {
            logger.warn(
              'Performance monitoring service not available during handler registration'
            );
            return [];
          }
          logger.info('Registering performance monitoring handlers');
          const performanceEvents = registerPerformanceHandlers(ipcMain);
          logger.info('Performance monitoring handlers registered', {
            events: performanceEvents,
          });
          return performanceEvents;
        },
        requires: ['performanceMonitoringService'],
      },
      {
        name: 'contactDeduplication',
        register: async () => {
          logger.info('🔍 DEDUPLICATION: Attempting to register handlers...', {
            hasPromptManager: !!services.promptManager,
            hasAiService: !!services.aiService,
            hasContactService: !!services.contactService,
            hasContactDeduplicationService:
              !!services.contactDeduplicationService,
            hasContactVectorDeduplicationService:
              !!services.contactVectorDeduplicationService,
          });

          if (
            !services.promptManager ||
            !services.aiService ||
            !services.contactService ||
            !services.contactDeduplicationService
          ) {
            logger.warn(
              '🔍 DEDUPLICATION: Required services not available for contact deduplication handlers',
              {
                promptManager: !!services.promptManager,
                aiService: !!services.aiService,
                contactService: !!services.contactService,
                contactDeduplicationService:
                  !!services.contactDeduplicationService,
                contactVectorDeduplicationService:
                  !!services.contactVectorDeduplicationService,
                embeddingsService: !!services.embeddingsService,
                vectorStoreService: !!services.vectorStoreService,
              }
            );
            return [];
          }

          logger.info(
            '🔍 DEDUPLICATION: All services available, registering handlers...'
          );

          try {
            const deduplicationEvents =
              await registerContactDeduplicationHandlers(ipcMain, {
                promptManager: services.promptManager,
                aiService: services.aiService as any,
                contactService: services.contactService as any,
                embeddingsService: services.embeddingsService,
                vectorStoreService: services.vectorStoreService,
                contactDeduplicationService:
                  services.contactDeduplicationService,
                contactVectorDeduplicationService:
                  services.contactVectorDeduplicationService,
              });
            logger.info('🔍 DEDUPLICATION: Handlers registered successfully', {
              events: deduplicationEvents,
            });
            return deduplicationEvents;
          } catch (error) {
            logger.error('🔍 DEDUPLICATION: Error registering handlers', {
              error: error instanceof Error ? error.message : 'Unknown error',
              stack: error instanceof Error ? error.stack : undefined,
            });
            return [];
          }
        },
        requires: [
          'promptManager',
          'aiService',
          'contactService',
          'contactDeduplicationService',
        ],
        retryable: true, // Background services - should retry
      },
      {
        name: 'companyAutocomplete',
        register: () => {
          if (!services.companyService) {
            logger.warn(
              'Company service not available for company autocomplete handlers'
            );
            return [];
          }
          logger.info('Registering company autocomplete handlers');
          const companyEvents = registerCompanyAutocompleteHandlers(
            ipcMain,
            services.companyService
          );
          logger.info('Company autocomplete handlers registered', {
            events: companyEvents,
          });
          return companyEvents;
        },
        requires: ['companyService'],
      },
      {
        name: 'opik',
        register: () => {
          if (!services.opikService) {
            logger.warn(
              'Opik service not available during handler registration'
            );
            return [];
          }
          logger.info('Registering Opik handlers');
          const opikEvents = registerOpikHandlers(ipcMain);
          logger.info('Opik handlers registered successfully', {
            events: opikEvents,
          });
          return opikEvents;
        },
        requires: ['opikService'],
        retryable: true, // Background service - should retry
      },
      {
        name: 'contactMonitoring',
        register: () => {
          logger.info(
            'Contact monitoring handlers disabled - replaced with privacy-compliant analytics'
          );
          // Contact monitoring events disabled - replaced with privacy-compliant analytics
          const monitoringEvents = [];
          logger.info('Contact monitoring handlers disabled', {
            reason: 'Replaced with privacy-compliant analytics',
          });
          return monitoringEvents;
        },
        requires: [], // Contact monitoring doesn't require specific services as it handles the checks internally
      },
      {
        name: 'ContactsNative',
        requires: [],
        register: async () => registerContactsNativeHandlers(ipcMain),
      },
      {
        name: 'contactWorkflow',
        register: () => {
          if (!services.contactWorkflowOrchestrator) {
            logger.warn(
              'Contact workflow orchestrator not available during handler registration'
            );
            return [];
          }
          logger.info('Registering contact workflow handlers');
          const workflowEvents = registerContactWorkflowHandlers();
          logger.info('Contact workflow handlers registered successfully', {
            events: workflowEvents,
          });
          return workflowEvents;
        },
        requires: ['contactWorkflowOrchestrator'],
        retryable: true, // Background service - should retry
      },
      // ============================================
      // Knowledge Graph Handlers (7 handlers)
      // ============================================

      {
        name: 'kgEntity',
        register: () => {
          if (!services.kgEntityService) {
            logger.warn(
              'KG Entity service not available during handler registration'
            );
            return [];
          }
          logger.info('Registering KG Entity handlers');
          const events = registerEntityHandlers(ipcMain, services);
          logger.info('KG Entity handlers registered', { events });
          return events;
        },
        requires: ['kgEntityService'],
      },
      {
        name: 'kgRelation',
        register: () => {
          if (!services.kgRelationshipService) {
            logger.warn(
              'KG Relationship service not available during handler registration'
            );
            return [];
          }
          logger.info('Registering KG Relationship handlers');
          const events = registerRelationHandlers(ipcMain, services);
          logger.info('KG Relationship handlers registered', { events });
          return events;
        },
        requires: ['kgRelationshipService'],
      },
      {
        name: 'kgSearch',
        register: () => {
          if (!services.kgSearchService) {
            logger.warn(
              'KG Search service not available during handler registration'
            );
            return [];
          }
          logger.info('Registering KG Search handlers');
          const events = registerSearchHandlers(ipcMain, services);
          logger.info('KG Search handlers registered', { events });
          return events;
        },
        requires: ['kgSearchService'],
      },
      {
        name: 'kgWorkflow',
        register: () => {
          if (!services.kgWorkflowService) {
            logger.warn(
              'KG Workflow service not available during handler registration'
            );
            return [];
          }
          logger.info('Registering KG Workflow handlers');
          const events = registerWorkflowHandlers(ipcMain, services);
          logger.info('KG Workflow handlers registered', { events });
          return events;
        },
        requires: ['kgWorkflowService'],
      },
      {
        name: 'kgSettings',
        register: () => {
          if (!services.kgSettingsService) {
            logger.warn(
              'KG Settings service not available during handler registration'
            );
            return [];
          }
          logger.info('Registering KG Settings handlers');
          const events = registerSettingsHandlers(ipcMain, services);
          logger.info('KG Settings handlers registered', { events });
          return events;
        },
        requires: ['kgSettingsService'],
      },
      {
        name: 'kgUser',
        register: () => {
          if (!services.kgUserService) {
            logger.warn(
              'KG User service not available during handler registration'
            );
            return [];
          }
          logger.info('Registering KG User handlers');
          const events = registerKGUserHandlers(ipcMain, services);
          logger.info('KG User handlers registered', { events });
          return events;
        },
        requires: ['kgUserService'],
      },
      {
        name: 'kgIntelligence',
        register: () => {
          if (!services.kgIntelligenceService) {
            logger.warn(
              'KG Intelligence service not available during handler registration'
            );
            return [];
          }
          logger.info('Registering KG Intelligence handlers');
          const events = registerIntelligenceHandlers(ipcMain, services);
          logger.info('KG Intelligence handlers registered', { events });
          return events;
        },
        requires: ['kgIntelligenceService'],
      },

      {
        name: 'companyIntelligence',
        register: async () => {
          if (!services.db) {
            logger.warn(
              'Database service not available for company intelligence handlers'
            );
            return [];
          }

          logger.info('Initializing company intelligence handlers');
          try {
            // Initialize the company intelligence handlers
            await initializeCompanyIntelligenceHandlers(services.db);

            const companyIntelligenceEvents = [
              'company:enqueueBulkEnrichment',
              'company:enqueueCompanyExtraction',
              'company:enqueueDeduplicationScan',
              'company:getJobProgress',
              'company:getActiveJobs',
              'company:cancelJob',
            ];

            logger.info(
              'Company intelligence handlers initialized successfully',
              {
                events: companyIntelligenceEvents,
              }
            );

            return companyIntelligenceEvents;
          } catch (error) {
            logger.error('Failed to initialize company intelligence handlers', {
              error,
            });
            return [];
          }
        },
        requires: ['db'], // Only require database, other services are optional
      },
    ];

    // Initialize handler dependency validator for retry mechanism
    const handlerValidator = new HandlerDependencyValidator(services);

    // Register each handler group using the validator
    for (const registration of handlerRegistrations) {
      try {
        // Convert to RetryableHandlerRegistration format
        const retryableRegistration: RetryableHandlerRegistration = {
          name: registration.name,
          requires: registration.requires,
          register: registration.register,
          retryable: registration.retryable || false,
          maxRetries: 5, // Allow up to 5 retries for background services
          retryDelay: 2000, // 2 second delay between retries
        };

        const registeredEvents = await handlerValidator.validateAndRegister(
          retryableRegistration
        );

        if (Array.isArray(registeredEvents) && registeredEvents.length > 0) {
          registeredEvents.forEach((event) => registeredHandlers.add(event));
          logger.info(
            `Registered ${registration.name} handlers: ${registeredEvents.join(
              ', '
            )}`
          );
        }
      } catch (error: any) {
        logger.error(`Error registering ${registration.name} handlers:`, error);
        throw new Error(
          `Failed to register ${registration.name} handlers: ${error.message}`
        );
      }
    }

    // Start retry timer for pending handlers (background services)
    const retryTimer = handlerValidator.startRetryTimer(3000); // Check every 3 seconds

    // Stop retry timer after 30 seconds to avoid infinite retries
    setTimeout(() => {
      clearInterval(retryTimer);
      const report = handlerValidator.getValidationReport();
      if (report.pending.length > 0) {
        logger.warn('Some handlers could not be registered after retries', {
          pendingHandlers: report.pendingWithDeps,
        });
      }
    }, 30000);

    // Log all registered handlers for debugging
    logger.info(
      'All IPC handlers registered successfully. Total handlers: ' +
        registeredHandlers.size
    );
    logger.debug(
      'Registered IPC events: ' + Array.from(registeredHandlers).join(', ')
    );

    return true;
  } catch (error: any) {
    logger.error('Failed to register handlers:', error);

    // Clean up any registered handlers
    for (const eventName of registeredHandlers) {
      try {
        ipcMain.removeHandler(eventName);
        logger.info(`Removed handler for event: ${eventName}`);
      } catch (cleanupError: any) {
        logger.error(`Error removing handler for ${eventName}:`, cleanupError);
      }
    }

    throw error;
  }
}
