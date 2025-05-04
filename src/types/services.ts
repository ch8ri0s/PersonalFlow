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
  initialize(): Promise<boolean>;
  shutdown(): Promise<void>;
}

// Database service types
export interface DatabaseService extends BaseService {
  db: SqliteDatabase | null;
  encryptionKey: string | null;
  isEncrypted: boolean;
  isConnected(): boolean;
  connect(options?: any): Promise<boolean>;
  disconnect(): Promise<void>;
  executeQuery(query: string, params?: any[]): any;
  dbRun<T = any>(
    query: string,
    params?: any[]
  ): Promise<{ changes: number; lastInsertRowid?: number }>;
  dbGet<T = any>(query: string, params?: any[]): Promise<T | undefined>;
  dbAll<T = any>(query: string, params?: any[]): Promise<T[]>;
  getAll(table: string, conditions?: Record<string, any>): any[];
  getById(table: string, id: string): any;
  insert(table: string, data: Record<string, any>): string;
  update(table: string, id: string, data: Record<string, any>): boolean;
  delete(table: string, id: string): boolean;
  beginTransaction(): void;
  commitTransaction(): void;
  rollbackTransaction(): void;
  validateSchema(): Promise<any>;
  // Migration-related methods
  runMigrations(): Promise<void>;
  revertLastMigration(): Promise<void>;
  createMigration(name: string): string;
  getPendingMigrations(): Promise<string[]>;
  getExecutedMigrations(): Promise<string[]>;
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
  getAll(): Promise<Contact[]>;
  getById(id: string): Promise<Contact | null>;
  getByUser(userId: string): Promise<Contact[]>;
  getByOrg(orgId: string): Promise<Contact[]>;
  create(contactData: Partial<Contact>): Promise<ServiceResult<Contact>>;
  update(
    id: string,
    contactData: Partial<Contact>
  ): Promise<ServiceResult<Contact>>;
  delete(id: string): Promise<ServiceResult<boolean>>;
  search(query: string): Promise<Contact[]>;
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
