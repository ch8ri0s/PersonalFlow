/**
 * TypeScript definitions for IPC-related types
 */
import { IpcMainEvent, IpcRendererEvent } from 'electron';
import { ServiceResult } from './services';
import { Contact, Organization, User } from './database';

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
export enum IPCEvents {
  // Contact events
  CONTACT_GET_ALL = 'contact:getAll',
  CONTACT_GET_BY_ID = 'contact:getById',
  CONTACT_CREATE = 'contact:create',
  CONTACT_UPDATE = 'contact:update',
  CONTACT_DELETE = 'contact:delete',
  CONTACT_SEARCH = 'contact:search',
  CONTACT_ADD_TAG = 'contact:addTag',
  CONTACT_REMOVE_TAG = 'contact:removeTag',
  CONTACT_GET_TAGS = 'contact:getTags',
  CONTACT_UPDATE_LAST_CONTACTED = 'contact:updateLastContacted',

  // Organization events
  ORG_GET_ALL = 'organization:getAll',
  ORG_GET_BY_ID = 'organization:getById',
  ORG_CREATE = 'organization:create',
  ORG_UPDATE = 'organization:update',
  ORG_DELETE = 'organization:delete',
  ORG_SEARCH = 'organization:search',

  // User events
  USER_GET_CURRENT = 'user:getCurrent',
  USER_UPDATE = 'user:update',

  // Settings events
  SETTINGS_GET_ALL = 'settings:getAll',
  SETTINGS_GET = 'settings:get',
  SETTINGS_SET = 'settings:set',
  SETTINGS_DELETE = 'settings:delete',

  // Sync events
  SYNC_START = 'sync:start',
  SYNC_STATUS = 'sync:status',

  // AI events
  AI_GENERATE_OUTREACH = 'ai:generateOutreach',
  AI_SUMMARIZE_NOTES = 'ai:summarizeNotes',

  // System events
  SYSTEM_NOTIFICATION = 'system:notification',
  ERROR = 'error',
}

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
  updateContact(id: string, data: Partial<Contact>): Promise<ContactResponse>;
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
