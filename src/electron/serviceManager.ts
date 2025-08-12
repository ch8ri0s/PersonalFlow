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
  promptManager: null,
  performanceMonitoringService: null,
  companyService: null,
  contactCreationMonitoringService: null,
  embeddingsService: null,
  vectorStoreService: null,
  contactVectorDeduplicationService: null,
  contactDeduplicationService: null,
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

    // 1) Database
    progress(10, 'Initializing database');
    services.db = await DatabaseService.getInstance();
    await services.db!.initialize();
    if (!services.db!.isConnected()) {
      throw new Error('Database failed to connect');
    }

    // 2) Settings
    progress(20, 'Initializing settings service');
    services.settingsService = new SettingsService(services.db!) as any;
    await services.settingsService!.initialize();

    // 3) User
    progress(30, 'Initializing user service');
    services.userService = new UserService(
      services.db!,
      services.settingsService!
    );
    await services.userService.initialize();

    // 4) Contact Service (base + optionally enhanced)
    progress(40, 'Initializing contact service');
    const baseContactService = new ContactService(services.db!);
    await baseContactService.initialize();

    // 4.1) Company Service
    progress(42, 'Initializing company service');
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

    // 6) Transformers
    progress(62, 'Initializing transformers service');
    try {
      services.transformersService = new TransformersService({
        cacheDir: join(userDataPath, 'models'),
        useLocalModels: true,
        modelName: 'Xenova/LaMini-Flan-T5-248M', // Enhanced instruction-tuned model
      });
      await services.transformersService.initialize();
    } catch (tfError) {
      logError(
        'Transformers service failed to initialize. AI features may be limited.',
        tfError as Error
      );
      services.transformersService = null;
    }

    // 7) Vector Services (Embeddings and Vector Store)
    progress(63, 'Initializing vector services');
    if (services.transformersService) {
      try {
        // Initialize embeddings service
        const { EmbeddingsService } = await import(
          '../services/EmbeddingsService'
        );
        services.embeddingsService = new EmbeddingsService(
          services.transformersService as any,
          'intfloat/e5-small-v2'
        );
        logger.info('EmbeddingsService initialized');

        // Initialize vector store
        const { default: VectorStoreService } = await import(
          '../services/vector/VectorStoreService'
        );
        services.vectorStoreService = new VectorStoreService(
          'contacts_vectors'
        );
        await services.vectorStoreService.initialize(
          'intfloat/e5-small-v2',
          384
        );
        logger.info('VectorStoreService initialized');
      } catch (vectorError) {
        logError(
          'Vector services failed to initialize. Vector-based deduplication will be unavailable.',
          vectorError as Error
        );
        services.embeddingsService = null;
        services.vectorStoreService = null;
      }
    }

    // 8) AI Service
    progress(65, 'Initializing AI service');
    if (services.settingsService) {
      try {
        services.aiService = new AIService(
          services.settingsService,
          services.transformersService as any
        );
        await services.aiService.initialize();
      } catch (aiError) {
        logError(
          'AI service failed to initialize. AI features will be unavailable.',
          aiError as Error
        );
        services.aiService = null;
      }
    }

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

    // 10) Deduplication Services
    progress(68, 'Initializing deduplication services');

    // Initialize LLM-based deduplication service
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
          services.contactCreationMonitoringService
        );
        await services.contactDeduplicationService.initialize();
        logger.info('ContactDeduplicationService initialized');
      } catch (dedupError) {
        logError(
          'ContactDeduplicationService failed to initialize.',
          dedupError as Error
        );
        services.contactDeduplicationService = null;
      }
    }

    // Initialize vector-based deduplication service
    if (
      services.embeddingsService &&
      services.vectorStoreService &&
      services.contactService
    ) {
      try {
        const { ContactVectorDeduplicationService } = await import(
          '../services/contact/ContactVectorDeduplicationService'
        );
        services.contactVectorDeduplicationService =
          new ContactVectorDeduplicationService(
            services.embeddingsService,
            services.vectorStoreService,
            services.contactService as ContactService,
            services.contactCreationMonitoringService,
            services.contactDeduplicationService // Fallback to LLM dedup
          );
        await services.contactVectorDeduplicationService.initialize();
        logger.info('ContactVectorDeduplicationService initialized');
      } catch (vectorDedupError) {
        logError(
          'ContactVectorDeduplicationService failed to initialize.',
          vectorDedupError as Error
        );
        services.contactVectorDeduplicationService = null;
      }
    }

    // Initialize other services...
    const optionalServiceInitializers = [
      {
        name: 'Sync',
        percent: 70,
        init: async () => {
          if (services.db && services.settingsService) {
            services.syncService = new SyncService(
              services.db,
              services.settingsService
            );
            await services.syncService.initialize();
          }
        },
      },
      {
        name: 'LinkedIn Scraper',
        percent: 77,
        init: async () => {
          if (services.settingsService && services.db) {
            services.linkedInScraperService =
              new EnhancedLinkedInScraperService(
                services.settingsService as any
              );
            await services.linkedInScraperService.initialize();
          }
        },
      },
      {
        name: 'Public LinkedIn Scraper',
        percent: 78,
        init: async () => {
          logger.info('Initializing Public LinkedIn Scraper Service...');
          services.publicLinkedInScraperService =
            new PublicLinkedInScraperService(services.settingsService);
          await services.publicLinkedInScraperService.initialize();
          logger.info(
            'Public LinkedIn Scraper Service initialized successfully'
          );
        },
      },
      {
        name: 'LinkedIn Service',
        percent: 70,
        init: async () => {
          services.linkedInService = new LinkedInService(
            services.settingsService! as any,
            services.contactService! as any
          );
          await services.linkedInService.initialize();
        },
      },
      {
        name: 'Payment',
        percent: 80,
        init: async () => {
          if (services.settingsService) {
            services.paymentService = new PaymentService(
              services.settingsService
            );
            await services.paymentService.initialize();
          }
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
        name: 'Gmail Service',
        percent: 76,
        init: async () => {
          try {
            logger.info('Initializing Gmail service...');

            // Check if GmailService class is available
            logger.info('Gmail service import check', {
              hasGmailService: typeof GmailService,
              gmailServiceConstructor: GmailService?.name,
            });

            const gmailServiceInstance = new GmailService();
            logger.info('Gmail service instance created', {
              hasInstance: !!gmailServiceInstance,
            });

            await gmailServiceInstance.initialize();
            logger.info('Gmail service initialization completed');

            services.gmailService = gmailServiceInstance;
            logger.info('Gmail service assigned to services object', {
              hasServiceInServices: !!services.gmailService,
              serviceType: typeof services.gmailService,
              serviceName: services.gmailService?.constructor?.name,
            });
          } catch (error) {
            // Log the full error details
            logger.error('Gmail service initialization failed', {
              error: error instanceof Error ? error.message : String(error),
              stack: error instanceof Error ? error.stack : undefined,
              name: error instanceof Error ? error.name : 'Unknown',
              cause: error instanceof Error ? (error as any).cause : undefined,
            });
            services.gmailService = null;
            // Don't re-throw to allow other services to continue, but log clearly that Gmail won't work
            logger.warn(
              'Gmail service will not be available due to initialization failure'
            );
          }
        },
      },
      {
        name: 'Agent Manager',
        percent: 80,
        init: async () => {
          services.agentManager = new AgentManager({
            aiService: services.aiService,
          } as any) as any;
          await services.agentManager!.initialize();
        },
      },
      {
        name: 'Contact Enhancement',
        percent: 85,
        init: async () => {
          // Reuse the main contact service (enhanced if available)
          services.contactEnhancementService = services.contactService as any;
        },
      },
      {
        name: 'Analytics',
        percent: 95,
        init: async () => {
          services.analyticsService = new AnalyticsService(
            services.settingsService! as any
          );
          await services.analyticsService.initialize();
        },
      },
      {
        name: 'Biometric Authentication',
        percent: 90,
        init: async () => {
          if (services.db) {
            services.biometricAuthenticationService =
              new BiometricAuthenticationService(services.db) as any;
            await services.biometricAuthenticationService?.initialize();
          }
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

    // Run all optional service initializers
    for (const { name, percent, init } of optionalServiceInitializers) {
      try {
        progress(percent, `Initializing ${name}...`);
        await init();
        logger.info(`${name} service initialized successfully`);
      } catch (error) {
        logger.error(`Failed to initialize ${name} service:`, error as Error);
        // Continue with other services
      }
    }

    // Configure biometric authentication for credential services
    if (services.biometricAuthenticationService) {
      try {
        progress(95, 'Configuring biometric authentication...');

        // Configure Gmail service with biometric auth
        if (services.gmailService) {
          services.gmailService.setBiometricService(
            services.biometricAuthenticationService,
            'default-user'
          );
          logger.info('Configured biometric authentication for Gmail service');

          // Force a reload of stored credentials now that biometric service is available
          try {
            await services.gmailService.reloadCredentials();
            logger.info(
              'Forced reload of Gmail credentials after biometric service configuration'
            );
          } catch (error) {
            logger.warn(
              'Failed to reload Gmail credentials after biometric setup',
              { error }
            );
          }
        }

        // Configure Gmail service with LLM analyzer
        if (
          services.gmailService &&
          services.aiService &&
          services.promptManager
        ) {
          try {
            services.gmailService.setLLMAnalyzer(
              services.promptManager,
              services.aiService
            );
            logger.info('Configured LLM analyzer for Gmail service');
          } catch (error) {
            logger.warn('Failed to configure LLM analyzer for Gmail service', {
              error,
            });
          }
        }

        // Configure AI service with Opik service for observability
        if (services.aiService && services.opikService) {
          services.aiService.setOpikService(services.opikService);
          logger.info('Configured Opik service for AI observability');
        }

        logger.info(
          'Biometric authentication configured for all credential services'
        );
      } catch (error) {
        logger.warn(
          'Failed to configure biometric authentication for credential services',
          { error }
        );
      }
    }

    logger.info('All services initialization completed');
    initializationComplete = true;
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
      default:
        throw new Error(`Unknown service: ${serviceName}`);
    }
  }
}

export default ServiceManager;

// CommonJS compatibility for Jest environments that use CJS interop

// @ts-ignore
if (typeof module !== 'undefined' && module.exports) {
  const cjs = { ServiceManager } as any;
  // Expose default for interop
  cjs.default = ServiceManager;
  // Mark as ES module for ts-jest interop
  cjs.__esModule = true;
  // Assign both module.exports and exports

  module.exports = cjs;
}
