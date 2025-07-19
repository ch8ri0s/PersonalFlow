import { app } from 'electron';
import { join } from 'path';
import { logger, logError } from '../utils/logger';
import { sendProgressUpdate } from './appSetup';
import { showErrorDialog } from './windowManager';
import {
  Services,
  DatabaseService as DatabaseServiceType,
  SettingsService as SettingsServiceType,
  ContactService as ContactServiceType,
  KnowledgeGraphService as KnowledgeGraphServiceType,
  AIService as AIServiceType,
  SyncService as SyncServiceType,
  LinkedInService as LinkedInServiceType,
  LinkedInScraperService as LinkedInScraperServiceType,
  LinkedInCredentialsService as LinkedInCredentialsServiceType,
  PaymentService as PaymentServiceType,
  ReportingService as ReportingServiceType,
  UserService as UserServiceType,
  OrganizationService as OrganizationServiceType,
  TransformersService as TransformersServiceType,
  AgentManager as AgentManagerType,
  CompanyTrackingService as CompanyTrackingServiceType,
  CompanyAnalysisService as CompanyAnalysisServiceType,
  GmailService as GmailServiceType,
  AnalyticsService as AnalyticsServiceType,
  BiometricAuthenticationService as BiometricAuthenticationServiceType
} from '../types/services';
import { ensureDatabaseConsistency } from '../utils/ensureDatabaseConsistency';

// Statically import all core service classes
import DatabaseService from '../services/database';
import SettingsService from '../services/SettingsService';
import UserService from '../services/UserService';
import OrganizationService from '../services/OrganizationService';
import ContactService from '../services/ContactService';
import KnowledgeGraphService from '../services/KnowledgeGraphService';
import AIService from '../services/AIService';
import SyncService from '../services/SyncService';
import { EnhancedLinkedInScraperService } from '../services/linkedin/EnhancedLinkedInScraperService';
import { PublicLinkedInScraperService } from '../services/linkedin/PublicLinkedInScraperService';
import PaymentService from '../services/PaymentService';
import ReportingService from '../services/ReportingService';
import TransformersService from '../services/TransformersService';
import AgentManager from '../services/agents/AgentManager';
import { CompanyTrackingService } from '../services/CompanyTrackingService';
import CompanyAnalysisService from '../services/CompanyAnalysisService';
import LinkedInService from '../services/linkedin/LinkedInService';
import { LinkedInCredentialsService } from '../services/linkedin/LinkedInCredentialsService';
import { GmailService } from '../services/GmailService';
import { AnalyticsService } from '../services/AnalyticsService';
import BiometricAuthenticationService from '../services/BiometricAuthenticationService';
import { OpikService } from '../services/OpikService';
import { PostHogAnalyticsService } from '../services/PostHogAnalyticsService';
import { PerformanceMonitoringService } from '../services/PerformanceMonitoringService';

// Global references to service instances
const services: Services = {
  db: null,
  settingsService: null,
  userService: null,
  organizationService: null,
  contactService: null,
  knowledgeGraphService: null,
  aiService: null,
  syncService: null,
  linkedInService: null,
  linkedInScraperService: null,
  publicLinkedInScraperService: null,
  linkedInCredentialsService: null,
  paymentService: null,
  reportingService: null,
  transformersService: null,
  agentManager: null,
  contactEnhancementService: null,
  contactIntelligenceService: null,
  companyTrackingService: null,
  companyAnalysisService: null,
  gmailService: null,
  analyticsService: null,
  biometricAuthenticationService: null,
  opikService: null,
  postHogAnalyticsService: null,
  relationshipIntelligenceService: null,
  promptManager: null,
  performanceMonitoringService: null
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
      await new Promise(resolve => setTimeout(resolve, 100));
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
    await services.db.initialize();
    if (!services.db.isConnected()) {
      throw new Error('Database failed to connect');
    }

    // 2) Settings
    progress(20, 'Initializing settings service');
    services.settingsService = new SettingsService(services.db);
    await services.settingsService.initialize();

    // 3) User
    progress(30, 'Initializing user service');
    services.userService = new UserService(services.db, services.settingsService);
    await services.userService.initialize();

    // 4) Organization
    progress(40, 'Initializing organization service');
    services.organizationService = new OrganizationService(services.db);
    await services.organizationService.initialize();
    
    // 5) Contact Service (Original and Enhanced)
    progress(50, 'Initializing contact service');
    const originalContactService = new ContactService(services.db);
    await originalContactService.initialize();

    try {
      progress(55, 'Initializing knowledge graph service');
      services.knowledgeGraphService = new KnowledgeGraphService(services.db) as any;
      await services.knowledgeGraphService!.initialize();
      
      progress(58, 'Initializing enhanced contact service');
      const enhancedContactService = new ContactService(
        originalContactService,
        services.knowledgeGraphService as any as KnowledgeGraphService
      );
      await enhancedContactService.initialize();
      services.contactService = enhancedContactService;
    } catch (kgError) {
      logError('Knowledge Graph or Enhanced Contact Service failed. Falling back to basic contact service.', kgError as Error);
      services.contactService = originalContactService;
    }

    // 6) Transformers
    progress(62, 'Initializing transformers service');
    try {
      services.transformersService = new TransformersService({
        cacheDir: join(userDataPath, 'models'),
        useLocalModels: true,
        modelName: 'Xenova/LaMini-Flan-T5-248M' // Enhanced instruction-tuned model
      });
      await services.transformersService.initialize();
    } catch(tfError){
      logError('Transformers service failed to initialize. AI features may be limited.', tfError as Error);
      services.transformersService = null;
    }

    // 7) AI Service
    progress(65, 'Initializing AI service');
    if(services.settingsService){
        try {
            services.aiService = new AIService(services.settingsService, services.transformersService);
            await services.aiService.initialize();
        } catch(aiError){
            logError('AI service failed to initialize. AI features will be unavailable.', aiError as Error);
            services.aiService = null;
        }
    }
    
    // 8) Prompt Manager Service
    progress(67, 'Initializing prompt manager');
    try {
        const { default: PromptManager } = await import('../services/PromptManager');
        services.promptManager = new PromptManager();
        await services.promptManager.initialize();
        logger.info('PromptManager initialized successfully');
    } catch (promptError) {
        logError('PromptManager failed to initialize. Prompt features will be unavailable.', promptError as Error);
        services.promptManager = null;
    }
    
    // Initialize other services...
    const optionalServiceInitializers = [
      { name: 'Sync', percent: 70, init: async () => {
          if(services.db && services.settingsService){
              services.syncService = new SyncService(services.db, services.settingsService);
              await services.syncService.initialize();
          }
      }},
      { name: 'LinkedIn Credentials', percent: 65, init: async () => {
          services.linkedInCredentialsService = new LinkedInCredentialsService(services.settingsService, services.db);
          await services.linkedInCredentialsService.initialize();
      }},
      { name: 'LinkedIn Scraper', percent: 77, init: async () => {
          if(services.settingsService && services.db){
              services.linkedInScraperService = new EnhancedLinkedInScraperService(services.settingsService as any, services.db);
              await services.linkedInScraperService.initialize();
          }
      }},
      { name: 'Public LinkedIn Scraper', percent: 78, init: async () => {
          logger.info('Initializing Public LinkedIn Scraper Service...');
          services.publicLinkedInScraperService = new PublicLinkedInScraperService(services.settingsService);
          await services.publicLinkedInScraperService.initialize();
          logger.info('Public LinkedIn Scraper Service initialized successfully');
      }},
      { name: 'LinkedIn Service', percent: 70, init: async () => {
          services.linkedInService = new LinkedInService(services.settingsService, services.linkedInCredentialsService);
          await services.linkedInService.initialize();
      }},
      { name: 'Payment', percent: 80, init: async () => {
          if(services.settingsService){
              services.paymentService = new PaymentService(services.settingsService);
              await services.paymentService.initialize();
          }
      }},
      { name: 'Reporting', percent: 75, init: async () => {
          // @ts-expect-error - Temporary interface mismatch suppression
          services.reportingService = new ReportingService(
              // @ts-expect-error - Potential null check suppression
              services.db, services.contactService, services.analyticsService
          );
          // @ts-expect-error - Temporary interface mismatch suppression
          services.enhancedLinkedInService = new EnhancedLinkedInScraperService(
              // @ts-expect-error - Potential null check suppression
              services.settingsService, services.linkedInCredentialsService, services.contactService
          );
          // @ts-expect-error - Temporary interface mismatch suppression
          services.companyTrackingService = new CompanyTrackingService(
              // @ts-expect-error - Potential null check suppression
              services.settingsService, services.contactService
          );
          services.knowledgeGraphService = new KnowledgeGraphService(
              // @ts-expect-error - Potential null check suppression
              services.db, services.contactService
          ) as any;
      }},
      { name: 'Gmail Service', percent: 76, init: async () => {
          try {
              logger.info('Initializing Gmail service...');
              
              // Check if GmailService class is available
              logger.info('Gmail service import check', { 
                hasGmailService: typeof GmailService,
                gmailServiceConstructor: GmailService?.name 
              });
              
              const gmailServiceInstance = new GmailService();
              logger.info('Gmail service instance created', { hasInstance: !!gmailServiceInstance });
              
              await gmailServiceInstance.initialize();
              logger.info('Gmail service initialization completed');
              
              services.gmailService = gmailServiceInstance;
              logger.info('Gmail service assigned to services object', { 
                hasServiceInServices: !!services.gmailService,
                serviceType: typeof services.gmailService,
                serviceName: services.gmailService?.constructor?.name
              });
          } catch (error) {
              // Log the full error details
              console.error('Gmail service initialization failed - Full error:', error);
              logger.error('Gmail service initialization failed', { 
                error: error instanceof Error ? error.message : String(error),
                stack: error instanceof Error ? error.stack : undefined,
                name: error instanceof Error ? error.name : 'Unknown',
                cause: error instanceof Error ? (error as any).cause : undefined
              });
              services.gmailService = null;
              // Don't re-throw to allow other services to continue, but log clearly that Gmail won't work
              logger.warn('Gmail service will not be available due to initialization failure');
          }
      }},
      { name: 'Agent Manager', percent: 80, init: async () => {
          // @ts-ignore - Temporary interface mismatch suppression
          services.agentManager = new AgentManager({ settingsService: services.settingsService, aiService: services.aiService });
          // @ts-ignore - Potential null check suppression  
          await services.agentManager.initialize();
      }},
      { name: 'Contact Enhancement', percent: 85, init: async () => {
          // @ts-ignore - Temporary interface mismatch suppression
          services.contactEnhancementService = new ContactService(services.aiService, services.linkedInScraperService, services.contactService, services.db);
          // @ts-ignore - Potential null check suppression
          await services.contactEnhancementService.initialize();
      }},
      { name: 'Company Analysis', percent: 87, init: async () => {
          if (services.settingsService) {
              // @ts-ignore - Temporary interface mismatch suppression
              services.companyAnalysisService = new CompanyAnalysisService(services.settingsService);
              // @ts-ignore - Potential null check suppression
              await services.companyAnalysisService.initialize();
              logger.info('Company Analysis service initialized successfully');
          }
      }},
      { name: 'Analytics', percent: 95, init: async () => {
          // @ts-ignore - Temporary interface mismatch suppression
          services.analyticsService = new AnalyticsService(services.settingsService);
          await services.analyticsService.initialize();
      }},
      { name: 'Biometric Authentication', percent: 90, init: async () => {
          if(services.db){
              services.biometricAuthenticationService = new BiometricAuthenticationService(services.db) as any;
              await services.biometricAuthenticationService?.initialize();
          }
      }},
      { name: 'Opik Service', percent: 95, init: async () => {
          if (services.settingsService) {
              services.opikService = new OpikService(services.settingsService);
              await services.opikService.initialize();
              logger.info('Opik service initialized successfully');
          }
      }},
      { name: 'PostHog Analytics', percent: 96, init: async () => {
          if (services.settingsService) {
              services.postHogAnalyticsService = new PostHogAnalyticsService(services.settingsService as any);
              await services.postHogAnalyticsService.initialize();
              logger.info('PostHog analytics service initialized successfully');
          }
      }},
      { name: 'Performance Monitoring', percent: 97, init: async () => {
          if (services.settingsService) {
              services.performanceMonitoringService = new PerformanceMonitoringService(services.settingsService);
              await services.performanceMonitoringService.initialize();
              logger.info('Performance monitoring service initialized successfully');
          }
      }},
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
            
            // Configure LinkedIn credentials service with biometric auth
            if (services.linkedInCredentialsService) {
                try {
                    (services.linkedInCredentialsService as any).setBiometricService?.(services.biometricAuthenticationService);
                    (services.linkedInCredentialsService as any).setUserId?.('default-user');
                    logger.info('Configured biometric authentication for LinkedIn credentials');
                } catch (error) {
                    logger.warn('LinkedIn credentials service does not support biometric authentication', { error });
                }
            }
            
            // Configure Gmail service with biometric auth
            if (services.gmailService) {
                services.gmailService.setBiometricService(services.biometricAuthenticationService, 'default-user');
                logger.info('Configured biometric authentication for Gmail service');
            }
            
            // Configure Gmail service with LLM analyzer
            if (services.gmailService && services.aiService && services.promptManager) {
                try {
                    services.gmailService.setLLMAnalyzer(services.promptManager, services.aiService);
                    logger.info('Configured LLM analyzer for Gmail service');
                } catch (error) {
                    logger.warn('Failed to configure LLM analyzer for Gmail service', { error });
                }
            }

            // Configure AI service with Opik service for observability
            if (services.aiService && services.opikService) {
                services.aiService.setOpikService(services.opikService);
                logger.info('Configured Opik service for AI observability');
            }
            
            logger.info('Biometric authentication configured for all credential services');
        } catch (error) {
            logger.warn('Failed to configure biometric authentication for credential services', { error });
        }
    }

    logger.info('All services initialization completed');
    initializationComplete = true;
    return true;
  } catch (error) {
    const err = error as Error;
    logError('A critical service failed to initialize. The application cannot continue.', err, { fatal: true });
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
    'performanceMonitoringService', 'analyticsService', 'gmailService', 'companyTrackingService', 'contactEnhancementService', 'agentManager',
    'reportingService', 'paymentService', 'linkedInService', 'linkedInScraperService', 'linkedInCredentialsService',
    'syncService', 'aiService', 'transformersService', 'knowledgeGraphService', 'contactService', 
    'organizationService', 'userService', 'settingsService', 'db', 'biometricAuthenticationService', 'opikService', 'postHogAnalyticsService'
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


