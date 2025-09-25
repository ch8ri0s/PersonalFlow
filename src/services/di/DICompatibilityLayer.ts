/**
 * DI Compatibility Layer
 *
 * Provides backward compatibility with the existing serviceManager.ts API
 * while using the new DI system underneath. This allows for a gradual
 * migration without breaking existing code.
 */

import { DIServiceManager, diServiceManager } from './DIServiceManager';
import { Services } from '../../types/services';
import { logger } from '../../utils/logger';

// Global services reference for backward compatibility
let globalServices: Services | null = null;

/**
 * Initialize all services using DI container
 * Replaces the old initializeServices function
 */
export async function initializeServices(): Promise<boolean> {
  logger.info('Initializing services using DI container');

  const success = await diServiceManager.initializeServices();

  if (success) {
    globalServices = diServiceManager.getServices();
    logger.info('Services initialized successfully with DI container');
  } else {
    logger.error('Failed to initialize services with DI container');
  }

  return success;
}

/**
 * Get all services - backward compatibility function
 * Replaces the old getServices function
 */
export function getServices(): Services {
  if (!globalServices) {
    logger.warn(
      'Services not yet initialized, returning empty services object'
    );
    // Return a services object with all null values
    return {
      db: null,
      settingsService: null,
      userService: null,
      contactService: null,
      knowledgeGraphService: null,
      aiService: null,
      syncService: null,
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
      companyService: null,
      companyExtractionService: null,
      companyDeduplicationService: null,
      contactCreationMonitoringService: null,
      embeddingsService: null,
      vectorStoreService: null,
      contactVectorDeduplicationService: null,
      contactDeduplicationService: null,
      contactWorkflowOrchestrator: null,
      reminderService: null,
      taggingService: null,
      companyIntelligenceService: null,
      relationshipService: null,
      // Knowledge Graph Services (7 core services)
      kgEntityService: null,
      kgRelationshipService: null,
      kgSearchService: null,
      kgIntelligenceService: null,
      kgWorkflowService: null,
      kgSettingsService: null,
      kgUserService: null,
    };
  }

  return globalServices;
}

/**
 * Shutdown all services
 * Replaces the old shutdownServices function
 */
export async function shutdownServices(): Promise<boolean> {
  logger.info('Shutting down services using DI container');

  const success = await diServiceManager.shutdown();
  globalServices = null;

  if (success) {
    logger.info('All services shut down gracefully via DI container');
  } else {
    logger.warn('Some services did not shut down gracefully via DI container');
  }

  return success;
}

/**
 * Service manager object for backward compatibility
 * Replaces the old serviceManager export
 */
export const serviceManager = {
  getContactWorkflowOrchestrator: () => {
    const services = getServices();
    return services.contactWorkflowOrchestrator;
  },
};

/**
 * Class-based ServiceManager for backward compatibility
 * Replaces the old ServiceManager class
 */
export class ServiceManager {
  private diManager: DIServiceManager;

  constructor(options?: Record<string, unknown>) {
    // Ignore options for backward compatibility
    this.diManager = diServiceManager;
    logger.debug('ServiceManager created with DI backend', { options });
  }

  async initialize(options?: Record<string, unknown>): Promise<void> {
    // Ignore options for backward compatibility
    const success = await this.diManager.initializeServices();
    if (!success) {
      throw new Error('Service initialization failed');
    }

    // Update global services reference
    globalServices = this.diManager.getServices();
  }

  async shutdown(): Promise<void> {
    await this.diManager.shutdown();
    globalServices = null;
  }

  getService(serviceName: string): any {
    return this.diManager.getServiceByName(serviceName);
  }

  getContactWorkflowOrchestrator() {
    return this.diManager.getContactWorkflowOrchestrator();
  }

  // Additional methods for advanced usage
  getStats() {
    return this.diManager.getStats();
  }

  async getServiceAsync<T>(serviceId: string): Promise<T | null> {
    return this.diManager.getService<T>(serviceId);
  }

  hasService(serviceId: string): boolean {
    return this.diManager.hasService(serviceId);
  }

  async waitForBackgroundInitialization(): Promise<void> {
    return this.diManager.waitForBackgroundInitialization();
  }
}

// Export default ServiceManager instance for backward compatibility
export default ServiceManager;

/**
 * Advanced DI features (optional usage)
 */
export const DI = {
  /**
   * Get the underlying DI service manager
   */
  getServiceManager(): DIServiceManager {
    return diServiceManager;
  },

  /**
   * Get a service directly from the DI container
   */
  async getService<T>(serviceId: string): Promise<T | null> {
    return diServiceManager.getService<T>(serviceId);
  },

  /**
   * Check if a service is registered
   */
  hasService(serviceId: string): boolean {
    return diServiceManager.hasService(serviceId);
  },

  /**
   * Get container statistics
   */
  getStats() {
    return diServiceManager.getStats();
  },

  /**
   * Wait for all background services to initialize
   */
  async waitForBackgroundServices(): Promise<void> {
    return diServiceManager.waitForBackgroundInitialization();
  },
};
