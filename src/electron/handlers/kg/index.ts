import { logger } from '../../../utils/logger';

// Import all KG handler registration functions
import { registerEntityHandlers } from './entityHandlers';
import { registerRelationHandlers } from './relationHandlers';
import { registerSearchHandlers } from './searchHandlers';
import { registerWorkflowHandlers } from './workflowHandlers';
import { registerIntelligenceHandlers } from './intelligenceHandlers';
import { registerSettingsHandlers } from './settingsHandlers';
import { registerUserHandlers } from './userHandlers';

// Import service types
import type { EntityService } from '../../../services/kg/EntityService';
import type { RelationshipService } from '../../../services/kg/RelationshipService';
import type { SearchService } from '../../../services/kg/SearchService';
import type { WorkflowService } from '../../../services/kg/WorkflowService';
import type { IntelligenceService } from '../../../services/kg/IntelligenceService';
import type { SettingsService } from '../../../services/kg/SettingsService';
import type { UserService } from '../../../services/kg/UserService';

export interface KnowledgeGraphServices {
  entityService: EntityService;
  relationshipService: RelationshipService;
  searchService: SearchService;
  workflowService: WorkflowService;
  intelligenceService: IntelligenceService;
  settingsService: SettingsService;
  userService: UserService;
}

/**
 * Register all Knowledge Graph IPC handlers
 * This is the unified entry point for all KG-related IPC communication
 *
 * Architecture: 7 unified handlers for the entire Knowledge Graph
 * - entityHandlers: All entity CRUD operations
 * - relationHandlers: All relationship operations
 * - searchHandlers: All search and discovery operations
 * - workflowHandlers: All business workflow operations
 * - intelligenceHandlers: All AI/ML operations
 * - settingsHandlers: All settings/preferences/consent operations
 * - userHandlers: All user management operations
 */
export function registerKnowledgeGraphHandlers(
  services: KnowledgeGraphServices
): void {
  logger.info('Registering Knowledge Graph IPC handlers...');

  try {
    // Validate all services are provided
    const requiredServices = [
      'entityService',
      'relationshipService',
      'searchService',
      'workflowService',
      'intelligenceService',
      'settingsService',
      'userService',
    ];

    for (const serviceName of requiredServices) {
      if (!services[serviceName as keyof KnowledgeGraphServices]) {
        throw new Error(`Missing required service: ${serviceName}`);
      }
    }

    // Register each handler group
    registerEntityHandlers(services.entityService);
    registerRelationHandlers(services.relationshipService);
    registerSearchHandlers(services.searchService);
    registerWorkflowHandlers(services.workflowService);
    registerIntelligenceHandlers(services.intelligenceService);
    registerSettingsHandlers(services.settingsService);
    registerUserHandlers(services.userService);

    logger.info('✅ All Knowledge Graph IPC handlers registered successfully');
    logger.info('📊 Handler Summary:', {
      totalHandlerFiles: 7,
      architecture: 'Knowledge Graph-first',
      coverage: 'Complete CRUD + AI + Workflows + Settings + Users',
    });
  } catch (error) {
    logger.error('❌ Failed to register Knowledge Graph handlers:', {
      error: (error as Error).message,
      stack: (error as Error).stack,
    });
    throw error;
  }
}

/**
 * Get list of all available KG IPC channels
 * Useful for documentation and debugging
 */
export function getKnowledgeGraphChannels(): Record<string, string[]> {
  return {
    entity: [
      'entity:create',
      'entity:get',
      'entity:update',
      'entity:delete',
      'entity:query',
      'entity:getByType',
      'entity:searchByName',
      'entity:exists',
      'entity:batchCreate',
      'entity:getHistory',
    ],

    relation: [
      'relation:create',
      'relation:get',
      'relation:delete',
      'relation:query',
      'relation:getEntityRelations',
      'relation:findPath',
      'relation:getNetwork',
      'relation:addEmailToContact',
      'relation:addPhoneToContact',
      'relation:linkContactToCompany',
      'relation:addParticipantToMeeting',
      'relation:tagEntity',
      'relation:exists',
    ],

    search: [
      'search:universal',
      'search:semantic',
      'search:findByProperty',
      'search:findByEmail',
      'search:findByPhone',
      'search:findDuplicates',
      'search:getEntityNetwork',
      'search:fullText',
      'search:advanced',
      'search:suggestions',
    ],

    workflow: [
      'workflow:createContact',
      'workflow:mergeEntities',
      'workflow:bulkImport',
      'workflow:execute',
      'workflow:extractAndCreateEntities',
      'workflow:importFromSource',
      'workflow:exportData',
    ],

    intelligence: [
      'intelligence:generateEmbedding',
      'intelligence:storeEmbedding',
      'intelligence:extractEntities',
      'intelligence:inferRelationships',
      'intelligence:findDuplicateGroups',
      'intelligence:generateInsights',
      'intelligence:storeInsight',
      'intelligence:analyzeText',
      'intelligence:getRecommendations',
    ],

    settings: [
      'settings:get',
      'settings:set',
      'settings:getByCategory',
      'settings:getAll',
      'settings:delete',
      'settings:setPreferences',
      'settings:getPreferences',
      'settings:getAllPreferences',
      'settings:recordConsent',
      'settings:hasConsent',
      'settings:getUserConsents',
      'settings:revokeConsent',
      'settings:exportUserData',
      'settings:deleteUserData',
      'settings:importSettings',
      'settings:resetToDefaults',
    ],

    user: [
      'user:create',
      'user:findByUsername',
      'user:findByEmail',
      'user:get',
      'user:update',
      'user:authenticate',
      'user:validateSession',
      'user:createSession',
      'user:deleteSession',
      'user:getUserSessions',
      'user:revokeAllSessions',
      'user:getProfile',
      'user:getStatistics',
      'user:delete',
      'user:changePassword',
      'user:getCurrentUser',
    ],
  };
}

/**
 * Validate handler registration
 * Useful for testing and debugging
 */
export function validateHandlerRegistration(): boolean {
  const channels = getKnowledgeGraphChannels();
  const { ipcMain } = require('electron');

  let allRegistered = true;
  const missingHandlers: string[] = [];

  for (const [category, channelList] of Object.entries(channels)) {
    for (const channel of channelList) {
      // Note: There's no direct way to check if a handler is registered in Electron
      // This is a placeholder for potential future validation logic
      logger.debug(`Validating handler: ${channel}`);
    }
  }

  if (missingHandlers.length > 0) {
    logger.error('Missing IPC handlers:', missingHandlers);
    allRegistered = false;
  }

  return allRegistered;
}

export * from './entityHandlers';
export * from './relationHandlers';
export * from './searchHandlers';
export * from './workflowHandlers';
export * from './intelligenceHandlers';
export * from './settingsHandlers';
export * from './userHandlers';
