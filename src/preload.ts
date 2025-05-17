import { contextBridge, ipcRenderer } from 'electron';
import type { Contact } from './types/database';
import type { ServiceResult } from './types/services';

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

// --- Preload script loaded check ---
// Logger path for debug: src/utils/logger.ts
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

  // AI Model
  clearModelCache: () => Promise<void>;

  // Sync
  startSync: () => Promise<void>;
  stopSync: () => Promise<void>;
  getSyncStatus: () => Promise<boolean>;
}

// Create the exposed API object
const api: ElectronAPI = {
  // System & Settings
  saveSettings: (settings) => ipcRenderer.invoke('settings:save', settings),
  getSettings: () => ipcRenderer.invoke('settings:get'),
  resetDatabase: () => ipcRenderer.invoke('database:reset'),
  getAppVersion: () => ipcRenderer.invoke('app:version'),
  log: (level, message, meta) => ipcRenderer.invoke('log', level, message, meta),

  // Contact management
  getContacts: () => ipcRenderer.invoke('contact:getAll'),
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
  createNote: (noteData: any) => ipcRenderer.invoke('save-note', noteData),

  // AI Model
  clearModelCache: () => ipcRenderer.invoke('clear-model-cache'),

  // Sync
  startSync: () => ipcRenderer.invoke('start-sync'),
  stopSync: () => ipcRenderer.invoke('stop-sync'),
  getSyncStatus: () => ipcRenderer.invoke('get-sync-status'),
};

// Expose the API to the renderer process
contextBridge.exposeInMainWorld('api', api);
