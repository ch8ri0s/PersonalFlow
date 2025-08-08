/**
 * Updated ContactService Unit Tests
 * Tests updated to match current implementation and improve coverage
 */

import { ContactService } from '../ContactService';
import { ContactMethodService } from '../contact/ContactMethodService';
import { ContactValidationService } from '../contact/ContactValidationService';
import { ContactTagService } from '../contact/ContactTagService';
import { ContactSearchService } from '../contact/ContactSearchService';
import { ContactExportService } from '../contact/ContactExportService';
import { ContactIntelligenceService } from '../contact/ContactIntelligenceService';
import { ContactEnhancementService } from '../contact/ContactEnhancementService';
import { DatabaseService } from '../../types/services';
import { logger } from '../../utils/logger';
import { rateLimiterManager } from '../../utils/rateLimiter';

// Mock dependencies
jest.mock('../../utils/logger');
jest.mock('../../utils/rateLimiter');
jest.mock('../contact/ContactMethodService');
jest.mock('../contact/ContactValidationService');
jest.mock('../contact/ContactTagService');
jest.mock('../contact/ContactSearchService');
jest.mock('../contact/ContactExportService');
jest.mock('../contact/ContactIntelligenceService');
jest.mock('../contact/ContactEnhancementService');

// Mock database service
const mockDb: jest.Mocked<DatabaseService> = {
  dbRun: jest.fn(),
  dbGet: jest.fn(),
  dbAll: jest.fn(),
  beginTransaction: jest.fn(),
  commitTransaction: jest.fn(),
  rollbackTransaction: jest.fn(),
  dbPath: '/test/db/path',
  isInitialized: true,
  initialize: jest.fn(),
  close: jest.fn(),
  prepare: jest.fn(),
  exec: jest.fn(),
  backup: jest.fn(),
  restore: jest.fn(),
  vacuum: jest.fn(),
  analyze: jest.fn(),
  getInfo: jest.fn(),
  checkIntegrity: jest.fn(),
  enableWAL: jest.fn(),
  disableWAL: jest.fn(),
  checkpoint: jest.fn(),
  getDatabaseSize: jest.fn(),
  getTableInfo: jest.fn(),
  getIndexInfo: jest.fn(),
  optimizeDatabase: jest.fn(),
  resetDatabase: jest.fn(),
  exportDatabase: jest.fn(),
  importDatabase: jest.fn(),
  encryptDatabase: jest.fn(),
  decryptDatabase: jest.fn(),
  validateSchema: jest.fn(),
  runMigrations: jest.fn(),
  createBackup: jest.fn(),
  restoreBackup: jest.fn(),
  getBackupHistory: jest.fn(),
  cleanupOldBackups: jest.fn()
};

// Mock rate limiter
const mockRateLimiterManager = rateLimiterManager as jest.Mocked<typeof rateLimiterManager>;

// Mock contact method service
const mockMethodService = {
  addContactMethod: jest.fn(),
  getContactMethods: jest.fn(),
  updateContactMethod: jest.fn(),
  removeContactMethod: jest.fn(),
  getEmails: jest.fn(),
  getPhones: jest.fn()
};

describe('ContactService - Updated Tests', () => {
  let contactService: ContactService;

  beforeEach(() => {
    jest.clearAllMocks();
    
    // Setup rate limiter mocks
    mockRateLimiterManager.checkLimit.mockReturnValue({
      allowed: true,
      remainingRequests: 10,
      retryAfter: 0,
      resetTime: Date.now() + 3600000
    });
    mockRateLimiterManager.recordResult.mockImplementation(() => {});

    // Setup database connection test mock
    mockDb.dbGet.mockResolvedValue({ test: 1 });
    
    // Setup method service mock
    (ContactMethodService as jest.MockedClass<typeof ContactMethodService>).mockImplementation(() => mockMethodService as any);
    (ContactValidationService as jest.MockedClass<typeof ContactValidationService>).mockImplementation(() => ({} as any));
    (ContactTagService as jest.MockedClass<typeof ContactTagService>).mockImplementation(() => ({} as any));
    (ContactSearchService as jest.MockedClass<typeof ContactSearchService>).mockImplementation(() => ({} as any));
    (ContactExportService as jest.MockedClass<typeof ContactExportService>).mockImplementation(() => ({} as any));
    (ContactIntelligenceService as jest.MockedClass<typeof ContactIntelligenceService>).mockImplementation(() => ({} as any));
    (ContactEnhancementService as jest.MockedClass<typeof ContactEnhancementService>).mockImplementation(() => ({} as any));

    // Create service instance
    contactService = new ContactService(mockDb);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('Service Initialization', () => {
    it('should initialize successfully with valid database', async () => {
      await expect(contactService.initialize()).resolves.not.toThrow();
      expect(mockDb.dbGet).toHaveBeenCalledWith('SELECT 1 as test');
    });

    it('should throw error if database connection fails', async () => {
      mockDb.dbGet.mockRejectedValue(new Error('Database connection failed'));
      
      await expect(contactService.initialize()).rejects.toThrow('ContactService initialization failed');
    });

    it('should not reinitialize if already initialized', async () => {
      await contactService.initialize();
      mockDb.dbGet.mockClear();
      
      await contactService.initialize();
      expect(mockDb.dbGet).not.toHaveBeenCalled();
    });
  });

  describe('Contact Creation', () => {
    const validContactData = {
      first_name: 'John',
      last_name: 'Doe',
      email: 'john.doe@example.com',
      phone: '+1234567890'
    };

    beforeEach(async () => {
      // Initialize service for tests
      await contactService.initialize();
      
      // Mock successful database operations
      mockDb.dbRun.mockResolvedValue({ changes: 1, lastInsertRowid: 1 });
      mockMethodService.addContactMethod.mockResolvedValue({ success: true, data: 'method-id' });
    });

    it('should create a contact with basic information', async () => {
      const basicData = {
        first_name: 'Jane',
        last_name: 'Smith'
      };

      const result = await contactService.create(basicData);

      expect(result).toBeDefined();
      expect(result.first_name).toBe('Jane');
      expect(result.last_name).toBe('Smith');
      expect(result.display_name).toBe('Jane Smith');
      expect(mockDb.dbRun).toHaveBeenCalledWith(
        expect.stringContaining('INSERT INTO contacts'),
        expect.arrayContaining([
          expect.any(String), // UUID
          'Jane',
          'Smith',
          'Jane Smith',
          null, // notes
          null, // bio
          expect.any(String), // created_at (ISO string)
          expect.any(String)  // updated_at (ISO string)
        ])
      );
    });

    it('should create contact with all fields and contact methods', async () => {
      const fullData = {
        first_name: 'John',
        last_name: 'Doe',
        email: 'john.doe@example.com',
        phone: '+1234567890',
        notes: 'Test contact',
        bio: 'Software engineer'
      };

      const result = await contactService.create(fullData);

      expect(result).toBeDefined();
      expect(result.first_name).toBe('John');
      expect(result.last_name).toBe('Doe');
      expect(result.notes).toBe('Test contact');
      expect(result.bio).toBe('Software engineer');

      // Verify database insert
      expect(mockDb.dbRun).toHaveBeenCalledWith(
        expect.stringContaining('INSERT INTO contacts'),
        expect.any(Array)
      );

      // Verify contact methods were processed
      expect(mockMethodService.addContactMethod).toHaveBeenCalledTimes(2); // email and phone
    });

    it('should require first_name and last_name', async () => {
      await expect(contactService.create({})).rejects.toThrow('First name and last name are required');
      await expect(contactService.create({ first_name: 'John' })).rejects.toThrow('First name and last name are required');
      await expect(contactService.create({ last_name: 'Doe' })).rejects.toThrow('First name and last name are required');
    });

    it('should handle rate limiting', async () => {
      mockRateLimiterManager.checkLimit.mockReturnValue({
        allowed: false,
        remainingRequests: 0,
        retryAfter: 60,
        resetTime: Date.now() + 60000
      });

      await expect(contactService.create(validContactData)).rejects.toThrow('Rate limit exceeded');
      expect(mockRateLimiterManager.recordResult).toHaveBeenCalledWith('contact-creation', { userId: 'default' }, false);
    });

    it('should format names to Pascal case', async () => {
      const result = await contactService.create({
        first_name: 'john-paul',
        last_name: 'smith-jones'
      });

      expect(result.first_name).toBe('John Paul');
      expect(result.last_name).toBe('Smith Jones');
    });

    it('should handle database errors during creation', async () => {
      mockDb.dbRun.mockRejectedValue(new Error('Database constraint violation'));

      await expect(contactService.create(validContactData)).rejects.toThrow('Database constraint violation');
    });

    it('should handle service not initialized', async () => {
      const uninitializedService = new ContactService(mockDb);
      mockDb.dbGet.mockResolvedValue({ test: 1 }); // Allow initialization

      const result = await uninitializedService.create(validContactData);
      expect(result).toBeDefined(); // Should initialize automatically
    });
  });

  describe('Contact Retrieval', () => {
    beforeEach(async () => {
      await contactService.initialize();
    });

    it('should get contact by ID', async () => {
      const mockContact = {
        id: 'test-id',
        first_name: 'John',
        last_name: 'Doe',
        display_name: 'John Doe',
        created_at: '2025-01-01T00:00:00.000Z',
        updated_at: '2025-01-01T00:00:00.000Z'
      };
      
      mockDb.dbGet.mockResolvedValue(mockContact);

      const result = await contactService.getById('test-id');

      expect(result).toEqual(mockContact);
      expect(mockDb.dbGet).toHaveBeenCalledWith(
        expect.stringContaining('SELECT * FROM contacts WHERE id = ?'),
        ['test-id']
      );
    });

    it('should return null for non-existent contact', async () => {
      mockDb.dbGet.mockResolvedValue(null);

      const result = await contactService.getById('non-existent');

      expect(result).toBeNull();
    });

    it('should get all contacts', async () => {
      const mockContacts = [
        { id: '1', first_name: 'John', last_name: 'Doe' },
        { id: '2', first_name: 'Jane', last_name: 'Smith' }
      ];
      
      mockDb.dbAll.mockResolvedValue(mockContacts);

      const result = await contactService.getAll();

      expect(result).toEqual(mockContacts);
      expect(mockDb.dbAll).toHaveBeenCalledWith(expect.stringContaining('SELECT * FROM contacts'));
    });
  });

  describe('Contact Updates', () => {
    const contactId = 'test-contact-id';

    beforeEach(async () => {
      await contactService.initialize();
      mockDb.dbGet.mockResolvedValue({ id: contactId, first_name: 'John', last_name: 'Doe' });
      mockDb.dbRun.mockResolvedValue({ changes: 1, lastInsertRowid: 0 });
    });

    it('should update contact basic fields', async () => {
      const updateData = {
        first_name: 'Updated',
        last_name: 'Name'
      };

      const result = await contactService.update(contactId, updateData);

      expect(result.success).toBe(true);
      expect(mockDb.dbRun).toHaveBeenCalledWith(
        expect.stringContaining('UPDATE contacts SET'),
        expect.arrayContaining(['Updated', 'Name'])
      );
    });

    it('should return error for non-existent contact', async () => {
      mockDb.dbGet.mockResolvedValue(null);

      const result = await contactService.update('non-existent', { first_name: 'Test' });

      expect(result.success).toBe(false);
      expect(result.error).toContain('Contact not found');
    });

    it('should handle database errors during update', async () => {
      mockDb.dbRun.mockRejectedValue(new Error('Database error'));

      const result = await contactService.update(contactId, { first_name: 'Test' });

      expect(result.success).toBe(false);
      expect(result.error).toContain('Database error');
    });
  });

  describe('Contact Deletion', () => {
    const contactId = 'test-contact-id';

    beforeEach(async () => {
      await contactService.initialize();
    });

    it('should delete contact successfully', async () => {
      mockDb.dbRun.mockResolvedValue({ changes: 1, lastInsertRowid: 0 });

      const result = await contactService.delete(contactId);

      expect(result.success).toBe(true);
      expect(result.data).toBe(true);
      expect(mockDb.dbRun).toHaveBeenCalledWith(
        'DELETE FROM contacts WHERE id = ?',
        [contactId]
      );
    });

    it('should return false for non-existent contact', async () => {
      mockDb.dbRun.mockResolvedValue({ changes: 0, lastInsertRowid: 0 });

      const result = await contactService.delete(contactId);

      expect(result.success).toBe(true);
      expect(result.data).toBe(false);
    });

    it('should handle invalid contact ID', async () => {
      const result = await contactService.delete('');

      expect(result.success).toBe(false);
      expect(result.error).toContain('Contact ID is required');
    });
  });

  describe('Contact Methods Processing', () => {
    beforeEach(async () => {
      await contactService.initialize();
      mockDb.dbRun.mockResolvedValue({ changes: 1, lastInsertRowid: 1 });
      mockMethodService.addContactMethod.mockResolvedValue({ success: true, data: 'method-id' });
    });

    it('should process email from contact data', async () => {
      const contactData = {
        first_name: 'John',
        last_name: 'Doe',
        email: 'john@example.com'
      };

      await contactService.create(contactData);

      expect(mockMethodService.addContactMethod).toHaveBeenCalledWith(
        expect.any(String),
        {
          method_type: 'email',
          value: 'john@example.com',
          subtype: 'work',
          is_primary: true
        },
        true // skipTransaction
      );
    });

    it('should process phone from contact data', async () => {
      const contactData = {
        first_name: 'John',
        last_name: 'Doe',
        phone: '+1234567890'
      };

      await contactService.create(contactData);

      expect(mockMethodService.addContactMethod).toHaveBeenCalledWith(
        expect.any(String),
        {
          method_type: 'phone',
          value: '+1234567890',
          subtype: 'work',
          is_primary: true
        },
        true
      );
    });

    it('should handle LinkedIn URL', async () => {
      const contactData = {
        first_name: 'John',
        last_name: 'Doe',
        linkedin_url: 'https://linkedin.com/in/johndoe'
      };

      await contactService.create(contactData);

      expect(mockMethodService.addContactMethod).toHaveBeenCalledWith(
        expect.any(String),
        {
          method_type: 'social',
          value: 'https://linkedin.com/in/johndoe',
          subtype: 'linkedin',
          is_primary: false
        },
        true
      );
    });

    it('should handle website URL', async () => {
      const contactData = {
        first_name: 'John',
        last_name: 'Doe',
        website: 'https://johndoe.com'
      };

      await contactService.create(contactData);

      expect(mockMethodService.addContactMethod).toHaveBeenCalledWith(
        expect.any(String),
        {
          method_type: 'website',
          value: 'https://johndoe.com',
          subtype: 'personal',
          is_primary: false
        },
        true
      );
    });
  });

  describe('Error Handling and Edge Cases', () => {
    beforeEach(async () => {
      await contactService.initialize();
    });

    it('should handle gracefully when contact methods fail', async () => {
      mockDb.dbRun.mockResolvedValue({ changes: 1, lastInsertRowid: 1 });
      mockMethodService.addContactMethod.mockResolvedValue({ 
        success: false, 
        error: 'Method service error' 
      });

      const result = await contactService.create({
        first_name: 'John',
        last_name: 'Doe',
        email: 'john@example.com'
      });

      // Contact creation should still succeed
      expect(result).toBeDefined();
      expect(result.first_name).toBe('John');
    });

    it('should sanitize input data', async () => {
      mockDb.dbRun.mockResolvedValue({ changes: 1, lastInsertRowid: 1 });

      const result = await contactService.create({
        first_name: '  john  ',
        last_name: '  DOE  ',
        notes: '<script>alert("xss")</script>'
      });

      expect(result.first_name).toBe('John');
      expect(result.last_name).toBe('Doe');
      expect(result.notes).not.toContain('<script>');
    });
  });

  describe('Transaction Handling', () => {
    beforeEach(async () => {
      await contactService.initialize();
    });

    it('should handle transaction rollback on error', async () => {
      mockDb.dbRun.mockRejectedValue(new Error('Database error'));

      await expect(contactService.create({
        first_name: 'John',
        last_name: 'Doe'
      })).rejects.toThrow();

      expect(mockDb.rollbackTransaction).toHaveBeenCalled();
    });
  });
});