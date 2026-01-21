import { jest } from '@jest/globals';
import type { Contact } from '../../src/types/database';

export interface MockDatabaseResult {
  changes: number;
  lastID?: string | number;
  lastInsertRowid?: number;
}

export class TestDatabaseService {
  private contacts: Map<string, Contact> = new Map();
  private isInitialized = false;
  private connectionStatus = true;

  constructor(dbPath?: string) {
    this.setupDefaultBehaviors();
    // Expose the current test DB globally so shims can reuse it
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (globalThis as any).__TEST_DB__ = this;
  }

  private setupDefaultBehaviors(): void {
    // Mock database connection check
    this.dbGet = jest.fn().mockImplementation((sql: string) => {
      if (sql === 'SELECT 1') {
        return Promise.resolve({ result: 1 });
      }
      return Promise.resolve(null);
    });

    // Mock database operations
    this.dbRun = jest.fn().mockResolvedValue({ changes: 1, lastID: 'mock-id' });
    this.dbAll = jest.fn().mockResolvedValue([]);
  }

  // Public interface matching DatabaseService
  isConnected = jest.fn().mockReturnValue(true);

  initialize = jest.fn().mockImplementation(async () => {
    if (!this.connectionStatus) {
      throw new Error('Database connection failed');
    }
    this.isInitialized = true;
    return Promise.resolve();
  });

  close = jest.fn().mockResolvedValue(undefined);
  shutdown = jest.fn().mockResolvedValue(undefined);

  dbRun = jest.fn().mockResolvedValue({ changes: 1, lastID: 'mock-id' });
  dbGet = jest.fn().mockResolvedValue(null);
  dbAll = jest.fn().mockResolvedValue([]);

  beginTransaction = jest.fn().mockResolvedValue(undefined);
  commitTransaction = jest.fn().mockResolvedValue(undefined);
  rollbackTransaction = jest.fn().mockResolvedValue(undefined);

  encrypt = jest.fn().mockImplementation((data: any) => `encrypted:${data}`);
  decrypt = jest
    .fn()
    .mockImplementation((data: any) =>
      typeof data === 'string' ? data.replace('encrypted:', '') : ''
    );

  sqlEscape = jest
    .fn()
    .mockImplementation((str: any) => str?.replace(/'/g, "''") || '');

  prepare = jest.fn().mockReturnValue({
    run: jest.fn().mockReturnValue({ changes: 1, lastInsertRowid: 1 }),
    get: jest.fn().mockReturnValue(null),
    all: jest.fn().mockReturnValue([]),
    finalize: jest.fn(),
  });

  // Test helper methods
  setConnectionStatus(connected: boolean): void {
    this.connectionStatus = connected;
    this.isConnected.mockReturnValue(connected);
  }

  simulateConnectionFailure(): void {
    this.setConnectionStatus(false);
    this.initialize.mockRejectedValue(new Error('Database connection failed'));
  }

  resetToDefaults(): void {
    this.connectionStatus = true;
    this.isInitialized = false;
    this.contacts.clear();
    this.isConnected.mockReturnValue(true);
    this.initialize.mockResolvedValue(undefined);
    this.setupDefaultBehaviors();
  }

  // Contact-specific test helpers
  addMockContact(contact: Contact): void {
    this.contacts.set(contact.id, contact);

    // Update dbGet to return this contact when queried by ID
    this.dbGet.mockImplementation(async (sql: string, params?: any[]) => {
      if (sql === 'SELECT 1') {
        return { result: 1 };
      }

      if (
        sql.includes('SELECT') &&
        sql.includes('contacts') &&
        params?.[0] === contact.id
      ) {
        return contact;
      }

      // Check for email uniqueness
      if (sql.includes('email') && params?.[0] === contact.email) {
        return { contact_id: contact.id };
      }

      return null;
    });
  }

  mockContactNotFound(contactId: string): void {
    this.dbGet.mockImplementation(async (sql: string, params?: any[]) => {
      if (sql === 'SELECT 1') {
        return { result: 1 };
      }

      if (params?.[0] === contactId) {
        return null;
      }

      return null;
    });
  }

  mockEmailExists(email: string, existingContactId?: string): void {
    this.dbGet.mockImplementation(async (sql: string, params?: any[]) => {
      if (sql === 'SELECT 1') {
        return { result: 1 };
      }

      if (sql.includes('email') && params?.[0] === email) {
        return { contact_id: existingContactId || 'existing-contact-id' };
      }

      return null;
    });
  }

  mockSuccessfulCreate(contactData: Partial<Contact>): void {
    const contactId = contactData.id || global.crypto.randomUUID();

    // Mock table info call
    this.dbAll.mockResolvedValueOnce([
      { name: 'id' },
      { name: 'first_name' },
      { name: 'last_name' },
      { name: 'email' },
      { name: 'phone' },
      { name: 'company' },
      { name: 'created_at' },
      { name: 'updated_at' },
    ]);

    // Mock email uniqueness check
    this.dbGet.mockResolvedValueOnce(null);

    // Mock successful insert
    this.dbRun.mockResolvedValueOnce({ changes: 1, lastID: contactId });

    // Mock contact retrieval
    const fullContact = {
      id: contactId,
      first_name: 'Test',
      last_name: 'User',
      email: 'test@example.com',
      ...contactData,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    this.dbGet.mockResolvedValueOnce(fullContact);
    this.dbAll.mockResolvedValueOnce([]); // Tags
  }

  mockSuccessfulUpdate(
    existingContact: Contact,
    updates: Partial<Contact>
  ): void {
    // Mock existing contact lookup
    this.dbGet.mockResolvedValueOnce(existingContact);

    // If email update, mock no duplicate
    if (updates.email) {
      this.dbGet.mockResolvedValueOnce(null);
    }

    // Mock successful update
    this.dbRun.mockResolvedValueOnce({ changes: 1 });

    // Mock updated contact retrieval
    const updatedContact = {
      ...existingContact,
      ...updates,
      updated_at: new Date().toISOString(),
    };
    this.dbGet.mockResolvedValueOnce(updatedContact);
    this.dbAll.mockResolvedValueOnce([]); // Tags
  }

  mockDatabaseError(error: Error): void {
    this.dbRun.mockRejectedValue(error);
    this.dbGet.mockRejectedValue(error);
    this.dbAll.mockRejectedValue(error);
  }

  // Schema setup helpers for integration tests
  async createContactsSchema(): Promise<void> {
    // Mock schema creation - in real tests this would create actual tables
    this.dbRun.mockResolvedValue({ changes: 0 });
  }

  async createTagsSchema(): Promise<void> {
    // Mock schema creation
    this.dbRun.mockResolvedValue({ changes: 0 });
  }

  // Clean up method
  clearAllMocks(): void {
    jest.clearAllMocks();
    this.resetToDefaults();
  }

  // Methods expected by integration tests
  getDbPath(): string {
    return 'in-memory';
  }

  async cleanup(): Promise<void> {
    this.resetToDefaults();
  }

  async clearAll(): Promise<void> {
    this.contacts.clear();
    // Reset common mocks to return empty data
    this.dbAll.mockResolvedValue([]);
    this.dbGet.mockResolvedValue(null);
  }
}

export default TestDatabaseService;
