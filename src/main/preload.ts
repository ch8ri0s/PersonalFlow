import { contextBridge, ipcRenderer, IpcRendererEvent } from 'electron';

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
  'linkedin:scrapeProfileEnhanced': (query: string, options?: any) => Promise<any>;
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
  analyticsEnable: (apiKey?: string, host?: string) => Promise<{ success: boolean; error?: string }>;
  analyticsDisable: () => Promise<{ success: boolean; error?: string }>;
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
}

// Combine all API interfaces
interface ElectronAPI
  extends ContactAPI,
    NotesAPI,
    RemindersAPI,
    OrganizationAPI,
    AIAPI,
    SettingsAPI,
    SyncAPI,
    UserAPI,
    UtilityAPI,
    EventAPI,
    AppInfoAPI,
    MigrationAPI,
    LogAPI,
    LinkedInAPI,
    InvokeAPI,
    AnalyticsAPI {}

// Declare the API in the window object for TypeScript
declare global {
  interface Window {
    api: ElectronAPI;
  }
}

// Expose IPC functions to the renderer process
contextBridge.exposeInMainWorld('api', {
  // Contact management
  getContacts: () => ipcRenderer.invoke('contact:getAll'),
  getContactById: (id: string) => ipcRenderer.invoke('contact:getById', id),
  createContact: (contactData: any) =>
    ipcRenderer.invoke('contact:create', contactData),
  updateContact: (id: string, contactData: any) =>
    ipcRenderer.invoke('contact:update', id, contactData),
  deleteContact: (id: string) => ipcRenderer.invoke('contact:delete', id),

  // Notes
  getNotesByContactId: (contactId: string) =>
    ipcRenderer.invoke('get-notes-by-contact-id', contactId),
  saveNote: (note: any) => ipcRenderer.invoke('save-note', note),

  // Reminders
  getUpcomingReminders: () => ipcRenderer.invoke('get-upcoming-reminders'),
  getReminderById: (id: string) => ipcRenderer.invoke('get-reminder-by-id', id),
  getRemindersByContactId: (contactId: string) =>
    ipcRenderer.invoke('get-reminders-by-contact-id', contactId),
  saveReminder: (reminder: any) =>
    ipcRenderer.invoke('save-reminder', reminder),

  // Organization Management
  getOrganizations: () => ipcRenderer.invoke('organization:getAll'),
  getOrganizationById: (id: string) =>
    ipcRenderer.invoke('organization:getById', id),
  createOrganization: (orgData: any) =>
    ipcRenderer.invoke('organization:create', orgData),
  updateOrganization: (id: string, orgData: any) =>
    ipcRenderer.invoke('organization:update', id, orgData),
  deleteOrganization: (id: string) =>
    ipcRenderer.invoke('organization:delete', id),

  // AI features
  generateOutreachTemplate: (contactId: string, purpose: string) =>
    ipcRenderer.invoke('generate-outreach-template', contactId, purpose),
  summarizeNotes: (contactId: string) =>
    ipcRenderer.invoke('summarize-notes', contactId),

  // Local AI models
  getAvailableLocalModels: () =>
    ipcRenderer.invoke('get-available-local-models'),
  changeLocalModel: (modelId: string) =>
    ipcRenderer.invoke('change-local-model', modelId),
  clearModelCache: () => ipcRenderer.invoke('clear-model-cache'),

  // Settings
  getSettings: () => ipcRenderer.invoke('get-settings'),
  saveSettings: (settings: any) =>
    ipcRenderer.invoke('save-settings', settings),

  // Sync
  startSync: () => ipcRenderer.invoke('start-sync'),
  getSyncStatus: () => ipcRenderer.invoke('get-sync-status'),

  // User profile
  getCurrentUser: () => ipcRenderer.invoke('get-current-user'),
  updateUserProfile: (profileData: any) =>
    ipcRenderer.invoke('update-user-profile', profileData),
  getOnboardingStatus: () => ipcRenderer.invoke('get-onboarding-status'),
  updateOnboardingStatus: (step: string, completed: boolean) =>
    ipcRenderer.invoke('update-onboarding-status', step, completed),

  // Event listeners
  on: (channel: string, callback: (...args: any[]) => void) => {
    const validChannels = [
      'sync-status-change',
      'reminder-notification',
      'export-complete',
      'import-progress',
      'enrich-progress',
      'org-progress',
      'services-init-failed',
    ];

    if (validChannels.includes(channel)) {
      // Deliberately strip event as it includes `sender`
      const subscription = (_event: IpcRendererEvent, ...args: any[]) =>
        callback(...args);
      ipcRenderer.on(channel, subscription);
      return () => {
        ipcRenderer.removeListener(channel, subscription);
      };
    }

    return null;
  },

  // Utilities
  resetDatabase: (options: any) =>
    ipcRenderer.invoke('reset-database', options),

  // App information
  appVersion: process.env.npm_package_version || '0.1.0',
  isDev:
    process.env.NODE_ENV !== 'production' ||
    process.env.ELECTRON_DEV === 'true',

  // Migration methods
  runMigrations: () => ipcRenderer.invoke('migration:up'),
  revertLastMigration: () => ipcRenderer.invoke('migration:down'),
  createMigration: (name: string) =>
    ipcRenderer.invoke('migration:create', name),
  getPendingMigrations: () => ipcRenderer.invoke('migration:pending'),
  getExecutedMigrations: () => ipcRenderer.invoke('migration:executed'),

  // Logger
  log: (level: string, message: string, data?: Record<string, any>) => 
    ipcRenderer.invoke('log', level, message, data),

  // LinkedIn integration
  'linkedin:getCredentialStatus': () => ipcRenderer.invoke('linkedin:getCredentialStatus'),
  'linkedin:getCredentials': () => ipcRenderer.invoke('linkedin:getCredentials'),
  'linkedin:saveCredentials': (credentials: { email: string; password: string }) =>
    ipcRenderer.invoke('linkedin:saveCredentials', credentials),
  'linkedin:clearCredentials': () => ipcRenderer.invoke('linkedin:clearCredentials'),
  'linkedin:testLogin': () => ipcRenderer.invoke('linkedin:testLogin'),
  'linkedin:scrapeProfile': (query: string, options?: any) =>
    ipcRenderer.invoke('linkedin:scrapeProfile', query, options),
  'linkedin:scrapeProfileEnhanced': (query: string, options?: any) =>
    ipcRenderer.invoke('linkedin:scrapeProfileEnhanced', query, options),
  'linkedin:scrapeProfileDebug': (query: string, options?: any) =>
    ipcRenderer.invoke('linkedin:scrapeProfileDebug', query, options),
  'linkedin:manual-login': () => ipcRenderer.invoke('linkedin:manual-login'),
  'linkedin:test-browser-visibility': () => ipcRenderer.invoke('linkedin:test-browser-visibility'),
  'linkedin:getScrapingProgress': () => ipcRenderer.invoke('linkedin:getScrapingProgress'),
  'linkedin:validateOnStartup': () => ipcRenderer.invoke('linkedin:validateOnStartup'),
  enhanceContact: (contactData: any) => {
    try {
      // First try the AI enhancement handler with just the contactId
      if (typeof contactData === 'string') {
        console.log('[PRELOAD] Calling AI enhancement with contactId:', contactData);
        return ipcRenderer.invoke('enhance-contact', contactData);
      }
      // If contactData is an object, try the LinkedIn enhancement handler
      else if (contactData && typeof contactData === 'object' && contactData.id) {
        console.log('[PRELOAD] Calling LinkedIn enhancement with contact data:', { 
          id: contactData.id, 
          hasFirstName: !!contactData.first_name,
          hasLastName: !!contactData.last_name 
        });
        return ipcRenderer.invoke('linkedin:enhanceContact', contactData);
      }
      // Fallback to AI handler with the ID if available
      else {
        throw new Error('Invalid contact data provided to enhanceContact');
      }
    } catch (err) {
      console.error('[PRELOAD] Error in enhanceContact:', err);
      throw err;
    }
  },

  // Generic invoke
  invoke: (channel: string, ...args: any[]) => ipcRenderer.invoke(channel, ...args),

  // Analytics methods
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
});
