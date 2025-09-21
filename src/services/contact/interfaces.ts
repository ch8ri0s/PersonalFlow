/**
 * Service interfaces for the decomposed ContactService architecture
 * Provides type safety and clear contracts for service implementations
 */

import { Contact } from '../../types/database';
import { ServiceResult, ContactFilter } from '../../types/services';

/**
 * Interface for core CRUD operations on contacts
 */
export interface IContactCoreService {
  initialize(): Promise<void>;
  ensureInitialized(): Promise<void>;
  create(data: Partial<Contact>): Promise<ServiceResult<Contact>>;
  getById(id: string): Promise<ServiceResult<Contact | null>>;
  getAll(filters?: any): Promise<ServiceResult<Contact[]>>;
  update(id: string, data: Partial<Contact>): Promise<ServiceResult<Contact>>;
  delete(id: string): Promise<ServiceResult<boolean>>;
  shutdown(): Promise<void>;
}

/**
 * Interface for advanced querying and filtering operations
 */
export interface IContactQueryService {
  initialize(): Promise<void>;
  ensureInitialized(): Promise<void>;
  search(query: string, filters?: ContactFilter): Promise<ServiceResult<Contact[]>>;
  getByOrganization(company: string): Promise<ServiceResult<Contact[]>>;
  getByUser(userId: string): Promise<ServiceResult<Contact[]>>;
  getByOrg(orgId: string): Promise<ServiceResult<Contact[]>>;
  searchContacts(query: string): Promise<ServiceResult<Contact[]>>;
  getAll(filters?: ContactFilter): Promise<ServiceResult<Contact[]>>;
  shutdown(): Promise<void>;
}

/**
 * Interface for bulk operations and specialized updates
 */
export interface IContactOperationsService {
  initialize(): Promise<void>;
  ensureInitialized(): Promise<void>;
  bulkUpdate(updates: any[]): Promise<ServiceResult<boolean>>;
  updateLastContacted(contactId: string, date?: string): Promise<ServiceResult<boolean>>;
  extractContactMethods(data: Partial<Contact>): any[];
  validateContact(data: any): Promise<ServiceResult<boolean>>;

  // Legacy compatibility wrappers
  createContact(data: any, createFn: (data: any) => Promise<ServiceResult<Contact>>): Promise<Contact | null>;
  deleteContact(id: string, deleteFn: (id: string) => Promise<ServiceResult<boolean>>): Promise<boolean>;
  getContactById(id: string, getByIdFn: (id: string) => Promise<ServiceResult<Contact | null>>): Promise<Contact | null>;
  updateContact(id: string, data: Partial<Contact>, updateFn: (id: string, data: Partial<Contact>) => Promise<ServiceResult<Contact>>): Promise<Contact | null>;
  getContacts(filters: any, getAllFn: (filters: any) => Promise<ServiceResult<Contact[]>>): Promise<ServiceResult<{ success: boolean; contacts: Contact[] }>>;

  shutdown(): Promise<void>;
}

/**
 * Interface for service orchestration and coordination
 * Implements the full ContactService interface from types/services.ts
 */
export interface IContactOrchestratorService {
  initialize(): Promise<void>;
  ensureInitialized(): Promise<void>;

  // Core CRUD operations (delegated to ContactCoreService)
  create(data: Partial<Contact>): Promise<ServiceResult<Contact>>;
  getById(id: string): Promise<ServiceResult<Contact | null>>;
  getAll(filters?: ContactFilter): Promise<ServiceResult<Contact[]>>;
  update(id: string, data: Partial<Contact>): Promise<ServiceResult<Contact>>;
  delete(id: string): Promise<ServiceResult<boolean>>;

  // Query operations (delegated to ContactQueryService)
  search(query: string): Promise<ServiceResult<Contact[]>>;
  getByUser(userId: string): Promise<ServiceResult<Contact[]>>;
  getByOrg(orgId: string): Promise<ServiceResult<Contact[]>>;
  getByOrganization(company: string): Promise<ServiceResult<Contact[]>>;
  searchContacts(query: string): Promise<ServiceResult<Contact[]>>;

  // Operations (delegated to ContactOperationsService)
  bulkUpdate(updates: any[]): Promise<ServiceResult<boolean>>;
  updateLastContacted(contactId: string, date?: string): Promise<ServiceResult<boolean>>;
  validateContact(data: any): Promise<ServiceResult<boolean>>;

  // Tag operations
  addTag(contactId: string, tagName: string): Promise<ServiceResult<boolean>>;
  removeTag(contactId: string, tagName: string): Promise<ServiceResult<boolean>>;
  getTags(contactId: string): Promise<ServiceResult<string[]>>;
  updateTags(contactId: string, tags: string[]): Promise<ServiceResult<boolean>>;
  getContactTags(contactId: string): Promise<ServiceResult<string[]>>;

  // Contact method operations
  addContactMethod(contactId: string, method: any): Promise<ServiceResult<string>>;
  getContactMethods(contactId: string, methodType?: string): Promise<ServiceResult<any[]>>;
  updateContactMethod(methodId: string, updates: any): Promise<ServiceResult<boolean>>;
  removeContactMethod(methodId: string): Promise<ServiceResult<boolean>>;

  // Export operations
  exportContacts(filePath: string, format: string): Promise<ServiceResult<void>>;
  exportContactDetails(contactId: string, filePath: string, format: string): Promise<ServiceResult<void>>;

  // AI/Intelligence operations
  findDuplicates(contactId?: string): Promise<any[]>;
  mergeDuplicateContacts(duplicateId: string): Promise<any>;
  enhanceContact(contactId: string, options?: { aiService?: any; linkedInService?: any }): Promise<ServiceResult<any>>;
  getEnhancementHistory(contactId: string): Promise<ServiceResult<any[]>>;

  // Legacy compatibility methods
  createContact(data: any): Promise<Contact | null>;
  deleteContact(id: string): Promise<boolean>;
  getContactById(id: string): Promise<Contact | null>;
  getContacts(filters?: ContactFilter): Promise<ServiceResult<{ success: boolean; contacts: Contact[] }>>;
  getContactsByUser(userId: string): Promise<ServiceResult<Contact[]>>;
  getContactsByOrg(orgId: string): Promise<ServiceResult<Contact[]>>;
  updateContact(id: string, data: Partial<Contact>): Promise<Contact | null>;

  shutdown(): Promise<void>;
}

/**
 * Type for dependency injection of all contact services
 */
export interface IContactServiceDependencies {
  coreService: IContactCoreService;
  queryService: IContactQueryService;
  operationsService: IContactOperationsService;
}