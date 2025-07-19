import {
  DatabaseService,
  SettingsService,
  ContactService,
  AIService,
  SyncService,
  UserService,
  OrganizationService,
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
  organizationService: OrganizationService | null;
  transformersService: any | null;
  agentManager: any | null;
  contactEnhancementService: any | null;
  contactIntelligenceService: any | null;
  knowledgeGraphService: any | null;
  analyticsService: any | null;
  gmailService: any | null;
  companyTrackingService: any | null;
  companyAnalysisService: any | null;
  biometricAuthenticationService: any | null;
  relationshipIntelligenceService: any | null;
  opikService: OpikService | null;
  promptManager: any | null;
  postHogAnalyticsService: any | null;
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