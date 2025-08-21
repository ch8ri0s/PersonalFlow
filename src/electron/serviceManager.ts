import { app } from 'electron';
import { join } from 'path';
import { logger, logError } from '../utils/logger';
import { sendProgressUpdate } from './appSetup';
import { showErrorDialog } from './windowManager';
import { Services } from '../types/services';
import { ensureDatabaseConsistency } from '../utils/ensureDatabaseConsistency';

// Statically import all core service classes
import DatabaseService from '../services/database';
import SettingsService from '../services/SettingsService';
import UserService from '../services/UserService';
import ContactService from '../services/ContactService';
import { EnhancedContactService } from '../services/EnhancedContactService';
import KnowledgeGraphService from '../services/KnowledgeGraphService';
import AIService from '../services/AIService';
import SyncService from '../services/SyncService';
import { EnhancedLinkedInScraperService } from '../services/linkedin/EnhancedLinkedInScraperService';
import { PublicLinkedInScraperService } from '../services/linkedin/PublicLinkedInScraperService';
import PaymentService from '../services/PaymentService';
import ReportingService from '../services/ReportingService';
import TransformersService from '../services/TransformersService';
// @ts-ignore
import AgentManager from '../services/agents/AgentManager';
import LinkedInService from '../services/linkedin/LinkedInService';
import { GmailService } from '../services/GmailService';
import { AnalyticsService } from '../services/AnalyticsService';
import BiometricAuthenticationService from '../services/BiometricAuthenticationService';
import { OpikService } from '../services/OpikService';
import { PostHogAnalyticsService } from '../services/PostHogAnalyticsService';
import { PerformanceMonitoringService } from '../services/PerformanceMonitoringService';
import { CompanyService } from '../services/company/CompanyService';
import { ContactCreationMonitoringService } from '../services/monitoring/ContactCreationMonitoringService';
import { ContactWorkflowOrchestrator } from '../services/contact/ContactWorkflowOrchestrator';
import { ContactVectorDeduplicationService } from '../services/contact/ContactVectorDeduplicationService';
import { SecureStorageService } from '../services/SecureStorageService';
import { ReminderService } from '../services/ReminderService';

// Global references to service instances
const services: Services = {
  db: null,
  settingsService: null,
  userService: null,
  contactService: null,
  knowledgeGraphService: null,
  aiService: null,
  syncService: null,
  linkedInService: null,
  linkedInScraperService: null,
  publicLinkedInScraperService: null,
  paymentService: null,
  reportingService: null,
  transformersService: null,
  agentManager: null,
  contactEnhancementService: null,
  contactIntelligenceService: null,
  gmailService: null,
  analyticsService: null,
  biometricAuthenticationService: null,
  opikService: null,
  postHogAnalyticsService: null,
  relationshipIntelligenceService: null,
  secureStorageService: null,
  promptManager: null,
  performanceMonitoringService: null,
  companyService: null,
  contactCreationMonitoringService: null,
  embeddingsService: null,
  vectorStoreService: null,
  contactVectorDeduplicationService: null,
  contactDeduplicationService: null,
  contactWorkflowOrchestrator: null,
  reminderService: null,
};

// Initialization state management
let isInitializing = false;
let initializationComplete = false;

// Progress helper for initialization
const progress = (percent: number, message: string) =>
  sendProgressUpdate('init-progress', percent, message);

/**
 * Initialize all services required by the application
 */
export async function initializeServices(): Promise<boolean> {
  // Prevent concurrent initialization
  if (isInitializing) {
    logger.warn('Service initialization already in progress, waiting...');
    // Wait for current initialization to complete
    while (isInitializing) {
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    return initializationComplete;
  }

  // If already initialized, return success
  if (initializationComplete) {
    logger.info('Services already initialized');
    return true;
  }

  isInitializing = true;
  const userDataPath = app.getPath('userData');

  try {
    // 0) Ensure database consistency
    progress(5, 'Checking database consistency');
    if (!(await ensureDatabaseConsistency())) {
      throw new Error('Database consistency check failed');
    }

    // 1) Secure Storage (for database encryption keys)
    progress(8, 'Initializing secure storage');
    services.secureStorageService = SecureStorageService.getInstance();

    // 2) Database
    progress(10, 'Initializing database');
    services.db = await DatabaseService.getInstance();
    await services.db!.initialize();
    if (!services.db!.isConnected()) {
      throw new Error('Database failed to connect');
    }

    // 3) Settings
    progress(20, 'Initializing settings service');
    services.settingsService = new SettingsService(services.db!) as any;
    await services.settingsService!.initialize();

    // 4) User
    progress(30, 'Initializing user service');
    services.userService = new UserService(
      services.db!,
      services.settingsService!
    );
    const userInitResult = await services.userService.initialize();
    if (!userInitResult.success) {
      throw new Error(`User service initialization failed: ${userInitResult.error}`);
    }

    // 4.1) Reminder Service
    progress(35, 'Initializing reminder service');
    services.reminderService = new ReminderService(services.db!);
    const reminderInitResult = await services.reminderService.initialize();
    if (reminderInitResult && typeof reminderInitResult === 'object' && 'success' in reminderInitResult && !reminderInitResult.success) {
      throw new Error(`Reminder service initialization failed: ${reminderInitResult.error}`);
    }

    // 5) Contact Service (base + optionally enhanced)
    progress(42, 'Initializing contact service');
    const baseContactService = new ContactService(services.db!);
    await baseContactService.initialize();

    // 4.2) Company Service
    progress(45, 'Initializing company service');
    services.companyService = new CompanyService(services.db! as any);
    await services.companyService.initialize();

    // 5) Knowledge Graph (optional)
    progress(55, 'Initializing knowledge graph service');
    try {
      services.knowledgeGraphService = new KnowledgeGraphService(
        services.db!
      ) as any;
      await services.knowledgeGraphService!.initialize();
    } catch (kgError) {
      logError(
        'Knowledge Graph initialization failed. Continuing without KG.',
        kgError as Error
      );
      services.knowledgeGraphService = null as any;
    }

    // 5.1) Always expose a single enhanced contact service instance
    progress(58, 'Setting up contact service');
    const enhanced = new EnhancedContactService(
      baseContactService as any,
      (services.knowledgeGraphService as any) ?? null
    ) as any;
    if (typeof enhanced.initialize === 'function') {
      await enhanced.initialize();
    }
    services.contactService = enhanced;

    // 6) Transformers - FULLY defer for instant startup
    progress(62, 'Deferring AI services for faster startup');
    services.transformersService = null;
    logger.info('TransformersService initialization completely deferred for instant startup');

    // 7) Vector Services - FULLY defer for instant startup
    progress(63, 'Deferring vector services for faster startup');
    services.embeddingsService = null;
    services.vectorStoreService = null;
    logger.info('Vector services initialization completely deferred for instant startup');

    // 8) AI Service - Defer since it depends on TransformersService
    progress(65, 'Deferring AI service for faster startup');
    services.aiService = null;
    logger.info('AI service initialization completely deferred for instant startup');

    // 9) Prompt Manager Service
    progress(67, 'Initializing prompt manager');
    try {
      const { default: PromptManager } = await import(
        '../services/PromptManager'
      );
      services.promptManager = new PromptManager();
      await services.promptManager.initialize();
      logger.info('PromptManager initialized successfully');
    } catch (promptError) {
      logError(
        'PromptManager failed to initialize. Prompt features will be unavailable.',
        promptError as Error
      );
      services.promptManager = null;
    }

    // 10) Deduplication Services - Initialize immediately for essential functionality
    progress(68, 'Initializing deduplication services');

    // Initialize AI service early for deduplication (lightweight for basic LLM)
    if (!services.aiService && services.settingsService) {
      try {
        services.aiService = new AIService(
          services.settingsService,
          null // No transformers service for now - will use API-based models
        );
        await services.aiService.initialize();
        logger.info('AI Service initialized early for deduplication support');
      } catch (aiError) {
        logger.warn('Early AI Service initialization failed, deduplication will be limited:', { error: aiError });
      }
    }

    // Initialize LLM-based deduplication service (essential for contact creation)
    if (
      services.promptManager &&
      services.aiService &&
      services.contactService
    ) {
      try {
        const { ContactDeduplicationService } = await import(
          '../services/contact/ContactDeduplicationService'
        );
        services.contactDeduplicationService = new ContactDeduplicationService(
          services.promptManager,
          services.aiService as AIService,
          services.contactService as ContactService,
          services.contactCreationMonitoringService,
          services.vectorStoreService, // Will be null initially
          services.embeddingsService,   // Will be null initially
          services.contactVectorDeduplicationService // Will be null initially
        );
        await services.contactDeduplicationService.initialize();
        logger.info('ContactDeduplicationService initialized with basic LLM support');
      } catch (dedupError) {
        logError(
          'ContactDeduplicationService failed to initialize.',
          dedupError as Error
        );
        services.contactDeduplicationService = null;
      }
    }

    // 11) Contact Workflow Orchestrator
    progress(69, 'Initializing contact workflow orchestrator');
    if (
      services.contactService &&
      services.companyService &&
      services.knowledgeGraphService
    ) {
      try {
        services.contactWorkflowOrchestrator = new ContactWorkflowOrchestrator(
          services.contactService as any,
          services.companyService,
          services.knowledgeGraphService as any,
          services.contactDeduplicationService
        );
        logger.info('ContactWorkflowOrchestrator initialized successfully');
      } catch (orchestratorError) {
        logError(
          'ContactWorkflowOrchestrator failed to initialize.',
          orchestratorError as Error
        );
        services.contactWorkflowOrchestrator = null;
      }
    }

    // Initialize only ESSENTIAL services synchronously for instant startup
    const essentialServiceInitializers = [
      {
        name: 'Contact Enhancement',
        percent: 70,
        init: async () => {
          // Reuse the main contact service (enhanced if available)
          services.contactEnhancementService = services.contactService as any;
        },
      },
      {
        name: 'Reporting',
        percent: 75,
        init: async () => {
          services.reportingService = new ReportingService(
            services.db! as any,
            services.contactService! as any
          ) as any;
        },
      },
      {
        name: 'Opik Service',
        percent: 95,
        init: async () => {
          if (services.settingsService) {
            services.opikService = new OpikService(services.settingsService);
            await services.opikService.initialize();
            logger.info('Opik service initialized successfully');
          }
        },
      },
      {
        name: 'PostHog Analytics',
        percent: 96,
        init: async () => {
          if (services.settingsService) {
            services.postHogAnalyticsService = new PostHogAnalyticsService(
              services.settingsService as any
            );
            await services.postHogAnalyticsService.initialize();
            logger.info('PostHog analytics service initialized successfully');
          }
        },
      },
      {
        name: 'Performance Monitoring',
        percent: 97,
        init: async () => {
          if (services.settingsService) {
            services.performanceMonitoringService =
              new PerformanceMonitoringService(
                services.settingsService! as any
              );
            await services.performanceMonitoringService.initialize();
            logger.info(
              'Performance monitoring service initialized successfully'
            );
          }
        },
      },
      {
        name: 'Contact Creation Monitoring',
        percent: 98,
        init: async () => {
          try {
            services.contactCreationMonitoringService =
              new ContactCreationMonitoringService(
                undefined, // opikService - will be set later
                undefined, // performanceService - will be set later
                undefined, // analyticsService - will be set later
                services.settingsService || undefined
              );
            await services.contactCreationMonitoringService.initialize();
            logger.info(
              'Contact creation monitoring service initialized successfully'
            );
          } catch (error) {
            logger.error(
              'Contact creation monitoring service failed to initialize',
              { error: error instanceof Error ? error.message : String(error) }
            );
            services.contactCreationMonitoringService = null;
          }
        },
      },
    ];

    // Run only essential service initializers for fast startup
    for (const { name, percent, init } of essentialServiceInitializers) {
      try {
        progress(percent, `Initializing ${name}...`);
        await init();
        logger.info(`${name} service initialized successfully`);
      } catch (error) {
        logger.error(`Failed to initialize ${name} service:`, error as Error);
        // Continue with other services
      }
    }

    // Defer all heavy/optional services to background loading
    logger.info('Deferring heavy services to background initialization for instant startup:');
    logger.info('  - Gmail Service, Analytics, AI Services, LinkedIn Services, etc.');
    logger.info('  - These will be initialized after the UI is ready');

    // Skip biometric authentication configuration for now - will be done in background
    logger.info('Biometric authentication and service configuration deferred to background initialization');

    logger.info('Essential services initialization completed - UI can start!');
    initializationComplete = true;
    
    // Start background initialization after a short delay
    setTimeout(() => {
      initializeBackgroundServices().catch(error => {
        logger.error('Background service initialization failed:', error);
      });
    }, 3000); // Allow UI to fully load first
    
    return true;
  } catch (error) {
    const err = error as Error;
    logError(
      'A critical service failed to initialize. The application cannot continue.',
      err,
      { fatal: true }
    );
    showErrorDialog(
      'Fatal Application Error',
      `A critical service failed to initialize: ${err.message}. The application cannot continue.`
    );
    initializationComplete = false;
    return false;
  } finally {
    isInitializing = false;
  }
}

/**
 * Initialize heavy/optional services in the background after UI is ready
 */
async function initializeBackgroundServices(): Promise<void> {
  logger.info('🔄 Starting background initialization of heavy services...');
  
  const backgroundServices = [
    {
      name: 'Transformers Service',
      init: async () => {
        if (!services.transformersService) {
          services.transformersService = new TransformersService({
            useLocalModels: true,
            modelName: 'Xenova/all-MiniLM-L6-v2',
            cacheDir: './ai-models-cache'
          }) as any;
          await services.transformersService!.initialize();
          logger.info('✅ TransformersService initialized in background');
        }
      }
    },
    {
      name: 'Vector Services',
      init: async () => {
        if (services.transformersService && !services.embeddingsService) {
          try {
            const { EmbeddingsService } = await import('../services/EmbeddingsService');
            services.embeddingsService = new EmbeddingsService(
              services.transformersService as any, 
              'Xenova/all-MiniLM-L6-v2'
            );

            const { default: VectorStoreService } = await import('../services/vector/VectorStoreService');
            services.vectorStoreService = new VectorStoreService();
            await services.vectorStoreService.initialize('Xenova/all-MiniLM-L6-v2', 384);
            
            // Initialize vector-based deduplication service now that vector services are available
            if (services.contactService) {
              try {
                services.contactVectorDeduplicationService =
                  new ContactVectorDeduplicationService(
                    services.embeddingsService,
                    services.vectorStoreService,
                    services.contactService as ContactService,
                    services.contactCreationMonitoringService,
                    null // No fallback initially
                  );
                await services.contactVectorDeduplicationService.initialize();
                logger.info('✅ ContactVectorDeduplicationService initialized in background');
                
                // Update existing deduplication service with vector capabilities
                if (services.contactDeduplicationService) {
                  (services.contactDeduplicationService as any).updateVectorServices(
                    services.vectorStoreService,
                    services.embeddingsService,
                    services.contactVectorDeduplicationService
                  );
                  logger.info('✅ Enhanced existing deduplication service with vector capabilities');
                }
              } catch (vectorDedupError) {
                logger.warn('⚠️ Vector deduplication service background initialization failed:', { error: vectorDedupError });
              }
            }
            
            logger.info('✅ Vector services initialized in background');
          } catch (error) {
            logger.warn('⚠️ Vector services background initialization failed:', { error });
          }
        }
      }
    },
    {
      name: 'AI Service Enhancement',
      init: async () => {
        if (services.transformersService && services.settingsService && services.aiService) {
          try {
            // Enhance existing AI service with transformers capability
            (services.aiService as any).updateTransformersService(services.transformersService);
            logger.info('✅ AI Service enhanced with local transformers capability');
          } catch (error) {
            logger.warn('⚠️ AI Service enhancement failed:', { error });
          }
        }
      }
    },
    {
      name: 'Gmail Service',
      init: async () => {
        if (!services.gmailService) {
          try {
            const gmailServiceInstance = new GmailService();
            await gmailServiceInstance.initialize();
            services.gmailService = gmailServiceInstance;
            logger.info('✅ Gmail Service initialized in background');
          } catch (error) {
            logger.warn('⚠️ Gmail Service background initialization failed:', { error });
          }
        }
      }
    },
    {
      name: 'Analytics Services',
      init: async () => {
        if (services.settingsService && !services.analyticsService) {
          try {
            services.analyticsService = new AnalyticsService(
              services.settingsService! as any
            );
            await services.analyticsService.initialize();
            logger.info('✅ Analytics Service initialized in background');
          } catch (error) {
            logger.warn('⚠️ Analytics Service background initialization failed:', { error });
          }
        }
      }
    },
    {
      name: 'Biometric Authentication',
      init: async () => {
        if (services.db && !services.biometricAuthenticationService) {
          try {
            services.biometricAuthenticationService =
              new BiometricAuthenticationService(services.db) as any;
            await services.biometricAuthenticationService?.initialize();
            logger.info('✅ Biometric Authentication initialized in background');
          } catch (error) {
            logger.warn('⚠️ Biometric Authentication background initialization failed:', { error });
          }
        }
      }
    },
    {
      name: 'LinkedIn Services',
      init: async () => {
        if (services.settingsService && !services.linkedInService) {
          try {
            services.linkedInService = new LinkedInService(
              services.settingsService! as any,
              services.contactService! as any
            );
            await services.linkedInService.initialize();
            
            services.publicLinkedInScraperService =
              new PublicLinkedInScraperService(services.settingsService);
            await services.publicLinkedInScraperService.initialize();
            
            logger.info('✅ LinkedIn Services initialized in background');
          } catch (error) {
            logger.warn('⚠️ LinkedIn Services background initialization failed:', { error });
          }
        }
      }
    }
  ];

  // Initialize services one by one with delays to avoid overwhelming the system
  for (const service of backgroundServices) {
    try {
      logger.info(`🔄 Initializing ${service.name} in background...`);
      await service.init();
      // Small delay between services to keep UI responsive
      await new Promise(resolve => setTimeout(resolve, 500));
    } catch (error) {
      logger.error(`❌ Background initialization failed for ${service.name}:`, { error });
    }
  }
  
  logger.info('🎉 Background service initialization completed!');
}

/**
 * Gracefully shut down all registered services
 */
export async function shutdownServices(): Promise<boolean> {
  logger.info('Shutting down services...');

  const shutdownOrder: (keyof Services)[] = [
    'performanceMonitoringService',
    'analyticsService',
    'gmailService',
    'contactEnhancementService',
    'agentManager',
    'reportingService',
    'paymentService',
    'linkedInService',
    'linkedInScraperService',
    'syncService',
    'aiService',
    'transformersService',
    'knowledgeGraphService',
    'contactService',
    'reminderService',
    'userService',
    'settingsService',
    'db',
    'biometricAuthenticationService',
    'opikService',
    'postHogAnalyticsService',
  ];

  let allShutdown = true;

  for (const serviceName of shutdownOrder) {
    const svc = services[serviceName];
    if (svc && typeof svc.shutdown === 'function') {
      try {
        await svc.shutdown();
        logger.info(`Service ${serviceName} shut down successfully.`);
      } catch (error) {
        allShutdown = false;
        logError(`Error shutting down service ${serviceName}:`, error as Error);
      }
    }
  }

  if (allShutdown) {
    logger.info('All services shut down gracefully.');
  } else {
    logger.warn('Some services did not shut down gracefully.');
  }

  // Reset initialization flags
  initializationComplete = false;
  isInitializing = false;

  return allShutdown;
}

/**
 * Provides access to all initialized services
 */
export function getServices(): Services {
  return services;
}

export const serviceManager = {
  getContactWorkflowOrchestrator: () => services.contactWorkflowOrchestrator
};

// Compatibility wrapper for legacy tests expecting a class-based ServiceManager
export class ServiceManager {
  // Accept but ignore optional options for backward compatibility
  async initialize(_options?: Record<string, unknown>): Promise<void> {
    await initializeServices();
  }

  async shutdown(): Promise<void> {
    await shutdownServices();
  }

  getService(serviceName: string): any {
    const services = getServices();
    switch (serviceName) {
      case 'ContactService':
        return services.contactService;
      case 'DatabaseService':
        return services.db;
      case 'SettingsService':
        return services.settingsService;
      case 'AIService':
        return services.aiService;
      case 'GmailService':
        return services.gmailService;
      case 'KnowledgeGraphService':
        return services.knowledgeGraphService;
      case 'AnalyticsService':
        return services.analyticsService;
      case 'BiometricAuthenticationService':
        return services.biometricAuthenticationService;
      case 'CompanyService':
        return services.companyService;
      case 'ContactWorkflowOrchestrator':
        return services.contactWorkflowOrchestrator;
      case 'ReminderService':
        return services.reminderService;
      default:
        throw new Error(`Unknown service: ${serviceName}`);
    }
  }

  getContactWorkflowOrchestrator() {
    return services.contactWorkflowOrchestrator;
  }
}

export default ServiceManager;

// CommonJS compatibility for Jest environments that use CJS interop
// @ts-ignore
if (typeof module !== 'undefined' && module.exports) {
  try {
    const cjs = { ServiceManager } as any;
    // Expose default for interop
    cjs.default = ServiceManager;
    // Mark as ES module for ts-jest interop
    cjs.__esModule = true;
    
    // Check if module.exports is writable before assigning
    if (Object.getOwnPropertyDescriptor(module, 'exports')?.writable !== false) {
      module.exports = cjs;
    }
  } catch (error) {
    // Ignore CommonJS compatibility errors in ESM environments
  }
}
