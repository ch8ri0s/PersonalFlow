/**
 * TypeScript definitions for service-related types
 */
import type { Database as SqliteDatabase } from 'better-sqlite3';
import { User, Contact, Organization, Settings, EnhancementResult, Relationship } from './database';

// Generic service result type
export interface ServiceResult<T> {
  success: boolean;
  data?: T;
  message?: string;
  error?: string;
  code?: number;
}

// Base service interface
export interface BaseService {
  initialize(): Promise<boolean | void>;
  shutdown(): Promise<void>;
}

// Database service constructor interface
export interface DatabaseServiceConstructor {
  getInstance(): Promise<DatabaseService>;
}

// Database service types
export interface DatabaseService extends BaseService {
  initialize(): Promise<void>;
  shutdown(): Promise<void>;
  isConnected(): boolean;
  dbGet(sql: string, params?: any[]): Promise<any>;
  dbAll(sql: string, params?: any[]): Promise<any[]>;
  dbRun(sql: string, params?: any[]): Promise<{ changes: number; lastID: number }>;
  dbExec(sql: string): Promise<void>;
  beginTransaction(): Promise<void>;
  commitTransaction(): Promise<void>;
  rollbackTransaction(): Promise<void>;
  backup(targetPath: string): Promise<void>;
  restore(sourcePath: string): Promise<void>;
  vacuum(): Promise<void>;
  getTableInfo(tableName: string): Promise<any[]>;
  getTableNames(): Promise<string[]>;
  getIndexes(tableName: string): Promise<any[]>;
  createIndex(tableName: string, columnName: string, unique?: boolean): Promise<void>;
  dropIndex(indexName: string): Promise<void>;
  getVersion(): Promise<string>;
  migrate(targetVersion?: string): Promise<void>;
}

// User service types
export interface UserService extends BaseService {
  getCurrentUser(): Promise<User | null>;
  getById(id: string): Promise<User | null>;
  create(userData: Partial<User>): Promise<ServiceResult<User>>;
  update(id: string, userData: Partial<User>): Promise<ServiceResult<User>>;
  delete(id: string): Promise<ServiceResult<boolean>>;
  getOnboardingStatus(): Promise<{ completed: boolean; step: number }>;
  updateOnboardingStatus(step: number, completed: boolean): Promise<User>;
  updateProfile(profileData: Partial<User>): Promise<User>;
  setProfilePicture(imagePath: string): Promise<{ path: string }>;
}

export interface ContactFilter {
  user_id?: string;
  org_id?: string;
  search?: string;
  sort?: string;
  order?: 'ASC' | 'DESC';
  limit?: number;
  offset?: number;
}

// Contact service types
export interface ContactService extends BaseService {
  initialize(): Promise<void>;
  shutdown(): Promise<void>;
  create(data?: Partial<Contact>): Promise<ServiceResult<Contact>>;
  getById(id: string): Promise<Contact | null>;
  getAll(filters?: ContactFilter): Promise<Contact[]>;
  getByUser(userId: string): Promise<Contact[]>;
  getByOrg(orgId: string): Promise<Contact[]>;
  search(query: string): Promise<Contact[]>;
  update(id: string, updates: Partial<Contact>): Promise<ServiceResult<Contact>>;
  delete(id: string): Promise<ServiceResult<boolean>>;
  addTag(contactId: string, tagName: string): Promise<ServiceResult<boolean>>;
  removeTag(contactId: string, tagName: string): Promise<ServiceResult<boolean>>;
  getTags(contactId: string): Promise<string[]>;
  updateTags(contactId: string, tags: string[]): Promise<ServiceResult<boolean>>;
  getContactTags(contactId: string): Promise<string[]>;
  updateLastContacted(contactId: string, date?: string): Promise<ServiceResult<boolean>>;
  // Compatibility methods
  createContact(data?: Partial<Contact>): Promise<Contact | null>;
  getContactById(id: string): Promise<Contact | null>;
  getContacts(filters?: ContactFilter): Promise<{ success: boolean; contacts: Contact[] }>;
  getContactsByUser(userId: string): Promise<Contact[]>;
  getContactsByOrg(orgId: string): Promise<Contact[]>;
  updateContact(id: string, data: Partial<Contact>): Promise<Contact | null>;
  deleteContact(id: string): Promise<boolean>;
  searchContacts(query: string): Promise<Contact[]>;
  // Export methods
  exportContacts(filePath: string, format: string): Promise<void>;
  exportContactDetails(contactId: string, filePath: string, format: string): Promise<void>;
}

// Organization service types
export interface OrganizationService extends BaseService {
  getAll(): Promise<Organization[]>;
  getById(id: string): Promise<Organization | null>;
  getByUser(userId: string): Promise<Organization[]>;
  create(orgData: Partial<Organization>): Promise<ServiceResult<Organization>>;
  update(
    id: string,
    orgData: Partial<Organization>
  ): Promise<ServiceResult<Organization>>;
  delete(id: string): Promise<ServiceResult<boolean>>;
  search(query: string): Promise<Organization[]>;
}

// Settings service types
export interface SettingsService extends BaseService {
  getAll(): Promise<Record<string, any>>;
  get(key: string): Promise<any>;
  set(key: string, value: any, encrypt?: boolean): Promise<boolean>;
  delete(key: string): Promise<boolean>;
}

// AI service types
export interface AIService extends BaseService {
  enhanceContact(contact: Contact): Promise<{
    contact: Contact;
    changes: EnhancementResult[];
    relationships: Relationship[];
    rawOutput: string;
  }>;
  clearModelCache(): Promise<void>;
  initialize(): Promise<void>;
  shutdown(): Promise<void>;
}

// Sync service types
export interface SyncService extends BaseService {
  syncStatus: 'idle' | 'syncing' | 'error';
  lastSyncTime: number | null;
  syncNow(): Promise<ServiceResult<boolean>>;
  enableAutoSync(interval: number): void;
  disableAutoSync(): void;
}

export interface TransformersService {
  initialized: boolean;
  modelId: string;
  initialize(): Promise<void>;
  generateText(prompt: string, options?: any): Promise<string>;
  clearCache(): Promise<boolean>;
  ensureModelLoaded(): Promise<void>;
}

// LinkedIn service types
export interface LinkedInService extends BaseService {
  enrichContact(
    contactId: string,
    linkedInUrl: string
  ): Promise<ServiceResult<{
    data: Partial<Contact>;
    changes: EnhancementResult[];
  }>>;
}

export interface Services {
  settingsService?: SettingsService;
  databaseService?: DatabaseService;
  userService?: UserService;
  contactService?: ContactService;
  organizationService?: OrganizationService;
  aiService?: AIService;
  transformersService?: TransformersService;
  linkedInService?: LinkedInService;
}
