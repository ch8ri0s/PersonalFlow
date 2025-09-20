/**
 * Dynamic Handler Registry
 *
 * Automatically discovers and registers handlers based on configuration,
 * reducing boilerplate and ensuring consistency across all handlers.
 */

import { IpcMain } from 'electron';
import { logger } from '../../utils/logger';
import { Services } from '../../types/serviceManager';
import {
  UnifiedHandlerFactory,
  EntityConfig as EnhancedEntityConfig,
  HandlerRegistrationResult,
} from './UnifiedHandlerFactory';
import { ContactCreateInputSchema } from '../../contracts/contacts';

/**
 * Handler configuration for all entities
 */
export interface HandlerRegistryConfig {
  contact?: boolean | EnhancedEntityConfig;
  user?: boolean | EnhancedEntityConfig;
  note?: boolean | EnhancedEntityConfig;
  ai?: boolean | EnhancedEntityConfig;
  linkedInScraper?: boolean | EnhancedEntityConfig;
  companyTracking?: boolean | EnhancedEntityConfig;
  contactEnhancement?: boolean | EnhancedEntityConfig;
  contactIntelligence?: boolean | EnhancedEntityConfig;
}

/**
 * Registry results
 */
export interface RegistryResults {
  totalHandlers: number;
  totalEntities: number;
  registrationTime: number;
  entities: HandlerRegistrationResult[];
  errors: Array<{ entity: string; error: string }>;
}

/**
 * Dynamic handler registry for automatic handler registration
 */
export class HandlerRegistry {
  private static defaultConfigs: Record<string, Partial<EnhancedEntityConfig>> =
    {
      contact: {
        entityName: 'Contact',
        eventPrefix: 'contact',
        requiredCreateFields: ['firstName', 'lastName'],
        enableMetrics: true,
        middleware: [UnifiedHandlerFactory.middleware.logging],
      },
      user: {
        entityName: 'User',
        eventPrefix: 'user',
        requiredCreateFields: ['email'],
        enableMetrics: true,
        enableCaching: true,
        cacheTTL: 600000, // 10 minutes
        middleware: [
          UnifiedHandlerFactory.middleware.logging,
          UnifiedHandlerFactory.middleware.validation(['email']),
        ],
      },
      contactIntelligence: {
        entityName: 'ContactIntelligence',
        eventPrefix: 'intelligence',
        enableMetrics: true,
        enableCaching: true,
        cacheTTL: 300000, // 5 minutes for duplicate detection results
        middleware: [
          UnifiedHandlerFactory.middleware.logging,
          UnifiedHandlerFactory.middleware.rateLimit(10, 60000), // 10 requests per minute
        ],
      },
    };

  /**
   * Register all handlers based on configuration
   */
  static async registerAll(
    ipcMain: IpcMain,
    services: Services,
    config?: HandlerRegistryConfig
  ): Promise<RegistryResults> {
    const startTime = Date.now();
    const results: HandlerRegistrationResult[] = [];
    const errors: Array<{ entity: string; error: string }> = [];

    // Get effective configuration with defaults
    const effectiveConfig = this.getEffectiveConfig(config);

    // Register handlers by category to reduce complexity
    await this.registerCoreHandlers(ipcMain, services, effectiveConfig, results, errors);
    await this.registerAIHandlers(ipcMain, services, effectiveConfig, results, errors);
    await this.registerAnalyticsHandlers(ipcMain, services, effectiveConfig, results, errors);
    await this.registerCustomHandlers(ipcMain, services, effectiveConfig, results, errors);

    // Calculate totals and return results
    return this.buildRegistryResults(results, errors, startTime);
  }

  /**
   * Get effective configuration with defaults
   */
  private static getEffectiveConfig(config?: HandlerRegistryConfig): HandlerRegistryConfig {
    return config || {
      contact: true,
      user: true,
      ai: true,
      linkedInScraper: true,
      companyTracking: true,
      contactEnhancement: true,
      contactIntelligence: true,
    };
  }

  /**
   * Register core CRUD entity handlers
   */
  private static async registerCoreHandlers(
    ipcMain: IpcMain,
    services: Services,
    config: HandlerRegistryConfig,
    results: HandlerRegistrationResult[],
    errors: Array<{ entity: string; error: string }>
  ): Promise<void> {
    // Register contact handlers
    if (config.contact && services.contactService) {
      await this.safeRegisterHandler(
        'contact',
        () => this.registerContactHandlers(ipcMain, services, config.contact!),
        results,
        errors
      );
    }

    // Register user handlers
    if (config.user && services.userService) {
      await this.safeRegisterHandler(
        'user',
        () => this.registerUserHandlers(ipcMain, services, config.user!),
        results,
        errors
      );
    }
  }

  /**
   * Register AI and intelligence handlers
   */
  private static async registerAIHandlers(
    ipcMain: IpcMain,
    services: Services,
    config: HandlerRegistryConfig,
    results: HandlerRegistrationResult[],
    errors: Array<{ entity: string; error: string }>
  ): Promise<void> {
    // Register contact intelligence handlers
    if (config.contactIntelligence && services.contactIntelligenceService) {
      await this.safeRegisterHandler(
        'contactIntelligence',
        () => this.registerContactIntelligenceHandlers(ipcMain, services, config.contactIntelligence!),
        results,
        errors
      );
    }

    // Register legacy AI handlers
    if (config.ai) {
      await this.safeRegisterHandler(
        'ai',
        async () => {
          const { registerAIHandlers } = await import('./aiHandlers');
          const events = registerAIHandlers(ipcMain);
          return {
            entityName: 'AI',
            registeredEvents: events,
            crudEvents: [],
            customEvents: events,
          };
        },
        results,
        errors
      );
    }
  }

  /**
   * Register analytics and tracking handlers
   * @param _ipcMain - IPC main instance (placeholder for future use)
   * @param _services - Services instance (placeholder for future use)
   * @param _config - Configuration (placeholder for future use)
   * @param _results - Results array (placeholder for future use)
   * @param _errors - Errors array (placeholder for future use)
   */
  private static async registerAnalyticsHandlers(
    _ipcMain: IpcMain,
    _services: Services,
    _config: HandlerRegistryConfig,
    _results: HandlerRegistrationResult[],
    _errors: Array<{ entity: string; error: string }>
  ): Promise<void> {
    // Future: Add analytics handler registration here
    // Currently no specific analytics handlers to register
  }

  /**
   * Register custom and specialized handlers
   * @param _ipcMain - IPC main instance (placeholder for future use)
   * @param _services - Services instance (placeholder for future use)
   * @param _config - Configuration (placeholder for future use)
   * @param _results - Results array (placeholder for future use)
   * @param _errors - Errors array (placeholder for future use)
   */
  private static async registerCustomHandlers(
    _ipcMain: IpcMain,
    _services: Services,
    _config: HandlerRegistryConfig,
    _results: HandlerRegistrationResult[],
    _errors: Array<{ entity: string; error: string }>
  ): Promise<void> {
    // Future: Add custom handler registration here
    // Contact deduplication and company autocomplete handlers are now registered in indexHandlers.ts
    // They have been migrated to use the unified HandlerFactory pattern
  }

  /**
   * Safely register a handler with error handling
   */
  private static async safeRegisterHandler(
    entityName: string,
    registerFunction: () => Promise<HandlerRegistrationResult>,
    results: HandlerRegistrationResult[],
    errors: Array<{ entity: string; error: string }>
  ): Promise<void> {
    try {
      const result = await registerFunction();
      results.push(result);
    } catch (error) {
      errors.push({ entity: entityName, error: String(error) });
      logger.error(`Failed to register ${entityName} handlers:`, { error });
    }
  }

  /**
   * Build final registry results with calculations
   */
  private static buildRegistryResults(
    results: HandlerRegistrationResult[],
    errors: Array<{ entity: string; error: string }>,
    startTime: number
  ): RegistryResults {
    const totalHandlers = results.reduce((sum, r) => sum + r.registeredEvents.length, 0);
    const registrationTime = Date.now() - startTime;

    const registryResults: RegistryResults = {
      totalHandlers,
      totalEntities: results.length,
      registrationTime,
      entities: results,
      errors,
    };

    logger.info('Handler registry completed', {
      ...registryResults,
      averageTimePerEntity: results.length > 0 ? registrationTime / results.length : 0,
    });

    return registryResults;
  }

  /**
   * Register contact handlers with enhanced features
   */
  private static async registerContactHandlers(
    ipcMain: IpcMain,
    services: Services,
    config: boolean | EnhancedEntityConfig
  ): Promise<HandlerRegistrationResult> {
    const baseConfig = this.defaultConfigs.contact;
    const finalConfig: EnhancedEntityConfig =
      typeof config === 'boolean'
        ? ({
            ...baseConfig,
            service: services.contactService as any,
            schemas: {
              ...(baseConfig?.schemas || {}),
              create: ContactCreateInputSchema,
            },
          } as EnhancedEntityConfig)
        : ({
            ...baseConfig,
            ...config,
            service: config.service || (services.contactService as any),
            schemas: {
              ...(config.schemas || baseConfig?.schemas || {}),
              create: ContactCreateInputSchema,
            },
          } as EnhancedEntityConfig);

    // Add contact-specific custom handlers
    finalConfig.customHandlers = [
      {
        eventName: 'contact:search',
        handler: (query: string) => services.contactService!.search(query),
        requiredParams: ['query'],
        description: 'Search contacts',
      },
      {
        eventName: 'contact:getByUser',
        handler: (userId: string) => services.contactService!.getByUser(userId),
        requiredParams: ['userId'],
        description: 'Get contacts by user',
      },
      {
        eventName: 'contact:getRecent',
        handler: (limit: number = 10, filters?: any) => {
          const recentFilters = {
            ...filters,
            sort: 'updated_at',
            order: 'DESC' as const,
            limit: Math.max(1, Math.min(limit, 50)),
          };
          return services.contactService!.getAll(recentFilters);
        },
        description: 'Get recent contacts',
      },
      {
        eventName: 'contact:updateLastContacted',
        handler: (id: string, date?: string) =>
          services.contactService!.updateLastContacted(id, date),
        requiredParams: ['id'],
        description: 'Update last contacted date',
      },
      {
        eventName: 'contact:addContactMethod',
        handler: (contactId: string, method: any) =>
          services.contactService!.addContactMethod(contactId, method),
        requiredParams: ['contactId', 'method'],
        description: 'Add contact method (email, phone, etc.)',
      },
      {
        eventName: 'contact:getContactMethods',
        handler: (contactId: string, methodType?: string) =>
          services.contactService!.getContactMethods(contactId, methodType),
        requiredParams: ['contactId'],
        description: 'Get contact methods',
      },
      {
        eventName: 'contact:updateContactMethod',
        handler: (methodId: string, updates: any) =>
          services.contactService!.updateContactMethod(methodId, updates),
        requiredParams: ['methodId', 'updates'],
        description: 'Update contact method',
      },
      {
        eventName: 'contact:removeContactMethod',
        handler: (methodId: string) =>
          services.contactService!.removeContactMethod(methodId),
        requiredParams: ['methodId'],
        description: 'Remove contact method',
      },
    ];

    return UnifiedHandlerFactory.registerEntityHandlers(ipcMain, finalConfig);
  }


  /**
   * Register user handlers
   */
  private static async registerUserHandlers(
    ipcMain: IpcMain,
    services: Services,
    config: boolean | EnhancedEntityConfig
  ): Promise<HandlerRegistrationResult> {
    const baseConfig = this.defaultConfigs.user;
    const finalConfig: EnhancedEntityConfig =
      typeof config === 'boolean'
        ? ({
            ...baseConfig,
            service: services.userService as any,
          } as EnhancedEntityConfig)
        : ({
            ...baseConfig,
            ...config,
            service: config.service || (services.userService as any),
          } as EnhancedEntityConfig);

    finalConfig.customHandlers = [
      {
        eventName: 'user:getCurrentUser',
        handler: () => services.userService!.getCurrentUser(),
        description: 'Get current user',
      },
    ];

    return UnifiedHandlerFactory.registerEntityHandlers(ipcMain, finalConfig);
  }

  /**
   * Register contact intelligence handlers
   */
  private static async registerContactIntelligenceHandlers(
    ipcMain: IpcMain,
    services: Services,
    config: boolean | EnhancedEntityConfig
  ): Promise<HandlerRegistrationResult> {
    const baseConfig = this.defaultConfigs.contactIntelligence;
    const finalConfig: EnhancedEntityConfig =
      typeof config === 'boolean'
        ? ({ ...baseConfig } as EnhancedEntityConfig)
        : ({ ...baseConfig, ...config } as EnhancedEntityConfig);

    finalConfig.customHandlers = [
      {
        eventName: 'intelligence:findDuplicates',
        handler: (contactId?: string) =>
          services.contactIntelligenceService!.findDuplicates(contactId),
        description: 'Find duplicate contacts',
      },
      {
        eventName: 'intelligence:mergeDuplicates',
        handler: (duplicateId: string) =>
          services.contactIntelligenceService!.mergeDuplicate(duplicateId),
        requiredParams: ['duplicateId'],
        description: 'Merge duplicate contacts',
      },
    ];

    return UnifiedHandlerFactory.registerEntityHandlers(ipcMain, finalConfig);
  }

  /**
   * Get handler statistics
   */
  static getStatistics(): any {
    return {
      performanceMetrics: UnifiedHandlerFactory.getPerformanceMetrics(),
      timestamp: new Date().toISOString(),
    };
  }

  /**
   * Clear all caches
   */
  static clearAllCaches(): void {
    UnifiedHandlerFactory.clearCache();
    logger.info('All handler caches cleared');
  }
}

export default HandlerRegistry;
