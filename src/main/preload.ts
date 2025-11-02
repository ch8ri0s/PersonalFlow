/**
 * Simplified Preload Script for PersonalFlow CRM
 * Single-user desktop app - no complex security abstractions needed
 */
import { contextBridge, ipcRenderer, IpcRendererEvent } from 'electron';

// Simple fallback logger for preload context
const log = {
  error: (msg: string, args?: any) => {
    if (args) {
      // eslint-disable-next-line no-console
      console.error(`[PRELOAD-ERROR] ${msg}`, args);
    } else {
      // eslint-disable-next-line no-console
      console.error(`[PRELOAD-ERROR] ${msg}`);
    }
  },
  warn: (msg: string, args?: any) => {
    if (args) {
      // eslint-disable-next-line no-console
      console.warn(`[PRELOAD-WARN] ${msg}`, args);
    } else {
      // eslint-disable-next-line no-console
      console.warn(`[PRELOAD-WARN] ${msg}`);
    }
  },
  info: (msg: string, args?: any) => {
    if (args) {
      // eslint-disable-next-line no-console
      console.info(`[PRELOAD-INFO] ${msg}`, args);
    } else {
      // eslint-disable-next-line no-console
      console.info(`[PRELOAD-INFO] ${msg}`);
    }
  },
};

// Define nested APIs as separate constants for better contextBridge serialization
const entityAPI = {
  create: (params: { type: string; data: any }) =>
    ipcRenderer.invoke('kg:entity:create', params),
  get: (params: { id: string }) => ipcRenderer.invoke('kg:entity:get', params),
  update: (params: { id: string; updates: any }) =>
    ipcRenderer.invoke('kg:entity:update', {
      id: params.id,
      data: params.updates,
    }),
  delete: (params: { id: string }) =>
    ipcRenderer.invoke('kg:entity:delete', params),
  search: (params: { query: any }) =>
    ipcRenderer.invoke('kg:entity:search', params.query),
  getByType: (params: {
    type: string;
    filters?: any;
    sort?: any;
    limit?: number;
    offset?: number;
  }) => ipcRenderer.invoke('kg:entity:getByType', params),
  query: (params: {
    type?: string;
    filters?: any;
    limit?: number;
    offset?: number;
  }) => ipcRenderer.invoke('kg:entity:query', params),
  navigation: (params: { currentId: string; type?: string }) =>
    ipcRenderer.invoke('kg:entity:navigation', params),
};

const relationAPI = {
  create: (params: {
    from: string;
    to: string;
    type: string;
    properties?: any;
  }) =>
    ipcRenderer.invoke('kg:relation:create', {
      fromId: params.from,
      toId: params.to,
      type: params.type,
      properties: params.properties,
    }),
  get: (id: string) => ipcRenderer.invoke('kg:relation:get', { id }),
  delete: (id: string) => ipcRenderer.invoke('kg:relation:delete', { id }),
  findRelations: (params: { fromEntityId: string; relationType: string }) =>
    ipcRenderer.invoke('kg:relation:query', {
      from_entity_id: params.fromEntityId,
      relation_type: params.relationType,
    }),
  traverse: (entityId: string, options?: any) =>
    ipcRenderer.invoke('kg:relation:traverse', {
      entity_id: entityId,
      ...options,
    }),
  network: (entityId: string, degrees?: number) =>
    ipcRenderer.invoke('kg:relation:network', {
      entity_id: entityId,
      depth: degrees,
    }),
  query: (params: {
    from_entity_id?: string | string[];
    to_entity_id?: string | string[];
    relation_type?: string;
    limit?: number;
    offset?: number;
  }) => ipcRenderer.invoke('kg:relation:query', params),
};

const searchAPI = {
  semantic: (query: string, options?: any) =>
    ipcRenderer.invoke('kg:search:semantic', { query, options }),
  byEmail: (email: string) =>
    ipcRenderer.invoke('kg:search:byEmail', { email }),
  byPhone: (phone: string) =>
    ipcRenderer.invoke('kg:search:byPhone', { phone }),
  duplicates: (entityId: string) =>
    ipcRenderer.invoke('kg:search:duplicates', { entityId }),
  fullText: (query: string, entityTypes?: string[]) =>
    ipcRenderer.invoke('kg:search:fullText', { query, entityTypes }),
  companyDashboard: (params?: {
    search?: string;
    industry?: string;
    limit?: number;
    offset?: number;
    orderBy?: string;
    orderDirection?: string;
  }) => ipcRenderer.invoke('kg:search:companyDashboard', params || {}),
};

const workflowAPI = {
  createContact: (params: { data: any }) =>
    ipcRenderer.invoke('kg:workflow:createContact', params.data),
  mergeEntities: (params: {
    primaryEntityId: string;
    duplicateEntityIds: string[];
  }) =>
    ipcRenderer.invoke('kg:workflow:mergeEntities', {
      primaryId: params.primaryEntityId,
      secondaryIds: params.duplicateEntityIds,
    }),
  importData: (params: { data: any; format: string }) =>
    ipcRenderer.invoke('kg:workflow:import', params),
  deduplicateAll: () => ipcRenderer.invoke('kg:workflow:deduplicateAll'),
};

const intelligenceAPI = {
  generateText: (prompt: string, options?: any) =>
    ipcRenderer.invoke('kg:intelligence:generateText', { prompt, options }),
  enrichEntity: (entityId: string, options?: any) =>
    ipcRenderer.invoke('kg:intelligence:enrichEntity', { entityId, options }),
  extractEntities: (text: string, options?: any) =>
    ipcRenderer.invoke('kg:intelligence:extractEntities', { text, options }),
  generateEmbedding: (text: string) =>
    ipcRenderer.invoke('kg:intelligence:generateEmbedding', { text }),
};

const settingsAPI = {
  get: (key?: string) => ipcRenderer.invoke('kg:settings:get', { key }),
  set: (key: string, value: any) =>
    ipcRenderer.invoke('kg:settings:set', { key, value }),
  getAll: () => ipcRenderer.invoke('kg:settings:get-all'),
  update: (settings: any) => ipcRenderer.invoke('kg:settings:update', settings),
};

const userAPI = {
  getCurrent: () => ipcRenderer.invoke('kg:user:getCurrent'),
  update: (data: any) => ipcRenderer.invoke('kg:user:update', data),
  getPreferences: () => ipcRenderer.invoke('kg:user:getPreferences'),
  setPreference: (key: string, value: any) =>
    ipcRenderer.invoke('kg:user:setPreference', { key, value }),
};

// Version check API
const versionAPI = {
  check: () => ipcRenderer.invoke('version:check'),
  getInfo: () => ipcRenderer.invoke('version:getInfo'),
  download: () => ipcRenderer.invoke('version:download'),
  install: () => ipcRenderer.invoke('version:install'),
  openReleases: () => ipcRenderer.invoke('version:openReleases'),
};

// Simplified event validation without dictionary or array methods
const isValidEvent = (channel: string): boolean => {
  return (
    channel === 'sync-progress' ||
    channel === 'import-progress' ||
    channel === 'services-ready' ||
    channel === 'update-available' ||
    channel === 'update-downloaded' ||
    channel === 'download-progress' ||
    channel === 'data-changed' ||
    channel === 'linkedin:profileCandidates' ||
    channel === 'kg:change'
  ); // Added for Knowledge Graph real-time updates
};

const systemAPI = {
  isServicesReady: () => ipcRenderer.invoke('kg:system:isReady'),
  system: (action: string, data?: any) =>
    ipcRenderer.invoke('kg:system:operation', { action, data }),
};

const invokeAPI = {
  invoke: (channel: string, params?: any) =>
    ipcRenderer.invoke(channel, params),
  query: (operation: string, params?: any) =>
    ipcRenderer.invoke(operation, params),
};

const listenerRegistry = new Map<
  string,
  Map<(arg?: any) => void, (_: IpcRendererEvent, arg: any) => void>
>();

const eventAPI = {
  on: (channel: string, callback: (arg?: any) => void) => {
    if (isValidEvent(channel)) {
      const listener = (_: IpcRendererEvent, arg: any) => callback(arg);

      let channelListeners = listenerRegistry.get(channel);
      if (!channelListeners) {
        channelListeners = new Map();
        listenerRegistry.set(channel, channelListeners);
      }
      channelListeners.set(callback, listener);

      ipcRenderer.on(channel, listener);
      return () => {
        ipcRenderer.removeListener(channel, listener);
        channelListeners!.delete(callback);
        if (channelListeners!.size === 0) {
          listenerRegistry.delete(channel);
        }
      };
    }

    log.warn(`Invalid event channel: ${channel}`);
    return () => {};
  },

  off: (channel: string, callback?: (arg?: any) => void) => {
    if (callback) {
      const channelListeners = listenerRegistry.get(channel);
      const listener = channelListeners?.get(callback);
      if (listener) {
        ipcRenderer.removeListener(channel, listener);
        channelListeners!.delete(callback);
        if (channelListeners!.size === 0) {
          listenerRegistry.delete(channel);
        }
      } else {
        log.warn(`No registered listener found for channel: ${channel}`);
      }
      return;
    }

    ipcRenderer.removeAllListeners(channel);
    listenerRegistry.delete(channel);
  },

  removeAllListeners: (channel?: string) => {
    if (channel) {
      ipcRenderer.removeAllListeners(channel);
      listenerRegistry.delete(channel);
    } else {
      ipcRenderer.removeAllListeners('sync-progress');
      ipcRenderer.removeAllListeners('import-progress');
      ipcRenderer.removeAllListeners('services-ready');
      ipcRenderer.removeAllListeners('update-available');
      ipcRenderer.removeAllListeners('update-downloaded');
      ipcRenderer.removeAllListeners('download-progress');
      ipcRenderer.removeAllListeners('data-changed');
      ipcRenderer.removeAllListeners('linkedin:profileCandidates');
      listenerRegistry.clear();
    }
  },
};

// Knowledge Graph API for PersonalFlow CRM - TRUE KG-first architecture
contextBridge.exposeInMainWorld('kg', {
  isServicesReady: systemAPI.isServicesReady,
  system: systemAPI.system,
  invoke: invokeAPI.invoke,
  query: invokeAPI.query,
  entity: entityAPI,
  relation: relationAPI,
  search: searchAPI,
  workflow: workflowAPI,
  intelligence: intelligenceAPI,
  settings: settingsAPI,
  user: userAPI,
  version: versionAPI,
  on: eventAPI.on,
  off: eventAPI.off,
  removeAllListeners: eventAPI.removeAllListeners,
});

// Expose electron platform information for conditional feature rendering
contextBridge.exposeInMainWorld('electron', {
  platform: process.platform,
});

log.info('Knowledge Graph preload API loaded');
