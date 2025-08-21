/**
 * TypeScript definitions for IPC-related types
 * This file defines the contract between the main and renderer processes.
 */
import {
  Contact,
  Note,
  Organization,
  Reminder,
  Settings,
  User
} from './database';
import { ServiceResult } from './services';

/**
 * Defines the mapping between IPC channel names and their expected command
 * signatures. This is used for invoke/handle style communication where the
 * renderer process "invokes" a channel and the main process "handles" it.
 * This provides strong typing for all IPC calls.
 */
export interface IpcCommands {
  // Contact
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

  // Reminder
  'reminder:getUpcoming': () => Promise<Reminder[]>;
  'reminder:getById': (id: string) => Promise<Reminder | null>;
  'reminder:getByContactId': (contactId: string) => Promise<Reminder[]>;
  'reminder:save': (
    reminder: Partial<Reminder>
  ) => Promise<ServiceResult<Reminder>>;
  'reminder:delete': (reminderId: string) => Promise<ServiceResult<boolean>>;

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
  'ai:generateOutreach': (contactId: string, purpose: string) => Promise<string>;
  'ai:summarizeNotes': (contactId: string) => Promise<string>;
  'ai:getModels': () => Promise<any[]>;
  'ai:changeModel': (modelId: string) => Promise<boolean>;
  'ai:clearCache': () => Promise<boolean>;

  // Settings
  'settings:get': () => Promise<Settings>;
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
  'system:resetDatabase': () => Promise<void>;
  'system:getAppVersion': () => Promise<string>;
  'system:isDev': () => Promise<boolean>;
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
  'reminder-notification': (reminder: Reminder) => void;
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
}
