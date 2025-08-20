import { vi } from 'vitest';
import { ContactService } from '../../../src/services/ContactService';
import { DatabaseService } from '../../../src/types/services';
import { Contact } from '../../../src/types/database';

// Mock all sub-services to avoid initialization issues
vi.mock('../../../src/services/contact/ContactValidationService', () => ({
  ContactValidationService: vi.fn().mockImplementation(() => ({}))
}));

vi.mock('../../../src/services/contact/ContactMethodService', () => ({
  ContactMethodService: vi.fn().mockImplementation(() => ({
    addContactMethod: vi.fn().mockResolvedValue({
      success: true,
      data: 'method-123'
    })
  }))
}));

vi.mock('../../../src/services/contact/ContactSearchService', () => ({
  ContactSearchService: vi.fn().mockImplementation(() => ({}))
}));

vi.mock('../../../src/services/contact/ContactTagService', () => ({
  ContactTagService: vi.fn().mockImplementation(() => ({}))
}));

vi.mock('../../../src/services/contact/ContactExportService', () => ({
  ContactExportService: vi.fn().mockImplementation(() => ({}))
}));

vi.mock('../../../src/services/contact/ContactIntelligenceService', () => ({
  ContactIntelligenceService: vi.fn().mockImplementation(() => ({}))
}));

vi.mock('../../../src/services/contact/ContactEnhancementService', () => ({
  ContactEnhancementService: vi.fn().mockImplementation(() => ({}))
}));

vi.mock('../../../src/utils/rateLimiter', () => ({
  rateLimiterManager: {
    checkLimit: vi.fn().mockReturnValue({ allowed: true }),
    recordResult: vi.fn()
  }
}));

vi.mock('../../../src/utils/errorHandling', () => ({
  withServiceErrorHandling: vi.fn((fn) => fn()),
  createErrorContext: vi.fn(() => ({}))
}));

vi.mock('../../../src/utils/modernErrorHandling', () => ({
  ErrorMigrationHelpers: {
    requireService: vi.fn().mockReturnValue({}),
    validateCondition: vi.fn((condition, message, context) => {
      if (!condition) {
        return { error: message };
      }
      return true;
    })
  }
}));

vi.mock('../../../src/utils/piiSanitizer', () => ({
  sanitizeContactForLog: vi.fn((contact) => contact)
}));

vi.mock('../../../src/utils/validation', () => ({
  sanitizeInput: vi.fn((input) => input),
  formatToPascalCase: vi.fn((input) => input)
}));

vi.mock('../../../src/utils/contactHelpers', () => ({
  formatPhoneToE164: vi.fn(() => ({ isValid: true, formatted: '+1234567890' })),
  parseEmailDomain: vi.fn(() => 'example.com')
}));

describe('ContactService Core Operations', () => {
  let contactService: ContactService;
  let mockDb: jest.Mocked<DatabaseService>;

  beforeEach(() => {
    vi.clearAllMocks();
    
    mockDb = {
      dbRun: vi.fn(),
      dbGet: vi.fn(),
      dbAll: vi.fn(),
      dbPrepare: vi.fn(),
      isReady: vi.fn().mockReturnValue(true),
      close: vi.fn(),
      withTransaction: vi.fn()
    } as any;

    // Mock withTransaction to return ServiceResult structure
    mockDb.withTransaction.mockImplementation(async (callback) => {
      const result = await callback(mockDb);
      return { success: true, data: result };
    });

    contactService = new ContactService(mockDb);
  });

  describe('createContact', () => {
    test('should create contact with basic information', async () => {
      const contactData = {
        first_name: 'John',
        last_name: 'Doe',
        emails: [{ value: 'john@example.com', isPrimary: true }],
        phones: []
      };

      const mockContact: Contact = {
        id: 'contact-123',
        first_name: 'John',
        last_name: 'Doe',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      };

      // Mock database operations
      mockDb.dbGet.mockResolvedValueOnce({ test: 1 }); // initialization check
      mockDb.dbRun.mockResolvedValueOnce({ changes: 1, lastInsertRowid: 123 });

      const result = await contactService.createContact(contactData);

      expect(result).toMatchObject({
        id: expect.any(String),
        first_name: 'John',
        last_name: 'Doe',
        created_at: expect.any(String),
        updated_at: expect.any(String)
      });
      expect(mockDb.dbRun).toHaveBeenCalledWith(
        expect.stringContaining('INSERT INTO contacts'),
        expect.any(Array)
      );
    });

    test('should handle contact creation failure', async () => {
      const contactData = {
        first_name: 'John',
        last_name: 'Doe',
        emails: [],
        phones: []
      };

      // Mock initialization success but contact creation failure
      mockDb.dbGet.mockResolvedValueOnce({ test: 1 }); // initialization check
      mockDb.dbRun.mockResolvedValueOnce({ changes: 0 }); // Failed insert

      const result = await contactService.createContact(contactData);

      expect(result).toBeNull();
    });

    test('should validate required fields', async () => {
      const invalidData = {
        first_name: '',
        last_name: 'Doe',
        emails: [],
        phones: []
      };

      // Mock initialization
      mockDb.dbGet.mockResolvedValueOnce({ test: 1 });

      const result = await contactService.createContact(invalidData);

      expect(result).toBeNull();
    });

    test('should handle database initialization', async () => {
      const contactData = {
        first_name: 'John',
        last_name: 'Doe'
      };

      const mockContact: Contact = {
        id: 'contact-123',
        first_name: 'John',
        last_name: 'Doe',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      };

      // Mock successful initialization and creation
      mockDb.dbGet.mockResolvedValueOnce({ test: 1 }); // initialization check
      mockDb.dbRun.mockResolvedValueOnce({ changes: 1, lastInsertRowid: 123 });

      const result = await contactService.createContact(contactData);

      expect(result).toMatchObject({
        id: expect.any(String),
        first_name: 'John',
        last_name: 'Doe',
        created_at: expect.any(String),
        updated_at: expect.any(String)
      });
      expect(mockDb.dbGet).toHaveBeenCalledWith('SELECT 1 as test');
    });

    test('should ensure proper contact schema validation', async () => {
      const contactData = {
        first_name: 'John',
        last_name: 'Doe',
        notes: 'Test contact',
        job_title: 'Engineer'
      };

      const expectedContact: Contact = {
        id: 'contact-123',
        first_name: 'John',
        last_name: 'Doe',
        notes: 'Test contact',
        created_at: '2024-01-01T00:00:00.000Z',
        updated_at: '2024-01-01T00:00:00.000Z',
        job_title: 'Engineer'
      };

      // Mock database responses
      mockDb.dbGet.mockResolvedValueOnce({ test: 1 });
      mockDb.dbRun.mockResolvedValueOnce({ changes: 1, lastInsertRowid: 123 });

      const result = await contactService.createContact(contactData);

      expect(result).toMatchObject({
        id: expect.any(String),
        first_name: 'John',
        last_name: 'Doe',
        notes: 'Test contact',
        created_at: expect.any(String),
        updated_at: expect.any(String)
      });
    });
  });
});