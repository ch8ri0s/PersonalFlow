/**
 * DI-Powered Service Manager
 * 
 * Replaces the manual service management in serviceManager.ts with a proper
 * Dependency Injection container. Provides the same interface for backward
 * compatibility while offering much better architecture underneath.
 */

import { DIContainer } from './DIContainer';
import { ServiceRegistry, ServiceCategory } from './ServiceRegistry';
import { Services } from '../../types/services';
import { logger } from '../../utils/logger';
import { sendProgressUpdate } from '../../electron/appSetup';
import { showErrorDialog } from '../../electron/windowManager';
import { ensureDatabaseConsistency } from '../../utils/ensureDatabaseConsistency';

export interface DIServiceManagerConfig {
  enableBackgroundInitialization: boolean;
  initializationTimeout: number;
  maxParallelInitialization: number;
  enableServiceMetrics: boolean;
}

export class DIServiceManager {
  private container: DIContainer;
  private registry: ServiceRegistry;
  private services: Partial<Services> = {};
  private isInitializing = false;
  private initializationComplete = false;
  private backgroundInitPromise: Promise<void> | null = null;

  private config: DIServiceManagerConfig = {
    enableBackgroundInitialization: true,
    initializationTimeout: 30000,
    maxParallelInitialization: 5,
    enableServiceMetrics: true
  };

  constructor(config?: Partial<DIServiceManagerConfig>) {
    if (config) {
      this.config = { ...this.config, ...config };
    }

    // Create DI container and registry
    this.container = new DIContainer({
      enableCircularDependencyDetection: true,
      enableServiceMetrics: this.config.enableServiceMetrics,
      initializationTimeout: this.config.initializationTimeout,
      gracefulShutdown: true
    });
    
    this.registry = new ServiceRegistry(this.container);
    
    logger.info('DI Service Manager initialized', { config: this.config });
  }

  /**
   * Initialize all services using dependency injection
   */
  async initializeServices(): Promise<boolean> {
    // Prevent concurrent initialization
    if (this.isInitializing) {
      logger.warn('Service initialization already in progress, waiting...');
      while (this.isInitializing && !this.initializationComplete) {
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
      return this.initializationComplete;
    }

    // If already initialized, return success
    if (this.initializationComplete) {
      logger.info('Services already initialized');
      return true;
    }

    this.isInitializing = true;
    const startTime = Date.now();

    try {
      // Pre-initialization checks
      this.progress(5, 'Checking database consistency');
      if (!(await ensureDatabaseConsistency())) {
        throw new Error('Database consistency check failed');
      }

      // Register all services in the DI container
      this.progress(10, 'Registering services');
      await this.registry.registerAllServices();

      // Initialize core services synchronously
      this.progress(20, 'Initializing core services');
      await this.initializeCoreServices();

      // Initialize essential business services
      this.progress(50, 'Initializing business services');
      await this.initializeEssentialServices();

      // Create services object for backward compatibility
      this.progress(70, 'Finalizing service setup');
      await this.createServicesObject();

      this.progress(90, 'Services ready');
      this.initializationComplete = true;

      const initTime = Date.now() - startTime;
      logger.info(`Core services initialized in ${initTime}ms - UI can start!`);

      // Start background initialization if enabled
      if (this.config.enableBackgroundInitialization) {
        this.progress(95, 'Starting background services');
        this.backgroundInitPromise = this.initializeBackgroundServices();
      }

      return true;
    } catch (error) {
      const err = error as Error;
      logger.error('Critical service initialization failed', { error: err });
      
      showErrorDialog(
        'Fatal Application Error',
        `A critical service failed to initialize: ${err.message}. The application cannot continue.`
      );
      
      this.initializationComplete = false;
      return false;
    } finally {
      this.isInitializing = false;
    }
  }

  /**
   * Initialize core services that must be available immediately
   */
  private async initializeCoreServices(): Promise<void> {
    const coreServices = this.registry.getCoreServices();
    logger.info('Initializing core services', { services: coreServices });

    // Initialize core services in dependency order
    for (const serviceId of coreServices) {
      try {
        this.progress(
          20 + (coreServices.indexOf(serviceId) / coreServices.length) * 20,
          `Initializing ${serviceId}...`
        );
        
        const service = await this.container.resolve(serviceId);
        this.services[serviceId as keyof Services] = service;
        
        logger.debug(`Core service ${serviceId} initialized`);
      } catch (error) {
        logger.error(`Failed to initialize core service ${serviceId}`, { error });
        throw error; // Core services are required
      }
    }
  }

  /**
   * Initialize essential business services
   */
  private async initializeEssentialServices(): Promise<void> {
    const essentialServices = [
      ...this.registry.getServicesByCategory(ServiceCategory.BUSINESS),
      ...this.registry.getServicesByCategory(ServiceCategory.UTILITY).filter(
        id => !this.registry.getBackgroundServices().includes(id)
      )
    ];

    logger.info('Initializing essential services', { services: essentialServices });

    // Initialize in parallel where possible, respecting dependencies
    for (const serviceId of essentialServices) {
      try {
        this.progress(
          50 + (essentialServices.indexOf(serviceId) / essentialServices.length) * 15,
          `Initializing ${serviceId}...`
        );

        const service = await this.container.resolve(serviceId);
        this.services[serviceId as keyof Services] = service;
        
        logger.debug(`Essential service ${serviceId} initialized`);
      } catch (error) {
        const config = this.registry.getServiceInfo(serviceId);
        if (config?.optional) {
          logger.warn(`Optional essential service ${serviceId} failed to initialize`, { error });
          this.services[serviceId as keyof Services] = null;
        } else {
          logger.error(`Failed to initialize essential service ${serviceId}`, { error });
          throw error;
        }
      }
    }
  }

  /**
   * Initialize background services (non-blocking)
   */
  private async initializeBackgroundServices(): Promise<void> {
    const backgroundServices = this.registry.getBackgroundServices();
    logger.info('🔄 Starting background initialization of services', { services: backgroundServices });

    // Add delay to let UI fully load first
    await new Promise(resolve => setTimeout(resolve, 2000));

    // Initialize services in batches to avoid overwhelming the system
    const batchSize = this.config.maxParallelInitialization;
    
    for (let i = 0; i < backgroundServices.length; i += batchSize) {
      const batch = backgroundServices.slice(i, i + batchSize);
      
      await Promise.allSettled(
        batch.map(async (serviceId) => {
          try {
            logger.info(`🔄 Initializing ${serviceId} in background...`);
            const service = await this.container.resolve(serviceId);
            this.services[serviceId as keyof Services] = service;
            logger.info(`✅ ${serviceId} initialized in background`);
          } catch (error) {
            logger.warn(`⚠️ Background service ${serviceId} failed to initialize`, { error });
            this.services[serviceId as keyof Services] = null;
          }
        })
      );

      // Small delay between batches to keep UI responsive
      if (i + batchSize < backgroundServices.length) {
        await new Promise(resolve => setTimeout(resolve, 500));
      }
    }

    // Update dependent services that might need these background services
    await this.updateDependentServices();

    logger.info('🎉 Background service initialization completed!');
  }

  /**
   * Update services that might benefit from newly initialized background services
   */
  private async updateDependentServices(): Promise<void> {
    // Update deduplication service with vector capabilities if available
    if (this.services.contactDeduplicationService && 
        this.services.vectorStoreService && 
        this.services.embeddingsService &&
        this.services.contactVectorDeduplicationService) {
      
      try {
        const dedupService = this.services.contactDeduplicationService as any;
        if (typeof dedupService.updateVectorServices === 'function') {
          dedupService.updateVectorServices(
            this.services.vectorStoreService,
            this.services.embeddingsService,
            this.services.contactVectorDeduplicationService
          );
          logger.info('✅ Enhanced deduplication service with vector capabilities');
        }
      } catch (error) {
        logger.warn('Failed to enhance deduplication service', { error });
      }
    }

    // Update AI service with transformers if available
    if (this.services.aiService && this.services.transformersService) {
      try {
        const aiService = this.services.aiService as any;
        if (typeof aiService.updateTransformersService === 'function') {
          aiService.updateTransformersService(this.services.transformersService);
          logger.info('✅ AI Service enhanced with local transformers capability');
        }
      } catch (error) {
        logger.warn('Failed to enhance AI service', { error });
      }
    }
  }

  /**
   * Create services object for backward compatibility
   */
  private async createServicesObject(): Promise<void> {
    // Ensure all service properties exist, even if null
    const serviceKeys: Array<keyof Services> = [
      'db', 'settingsService', 'userService', 'contactService', 'knowledgeGraphService',
      'aiService', 'syncService', 'linkedInService', 'linkedInScraperService',
      'publicLinkedInScraperService', 'paymentService', 'reportingService',
      'transformersService', 'agentManager', 'contactEnhancementService',
      'contactIntelligenceService', 'gmailService', 'analyticsService',
      'biometricAuthenticationService', 'opikService', 'postHogAnalyticsService',
      'relationshipIntelligenceService', 'secureStorageService', 'promptManager',
      'performanceMonitoringService', 'companyService', 'contactCreationMonitoringService',
      'embeddingsService', 'vectorStoreService', 'contactVectorDeduplicationService',
      'contactDeduplicationService', 'contactWorkflowOrchestrator'
    ];

    for (const key of serviceKeys) {
      if (!(key in this.services)) {
        this.services[key] = null;
      }
    }

    // Set up special aliases/mappings
    if (!this.services.contactEnhancementService && this.services.contactService) {
      // The enhanced contact service acts as the contact enhancement service
      this.services.contactEnhancementService = this.services.contactService as any;
    }

    logger.debug('Services object created for backward compatibility');
  }

  /**
   * Get all initialized services (backward compatibility)
   */
  getServices(): Services {
    return this.services as Services;
  }

  /**
   * Get a specific service by name
   */
  async getService<T>(serviceId: string): Promise<T | null> {
    try {
      return await this.container.resolve<T>(serviceId);
    } catch (error) {
      logger.warn(`Failed to resolve service ${serviceId}`, { error });
      return null;
    }
  }

  /**
   * Check if a service is available
   */
  hasService(serviceId: string): boolean {
    return this.container.isRegistered(serviceId);
  }

  /**
   * Wait for background initialization to complete
   */
  async waitForBackgroundInitialization(): Promise<void> {
    if (this.backgroundInitPromise) {
      await this.backgroundInitPromise;
    }
  }

  /**
   * Gracefully shutdown all services
   */
  async shutdown(): Promise<boolean> {
    logger.info('Shutting down DI Service Manager...');
    
    try {
      // Wait for background initialization to complete first
      if (this.backgroundInitPromise) {
        await this.backgroundInitPromise;
      }

      // Shutdown container (handles proper dependency order)
      await this.container.shutdown();
      
      // Reset state
      this.services = {};
      this.initializationComplete = false;
      this.isInitializing = false;
      this.backgroundInitPromise = null;

      logger.info('DI Service Manager shutdown completed');
      return true;
    } catch (error) {
      logger.error('Error during DI Service Manager shutdown', { error });
      return false;
    }
  }

  /**
   * Get service manager statistics
   */
  getStats() {
    return {
      container: this.container.getStats(),
      registry: this.registry.getStats(),
      initialized: this.initializationComplete,
      backgroundComplete: !this.backgroundInitPromise,
      services: Object.fromEntries(
        Object.entries(this.services).map(([key, value]) => [
          key,
          value ? 'initialized' : 'null'
        ])
      )
    };
  }

  /**
   * Get specific service for compatibility (used by legacy ServiceManager)
   */
  getServiceByName(serviceName: string): any {
    switch (serviceName) {
      case 'ContactService':
        return this.services.contactService;
      case 'DatabaseService':
        return this.services.db;
      case 'SettingsService':
        return this.services.settingsService;
      case 'AIService':
        return this.services.aiService;
      case 'GmailService':
        return this.services.gmailService;
      case 'KnowledgeGraphService':
        return this.services.knowledgeGraphService;
      case 'AnalyticsService':
        return this.services.analyticsService;
      case 'BiometricAuthenticationService':
        return this.services.biometricAuthenticationService;
      case 'CompanyService':
        return this.services.companyService;
      case 'ContactWorkflowOrchestrator':
        return this.services.contactWorkflowOrchestrator;
      default:
        throw new Error(`Unknown service: ${serviceName}`);
    }
  }

  /**
   * Get contact workflow orchestrator (compatibility method)
   */
  getContactWorkflowOrchestrator() {
    return this.services.contactWorkflowOrchestrator;
  }

  /**
   * Progress helper for initialization
   */
  private progress(percent: number, message: string): void {
    sendProgressUpdate('init-progress', percent, message);
  }

  /**
   * Get the underlying DI container (for advanced usage)
   */
  getContainer(): DIContainer {
    return this.container;
  }

  /**
   * Get the service registry (for advanced usage)
   */
  getRegistry(): ServiceRegistry {
    return this.registry;
  }
}

// Create and export default instance
export const diServiceManager = new DIServiceManager();

export default DIServiceManager;