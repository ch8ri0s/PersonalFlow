/**
 * Service Compatibility Layer
 * 
 * Handles backward compatibility with the legacy service manager API.
 * Provides service object creation, legacy method mappings, and service name resolution
 * to maintain compatibility with existing code that uses the old service patterns.
 */

import { Services } from '../../types/services';
import { logger } from '../../utils/logger';

export class ServiceCompatibilityLayer {
  private services: Partial<Services>;

  constructor(services: Partial<Services>) {
    this.services = services;
  }

  /**
   * Create services object for backward compatibility
   * 
   * Ensures all service properties exist in the services object, even if null,
   * to maintain compatibility with existing code that accesses service properties directly.
   */
  async createServicesObject(): Promise<void> {
    // Ensure all service properties exist, even if null
    const serviceKeys: Array<keyof Services> = [
      'db', 'settingsService', 'userService', 'contactService', 'knowledgeGraphService',
      'aiService', 'syncService', 'publicLinkedInScraperService', 'paymentService', 
      'reportingService', 'transformersService', 'agentManager', 'contactEnhancementService',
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

    // Set up special aliases/mappings for backward compatibility
    this.setupServiceAliases();

    logger.debug('Services object created for backward compatibility');
  }

  /**
   * Set up service aliases and special mappings
   */
  private setupServiceAliases(): void {
    // The enhanced contact service acts as the contact enhancement service
    if (!this.services.contactEnhancementService && this.services.contactService) {
      this.services.contactEnhancementService = this.services.contactService as any;
    }

    // Add any other service aliases or mappings here as needed
    // Example: if (!this.services.aliasService && this.services.realService) {
    //   this.services.aliasService = this.services.realService;
    // }
  }

  /**
   * Get specific service for compatibility (used by legacy ServiceManager)
   * 
   * Provides a mapping from legacy service names to the actual service instances.
   * This method maintains compatibility with code that uses string-based service lookup.
   * 
   * @param serviceName Legacy service name
   * @returns Service instance or throws error if not found
   */
  getServiceByName(serviceName: string): any {
    const serviceMap: Record<string, keyof Services> = {
      'ContactService': 'contactService',
      'DatabaseService': 'db',
      'SettingsService': 'settingsService',
      'AIService': 'aiService',
      'GmailService': 'gmailService',
      'KnowledgeGraphService': 'knowledgeGraphService',
      'AnalyticsService': 'analyticsService',
      'BiometricAuthenticationService': 'biometricAuthenticationService',
      'CompanyService': 'companyService',
      'ContactWorkflowOrchestrator': 'contactWorkflowOrchestrator',
      'UserService': 'userService',
      'SyncService': 'syncService',
      'PublicLinkedInScraperService': 'publicLinkedInScraperService',
      'PaymentService': 'paymentService',
      'ReportingService': 'reportingService',
      'TransformersService': 'transformersService',
      'AgentManager': 'agentManager',
      'ContactEnhancementService': 'contactEnhancementService',
      'ContactIntelligenceService': 'contactIntelligenceService',
      'OpikService': 'opikService',
      'PostHogAnalyticsService': 'postHogAnalyticsService',
      'RelationshipIntelligenceService': 'relationshipIntelligenceService',
      'SecureStorageService': 'secureStorageService',
      'PromptManager': 'promptManager',
      'PerformanceMonitoringService': 'performanceMonitoringService',
      'ContactCreationMonitoringService': 'contactCreationMonitoringService',
      'EmbeddingsService': 'embeddingsService',
      'VectorStoreService': 'vectorStoreService',
      'ContactVectorDeduplicationService': 'contactVectorDeduplicationService',
      'ContactDeduplicationService': 'contactDeduplicationService'
    };

    const serviceKey = serviceMap[serviceName];
    if (!serviceKey) {
      throw new Error(`Unknown service: ${serviceName}`);
    }

    const service = this.services[serviceKey];
    if (!service) {
      logger.warn(`Service ${serviceName} is not available (null)`, { serviceName, serviceKey });
    }

    return service;
  }

  /**
   * Get contact workflow orchestrator (compatibility method)
   * 
   * Specific getter for the contact workflow orchestrator, maintained for
   * backward compatibility with existing IPC handlers.
   */
  getContactWorkflowOrchestrator() {
    return this.services.contactWorkflowOrchestrator;
  }

  /**
   * Check if a service is available by name
   * 
   * @param serviceName Legacy service name
   * @returns True if service exists and is not null
   */
  hasServiceByName(serviceName: string): boolean {
    try {
      const service = this.getServiceByName(serviceName);
      return service !== null && service !== undefined;
    } catch {
      return false;
    }
  }

  /**
   * Get all services (legacy getter)
   * 
   * Returns the complete services object for backward compatibility
   * with code that expects to access all services at once.
   */
  getServices(): Services {
    return this.services as Services;
  }

  /**
   * Get service statistics for compatibility reporting
   * 
   * Provides information about which services are available,
   * useful for debugging and health checks.
   */
  getServiceStats(): {
    total: number;
    available: number;
    unavailable: number;
    services: Record<string, 'available' | 'unavailable'>;
  } {
    const serviceEntries = Object.entries(this.services);
    const total = serviceEntries.length;
    const available = serviceEntries.filter(([, service]) => service !== null).length;
    const unavailable = total - available;

    const services: Record<string, 'available' | 'unavailable'> = Object.fromEntries(
      serviceEntries.map(([key, service]) => [
        key,
        service !== null ? 'available' as const : 'unavailable' as const
      ])
    );

    return {
      total,
      available,
      unavailable,
      services
    };
  }

  /**
   * Update a service instance (for dynamic service updates)
   * 
   * Allows updating service instances at runtime, useful for
   * background service initialization or service replacement.
   * 
   * @param serviceKey Service key to update
   * @param serviceInstance New service instance
   */
  updateService(serviceKey: keyof Services, serviceInstance: any): void {
    this.services[serviceKey] = serviceInstance;
    logger.debug(`Service ${String(serviceKey)} updated`, { 
      available: serviceInstance !== null 
    });
  }

  /**
   * Batch update multiple services
   * 
   * @param serviceUpdates Map of service keys to instances
   */
  updateServices(serviceUpdates: Partial<Services>): void {
    for (const [key, service] of Object.entries(serviceUpdates)) {
      this.services[key as keyof Services] = service;
    }
    
    const updatedKeys = Object.keys(serviceUpdates);
    logger.debug(`Batch updated ${updatedKeys.length} services`, { 
      services: updatedKeys 
    });
  }

  /**
   * Reset all services to null (for shutdown or testing)
   */
  resetServices(): void {
    for (const key of Object.keys(this.services)) {
      this.services[key as keyof Services] = null;
    }
    logger.debug('All services reset to null');
  }

  /**
   * Get services by availability status
   * 
   * @param available If true, returns available services; if false, returns unavailable ones
   * @returns Array of service keys matching the availability criteria
   */
  getServicesByAvailability(available: boolean): Array<keyof Services> {
    return Object.entries(this.services)
      .filter(([, service]) => available ? service !== null : service === null)
      .map(([key]) => key as keyof Services);
  }
}