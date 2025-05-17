/**
 * TypeScript definitions for service-related types
 */
import type { Database as SqliteDatabase } from 'better-sqlite3';
import { User, Contact, Organization, Settings } from './database';

// Generic service result type
export interface ServiceResult<T> {
  success: boolean;
  data?: T;
  error?: string;
  code?: number;
}

// Base service interface
export interface BaseService {
  initialize(): Promise<boolean | void>;
  shutdown(): Promise<void>;
}

// Database service types
export interface DatabaseService extends BaseService {
  isConnected(): boolean;
  initialize(): Promise<boolean>;
  clearLastError(): void;
  getLastError(): Error | null;
  setDatabasePaths(dbPath: string, keyPath: string): void;
  close(): void;
  resetDatabase(): Promise<void>;
  dbRun<T = any>(sql: string, params?: any[]): Promise<{ changes: number; lastInsertRowid?: number }>;
  dbGet<T = any>(sql: string, params?: any[]): Promise<T | undefined>;
  dbAll<T = any>(sql: string, params?: any[]): Promise<T[]>;
  prepare<T = any>(sql: string): any; // Using any for sqlite3.Statement type
  beginTransaction(): void;
  commitTransaction(): void;
  rollbackTransaction(): void;
  insert(table: string, data: Record<string, any>): Promise<string>;
  update(table: string, id: string, data: Record<string, any>): Promise<boolean>;
  delete(table: string, id: string): Promise<boolean>;
  getById(table: string, id: string): Promise<any>;
  getAll(table: string, conditions?: Record<string, any>): Promise<any[]>;
  runMigrations(): Promise<void>;
  revertLastMigration(): Promise<void>;
  createMigration(name: string): string;
  getPendingMigrations(): Promise<string[]>;
  getExecutedMigrations(): Promise<string[]>;
  getMigrator(): any; // Using any for Umzug type
}

// User service types
export interface UserService extends BaseService {
  getCurrentUser(): Promise<User | null>;
  getById(id: string): Promise<User | null>;
  create(userData: Partial<User>): Promise<ServiceResult<User>>;
  update(id: string, userData: Partial<User>): Promise<ServiceResult<User>>;
  delete(id: string): Promise<ServiceResult<boolean>>;
}

// Contact service types
export interface ContactService extends BaseService {
  initialize(): Promise<void>;
  shutdown(): Promise<void>;
  create(data?: Partial<Contact>): Promise<ServiceResult<Contact>>;
  getById(id: string): Promise<Contact | null>;
  getAll(filters?: Record<string, any>, limit?: number): Promise<Contact[]>;
  getByUser(userId: string): Promise<Contact[]>;
  getByOrg(orgId: string): Promise<Contact[]>;
  search(query: string): Promise<Contact[]>;
  update(id: string, updates: Partial<Contact>): Promise<ServiceResult<Contact>>;
  delete(id: string): Promise<ServiceResult<boolean>>;
  addTag(contactId: string, tagName: string): Promise<ServiceResult<boolean>>;
  removeTag(contactId: string, tagName: string): Promise<ServiceResult<boolean>>;
  getContactTags(contactId: string): Promise<string[]>;
  updateLastContacted(contactId: string, date?: string): Promise<ServiceResult<boolean>>;
  // Compatibility methods
  createContact(data?: Partial<Contact>): Promise<Contact | null>;
  getContactById(id: string): Promise<Contact | null>;
  getContacts(filters?: Record<string, any>): Promise<{ success: boolean; contacts: Contact[] }>;
  getContactsByUser(userId: string): Promise<Contact[]>;
  getContactsByOrg(orgId: string): Promise<Contact[]>;
  updateContact(id: string, data: Partial<Contact>): Promise<Contact | null>;
  deleteContact(id: string): Promise<boolean>;
  searchContacts(query: string): Promise<Contact[]>;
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
  generateOutreachTemplate(contactId: string, purpose: string): Promise<string>;
  summarizeNotes(notes: string): Promise<string>;
}

// Sync service types
export interface SyncService extends BaseService {
  syncStatus: 'idle' | 'syncing' | 'error';
  lastSyncTime: number | null;
  syncNow(): Promise<ServiceResult<boolean>>;
  enableAutoSync(interval: number): void;
  disableAutoSync(): void;
}
