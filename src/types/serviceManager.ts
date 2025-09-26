import {
  DatabaseService,
  SettingsService,
  ContactService,
  AIService,
  SyncService,
  UserService,
  OpikService,
} from './services';

/**
 * Interface defining all available services in the application
 * TRUE Knowledge Graph first architecture - Legacy services are null, only KG services matter
 */
export interface Services {
  db: DatabaseService | null;

  // LEGACY SERVICES - ALL NULL (kept for backward compatibility only)
  settingsService: SettingsService | null;
  contactService: ContactService | null;
  aiService: AIService | null;
  syncService: SyncService | null;
  linkedInService: any | null;
  linkedInScraperService: any | null;
  publicLinkedInScraperService: any | null;
  linkedInCredentialsService: any | null;
  paymentService: any | null;
  reportingService: any | null;
  userService: UserService | null;
  transformersService: any | null;
  agentManager: any | null;
  contactEnhancementService: any | null;
  contactIntelligenceService: any | null;
  knowledgeGraphService: any | null;
  analyticsService: any | null;
  gmailService: any | null;
  biometricAuthenticationService: any | null;
  relationshipIntelligenceService: any | null;
  opikService: OpikService | null;
  promptManager: any | null;
  postHogAnalyticsService: any | null;
  companyService: any | null;
  performanceMonitoringService: any | null;
  contactCreationMonitoringService: any | null;
  embeddingsService: any | null;
  vectorStoreService: any | null;
  contactVectorDeduplicationService: any | null;
  contactDeduplicationService: any | null;
  contactWorkflowOrchestrator: any | null;
  secureStorageService: any | null;
  reminderService: any | null;
  companyExtractionService: any | null;
  companyDeduplicationService: any | null;
  taggingService: any | null;
  companyIntelligenceService: any | null;
  relationshipService: any | null;

  // THE 7 CORE KNOWLEDGE GRAPH SERVICES - THE ONLY SERVICES THAT MATTER
  kgEntityService: any | null;        // EntityService - handles all entity CRUD
  kgRelationshipService: any | null;  // RelationshipService - handles all relationships
  kgSearchService: any | null;        // SearchService - unified search
  kgIntelligenceService: any | null;  // IntelligenceService - AI/ML features
  kgWorkflowService: any | null;      // WorkflowService - business workflows
  kgSettingsService: any | null;      // SettingsService - settings as KG entities
  kgUserService: any | null;          // UserService - user management as KG entities

  // LINKEDIN OAUTH SERVICES
  linkedInAuthService: any | null;    // LinkedInAuthenticationService - OAuth flow
  linkedInSessionService: any | null; // LinkedInSessionService - Session management

  // GMAIL OAUTH SERVICE
  gmailAuthService: any | null;       // GmailAuthenticationService - OAuth flow and Gmail API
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