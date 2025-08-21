/**
 * Service Registry
 * 
 * Centralized registration of all application services with proper dependency mapping
 * and configuration. This replaces the manual service management in serviceManager.ts
 */

import { DIContainer, ServiceLifecycle, ServiceFactory } from './DIContainer';
import { Services } from '../../types/services';
import { logger } from '../../utils/logger';
import { SecureStorageService } from '../SecureStorageService';
import DatabaseService from '../database';
import SettingsService from '../SettingsService';
import UserService from '../UserService';
import { ContactService } from '../ContactService';
import { CompanyService } from '../company/CompanyService';
import KnowledgeGraphService from '../KnowledgeGraphService';
import { EnhancedContactService } from '../EnhancedContactService';
import ReportingService from '../ReportingService';

// Service configuration interface
export interface ServiceConfig {
  id: string;
  factory: ServiceFactory<any>;
  dependencies?: string[];
  lifecycle?: ServiceLifecycle;
  optional?: boolean;
  fallback?: () => any;
  description?: string;
  tags?: string[];
  initializationOrder?: number;
  backgroundInit?: boolean; // Can be initialized in background
}

// Service registration categories
export enum ServiceCategory {
  CORE = 'core',           // Critical services (Database, Settings, etc.)
  BUSINESS = 'business',   // Business logic services
  INTEGRATION = 'integration', // External integrations
  UTILITY = 'utility',     // Cross-cutting concerns
  OPTIONAL = 'optional'    // Optional/enhancement services
}

export class ServiceRegistry {
  private container: DIContainer;
  private serviceConfigs = new Map<string, ServiceConfig>();
  private categoryMap = new Map<ServiceCategory, string[]>();

  constructor(container: DIContainer) {
    this.container = container;
    this.initializeCategories();
  }

  private initializeCategories(): void {
    for (const category of Object.values(ServiceCategory)) {
      this.categoryMap.set(category, []);
    }
  }

  /**
   * Register a service configuration
   */
  register(config: ServiceConfig, category: ServiceCategory = ServiceCategory.BUSINESS): void {
    // Store configuration
    this.serviceConfigs.set(config.id, config);
    
    // Add to category
    const categoryServices = this.categoryMap.get(category) || [];
    categoryServices.push(config.id);
    this.categoryMap.set(category, categoryServices);

    // Register in DI container
    this.container.register(
      config.id,
      config.factory,
      {
        dependencies: config.dependencies || [],
        lifecycle: config.lifecycle || ServiceLifecycle.SINGLETON,
        metadata: {
          description: config.description,
          tags: config.tags,
          optional: config.optional,
          fallback: config.fallback
        }
      }
    );

    logger.debug(`Registered service ${config.id}`, {
      category,
      dependencies: config.dependencies,
      optional: config.optional
    });
  }

  /**
   * Register all PersonalFlow services
   */
  async registerAllServices(): Promise<void> {
    logger.info('Registering all PersonalFlow services');

    // CORE SERVICES - Must be initialized first and synchronously
    this.registerCoreServices();

    // BUSINESS LOGIC SERVICES
    this.registerBusinessServices();

    // INTEGRATION SERVICES
    this.registerIntegrationServices();

    // UTILITY SERVICES
    this.registerUtilityServices();

    // OPTIONAL SERVICES - Can be initialized in background
    this.registerOptionalServices();

    logger.info('All services registered successfully', {
      totalServices: this.serviceConfigs.size,
      categories: Array.from(this.categoryMap.entries()).map(([cat, services]) => ({
        category: cat,
        count: services.length
      }))
    });
  }

  /**
   * Register core services (Database, Settings, User, etc.)
   */
  private registerCoreServices(): void {
    // Secure Storage Service - First, as it's needed for database encryption
    this.register({
      id: 'secureStorageService',
      factory: () => {
        return SecureStorageService.getInstance();
      },
      description: 'Secure storage for encryption keys',
      tags: ['core', 'security']
    }, ServiceCategory.CORE);

    // Database Service - Core dependency for most services
    this.register({
      id: 'db',
      factory: async () => {
        const instance = await DatabaseService.getInstance();
        await instance.initialize();
        return instance;
      },
      dependencies: ['secureStorageService'],
      description: 'SQLite database service',
      tags: ['core', 'persistence']
    }, ServiceCategory.CORE);

    // Settings Service - Critical for application configuration
    this.register({
      id: 'settingsService',
      factory: (db) => {
        return new SettingsService(db);
      },
      dependencies: ['db'],
      description: 'Application settings management',
      tags: ['core', 'configuration']
    }, ServiceCategory.CORE);

    // User Service - Core identity management
    this.register({
      id: 'userService',
      factory: (db, settingsService) => {
        return new UserService(db, settingsService);
      },
      dependencies: ['db', 'settingsService'],
      description: 'User identity and profile management',
      tags: ['core', 'identity']
    }, ServiceCategory.CORE);

  }

  /**
   * Register business logic services
   */
  private registerBusinessServices(): void {
    // Contact Service - Core business entity
    this.register({
      id: 'baseContactService',
      factory: (db) => {
        return new ContactService(db);
      },
      dependencies: ['db'],
      description: 'Base contact management service',
      tags: ['business', 'contacts']
    }, ServiceCategory.BUSINESS);

    // Company Service
    this.register({
      id: 'companyService',
      factory: (db) => {
        return new CompanyService(db);
      },
      dependencies: ['db'],
      description: 'Company management service',
      tags: ['business', 'companies']
    }, ServiceCategory.BUSINESS);

    // Knowledge Graph Service - Optional but important for relationships
    this.register({
      id: 'knowledgeGraphService',
      factory: (db) => {
        return new KnowledgeGraphService(db);
      },
      dependencies: ['db'],
      optional: true,
      fallback: () => null,
      description: 'Entity relationships and graph analysis',
      tags: ['business', 'ai', 'relationships']
    }, ServiceCategory.BUSINESS);

    // Enhanced Contact Service - Wraps base service with AI features
    this.register({
      id: 'contactService',
      factory: (baseContactService, knowledgeGraphService) => {
        return new EnhancedContactService(baseContactService, knowledgeGraphService);
      },
      dependencies: ['baseContactService', 'knowledgeGraphService'],
      description: 'Enhanced contact service with AI capabilities',
      tags: ['business', 'contacts', 'ai']
    }, ServiceCategory.BUSINESS);

    // Reporting Service
    this.register({
      id: 'reportingService',
      factory: (db, contactService) => {
        return new ReportingService(db, contactService);
      },
      dependencies: ['db', 'contactService'],
      description: 'Analytics and reporting service',
      tags: ['business', 'analytics']
    }, ServiceCategory.BUSINESS);
  }

  /**
   * Register integration services
   */
  private registerIntegrationServices(): void {
    // Gmail Service
    this.register({
      id: 'gmailService',
      factory: () => {
        const { GmailService } = require('../GmailService');
        return new GmailService();
      },
      optional: true,
      backgroundInit: true,
      description: 'Gmail integration service',
      tags: ['integration', 'email']
    }, ServiceCategory.INTEGRATION);

    // LinkedIn Service
    this.register({
      id: 'linkedInService',
      factory: (settingsService, contactService) => {
        const LinkedInService = require('../linkedin/LinkedInService').default;
        return new LinkedInService(settingsService, contactService);
      },
      dependencies: ['settingsService', 'contactService'],
      optional: true,
      backgroundInit: true,
      description: 'LinkedIn integration service',
      tags: ['integration', 'social']
    }, ServiceCategory.INTEGRATION);

    // Public LinkedIn Scraper Service
    this.register({
      id: 'publicLinkedInScraperService',
      factory: (settingsService) => {
        const { PublicLinkedInScraperService } = require('../linkedin/PublicLinkedInScraperService');
        return new PublicLinkedInScraperService(settingsService);
      },
      dependencies: ['settingsService'],
      optional: true,
      backgroundInit: true,
      description: 'Public LinkedIn profile scraping',
      tags: ['integration', 'scraping']
    }, ServiceCategory.INTEGRATION);

    // Enhanced LinkedIn Scraper Service
    this.register({
      id: 'linkedInScraperService',
      factory: () => {
        const { EnhancedLinkedInScraperService } = require('../linkedin/EnhancedLinkedInScraperService');
        return new EnhancedLinkedInScraperService();
      },
      optional: true,
      backgroundInit: true,
      description: 'Enhanced LinkedIn scraping with automation',
      tags: ['integration', 'scraping', 'automation']
    }, ServiceCategory.INTEGRATION);
  }

  /**
   * Register utility services (cross-cutting concerns)
   */
  private registerUtilityServices(): void {
    // Biometric Authentication Service
    this.register({
      id: 'biometricAuthenticationService',
      factory: (db) => {
        const BiometricAuthenticationService = require('../BiometricAuthenticationService').default;
        return new BiometricAuthenticationService(db);
      },
      dependencies: ['db'],
      optional: true,
      backgroundInit: true,
      description: 'Biometric authentication for secure operations',
      tags: ['utility', 'security', 'authentication']
    }, ServiceCategory.UTILITY);

    // Analytics Service
    this.register({
      id: 'analyticsService',
      factory: (settingsService) => {
        const { AnalyticsService } = require('../AnalyticsService');
        return new AnalyticsService(settingsService);
      },
      dependencies: ['settingsService'],
      optional: true,
      backgroundInit: true,
      description: 'Application analytics and usage tracking',
      tags: ['utility', 'analytics']
    }, ServiceCategory.UTILITY);

    // PostHog Analytics Service
    this.register({
      id: 'postHogAnalyticsService',
      factory: (settingsService) => {
        const { PostHogAnalyticsService } = require('../PostHogAnalyticsService');
        return new PostHogAnalyticsService(settingsService);
      },
      dependencies: ['settingsService'],
      optional: true,
      backgroundInit: true,
      description: 'PostHog analytics integration',
      tags: ['utility', 'analytics', 'posthog']
    }, ServiceCategory.UTILITY);

    // Performance Monitoring Service
    this.register({
      id: 'performanceMonitoringService',
      factory: (settingsService) => {
        const { PerformanceMonitoringService } = require('../PerformanceMonitoringService');
        return new PerformanceMonitoringService(settingsService);
      },
      dependencies: ['settingsService'],
      optional: true,
      backgroundInit: true,
      description: 'Application performance monitoring',
      tags: ['utility', 'performance', 'monitoring']
    }, ServiceCategory.UTILITY);

    // Contact Creation Monitoring Service
    this.register({
      id: 'contactCreationMonitoringService',
      factory: () => {
        const { ContactCreationMonitoringService } = require('../monitoring/ContactCreationMonitoringService');
        return new ContactCreationMonitoringService();
      },
      optional: true,
      description: 'Contact creation process monitoring',
      tags: ['utility', 'monitoring', 'contacts']
    }, ServiceCategory.UTILITY);

    // Opik Service
    this.register({
      id: 'opikService',
      factory: (settingsService) => {
        const { OpikService } = require('../OpikService');
        return new OpikService(settingsService);
      },
      dependencies: ['settingsService'],
      optional: true,
      backgroundInit: true,
      description: 'Opik LLM monitoring and evaluation',
      tags: ['utility', 'ai', 'monitoring']
    }, ServiceCategory.UTILITY);
  }

  /**
   * Register optional services (AI, Vector, etc.)
   */
  private registerOptionalServices(): void {
    // Transformers Service - Heavy, defer to background
    this.register({
      id: 'transformersService',
      factory: () => {
        const TransformersService = require('../TransformersService').default;
        return new TransformersService({
          useLocalModels: true,
          modelName: 'Xenova/all-MiniLM-L6-v2',
          cacheDir: './ai-models-cache'
        });
      },
      optional: true,
      backgroundInit: true,
      description: 'Local transformer models for embeddings',
      tags: ['optional', 'ai', 'transformers']
    }, ServiceCategory.OPTIONAL);

    // Embeddings Service - Depends on Transformers
    this.register({
      id: 'embeddingsService',
      factory: (transformersService) => {
        const { EmbeddingsService } = require('../EmbeddingsService');
        return new EmbeddingsService(transformersService, 'Xenova/all-MiniLM-L6-v2');
      },
      dependencies: ['transformersService'],
      optional: true,
      backgroundInit: true,
      description: 'Text embedding generation service',
      tags: ['optional', 'ai', 'embeddings']
    }, ServiceCategory.OPTIONAL);

    // Vector Store Service
    this.register({
      id: 'vectorStoreService',
      factory: async () => {
        const VectorStoreService = require('../vector/VectorStoreService').default;
        const instance = new VectorStoreService();
        await instance.initialize('Xenova/all-MiniLM-L6-v2', 384);
        return instance;
      },
      optional: true,
      backgroundInit: true,
      description: 'Vector database for similarity search',
      tags: ['optional', 'ai', 'vector-db']
    }, ServiceCategory.OPTIONAL);

    // AI Service - Can work with API models initially
    this.register({
      id: 'aiService',
      factory: (settingsService, transformersService) => {
        const AIService = require('../AIService').default;
        return new AIService(settingsService, transformersService);
      },
      dependencies: ['settingsService', 'transformersService'],
      optional: true,
      description: 'AI service for contact enhancement and analysis',
      tags: ['optional', 'ai', 'llm']
    }, ServiceCategory.OPTIONAL);

    // Prompt Manager
    this.register({
      id: 'promptManager',
      factory: async () => {
        const PromptManager = require('../PromptManager').default;
        const instance = new PromptManager();
        await instance.initialize();
        return instance;
      },
      optional: true,
      description: 'LLM prompt management and templating',
      tags: ['optional', 'ai', 'prompts']
    }, ServiceCategory.OPTIONAL);

    // Contact Vector Deduplication Service
    this.register({
      id: 'contactVectorDeduplicationService',
      factory: (embeddingsService, vectorStoreService, contactService, contactCreationMonitoringService) => {
        const { ContactVectorDeduplicationService } = require('../contact/ContactVectorDeduplicationService');
        return new ContactVectorDeduplicationService(
          embeddingsService,
          vectorStoreService,
          contactService,
          contactCreationMonitoringService
        );
      },
      dependencies: ['embeddingsService', 'vectorStoreService', 'contactService', 'contactCreationMonitoringService'],
      optional: true,
      backgroundInit: true,
      description: 'Vector-based contact deduplication',
      tags: ['optional', 'ai', 'deduplication']
    }, ServiceCategory.OPTIONAL);

    // Contact Deduplication Service (LLM-based)
    this.register({
      id: 'contactDeduplicationService',
      factory: (promptManager, aiService, contactService, contactCreationMonitoringService, vectorStoreService, embeddingsService, contactVectorDeduplicationService) => {
        const { ContactDeduplicationService } = require('../contact/ContactDeduplicationService');
        return new ContactDeduplicationService(
          promptManager,
          aiService,
          contactService,
          contactCreationMonitoringService,
          vectorStoreService,
          embeddingsService,
          contactVectorDeduplicationService
        );
      },
      dependencies: ['promptManager', 'aiService', 'contactService', 'contactCreationMonitoringService', 'vectorStoreService', 'embeddingsService', 'contactVectorDeduplicationService'],
      optional: true,
      description: 'LLM-powered contact deduplication',
      tags: ['optional', 'ai', 'deduplication']
    }, ServiceCategory.OPTIONAL);

    // Contact Workflow Orchestrator
    this.register({
      id: 'contactWorkflowOrchestrator',
      factory: (contactService, companyService, knowledgeGraphService, contactDeduplicationService) => {
        const { ContactWorkflowOrchestrator } = require('../contact/ContactWorkflowOrchestrator');
        return new ContactWorkflowOrchestrator(
          contactService,
          companyService,
          knowledgeGraphService,
          contactDeduplicationService
        );
      },
      dependencies: ['contactService', 'companyService', 'knowledgeGraphService', 'contactDeduplicationService'],
      optional: true,
      description: 'Contact creation and management workflows',
      tags: ['optional', 'workflow', 'orchestration']
    }, ServiceCategory.OPTIONAL);

    // Sync Service
    this.register({
      id: 'syncService',
      factory: () => {
        const SyncService = require('../SyncService').default;
        return new SyncService();
      },
      optional: true,
      backgroundInit: true,
      description: 'Data synchronization service',
      tags: ['optional', 'sync']
    }, ServiceCategory.OPTIONAL);

    // Payment Service
    this.register({
      id: 'paymentService',
      factory: () => {
        const PaymentService = require('../PaymentService').default;
        return new PaymentService();
      },
      optional: true,
      backgroundInit: true,
      description: 'Subscription and payment processing',
      tags: ['optional', 'payments']
    }, ServiceCategory.OPTIONAL);

    // Agent Manager
    this.register({
      id: 'agentManager',
      factory: () => {
        const AgentManager = require('../agents/AgentManager').default;
        return new AgentManager();
      },
      optional: true,
      backgroundInit: true,
      description: 'AI agent management and orchestration',
      tags: ['optional', 'ai', 'agents']
    }, ServiceCategory.OPTIONAL);
  }

  /**
   * Get services by category
   */
  getServicesByCategory(category: ServiceCategory): string[] {
    return this.categoryMap.get(category) || [];
  }

  /**
   * Get core services that must be initialized synchronously
   */
  getCoreServices(): string[] {
    return this.getServicesByCategory(ServiceCategory.CORE);
  }

  /**
   * Get services that can be initialized in background
   */
  getBackgroundServices(): string[] {
    const backgroundServices: string[] = [];
    
    for (const [serviceId, config] of this.serviceConfigs) {
      if (config.backgroundInit) {
        backgroundServices.push(serviceId);
      }
    }
    
    return backgroundServices;
  }

  /**
   * Get optional services
   */
  getOptionalServices(): string[] {
    const optionalServices: string[] = [];
    
    for (const [serviceId, config] of this.serviceConfigs) {
      if (config.optional) {
        optionalServices.push(serviceId);
      }
    }
    
    return optionalServices;
  }

  /**
   * Create Services interface compatible object
   */
  async createServicesObject(): Promise<Services> {
    const services: Partial<Services> = {};

    // Initialize all registered services
    for (const serviceId of this.serviceConfigs.keys()) {
      try {
        services[serviceId as keyof Services] = await this.container.resolve(serviceId);
      } catch (error) {
        const config = this.serviceConfigs.get(serviceId);
        if (!config?.optional) {
          logger.error(`Failed to resolve required service ${serviceId}`, { error });
          throw error;
        } else {
          logger.warn(`Failed to resolve optional service ${serviceId}`, { error });
          services[serviceId as keyof Services] = null;
        }
      }
    }

    return services as Services;
  }

  /**
   * Get service registration info
   */
  getServiceInfo(serviceId: string): ServiceConfig | undefined {
    return this.serviceConfigs.get(serviceId);
  }

  /**
   * Get registry statistics
   */
  getStats() {
    return {
      totalServices: this.serviceConfigs.size,
      categories: Array.from(this.categoryMap.entries()).map(([category, services]) => ({
        category,
        count: services.length,
        services
      })),
      optionalServices: this.getOptionalServices().length,
      backgroundServices: this.getBackgroundServices().length
    };
  }
}

export default ServiceRegistry;