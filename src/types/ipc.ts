// SPDX-License-Identifier: EUPL-1.2
/**
 * TypeScript definitions for IPC-related types
 * This file defines the contract between the main and renderer processes.
 */

import { Contact, Note, Organization, Settings, User } from './database';
import { ServiceResult } from './services';

// Unified Knowledge Graph Types
export type EntityType =
  | 'contact'
  | 'company'
  | 'interaction'
  | 'entity'
  | 'observation'
  | 'relation';
export type QueryOperation =
  | 'get'
  | 'list'
  | 'create'
  | 'update'
  | 'delete'
  | 'search'
  | 'companyConfirmation';

export interface UnifiedQuery {
  entityType: EntityType;
  operation: QueryOperation;
  id?: string;
  filters?: Record<string, any>;
  relations?: string[];
  data?: any;
  searchTerm?: string;
  sort?: Array<{ field: string; direction: 'asc' | 'desc' }>;
  limit?: number;
  offset?: number;
}

export interface QueryResult<T = any> {
  success: boolean;
  data: T;
  error?: string;
  meta?: {
    total?: number;
    count?: number;
    page?: number;
  };
}

/**
 * Defines the mapping between IPC channel names and their expected command
 * signatures. This is used for invoke/handle style communication where the
 * renderer process "invokes" a channel and the main process "handles" it.
 * This provides strong typing for all IPC calls.
 */
export interface IpcCommands {
  // Unified Knowledge Graph - Primary Interface
  'kg:query': (query: UnifiedQuery) => Promise<QueryResult<any>>;
  'kg:subscribe': (params: {
    entityType: EntityType;
    subscriberId: string;
  }) => Promise<{ success: boolean; error?: string }>;
  'kg:unsubscribe': (params: {
    entityType: EntityType;
    subscriberId: string;
  }) => Promise<{ success: boolean; error?: string }>;

  // Contact (Legacy - being phased out)
  'contact:getAll': () => Promise<Contact[]>;
  'contact:getById': (id: string) => Promise<Contact | null>;
  'contact:create': (
    contactData: Partial<Contact>
  ) => Promise<ServiceResult<Contact>>;
  'contact:update': (
    id: string,
    contactData: Partial<Contact>
  ) => Promise<ServiceResult<Contact>>;
  'contact:delete': (id: string) => Promise<ServiceResult<boolean>>;
  'contact:search': (query: string) => Promise<Contact[]>;
  'contact:import': (
    records: any[],
    mapping: Record<string, string>
  ) => Promise<ServiceResult<{ successCount: number; errorCount: number }>>;
  'contact:addTag': (
    contactId: string,
    tagName: string
  ) => Promise<ServiceResult<boolean>>;
  'contact:removeTag': (
    contactId: string,
    tagName: string
  ) => Promise<ServiceResult<boolean>>;

  // Note
  'note:getByContactId': (contactId: string) => Promise<Note[]>;
  'note:save': (note: Partial<Note>) => Promise<ServiceResult<Note>>;
  'note:delete': (noteId: string) => Promise<ServiceResult<boolean>>;

  // Organization
  'organization:getAll': () => Promise<Organization[]>;
  'organization:getById': (id: string) => Promise<Organization | null>;
  'organization:create': (
    orgData: Partial<Organization>
  ) => Promise<ServiceResult<Organization>>;
  'organization:update': (
    id: string,
    orgData: Partial<Organization>
  ) => Promise<ServiceResult<Organization>>;
  'organization:delete': (id: string) => Promise<ServiceResult<boolean>>;

  // AI
  'ai:generateOutreach': (
    contactId: string,
    purpose: string
  ) => Promise<string>;
  'ai:summarizeNotes': (contactId: string) => Promise<string>;
  'ai:getModels': () => Promise<any[]>;
  'ai:changeModel': (modelId: string) => Promise<boolean>;
  'ai:clearCache': () => Promise<boolean>;

  // Settings - Simple App Configuration (Separate from KG)
  'settings:get': () => Promise<Settings>;
  'settings:save': (settings: Settings) => Promise<boolean>;
  'settings:update': (settings: Partial<Settings>) => Promise<boolean>;

  // Sync
  'sync:start': () => Promise<ServiceResult<boolean>>;
  'sync:getStatus': () => Promise<any>;

  // User
  'user:getCurrent': () => Promise<User | null>;
  'user:updateProfile': (profileData: Partial<User>) => Promise<boolean>;
  'user:getOnboarding': () => Promise<{ step: string; completed: boolean }>;
  'user:updateOnboarding': (
    step: string,
    completed: boolean
  ) => Promise<boolean>;
  'user:setProfilePicture': (
    filePath: string
  ) => Promise<ServiceResult<{ path: string }>>;

  // Migration
  'migration:run': () => Promise<boolean>;
  'migration:revert': () => Promise<boolean>;
  'migration:create': (name: string) => Promise<string>;
  'migration:getPending': () => Promise<string[]>;
  'migration:getExecuted': () => Promise<string[]>;

  // LinkedIn
  'linkedin:getCredentialStatus': () => Promise<any>;
  'linkedin:saveCredentials': (credentials: any) => Promise<any>;
  'linkedin:clearCredentials': () => Promise<any>;
  'linkedin:testLogin': () => Promise<any>;
  'linkedin:scrapeProfile': (query: string, options?: any) => Promise<any>;
  'linkedin:enhanceContact': (contactData: any) => Promise<any>;

  // Analytics
  'analytics:enable': (
    apiKey?: string,
    host?: string
  ) => Promise<ServiceResult<boolean>>;
  'analytics:disable': () => Promise<ServiceResult<boolean>>;
  'analytics:track': (
    event: string,
    properties?: Record<string, any>
  ) => Promise<void>;

  // Gmail
  'gmail:startOAuth': () => Promise<any>;
  'gmail:disconnect': () => Promise<any>;
  'gmail:getStatus': () => Promise<any>;
  'gmail:sync': () => Promise<ServiceResult<boolean>>;

  // System
  'system:isServicesReady': () => Promise<boolean>;
  'system:resetDatabase': () => Promise<void>;
  'system:getAppVersion': () => Promise<string>;
  'system:getAppInfo': () => Promise<{
    version: string;
    isDev: boolean;
    platform: string;
    electronVersion: string;
    nodeVersion: string;
  }>;
  'system:openExternal': (url: string) => Promise<void>;
  'system:isDev': () => Promise<boolean>;

  // Updates
  'check-for-updates': () => Promise<any>;
  'install-update': () => Promise<void>;

  // Logging
  log: (
    level: string,
    message: string,
    data?: Record<string, any>
  ) => Promise<void>;

  // Company Intelligence
  'company:enqueueBulkEnrichment': (params: {
    companyIds: string[];
    options?: {
      priority?: number;
      batchSize?: number;
      includeDeduplication?: boolean;
      callbackChannel?: string;
      webhookUrl?: string;
    };
  }) => Promise<ServiceResult<string>>;
  'company:enqueueContactExtraction': (params: {
    contactIds: string[];
    options?: {
      priority?: number;
      batchSize?: number;
      callbackChannel?: string;
      webhookUrl?: string;
    };
  }) => Promise<ServiceResult<string>>;
  'company:enqueueDeduplicationScan': (params: {
    options?: {
      priority?: number;
      confidenceThreshold?: number;
      callbackChannel?: string;
      webhookUrl?: string;
    };
  }) => Promise<ServiceResult<string>>;
  'company:getJobProgress': (params: {
    jobId: string;
  }) => Promise<ServiceResult<Record<string, unknown>>>;
  'company:getActiveJobs': () => Promise<ServiceResult<any[]>>;
  'company:cancelJob': (params: {
    jobId: string;
  }) => Promise<ServiceResult<void>>;
}

/**
 * Defines the valid channel names for IPC commands.
 * This is derived from the keys of the `IpcCommands` interface.
 */
export type IpcChannel = keyof IpcCommands;

/**
 * Defines events that are sent from the main process to the renderer process.
 * This is for one-way communication (e.g., notifications, progress updates).
 */
export interface IpcEvents {
  'init-progress': (data: { percent: number; message: string }) => void;
  'sync-status-change': (status: any) => void;
  'services-ready': () => void;
  'export-complete': (result: {
    success: boolean;
    path?: string;
    error?: string;
  }) => void;
  'import-progress': (progress: {
    processed: number;
    total: number;
    message: string;
  }) => void;
  'enrich-progress': (progress: any) => void;
  'linkedin-2fa-required': () => void;
  'kg:change': (change: {
    entityType: EntityType;
    operation: 'created' | 'updated' | 'deleted';
    entityId: string;
    data?: any;
    timestamp: string;
  }) => void;
  'update-available': (info: any) => void;
  'update-not-available': (info: any) => void;
  'update-downloaded': (info: any) => void;
  'download-progress': (progress: any) => void;
  'company-intelligence-progress': (progress: {
    jobId: string;
    status: string;
    percentage: number;
    total: number;
    processed: number;
    failed: number;
  }) => void;
  'company-intelligence-complete': (result: {
    jobId: string;
    status: string;
    summary: any;
  }) => void;
}
