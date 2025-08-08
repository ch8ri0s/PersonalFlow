import { contextBridge, ipcRenderer } from 'electron';
import type { Contact } from './types/database';
import type { ServiceResult } from './types/services';
import type { EnhancementResult, Relationship } from './types/database';
import { logger as loggerUtil } from './utils/logger';
import { 
  Entity, 
  EntityRelation, 
  Observation, 
  CreateEntityRequest, 
  CreateEntityRelationRequest, 
  CreateObservationRequest,
  EntityQuery,
  RelationQuery,
  ObservationQuery,
  EntityNetwork,
  RelationshipPath,
  ContactEntity,
  CompanyEntity,
  EntityStats,
  ObservationSummary
} from './types/knowledgeGraph';

// --- Patch console methods to forward logs to main process ---
const _console = { ...console };
let ipcReady = false;

// Wait for ipcRenderer to be ready
ipcRenderer.on('ipc-ready', () => {
  ipcReady = true;
  loggerUtil.info('[PRELOAD] IPC Ready, logging enabled');
});

// Queue to store logs until IPC is ready
const logQueue: Array<{level: string, args: any[]}> = [];

['log', 'warn', 'error', 'debug'].forEach((level) => {
  const orig = (console as any)[level];
  (console as any)[level] = function (...args: any[]) {
    try {
      if (ipcReady) {
        // Forward to main process
        ipcRenderer.send('preload-log', { level, args });
        // Process any queued logs
        while (logQueue.length > 0) {
          const queuedLog = logQueue.shift();
          if (queuedLog) {
            ipcRenderer.send('preload-log', queuedLog);
          }
        }
      } else {
        // Queue the log until IPC is ready
        logQueue.push({ level, args });
      }
    } catch (e) {
      // Ignore if ipcRenderer is not available
    }
    // Call original
    orig.apply(console, args);
  };
});

// --- Register additional emergency handlers for critical functions ---
ipcRenderer.on('app-ready', () => {
  loggerUtil.info('[PRELOAD] App ready event received');
  ipcReady = true;
  
  // Register a direct fallback handler for contacts
  ipcRenderer.send('register-fallbacks');
});
try {
  // Use imported logger
  loggerUtil?.info?.('[PRELOAD] Preload script loaded!');
} catch (e) {
  // Fallback to console if logger is not available
  // (e.g., in renderer build or if require fails)
  // eslint-disable-next-line no-console
  console.info('[PRELOAD] Preload script loaded! (no logger available)');
}

interface ElectronAPI {
  // IPC Event handling
  ipcRenderer: {
    on: (channel: string, listener: (event: any, ...args: any[]) => void) => void;
    removeListener: (channel: string, listener: (event: any, ...args: any[]) => void) => void;
    invoke: (channel: string, ...args: any[]) => Promise<any>;
  };

  // System & Settings
  saveSettings: (settings: Record<string, any>) => Promise<{ success: boolean; error?: string }>;
  getSettings: () => Promise<Record<string, any>>;
  resetDatabase: () => Promise<void>;
  getAppVersion: () => Promise<string>;
  log: (level: string, message: string, meta?: any) => Promise<void>;

  // Contact management
  getContacts: () => Promise<Contact[]>;
  getAllContacts: () => Promise<Contact[]>;
  getContactById: (id: string) => Promise<Contact>;
  createContact: (contactData: Partial<Contact>) => Promise<ServiceResult<Contact>>;
  updateContact: (id: string, contactData: Partial<Contact>) => Promise<ServiceResult<Contact>>;
  deleteContact: (id: string) => Promise<ServiceResult<boolean>>;

  // AI Prompt Management
  getAvailablePrompts: () => Promise<ServiceResult<any>>;
  saveCustomPrompt: (category: string, key: string, template: string) => Promise<ServiceResult<boolean>>;
  resetPrompts: () => Promise<ServiceResult<boolean>>;

  // Notes
  createNote: (noteData: any) => Promise<any>;
  getNotesByContactId: (contactId: string) => Promise<any[]>;

  // Reminders
  getRemindersByContactId: (contactId: string) => Promise<any[]>;

  // AI Model & Enhancement
  clearModelCache: () => Promise<void>;
  enhanceContact: (contactId: string) => Promise<{
    success: boolean;
    data?: {
      contact: Contact;
      changes: EnhancementResult[];
      relationships: Relationship[];
      rawOutput: string;
    };
    message?: string;
  }>;

  // Company CRUD Operations
  'company:create': (companyData: any) => Promise<any>;
  'company:getById': (id: string) => Promise<any>;
  'company:getAll': () => Promise<any>;
  'company:getAllCompanies': () => Promise<any>;
  'company:update': (id: string, updates: any) => Promise<any>;
  'company:delete': (id: string) => Promise<any>;
  
  // Company Extraction Operations  
  'company:extractFromEmail': (email: string) => Promise<any>;
  'company:extractFromEmailSignature': (signature: string, email: string) => Promise<any>;
  'company:processAllContacts': () => Promise<any>;
  
  // Company Intelligence Operations
  'company:findDuplicates': (companyData?: any) => Promise<any>;
  'company:getMergePreview': (primaryId: string, duplicateId: string) => Promise<any>;
  'company:mergeDuplicates': (primaryId: string, duplicateId: string, options?: any) => Promise<any>;
  
  // Company Enhancement Operations
  'company:enhanceWithAI': (companyId: string) => Promise<any>;
  'company:classifyIndustry': (companyId: string) => Promise<any>;
  'company:verifyManually': (companyId: string, verificationData: any) => Promise<any>;
  'company:bulkEnrichment': (companyIds?: string[]) => Promise<any>;
  
  // Company Analytics Operations
  'company:getStats': () => Promise<any>;
  'company:getIndustryDistribution': () => Promise<any>;
  'company:getPortfolioAnalysis': () => Promise<any>;
  'company:getCompanyInsights': (companyId: string) => Promise<any>;
  
  // Company Employment Operations
  'company:linkContactToCompany': (contactId: string, companyId: string, employmentData?: any) => Promise<any>;
  'company:getContactCompanies': (contactId: string) => Promise<any>;
  
  // Company Validation Operations
  'company:validateCompany': (companyData: any, isUpdate?: boolean) => Promise<any>;
  
  // Legacy Company Tracking (kept for backwards compatibility)
  processAllContacts: () => Promise<{
    processed: number;
    companiesCreated: number;
    employmentsCreated: number;
    errors: string[];
  }>;
  clusterSectors: () => Promise<{
    processed: number;
    clustered: number;
    errors: string[];
  }>;
  resetClassification: () => Promise<{
    companiesReset: number;
    changesApplied: number;
  }>;
  getCompanyStats: () => Promise<{
    totalCompanies: number;
    totalEmployments: number;
    sectorBreakdown: Array<{
      industry: string;
      sector: string;
      count: number;
    }>;
  }>;
  trackByDomain: (email: string) => Promise<any>;
  getCompanyHistory: (contactId: string) => Promise<any>;
  linkContactToCompany: (data: any) => Promise<any>;

  // AI Company Analysis
  'ai:analyzeCompany': (companyData: any) => Promise<any>;
  'ai:analyzeCompanyDetailed': (companyData: any) => Promise<any>;
  'ai:categorizeCompanies': (companies: any[]) => Promise<any>;

  // LinkedIn Integration
  invoke: (channel: string, ...args: any[]) => Promise<any>;

  // Public LinkedIn Integration (no auth required)
  publicLinkedIn: {
    searchLinkedInProfile: (query: string) => Promise<any>;
    searchWikipedia: (query: string) => Promise<any>;
    enhanceContact: (contactData: any) => Promise<any>;
  };

  // Enrichment history
  'enrichment:get-history': (contactId: string, minConfidence?: number) => Promise<ServiceResult<any[]>>;
  'enrichment:get-stats': (contactId?: string) => Promise<ServiceResult<any[]>>;
  'enrichment:get-recent': (limit?: number) => Promise<ServiceResult<any[]>>;

  // Sync
  startSync: () => Promise<void>;
  stopSync: () => Promise<void>;
  getSyncStatus: () => Promise<boolean>;

  // Keychain functions for secure credential storage
  'keychain:get': (key: string) => Promise<string>;
  'keychain:set': (key: string, password: string) => Promise<void>;
  'keychain:delete': (key: string) => Promise<void>;

  // Knowledge Graph methods
  // Entity operations
  createEntity: (entity: CreateEntityRequest) => Promise<ServiceResult<Entity>>;
  getEntity: (id: string) => Promise<ServiceResult<Entity>>;
  updateEntity: (id: string, updates: Partial<Entity>) => Promise<ServiceResult<Entity>>;
  deleteEntity: (id: string) => Promise<ServiceResult<boolean>>;
  searchEntities: (query: EntityQuery) => Promise<ServiceResult<Entity[]>>;

  // Observation operations
  addObservation: (observation: CreateObservationRequest) => Promise<ServiceResult<Observation>>;
  getObservations: (query: ObservationQuery) => Promise<ServiceResult<Observation[]>>;
  updateObservation: (id: string, updates: Partial<Observation>) => Promise<ServiceResult<Observation>>;
  deleteObservation: (id: string) => Promise<ServiceResult<boolean>>;

  // Relationship operations
  createRelation: (relation: CreateEntityRelationRequest) => Promise<ServiceResult<EntityRelation>>;
  getRelations: (query: RelationQuery) => Promise<ServiceResult<EntityRelation[]>>;
  updateRelation: (id: string, updates: Partial<EntityRelation>) => Promise<ServiceResult<EntityRelation>>;
  deleteRelation: (id: string) => Promise<ServiceResult<boolean>>;

  // Network analysis
  getEntityNetwork: (entityId: string, degrees?: number) => Promise<ServiceResult<EntityNetwork>>;
  findRelationshipPath: (fromId: string, toId: string, maxDegrees?: number) => Promise<ServiceResult<RelationshipPath[]>>;

  // Integration
  linkContactToEntity: (contactId: string, entityId: string, isPrimary?: boolean) => Promise<ServiceResult<ContactEntity>>;
  linkCompanyToEntity: (companyId: string, entityId: string, isPrimary?: boolean) => Promise<ServiceResult<CompanyEntity>>;
  getEntityByContactId: (contactId: string) => Promise<ServiceResult<Entity>>;
  getEntityByCompanyId: (companyId: string) => Promise<ServiceResult<Entity>>;

  // Knowledge Graph Analytics
  getEntityStats: () => Promise<ServiceResult<EntityStats>>;
  getObservationSummary: (entityId: string) => Promise<ServiceResult<ObservationSummary>>;

  // Convenience methods
  createPersonFromContact: (contact: Contact) => Promise<ServiceResult<Entity>>;
  createCompanyFromData: (companyData: {
    id: string;
    name: string;
    domain?: string;
    industry?: string;
    location?: string;
    website?: string;
    description?: string;
    [key: string]: any;
  }) => Promise<ServiceResult<{entity: Entity, observations: Observation[]}>>;
  
  // Knowledge Graph Company Methods
  'kg:createCompanyFromData': (companyData: any) => Promise<ServiceResult<any>>;

  // Product Analytics
  analyticsEnable: (apiKey?: string, host?: string) => Promise<ServiceResult<boolean>>;
  analyticsDisable: () => Promise<ServiceResult<boolean>>;
  analyticsTrack: (event: string, properties?: Record<string, any>) => Promise<void>;
  analyticsIdentify: (userId?: string, properties?: Record<string, any>) => Promise<void>;
  analyticsPage: (pageName: string, properties?: Record<string, any>) => Promise<void>;
  analyticsTrackError: (errorData: {
    error: { name: string; message: string; stack?: string };
    context?: Record<string, any>;
    userId?: string;
    service?: string;
    action?: string;
  }) => Promise<void>;
  analyticsGetStatus: () => Promise<{ enabled: boolean; userId: string | null; sessionId: string }>;
  analyticsFlush: () => Promise<void>;

  // Opik LLM Observability
  opikGetConfiguration: () => Promise<any>;
  opikUpdateConfiguration: (config: any) => Promise<void>;
  opikSetEnabled: (enabled: boolean) => Promise<void>;
  opikIsEnabled: () => Promise<boolean>;
  opikCreateTrace: (name: string, input: any, metadata?: any, tags?: string[]) => Promise<any>;
  opikCompleteTrace: (traceId: string, output: any, metadata?: any, feedbackScores?: any[]) => Promise<any>;
  opikAddFeedbackScore: (traceId: string, name: string, value: number, reason?: string) => Promise<any>;
  opikCreateDataset: (name: string, description?: string) => Promise<any>;
  opikTestConnection: () => Promise<any>;
  
  // PostHog Analytics
  posthogTrackEvent: (eventName: string, properties?: Record<string, any>) => Promise<any>;
  posthogTrackPageView: (url: string, properties?: Record<string, any>) => Promise<any>;
  posthogIdentifyUser: (userId: string, properties?: Record<string, any>) => Promise<any>;
  posthogSetOrganizationContext: (organizationId: string, properties?: Record<string, any>) => Promise<any>;
  posthogIsFeatureEnabled: (flag: string) => Promise<any>;
  posthogTrackBatch: (events: Array<{ event: string; properties?: Record<string, any> }>) => Promise<any>;
  posthogFlush: () => Promise<any>;
  posthogGetStatus: () => Promise<any>;
  posthogReloadSettings: () => Promise<any>;

  // Migration Management
  'migration:up': () => Promise<any>;
  'migration:down': () => Promise<any>;
  'migration:create': (name: string) => Promise<any>;
  'migration:pending': () => Promise<any>;
  'migration:executed': () => Promise<any>;

  // Gmail Integration
  'gmail:startOAuth': () => Promise<any>;
  'gmail:handleCallback': (code: string) => Promise<any>;
  'gmail:getConnectionStatus': () => Promise<any>;
  'gmail:disconnect': () => Promise<any>;
  'gmail:getRecentMessages': (maxResults?: number) => Promise<any>;
  'gmail:getRecentCalendarEvents': (maxResults?: number) => Promise<any>;
  'gmail:syncContactInteractions': () => Promise<any>;
  'gmail:getSyncData': (maxEntries?: number) => Promise<any>;
  'gmail:getContactSuggestions': (limit?: number, offset?: number) => Promise<any>;
  'gmail:getContactDetail': (contactId: string) => Promise<any>;
  'gmail:rejectSuggestion': (suggestionId: string, email?: string, reason?: string) => Promise<any>;
  'gmail:listRejectedSuggestions': () => Promise<any>;
  'gmail:undoRejection': (suggestionId: string) => Promise<any>;
  'gmail:resetBlacklist': () => Promise<any>;
  'gmail:getPendingUndos': () => Promise<any>;
  'gmail:submitFeedback': (feedbackData: any) => Promise<any>;
  'gmail:getFeedbackAnalytics': () => Promise<any>;
  'gmail:cleanupExpiredUndos': () => Promise<any>;
}

// Create the exposed API object
const api: ElectronAPI = {
  // IPC Event handling
  ipcRenderer: {
    on: (channel: string, listener: (event: any, ...args: any[]) => void) => {
      ipcRenderer.on(channel, listener);
    },
    removeListener: (channel: string, listener: (event: any, ...args: any[]) => void) => {
      ipcRenderer.removeListener(channel, listener);
    },
    invoke: (channel: string, ...args: any[]) => {
      return ipcRenderer.invoke(channel, ...args);
    }
  },

  // System & Settings
  saveSettings: (settings) => ipcRenderer.invoke('save-settings', settings),
  getSettings: () => ipcRenderer.invoke('get-settings'),
  resetDatabase: () => ipcRenderer.invoke('database:reset'),
  getAppVersion: () => ipcRenderer.invoke('app:version'),
  log: (level, message, meta) => ipcRenderer.invoke('log', level, message, meta),

  // Contact management
  getContacts: () => {
    try {
      loggerUtil.info('[PRELOAD] Invoking contact:getAll');
      return ipcRenderer.invoke('contact:getAll')
        .catch(err => {
          loggerUtil.error('[PRELOAD] Error invoking contact:getAll:', err);
          // Try using the alternative API
          loggerUtil.info('[PRELOAD] Attempting alternative API contacts:getAll');
          return ipcRenderer.invoke('contacts:getAll')
            .catch(altErr => {
              loggerUtil.error('[PRELOAD] Alternative API also failed:', altErr);
              throw err; // Throw original error if both attempts fail
            });
        });
    } catch (err) {
      loggerUtil.error('[PRELOAD] Critical error in getContacts:', { error: err });
      throw err;
    }
  },
  getAllContacts: () => {
    try {
      loggerUtil.info('[PRELOAD] Invoking contact:getAll');
      return ipcRenderer.invoke('contact:getAll')
        .catch(err => {
          loggerUtil.error('[PRELOAD] Error invoking contact:getAll:', err);
          // Try using the alternative API
          loggerUtil.info('[PRELOAD] Attempting alternative API contacts:getAll');
          return ipcRenderer.invoke('contacts:getAll')
            .catch(altErr => {
              loggerUtil.error('[PRELOAD] Alternative API also failed:', altErr);
              throw err; // Throw original error if both attempts fail
            });
        });
    } catch (err) {
      loggerUtil.error('[PRELOAD] Critical error in getAllContacts:', { error: err });
      throw err;
    }
  },
  getContactById: (id: string) => ipcRenderer.invoke('contact:getById', id),
  createContact: (contactData: Partial<Contact>) => ipcRenderer.invoke('contact:create', contactData),
  updateContact: (id: string, contactData: Partial<Contact>) => {
    // Basic validation
    if (!id || typeof id !== 'string') {
      loggerUtil.error('[preload] Invalid contact ID:', { id });
      return Promise.reject(new Error('Invalid contact ID'));
    }
    
    // Make sure data is an object
    if (!contactData || typeof contactData !== 'object' || Array.isArray(contactData)) {
      loggerUtil.error('[preload] Invalid contact data:', contactData);
      return Promise.reject(new Error('Invalid contact data'));
    }
    
    // Make sure updated_at is a string if it's present
    const data = { ...contactData };
    if (data.updated_at && typeof data.updated_at === 'number') {
      data.updated_at = new Date(data.updated_at).toISOString();
    }
    
    // Call the IPC handler
    return ipcRenderer.invoke('contact:update', id, data);
  },
  deleteContact: (id: string) => ipcRenderer.invoke('contact:delete', id),

  // Notes
  createNote: (noteData: any) => ipcRenderer.invoke('note:create', noteData),
  getNotesByContactId: (contactId: string) => ipcRenderer.invoke('note:getByContact', contactId),

  // Reminders
  getRemindersByContactId: (contactId: string) => ipcRenderer.invoke('reminder:getByContact', contactId),

  // AI Model & Enhancement
  clearModelCache: () => ipcRenderer.invoke('clear-model-cache'),
  enhanceContact: (contactId: string) => {
    try {
      loggerUtil.info('[PRELOAD] Invoking enhance-contact with ID:', { contactId });
      return ipcRenderer.invoke('enhance-contact', contactId)
        .catch(err => {
          loggerUtil.error('[PRELOAD] Error invoking enhance-contact:', err);
          loggerUtil.error('[PRELOAD] Stack trace:', err.stack);
          throw err;
        });
    } catch (err) {
      loggerUtil.error('[PRELOAD] Critical error in enhanceContact:', { error: err });
      throw err;
    }
  },

  // Company CRUD Operations
  'company:create': (companyData: any) => ipcRenderer.invoke('company:create', companyData),
  'company:getById': (id: string) => ipcRenderer.invoke('company:getById', id),
  'company:getAll': () => ipcRenderer.invoke('company:getAll'),
  'company:getAllCompanies': () => ipcRenderer.invoke('company:getAllCompanies'),
  'company:update': (id: string, updates: any) => ipcRenderer.invoke('company:update', id, updates),
  'company:delete': (id: string) => ipcRenderer.invoke('company:delete', id),
  
  // Company Extraction Operations
  'company:extractFromEmail': (email: string) => ipcRenderer.invoke('company:extractFromEmail', email),
  'company:extractFromEmailSignature': (signature: string, email: string) => ipcRenderer.invoke('company:extractFromEmailSignature', signature, email),
  'company:processAllContacts': () => ipcRenderer.invoke('company:processAllContacts'),
  
  // Company Intelligence Operations
  'company:findDuplicates': (companyData?: any) => ipcRenderer.invoke('company:findDuplicates', companyData),
  'company:getMergePreview': (primaryId: string, duplicateId: string) => ipcRenderer.invoke('company:getMergePreview', primaryId, duplicateId),
  'company:mergeDuplicates': (primaryId: string, duplicateId: string, options?: any) => ipcRenderer.invoke('company:mergeDuplicates', primaryId, duplicateId, options),
  
  // Company Enhancement Operations
  'company:enhanceWithAI': (companyId: string) => ipcRenderer.invoke('company:enhanceWithAI', companyId),
  'company:classifyIndustry': (companyId: string) => ipcRenderer.invoke('company:classifyIndustry', companyId),
  'company:verifyManually': (companyId: string, verificationData: any) => ipcRenderer.invoke('company:verifyManually', companyId, verificationData),
  'company:bulkEnrichment': (companyIds?: string[]) => ipcRenderer.invoke('company:bulkEnrichment', companyIds),
  
  // Company Analytics Operations
  'company:getStats': () => ipcRenderer.invoke('company:getStats'),
  'company:getIndustryDistribution': () => ipcRenderer.invoke('company:getIndustryDistribution'),
  'company:getPortfolioAnalysis': () => ipcRenderer.invoke('company:getPortfolioAnalysis'),
  'company:getCompanyInsights': (companyId: string) => ipcRenderer.invoke('company:getCompanyInsights', companyId),
  
  // Company Employment Operations
  'company:linkContactToCompany': (contactId: string, companyId: string, employmentData?: any) => ipcRenderer.invoke('company:linkContactToCompany', contactId, companyId, employmentData),
  'company:getContactCompanies': (contactId: string) => ipcRenderer.invoke('company:getContactCompanies', contactId),
  
  // Company Validation Operations
  'company:validateCompany': (companyData: any, isUpdate?: boolean) => ipcRenderer.invoke('company:validateCompany', companyData, isUpdate),
  
  // Legacy Company Tracking (kept for backwards compatibility)
  processAllContacts: () => ipcRenderer.invoke('company:processAllContacts'),
  clusterSectors: () => ipcRenderer.invoke('company:clusterSectors'),
  resetClassification: () => ipcRenderer.invoke('company:resetClassification'),
  getCompanyStats: () => ipcRenderer.invoke('company:getStats'),
  trackByDomain: (email: string) => ipcRenderer.invoke('company:trackByDomain', email),
  getCompanyHistory: (contactId: string) => ipcRenderer.invoke('company:getHistory', contactId),
  linkContactToCompany: (data: any) => ipcRenderer.invoke('company:linkContact', data),

  // AI Company Analysis
  'ai:analyzeCompany': (companyData: any) => ipcRenderer.invoke('ai:analyzeCompany', companyData),
  'ai:analyzeCompanyDetailed': (companyData: any) => ipcRenderer.invoke('ai:analyzeCompanyDetailed', companyData),
  'ai:categorizeCompanies': (companies: any[]) => ipcRenderer.invoke('ai:categorizeCompanies', companies),

  // Sync
  startSync: () => ipcRenderer.invoke('start-sync'),
  stopSync: () => ipcRenderer.invoke('stop-sync'),
  getSyncStatus: () => ipcRenderer.invoke('get-sync-status'),

  // Generic invoke function for direct channel access (used by LinkedIn integration)
  invoke: (channel, ...args) => ipcRenderer.invoke(channel, ...args),

  // Public LinkedIn Integration (no auth required)
  publicLinkedIn: {
    searchLinkedInProfile: (query: string) => {
      loggerUtil.info('[PRELOAD] Invoking public-linkedin:search-profile with query:', { query });
      return ipcRenderer.invoke('public-linkedin:search-profile', query)
        .then(result => {
          loggerUtil.info('[PRELOAD] search-profile result:', result);
          return result;
        })
        .catch(error => {
          loggerUtil.error('[PRELOAD] search-profile error:', error);
          throw error;
        });
    },
    searchWikipedia: (query: string) => {
      loggerUtil.info('[PRELOAD] Invoking public-linkedin:search-wikipedia with query:', { query });
      return ipcRenderer.invoke('public-linkedin:search-wikipedia', query)
        .then(result => {
          loggerUtil.info('[PRELOAD] search-wikipedia result:', result);
          return result;
        })
        .catch(error => {
          loggerUtil.error('[PRELOAD] search-wikipedia error:', error);
          throw error;
        });
    },
    enhanceContact: (contactData: any) => {
      loggerUtil.info('[PRELOAD] Invoking public-linkedin:enhance-contact with contactData:', contactData);
      return ipcRenderer.invoke('public-linkedin:enhance-contact', contactData)
        .then(result => {
          loggerUtil.info('[PRELOAD] enhance-contact result:', result);
          return result;
        })
        .catch(error => {
          loggerUtil.error('[PRELOAD] enhance-contact error:', error);
          throw error;
        });
    }
  },

  // Keychain functions for secure credential storage
  'keychain:get': (key: string) => ipcRenderer.invoke('keychain:get', key),
  'keychain:set': (key: string, password: string) => ipcRenderer.invoke('keychain:set', key, password),
  'keychain:delete': (key: string) => ipcRenderer.invoke('keychain:delete', key),

  // Enrichment history functions
  'enrichment:get-history': (contactId: string, minConfidence?: number) => ipcRenderer.invoke('enrichment:get-history', contactId, minConfidence),
  'enrichment:get-stats': (contactId?: string) => ipcRenderer.invoke('enrichment:get-stats', contactId),
  'enrichment:get-recent': (limit?: number) => ipcRenderer.invoke('enrichment:get-recent', limit),

  // Knowledge Graph methods
  // Entity operations
  createEntity: (entity: CreateEntityRequest) => ipcRenderer.invoke('kg:createEntity', entity),
  getEntity: (id: string) => ipcRenderer.invoke('kg:getEntity', id),
  updateEntity: (id: string, updates: Partial<Entity>) => ipcRenderer.invoke('kg:updateEntity', id, updates),
  deleteEntity: (id: string) => ipcRenderer.invoke('kg:deleteEntity', id),
  searchEntities: (query: EntityQuery) => ipcRenderer.invoke('kg:searchEntities', query),

  // Observation operations
  addObservation: (observation: CreateObservationRequest) => ipcRenderer.invoke('kg:addObservation', observation),
  getObservations: (query: ObservationQuery) => ipcRenderer.invoke('kg:getObservations', query),
  updateObservation: (id: string, updates: Partial<Observation>) => ipcRenderer.invoke('kg:updateObservation', id, updates),
  deleteObservation: (id: string) => ipcRenderer.invoke('kg:deleteObservation', id),

  // Relationship operations
  createRelation: (relation: CreateEntityRelationRequest) => ipcRenderer.invoke('kg:createRelation', relation),
  getRelations: (query: RelationQuery) => ipcRenderer.invoke('kg:getRelations', query),
  updateRelation: (id: string, updates: Partial<EntityRelation>) => ipcRenderer.invoke('kg:updateRelation', id, updates),
  deleteRelation: (id: string) => ipcRenderer.invoke('kg:deleteRelation', id),

  // Network analysis
  getEntityNetwork: (entityId: string, degrees?: number) => ipcRenderer.invoke('kg:getEntityNetwork', entityId, degrees),
  findRelationshipPath: (fromId: string, toId: string, maxDegrees?: number) => ipcRenderer.invoke('kg:findRelationshipPath', fromId, toId, maxDegrees),

  // Integration
  linkContactToEntity: (contactId: string, entityId: string, isPrimary?: boolean) => ipcRenderer.invoke('kg:linkContactToEntity', contactId, entityId, isPrimary),
  linkCompanyToEntity: (companyId: string, entityId: string, isPrimary?: boolean) => ipcRenderer.invoke('kg:linkCompanyToEntity', companyId, entityId, isPrimary),
  getEntityByContactId: (contactId: string) => ipcRenderer.invoke('kg:getEntityByContactId', contactId),
  getEntityByCompanyId: (companyId: string) => ipcRenderer.invoke('kg:getEntityByCompanyId', companyId),

  // Knowledge Graph Analytics
  getEntityStats: () => ipcRenderer.invoke('kg:getEntityStats'),
  getObservationSummary: (entityId: string) => ipcRenderer.invoke('kg:getObservationSummary', entityId),

  // Convenience methods
  createPersonFromContact: (contact: Contact) => ipcRenderer.invoke('kg:createPersonFromContact', contact),
  createCompanyFromData: (companyData: {
    id: string;
    name: string;
    domain?: string;
    industry?: string;
    location?: string;
    website?: string;
    description?: string;
    [key: string]: any;
  }) => ipcRenderer.invoke('kg:createCompanyFromData', companyData),
  
  // Knowledge Graph Company Methods
  'kg:createCompanyFromData': (companyData: any) => ipcRenderer.invoke('kg:createCompanyFromData', companyData),

  // Product Analytics
  analyticsEnable: (apiKey?: string, host?: string) => ipcRenderer.invoke('analytics:enable', apiKey, host),
  analyticsDisable: () => ipcRenderer.invoke('analytics:disable'),
  analyticsTrack: (event: string, properties?: Record<string, any>) => ipcRenderer.invoke('analytics:track', event, properties),
  analyticsIdentify: (userId?: string, properties?: Record<string, any>) => ipcRenderer.invoke('analytics:identify', userId, properties),
  analyticsPage: (pageName: string, properties?: Record<string, any>) => ipcRenderer.invoke('analytics:page', pageName, properties),
  analyticsTrackError: (errorData: {
    error: { name: string; message: string; stack?: string };
    context?: Record<string, any>;
    userId?: string;
    service?: string;
    action?: string;
  }) => ipcRenderer.invoke('analytics:trackError', errorData),
  analyticsGetStatus: () => ipcRenderer.invoke('analytics:getStatus'),
  analyticsFlush: () => ipcRenderer.invoke('analytics:flush'),

  // Opik LLM Observability
  opikGetConfiguration: () => ipcRenderer.invoke('opik:getConfiguration'),
  opikUpdateConfiguration: (config: any) => ipcRenderer.invoke('opik:updateConfiguration', config),
  opikSetEnabled: (enabled: boolean) => ipcRenderer.invoke('opik:setEnabled', enabled),
  opikIsEnabled: () => ipcRenderer.invoke('opik:isEnabled'),
  opikCreateTrace: (name: string, input: any, metadata?: any, tags?: string[]) => ipcRenderer.invoke('opik:createTrace', name, input, metadata, tags),
  opikCompleteTrace: (traceId: string, output: any, metadata?: any, feedbackScores?: any[]) => ipcRenderer.invoke('opik:completeTrace', traceId, output, metadata, feedbackScores),
  opikAddFeedbackScore: (traceId: string, name: string, value: number, reason?: string) => ipcRenderer.invoke('opik:addFeedbackScore', traceId, name, value, reason),
  opikCreateDataset: (name: string, description?: string) => ipcRenderer.invoke('opik:createDataset', name, description),
  opikTestConnection: () => ipcRenderer.invoke('opik:testConnection'),
  
  // PostHog Analytics
  posthogTrackEvent: (eventName: string, properties?: Record<string, any>) => ipcRenderer.invoke('posthog:trackEvent', eventName, properties),
  posthogTrackPageView: (url: string, properties?: Record<string, any>) => ipcRenderer.invoke('posthog:trackPageView', url, properties),
  posthogIdentifyUser: (userId: string, properties?: Record<string, any>) => ipcRenderer.invoke('posthog:identifyUser', userId, properties),
  posthogSetOrganizationContext: (organizationId: string, properties?: Record<string, any>) => ipcRenderer.invoke('posthog:setOrganizationContext', organizationId, properties),
  posthogIsFeatureEnabled: (flag: string) => ipcRenderer.invoke('posthog:isFeatureEnabled', flag),
  posthogTrackBatch: (events: Array<{ event: string; properties?: Record<string, any> }>) => ipcRenderer.invoke('posthog:trackBatch', events),
  posthogFlush: () => ipcRenderer.invoke('posthog:flush'),
  posthogGetStatus: () => ipcRenderer.invoke('posthog:getStatus'),
  posthogReloadSettings: () => ipcRenderer.invoke('posthog:reloadSettings'),

  // AI Prompt Management
  getAvailablePrompts: () => ipcRenderer.invoke('getAvailablePrompts'),
  saveCustomPrompt: (category: string, key: string, template: string) => ipcRenderer.invoke('saveCustomPrompt', category, key, template),
  resetPrompts: () => ipcRenderer.invoke('resetPrompts'),

  // Migration Management
  'migration:up': () => ipcRenderer.invoke('migration:up'),
  'migration:down': () => ipcRenderer.invoke('migration:down'),
  'migration:create': (name: string) => ipcRenderer.invoke('migration:create', name),
  'migration:pending': () => ipcRenderer.invoke('migration:pending'),
  'migration:executed': () => ipcRenderer.invoke('migration:executed'),

  // Gmail Integration
  'gmail:startOAuth': () => ipcRenderer.invoke('gmail:startOAuth'),
  'gmail:handleCallback': (code: string) => ipcRenderer.invoke('gmail:handleCallback', code),
  'gmail:getConnectionStatus': () => ipcRenderer.invoke('gmail:getConnectionStatus'),
  'gmail:disconnect': () => ipcRenderer.invoke('gmail:disconnect'),
  'gmail:getRecentMessages': (maxResults?: number) => ipcRenderer.invoke('gmail:getRecentMessages', maxResults),
  'gmail:getRecentCalendarEvents': (maxResults?: number) => ipcRenderer.invoke('gmail:getRecentCalendarEvents', maxResults),
  'gmail:syncContactInteractions': () => ipcRenderer.invoke('gmail:syncContactInteractions'),
  'gmail:getSyncData': (maxEntries?: number) => ipcRenderer.invoke('gmail:getSyncData', maxEntries),
  'gmail:getContactSuggestions': (limit?: number, offset?: number) => ipcRenderer.invoke('gmail:getContactSuggestions', limit, offset),
  'gmail:getContactDetail': (contactId: string) => ipcRenderer.invoke('gmail:getContactDetail', contactId),
  'gmail:rejectSuggestion': (suggestionId: string, email?: string, reason?: string) => ipcRenderer.invoke('gmail:rejectSuggestion', suggestionId, email, reason),
  'gmail:listRejectedSuggestions': () => ipcRenderer.invoke('gmail:listRejectedSuggestions'),
  'gmail:undoRejection': (suggestionId: string) => ipcRenderer.invoke('gmail:undoRejection', suggestionId),
  'gmail:resetBlacklist': () => ipcRenderer.invoke('gmail:resetBlacklist'),
  'gmail:getPendingUndos': () => ipcRenderer.invoke('gmail:getPendingUndos'),
  'gmail:submitFeedback': (feedbackData: any) => ipcRenderer.invoke('gmail:submitFeedback', feedbackData),
  'gmail:getFeedbackAnalytics': () => ipcRenderer.invoke('gmail:getFeedbackAnalytics'),
  'gmail:cleanupExpiredUndos': () => ipcRenderer.invoke('gmail:cleanupExpiredUndos'),
};

// Expose the API to the renderer process
contextBridge.exposeInMainWorld('api', api);
