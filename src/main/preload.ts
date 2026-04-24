// SPDX-License-Identifier: EUPL-1.2
/* eslint-disable max-lines -- Preload script consolidates all IPC APIs in single file for Electron sandbox security; splitting would require complex bundling */
/**
 * Simplified Preload Script for PersonalFlow CRM
 * Single-user desktop app - no complex security abstractions needed
 */
import { contextBridge, ipcRenderer, IpcRendererEvent } from 'electron';
import type { FindAllDuplicatesRequest } from '../contracts/dedup/duplicate-detection.contract';

// IPC Channel Security - Inlined for Electron sandbox compatibility
const ALLOWED_CHANNEL_PREFIXES = [
  'kg:',
  'entity:',
  'relation:',
  'search:',
  'contact:',
  'contactsNative:',
  'company:',
  'organization:',
  'workflow:',
  'contact-workflow:',
  'merge-workflow:',
  'import-workflow:',
  'bulk-import:',
  'duplicate:',
  'merge:',
  'gmail:',
  'linkedin:',
  'public-linkedin:',
  'mac-contacts:',
  'macContacts:',
  'analytics:',
  'settings:',
  'user:',
  'intelligence:',
  'ai:',
  'update:',
  'version:',
  'system:',
  'app:',
  'sync:',
  'migration:',
  'tag:',
  'relationship:',
  'data:',
  'connector:',
  'note:',
  'reminder:',
  'enrichment:',
  'suggestion:',
  'bookmark:',
  'navigation:',
  'export:',
  'activity:',
  'metrics:',
] as const;

const ALLOWED_EXACT_CHANNELS = new Set<string>([
  'enhance-contact',
  'clear-model-cache',
  'preload-log',
  'start-sync',
  'stop-sync',
  'get-sync-status',
  'services-ready',
  'log',
  'getAvailablePrompts',
]);

const VALID_EVENT_CHANNELS = new Set<string>([
  'sync-progress',
  'import-progress',
  'services-ready',
  'update-available',
  'update-downloaded',
  'update-error',
  'download-progress',
  'data-changed',
  'linkedin:profileCandidates',
  'linkedin:progress',
  'linkedin:debug',
  'linkedin:contact-imported',
  'kg:change',
  'gmail:scan:progress',
  'gmail:scan:suggestionsCreated',
  'export:progress',
  'app:networkStatusChanged',
  'activity:progress',
  'ai:hardware-recommendation',
  'ai:localModelDownloadProgress',
  'company:bulkEnrichmentProgress',
]);

const VALID_EVENT_CHANNEL_PREFIXES = ['datasource:'] as const;

function isAllowedChannel(channel: string): boolean {
  if (!channel || typeof channel !== 'string') return false;
  if (ALLOWED_EXACT_CHANNELS.has(channel)) return true;
  for (const prefix of ALLOWED_CHANNEL_PREFIXES) {
    if (channel.startsWith(prefix)) return true;
  }
  return false;
}

function isValidEventChannel(channel: string): boolean {
  if (!channel || typeof channel !== 'string') return false;
  if (VALID_EVENT_CHANNELS.has(channel)) return true;
  for (const prefix of VALID_EVENT_CHANNEL_PREFIXES) {
    if (channel.startsWith(prefix)) return true;
  }
  return false;
}

/* eslint-disable no-console */
const log = {
  error: (msg: string, args?: any) =>
    args
      ? console.error(`[PRELOAD-ERROR] ${msg}`, args)
      : console.error(`[PRELOAD-ERROR] ${msg}`),
  warn: (msg: string, args?: any) =>
    args
      ? console.warn(`[PRELOAD-WARN] ${msg}`, args)
      : console.warn(`[PRELOAD-WARN] ${msg}`),
  info: (msg: string, args?: any) =>
    args
      ? console.info(`[PRELOAD-INFO] ${msg}`, args)
      : console.info(`[PRELOAD-INFO] ${msg}`),
};
/* eslint-enable no-console */

// Define nested APIs as separate constants for better contextBridge serialization
const entityAPI = {
  create: (params: { type: string; data: any }) =>
    ipcRenderer.invoke('kg:entity:create', params),
  createWithDuplicateCheck: (params: {
    type: string;
    data: any;
    options?: {
      userId?: string;
      confidence?: number;
      source?: string;
      skipDuplicateCheck?: boolean;
      similarityThreshold?: number;
      maxDuplicates?: number;
    };
  }) => ipcRenderer.invoke('kg:entity:createWithDuplicateCheck', params),
  get: (params: { id: string }) => ipcRenderer.invoke('kg:entity:get', params),
  update: (params: { id: string; updates: any }) =>
    ipcRenderer.invoke('kg:entity:update', {
      id: params.id,
      data: params.updates,
    }),
  delete: (params: { id: string }) =>
    ipcRenderer.invoke('kg:entity:delete', params),
  getCascadeImpact: (params: { id: string }) =>
    ipcRenderer.invoke('kg:entity:getCascadeImpact', params),
  restore: (params: { id: string; deletedAt: string }) =>
    ipcRenderer.invoke('kg:entity:restore', params),
  search: (params: { query: any }) =>
    ipcRenderer.invoke('kg:entity:search', params),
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
  getBatch: (params: { ids: string[] }) =>
    ipcRenderer.invoke('kg:entity:getBatch', params),
};

const relationAPI = {
  create: (params: {
    from: string;
    to: string;
    type: string;
    properties?: any;
  }) =>
    ipcRenderer.invoke('kg:relation:create', {
      from_entity_id: params.from,
      to_entity_id: params.to,
      relation_type: params.type,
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
  network: (entityId: string, degrees?: number, relationTypes?: string[]) =>
    ipcRenderer.invoke('kg:relation:network', {
      entity_id: entityId,
      depth: degrees,
      relation_types: relationTypes,
    }),
  query: (params: {
    from_entity_id?: string | string[];
    to_entity_id?: string | string[];
    relation_type?: string;
    limit?: number;
    offset?: number;
  }) => ipcRenderer.invoke('kg:relation:query', params),
};

// Semantic search options interface for type safety
// Uses snake_case to match backend schema (searchSemanticSchema)
interface SemanticSearchIPCOptions {
  entity_types?: string[];
  limit?: number;
  threshold?: number;
  use_embeddings?: boolean;
  include_relations?: boolean;
}

const searchAPI = {
  semantic: (query: string, options?: SemanticSearchIPCOptions) =>
    ipcRenderer.invoke('kg:search:semantic', { query, ...options }),
  byEmail: (email: string) =>
    ipcRenderer.invoke('kg:search:byEmail', { email }),
  byPhone: (phone: string) =>
    ipcRenderer.invoke('kg:search:byPhone', { phone }),
  duplicates: (entityId: string) =>
    ipcRenderer.invoke('kg:search:duplicates', { entity_id: entityId }),
  fullText: (query: string, entityTypes?: string[]) =>
    ipcRenderer.invoke('kg:search:fullText', {
      query,
      entity_types: entityTypes,
    }),
  companyDashboard: (params?: {
    search?: string;
    industry?: string;
    limit?: number;
    offset?: number;
    orderBy?: string;
    orderDirection?: string;
  }) =>
    ipcRenderer.invoke(
      'kg:search:companyDashboard',
      params
        ? {
            search: params.search,
            industry: params.industry,
            limit: params.limit,
            offset: params.offset,
            order_by: params.orderBy,
            order_direction: params.orderDirection,
          }
        : {}
    ),
  // Story 3-5: Find path between two entities in Knowledge Graph
  findPath: (fromEntityId: string, toEntityId: string, maxDepth?: number) =>
    ipcRenderer.invoke('kg:search:findPath', {
      from_entity_id: fromEntityId,
      to_entity_id: toEntityId,
      max_depth: maxDepth ?? 3,
    }),
  // Story 3-7: Find all paths between two entities (alternate paths)
  findAllPaths: (
    fromEntityId: string,
    toEntityId: string,
    maxDepth?: number,
    maxPaths?: number
  ) =>
    ipcRenderer.invoke('kg:search:findAllPaths', {
      from_entity_id: fromEntityId,
      to_entity_id: toEntityId,
      max_depth: maxDepth ?? 6,
      max_paths: maxPaths ?? 5,
    }),
  // Story 3-6: Get connection degree counts (1st, 2nd, 3rd degree)
  getConnectionDegrees: (entityId: string) =>
    ipcRenderer.invoke('kg:search:getConnectionDegrees', {
      entity_id: entityId,
    }),
  // Story 3-6: Get connections at specific degree with via info
  getConnectionsByDegree: (
    entityId: string,
    degree: 2 | 3,
    options?: { limit?: number; offset?: number }
  ) =>
    ipcRenderer.invoke('kg:search:getConnectionsByDegree', {
      entity_id: entityId,
      degree,
      limit: options?.limit ?? 20,
      offset: options?.offset ?? 0,
    }),
};

const workflowAPI = {
  createContact: (params: { data: any }) =>
    ipcRenderer.invoke('kg:workflow:createContact', {
      contact_data: params.data,
    }),
  updateContact: (params: {
    contactId: string;
    contact_data?: Record<string, any>;
    add_emails?: Array<{
      address: string;
      type?: string;
      is_primary?: boolean;
    }>;
    remove_emails?: string[];
    update_emails?: Array<{
      id: string;
      address?: string;
      is_primary?: boolean;
      type?: string;
    }>;
    add_phones?: Array<{ number: string; type?: string; is_primary?: boolean }>;
    remove_phones?: string[];
    update_phones?: Array<{
      id: string;
      number?: string;
      is_primary?: boolean;
      type?: string;
    }>;
    user_id?: string;
  }) =>
    ipcRenderer.invoke('kg:workflow:updateContact', {
      contact_id: params.contactId,
      contact_data: params.contact_data,
      add_emails: params.add_emails,
      remove_emails: params.remove_emails,
      update_emails: params.update_emails,
      add_phones: params.add_phones,
      remove_phones: params.remove_phones,
      update_phones: params.update_phones,
      user_id: params.user_id,
    }),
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
    ipcRenderer.invoke('kg:intelligence:enrichEntity', {
      entity_id: entityId,
      options,
    }),
  extractEntities: (text: string, options?: any) =>
    ipcRenderer.invoke('kg:intelligence:extractEntities', { text, options }),
  generateEmbedding: (text: string) =>
    ipcRenderer.invoke('kg:intelligence:generateEmbedding', { text }),

  // Extraction queue operations
  extractionQueueStatus: () =>
    ipcRenderer.invoke('kg:intelligence:extraction:status'),
  extractionEnqueue: (params: {
    text: string;
    entity_types?: string[];
    context?: string;
    priority?: number;
  }) => ipcRenderer.invoke('kg:intelligence:extraction:enqueue', params),
  extractionCancel: (params: { request_id: string }) =>
    ipcRenderer.invoke('kg:intelligence:extraction:cancel', params),
  extractionResult: (params: { request_id: string }) =>
    ipcRenderer.invoke('kg:intelligence:extraction:result', params),

  // Embedding queue operations
  embeddingQueueStatus: () =>
    ipcRenderer.invoke('kg:intelligence:embedding:status'),
  embeddingEnqueue: (params: { entity_id: string; priority?: number }) =>
    ipcRenderer.invoke('kg:intelligence:embedding:enqueue', params),
  embeddingCancel: (params: { request_id: string }) =>
    ipcRenderer.invoke('kg:intelligence:embedding:cancel', params),
  embeddingResult: (params: { request_id: string }) =>
    ipcRenderer.invoke('kg:intelligence:embedding:result', params),
  getAIStatus: () => ipcRenderer.invoke('kg:intelligence:ai:status'),
  nlQuery: (query: string) =>
    ipcRenderer.invoke('kg:intelligence:nlQuery', { query }),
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
  getOnboarding: () => ipcRenderer.invoke('kg:user:getOnboarding'),
  updateOnboarding: (step: number, completed: boolean) =>
    ipcRenderer.invoke('kg:user:updateOnboarding', { step, completed }),
};

// Duplicate detection API (Feature: 002-dedup-merge-optimization)
const duplicateAPI = {
  findAll: (params?: {
    entityType?: 'Contact' | 'Company';
    similarityThreshold?: number;
  }) => {
    // Zod schema will apply defaults for missing fields in options
    const payload = {
      entity_type: params?.entityType ?? 'Contact',
      options:
        params?.similarityThreshold !== undefined
          ? { threshold: params.similarityThreshold }
          : undefined,
    } as FindAllDuplicatesRequest;

    return ipcRenderer.invoke('duplicate:find-all', payload);
  },
  findForEntity: (
    entityId: string,
    params?: { similarityThreshold?: number }
  ) =>
    ipcRenderer.invoke('duplicate:find-for-entity', {
      entity_id: entityId,
      options: params?.similarityThreshold
        ? {
            threshold: params.similarityThreshold,
          }
        : undefined,
    }),
  getGroups: (params?: {
    filters?: {
      status?: 'pending' | 'reviewed' | 'dismissed';
      entity_type?: 'Contact' | 'Company';
      confidence_min?: number;
      confidence_max?: number;
      batch_id?: string;
    };
    pagination?: {
      limit?: number;
      offset?: number;
    };
    include_members?: boolean;
  }) => ipcRenderer.invoke('duplicate:get-groups', params || {}),
  getGroup: (groupId: string) =>
    ipcRenderer.invoke('duplicate:get-group', { group_id: groupId }),
  createBatch: (params: { groupIds: string[]; batchName?: string }) =>
    ipcRenderer.invoke('duplicate:create-batch', {
      group_ids: params.groupIds,
      batch_name: params.batchName,
    }),
  getBatchQueue: (batchId: string) =>
    ipcRenderer.invoke('duplicate:get-batch-queue', { batch_id: batchId }),
  markReviewed: (groupId: string, action: 'merge' | 'keep-separate') =>
    ipcRenderer.invoke('duplicate:mark-reviewed', {
      group_id: groupId,
      decision: action === 'merge' ? 'merge' : 'skip',
    }),
  dismiss: (groupId: string) =>
    ipcRenderer.invoke('duplicate:dismiss', { group_id: groupId }),
};

// Merge operations API (Feature: 002-dedup-merge-optimization)
const mergeAPI = {
  preview: (params: {
    primaryEntityId: string;
    duplicateEntityIds: string[];
    fieldSelections?: Record<string, string>;
  }) =>
    ipcRenderer.invoke('merge:preview', {
      source_entity_ids: [params.primaryEntityId, ...params.duplicateEntityIds],
      field_selections: params.fieldSelections || {},
    }),
  execute: (params: {
    primaryEntityId: string;
    duplicateEntityIds: string[];
    fieldSelections: Record<string, string>;
    createSnapshot?: boolean;
  }) =>
    ipcRenderer.invoke('merge:execute', {
      source_entity_ids: [params.primaryEntityId, ...params.duplicateEntityIds],
      field_selections: params.fieldSelections,
    }),
  validate: (params: {
    primaryEntityId: string;
    duplicateEntityIds: string[];
    fieldSelections: Record<string, string>;
  }) =>
    ipcRenderer.invoke('merge:validate', {
      source_entity_ids: [params.primaryEntityId, ...params.duplicateEntityIds],
      field_selections: params.fieldSelections,
    }),
  undo: (mergeId: string) =>
    ipcRenderer.invoke('merge:undo', { merge_history_id: mergeId }),
  canUndo: (mergeId: string) =>
    ipcRenderer.invoke('merge:can-undo', { merge_history_id: mergeId }),
  getHistory: (params?: {
    entityId?: string;
    limit?: number;
    offset?: number;
  }) =>
    ipcRenderer.invoke('merge:get-history', {
      entity_id: params?.entityId,
      ...(params?.limit !== undefined && { limit: params.limit }),
      ...(params?.offset !== undefined && { offset: params.offset }),
    }),
  getRecent: (limit?: number) =>
    ipcRenderer.invoke('merge:get-recent', { limit: limit || 10 }),
  createSnapshot: (params: {
    entityId: string;
    metadata?: Record<string, any>;
  }) =>
    ipcRenderer.invoke('merge:create-snapshot', {
      entity_id: params.entityId,
      ...(params.metadata && { metadata: params.metadata }),
    }),
  getSnapshots: (entityId: string) =>
    ipcRenderer.invoke('merge:get-snapshots', { entity_id: entityId }),
  restoreFromSnapshot: (snapshotId: string) =>
    ipcRenderer.invoke('merge:restore-from-snapshot', {
      snapshot_id: snapshotId,
    }),

  // Feature: 004-merge-field-selection - N-way merge with field selections
  getCandidates: (groupId: string) =>
    ipcRenderer.invoke('merge:get-candidates', { duplicate_group_id: groupId }),
  executeWithSelections: (request: {
    duplicate_group_id: string;
    representative_entity_id: string;
    duplicate_entity_ids: string[];
    field_selections: {
      first_name: string | null;
      last_name: string | null;
      company_id: string | null;
      selected_email_ids: string[];
      selected_phone_ids: string[];
      selected_meeting_ids: string[];
    };
  }) => ipcRenderer.invoke('merge:execute-with-selections', request),
  previewWithSelections: (request: {
    duplicate_group_id: string;
    field_selections: {
      first_name: string | null;
      last_name: string | null;
      company_id: string | null;
      selected_email_ids: string[];
      selected_phone_ids: string[];
      selected_meeting_ids: string[];
    };
  }) => ipcRenderer.invoke('merge:preview-with-selections', request),
  validateSelections: (selections: {
    first_name: string | null;
    last_name: string | null;
    company_id: string | null;
    selected_email_ids: string[];
    selected_phone_ids: string[];
    selected_meeting_ids: string[];
  }) =>
    ipcRenderer.invoke('merge:validate-selections', {
      field_selections: selections,
    }),
};

// Contact detail API (Feature: 006-contact-details-page)
const contactDetailAPI = {
  getDetail: (params: {
    id: string;
    includeEmployment?: boolean;
    includeNotes?: boolean;
    includeLastInteraction?: boolean; // Story 3-4
  }) => ipcRenderer.invoke('contact:getDetail', params),
  updateTags: (params: {
    contactId: string;
    tags: string[];
    operation?: 'set' | 'add' | 'remove';
  }) => ipcRenderer.invoke('contact:updateTags', params),
  getAvailableTags: (params?: { search?: string; limit?: number }) =>
    ipcRenderer.invoke('contact:getAvailableTags', params || {}),
  // Story 1.8: Update employment relationship dates and job title
  updateEmployment: (params: {
    contactId: string;
    relationId: string;
    jobTitle?: string;
    startDate?: string;
    endDate?: string;
    isCurrent?: boolean;
  }) => ipcRenderer.invoke('contact:updateEmployment', params),
  // Story 3-4, Task 4: Batch fetch last interactions for contact list
  batchLastInteractions: (params: { contactIds: string[] }) =>
    ipcRenderer.invoke('contact:batchLastInteractions', params),
  // Change company — closes previous employment via ContactRelationService
  changeCompany: (params: {
    contactId: string;
    companyId?: string;
    companyName?: string;
    jobTitle?: string;
  }) => ipcRenderer.invoke('contact:changeCompany', params),
  // Story 1.13: Bulk operations on contacts
  bulkDelete: (params: { contactIds: string[] }) =>
    ipcRenderer.invoke('contact:bulkDelete', params),
  bulkUpdateTags: (params: {
    contactIds: string[];
    tags: string[];
    operation: 'add' | 'remove' | 'set';
  }) => ipcRenderer.invoke('contact:bulkUpdateTags', params),
  bulkExport: (params: {
    contactIds: string[];
    format?: 'csv' | 'json' | 'vcard';
  }) => ipcRenderer.invoke('contact:bulkExport', params),
  bulkRestore: (params: { snapshots: Array<{ id: string; data: any }> }) =>
    ipcRenderer.invoke('contact:bulkRestore', params),
};

// Version check API
const versionAPI = {
  check: () => ipcRenderer.invoke('version:check'),
  getInfo: () => ipcRenderer.invoke('version:getInfo'),
  download: () => ipcRenderer.invoke('version:download'),
  install: () => ipcRenderer.invoke('version:install'),
  openReleases: () => ipcRenderer.invoke('version:openReleases'),
};

// Navigation tracking API (Story 3.8)
const navigationAPI = {
  trackVisit: (params: {
    entityId: string;
    entityType: 'Contact' | 'Company';
    entityName?: string;
  }) => ipcRenderer.invoke('navigation:trackVisit', params),
  getRecent: (params?: {
    limit?: number;
    entityType?: 'Contact' | 'Company';
  }) => ipcRenderer.invoke('navigation:getRecent', params || {}),
  getFrequent: (params?: {
    limit?: number;
    entityType?: 'Contact' | 'Company';
  }) => ipcRenderer.invoke('navigation:getFrequent', params || {}),
  clearHistory: () => ipcRenderer.invoke('navigation:clearHistory', {}),
  removeEntry: (params: { entityId: string }) =>
    ipcRenderer.invoke('navigation:removeEntry', params),
};

// Path Bookmark API (Story 3.9)
const bookmarkAPI = {
  savePath: (params: { path: string[]; name?: string; notes?: string }) =>
    ipcRenderer.invoke('bookmark:savePath', params),
  getPaths: () => ipcRenderer.invoke('bookmark:getPaths', {}),
  getPath: (params: { pathId: string }) =>
    ipcRenderer.invoke('bookmark:getPath', params),
  deletePath: (params: { pathId: string }) =>
    ipcRenderer.invoke('bookmark:deletePath', params),
  validatePath: (params: { pathId: string }) =>
    ipcRenderer.invoke('bookmark:validatePath', params),
  updatePath: (params: { pathId: string; name?: string; notes?: string }) =>
    ipcRenderer.invoke('bookmark:updatePath', params),
};

// Gmail scan API (Story 5.2: Discover Contacts from Gmail)
const gmailScanAPI = {
  start: (params?: { incremental?: boolean; max_emails?: number }) =>
    ipcRenderer.invoke('gmail:scan:start', params || {}),
  getProgress: () => ipcRenderer.invoke('gmail:scan:progress', {}),
  cancel: () => ipcRenderer.invoke('gmail:scan:cancel', {}),
  getStatus: () => ipcRenderer.invoke('gmail:scan:status', {}),
  createSuggestions: () =>
    ipcRenderer.invoke('gmail:scan:createSuggestions', {}),
  getContactSuggestions: (params?: { limit?: number; offset?: number }) =>
    ipcRenderer.invoke('gmail:getContactSuggestions', params || {}),
  rejectSuggestion: (params: { suggestionId: string; reason?: string }) =>
    ipcRenderer.invoke('gmail:rejectSuggestion', params),
  onProgress: (callback: (progress: any) => void) => {
    const listener = (_: IpcRendererEvent, arg: any) => callback(arg);

    let channelListeners = listenerRegistry.get('gmail:scan:progress');
    if (!channelListeners) {
      channelListeners = new Map();
      listenerRegistry.set('gmail:scan:progress', channelListeners);
    }
    channelListeners.set(callback, listener);

    ipcRenderer.on('gmail:scan:progress', listener);
    return () => {
      ipcRenderer.removeListener('gmail:scan:progress', listener);
      channelListeners!.delete(callback);
      if (channelListeners!.size === 0) {
        listenerRegistry.delete('gmail:scan:progress');
      }
    };
  },
};

// Mac Contacts Change Detection API (Epic 9)
const macContactsAPI = {
  detectChanges: () => ipcRenderer.invoke('macContacts:detectChanges', {}),
  getDetectedChanges: () =>
    ipcRenderer.invoke('macContacts:getDetectedChanges', {}),
  acceptChange: (params: { changeId: string }) =>
    ipcRenderer.invoke('macContacts:acceptChange', params),
  ignoreChange: (params: { changeId: string }) =>
    ipcRenderer.invoke('macContacts:ignoreChange', params),
  acceptAllChanges: (params: { contactId: string }) =>
    ipcRenderer.invoke('macContacts:acceptAllChanges', params),
  getChangeStats: () => ipcRenderer.invoke('macContacts:getChangeStats', {}),
};

// Activity Registry API (Story 15.1)
const activityAPI = {
  getActive: () => ipcRenderer.invoke('activity:getActive', {}),
  getRecent: (params?: { limit?: number }) =>
    ipcRenderer.invoke('activity:getRecent', params || {}),
  cancel: (params: { activityId: string }) =>
    ipcRenderer.invoke('activity:cancel', { activity_id: params.activityId }),
  retry: (params: { activityId: string }) =>
    ipcRenderer.invoke('activity:retry', { activity_id: params.activityId }),
  onProgress: (callback: (event: any) => void) => {
    const listener = (_: IpcRendererEvent, arg: any) => callback(arg);

    let channelListeners = listenerRegistry.get('activity:progress');
    if (!channelListeners) {
      channelListeners = new Map();
      listenerRegistry.set('activity:progress', channelListeners);
    }
    channelListeners.set(callback, listener);

    ipcRenderer.on('activity:progress', listener);
    return () => {
      ipcRenderer.removeListener('activity:progress', listener);
      channelListeners!.delete(callback);
      if (channelListeners!.size === 0) {
        listenerRegistry.delete('activity:progress');
      }
    };
  },
};

// Simplified event validation without dictionary or array methods
// Security validation functions are imported from ../preload/security
// This ensures a single source of truth for IPC channel whitelists

const systemAPI = {
  isServicesReady: () => ipcRenderer.invoke('kg:system:isReady'),
  system: (action: string, data?: any) =>
    ipcRenderer.invoke('kg:system:operation', { action, data }),
};

/**
 * Secured invoke API with channel whitelist validation
 * Prevents arbitrary IPC channel access from renderer code
 */
const invokeAPI = {
  invoke: (channel: string, params?: any): Promise<any> => {
    if (!isAllowedChannel(channel)) {
      log.error(`Blocked IPC invoke to non-whitelisted channel: ${channel}`);
      return Promise.reject(
        new Error(
          `IPC channel "${channel}" is not allowed. Contact support if this is a legitimate channel.`
        )
      );
    }
    return ipcRenderer.invoke(channel, params);
  },
  query: (operation: string, params?: any): Promise<any> => {
    if (!isAllowedChannel(operation)) {
      log.error(`Blocked IPC query to non-whitelisted channel: ${operation}`);
      return Promise.reject(
        new Error(
          `IPC channel "${operation}" is not allowed. Contact support if this is a legitimate channel.`
        )
      );
    }
    return ipcRenderer.invoke(operation, params);
  },
};

const listenerRegistry = new Map<
  string,
  Map<(arg?: any) => void, (_: IpcRendererEvent, arg: any) => void>
>();

const eventAPI = {
  on: (channel: string, callback: (arg?: any) => void) => {
    if (isValidEventChannel(channel)) {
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
      // Remove all listeners for valid event channels (from single source of truth)
      for (const eventChannel of VALID_EVENT_CHANNELS) {
        ipcRenderer.removeAllListeners(eventChannel);
      }
      listenerRegistry.clear();
    }
  },
};

// Chat API (Story 38-1: Extraction Engine + Fast Confirmation, Story 38-2: Batch, Story 38-3: Enrichment + Session, Story 38-4: NL Query)
const chatAPI = {
  extract: (params: { message: string }) =>
    ipcRenderer.invoke('kg:chat:extract', params),
  query: (params: { message: string; session_id?: string }) =>
    ipcRenderer.invoke('kg:chat:query', params),
  confirmSuggestion: (params: {
    suggestion_id: string;
    action: 'confirm' | 'dismiss';
  }) => ipcRenderer.invoke('kg:chat:confirm-suggestion', params),
  confirmBatch: (params: {
    items: Array<{
      suggestion_id: string;
      action: 'confirm' | 'dismiss';
    }>;
    tags?: Array<{
      name: string;
      action: 'apply-existing' | 'create-new' | 'dismiss';
      existing_entity_id?: string;
    }>;
    create_event_note?: boolean;
    event_title?: string;
    event_date?: string;
    contacts?: Array<{ name: string; entity_id: string }>;
  }) => ipcRenderer.invoke('kg:chat:confirm-batch', params),
  enrich: (params: {
    message: string;
    target_entity_id: string;
    session_id: string;
  }) => ipcRenderer.invoke('kg:chat:enrich', params),
  confirmEnrichment: (params: {
    enrichment_id: string;
    target_entity_id: string;
    action: 'confirm' | 'dismiss';
    session_id?: string;
  }) => ipcRenderer.invoke('kg:chat:confirm-enrichment', params),
  session: {
    saveMessage: (params: {
      session_id: string;
      message: {
        id: string;
        type:
          | 'user'
          | 'assistant'
          | 'preview-card'
          | 'batch-preview-card'
          | 'enrichment-preview-card';
        content: string;
        created_at?: string;
        // P-21: persist entity ids referenced by preview/batch/enrichment
        // cards so the renderer can rebuild pronoun-resolution context
        // on session restore.
        confirmed_entity_ids?: string[];
      };
    }) => ipcRenderer.invoke('kg:chat:session:save-message', params),
    loadHistory: (params: { session_id: string }) =>
      ipcRenderer.invoke('kg:chat:session:load-history', params),
    // P-35: most recent session id for the current user, or null if
    // this is a first-run / fresh-install scenario.
    latest: () => ipcRenderer.invoke('kg:chat:session:latest', {}),
  },
};

// Knowledge Graph API for PersonalFlow CRM - TRUE KG-first architecture
//
// Dev troubleshooting (issue #242): if `globalThis.kg.chat` (or any
// other sub-API) is missing in the renderer, the symptom is almost
// always a stale preload build, not a wiring bug. Fully quit Electron
// and reset the bundle:
//
//   pkill -f "Electron.app.*PersonalFlow" && \
//     rm -rf dist-electron/preload && \
//     APP_DATA_DIR="$HOME/Library/Application Support/PersonalFlow-epic38" \
//       npm run dev
//
// Verify in DevTools: `Object.keys(globalThis.kg).sort()` should list
// every sub-API below. See docs/05-implementation/ai-chat-entry-points.md
// for the full troubleshooting recipe.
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
  duplicate: duplicateAPI, // Feature: 002-dedup-merge-optimization
  merge: mergeAPI, // Feature: 002-dedup-merge-optimization
  contact: contactDetailAPI, // Feature: 006-contact-details-page
  navigation: navigationAPI, // Story 3.8: Recent and Frequent Navigation
  bookmark: bookmarkAPI, // Story 3.9: Save Relationship Paths
  gmailScan: gmailScanAPI, // Story 5.2: Discover Contacts from Gmail
  macContacts: macContactsAPI, // Epic 9: Mac Contacts Change Detection
  activity: activityAPI, // Story 15.1: Activity Registry
  chat: chatAPI, // Story 38-1: Chat Extraction + Confirmation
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
