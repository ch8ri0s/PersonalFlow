/**
 * Knowledge Graph Unified Handlers for PersonalFlow CRM
 * TRUE KG-first architecture - routes ALL operations through 7 core KG services
 * Replaces 40+ legacy relational services with unified Knowledge Graph operations
 */
/* eslint-disable max-lines, max-lines-per-function, complexity, sonarjs/cognitive-complexity */
import { ipcMain, shell, BrowserWindow } from 'electron';
import type { Services } from '../../types/serviceManager';
import { getServices } from '../serviceManager';
import { logger } from '../../utils/logger';
import { validateContactFormData } from '../../services/kg/schemas/ContactValidationSchemas';
import { rateLimiterManager } from '../../utils/rateLimiter';
import { z } from 'zod';
import type {
  CompanyOption,
  CompanySearchResult,
} from '../../types/company.types';

let mainWindow: BrowserWindow | null = null;

// Payload size limit (100KB)
const MAX_PAYLOAD_SIZE = 100 * 1024;

// Initialize rate limiters on module load
rateLimiterManager.initializePredefinedLimiters();

// Validation schemas for merge operations
const EntityMergeOptionsSchema = z.object({
  primary_entity_id: z.string().min(1, 'Primary entity ID is required'),
  duplicate_entity_ids: z
    .array(z.string())
    .min(1, 'At least one duplicate ID required'),
  merge_strategy: z
    .enum(['properties', 'confidence', 'manual'])
    .default('properties'),
  merge_relations: z.boolean().optional(),
  custom_properties: z.record(z.string(), z.any()).optional(),
  user_id: z.string().optional(),
});

const FindMergeCandidatesSchema = z.object({
  entityId: z.string().min(1, 'Entity ID is required'),
  threshold: z.number().min(0).max(1).optional(),
});

// Helper function to get current services dynamically
const getCurrentServices = (): Services => {
  const services = getServices();
  if (!services) {
    throw new Error('Services not initialized');
  }
  return services as Services;
};

/**
 * Register entity operation handlers
 */
function registerEntityHandlers(): void {
  // ===== ENTITY OPERATIONS =====
  ipcMain.handle(
    'kg:entity:create',
    async (_, params: { type: string; data: any }) => {
      try {
        const services = getCurrentServices();
        return await services.kgEntityService?.createEntity(
          params.type as any,
          params.data
        );
      } catch (error) {
        logger.error('Entity create error:', error as any);
        return {
          success: false,
          error: error instanceof Error ? error.message : 'Unknown error',
        };
      }
    }
  );

  ipcMain.handle('kg:entity:get', async (_, params: { id: string }) => {
    try {
      const services = getCurrentServices();
      return await services.kgEntityService?.getEntity(params.id);
    } catch (error) {
      logger.error('Entity get error:', error as any);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  });

  ipcMain.handle(
    'kg:entity:update',
    async (_, params: { id: string; data: any }) => {
      try {
        const services = getCurrentServices();
        return await services.kgEntityService?.updateEntity(
          params.id,
          params.data
        );
      } catch (error) {
        logger.error('Entity update error:', error as any);
        return {
          success: false,
          error: error instanceof Error ? error.message : 'Unknown error',
        };
      }
    }
  );

  ipcMain.handle('kg:entity:delete', async (_, params: { id: string }) => {
    try {
      const services = getCurrentServices();
      return await services.kgEntityService?.deleteEntity(params.id);
    } catch (error) {
      logger.error('Entity delete error:', error as any);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  });

  ipcMain.handle('kg:entity:search', async (_, query: any) => {
    try {
      const services = getCurrentServices();
      return await services.kgEntityService?.searchEntities(query);
    } catch (error) {
      logger.error('Entity search error:', error as any);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  });

  // Get entities by type (commonly used by frontend)
  ipcMain.handle(
    'kg:entity:getByType',
    async (_, params: { type: string; filters?: any }) => {
      try {
        const services = getCurrentServices();

        // Input validation
        if (!params) {
          return {
            success: false,
            error: 'Parameters are required',
          };
        }

        if (!params.type) {
          return {
            success: false,
            error: 'Entity type is required',
          };
        }

        // Validate entity type against allowed types
        const validTypes = [
          'User',
          'Contact',
          'Company',
          'Tag',
          'Email',
          'Phone',
          'SocialProfile',
          'Meeting',
          'Call',
          'Note',
          'Activity',
          'Setting',
          'Preference',
          'Consent',
          'Integration',
          'VideoConferencePlatform',
          'EmailProvider',
        ];

        if (!validTypes.includes(params.type)) {
          return {
            success: false,
            error: `Invalid entity type: ${params.type}`,
          };
        }

        // Call EntityService.getEntitiesByType
        const result = await services.kgEntityService?.getEntitiesByType(
          params.type as any,
          params.filters?.limit
        );

        return (
          result || {
            success: false,
            error: 'Entity service not available',
          }
        );
      } catch (error) {
        logger.error('Entity getByType error:', error as any);
        return {
          success: false,
          error: error instanceof Error ? error.message : 'Unknown error',
        };
      }
    }
  );

  // SQL INJECTION VULNERABILITY REMOVED - Direct SQL queries are not allowed
  // Use specific service methods instead:
  // - services.kgEntityService for entity operations
  // - services.kgSearchService for search operations
  // - services.kgRelationshipService for relationship queries
}

/**
 * Register relationship operation handlers
 */
function registerRelationshipHandlers(): void {
  // ===== RELATIONSHIP OPERATIONS =====
  ipcMain.handle(
    'kg:relation:create',
    async (
      _,
      params: { fromId: string; toId: string; type: string; properties?: any }
    ) => {
      try {
        const services = getCurrentServices();
        return await services.kgRelationshipService?.createRelation(
          params.fromId,
          params.toId,
          params.type,
          params.properties
        );
      } catch (error) {
        logger.error('Relation create error:', error as any);
        return {
          success: false,
          error: error instanceof Error ? error.message : 'Unknown error',
        };
      }
    }
  );

  ipcMain.handle('kg:relation:get', async (_, params: { id: string }) => {
    try {
      const services = getCurrentServices();
      return await services.kgRelationshipService?.getRelation(params.id);
    } catch (error) {
      logger.error('Relation get error:', error as any);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  });

  ipcMain.handle('kg:relation:delete', async (_, params: { id: string }) => {
    try {
      const services = getCurrentServices();
      return await services.kgRelationshipService?.deleteRelation(params.id);
    } catch (error) {
      logger.error('Relation delete error:', error as any);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  });

  ipcMain.handle(
    'kg:relation:traverse',
    async (_, params: { entityId: string; options?: any }) => {
      try {
        const services = getCurrentServices();
        // Use getEntityRelations to get all relations for an entity
        return await services.kgRelationshipService?.getEntityRelations(
          params.entityId,
          params.options?.direction || 'both'
        );
      } catch (error) {
        logger.error('Relation traverse error:', error as any);
        return {
          success: false,
          error: error instanceof Error ? error.message : 'Unknown error',
        };
      }
    }
  );

  ipcMain.handle(
    'kg:relation:network',
    async (_, params: { entityId: string; degrees?: number }) => {
      try {
        const services = getCurrentServices();
        return await services.kgRelationshipService?.getEntityNetwork(
          params.entityId,
          params.degrees
        );
      } catch (error) {
        logger.error('Relation network error:', error as any);
        return {
          success: false,
          error: error instanceof Error ? error.message : 'Unknown error',
        };
      }
    }
  );
}

/**
 * Register search operation handlers
 */
function registerSearchHandlers(): void {
  // ===== SEARCH OPERATIONS =====

  // Company search handler (used by CompanyAutocomplete)
  ipcMain.handle(
    'company:search',
    async (
      _,
      params: { query: string; limit?: number }
    ): Promise<CompanySearchResult> => {
      try {
        // Validate input
        const CompanySearchSchema = z.object({
          query: z
            .string()
            .min(2, 'Query must be at least 2 characters')
            .max(100),
          limit: z.number().int().min(1).max(100).optional(),
        });

        const validation = CompanySearchSchema.safeParse(params);
        if (!validation.success) {
          const errorMsg = validation.error.issues
            .map((i) => i.message)
            .join(', ');
          logger.warn('Invalid company search parameters', {
            errors: validation.error.issues,
          });
          return {
            companies: [],
            hasMore: false,
            totalCount: 0,
            error: errorMsg,
          };
        }

        const { query, limit = 10 } = validation.data;
        const services = getCurrentServices();

        if (!services.kgSearchService) {
          const errorMsg = 'Search service not available';
          logger.error(errorMsg);
          return {
            companies: [],
            hasMore: false,
            totalCount: 0,
            error: errorMsg,
          };
        }

        // Search for Company entities
        const searchResult = await services.kgSearchService.search({
          query,
          entity_types: ['Company'],
          limit,
        });

        if (!searchResult?.success) {
          return {
            companies: [],
            hasMore: false,
            totalCount: 0,
            error: searchResult?.error || 'Search failed',
          };
        }

        if (!searchResult?.data) {
          return {
            companies: [],
            hasMore: false,
            totalCount: 0,
          };
        }

        // Transform SearchService results to CompanyOption format
        const companies: CompanyOption[] = searchResult.data.map(
          (result: any) => ({
            id: result.entity.id,
            name: result.entity.name || result.entity.properties?.name || '',
            domain: result.entity.properties?.domain,
            employeeCount: result.entity.properties?.employee_count,
            isNew: false,
          })
        );

        logger.debug('Company search completed', {
          query,
          resultCount: companies.length,
        });

        return {
          companies,
          hasMore: companies.length >= limit,
          totalCount: companies.length,
        };
      } catch (error) {
        const errorMsg =
          error instanceof Error ? error.message : 'Unknown error';
        logger.error('Company search error:', error as any);
        return {
          companies: [],
          hasMore: false,
          totalCount: 0,
          error: errorMsg,
        };
      }
    }
  );

  ipcMain.handle(
    'kg:search:semantic',
    async (_, params: { query: string; options?: any }) => {
      try {
        const services = getCurrentServices();
        return await services.kgSearchService?.semanticSearch(
          params.query,
          params.options
        );
      } catch (error) {
        logger.error('Semantic search error:', error as any);
        return {
          success: false,
          error: error instanceof Error ? error.message : 'Unknown error',
        };
      }
    }
  );

  ipcMain.handle('kg:search:byEmail', async (_, params: { email: string }) => {
    try {
      const services = getCurrentServices();
      return await services.kgSearchService?.findByEmail(params.email);
    } catch (error) {
      logger.error('Search by email error:', error as any);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  });

  ipcMain.handle('kg:search:byPhone', async (_, params: { phone: string }) => {
    try {
      const services = getCurrentServices();
      return await services.kgSearchService?.findByPhone(params.phone);
    } catch (error) {
      logger.error('Search by phone error:', error as any);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  });

  ipcMain.handle(
    'kg:search:duplicates',
    async (_, params: { entityId: string }) => {
      try {
        const services = getCurrentServices();
        return await services.kgSearchService?.findDuplicateEntities(
          params.entityId
        );
      } catch (error) {
        logger.error('Search duplicates error:', error as any);
        return {
          success: false,
          error: error instanceof Error ? error.message : 'Unknown error',
        };
      }
    }
  );

  ipcMain.handle(
    'kg:search:fullText',
    async (_, params: { query: string; entityTypes?: string[] }) => {
      try {
        const services = getCurrentServices();
        return await services.kgSearchService?.fullTextSearch(
          params.query,
          params.entityTypes
        );
      } catch (error) {
        logger.error('Full text search error:', error as any);
        return {
          success: false,
          error: error instanceof Error ? error.message : 'Unknown error',
        };
      }
    }
  );
}

/**
 * Register workflow operation handlers
 */
function registerWorkflowHandlers(): void {
  // ===== WORKFLOW OPERATIONS =====
  ipcMain.handle('kg:workflow:createContact', async (_, data: any) => {
    try {
      const services = getCurrentServices();

      // Check service availability
      if (!services.kgWorkflowService) {
        logger.error('WorkflowService not available');
        return {
          success: false,
          error: 'Contact creation service is not available',
        };
      }

      // Call the CORRECT method name with proper parameter structure
      return await services.kgWorkflowService.createContact({
        contact_data: data,
        create_relations: true,
      });
    } catch (error) {
      logger.error('Workflow createContact error:', error as any);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  });

  ipcMain.handle('kg:workflow:mergeEntities', async (_, options: any) => {
    try {
      const services = getCurrentServices();

      // Validate input
      const validation = EntityMergeOptionsSchema.safeParse(options);
      if (!validation.success) {
        return {
          success: false,
          error: `Validation failed: ${validation.error.issues.map((e) => e.message).join(', ')}`,
        };
      }

      if (!services.kgEntityMergeService) {
        return {
          success: false,
          error: 'Entity merge service not available',
        };
      }

      return await services.kgEntityMergeService.mergeEntities(validation.data);
    } catch (error) {
      logger.error('Workflow merge error:', error as any);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  });

  // Preview merge without executing
  ipcMain.handle('kg:workflow:previewMerge', async (_, options: any) => {
    try {
      const services = getCurrentServices();

      // Validate input
      const validation = EntityMergeOptionsSchema.safeParse(options);
      if (!validation.success) {
        return {
          success: false,
          error: `Validation failed: ${validation.error.issues.map((e) => e.message).join(', ')}`,
        };
      }

      if (!services.kgEntityMergeService) {
        return {
          success: false,
          error: 'Entity merge service not available',
        };
      }

      return await services.kgEntityMergeService.previewMerge(validation.data);
    } catch (error) {
      logger.error('Preview merge error:', error as any);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  });

  // Find merge candidates for an entity
  ipcMain.handle('kg:workflow:findMergeCandidates', async (_, params: any) => {
    try {
      const services = getCurrentServices();

      // Validate input
      const validation = FindMergeCandidatesSchema.safeParse(params);
      if (!validation.success) {
        return {
          success: false,
          error: `Validation failed: ${validation.error.issues.map((e) => e.message).join(', ')}`,
        };
      }

      if (!services.kgEntityMergeService) {
        return {
          success: false,
          error: 'Entity merge service not available',
        };
      }

      return await services.kgEntityMergeService.findMergeCandidates(
        validation.data.entityId,
        validation.data.threshold || 0.8
      );
    } catch (error) {
      logger.error('Find merge candidates error:', error as any);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  });

  ipcMain.handle(
    'kg:workflow:import',
    async (_, params: { data: any; format: string }) => {
      try {
        const services = getCurrentServices();
        return await services.kgWorkflowService?.importData(
          params.data,
          params.format
        );
      } catch (error) {
        logger.error('Workflow import error:', error as any);
        return {
          success: false,
          error: error instanceof Error ? error.message : 'Unknown error',
        };
      }
    }
  );

  ipcMain.handle('kg:workflow:deduplicateAll', async () => {
    try {
      const services = getCurrentServices();
      return await services.kgWorkflowService?.deduplicateAllEntities();
    } catch (error) {
      logger.error('Workflow deduplicate error:', error as any);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  });
}

/**
 * Register intelligence operation handlers
 */
function registerIntelligenceHandlers(): void {
  // ===== INTELLIGENCE OPERATIONS =====
  ipcMain.handle(
    'kg:intelligence:generateText',
    async (_, params: { prompt: string; options?: any }) => {
      try {
        const services = getCurrentServices();
        return await services.kgIntelligenceService?.generateText(
          params.prompt,
          params.options
        );
      } catch (error) {
        logger.error('Intelligence generateText error:', error as any);
        return {
          success: false,
          error: error instanceof Error ? error.message : 'Unknown error',
        };
      }
    }
  );

  ipcMain.handle(
    'kg:intelligence:enrichEntity',
    async (_, params: { entityId: string; options?: any }) => {
      try {
        const services = getCurrentServices();
        return await services.kgIntelligenceService?.enrichEntity(
          params.entityId,
          params.options
        );
      } catch (error) {
        logger.error('Intelligence enrichEntity error:', error as any);
        return {
          success: false,
          error: error instanceof Error ? error.message : 'Unknown error',
        };
      }
    }
  );

  ipcMain.handle(
    'kg:intelligence:extractEntities',
    async (_, params: { text: string; options?: any }) => {
      try {
        const services = getCurrentServices();
        return await services.kgIntelligenceService?.extractEntities(
          params.text,
          params.options
        );
      } catch (error) {
        logger.error('Intelligence extractEntities error:', error as any);
        return {
          success: false,
          error: error instanceof Error ? error.message : 'Unknown error',
        };
      }
    }
  );

  ipcMain.handle(
    'kg:intelligence:generateEmbedding',
    async (_, params: { text: string }) => {
      try {
        const services = getCurrentServices();
        return await services.kgIntelligenceService?.generateEmbedding(
          params.text
        );
      } catch (error) {
        logger.error('Intelligence generateEmbedding error:', error as any);
        return {
          success: false,
          error: error instanceof Error ? error.message : 'Unknown error',
        };
      }
    }
  );
}

/**
 * Register settings operation handlers
 */
function registerSettingsHandlers(): void {
  // ===== SETTINGS OPERATIONS (as KG entities) =====
  ipcMain.handle('kg:settings:get', async (_, params: { key?: string }) => {
    try {
      const services = getCurrentServices();
      return params.key
        ? await services.kgSettingsService?.getSetting(params.key)
        : await services.kgSettingsService?.getAllSettings();
    } catch (error) {
      logger.error('Settings get error:', error as any);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  });

  ipcMain.handle(
    'kg:settings:set',
    async (_, params: { key: string; value: any }) => {
      // DEPRECATED: Use kg:settings:update instead for consistency
      logger.warn(
        '⚠️  DEPRECATED: kg:settings:set is deprecated. Use kg:settings:update instead.',
        {
          key: params.key,
          migration: 'Use kg:settings:update with {key, value, user_id} schema',
        }
      );

      try {
        const services = getCurrentServices();
        return await services.kgSettingsService?.setSetting(
          params.key,
          params.value
        );
      } catch (error) {
        logger.error('Settings set error:', error as any);
        return {
          success: false,
          error: error instanceof Error ? error.message : 'Unknown error',
        };
      }
    }
  );

  ipcMain.handle('kg:settings:getAll', async () => {
    try {
      const services = getCurrentServices();
      return await services.kgSettingsService?.getAllSettings();
    } catch (error) {
      logger.error('Settings getAll error:', error as any);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  });

  ipcMain.handle('kg:settings:update', async (_, settings: any) => {
    try {
      const services = getCurrentServices();
      return await services.kgSettingsService?.updateSettings(settings);
    } catch (error) {
      logger.error('Settings update error:', error as any);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  });

  // ===== LEGACY SETTINGS HANDLER FOR COMPATIBILITY =====
  ipcMain.handle('settings:get', async (_, key: string) => {
    // DEPRECATED: Use kg:settings:get instead
    logger.warn(
      '⚠️  DEPRECATED: settings:get is deprecated. Use kg:settings:get instead.',
      { key, migration: 'Use kg:settings:get for Knowledge Graph consistency' }
    );

    try {
      const services = getCurrentServices();
      return await services.kgSettingsService?.getSetting(key);
    } catch (error) {
      logger.error('Legacy settings:get error:', error as any);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  });
}

/**
 * Register user operation handlers
 */
function registerUserHandlers(): void {
  // ===== USER OPERATIONS (as KG entities) =====
  ipcMain.handle('kg:user:getCurrent', async () => {
    try {
      const services = getCurrentServices();
      return await services.kgUserService?.getCurrentUser();
    } catch (error) {
      logger.error('User getCurrent error:', error as any);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  });

  ipcMain.handle('kg:user:update', async (_, data: any) => {
    try {
      const services = getCurrentServices();
      return await services.kgUserService?.updateUser(data);
    } catch (error) {
      logger.error('User update error:', error as any);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  });

  ipcMain.handle('kg:user:getPreferences', async () => {
    try {
      const services = getCurrentServices();
      return await services.kgUserService?.getUserPreferences();
    } catch (error) {
      logger.error('User getPreferences error:', error as any);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  });

  ipcMain.handle(
    'kg:user:setPreference',
    async (_, params: { key: string; value: any }) => {
      try {
        const services = getCurrentServices();
        return await services.kgUserService?.setUserPreference(
          params.key,
          params.value
        );
      } catch (error) {
        logger.error('User setPreference error:', error as any);
        return {
          success: false,
          error: error instanceof Error ? error.message : 'Unknown error',
        };
      }
    }
  );

  ipcMain.handle('kg:subscribe', async (_, params: any) => {
    try {
      // const services = getCurrentServices(); // Reserved for future real-time subscriptions
      logger.info('KG subscription request:', params);
      // In a real implementation, this would set up real-time subscriptions
      return { success: true };
    } catch (error) {
      logger.error('KG subscribe error:', error as any);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  });

  ipcMain.handle('kg:unsubscribe', async (_, params: any) => {
    try {
      // const services = getCurrentServices(); // Reserved for future real-time subscriptions
      logger.info('KG unsubscription request:', params);
      // In a real implementation, this would clean up real-time subscriptions
      return { success: true };
    } catch (error) {
      logger.error('KG unsubscribe error:', error as any);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  });

  ipcMain.handle('contact:streamlined:create', async (_, params: any) => {
    try {
      logger.info('contact:streamlined:create called with params:', params);
      const services = getCurrentServices();

      // Rate limiting check (10 contact creations per minute)
      const rateLimitResult = rateLimiterManager.checkLimit(
        'contact_creation',
        {
          userId: params.userId || 'global',
        }
      );

      if (!rateLimitResult.allowed) {
        logger.warn('Rate limit exceeded for contact creation', {
          userId: params.userId || 'global',
          retryAfter: rateLimitResult.retryAfter,
        });
        return {
          success: false,
          error: `Too many contact creation attempts. Please try again in ${rateLimitResult.retryAfter || 60} seconds.`,
          rateLimitExceeded: true,
          retryAfter: rateLimitResult.retryAfter,
        };
      }

      // Check payload size to prevent DoS
      const payloadSize = JSON.stringify(params).length;
      if (payloadSize > MAX_PAYLOAD_SIZE) {
        logger.error('Payload size exceeds limit', { size: payloadSize });
        return {
          success: false,
          error:
            'Contact data is too large. Please reduce the size of notes or other fields.',
        };
      }

      // Validate input parameters
      if (!params || !params.streamlinedData || !params.workflowOptions) {
        logger.error('Invalid parameters for streamlined contact creation', {
          params,
        });
        return {
          success: false,
          error: 'Invalid contact data provided',
        };
      }

      // Validate contact data with Zod schema
      const validationResult = validateContactFormData(params.streamlinedData);
      if (!validationResult.success) {
        logger.error('Contact data validation failed', {
          streamlinedData: params.streamlinedData,
          fieldErrors: validationResult.fieldErrors,
          generalErrors: validationResult.generalErrors,
        });

        // Build detailed error message
        const errorMessages: string[] = [];
        if (
          validationResult.generalErrors &&
          validationResult.generalErrors.length > 0
        ) {
          errorMessages.push(...validationResult.generalErrors);
        }
        if (validationResult.fieldErrors) {
          Object.entries(validationResult.fieldErrors).forEach(
            ([_field, messages]) => {
              errorMessages.push(...messages);
            }
          );
        }

        return {
          success: false,
          error:
            errorMessages.length > 0
              ? errorMessages.join(', ')
              : 'Validation failed',
          fieldErrors: validationResult.fieldErrors,
          generalErrors: validationResult.generalErrors,
        };
      }

      // Use validated data instead of raw params
      const contactData = validationResult.data!;

      // Check service availability
      if (!services.kgWorkflowService) {
        logger.error('WorkflowService not available');
        return {
          success: false,
          error:
            'Contact creation service is not available. Please try restarting the application.',
        };
      }

      // Pass validated data as-is to workflow - no transformation
      const workflowOptions: any = {
        contact_data: contactData, // Pass entire validated object
        auto_deduplicate: !params.workflowOptions.skipDuplicateCheck,
        skip_deduplication: params.workflowOptions.skipDuplicateCheck,
        create_relations: true,
        skip_company_extraction: params.workflowOptions.skipCompanyExtraction,
        background_mode: params.workflowOptions.backgroundMode,
      };

      // Call the CORRECT method name
      const result =
        await services.kgWorkflowService.createContact(workflowOptions);

      // Transform backend response to frontend format
      if (result.success && result.data) {
        return {
          success: true,
          contactId: result.data.contact?.id,
          contact: result.data.contact,
          wasMerged: result.data.was_merged,
          createdRelations: result.data.created_relations,
          duplicatesFound: result.data.duplicates_found,
          warnings: result.data.warnings,
        };
      }

      return result;
    } catch (error) {
      logger.error('Streamlined contact creation error:', error as any);
      return {
        success: false,
        error:
          error instanceof Error
            ? error.message
            : 'Unknown error occurred while creating contact',
      };
    }
  });

  ipcMain.handle(
    'contact:streamlined:companyConfirmation',
    async (_, params: any) => {
      try {
        const services = getCurrentServices();
        // Route company confirmation to workflow service
        return await services.kgWorkflowService?.processCompanyConfirmation?.(
          params
        );
      } catch (error) {
        logger.error('Company confirmation error:', error as any);
        return {
          success: false,
          error: error instanceof Error ? error.message : 'Unknown error',
        };
      }
    }
  );

  // Contact notes handlers
  ipcMain.handle(
    'contact:getNotes',
    async (_, params: { contactId: string }) => {
      try {
        const services = getCurrentServices();
        logger.info('contact:getNotes called with:', params);

        // Get all Note entities related to this contact via has_note relations
        const relations = await services.kgRelationshipService.queryRelations({
          from_entity_id: params.contactId,
          relation_type: 'has_note',
        });

        if (!relations.success || !relations.data) {
          return { success: true, data: [] };
        }

        // Get the actual note entities
        const notes: any[] = [];
        for (const relation of relations.data) {
          const noteResult = await services.kgEntityService.getEntity(
            relation.to_entity_id
          );
          if (noteResult.success && noteResult.data) {
            notes.push(noteResult.data);
          }
        }

        return { success: true, data: notes };
      } catch (error) {
        logger.error('Failed to get notes:', error as Record<string, any>);
        return {
          success: false,
          error: error instanceof Error ? error.message : 'Unknown error',
        };
      }
    }
  );

  // Get deduplication configuration
  ipcMain.handle('contact:getDeduplicationConfig', async () => {
    try {
      const services = getCurrentServices();

      // Try to get custom deduplication prompt from settings
      if (services.kgSettingsService) {
        const settingResult = await services.kgSettingsService.getSetting(
          'deduplication_prompt',
          'system'
        );

        if (settingResult.success && settingResult.data?.value) {
          return {
            success: true,
            data: {
              prompt: settingResult.data.value,
              threshold: 0.7,
            },
          };
        }
      }

      // Return default config if no custom prompt
      return {
        success: true,
        data: {
          prompt: null,
          threshold: 0.7,
        },
      };
    } catch (error) {
      logger.error('Failed to get deduplication config:', error as Error);
      return {
        success: false,
        error: 'Failed to get deduplication configuration',
      };
    }
  });

  // Contact duplicate detection handler
  ipcMain.handle('contact:checkDuplicates', async (_, params: any) => {
    try {
      const services = getCurrentServices();
      logger.info('contact:checkDuplicates called with:', params);

      if (!services.kgSearchService) {
        return {
          success: false,
          error: 'Search service not available',
        };
      }

      // Transform input to SearchService format
      const properties: Record<string, any> = {
        first_name: params.firstName,
        last_name: params.lastName,
      };

      // Add emails if provided
      if (params.emails && params.emails.length > 0) {
        properties.emails = params.emails;
      }

      // Add phones if provided
      if (params.phones && params.phones.length > 0) {
        properties.phones = params.phones;
      }

      // Add optional fields
      if (params.jobTitle) properties.job_title = params.jobTitle;
      if (params.company) properties.company = params.company;

      // Call SearchService to find duplicates
      const searchResult = await services.kgSearchService.findDuplicates({
        entity_type: 'Contact',
        properties,
        similarity_threshold: 0.7,
        max_results: 10,
      });

      if (!searchResult.success) {
        return {
          success: false,
          error: searchResult.error || 'Failed to check for duplicates',
        };
      }

      const duplicates = searchResult.data || [];

      // Transform SearchResult[] to DuplicateCheckResult
      const hasDuplicates = duplicates.length > 0;
      const confidence = hasDuplicates
        ? Math.max(...duplicates.map((d) => (d.similarity || 0) * 100))
        : 0;

      const possibleDuplicates = duplicates.map((result) => ({
        id: result.entity.id,
        name:
          result.entity.name ||
          `${result.entity.properties?.first_name || ''} ${result.entity.properties?.last_name || ''}`.trim(),
        first_name: result.entity.properties?.first_name,
        last_name: result.entity.properties?.last_name,
        job_title: result.entity.properties?.job_title,
        email:
          result.entity.properties?.email ||
          result.entity.properties?.emails?.[0],
        phone:
          result.entity.properties?.phone ||
          result.entity.properties?.phones?.[0],
        company: result.entity.properties?.company,
        confidence: (result.similarity || 0) * 100,
        matchingFields: result.highlights || [],
      }));

      return {
        success: true,
        data: {
          hasDuplicates,
          confidence,
          possibleDuplicates,
          reasoning: hasDuplicates
            ? `Found ${duplicates.length} potential duplicate(s) with ${confidence.toFixed(0)}% confidence`
            : 'No duplicates found',
        },
      };
    } catch (error) {
      logger.error('Failed to check duplicates:', error as Record<string, any>);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  });

  ipcMain.handle('contact:addNote', async (_, params: any) => {
    try {
      const services = getCurrentServices();
      logger.info('contact:addNote called with:', params);

      // Create note entity
      const noteResult = await services.kgEntityService.createEntity({
        type: 'Note',
        data: {
          content: params.content,
          title: params.title || '',
          created_by: params.userId,
        },
      });

      if (!noteResult.success || !noteResult.data) {
        return {
          success: false,
          error: 'Failed to create note entity',
        };
      }

      // Create relation
      const relationResult =
        await services.kgRelationshipService.createRelation({
          from: params.contactId,
          to: noteResult.data.id,
          type: 'has_note',
          properties: {},
        });

      if (!relationResult.success) {
        logger.error('Failed to create note relation:', relationResult.error);
      }

      return {
        success: true,
        data: noteResult.data,
      };
    } catch (error) {
      logger.error('Failed to add note:', error as Record<string, any>);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  });

  ipcMain.handle(
    'contact:deleteNote',
    async (_, params: { noteId: string }) => {
      try {
        const services = getCurrentServices();
        logger.info('contact:deleteNote called with:', params);

        return await services.kgEntityService.deleteEntity(params.noteId);
      } catch (error) {
        logger.error('Failed to delete note:', error as Record<string, any>);
        return {
          success: false,
          error: error instanceof Error ? error.message : 'Unknown error',
        };
      }
    }
  );

  // Contact relationships handler
  ipcMain.handle(
    'contact:getRelationships',
    async (_, params: { contactId: string }) => {
      try {
        const services = getCurrentServices();
        logger.info('contact:getRelationships called with:', params);

        // Get all relations for this contact using queryRelations
        const relations = await services.kgRelationshipService.queryRelations({
          from_entity_id: params.contactId,
        });

        if (!relations.success || !relations.data) {
          return { success: true, data: [] };
        }

        return { success: true, data: relations.data };
      } catch (error) {
        logger.error(
          'Failed to get relationships:',
          error as Record<string, any>
        );
        return {
          success: false,
          error: error instanceof Error ? error.message : 'Unknown error',
        };
      }
    }
  );
}

/**
 * Register system utility handlers
 */
async function registerSystemHandlers(): Promise<void> {
  // ===== SYSTEM UTILITIES =====
  ipcMain.handle('kg:system:isReady', async () => {
    try {
      // Get current services dynamically (may be null if not initialized yet)
      const services = getServices();

      if (!services) {
        return {
          success: true,
          data: {
            ready: false,
            coreServicesReady: false,
            availableServices: [],
            unavailableServices: [
              'EntityService',
              'RelationshipService',
              'SearchService',
              'IntelligenceService',
              'WorkflowService',
              'SettingsService',
              'UserService',
            ],
            totalServices: 7,
          },
        };
      }

      // Check if all KG services are initialized
      const servicesReady = !!(
        services.kgEntityService &&
        services.kgRelationshipService &&
        services.kgSearchService &&
        services.kgIntelligenceService &&
        services.kgWorkflowService &&
        services.kgSettingsService &&
        services.kgUserService
      );

      const coreServicesReady = !!(
        services.kgEntityService &&
        services.kgSettingsService &&
        services.kgUserService
      );

      const availableServices: string[] = [];
      const unavailableServices: string[] = [];

      if (services.kgEntityService) availableServices.push('EntityService');
      else unavailableServices.push('EntityService');

      if (services.kgRelationshipService)
        availableServices.push('RelationshipService');
      else unavailableServices.push('RelationshipService');

      if (services.kgSearchService) availableServices.push('SearchService');
      else unavailableServices.push('SearchService');

      if (services.kgIntelligenceService)
        availableServices.push('IntelligenceService');
      else unavailableServices.push('IntelligenceService');

      if (services.kgWorkflowService) availableServices.push('WorkflowService');
      else unavailableServices.push('WorkflowService');

      if (services.kgSettingsService) availableServices.push('SettingsService');
      else unavailableServices.push('SettingsService');

      if (services.kgUserService) availableServices.push('UserService');
      else unavailableServices.push('UserService');

      return {
        success: true,
        data: {
          ready: servicesReady,
          coreServicesReady,
          availableServices,
          unavailableServices,
          totalServices: 7,
        },
      };
    } catch (error) {
      logger.error('System isReady error:', error as any);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
        data: {
          ready: false,
          coreServicesReady: false,
          availableServices: [],
          unavailableServices: [],
          totalServices: 7,
        },
      };
    }
  });

  ipcMain.handle(
    'kg:system:operation',
    async (_, params: { action: string; data?: any }) => {
      try {
        // const services = getCurrentServices(); // Reserved for future system operations
        const { action, data } = params;

        if (action === 'log') {
          // Handle frontend logging
          const { level = 'info', message, ...metadata } = data || {};
          // eslint-disable-next-line security/detect-object-injection
          const logMethod = (logger as any)[level];
          if (typeof logMethod !== 'function') {
            return { success: false, error: `Unknown log level: ${level}` };
          }
          logMethod.call(logger, `[Frontend] ${message}`, metadata);
          return { success: true };
        }

        if (action === 'getInfo') {
          return {
            success: true,
            data: {
              version: process.env.npm_package_version || '1.0.0',
              platform: process.platform,
              isDev: process.env.NODE_ENV !== 'production',
            },
          };
        }

        return { success: false, error: `Unknown system action: ${action}` };
      } catch (error) {
        logger.error('System operation error:', error as any);
        return {
          success: false,
          error: error instanceof Error ? error.message : 'Unknown error',
        };
      }
    }
  );

  ipcMain.handle('system:info', async () => {
    try {
      // const services = getCurrentServices(); // Reserved for future system info operations
      return {
        version: process.env.npm_package_version || '1.0.0',
        platform: process.platform,
        isDev: process.env.NODE_ENV !== 'production',
      };
    } catch (error) {
      logger.error('System info error:', error as any);
      return {};
    }
  });

  ipcMain.handle('system:openExternal', async (_, url: string) => {
    try {
      // const services = getCurrentServices(); // Reserved for future external operations
      await shell.openExternal(url);
      return true;
    } catch (error) {
      logger.error('Open external error:', error as any);
      return false;
    }
  });

  // ===== DELETE ALL DATA (Privacy Feature) =====
  ipcMain.handle('data:deleteAll', async () => {
    try {
      const services = getCurrentServices();

      logger.warn(
        'DATA DELETION REQUESTED - This will delete ALL user data from Knowledge Graph'
      );

      if (!services.db) {
        return {
          success: false,
          error: 'Database service not available',
        };
      }

      // Execute deletion in a transaction for atomicity
      // Delete all entities (relations and observations will cascade via FK constraints)
      await services.db.beginTransaction();

      try {
        // Delete in correct order to respect foreign key constraints
        const observationsResult = await services.db.dbRun(
          'DELETE FROM observations'
        );
        const relationsResult = await services.db.dbRun(
          'DELETE FROM relations'
        );
        const entitiesResult = await services.db.dbRun('DELETE FROM entities');

        await services.db.commitTransaction();

        logger.warn('ALL USER DATA DELETED', {
          entitiesDeleted: entitiesResult.changes,
          relationsDeleted: relationsResult.changes,
          observationsDeleted: observationsResult.changes,
          timestamp: new Date().toISOString(),
        });

        return {
          success: true,
          data: {
            deleted: true,
            entitiesDeleted: entitiesResult.changes,
            relationsDeleted: relationsResult.changes,
            observationsDeleted: observationsResult.changes,
            message:
              'All data deleted successfully. Please restart the application.',
          },
        };
      } catch (deleteError) {
        await services.db.rollbackTransaction();
        throw deleteError;
      }
    } catch (error) {
      logger.error('Data deletion error:', error as Error);
      return {
        success: false,
        error:
          error instanceof Error
            ? error.message
            : 'Unknown error occurred during data deletion',
      };
    }
  });

  // Register version checking handlers
  const { registerSimpleUpdateHandlers } = await import(
    './simpleUpdateHandlers'
  );
  await registerSimpleUpdateHandlers();
  logger.info('Version checking handlers registered');

  // Register prompts handler (returns empty array until prompts migrated to KG)
  ipcMain.handle('getAvailablePrompts', async () => {
    try {
      const services = getCurrentServices();

      if (!services.kgEntityService) {
        return {
          success: true,
          data: [],
        };
      }

      // Try to query Prompt entities from KG
      // If they don't exist yet, return empty array
      try {
        const result = await services.kgEntityService.queryEntities({
          type: 'Prompt' as any,
          is_current: true,
        });

        return {
          success: true,
          data: result.success ? result.data || [] : [],
        };
      } catch {
        // Prompts not implemented yet, return empty
        return {
          success: true,
          data: [],
        };
      }
    } catch (error) {
      logger.error('Get available prompts error:', error as any);
      return {
        success: true,
        data: [],
      };
    }
  });
  logger.info('Prompts handler registered');
}

/**
 * Register all KG IPC handlers - TRUE Knowledge Graph architecture
 * Orchestrates all domain-specific handler registration functions
 */
export async function registerAllHandlers(
  services: Services,
  window: BrowserWindow
): Promise<void> {
  mainWindow = window;

  logger.info('Registering Knowledge Graph unified handlers...');
  const startTime = Date.now();

  // Register all handler categories
  registerEntityHandlers();
  registerRelationshipHandlers();
  registerSearchHandlers();
  registerWorkflowHandlers();
  registerIntelligenceHandlers();
  registerSettingsHandlers();
  registerUserHandlers();
  await registerSystemHandlers();

  // Register integration handlers
  const { registerGmailHandlers } = await import('./gmailHandlers');
  const { registerLinkedInHandlers } = await import('./linkedinHandlers');
  const { registerMacContactHandlers } = await import('./macContactHandlers');
  const { registerAnalyticsHandlers } = await import('./analyticsHandlers');

  await registerGmailHandlers(services);
  await registerLinkedInHandlers(services);
  await registerMacContactHandlers();
  await registerAnalyticsHandlers(services);

  const endTime = Date.now();
  logger.info(
    `Knowledge Graph unified handlers registered in ${endTime - startTime}ms`
  );
  logger.info(
    'TRUE KG-first architecture now active - 7 core services + integrations'
  );
}

/**
 * Send event to renderer process
 */
export function sendToRenderer(channel: string, data: any): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(channel, data);
  }
}

/**
 * Cleanup handlers on shutdown
 */
export async function cleanupHandlers(): Promise<void> {
  const kgChannels = [
    // Entity operations
    'kg:entity:create',
    'kg:entity:get',
    'kg:entity:update',
    'kg:entity:delete',
    'kg:entity:search',
    'kg:entity:getByType',

    // Relationship operations
    'kg:relation:create',
    'kg:relation:get',
    'kg:relation:delete',
    'kg:relation:traverse',
    'kg:relation:network',

    // Search operations
    'kg:search:semantic',
    'kg:search:byEmail',
    'kg:search:byPhone',
    'kg:search:duplicates',
    'kg:search:fullText',

    // Workflow operations
    'kg:workflow:createContact',
    'kg:workflow:mergeEntities',
    'kg:workflow:previewMerge',
    'kg:workflow:findMergeCandidates',
    'kg:workflow:import',
    'kg:workflow:deduplicateAll',

    // Intelligence operations
    'kg:intelligence:generateText',
    'kg:intelligence:enrichEntity',
    'kg:intelligence:extractEntities',
    'kg:intelligence:generateEmbedding',

    // Settings operations
    'kg:settings:get',
    'kg:settings:set',
    'kg:settings:getAll',
    'kg:settings:update',

    // User operations
    'kg:user:getCurrent',
    'kg:user:update',
    'kg:user:getPreferences',
    'kg:user:setPreference',

    // Version checking operations
    'version:check',
    'version:getInfo',
    'version:download',
    'version:install',
    'version:openReleases',

    // Legacy compatibility operations
    'kg:query',
    'kg:subscribe',
    'kg:unsubscribe',
    'contact:streamlined:create',
    'contact:streamlined:companyConfirmation',
    'settings:get',

    // System operations
    'system:info',
    'system:openExternal',
  ];

  // Add system operations
  const systemChannels = [
    'kg:system:isReady',
    'kg:system:operation',
    'getAvailablePrompts',
    'system:open-external',
    'data:deleteAll',
    'contact:streamlined:create',
    'contact:streamlined:companyConfirmation',
    'company:search',
    'contact:getNotes',
    'contact:addNote',
    'contact:deleteNote',
    'contact:getRelationships',
  ];

  [...kgChannels, ...systemChannels].forEach((channel) => {
    ipcMain.removeHandler(channel);
  });

  // Cleanup version checking handlers
  const { cleanupUpdateHandlers } = require('./simpleUpdateHandlers');
  cleanupUpdateHandlers();

  logger.info('Knowledge Graph unified handlers cleaned up');
}
