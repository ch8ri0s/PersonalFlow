import { contextBridge, ipcRenderer } from 'electron';
import type { Contact } from './types/database';
import type { ServiceResult } from './types/services';
import type { EnhancementResult, Relationship } from './types/database';

// --- Patch console methods to forward logs to main process ---
const _console = { ...console };
let ipcReady = false;

// Wait for ipcRenderer to be ready
ipcRenderer.on('ipc-ready', () => {
  ipcReady = true;
  console.log('[PRELOAD] IPC Ready, logging enabled');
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
  console.log('[PRELOAD] App ready event received');
  ipcReady = true;
  
  // Register a direct fallback handler for contacts
  ipcRenderer.send('register-fallbacks');
});
let logger: any = null;
try {
  // Dynamically require logger if possible (works in Electron context)
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  logger = require('./utils/logger');
  if (logger && logger.default) logger = logger.default;
  logger?.info?.('[PRELOAD] Preload script loaded!');
} catch (e) {
  // Fallback to console if logger is not available
  // (e.g., in renderer build or if require fails)
  // eslint-disable-next-line no-console
  console.log('[PRELOAD] Preload script loaded! (no logger available)');
}

interface ElectronAPI {
  // System & Settings
  saveSettings: (settings: Record<string, any>) => Promise<void>;
  getSettings: () => Promise<Record<string, any>>;
  resetDatabase: () => Promise<void>;
  getAppVersion: () => Promise<string>;
  log: (level: string, message: string, meta?: any) => Promise<void>;

  // Contact management
  getContacts: () => Promise<Contact[]>;
  getContactById: (id: string) => Promise<Contact>;
  createContact: (contactData: Partial<Contact>) => Promise<ServiceResult<Contact>>;
  updateContact: (id: string, contactData: Partial<Contact>) => Promise<ServiceResult<Contact>>;
  deleteContact: (id: string) => Promise<ServiceResult<boolean>>;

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

  // Company Tracking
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

  // LinkedIn Integration
  invoke: (channel: string, ...args: any[]) => Promise<any>;

  // Sync
  startSync: () => Promise<void>;
  stopSync: () => Promise<void>;
  getSyncStatus: () => Promise<boolean>;

  // Keychain functions for secure credential storage
  'keychain:get': (key: string) => Promise<string>;
  'keychain:set': (key: string, password: string) => Promise<void>;
  'keychain:delete': (key: string) => Promise<void>;
}

// Create the exposed API object
const api: ElectronAPI = {
  // System & Settings
  saveSettings: (settings) => ipcRenderer.invoke('save-settings', settings),
  getSettings: () => ipcRenderer.invoke('get-settings'),
  resetDatabase: () => ipcRenderer.invoke('database:reset'),
  getAppVersion: () => ipcRenderer.invoke('app:version'),
  log: (level, message, meta) => ipcRenderer.invoke('log', level, message, meta),

  // Contact management
  getContacts: () => {
    try {
      console.log('[PRELOAD] Invoking contact:getAll');
      return ipcRenderer.invoke('contact:getAll')
        .catch(err => {
          console.error('[PRELOAD] Error invoking contact:getAll:', err);
          // Try using the alternative API
          console.log('[PRELOAD] Attempting alternative API contacts:getAll');
          return ipcRenderer.invoke('contacts:getAll')
            .catch(altErr => {
              console.error('[PRELOAD] Alternative API also failed:', altErr);
              throw err; // Throw original error if both attempts fail
            });
        });
    } catch (err) {
      console.error('[PRELOAD] Critical error in getContacts:', err);
      throw err;
    }
  },
  getContactById: (id: string) => ipcRenderer.invoke('contact:getById', id),
  createContact: (contactData: Partial<Contact>) => ipcRenderer.invoke('contact:create', contactData),
  updateContact: (id: string, contactData: Partial<Contact>) => {
    // Basic validation
    if (!id || typeof id !== 'string') {
      console.error('[preload] Invalid contact ID:', id);
      return Promise.reject(new Error('Invalid contact ID'));
    }
    
    // Make sure data is an object
    if (!contactData || typeof contactData !== 'object' || Array.isArray(contactData)) {
      console.error('[preload] Invalid contact data:', contactData);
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
      console.log('[PRELOAD] Invoking enhance-contact with ID:', contactId);
      return ipcRenderer.invoke('enhance-contact', contactId)
        .catch(err => {
          console.error('[PRELOAD] Error invoking enhance-contact:', err);
          console.error('[PRELOAD] Stack trace:', err.stack);
          throw err;
        });
    } catch (err) {
      console.error('[PRELOAD] Critical error in enhanceContact:', err);
      throw err;
    }
  },

  // Company Tracking
  processAllContacts: () => ipcRenderer.invoke('company:processAllContacts'),
  clusterSectors: () => ipcRenderer.invoke('company:clusterSectors'),
  getCompanyStats: () => ipcRenderer.invoke('company:getStats'),
  trackByDomain: (email: string) => ipcRenderer.invoke('company:trackByDomain', email),
  getCompanyHistory: (contactId: string) => ipcRenderer.invoke('company:getHistory', contactId),
  linkContactToCompany: (data: any) => ipcRenderer.invoke('company:linkContact', data),

  // Sync
  startSync: () => ipcRenderer.invoke('start-sync'),
  stopSync: () => ipcRenderer.invoke('stop-sync'),
  getSyncStatus: () => ipcRenderer.invoke('get-sync-status'),

  // Generic invoke function for direct channel access (used by LinkedIn integration)
  invoke: (channel, ...args) => ipcRenderer.invoke(channel, ...args),

  // Keychain functions for secure credential storage
  'keychain:get': (key: string) => ipcRenderer.invoke('keychain:get', key),
  'keychain:set': (key: string, password: string) => ipcRenderer.invoke('keychain:set', key, password),
  'keychain:delete': (key: string) => ipcRenderer.invoke('keychain:delete', key),
};

// Expose the API to the renderer process
contextBridge.exposeInMainWorld('api', api);
