/* eslint-disable no-unused-vars, no-console, max-lines-per-function */
import { contextBridge, ipcRenderer, IpcRendererEvent } from 'electron';
import { IpcChannel, IpcCommands, IpcEvents } from '../types/ipc';
// Import logger with proper error handling for preload context
let logger: any;
try {
  logger = require('../utils/logger').logger;
} catch (error) {
  // Fallback logger for preload context
  logger = {
    error: (message: string, ...args: any[]) =>
      console.error(`[PRELOAD-ERROR] ${message}`, ...args),
    warn: (message: string, ...args: any[]) =>
      console.warn(`[PRELOAD-WARN] ${message}`, ...args),
    info: (message: string, ...args: any[]) =>
      console.info(`[PRELOAD-INFO] ${message}`, ...args),
    debug: (message: string, ...args: any[]) =>
      console.debug(`[PRELOAD-DEBUG] ${message}`, ...args),
  };
}

// Define types for our API methods
interface ContactAPI {
  getContacts: () => Promise<any[]>;
  getContactById: (id: string) => Promise<any>;
  createContact: (contactData: any) => Promise<any>;
  updateContact: (id: string, contactData: any) => Promise<any>;
  deleteContact: (id: string) => Promise<boolean>;
}

interface NotesAPI {
  getNotesByContactId: (contactId: string) => Promise<any[]>;
  saveNote: (note: any) => Promise<any>;
}

interface OrganizationAPI {
  getOrganizations: () => Promise<any[]>;
  getOrganizationById: (id: string) => Promise<any>;
  createOrganization: (orgData: any) => Promise<any>;
  updateOrganization: (id: string, orgData: any) => Promise<any>;
  deleteOrganization: (id: string) => Promise<boolean>;
}

interface AIAPI {
  generateOutreachTemplate: (
    contactId: string,
    purpose: string
  ) => Promise<string>;
  summarizeNotes: (contactId: string) => Promise<string>;
  getAvailableLocalModels: () => Promise<any[]>;
  changeLocalModel: (modelId: string) => Promise<boolean>;
  clearModelCache: () => Promise<boolean>;
}

interface SettingsAPI {
  getSettings: () => Promise<any>;
  saveSettings: (settings: any) => Promise<boolean>;
}

interface SyncAPI {
  startSync: () => Promise<boolean>;
  getSyncStatus: () => Promise<any>;
}

interface UserAPI {
  getCurrentUser: () => Promise<any>;
  updateUserProfile: (profileData: any) => Promise<boolean>;
  getOnboardingStatus: () => Promise<any>;
  updateOnboardingStatus: (
    step: string,
    completed: boolean
  ) => Promise<boolean>;
}

interface UtilityAPI {
  resetDatabase: (options: any) => Promise<boolean>;
}

interface EventAPI {
  on: (
    channel: string,
    callback: (...args: any[]) => void
  ) => (() => void) | null;
}

interface AppInfoAPI {
  appVersion: string;
  isDev: boolean;
}

// Add migration API interface
interface MigrationAPI {
  runMigrations: () => Promise<boolean>;
  revertLastMigration: () => Promise<boolean>;
  createMigration: (name: string) => Promise<string>;
  getPendingMigrations: () => Promise<string[]>;
  getExecutedMigrations: () => Promise<string[]>;
}

// Add logging interface
interface LogAPI {
  log: (level: string, message: string, data?: Record<string, any>) => void;
}

// Add LinkedIn API interface
interface LinkedInAPI {
  'linkedin:getCredentialStatus': () => Promise<{
    hasCredentials: boolean;
    isLoggedIn: boolean;
    lastChecked: string | null;
  }>;
  'linkedin:getCredentials': () => Promise<{
    email: string;
  } | null>;
  'linkedin:saveCredentials': (credentials: {
    email: string;
    password: string;
  }) => Promise<{
    success: boolean;
    message: string;
  }>;
  'linkedin:clearCredentials': () => Promise<{
    success: boolean;
    message?: string;
  }>;
  'linkedin:testLogin': () => Promise<{
    success: boolean;
    message: string;
  }>;
  'linkedin:scrapeProfile': (query: string, options?: any) => Promise<any>;
  'linkedin:scrapeProfileEnhanced': (
    query: string,
    options?: any
  ) => Promise<any>;
  'linkedin:scrapeProfileDebug': (query: string, options?: any) => Promise<any>;
  'linkedin:manual-login': () => Promise<any>;
  'linkedin:test-browser-visibility': () => Promise<boolean>;
  'linkedin:getScrapingProgress': () => Promise<any>;
  'linkedin:validateOnStartup': () => Promise<any>;
  enhanceContact: (contactData: any) => Promise<any>;
}

// Add generic invoke interface
interface InvokeAPI {
  invoke: (channel: string, ...args: any[]) => Promise<any>;
}

// Add Analytics API interface
interface AnalyticsAPI {
  analyticsEnable: (
    apiKey?: string,
    host?: string
  ) => Promise<{ success: boolean; error?: string }>;
  analyticsDisable: () => Promise<{ success: boolean; error?: string }>;
  analyticsTrack: (
    event: string,
    properties?: Record<string, any>
  ) => Promise<void>;
  analyticsIdentify: (
    userId?: string,
    properties?: Record<string, any>
  ) => Promise<void>;
  analyticsPage: (
    pageName: string,
    properties?: Record<string, any>
  ) => Promise<void>;
  analyticsTrackError: (errorData: {
    error: { name: string; message: string; stack?: string };
    context?: Record<string, any>;
    userId?: string;
    service?: string;
    action?: string;
  }) => Promise<void>;
  analyticsGetStatus: () => Promise<{
    enabled: boolean;
    userId: string | null;
    sessionId: string;
  }>;
  analyticsFlush: () => Promise<void>;
}

interface BiometricAPI {
  'biometric:getCapabilities': () => Promise<{
    success: boolean;
    data?: {
      touchID: boolean;
      faceID: boolean;
      windowsHello: boolean;
      available: boolean;
      platform: string;
    };
    message?: string;
    error?: string;
  }>;
  'biometric:getStatus': (userId: string) => Promise<{
    success: boolean;
    data?: {
      enabled: boolean;
      available: boolean;
      capabilities: {
        touchID: boolean;
        faceID: boolean;
        windowsHello: boolean;
        available: boolean;
        platform: string;
      };
      lastAuth: number;
      isAuthenticated: boolean;
    };
    message?: string;
    error?: string;
  }>;
  'biometric:authenticate': (reason?: string) => Promise<{
    success: boolean;
    data?: {
      success: boolean;
      method: string;
      timestamp: number;
      error?: string;
    };
    message?: string;
    error?: string;
  }>;
  'biometric:enable': (userId: string) => Promise<{
    success: boolean;
    message?: string;
    error?: string;
  }>;
  'biometric:disable': (userId: string) => Promise<{
    success: boolean;
    message?: string;
    error?: string;
  }>;
  'biometric:isAuthenticated': () => Promise<{
    success: boolean;
    data?: { isAuthenticated: boolean };
    message?: string;
    error?: string;
  }>;
  'biometric:getSettings': () => Promise<{
    success: boolean;
    data?: {
      enabled: boolean;
      preferredMethod: string;
      fallbackToPassword: boolean;
      autoLockTimeout: number;
      lastAuthTimestamp: number;
    };
    message?: string;
    error?: string;
  }>;
  'biometric:testAvailability': () => Promise<{
    success: boolean;
    data?: {
      available: boolean;
      platform: string;
      methods: {
        touchID: boolean;
        faceID: boolean;
        windowsHello: boolean;
      };
      testTimestamp: number;
    };
    message?: string;
    error?: string;
  }>;
  'biometric:prompt': (
    message: string,
    userId?: string
  ) => Promise<{
    success: boolean;
    data?: {
      success: boolean;
      method: string;
      timestamp: number;
      error?: string;
    };
    message?: string;
    error?: string;
  }>;
}

// Define the API for the renderer process
export interface ElectronAPI {
  invoke<T extends IpcChannel>(
    channel: T,
    ...args: Parameters<IpcCommands[T]>
  ): ReturnType<IpcCommands[T]>;
  on<T extends keyof IpcEvents>(channel: T, listener: IpcEvents[T]): () => void;
}

// Declare the API in the window object for TypeScript
declare global {
  interface Window {
    api: ElectronAPI;
  }
}

// Debug logging for preload script execution
console.log(
  '[PRELOAD-DEBUG] Preload script starting, about to expose API to main world'
);
logger.info('Preload script starting, about to expose API to main world');

// Expose the API to the renderer process
contextBridge.exposeInMainWorld('api', {
  // Convenience helpers expected by tests - now using unified KG interface
  getContacts: () =>
    ipcRenderer.invoke('kg:query', {
      query: { entityType: 'contact', operation: 'get' },
    }),
  getContactById: (id: string) =>
    ipcRenderer.invoke('kg:query', {
      query: { entityType: 'contact', operation: 'get', id },
    }),
  createContact: (contactData: any) =>
    ipcRenderer.invoke('kg:query', {
      query: { entityType: 'contact', operation: 'create', data: contactData },
    }),
  updateContact: (id: string, contactData: any) =>
    ipcRenderer.invoke('kg:query', {
      query: {
        entityType: 'contact',
        operation: 'update',
        id,
        data: contactData,
      },
    }),
  deleteContact: (id: string) =>
    ipcRenderer.invoke('kg:query', {
      query: { entityType: 'contact', operation: 'delete', id },
    }),
  // Settings convenience methods
  getSettings: () => ipcRenderer.invoke('settings:get'),
  saveSettings: (settings: any) =>
    ipcRenderer.invoke('settings:save', settings),
  updateSettings: (settings: any) =>
    ipcRenderer.invoke('settings:update', settings),
  // Service readiness check
  isServicesReady: () => ipcRenderer.invoke('system:isServicesReady'),
  invoke: (channel: string, ...args: any[]) => {
    // Register all valid channels for security
    const validChannels = [
      // Unified Knowledge Graph - primary interface for all domain data
      'kg:query',

      // Contact Management
      'contact:getDeduplicationConfig',
      'contact:checkDuplicates',
      'contact:checkDuplicatesWithDecision',
      'contact:streamlined:create',
      'contact:quick:create',
      'contact:batch:create',
      'contact:validate',

      // Contact Intelligence
      'intelligence:findDuplicates',
      'intelligence:mergeDuplicates',

      // Company Management - specialized operations only (main CRUD via kg:query)
      'company:search', // Keep for specialized search functionality

      // Company Intelligence - duplicate detection and analysis
      'company:findDuplicates',
      'company:findDuplicatesWithDecision',
      'company:getMergePreview',
      'company:mergeDuplicates',
      'company:autoMergeHighConfidence',
      'company:getPortfolioAnalysis',
      'company:getContactContext',
      'company:autoTagContacts',
      'company:getSectorAnalysis',
      'company:getNetworkRecommendations',

      // Company Extraction - new extraction workflow
      'company:extractCompaniesForReview',
      'company:batchCreateCompanies',

      // Company Intelligence - queue operations
      'company:enqueueBulkEnrichment',
      'company:enqueueCompanyExtraction',
      'company:enqueueDeduplicationScan',
      'company:getJobProgress',
      'company:getActiveJobs',
      'company:cancelJob',

      // Company Intelligence - AI enhancement
      'company:enhanceWithAI',

      // Tagging - contact and company tagging
      'tag:create',
      'tag:get',
      'tag:update',
      'tag:delete',
      'tag:list',
      'contact:addTags',
      'contact:removeTags',
      'contact:getTags',
      'company:addTags',
      'company:getTags',
      'contact:autoTag',
      'company:autoTagContacts',
      'tag:getClusters',
      'company:getContactClusters',

      // Settings - keep simple, outside KG
      'settings:get',
      'settings:save',
      'settings:update',

      // System utilities
      'system:isServicesReady',
      'system:getAppInfo',
      'system:openExternal',
      'log',

      // AI Services (non-domain data)
      'ai:generateOutreach',
      'ai:summarizeNotes',
      'ai:getModels',
      'ai:changeModel',
      'ai:getLocalModelInfo',
      'getAvailablePrompts',
      'saveCustomPrompt',

      // User Management
      'user:getCurrent',
      'user:updateProfile',
      'user:getOnboarding',
      'user:updateOnboarding',

      // Integration Services
      'gmail:startOAuth',
      'gmail:disconnect',
      'gmail:getStatus',
      'gmail:forceReloadCredentials',
      'gmail:sync',
      'gmail:getContactSuggestions',
      'macContacts:getStatus',
      'macContacts:connect',
      'macContacts:disconnect',
      'macContacts:sync',
      'linkedin:getCredentialStatus',
      'linkedin:testLogin',
      'linkedin:scrapeProfile',

      // System Operations
      'migration:run',
      'migration:getPending',
      'system:resetDatabase',
      'system:getAppVersion',

      // Version Check & Updates
      'version:check',
      'version:getInfo',
      'version:openReleases',
      'version:download',
      'version:install',
      'version:getStatus',

      // Analytics
      'analytics:enable',
      'analytics:disable',
      'analytics:track',

      // Biometric Authentication
      'biometric:getCapabilities',
      'biometric:authenticate',
      'biometric:enable',

      // Knowledge Graph subscriptions
      'kg:subscribe',
      'kg:unsubscribe',

      // Relationship Intelligence
      'relationship:getNetworkGraph',
      'relationship:calculateStrength',
      'relationship:getInfluentialContacts',
      'relationship:getBridgeContacts',
      'relationship:getInteractionTimeline',
      'relationship:getInteractionFrequency',
      'relationship:getDashboardMetrics',
      'relationship:getNetworkHealth',
      'relationship:getConnectionRecommendations',
      'relationship:getEngagementSuggestions',
      'relationship:updateMetadata',
      'relationship:recordInteraction',
      'relationship:getInfluenceMetrics',
      'relationship:getInfluenceBenchmark',
      'relationship:getNetworkTrends',
      'relationship:updateRecommendationStatus',

      // Privacy-Compliant Analytics
      'analytics:requestConsent',
      'analytics:revokeConsent',
      'analytics:trackUsage',
      'analytics:trackError',
      'analytics:getPrivacySettings',
      'analytics:getStatus',
      'analytics:deleteAllData',
      'analytics:hasConsent',
    ];
    if (validChannels.includes(channel)) {
      return ipcRenderer.invoke(channel, ...args);
    }
    // Optionally, you could throw an error for disallowed channels
    logger.error(`Channel "${channel}" is not allowed.`);
    return Promise.reject(new Error(`Channel "${channel}" is not allowed.`));
  },
  on: (channel: keyof IpcEvents, listener: (...args: any[]) => void) => {
    const validChannels: (keyof IpcEvents | string)[] = [
      'sync-status-change',
      'export-complete',
      'import-progress',
      'enrich-progress',
      'init-progress',
      'services-ready',
      'linkedin-2fa-required',
      'kg:change',
      'update-available',
      'update-not-available',
      'update-downloaded',
      'download-progress',
      'update-status',
      'update-progress',
      'update-checking',
      'update-ready',
      'update-verification-failed',
      'company-intelligence-progress',
      'company-intelligence-complete',
    ];
    if (validChannels.includes(channel)) {
      const subscription = (_event: IpcRendererEvent, ...args: any[]) =>
        listener(...args);
      ipcRenderer.on(channel, subscription);

      return () => {
        ipcRenderer.removeListener(channel, subscription);
      };
    }

    logger.error(`Channel "${channel}" is not a valid event channel.`);
    return () => {}; // Return a no-op function for disallowed channels
  },
});

// Confirm API was exposed
logger.info('API exposed to main world, confirming methods:', {
  // Use setTimeout to let contextBridge finish
  confirming: 'window.api should now be available',
});

// Note: We cannot verify window.api availability from the preload context
// The API will be available in the renderer process after contextBridge exposes it
logger.info('Preload script completed successfully');
