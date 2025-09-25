/* eslint-disable max-lines */
/**
 * Service Registry
 *
 * Centralized registration of all application services with proper dependency mapping
 * and configuration. This replaces the manual service management in serviceManager.ts
 */

import { DIContainer, ServiceLifecycle, ServiceFactory } from './DIContainer';
import { Services } from '../../types/services';
import { logger } from '../../utils/logger';
import { SecureStorageService } from '../security/SecureStorageService';
import DatabaseService from '../database';
import SettingsService from '../SettingsService';
import UserService from '../UserService';
// Import simplified contact services
import { ContactCoreService } from '../contact-simplified/ContactCoreService';
import { ContactDeduplicationService as SimplifiedContactDeduplicationService } from '../contact-simplified/ContactDeduplicationService';
import { ContactIntelligenceService as SimplifiedContactIntelligenceService } from '../contact-simplified/ContactIntelligenceService';
import { ContactKnowledgeGraphAdapter } from '../contact-simplified/ContactKnowledgeGraphAdapter';
import { ContactWorkflowOrchestrator as SimplifiedContactWorkflowOrchestrator } from '../contact-simplified/ContactWorkflowOrchestrator';
import { ContactService } from '../contact-simplified/ContactServiceFacade';

// Other business services
import { CompanyService } from '../company/CompanyService';
import { CompanyDeduplicationService } from '../company/CompanyDeduplicationService';
import { CompanyIntelligenceService } from '../company/CompanyIntelligenceService';
import { TaggingService } from '../tagging/TaggingService';
import KnowledgeGraphService from '../KnowledgeGraphService';
import ReportingService from '../ReportingService';

// Import Knowledge Graph services
import { EntityService } from '../kg/EntityService';
import { RelationshipService as KGRelationshipService } from '../kg/RelationshipService';
import { SearchService } from '../kg/SearchService';
import { IntelligenceService } from '../kg/IntelligenceService';
import { WorkflowService } from '../kg/WorkflowService';
import { SettingsService as KGSettingsService } from '../kg/SettingsService';
import { UserService as KGUserService } from '../kg/UserService';

// Import all services that were being dynamically loaded
import { GmailService } from '../gmail/index';
import { PublicLinkedInScraperService } from '../linkedin/PublicLinkedInScraperService';
import BiometricAuthenticationService from '../security/BiometricAuthenticationService';
// import { AnalyticsService } from '../AnalyticsService';
import { PostHogAnalyticsService } from '../analytics/PostHogAnalyticsService';
// import { PerformanceMonitoringService } from '../PerformanceMonitoringService';
import { OpikService } from '../observability/OpikService';
import { TransformersService } from '../ai/TransformersService';
import SyncService from '../sync/SyncService';
import PaymentService from '../PaymentService';
import { EmbeddingsService } from '../ai/EmbeddingsService';
import VectorStoreService from '../vector/VectorStoreService';
import { ContactVectorDeduplicationService } from '../contact/ContactVectorDeduplicationService';
import AgentManager from '../agents/AgentManager';
import { PrivacyCompliantAnalyticsService } from '../analytics/PrivacyCompliantAnalyticsService';
import { RelationshipIntelligenceService } from '../RelationshipIntelligenceService';
import { RelationshipService } from '../RelationshipService';
import AIService from '../ai/AIService';
// import { ReminderService } from '../ReminderService';
import PromptManager from '../ai/PromptManager';
import { ContactCreationMonitoringService } from '../monitoring/ContactCreationMonitoringService';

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
  CORE = 'core', // Critical services (Database, Settings, etc.)

  BUSINESS = 'business', // Business logic services

  INTEGRATION = 'integration', // External integrations

  UTILITY = 'utility', // Cross-cutting concerns

  OPTIONAL = 'optional', // Optional/enhancement services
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
  register(
    config: ServiceConfig,
    category: ServiceCategory = ServiceCategory.BUSINESS
  ): void {
    // Store configuration
    this.serviceConfigs.set(config.id, config);

    // Add to category
    const categoryServices = this.categoryMap.get(category) || [];
    categoryServices.push(config.id);
    this.categoryMap.set(category, categoryServices);

    // Register in DI container
    this.container.register(config.id, config.factory, {
      dependencies: config.dependencies || [],
      lifecycle: config.lifecycle || ServiceLifecycle.SINGLETON,
      metadata: {
        description: config.description,
        tags: config.tags,
        optional: config.optional,
        fallback: config.fallback,
      },
    });

    logger.debug(`Registered service ${config.id}`, {
      category,
      dependencies: config.dependencies,
      optional: config.optional,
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
      categories: Array.from(this.categoryMap.entries()).map(
        ([cat, services]) => ({
          category: cat,
          count: services.length,
        })
      ),
    });
  }

  /**
   * Register core services (Database, Settings, User, etc.)
   */
  private registerCoreServices(): void {
    // Secure Storage Service - First, as it's needed for database encryption
    this.register(
      {
        id: 'secureStorageService',
        factory: () => {
          return SecureStorageService.getInstance();
        },
        description: 'Secure storage for encryption keys',
        tags: ['core', 'security'],
      },
      ServiceCategory.CORE
    );

    // Database Service - Core dependency for most services
    this.register(
      {
        id: 'db',
        factory: async () => {
          const instance = await DatabaseService.getInstance();
          await instance.initialize();
          return instance;
        },
        dependencies: ['secureStorageService'],
        description: 'SQLite database service',
        tags: ['core', 'persistence'],
      },
      ServiceCategory.CORE
    );

    // Settings Service - Critical for application configuration
    this.register(
      {
        id: 'settingsService',
        factory: (db) => {
          return new SettingsService(db);
        },
        dependencies: ['db'],
        description: 'Application settings management',
        tags: ['core', 'configuration'],
      },
      ServiceCategory.CORE
    );

    // User Service - Core identity management
    this.register(
      {
        id: 'userService',
        factory: (db, settingsService) => {
          return new UserService(db, settingsService);
        },
        dependencies: ['db', 'settingsService'],
        description: 'User identity and profile management',
        tags: ['core', 'identity'],
      },
      ServiceCategory.CORE
    );
  }

  /**
   * Register business logic services
   */
  private registerBusinessServices(): void {
    // ============================================
    // Simplified Contact Services
    // ============================================

    // 1. ContactCoreService - Foundation layer for all contact operations
    this.register(
      {
        id: 'contactCoreService',
        factory: (db) => {
          return new ContactCoreService(db);
        },
        dependencies: ['db'],
        description: 'Core contact CRUD operations and basic management',
        tags: ['contact', 'core', 'crud'],
      },
      ServiceCategory.BUSINESS
    );

    // 2. ContactDeduplicationService - Fuzzy and vector-based deduplication
    this.register(
      {
        id: 'contactDeduplicationService',
        factory: (
          contactCoreService,
          embeddingsService,
          vectorStoreService,
          aiService
        ) => {
          return new SimplifiedContactDeduplicationService(
            contactCoreService,
            embeddingsService,
            vectorStoreService,
            aiService
          );
        },
        dependencies: ['contactCoreService'],
        optional: false, // Always available with graceful degradation
        backgroundInit: false,
        description:
          'Contact deduplication with fuzzy matching and optional vector similarity',
        tags: ['contact', 'deduplication', 'fuzzy-matching'],
      },
      ServiceCategory.BUSINESS
    );

    // 3. ContactIntelligenceService - AI-powered enhancements
    this.register(
      {
        id: 'contactIntelligenceService',
        factory: (contactCoreService, aiService, companyService) => {
          return new SimplifiedContactIntelligenceService(
            contactCoreService,
            aiService,
            companyService
          );
        },
        dependencies: ['contactCoreService'],
        optional: false, // Always available with graceful degradation
        backgroundInit: false,
        description: 'AI-powered contact enhancement and intelligence',
        tags: ['contact', 'intelligence', 'ai', 'enhancement'],
      },
      ServiceCategory.BUSINESS
    );

    // Company Service (keep existing)
    this.register(
      {
        id: 'companyService',
        factory: (db) => {
          return new CompanyService(db);
        },
        dependencies: ['db'],
        description: 'Company management service',
        tags: ['business', 'companies'],
      },
      ServiceCategory.BUSINESS
    );

    // Company Deduplication Service (keep existing)
    this.register(
      {
        id: 'companyDeduplicationService',
        factory: (db) => {
          return new CompanyDeduplicationService(db);
        },
        dependencies: ['db'],
        description:
          'Company deduplication with fuzzy matching and vector similarity',
        tags: ['business', 'companies', 'deduplication'],
      },
      ServiceCategory.BUSINESS
    );

    // Knowledge Graph Service (keep existing)
    this.register(
      {
        id: 'knowledgeGraphService',
        factory: (db) => {
          return new KnowledgeGraphService(db);
        },
        dependencies: ['db'],
        optional: true,
        fallback: () => null,
        description: 'Entity relationships and graph analysis',
        tags: ['business', 'ai', 'relationships'],
      },
      ServiceCategory.BUSINESS
    );

    // 4. ContactKnowledgeGraphAdapter - Clean KG integration
    this.register(
      {
        id: 'contactKnowledgeGraphAdapter',
        factory: (contactCoreService, knowledgeGraphService) => {
          return new ContactKnowledgeGraphAdapter(
            contactCoreService,
            knowledgeGraphService
          );
        },
        dependencies: ['contactCoreService', 'knowledgeGraphService'],
        description: 'Knowledge Graph integration adapter for contacts',
        tags: ['contact', 'knowledge-graph', 'adapter'],
      },
      ServiceCategory.BUSINESS
    );

    // 5. ContactWorkflowOrchestrator - Business workflows
    this.register(
      {
        id: 'contactWorkflowOrchestrator',
        factory: (
          entityService,
          relationshipService,
          searchService,
          contactIntelligenceService,
          contactKnowledgeGraphAdapter,
          databaseService
        ) => {
          return new SimplifiedContactWorkflowOrchestrator(
            entityService,
            relationshipService,
            searchService,
            contactIntelligenceService,
            contactKnowledgeGraphAdapter,
            databaseService
          );
        },
        dependencies: [
          'entityService',
          'relationshipService',
          'searchService',
          'contactIntelligenceService',
          'contactKnowledgeGraphAdapter',
          'databaseService',
        ],
        description: 'Simplified contact workflow orchestration',
        tags: ['contact', 'workflow', 'orchestration'],
      },
      ServiceCategory.BUSINESS
    );

    // ContactService Facade - Backward compatibility
    this.register(
      {
        id: 'contactService',
        factory: (
          entityService,
          relationshipService,
          searchService,
          contactIntelligenceService,
          contactKnowledgeGraphAdapter,
          simplifiedContactWorkflowOrchestrator
        ) => {
          return new ContactService(
            entityService,
            relationshipService,
            searchService,
            contactIntelligenceService,
            contactKnowledgeGraphAdapter,
            simplifiedContactWorkflowOrchestrator
          );
        },
        dependencies: [
          'entityService',
          'relationshipService',
          'searchService',
          'contactIntelligenceService',
          'contactKnowledgeGraphAdapter',
          'simplifiedContactWorkflowOrchestrator',
        ],
        description: 'Contact service facade for backward compatibility',
        tags: ['contact', 'facade', 'legacy-api'],
      },
      ServiceCategory.BUSINESS
    );

    // Keep baseContactService as alias for contactService for backward compatibility
    this.register(
      {
        id: 'baseContactService',
        factory: (contactService) => contactService,
        dependencies: ['contactService'],
        description: 'Alias for contactService (backward compatibility)',
        tags: ['contact', 'alias'],
      },
      ServiceCategory.BUSINESS
    );

    // Reporting Service
    this.register(
      {
        id: 'reportingService',
        factory: (db, contactService) => {
          return new ReportingService(db, contactService);
        },
        dependencies: ['db', 'contactService'],
        description: 'Analytics and reporting service',
        tags: ['business', 'analytics'],
      },
      ServiceCategory.BUSINESS
    );

    // Tagging Service - Contact and company tagging with AI-powered auto-tagging
    this.register(
      {
        id: 'taggingService',
        factory: (
          db,
          companyService,
          contactService,
          knowledgeGraphService
        ) => {
          const service = new TaggingService(db);
          // Set service dependencies for integration
          service.setServices({
            companyService,
            contactService,
            knowledgeGraphService,
          });
          return service;
        },
        dependencies: [
          'db',
          'companyService',
          'contactService',
          'knowledgeGraphService',
        ],
        description: 'Tag management with auto-tagging and clustering',
        tags: ['business', 'tagging', 'ai'],
      },
      ServiceCategory.BUSINESS
    );

    // Company Intelligence Service - Duplicate detection and intelligent merging
    this.register(
      {
        id: 'companyIntelligenceService',
        factory: (db, knowledgeGraphService, taggingService) => {
          const service = new CompanyIntelligenceService(db);
          // Set service dependencies for deep integration
          service.setServices({
            knowledgeGraphService,
            taggingService,
          });
          return service;
        },
        dependencies: ['db', 'knowledgeGraphService', 'taggingService'],
        description: 'Company duplicate detection and intelligent analysis',
        tags: ['business', 'companies', 'intelligence'],
      },
      ServiceCategory.BUSINESS
    );

    // Relationship Service - Core relationship management
    this.register(
      {
        id: 'relationshipService',
        factory: (db) => {
          return new RelationshipService(db);
        },
        dependencies: ['db'],
        description:
          'Entity relationship management with knowledge graph backend',
        tags: ['business', 'relationships', 'entities'],
      },
      ServiceCategory.BUSINESS
    );

    // ============================================
    // Knowledge Graph Core Services (7 services)
    // ============================================

    // 1. EntityService - Manages all entity CRUD operations
    this.register(
      {
        id: 'kgEntityService',
        factory: (db) => {
          return new EntityService(db);
        },
        dependencies: ['db'],
        description: 'Knowledge Graph entity CRUD operations',
        tags: ['kg', 'entities', 'core'],
      },
      ServiceCategory.BUSINESS
    );

    // 2. RelationshipService - KG relationship management (separate from legacy RelationshipService)
    this.register(
      {
        id: 'kgRelationshipService',
        factory: (db) => {
          return new KGRelationshipService(db);
        },
        dependencies: ['db'],
        description: 'Knowledge Graph relationship management',
        tags: ['kg', 'relationships', 'core'],
      },
      ServiceCategory.BUSINESS
    );

    // 3. SearchService - Unified search across the knowledge graph
    this.register(
      {
        id: 'kgSearchService',
        factory: (db) => {
          return new SearchService(db);
        },
        dependencies: ['db'],
        description: 'Knowledge Graph unified search service',
        tags: ['kg', 'search', 'core'],
      },
      ServiceCategory.BUSINESS
    );

    // 4. IntelligenceService - AI features for the knowledge graph
    this.register(
      {
        id: 'kgIntelligenceService',
        factory: (
          db,
          kgEntityService,
          kgRelationshipService,
          kgSearchService
        ) => {
          return new IntelligenceService(
            db,
            kgEntityService,
            kgRelationshipService,
            kgSearchService
          );
        },
        dependencies: [
          'db',
          'kgEntityService',
          'kgRelationshipService',
          'kgSearchService',
        ],
        optional: false, // Service provides graceful degradation
        description: 'Knowledge Graph AI and intelligence features',
        tags: ['kg', 'intelligence', 'ai'],
      },
      ServiceCategory.BUSINESS
    );

    // 5. WorkflowService - Business workflows for the knowledge graph
    this.register(
      {
        id: 'kgWorkflowService',
        factory: (
          db,
          kgEntityService,
          kgRelationshipService,
          kgSearchService,
          kgIntelligenceService
        ) => {
          return new WorkflowService(
            db,
            kgEntityService,
            kgRelationshipService,
            kgSearchService,
            kgIntelligenceService
          );
        },
        dependencies: [
          'db',
          'kgEntityService',
          'kgRelationshipService',
          'kgSearchService',
          'kgIntelligenceService',
        ],
        description: 'Knowledge Graph business workflows',
        tags: ['kg', 'workflows', 'business'],
      },
      ServiceCategory.BUSINESS
    );

    // 6. SettingsService - KG-based settings management (separate from core SettingsService)
    this.register(
      {
        id: 'kgSettingsService',
        factory: (db, kgEntityService) => {
          return new KGSettingsService(db, kgEntityService);
        },
        dependencies: ['db', 'kgEntityService'],
        description: 'Knowledge Graph settings management',
        tags: ['kg', 'settings', 'configuration'],
      },
      ServiceCategory.BUSINESS
    );

    // 7. UserService - KG-based user management (separate from core UserService)
    this.register(
      {
        id: 'kgUserService',
        factory: (db, kgEntityService, settingsService) => {
          return new KGUserService(db, kgEntityService, settingsService);
        },
        dependencies: ['db', 'kgEntityService', 'settingsService'],
        description: 'Knowledge Graph user management',
        tags: ['kg', 'users', 'identity'],
      },
      ServiceCategory.BUSINESS
    );
  }

  /**
   * Register integration services
   */
  private registerIntegrationServices(): void {
    // Gmail Service
    this.register(
      {
        id: 'gmailService',
        factory: () => {
          logger.info(
            'Gmail service factory called - instantiating GmailService'
          );
          try {
            const service = new GmailService();
            logger.info('Gmail service created successfully', {
              serviceType: service.constructor.name,
              hasService: !!service,
            });
            return service;
          } catch (error) {
            logger.error('Failed to create Gmail service, using fallback', {
              error,
            });
            // Return a minimal stub service that won't break IPC handlers
            return {
              initialized: false,
              isReady: () => false,
              initialize: () => Promise.resolve(),
              startOAuthFlow: () =>
                Promise.reject(new Error('Gmail service not available')),
              getConnectionStatus: () => Promise.resolve({ connected: false }),
              getContactSuggestions: () => Promise.resolve([]),
              syncContactInteractions: () =>
                Promise.resolve({
                  emailInteractions: 0,
                  calendarInteractions: 0,
                  matchedContacts: 0,
                  errors: ['Gmail service not available'],
                }),
              disconnect: () => Promise.resolve(),
              healthCheck: () =>
                Promise.resolve({
                  healthy: false,
                  services: {},
                  errors: ['Gmail service not initialized'],
                }),
            };
          }
        },
        optional: true, // Make it optional for production resilience
        backgroundInit: false, // Already set correctly - needed for IPC handlers
        description: 'Gmail integration service',
        tags: ['integration', 'email'],
      },
      ServiceCategory.INTEGRATION
    );

    // Public LinkedIn Scraper Service
    this.register(
      {
        id: 'publicLinkedInScraperService',
        factory: (settingsService) => {
          return new PublicLinkedInScraperService(settingsService);
        },
        dependencies: ['settingsService'],
        optional: true,
        backgroundInit: true,
        description: 'Public LinkedIn profile scraping',
        tags: ['integration', 'scraping'],
      },
      ServiceCategory.INTEGRATION
    );
  }

  /**
   * Register utility services (cross-cutting concerns)
   */
  private registerUtilityServices(): void {
    // Biometric Authentication Service
    this.register(
      {
        id: 'biometricAuthenticationService',
        factory: (db) => {
          return new BiometricAuthenticationService(db);
        },
        dependencies: ['db'],
        optional: true,
        backgroundInit: true,
        description: 'Biometric authentication for secure operations',
        tags: ['utility', 'security', 'authentication'],
      },
      ServiceCategory.UTILITY
    );

    // Privacy-Compliant Analytics Service (replaces AnalyticsService, PostHogAnalyticsService, and PerformanceMonitoringService)
    this.register(
      {
        id: 'analyticsService',
        factory: (settingsService, postHogAnalyticsService) => {
          return new PrivacyCompliantAnalyticsService(
            settingsService,
            postHogAnalyticsService
          );
        },
        dependencies: ['settingsService', 'postHogAnalyticsService'],
        optional: true,
        backgroundInit: false, // Initialize with essential services so consent date is available for UI
        description: 'GDPR-compliant analytics with minimal data collection',
        tags: ['utility', 'analytics', 'privacy', 'gdpr'],
      },
      ServiceCategory.UTILITY
    );

    // PostHog Analytics Service (kept as dependency for PrivacyCompliantAnalyticsService)
    this.register(
      {
        id: 'postHogAnalyticsService',
        factory: (settingsService) => {
          return new PostHogAnalyticsService(settingsService);
        },
        dependencies: ['settingsService'],
        optional: true,
        backgroundInit: false, // Initialize with essential services as dependency for analyticsService
        description: 'PostHog analytics integration (privacy-controlled)',
        tags: ['utility', 'analytics', 'posthog'],
      },
      ServiceCategory.UTILITY
    );

    // Contact Creation Monitoring Service
    this.register(
      {
        id: 'contactCreationMonitoringService',
        factory: () => {
          return new ContactCreationMonitoringService();
        },
        optional: true,
        description: 'Contact creation process monitoring',
        tags: ['utility', 'monitoring', 'contacts'],
      },
      ServiceCategory.UTILITY
    );

    // Opik Service - now with privacy compliance
    this.register(
      {
        id: 'opikService',
        factory: (settingsService, analyticsService) => {
          return new OpikService(settingsService, analyticsService);
        },
        dependencies: ['settingsService', 'analyticsService'],
        optional: true,
        backgroundInit: true,
        description:
          'Privacy-compliant Opik LLM monitoring with consent checking',
        tags: ['utility', 'ai', 'monitoring', 'privacy'],
      },
      ServiceCategory.UTILITY
    );

    // Prompt Manager - needed for IPC handlers
    this.register(
      {
        id: 'promptManager',
        factory: async () => {
          const instance = new PromptManager();
          await instance.initialize();
          return instance;
        },
        optional: true,
        backgroundInit: false,
        description: 'LLM prompt management and templating',
        tags: ['utility', 'ai', 'prompts'],
      },
      ServiceCategory.UTILITY
    );
  }

  /**
   * Register optional services (AI, Vector, etc.)
   */
  // eslint-disable-next-line max-lines-per-function
  private registerOptionalServices(): void {
    // Transformers Service - Heavy, defer to background
    this.register(
      {
        id: 'transformersService',
        factory: () => {
          return new TransformersService({
            useLocalModels: true,
            modelName: 'Xenova/all-MiniLM-L6-v2',
            cacheDir: './ai-models-cache',
          });
        },
        optional: true,
        backgroundInit: true,
        description: 'Local transformer models for embeddings',
        tags: ['optional', 'ai', 'transformers'],
      },
      ServiceCategory.OPTIONAL
    );

    // Embeddings Service - Depends on Transformers
    this.register(
      {
        id: 'embeddingsService',
        factory: (transformersService) => {
          return new EmbeddingsService(
            transformersService,
            'Xenova/all-MiniLM-L6-v2'
          );
        },
        dependencies: ['transformersService'],
        optional: true,
        backgroundInit: true,
        description: 'Text embedding generation service',
        tags: ['optional', 'ai', 'embeddings'],
      },
      ServiceCategory.OPTIONAL
    );

    // Vector Store Service
    this.register(
      {
        id: 'vectorStoreService',
        factory: async () => {
          const instance = new VectorStoreService();
          await instance.initialize('Xenova/all-MiniLM-L6-v2', 384);
          return instance;
        },
        optional: true,
        backgroundInit: true,
        description: 'Vector database for similarity search',
        tags: ['optional', 'ai', 'vector-db'],
      },
      ServiceCategory.OPTIONAL
    );

    // AI Service - Can work with API models initially
    this.register(
      {
        id: 'aiService',
        factory: (settingsService, transformersService, opikService) => {
          return new AIService(
            settingsService,
            transformersService,
            opikService
          );
        },
        dependencies: ['settingsService', 'transformersService', 'opikService'],
        optional: true,
        backgroundInit: true, // Initialize in background since it depends on heavy transformers
        description: 'AI service for contact enhancement and analysis',
        tags: ['optional', 'ai', 'llm'],
      },
      ServiceCategory.OPTIONAL
    );

    // Contact Vector Deduplication Service
    this.register(
      {
        id: 'contactVectorDeduplicationService',
        factory: (
          embeddingsService,
          vectorStoreService,
          contactService,
          contactCreationMonitoringService,
          aiService
        ) => {
          return new ContactVectorDeduplicationService(
            embeddingsService,
            vectorStoreService,
            contactService,
            contactCreationMonitoringService,
            aiService // Add AI service for LLM-based verification of borderline cases
          );
        },
        dependencies: [
          'embeddingsService',
          'vectorStoreService',
          'contactService',
          'contactCreationMonitoringService',
          'aiService',
        ],
        optional: true,
        backgroundInit: true,
        description: 'Vector-based contact deduplication',
        tags: ['optional', 'ai', 'deduplication'],
      },
      ServiceCategory.OPTIONAL
    );

    // Sync Service
    this.register(
      {
        id: 'syncService',
        factory: (db, settingsService) => {
          return new SyncService(db, settingsService);
        },
        dependencies: ['db', 'settingsService'],
        optional: true,
        backgroundInit: true,
        description: 'Data synchronization service',
        tags: ['optional', 'sync'],
      },
      ServiceCategory.OPTIONAL
    );

    // Payment Service
    this.register(
      {
        id: 'paymentService',
        factory: (settingsService) => {
          return new PaymentService(settingsService);
        },
        dependencies: ['settingsService'],
        optional: true,
        backgroundInit: true,
        description: 'Subscription and payment processing',
        tags: ['optional', 'payments'],
      },
      ServiceCategory.OPTIONAL
    );

    // Contact Intelligence Service already registered in business services section

    // Relationship Intelligence Service
    this.register(
      {
        id: 'relationshipIntelligenceService',
        factory: async (db, aiService, contactService, gmailService) => {
          const service = new RelationshipIntelligenceService(db);
          // Set service dependencies for integration
          service.setServices({
            aiService,
            contactService,
            gmailService,
          });
          await service.initialize();
          return service;
        },
        dependencies: ['db', 'aiService', 'contactService', 'gmailService'],
        optional: true,
        backgroundInit: true,
        description: 'AI-powered relationship analysis and network insights',
        tags: ['optional', 'ai', 'relationships', 'intelligence'],
      },
      ServiceCategory.OPTIONAL
    );

    // Agent Manager
    this.register(
      {
        id: 'agentManager',
        factory: (
          db,
          contactService,
          transformersService,
          publicLinkedInScraperService
        ) => {
          const servicesForAgent = {
            db,
            contactService,
            transformersService,
            linkedInScraperService: publicLinkedInScraperService,
          };
          return new AgentManager(servicesForAgent);
        },
        dependencies: [
          'db',
          'contactService',
          'transformersService',
          'publicLinkedInScraperService',
        ],
        optional: true,
        backgroundInit: true,
        description: 'AI agent management and orchestration',
        tags: ['optional', 'ai', 'agents'],
      },
      ServiceCategory.OPTIONAL
    );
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
        services[serviceId as keyof Services] =
          await this.container.resolve(serviceId);
      } catch (error) {
        const config = this.serviceConfigs.get(serviceId);
        if (!config?.optional) {
          logger.error(`Failed to resolve required service ${serviceId}`, {
            error,
          });
          throw error;
        } else {
          logger.warn(`Failed to resolve optional service ${serviceId}`, {
            error,
          });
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
      categories: Array.from(this.categoryMap.entries()).map(
        ([category, services]) => ({
          category,
          count: services.length,
          services,
        })
      ),
      optionalServices: this.getOptionalServices().length,
      backgroundServices: this.getBackgroundServices().length,
    };
  }

  /**
   * Get the underlying DI container
   */
  getContainer(): DIContainer {
    return this.container;
  }
}

export default ServiceRegistry;
