/**
 * Simplified Preload Script for PersonalFlow CRM
 * Single-user desktop app - no complex security abstractions needed
 */
import { contextBridge, ipcRenderer, IpcRendererEvent } from 'electron';

// Simple fallback logger for preload context
const log = {
  error: (msg: string, ...args: any[]) => console.error(`[PRELOAD-ERROR] ${msg}`, ...args),
  warn: (msg: string, ...args: any[]) => console.warn(`[PRELOAD-WARN] ${msg}`, ...args),
  info: (msg: string, ...args: any[]) => console.info(`[PRELOAD-INFO] ${msg}`, ...args),
};

// Essential API for single-user CRM desktop app
contextBridge.exposeInMainWorld('api', {
  // Universal query interface - all data operations go through this
  query: (params: any) => ipcRenderer.invoke('query', params),

  // Direct convenience methods for common operations
  getContacts: () => ipcRenderer.invoke('query', { entity: 'contact', operation: 'getAll' }),
  getContactById: (id: string) => ipcRenderer.invoke('query', { entity: 'contact', operation: 'getById', id }),
  createContact: (data: any) => ipcRenderer.invoke('query', { entity: 'contact', operation: 'create', data }),
  updateContact: (id: string, data: any) => ipcRenderer.invoke('query', { entity: 'contact', operation: 'update', id, data }),
  deleteContact: (id: string) => ipcRenderer.invoke('query', { entity: 'contact', operation: 'delete', id }),

  // Settings
  getSettings: () => ipcRenderer.invoke('settings:get'),
  updateSettings: (settings: any) => ipcRenderer.invoke('settings:update', settings),

  // AI
  generateText: (prompt: string, options?: any) => ipcRenderer.invoke('ai:generate', prompt, options),

  // System
  getAppInfo: () => ipcRenderer.invoke('system:info'),
  openExternal: (url: string) => ipcRenderer.invoke('system:openExternal', url),

  // Events - simple event system
  on: (channel: string, callback: (...args: any[]) => void) => {
    const validEvents = [
      'sync-progress',
      'import-progress',
      'services-ready',
      'update-available',
      'data-changed'
    ];

    if (validEvents.includes(channel)) {
      const listener = (_: IpcRendererEvent, ...args: any[]) => callback(...args);
      ipcRenderer.on(channel, listener);
      return () => ipcRenderer.removeListener(channel, listener);
    }

    log.warn(`Invalid event channel: ${channel}`);
    return () => {};
  }
});

log.info('Simplified preload API loaded');