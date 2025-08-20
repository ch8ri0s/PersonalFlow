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
import { ReminderService } from '../../services/ReminderService';

/**
 * Handler configuration for all entities
 */
export interface HandlerRegistryConfig {
  contact?: boolean | EnhancedEntityConfig;
  reminder?: boolean | EnhancedEntityConfig;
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
        requiredCreateFields: ['first_name'],
        enableMetrics: true,
        middleware: [UnifiedHandlerFactory.middleware.logging],
      },
      reminder: {
        entityName: 'Reminder',
        eventPrefix: 'reminder',
        requiredCreateFields: ['contact_id', 'remind_at'],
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
    let totalHandlers = 0;

    // Default to all handlers enabled if no config provided
    const effectiveConfig = config || {
      contact: true,
      reminder: true,
      user: true,
      ai: true,
      linkedInScraper: true,
      companyTracking: true,
      contactEnhancement: true,
      contactIntelligence: true,
    };

    // Register standard CRUD entities
    if (effectiveConfig.contact && services.contactService) {
      try {
        const result = await this.registerContactHandlers(
          ipcMain,
          services,
          effectiveConfig.contact
        );
        results.push(result);
        totalHandlers += result.registeredEvents.length;
      } catch (error) {
        errors.push({ entity: 'contact', error: String(error) });
      }
    }

    if (effectiveConfig.reminder && services.db) {
      try {
        const result = await this.registerReminderHandlers(
          ipcMain,
          services,
          effectiveConfig.reminder
        );
        results.push(result);
        totalHandlers += result.registeredEvents.length;
      } catch (error) {
        errors.push({ entity: 'reminder', error: String(error) });
      }
    }

    if (effectiveConfig.user && services.userService) {
      try {
        const result = await this.registerUserHandlers(
          ipcMain,
          services,
          effectiveConfig.user
        );
        results.push(result);
        totalHandlers += result.registeredEvents.length;
      } catch (error) {
        errors.push({ entity: 'user', error: String(error) });
      }
    }

    // Register specialized handlers
    if (
      effectiveConfig.contactIntelligence &&
      services.contactIntelligenceService
    ) {
      try {
        const result = await this.registerContactIntelligenceHandlers(
          ipcMain,
          services,
          effectiveConfig.contactIntelligence
        );
        results.push(result);
        totalHandlers += result.registeredEvents.length;
      } catch (error) {
        errors.push({ entity: 'contactIntelligence', error: String(error) });
      }
    }

    // Register legacy handlers that haven't been migrated yet
    if (effectiveConfig.ai) {
      try {
        const { registerAIHandlers } = await import('./aiHandlers');
        const events = registerAIHandlers(ipcMain);
        results.push({
          entityName: 'AI',
          registeredEvents: events,
          crudEvents: [],
          customEvents: events,
        });
        totalHandlers += events.length;
      } catch (error) {
        errors.push({ entity: 'ai', error: String(error) });
      }
    }

    // Contact deduplication and company autocomplete handlers are now registered in indexHandlers.ts
    // They have been migrated to use the unified HandlerFactory pattern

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
      averageTimePerEntity: registrationTime / results.length,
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
          } as EnhancedEntityConfig)
        : ({
            ...baseConfig,
            ...config,
            service: config.service || (services.contactService as any),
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
   * Register reminder handlers
   */
  private static async registerReminderHandlers(
    ipcMain: IpcMain,
    services: Services,
    config: boolean | EnhancedEntityConfig
  ): Promise<HandlerRegistrationResult> {
    const reminderService = new ReminderService(services.db!);
    const baseConfig = this.defaultConfigs.reminder;
    const finalConfig: EnhancedEntityConfig =
      typeof config === 'boolean'
        ? ({
            ...baseConfig,
            service: reminderService as any,
          } as EnhancedEntityConfig)
        : ({
            ...baseConfig,
            ...config,
            service: config.service || (reminderService as any),
          } as EnhancedEntityConfig);

    finalConfig.customHandlers = [
      {
        eventName: 'reminder:getUpcoming',
        handler: (limit?: number) => reminderService.getUpcoming(limit),
        description: 'Get upcoming reminders',
      },
      {
        eventName: 'reminder:getByContactId',
        handler: (contactId: string) =>
          reminderService.getByContactId(contactId),
        requiredParams: ['contactId'],
        description: 'Get reminders by contact ID',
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
        handler: (duplicateId: string, customMerge?: any) =>
          services.contactIntelligenceService!.mergeDuplicateContacts(
            duplicateId,
            customMerge
          ),
        requiredParams: ['duplicateId'],
        description: 'Merge duplicate contacts',
      },
      {
        eventName: 'intelligence:getMergePreview',
        handler: (duplicateId: string) =>
          services.contactIntelligenceService!.getMergePreview(duplicateId),
        requiredParams: ['duplicateId'],
        description: 'Get merge preview',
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
