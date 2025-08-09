import { jest } from '@jest/globals';
import type { DatabaseService } from '../../src/types/services';

/**
 * Test helper for ContactService with modern schema support
 * Provides consistent mock setup across all ContactService tests
 */
export class ContactServiceTestHelper {
  /**
   * Create a mock database service with default successful responses
   */
  static createMockDatabase(): any {
    return {
      isConnected: jest.fn<() => boolean>().mockReturnValue(true),
      initialize: jest.fn<() => Promise<void>>().mockResolvedValue(undefined),
      dbRun: jest.fn<(sql: string, params?: any[]) => Promise<{ changes: number; lastID?: string | number }>>()
        .mockResolvedValue({ changes: 1, lastID: 'mock-id' }),
      dbGet: jest.fn<(sql: string, params?: any[]) => Promise<any>>()
        .mockResolvedValue({ test: 1 }), // Default to successful connection test
      dbAll: jest.fn<(sql: string, params?: any[]) => Promise<any[]>>().mockResolvedValue([]),
      beginTransaction: jest.fn<() => Promise<void>>().mockResolvedValue(undefined),
      commitTransaction: jest.fn<() => Promise<void>>().mockResolvedValue(undefined),
      rollbackTransaction: jest.fn<() => Promise<void>>().mockResolvedValue(undefined),
      shutdown: jest.fn<() => Promise<void>>().mockResolvedValue(undefined),
      dbExec: jest.fn<(sql: string) => Promise<void>>().mockResolvedValue(undefined),
      backup: jest.fn().mockResolvedValue({ success: true }),
      restore: jest.fn().mockResolvedValue({ success: true }),
      vacuum: jest.fn().mockResolvedValue(undefined),
      getTableInfo: jest.fn().mockResolvedValue([]),
      getTableNames: jest.fn().mockResolvedValue([]),
      getIndexes: jest.fn().mockResolvedValue([]),
      createIndex: jest.fn().mockResolvedValue(undefined),
      dropIndex: jest.fn().mockResolvedValue(undefined),
      getVersion: jest.fn().mockResolvedValue('1.0.0'),
      migrate: jest.fn().mockResolvedValue(undefined),
      runMigrations: jest.fn().mockResolvedValue(undefined),
      revertLastMigration: jest.fn().mockResolvedValue(undefined),
      createMigration: jest.fn().mockResolvedValue(undefined),
      getPendingMigrations: jest.fn().mockResolvedValue([]),
      getExecutedMigrations: jest.fn().mockResolvedValue([]),
      getRawDatabase: jest.fn().mockReturnValue(null),
      getEncryptionKeyStatus: jest.fn().mockResolvedValue({ encrypted: false }),
      migrateLegacyEncryptionKey: jest.fn().mockResolvedValue(undefined),
      regenerateEncryptionKey: jest.fn().mockResolvedValue(undefined),
      getCurrentEncryptionKey: jest.fn().mockResolvedValue(null),
    };
  }

  /**
   * Setup mocks for successful contact creation
   */
  static setupSuccessfulCreate(mockDb: any, contactData: any = {}) {
    const contactId = contactData.id || 'test-id';
    const now = new Date().toISOString();
    
    // Mock successful insert
    mockDb.dbRun.mockResolvedValueOnce({ changes: 1, lastID: contactId });
    
    // Mock getById return
    mockDb.dbGet.mockResolvedValueOnce({
      id: contactId,
      first_name: contactData.first_name || 'John',
      last_name: contactData.last_name || 'Doe',
      display_name: `${contactData.first_name || 'John'} ${contactData.last_name || 'Doe'}`,
      notes: contactData.notes || null,
      bio: contactData.bio || null,
      created_at: now,
      updated_at: now
    });
    
    // Mock contact methods query
    mockDb.dbAll.mockResolvedValueOnce([]);
  }

  /**
   * Setup mocks for contact retrieval
   */
  static setupContactGet(mockDb: any, contact: any) {
    mockDb.dbGet.mockResolvedValueOnce(contact);
    // Mock contact methods
    mockDb.dbAll.mockResolvedValueOnce(contact ? [] : null);
  }

  /**
   * Setup mocks for getting all contacts
   */
  static setupGetAllContacts(mockDb: any, contacts: any[]) {
    mockDb.dbAll.mockResolvedValueOnce(contacts);
    // Mock contact methods for each contact
    contacts.forEach(() => {
      mockDb.dbAll.mockResolvedValueOnce([]);
    });
  }

  /**
   * Convert old schema expectations to modern schema
   */
  static modernizeContactData(oldData: any): any {
    const modernData: any = {
      first_name: oldData.first_name,
      last_name: oldData.last_name,
      display_name: oldData.display_name || `${oldData.first_name} ${oldData.last_name}`,
      notes: oldData.notes || null,
      bio: oldData.bio || null
    };

    // Remove fields that are now in contact_methods
    delete modernData.email;
    delete modernData.phone;
    
    // Remove fields that are now in employments
    delete modernData.company;
    delete modernData.job_title;
    
    return modernData;
  }

  /**
   * Create contact method objects from legacy fields
   */
  static extractContactMethods(data: any): any[] {
    const methods: any[] = [];
    
    if (data.email) {
      methods.push({
        method_type: 'email',
        subtype: 'work',
        value: data.email,
        is_primary: true
      });
    }
    
    if (data.phone) {
      methods.push({
        method_type: 'phone',
        subtype: 'work',
        value: data.phone,
        is_primary: true
      });
    }
    
    return methods;
  }

  /**
   * Assert that a contact matches expected values considering schema changes
   */
  static assertContactEquals(actual: any, expected: any) {
    // Core fields
    expect(actual.first_name).toBe(expected.first_name);
    expect(actual.last_name).toBe(expected.last_name);
    
    if (expected.display_name) {
      expect(actual.display_name).toBe(expected.display_name);
    } else {
      expect(actual.display_name).toBe(`${expected.first_name} ${expected.last_name}`);
    }
    
    // Optional fields
    if (expected.notes !== undefined) {
      expect(actual.notes).toBe(expected.notes);
    }
    if (expected.bio !== undefined) {
      expect(actual.bio).toBe(expected.bio);
    }
    
    // Note: email, phone, company are now in separate tables
    // Tests should not expect these on the contact object directly
  }

  /**
   * Create a ServiceResult wrapper for backward compatibility
   */
  static createServiceResult(success: boolean, data?: any, error?: string, code?: number): any {
    return {
      success,
      data: data || null,
      error: error || undefined,
      code: code || undefined
    };
  }

  /**
   * Setup mocks for update operation
   */
  static setupSuccessfulUpdate(mockDb: any, contactId: string, existingData: any, updatedData: any) {
    // Mock get existing contact
    mockDb.dbGet.mockResolvedValueOnce(existingData);
    
    // Mock update query
    mockDb.dbRun.mockResolvedValueOnce({ changes: 1 });
    
    // Mock get updated contact
    mockDb.dbGet.mockResolvedValueOnce({
      ...existingData,
      ...updatedData,
      updated_at: new Date().toISOString()
    });
    
    // Mock contact methods
    mockDb.dbAll.mockResolvedValueOnce([]);
  }

  /**
   * Setup mocks for delete operation
   */
  static setupSuccessfulDelete(mockDb: any) {
    mockDb.dbRun.mockResolvedValueOnce({ changes: 1 });
  }

  /**
   * Setup mocks for search operation
   */
  static setupSearch(mockDb: any, searchResults: any[]) {
    mockDb.dbAll.mockResolvedValueOnce(searchResults);
    // Mock contact methods for each result
    searchResults.forEach(() => {
      mockDb.dbAll.mockResolvedValueOnce([]);
    });
  }
}