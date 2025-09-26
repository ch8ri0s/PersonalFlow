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

// Knowledge Graph API for PersonalFlow CRM - TRUE KG-first architecture
contextBridge.exposeInMainWorld('kg', {
  // Generic invoke method for all KG operations (used by UnifiedDataService)
  invoke: (channel: string, params?: any) => {
    // Map common channel patterns to specific KG handlers
    if (channel === 'kg:query') {
      // Legacy query interface - map to appropriate KG operation
      const { query } = params;
      const { entityType, operation } = query;

      if (entityType === 'contact' && operation === 'get') {
        return ipcRenderer.invoke('kg:entity:getByType', { type: 'Contact', filters: query.filters });
      } else if (entityType === 'contact' && operation === 'create') {
        return ipcRenderer.invoke('kg:workflow:createContact', query.data);
      } else if (entityType === 'contact' && operation === 'search') {
        return ipcRenderer.invoke('kg:search:fullText', { query: query.searchTerm, entityTypes: ['Contact'] });
      }
      // Add more mappings as needed
    }

    // Direct channel mapping for specific operations
    return ipcRenderer.invoke(channel, params);
  },

  // Legacy query method for backward compatibility
  query: (operation: string, params?: any) => ipcRenderer.invoke(operation, params),

  // Core entity operations - all data operations go through Knowledge Graph
  entity: {
    create: (type: string, data: any) => ipcRenderer.invoke('kg:entity:create', { type, data }),
    get: (id: string) => ipcRenderer.invoke('kg:entity:get', { id }),
    update: (id: string, data: any) => ipcRenderer.invoke('kg:entity:update', { id, data }),
    delete: (id: string) => ipcRenderer.invoke('kg:entity:delete', { id }),
    search: (query: any) => ipcRenderer.invoke('kg:entity:search', query),
    getByType: (type: string, filters?: any) => ipcRenderer.invoke('kg:entity:getByType', { type, filters })
  },

  // Relationship operations
  relation: {
    create: (fromId: string, toId: string, type: string, properties?: any) =>
      ipcRenderer.invoke('kg:relation:create', { fromId, toId, type, properties }),
    get: (id: string) => ipcRenderer.invoke('kg:relation:get', { id }),
    delete: (id: string) => ipcRenderer.invoke('kg:relation:delete', { id }),
    traverse: (entityId: string, options?: any) => ipcRenderer.invoke('kg:relation:traverse', { entityId, options }),
    network: (entityId: string, degrees?: number) => ipcRenderer.invoke('kg:relation:network', { entityId, degrees })
  },

  // Unified search across all entities
  search: {
    semantic: (query: string, options?: any) => ipcRenderer.invoke('kg:search:semantic', { query, options }),
    byEmail: (email: string) => ipcRenderer.invoke('kg:search:byEmail', { email }),
    byPhone: (phone: string) => ipcRenderer.invoke('kg:search:byPhone', { phone }),
    duplicates: (entityId: string) => ipcRenderer.invoke('kg:search:duplicates', { entityId }),
    fullText: (query: string, entityTypes?: string[]) => ipcRenderer.invoke('kg:search:fullText', { query, entityTypes })
  },

  // Workflow operations - business logic
  workflow: {
    createContact: (data: any) => ipcRenderer.invoke('kg:workflow:createContact', data),
    mergeEntities: (primaryId: string, secondaryIds: string[]) =>
      ipcRenderer.invoke('kg:workflow:mergeEntities', { primaryId, secondaryIds }),
    importData: (data: any, format: string) => ipcRenderer.invoke('kg:workflow:import', { data, format }),
    deduplicateAll: () => ipcRenderer.invoke('kg:workflow:deduplicateAll')
  },

  // Intelligence/AI operations
  intelligence: {
    generateText: (prompt: string, options?: any) => ipcRenderer.invoke('kg:intelligence:generateText', { prompt, options }),
    enrichEntity: (entityId: string, options?: any) => ipcRenderer.invoke('kg:intelligence:enrichEntity', { entityId, options }),
    extractEntities: (text: string, options?: any) => ipcRenderer.invoke('kg:intelligence:extractEntities', { text, options }),
    generateEmbedding: (text: string) => ipcRenderer.invoke('kg:intelligence:generateEmbedding', { text })
  },

  // Settings as entities in KG
  settings: {
    get: (key?: string) => ipcRenderer.invoke('kg:settings:get', { key }),
    set: (key: string, value: any) => ipcRenderer.invoke('kg:settings:set', { key, value }),
    getAll: () => ipcRenderer.invoke('kg:settings:getAll'),
    update: (settings: any) => ipcRenderer.invoke('kg:settings:update', settings)
  },

  // User management through KG
  user: {
    getCurrent: () => ipcRenderer.invoke('kg:user:getCurrent'),
    update: (data: any) => ipcRenderer.invoke('kg:user:update', data),
    getPreferences: () => ipcRenderer.invoke('kg:user:getPreferences'),
    setPreference: (key: string, value: any) => ipcRenderer.invoke('kg:user:setPreference', { key, value })
  },

  // System utilities
  system: {
    getAppInfo: () => ipcRenderer.invoke('system:info'),
    openExternal: (url: string) => ipcRenderer.invoke('system:openExternal', url)
  },

  // LinkedIn OAuth integration
  linkedin: {
    oauth: {
      start: () => ipcRenderer.invoke('linkedin:oauth:start'),
      callback: (code: string, state: string) => ipcRenderer.invoke('linkedin:oauth:callback', { code, state }),
      status: () => ipcRenderer.invoke('linkedin:oauth:status'),
      disconnect: () => ipcRenderer.invoke('linkedin:oauth:disconnect'),
      refreshToken: () => ipcRenderer.invoke('linkedin:oauth:refreshToken')
    },
    profile: {
      fetch: (profileUrl: string) => ipcRenderer.invoke('linkedin:profile:fetch', { profileUrl }),
      search: (query: string) => ipcRenderer.invoke('linkedin:profile:search', { query })
    },
    session: {
      check: () => ipcRenderer.invoke('linkedin:session:check'),
      ensure: () => ipcRenderer.invoke('linkedin:session:ensure')
    }
  },

  // Gmail OAuth integration
  gmail: {
    oauth: {
      start: () => ipcRenderer.invoke('gmail:oauth:start'),
      callback: (code: string, state: string) => ipcRenderer.invoke('gmail:oauth:callback', { code, state }),
      status: () => ipcRenderer.invoke('gmail:oauth:status'),
      disconnect: () => ipcRenderer.invoke('gmail:oauth:disconnect'),
      refreshToken: () => ipcRenderer.invoke('gmail:oauth:refreshToken')
    },
    profile: {
      get: () => ipcRenderer.invoke('gmail:profile:get')
    },
    messages: {
      list: (maxResults?: number, query?: string) => ipcRenderer.invoke('gmail:messages:list', { maxResults, query }),
      get: (messageId: string) => ipcRenderer.invoke('gmail:messages:get', { messageId })
    }
  },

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

log.info('Knowledge Graph preload API loaded');