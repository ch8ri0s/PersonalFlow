/**
 * TypeScript definitions for IPC-related types
 */
import { IpcMainEvent, IpcRendererEvent } from 'electron';
import { ServiceResult } from './services';
import { Contact, Organization, User } from './database';

// API exposed to renderer through contextBridge
export interface ElectronAPI {
  // Contact management
  getContacts: () => Promise<Contact[]>;
  getContactById: (id: string) => Promise<Contact>;
  createContact: (contactData: Partial<Contact>) => Promise<{ success: boolean; data?: Contact }>;
  updateContact: (id: string, contactData: Partial<Contact>) => Promise<{ success: boolean; data?: Contact; error?: string }>;
  deleteContact: (id: string) => Promise<boolean>;
  
  // Notes
  getNotesByContactId: (contactId: string) => Promise<any[]>;
  saveNote: (note: any) => Promise<any>;
  
  // Reminders
  getUpcomingReminders: () => Promise<any[]>;
  getReminderById: (id: string) => Promise<any>;
  getRemindersByContactId: (contactId: string) => Promise<any[]>;
  saveReminder: (reminder: any) => Promise<any>;
  
  // Organizations
  getOrganizations: () => Promise<Organization[]>;
  getOrganizationById: (id: string) => Promise<Organization>;
  createOrganization: (orgData: any) => Promise<any>;
  updateOrganization: (id: string, orgData: any) => Promise<any>;
  deleteOrganization: (id: string) => Promise<boolean>;
  
  // AI features
  generateOutreachTemplate: (contactId: string, purpose: string) => Promise<any>;
  summarizeNotes: (contactId: string) => Promise<string>;
  getAvailableLocalModels: () => Promise<any[]>;
  changeLocalModel: (modelId: string) => Promise<boolean>;
  clearModelCache: () => Promise<boolean>;
  
  // User profile
  getCurrentUser: () => Promise<User>;
  updateUserProfile: (profileData: any) => Promise<boolean>;
  getOnboardingStatus: () => Promise<any>;
  updateOnboardingStatus: (step: string, completed: boolean) => Promise<boolean>;
  
  // Migrations
  runMigrations: () => Promise<boolean>;
  revertLastMigration: () => Promise<boolean>;
  createMigration: (name: string) => Promise<string>;
  getPendingMigrations: () => Promise<string[]>;
  getExecutedMigrations: () => Promise<string[]>;
  
  // Logging
  log: (level: string, message: string) => void;
  
  // Settings
  getSettings: () => Promise<Record<string, any>>;
  saveSettings: (settings: Record<string, any>) => Promise<void>;
  
  // Database
  resetDatabase: () => Promise<void>;
  
  // Sync
  startSync: () => Promise<void>;
  getSyncStatus: () => Promise<any>;
  
  // Event handling
  on: (channel: string, callback: (...args: any[]) => void) => (() => void) | null;
  
  // App info
  appVersion: string;
  isDev: boolean;
}

// Handler function type for IPC operations
export type IPCHandlerFunction = (
  event: IpcMainEvent,
  ...args: any[]
) => Promise<any>;

// IPC Handler definition
export interface IPCHandler {
  name: string;
  handler: IPCHandlerFunction;
}

// IPC Events
export const IPCEvents = {
  // Contact events
  CONTACT_ADD_TAG: 'contact:addTag',
  CONTACT_REMOVE_TAG: 'contact:removeTag',
  CONTACT_GET_TAGS: 'contact:getTags',
  CONTACT_UPDATE_TAGS: 'contact:updateTags',
  CONTACT_UPDATE_LAST_CONTACTED: 'contact:updateLastContacted',
  CONTACT_UPDATE: 'contact:update',
  CONTACT_CREATE: 'contact:create',
  CONTACT_DELETE: 'contact:delete',
  CONTACT_GET_ALL: 'contact:getAll',
  CONTACT_GET_BY_ID: 'contact:getById',
  CONTACT_GET_BY_USER: 'contact:getByUser',
  CONTACT_GET_BY_ORG: 'contact:getByOrg',
  CONTACT_SEARCH: 'contact:search',
  CONTACT_IMPORT: 'contact:import',

  // Organization events
  ORG_CREATE: 'organization:create',
  ORG_UPDATE: 'organization:update',
  ORG_DELETE: 'organization:delete',
  ORG_GET_ALL: 'organization:getAll',
  ORG_GET_BY_ID: 'organization:getById',
  ORG_GET_BY_USER: 'organization:getByUser',
  ORG_SEARCH: 'organization:search',

  // User events
  USER_LOGIN: 'user:login',
  USER_LOGOUT: 'user:logout',
  USER_REGISTER: 'user:register',
  USER_UPDATE: 'user:update',
  USER_DELETE: 'user:delete',
  USER_GET_CURRENT: 'user:getCurrent',
  USER_GET_BY_ID: 'user:getById',

  // System events
  SYSTEM_READY: 'system:ready',
  SYSTEM_ERROR: 'system:error',
  SYSTEM_SHUTDOWN: 'system:shutdown',
  SYSTEM_UPDATE: 'system:update',
  SYSTEM_BACKUP: 'system:backup',
  SYSTEM_RESTORE: 'system:restore',

  // Settings events
  SETTINGS_GET: 'settings:get',
  SETTINGS_SET: 'settings:set',
  SETTINGS_RESET: 'settings:reset',

  // Sync events
  SYNC_START: 'sync:start',
  SYNC_STOP: 'sync:stop',
  SYNC_STATUS: 'sync:status',
  SYNC_ERROR: 'sync:error',

  // Export events
  EXPORT_CONTACTS: 'export:contacts',
  EXPORT_ORGANIZATIONS: 'export:organizations',
  EXPORT_ALL: 'export:all',

  // Import events
  IMPORT_CONTACTS: 'import:contacts',
  IMPORT_ORGANIZATIONS: 'import:organizations',
  IMPORT_ALL: 'import:all',

  // Reminder events
  REMINDER_CREATE: 'reminder:create',
  REMINDER_UPDATE: 'reminder:update',
  REMINDER_DELETE: 'reminder:delete',
  REMINDER_GET_ALL: 'reminder:getAll',
  REMINDER_GET_BY_ID: 'reminder:getById',
  REMINDER_GET_BY_CONTACT: 'reminder:getByContact',

  // Note events
  NOTE_CREATE: 'note:create',
  NOTE_UPDATE: 'note:update',
  NOTE_DELETE: 'note:delete',
  NOTE_GET_ALL: 'note:getAll',
  NOTE_GET_BY_ID: 'note:getById',
  NOTE_GET_BY_CONTACT: 'note:getByContact',

  // Migration events
  MIGRATION_START: 'migration:start',
  MIGRATION_COMPLETE: 'migration:complete',
  MIGRATION_ERROR: 'migration:error',
  MIGRATION_STATUS: 'migration:status',

  // Reporting events
  REPORTING_GET_CONTACT_ACTIVITY: 'reporting:getContactActivity',
  REPORTING_GET_NOTES_ACTIVITY: 'reporting:getNotesActivity',
  REPORTING_GET_REMINDERS_ACTIVITY: 'reporting:getRemindersActivity',
  REPORTING_GET_DASHBOARD_METRICS: 'reporting:getDashboardMetrics'
} as const;

export type IPCEventType = typeof IPCEvents[keyof typeof IPCEvents];

// IPC Request types
export interface ContactRequest {
  id?: string;
  data?: Partial<Contact>;
  user_id?: string;
  query?: string;
}

export interface OrganizationRequest {
  id?: string;
  data?: Partial<Organization>;
  user_id?: string;
  query?: string;
}

export interface UserRequest {
  id?: string;
  data?: Partial<User>;
}

export interface SettingsRequest {
  key?: string;
  value?: any;
  encrypt?: boolean;
}

export interface AIRequest {
  contactId?: string;
  purpose?: string;
  notes?: string;
}

export interface SyncRequest {
  force?: boolean;
  tables?: string[];
}

// IPC Response types
export type ContactResponse = ServiceResult<Contact | Contact[] | boolean>;
export type OrganizationResponse = ServiceResult<
  Organization | Organization[] | boolean
>;
export type UserResponse = ServiceResult<User | boolean>;
export type SettingsResponse = ServiceResult<any>;
export type AIResponse = ServiceResult<string>;
export type SyncResponse = ServiceResult<
  boolean | { status: string; lastSync: number | null }
>;

// API exposed to renderer
export interface RendererAPI {
  // Contact methods
  getContacts(): Promise<Contact[]>;
  getContactById(id: string): Promise<Contact | null>;
  createContact(data: Partial<Contact>): Promise<ContactResponse>;
  updateContact(id: string, contactData: any): Promise<any>;
  deleteContact(id: string): Promise<ContactResponse>;
  searchContacts(query: string): Promise<Contact[]>;

  // Organization methods
  getOrganizations(): Promise<Organization[]>;
  getOrganizationById(id: string): Promise<Organization | null>;
  createOrganization(
    data: Partial<Organization>
  ): Promise<OrganizationResponse>;
  updateOrganization(
    id: string,
    data: Partial<Organization>
  ): Promise<OrganizationResponse>;
  deleteOrganization(id: string): Promise<OrganizationResponse>;
  searchOrganizations(query: string): Promise<Organization[]>;

  // User methods
  getCurrentUser(): Promise<User | null>;
  updateUser(data: Partial<User>): Promise<UserResponse>;

  // Settings methods
  getSettings(): Promise<Record<string, any>>;
  getSetting(key: string): Promise<any>;
  setSetting(key: string, value: any, encrypt?: boolean): Promise<boolean>;
  deleteSetting(key: string): Promise<boolean>;

  // Sync methods
  syncNow(force?: boolean): Promise<SyncResponse>;
  getSyncStatus(): Promise<SyncResponse>;

  // AI methods
  generateOutreachTemplate(contactId: string, purpose: string): Promise<string>;
  summarizeNotes(notes: string): Promise<string>;

  // Error handler
  onError(callback: (error: any) => void): void;
}
