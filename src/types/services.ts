/**
 * TypeScript definitions for service-related types
 */
import type { Database as SqliteDatabase } from 'better-sqlite3';
import { User, Contact, Organization, Settings, EnhancementResult, Relationship } from './database';
import { 
  Entity, 
  Observation, 
  EntityRelation, 
  CreateEntityRequest, 
  CreateObservationRequest, 
  CreateEntityRelationRequest,
  EntityQuery,
  ObservationQuery,
  RelationQuery,
  EntityNetwork,
  RelationshipPath,
  ContactEntity,
  CompanyEntity,
  EntityStats,
  ObservationSummary
} from './knowledgeGraph';

// Analytics types
export interface AnalyticsEvent {
  event: string;
  properties?: Record<string, any>;
}

export interface AnalyticsUser {
  id: string;
  properties?: Record<string, any>;
}

export interface AnalyticsOrganization {
  id: string;
  properties?: Record<string, any>;
}

// Generic service result type
export interface ServiceResult<T> {
  success: boolean;
  data?: T;
  message?: string;
  error?: string;
  code?: number;
}

// Settings data type matching BDD specification
interface SettingsData {
  // General Settings
  language: 'en' | 'fr';
  theme: 'light' | 'dark' | 'system';
  contactsPerPage: 5 | 10 | 20 | 50 | 100;
  companiesPerPage: 5 | 10 | 20 | 50 | 100;
  
  // AI Settings
  aiModel: 'embedded' | 'openai';
  openaiApiKey?: string;
  customPrompts?: Record<string, any>;
  
  // Privacy Settings
  debugTraces: boolean;
  
  // Gmail Integration
  gmailConnected: boolean;
  gmailEmail?: string;
  
  // Analytics Settings (for backward compatibility)
  analyticsSettings: {
    enabled: boolean;
    posthogApiKey?: string;
    posthogHost?: string;
    shareErrorData: boolean;
    shareUsageData: boolean;
  };
  analyticsEnabled: boolean;
  
  // Legacy settings (for backward compatibility)
  syncEnabled?: boolean;
  syncFrequency?: string;
  syncLastRun?: string | null;
  aiEnabled?: boolean;
  notificationsEnabled?: boolean;
  reminderNotifications?: boolean;
  defaultView?: string;
  startMinimized?: boolean;
  minimizeToTray?: boolean;
  devMode?: boolean;
  verboseLogging?: boolean;
  anthropicApiKey?: string;
  mistralApiKey?: string;
  googleApiKey?: string;
  googleSearchEngineId?: string;
  syncCredentials?: Record<string, any>;
  syncPassword?: string;
  emailPassword?: string;
  databasePassword?: string;
  linkedinApiKey?: string;
  contactTableSort?: {
    field: string;
    direction: string;
  };
  contactTableCalculations?: Record<string, any>;
  aiSettings?: {
    model: string;
    useLocalModels: boolean;
  };
  syncSettings?: {
    autoSync: boolean;
    syncInterval: number;
  };
  linkedInSettings?: {
    useProxy: boolean;
  };
  [key: string]: any;
}

// Base service interface
export interface BaseService {
  initialize(): Promise<boolean | void>;
  shutdown(): Promise<void>;
}

// Database service constructor interface
export interface DatabaseServiceConstructor {
  getInstance(): Promise<DatabaseService>;
}

// Database service types
export interface DatabaseService extends BaseService {
  initialize(): Promise<void>;
  shutdown(): Promise<void>;
  isConnected(): boolean;
  dbGet(sql: string, params?: any[]): Promise<any>;
  dbAll(sql: string, params?: any[]): Promise<any[]>;
  dbRun(sql: string, params?: any[]): Promise<{ changes: number; lastID: number }>;
  dbExec(sql: string): Promise<void>;
  prepare(sql: string): any;
  beginTransaction(): Promise<void>;
  commitTransaction(): Promise<void>;
  rollbackTransaction(): Promise<void>;
  backup(targetPath: string): Promise<void>;
  restore(sourcePath: string): Promise<void>;
  vacuum(): Promise<void>;
  getTableInfo(tableName: string): Promise<any[]>;
  getTableNames(): Promise<string[]>;
  getIndexes(tableName: string): Promise<any[]>;
  createIndex(tableName: string, columnName: string, unique?: boolean): Promise<void>;
  dropIndex(indexName: string): Promise<void>;
  getVersion(): Promise<string>;
  migrate(targetVersion?: string): Promise<void>;
  // Migration methods
  runMigrations(): Promise<void>;
  revertLastMigration(): Promise<void>;
  createMigration(name: string): string;
  getPendingMigrations(): Promise<string[]>;
  getExecutedMigrations(): Promise<string[]>;
  // Database statistics and monitoring
  getDatabaseStats(): Promise<{
    page_count: number;
    page_size: number;
    freelist_count: number;
    schema_version: number;
    user_version: number;
    application_id: number;
    auto_vacuum: number;
    incremental_vacuum: number;
    wal_autocheckpoint: number;
  }>;
  // Raw database access for special cases
  getRawDatabase(): SqliteDatabase;
  // Encryption key management methods
  getEncryptionKeyStatus(): Promise<{
    isSecureStorageAvailable: boolean;
    hasSecureKey: boolean;
    hasLegacyKey: boolean;
    storageMethod: 'secure' | 'legacy' | 'none';
  }>;
  migrateLegacyEncryptionKey(): Promise<boolean>;
  regenerateEncryptionKey(): Promise<void>;
  getCurrentEncryptionKey(): Buffer | null;
}

// User service types
export interface UserService extends BaseService {
  getCurrentUser(): Promise<User | null>;
  getById(id: string): Promise<User | null>;
  create(userData: Partial<User>): Promise<ServiceResult<User>>;
  update(id: string, userData: Partial<User>): Promise<ServiceResult<User>>;
  delete(id: string): Promise<ServiceResult<boolean>>;
  getOnboardingStatus(): Promise<{ completed: boolean; step: number }>;
  updateOnboardingStatus(step: number, completed: boolean): Promise<User>;
  updateProfile(profileData: Partial<User>): Promise<User>;
  setProfilePicture(imagePath: string): Promise<{ path: string }>;
  getAll(): Promise<User[]>;
}

export interface ContactFilter {
  user_id?: string;
  org_id?: string;
  search?: string;
  sort?: string;
  sortBy?: string;
  order?: 'ASC' | 'DESC';
  sortOrder?: 'ASC' | 'DESC';
  limit?: number;
  offset?: number;
  hasEmail?: boolean;
  hasPhone?: boolean;
  createdAfter?: Date;
  createdBefore?: Date;
  lastContactedAfter?: Date;
  lastContactedBefore?: Date;
}

// Contact service types
export interface ContactService extends BaseService {
  initialize(): Promise<void>;
  shutdown(): Promise<void>;
  create(data?: Partial<Contact>): Promise<ServiceResult<Contact>>;
  getById(id: string): Promise<Contact | null>;
  getAll(filters?: ContactFilter): Promise<Contact[]>;
  getByUser(userId: string): Promise<Contact[]>;
  getByOrg(orgId: string): Promise<Contact[]>;
  search(query: string): Promise<Contact[]>;
  update(id: string, updates: Partial<Contact>): Promise<ServiceResult<Contact>>;
  delete(id: string): Promise<ServiceResult<boolean>>;
  addTag(contactId: string, tagName: string): Promise<ServiceResult<boolean>>;
  removeTag(contactId: string, tagName: string): Promise<ServiceResult<boolean>>;
  getTags(contactId: string): Promise<string[]>;
  updateTags(contactId: string, tags: string[]): Promise<ServiceResult<boolean>>;
  getContactTags(contactId: string): Promise<string[]>;
  updateLastContacted(contactId: string, date?: string): Promise<ServiceResult<boolean>>;
  // Compatibility methods
  createContact(data?: Partial<Contact>): Promise<Contact | null>;
  getContactById(id: string): Promise<Contact | null>;
  getContacts(filters?: ContactFilter): Promise<{ success: boolean; contacts: Contact[] }>;
  getContactsByUser(userId: string): Promise<Contact[]>;
  getContactsByOrg(orgId: string): Promise<Contact[]>;
  updateContact(id: string, data: Partial<Contact>): Promise<Contact | null>;
  deleteContact(id: string): Promise<boolean>;
  searchContacts(query: string): Promise<Contact[]>;
  // Export methods
  exportContacts(filePath: string, format: string): Promise<void>;
  exportContactDetails(contactId: string, filePath: string, format: string): Promise<void>;
}

// Organization service types
export interface OrganizationService extends BaseService {
  getAll(filters?: any): Promise<Organization[]>;
  getById(id: string): Promise<Organization | null>;
  getByUser(userId: string): Promise<Organization[]>;
  create(orgData: Partial<Organization>): Promise<ServiceResult<Organization>>;
  update(
    id: string,
    orgData: Partial<Organization>
  ): Promise<ServiceResult<Organization>>;
  delete(id: string): Promise<ServiceResult<boolean>>;
  search(query: string, filters?: any): Promise<Organization[]>;
}

// Settings service types
export interface SettingsService extends BaseService {
  db: DatabaseService | null;
  settings: SettingsData | null;
  userDataPath: string;
  initialized: boolean;
  initializing: boolean;
  getAll(): Promise<Record<string, any>>;
  get(key: string, defaultValue?: any): Promise<any>;
  set(key: string, value: any, encrypt?: boolean): Promise<boolean>;
  delete(key: string): Promise<boolean>;
  resetSettings(): Promise<ServiceResult<boolean>>;
  getSettings(): Promise<Record<string, any>>;
  saveSettings(newSettings: Partial<SettingsData>): Promise<ServiceResult<boolean>>;
  ensureSettingsTable(): Promise<boolean>;
  loadSettings(): Promise<void>;
  loadSettingsFromDb(): Promise<Record<string, any> | null>;
  loadSettingsFromFile(): void;
  saveSettingsToDb(): Promise<boolean>;
  saveSettingsToFile(): boolean;
  getDefaultSettings(): Record<string, any>;
  shouldEncryptSetting(key: string): boolean;
  defaultSettings: Record<string, any>;
}

// AI service types
export interface AIService extends BaseService {
  enhanceContact(contact: Contact): Promise<{
    contact: Contact;
    changes: EnhancementResult[];
    relationships: Relationship[];
    rawOutput: string;
  }>;
  generateOutreachTemplate(contact: Contact, purpose: string): Promise<string>;
  summarizeNotes(contact: Contact, notes: any[]): Promise<string>;
  clearModelCache(): Promise<void>;
  initialize(): Promise<void>;
  shutdown(): Promise<void>;
  // Add missing method signatures for handler compatibility
  generateText(prompt: string, options?: any): Promise<{ text: string }>;
  enrichContact(contactData: any, options?: any): Promise<any>;
  generateEmailTemplate(templateRequest: any): Promise<{ template: string }>;
  summarize(content: string, options?: any): Promise<{ summary: string }>;
  // Opik integration
  setOpikService(opikService: OpikService | null): void;
  generateResponse(prompt: string, options?: any): Promise<ServiceResult<any>>;
}

// Sync service types
export interface SyncService extends BaseService {
  syncStatus: 'idle' | 'syncing' | 'error';
  lastSyncTime: number | null;
  syncNow(): Promise<ServiceResult<boolean>>;
  enableAutoSync(interval: number): void;
  disableAutoSync(): void;
}

export interface TransformersService extends BaseService {
  initialized: boolean;
  modelId: string;
  cacheDir: string;
  useLocalModels: boolean;
  model: any;
  initialize(): Promise<void>;
  shutdown(): Promise<void>;
  generateText(prompt: string, options?: any): Promise<string>;
  clearCache(): Promise<boolean>;
  ensureModelLoaded(): Promise<void>;
  initializeModule(): Promise<void>;
  loadModel(modelId: string): Promise<void>;
  pipeline(task: string, ...args: any[]): Promise<any>;
}

// LinkedIn service types
export interface LinkedInService extends BaseService {
  enrichContact(
    contactId: string,
    linkedInUrl: string
  ): Promise<ServiceResult<{
    data: Partial<Contact>;
    changes: EnhancementResult[];
  }>>;
}

// LinkedIn scraper service types
export interface LinkedInScraperService extends BaseService {
  initialize(): Promise<boolean>;
  setCredentials(email: string, password: string): Promise<boolean>;
  login(): Promise<boolean>;
  scrapeProfile(query: string, showBrowser?: boolean, debugCallback?: (debugInfo: any) => void): Promise<Record<string, any>>;
  scrapeCompany(companyUrl: string): Promise<any>;
  logout(): Promise<void>;
  shutdown(): Promise<void>;
  isInitialized: boolean;
  getCredentials(): Promise<any>;
  testBrowserVisibility(): Promise<boolean>;
}

// LinkedIn credentials service types
export interface LinkedInCredentialsService extends BaseService {
  saveCredentials(credentials: { email: string; password: string; lastValidated?: string }): Promise<void>;
  getCredentials(): Promise<{ email: string; password: string; lastValidated?: string } | null>;
  clearCredentials(): Promise<void>;
  validateCredentialsOnStartup(): Promise<{
    hasCredentials: boolean;
    accessible: boolean;
    lastValidated: string | null;
    email?: string;
  }>;
  updateLastValidated(timestamp?: string): Promise<void>;
}

// Payment service types
export interface PaymentService extends BaseService {
  getSubscriptionStatus(): Promise<Record<string, any>>;
  createSubscription(customerId: string, priceId: string): Promise<any>;
  cancelSubscription(subscriptionId: string): Promise<any>;
}

// Reporting service types
export interface ReportingService extends BaseService {
  generateContactReport(): Promise<Record<string, any>>;
  generateActivityReport(): Promise<Record<string, any>>;
  generateFollowUpReport(): Promise<Record<string, any>>;
  initialize(): Promise<void>;
  getContactActivity(startDate?: string, endDate?: string): Promise<any>;
  getNotesActivity(startDate?: string, endDate?: string): Promise<any>;
  getRemindersActivity(startDate?: string, endDate?: string): Promise<any>;
  getDashboardMetrics(): Promise<any>;
}

// Agent manager types
export interface AgentManager extends BaseService {
  getAgents(): Promise<Record<string, any>[]>;
  runAgent(agentId: string, params: Record<string, any>): Promise<Record<string, any>>;
}

// Contact enhancement service types
export interface ContactEnhancementService extends BaseService {
  enhanceContact(contactId: string): Promise<ServiceResult<EnhancementResult[]>>;
  getEnhancementHistory(contactId: string): Promise<EnhancementResult[]>;
}

// Analytics service types
export interface AnalyticsService extends BaseService {
  enableAnalytics(apiKey?: string, host?: string): Promise<ServiceResult<boolean>>;
  disableAnalytics(): Promise<ServiceResult<boolean>>;
  track(event: string, properties?: Record<string, any>): Promise<void>;
  identify(userId?: string, properties?: Record<string, any>): Promise<void>;
  page(pageName: string, properties?: Record<string, any>): Promise<void>;
  trackError(errorData: {
    error: Error;
    context?: Record<string, any>;
    userId?: string;
    service?: string;
    action?: string;
  }): Promise<void>;
  getStatus(): { enabled: boolean; userId: string | null; sessionId: string };
  flush(): Promise<void>;
}

// Company Tracking service types
export interface CompanyTrackingService extends BaseService {
  trackCompany(companyId: string): Promise<ServiceResult<boolean>>;
  untrackCompany(companyId: string): Promise<ServiceResult<boolean>>;
  getTrackedCompanies(): Promise<Organization[]>;
  getCompanyUpdates(companyId: string, since: Date): Promise<any[]>;
}

// Gmail service types
export interface GmailService extends BaseService {
  startOAuthFlow(): Promise<{ success: boolean; message: string }>;
  handleOAuthCallback(code: string): Promise<void>;
  getConnectionStatus(): Promise<{ connected: boolean; email?: string }>;
  disconnect(): Promise<void>;
  syncEmails(options?: { maxResults?: number }): Promise<any>;
}

export interface BiometricAuthenticationService extends BaseService {
  // Platform capability detection
  getCapabilities(): Promise<ServiceResult<{
    available: boolean;
    platformSupported: boolean;
    methods: string[];
  }>>;
  
  // User biometric status and settings
  getStatus(userId: string): Promise<ServiceResult<{
    enabled: boolean;
    available: boolean;
    capabilities: any;
    lastAuth: number;
    isAuthenticated: boolean;
  }>>;
  
  // Authentication methods
  authenticate(reason?: string): Promise<ServiceResult<{
    success: boolean;
    timestamp: number;
    method: string;
  }>>;
  
  // Biometric configuration
  enable(userId: string): Promise<ServiceResult<boolean>>;
  disable(userId: string): Promise<ServiceResult<boolean>>;
  
  // Session management
  isAuthenticated(): Promise<ServiceResult<boolean>>;
  getSettings(): Promise<ServiceResult<any>>;
  
  // Testing and availability
  testAvailability(): Promise<ServiceResult<{
    available: boolean;
    methods: string[];
    error?: string;
  }>>;
  
  // Custom authentication prompts
  prompt(message: string, userId?: string): Promise<ServiceResult<{
    success: boolean;
    timestamp: number;
    method: string;
  }>>;
}

// Add OpikService type definition before Services interface
export interface OpikService extends BaseService {
  isEnabled(): boolean;
  getConfiguration(): any;
  createTrace(name: string, input: any, metadata?: Record<string, any>, tags?: string[]): Promise<string | null>;
  completeTrace(traceId: string, output: any, metadata?: Record<string, any>, feedbackScores?: Array<{ name: string; value: number; reason?: string }>): Promise<void>;
  logLLMCall(model: string, provider: string, prompt: string, response: string, metadata: any): Promise<void>;
  createDataset(name: string, description?: string): Promise<string | null>;
  addFeedbackScore(traceId: string, name: string, value: number, reason?: string): Promise<void>;
  setEnabled(enabled: boolean): Promise<ServiceResult<boolean>>;
  updateConfiguration(config: any): Promise<ServiceResult<any>>;
  getTrackingDecorator(): any;
}

export interface Services {
  db: DatabaseService | null;
  settingsService: SettingsService | null;
  contactService: ContactService | null;
  aiService: AIService | null;
  syncService: SyncService | null;
  linkedInService: LinkedInService | null;
  linkedInScraperService: LinkedInScraperService | null;
  publicLinkedInScraperService: any | null;
  linkedInCredentialsService: LinkedInCredentialsService | null;
  paymentService: PaymentService | null;
  reportingService: ReportingService | null;
  userService: UserService | null;
  organizationService: OrganizationService | null;
  transformersService: TransformersService | null;
  agentManager: AgentManager | null;
  contactEnhancementService: ContactEnhancementService | null;
  contactIntelligenceService: any | null;
  knowledgeGraphService: KnowledgeGraphService | null;
  analyticsService: AnalyticsService | null;
  postHogAnalyticsService: PostHogAnalyticsService | null;
  gmailService: any | null;
  companyTrackingService: CompanyTrackingService | null;
  companyAnalysisService: CompanyAnalysisService | null;
  biometricAuthenticationService: BiometricAuthenticationService | null;
  relationshipIntelligenceService: any | null;
  opikService: OpikService | null;
  promptManager: any | null;
  performanceMonitoringService: PerformanceMonitoringService | null;
}

// Knowledge Graph Service types
export interface KnowledgeGraphService extends BaseService {
  // Core CRUD operations
  createEntity(entity: CreateEntityRequest): Promise<ServiceResult<Entity>>;
  getEntity(id: string): Promise<ServiceResult<Entity>>;
  updateEntity(id: string, updates: Partial<Entity>): Promise<ServiceResult<Entity>>;
  deleteEntity(id: string): Promise<ServiceResult<boolean>>;
  searchEntities(query: EntityQuery): Promise<ServiceResult<Entity[]>>;

  // Observation operations  
  addObservation(observation: CreateObservationRequest): Promise<ServiceResult<Observation>>;
  getObservations(query: ObservationQuery): Promise<ServiceResult<Observation[]>>;
  updateObservation(id: string, updates: Partial<Observation>): Promise<ServiceResult<Observation>>;
  deleteObservation(id: string): Promise<ServiceResult<boolean>>;

  // Relationship operations
  createRelation(relation: CreateEntityRelationRequest): Promise<ServiceResult<EntityRelation>>;
  getRelations(query: RelationQuery): Promise<ServiceResult<EntityRelation[]>>;
  updateRelation(id: string, updates: Partial<EntityRelation>): Promise<ServiceResult<EntityRelation>>;
  deleteRelation(id: string): Promise<ServiceResult<boolean>>;

  // Network analysis
  getEntityNetwork(entityId: string, degrees?: number): Promise<ServiceResult<EntityNetwork>>;
  findRelationshipPath(fromId: string, toId: string, maxDegrees?: number): Promise<ServiceResult<RelationshipPath[]>>;
  
  // Integration with existing data
  linkContactToEntity(contactId: string, entityId: string, isPrimary?: boolean): Promise<ServiceResult<ContactEntity>>;
  linkCompanyToEntity(companyId: string, entityId: string, isPrimary?: boolean): Promise<ServiceResult<CompanyEntity>>;
  
  // Analytics and insights
  getEntityStats(): Promise<ServiceResult<EntityStats>>;
  getObservationSummary(entityId: string): Promise<ServiceResult<ObservationSummary>>;

  // Convenience methods
  createPersonFromContact(contact: Contact): Promise<ServiceResult<Entity>>;
  getEntityByContactId(contactId: string): Promise<ServiceResult<Entity>>;
  getEntityByCompanyId(companyId: string): Promise<ServiceResult<Entity>>;
}

// PostHog Analytics Service interface
export interface PostHogAnalyticsService extends BaseService {
  // Event tracking
  trackEvent(event: string, properties?: Record<string, any>): Promise<ServiceResult<void>>;
  trackPageView(url: string, properties?: Record<string, any>): Promise<ServiceResult<void>>;
  trackBatch(events: AnalyticsEvent[]): Promise<ServiceResult<void>>;
  
  // User identification
  identifyUser(userId: string, properties?: Record<string, any>): Promise<ServiceResult<void>>;
  
  // Organization/group tracking
  setOrganizationContext(organizationId: string, properties?: Record<string, any>): Promise<ServiceResult<void>>;
  
  // Feature flags
  isFeatureEnabled(): Promise<ServiceResult<boolean>>;
  
  // Utility methods
  flush(): Promise<ServiceResult<void>>;
  reloadSettings(): Promise<ServiceResult<void>>;
}

// Company Analysis Service interface
export interface CompanyAnalysisService extends BaseService {
  // Company analysis methods
  analyzeCompany(companyData: any): Promise<any>;
  analyzeCompanyDetailed(companyData: any): Promise<any>;
  categorizeCompanies(companies: any[]): Promise<any>;
}

// Performance Monitoring Service interface
export interface PerformanceMonitoringService extends BaseService {
  startMonitoring(): void;
  stopMonitoring(): void;
  getRecentMetrics(count?: number): any[];
  getServiceHealth(): any[];
  getRecentAlerts(count?: number): any[];
  getCurrentMetrics(): any | null;
  updateThresholds(newThresholds: any): void;
  getThresholds(): any;
}
