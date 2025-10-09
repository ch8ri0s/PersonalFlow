import {
  DatabaseService,
  OpikService,
} from './services';

/**
 * Interface defining all available services in the application
 * Knowledge Graph-first architecture with 7 core KG services
 */
export interface Services {
  // Core Infrastructure
  db: DatabaseService | null;
  opikService: OpikService | null; // Observability/monitoring integration

  // THE 7 CORE KNOWLEDGE GRAPH SERVICES
  kgEntityService: any | null;        // EntityService - handles all entity CRUD
  kgRelationshipService: any | null;  // RelationshipService - handles all relationships
  kgSearchService: any | null;        // SearchService - unified search
  kgIntelligenceService: any | null;  // IntelligenceService - AI/ML features
  kgWorkflowService: any | null;      // WorkflowService - business workflows
  kgEntityMergeService: any | null;   // EntityMergeService - entity merging workflows
  kgContactWorkflowService: any | null; // ContactWorkflowService - contact-specific workflows
  kgSettingsService: any | null;      // SettingsService - settings as KG entities
  kgUserService: any | null;          // UserService - user management as KG entities

  // INTEGRATION SERVICES
  appleSyncService: any | null;       // AppleContactsSyncService - Apple Contacts sync
  postHogAnalyticsService: any | null; // PostHog analytics integration
  gmailService: any | null;            // Gmail integration
  linkedInService: any | null;         // LinkedIn integration
  analyticsService: any | null;        // Analytics service

  // Legacy Services (still referenced in code - TODO: migrate to KG services)
  contactService: any | null;          // Legacy contact service
  settingsService: any | null;         // Legacy settings service (use kgSettingsService)
  userService: any | null;             // Legacy user service (use kgUserService)
}

/**
 * Interface for TransformersService options
 */
export interface TransformersOptions {
  cacheDir: string;
  useLocalModels: boolean;
  modelName: string;
}

/**
 * Service initialization status type
 */
export interface ServiceInitResult {
  success: boolean;
  message: string;
  service?: string;
}