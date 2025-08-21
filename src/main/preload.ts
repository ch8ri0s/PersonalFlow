/* eslint-disable no-unused-vars */
import { contextBridge, ipcRenderer, IpcRendererEvent } from 'electron';
import { IpcChannel, IpcCommands, IpcEvents } from '../types/ipc';
// Import logger with proper error handling for preload context
let logger: any;
try {
  logger = require('../utils/logger').logger;
} catch (error) {
  // Fallback logger for preload context
  logger = {
    error: (message: string, ...args: any[]) => console.error(`[PRELOAD-ERROR] ${message}`, ...args),
    warn: (message: string, ...args: any[]) => console.warn(`[PRELOAD-WARN] ${message}`, ...args),
    info: (message: string, ...args: any[]) => console.info(`[PRELOAD-INFO] ${message}`, ...args),
    debug: (message: string, ...args: any[]) => console.debug(`[PRELOAD-DEBUG] ${message}`, ...args),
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

interface RemindersAPI {
  getUpcomingReminders: () => Promise<any[]>;
  getReminderById: (id: string) => Promise<any>;
  getRemindersByContactId: (contactId: string) => Promise<any[]>;
  saveReminder: (reminder: any) => Promise<any>;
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
console.log('[PRELOAD-DEBUG] Preload script starting, about to expose API to main world');
logger.info('Preload script starting, about to expose API to main world');

// Expose the API to the renderer process
contextBridge.exposeInMainWorld('api', {
  // Convenience helpers expected by tests
  getContacts: () => ipcRenderer.invoke('contact:getAll'),
  invoke: (channel: IpcChannel, ...args: any[]) => {
    // Register all valid channels for security
    const validChannels = [
      'contact:getAll',
      'contact:getById',
      'contact:create',
      'contact:update',
      'contact:delete',
      'contact:search',
      'contact:import',
      'contact:addTag',
      'contact:removeTag',
      'contact:getRecent',
      'contact:getByUser',
      'contact:updateLastContacted',
      'contact:addContactMethod',
      'contact:getContactMethods',
      'contact:updateContactMethod',
      'contact:removeContactMethod',
      // Contact intelligence
      'contact:mergeDuplicate',
      'contact:getMergePreview',
      // Contact deduplication
      'contact:checkDuplicates',
      'contact:updateDeduplicationConfig',
      'contact:getDeduplicationConfig',
      'contact:updateDeduplicationPrompt',
      'contact:testDeduplication',
      'contact:clearDeduplicationCache',
      'contact:getDeduplicationCacheStats',
      // Prompts
      'getAvailablePrompts',
      // Mac Contacts
      'macContacts:getStatus',
      // Company
      'company:create',
      'company:getById',
      'company:getAll',
      'company:getAllCompanies',
      'company:update',
      'company:delete',
      'company:search',
      'company:getStats',
      'company:bulkEnrichment',
      'note:getByContactId',
      'note:save',
      'note:delete',
      'reminder:getUpcoming',
      'reminder:getById',
      'reminder:getByContactId',
      'reminder:save',
      'reminder:delete',
      'organization:getAll',
      'organization:getById',
      'organization:create',
      'organization:update',
      'organization:delete',
      'ai:generateOutreach',
      'ai:summarizeNotes',
      'ai:getModels',
      'ai:changeModel',
      'ai:clearCache',
      'settings:get',
      'settings:update',
      'sync:start',
      'sync:getStatus',
      'user:getCurrent',
      'user:updateProfile',
      'user:getOnboarding',
      'user:updateOnboarding',
      'user:setProfilePicture',
      'linkedin:getCredentialStatus',
      'linkedin:saveCredentials',
      'linkedin:clearCredentials',
      'linkedin:testLogin',
      'linkedin:scrapeProfile',
      'linkedin:enhanceContact',
      'analytics:enable',
      'analytics:disable',
      'analytics:track',
      'gmail:startOAuth',
      'gmail:disconnect',
      'gmail:getStatus',
      'gmail:sync',
      'migration:run',
      'migration:revert',
      'migration:create',
      'migration:getPending',
      'migration:getExecuted',
      'system:resetDatabase',
      'system:getAppVersion',
      'system:isDev',
      // Biometric Authentication APIs
      'biometric:getCapabilities',
      'biometric:getStatus',
      'biometric:authenticate',
      'biometric:enable',
      'biometric:disable',
      'biometric:isAuthenticated',
      'biometric:getSettings',
      'biometric:testAvailability',
      'biometric:prompt',
    ] as const;
    if (validChannels.includes(channel)) {
      return ipcRenderer.invoke(channel, ...args);
    }
    // Optionally, you could throw an error for disallowed channels
    logger.error(`Channel "${channel}" is not allowed.`);
    return Promise.reject(new Error(`Channel "${channel}" is not allowed.`));
  },
  on: (channel: keyof IpcEvents, listener: (...args: any[]) => void) => {
    const validChannels: (keyof IpcEvents)[] = [
      'sync-status-change',
      'reminder-notification',
      'export-complete',
      'import-progress',
      'enrich-progress',
      'init-progress',
      'services-ready',
      'linkedin-2fa-required',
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
  confirming: 'window.api should now be available'
});

// Note: We cannot verify window.api availability from the preload context
// The API will be available in the renderer process after contextBridge exposes it
logger.info('Preload script completed successfully');
