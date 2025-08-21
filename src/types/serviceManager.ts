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
 */
export interface Services {
  db: DatabaseService | null;
  settingsService: SettingsService | null;
  contactService: ContactService | null;
  aiService: AIService | null;
  syncService: SyncService | null;
  linkedInService: any | null;
  linkedInScraperService: any | null; // Added LinkedIn scraper service
  publicLinkedInScraperService: any | null; // Added Public LinkedIn scraper service
  linkedInCredentialsService: any | null; // Added LinkedIn credentials service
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