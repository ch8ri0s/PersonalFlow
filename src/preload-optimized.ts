import { contextBridge, ipcRenderer } from 'electron';

// --- Embedded lightweight logger ---
interface LightweightLogger {
  info: (message: string, data?: any) => void;
  warn: (message: string, data?: any) => void;
  error: (message: string, data?: any) => void;
  debug: (message: string, data?: any) => void;
}

const lightweightLogger: LightweightLogger = {
  info: (message: string, data?: any) => {
    const logMessage = data ? `${message} ${JSON.stringify(data)}` : message;
    console.info(`[PRELOAD-INFO] ${logMessage}`);
  },
  warn: (message: string, data?: any) => {
    const logMessage = data ? `${message} ${JSON.stringify(data)}` : message;
    console.warn(`[PRELOAD-WARN] ${logMessage}`);
  },
  error: (message: string, data?: any) => {
    const logMessage = data ? `${message} ${JSON.stringify(data)}` : message;
    console.error(`[PRELOAD-ERROR] ${logMessage}`);
  },
  debug: (message: string, data?: any) => {
    if (process.env.NODE_ENV === 'development') {
      const logMessage = data ? `${message} ${JSON.stringify(data)}` : message;
      console.debug(`[PRELOAD-DEBUG] ${logMessage}`);
    }
  }
};

// --- Embedded security check ---
const allowedChannelPrefixes = [
  'contact:', 'contactsNative:', 'note:', 'reminder:', 'organization:', 'ai:', 'settings:',
  'sync:', 'user:', 'linkedin:', 'public-linkedin:', 'analytics:', 'opik:', 'posthog:',
  'gmail:', 'migration:', 'system:', 'company:', 'enrichment:', 'kg:', 'database:', 'app:', 'keychain:',
];

const allowedExactChannels = new Set<string>([
  'enhance-contact', 'clear-model-cache', 'preload-log', 'start-sync', 'stop-sync', 'get-sync-status', 'services-ready', 'log',
]);

function isAllowedChannel(channel: string): boolean {
  if (allowedExactChannels.has(channel)) return true;
  return allowedChannelPrefixes.some((p) => channel.startsWith(p));
}

// --- Embedded lightweight validators ---
function isValidUUID(id: string): boolean {
  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  return uuidRegex.test(id);
}

function isValidEmail(email: string): boolean {
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return emailRegex.test(email);
}

function isValidContactData(data: any): boolean {
  if (!data || typeof data !== 'object') return false;
  const hasBasicInfo = data.firstName || data.lastName || data.email;
  if (!hasBasicInfo) return false;
  if (data.email && !isValidEmail(data.email)) return false;
  return true;
}

function validateContactId(id: string): { success: boolean; error?: string } {
  if (!id || typeof id !== 'string') {
    return { success: false, error: 'Contact ID must be a non-empty string' };
  }
  if (!isValidUUID(id)) {
    return { success: false, error: 'Contact ID must be a valid UUID' };
  }
  return { success: true };
}

function validateContactCreate(data: any): { success: boolean; error?: string; data?: any } {
  if (!isValidContactData(data)) {
    return { success: false, error: 'Invalid contact data: must include firstName, lastName, or email' };
  }
  return { success: true, data };
}

function validateContactUpdate(id: string, data: any): { success: boolean; error?: string; data?: [string, any] } {
  const idCheck = validateContactId(id);
  if (!idCheck.success) {
    return { success: false, error: idCheck.error };
  }
  if (!data || typeof data !== 'object') {
    return { success: false, error: 'Update data must be an object' };
  }
  if (data.email && !isValidEmail(data.email)) {
    return { success: false, error: 'Invalid email format' };
  }
  return { success: true, data: [id, data] };
}

// --- Simplified console patching ---
const _console = { ...console };
let ipcReady = false;

// Wait for ipcRenderer to be ready
ipcRenderer.on('ipc-ready', () => {
  ipcReady = true;
  lightweightLogger.info('IPC Ready, logging enabled');
});

// Simplified console patching (only in development)
if (process.env.NODE_ENV === 'development') {
  ['log', 'warn', 'error'].forEach((level) => {
    const orig = (console as any)[level];
    (console as any)[level] = function (...args: any[]) {
      if (ipcReady) {
        try {
          ipcRenderer.send('preload-log', { level, args });
        } catch (_e) {
          // Ignore if ipcRenderer is not available
        }
      }
      orig.apply(console, args);
    };
  });
}

// --- Simplified API Interface ---
interface ElectronAPI {
  // IPC Event handling
  ipcRenderer: {
    on: (channel: string, listener: (event: any, ...args: any[]) => void) => void;
    removeListener: (channel: string, listener: (event: any, ...args: any[]) => void) => void;
    invoke: (channel: string, ...args: any[]) => Promise<any>;
  };

  // Core functions
  getContacts: () => Promise<any[]>;
  getAllContacts: () => Promise<any[]>;
  getContactById: (id: string) => Promise<any>;
  createContact: (contactData: Partial<any>) => Promise<any>;
  updateContact: (id: string, contactData: Partial<any>) => Promise<any>;
  deleteContact: (id: string) => Promise<any>;

  // Settings
  saveSettings: (settings: Record<string, any>) => Promise<{ success: boolean; error?: string }>;
  getSettings: () => Promise<Record<string, any>>;

  // Generic invoke for all other channels
  invoke: (channel: string, ...args: any[]) => Promise<any>;
}

// --- Simplified API Implementation ---
const api: ElectronAPI = {
  // IPC Event handling with security check
  ipcRenderer: {
    on: (channel: string, listener: (event: any, ...args: any[]) => void) => {
      if (!isAllowedChannel(channel)) {
        lightweightLogger.error('Refusing to listen on disallowed channel', { channel });
        return;
      }
      ipcRenderer.on(channel, listener);
    },
    removeListener: (channel: string, listener: (event: any, ...args: any[]) => void) => {
      ipcRenderer.removeListener(channel, listener);
    },
    invoke: (channel: string, ...args: any[]) => {
      if (!isAllowedChannel(channel)) {
        const err = new Error(`Channel "${channel}" is not allowed from renderer`);
        lightweightLogger.error('Blocked invoke on disallowed channel', { channel });
        return Promise.reject(err);
      }
      return ipcRenderer.invoke(channel, ...args);
    },
  },

  // Core contact functions with lightweight validation
  getContacts: () => {
    return ipcRenderer.invoke('contact:getAll').catch((err) => {
      lightweightLogger.error('Error invoking contact:getAll:', err);
      return ipcRenderer.invoke('contacts:getAll').catch(() => {
        throw err;
      });
    });
  },

  getAllContacts: () => {
    return ipcRenderer.invoke('contact:getAll').catch((err) => {
      lightweightLogger.error('Error invoking contact:getAll:', err);
      return ipcRenderer.invoke('contacts:getAll').catch(() => {
        throw err;
      });
    });
  },

  getContactById: (id: string) => {
    const validation = validateContactId(id);
    if (!validation.success) {
      lightweightLogger.error('Invalid contact ID', { id, error: validation.error });
      return Promise.reject(new Error(validation.error));
    }
    return ipcRenderer.invoke('contact:getById', id);
  },

  createContact: (contactData: Partial<any>) => {
    const validation = validateContactCreate(contactData);
    if (!validation.success) {
      lightweightLogger.error('Invalid contact create payload', { error: validation.error });
      return Promise.reject(new Error(validation.error));
    }
    return ipcRenderer.invoke('contact:create', validation.data);
  },

  updateContact: (id: string, contactData: Partial<any>) => {
    const validation = validateContactUpdate(id, contactData);
    if (!validation.success) {
      lightweightLogger.error('Invalid contact update payload', { id, error: validation.error });
      return Promise.reject(new Error(validation.error));
    }
    const [validId, validData] = validation.data!;
    return ipcRenderer.invoke('contact:update', validId, validData);
  },

  deleteContact: (id: string) => ipcRenderer.invoke('contact:delete', id),

  // Settings
  saveSettings: (settings) => ipcRenderer.invoke('settings:update', settings),
  getSettings: () => ipcRenderer.invoke('settings:get'),

  // Generic invoke function for all other channels with security check
  invoke: (channel: string, ...args: any[]) => {
    if (!isAllowedChannel(channel)) {
      const err = new Error(`Channel "${channel}" is not allowed from renderer`);
      lightweightLogger.error('Blocked invoke on disallowed channel', { channel });
      return Promise.reject(err);
    }
    return ipcRenderer.invoke(channel, ...args);
  },
};

// Register app ready event
ipcRenderer.on('app-ready', () => {
  lightweightLogger.info('App ready event received');
  ipcReady = true;
  ipcRenderer.send('register-fallbacks');
});

try {
  lightweightLogger.info('Optimized preload script loaded!');
} catch (_e) {
  console.info('[PRELOAD] Optimized preload script loaded! (no logger available)');
}

// Expose the simplified API to the renderer process
contextBridge.exposeInMainWorld('api', api);