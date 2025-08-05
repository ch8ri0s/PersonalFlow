import { jest } from '@jest/globals';
import ContactService from '../../../src/services/ContactService';

// Mock dependencies that we'll implement
jest.mock('../../../src/utils/piiSanitizer', () => ({
  sanitizeContactForLog: jest.fn((contact: any) => ({ id: contact?.id || 'test-id', sanitized: true })),
  sanitizeSearchQueryForLog: jest.fn((query: string) => `sanitized:${query}`),
}));

jest.mock('../../../src/utils/rateLimiter', () => ({
  rateLimiterManager: {
    checkLimit: jest.fn().mockReturnValue({ allowed: true, remainingRequests: 10 }),
    recordResult: jest.fn(),
  },
}));

jest.mock('../../../src/utils/logger', () => ({
  logger: {
    info: jest.fn(),
    error: jest.fn(),
    warn: jest.fn(),
    debug: jest.fn(),
  },
}));

jest.mock('../../../src/utils/validation', () => ({
  sanitizeInput: jest.fn((input: string | undefined) => input?.replace(/<script.*?>.*?<\/script>/gi, '')),
  validateEmail: jest.fn().mockReturnValue(true),
  validatePhone: jest.fn().mockReturnValue({ isValid: true }),
  validateURL: jest.fn().mockReturnValue({ isValid: true }),
  validateTextField: jest.fn().mockReturnValue({ isValid: true, sanitizedValue: 'sanitized' }),
  formatToPascalCase: jest.fn((input: string) => input.charAt(0).toUpperCase() + input.slice(1).toLowerCase()),
}));

describe('ContactService Security Features (TDD)', () => {
  let contactService: ContactService;
  let mockDb: any;

  beforeEach(() => {
    // Reset all mocks
    jest.clearAllMocks();
    
    // Reset rate limiter state between tests
    const { rateLimiterManager } = require('../../../src/utils/rateLimiter');
    rateLimiterManager.checkLimit.mockReturnValue({ allowed: true, remainingRequests: 10 });
    
    // Reset validation mocks to their defaults
    const { validateEmail, validatePhone, validateURL } = require('../../../src/utils/validation');
    validateEmail.mockReturnValue(true);
    validatePhone.mockReturnValue({ isValid: true });
    validateURL.mockReturnValue({ isValid: true });
    
    // Mock database with required methods
    mockDb = {
      isConnected: jest.fn().mockReturnValue(true),
      initialize: jest.fn().mockImplementation(async () => {}),
      shutdown: jest.fn().mockImplementation(async () => {}),
      dbGet: jest.fn(),
      dbAll: jest.fn(),
      dbRun: jest.fn(),
      dbExec: jest.fn(),
      beginTransaction: jest.fn(),
      commitTransaction: jest.fn(),
      rollbackTransaction: jest.fn(),
      prepare: jest.fn(() => ({
        get: jest.fn(),
        all: jest.fn(),
        run: jest.fn(),
      })),
    } as any;

    contactService = new ContactService(mockDb);
  });

  describe('PII Sanitization in Logging', () => {
    it('should sanitize contact data before logging during creation', async () => {
      const { sanitizeContactForLog } = require('../../../src/utils/piiSanitizer');
      const { logger } = require('../../../src/utils/logger');
      
      const sensitiveContact = {
        first_name: 'John',
        last_name: 'Doe',
        email: 'john.doe@company.com',
        phone: '+1234567890'
      };

      // Mock successful database operations
      mockDb.dbRun.mockResolvedValue({ lastID: 'test-id', changes: 1 });
      
      // Mock getById to return the created contact
      const mockCreatedContact = { 
        id: 'test-id', 
        ...sensitiveContact,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      };
      jest.spyOn(contactService, 'getById').mockResolvedValue(mockCreatedContact);

      const result = await contactService.create(sensitiveContact);

      // Debug: Log the actual result to see what's failing
      if (!result.success) {
        console.log('Creation failed:', result);
      }

      // Should be successful
      expect(result.success).toBe(true);

      // Should call sanitization before logging
      expect(sanitizeContactForLog).toHaveBeenCalledWith(expect.objectContaining(sensitiveContact));
      
      // Should log sanitized data, not raw PII
      expect(logger.info).toHaveBeenCalledWith(
        expect.stringContaining('Contact created'),
        expect.objectContaining({ 
          contact: { id: expect.any(String), sanitized: true }
        })
      );
    });

    it('should sanitize search queries before logging', async () => {
      const { sanitizeSearchQueryForLog } = require('../../../src/utils/piiSanitizer');
      const { logger } = require('../../../src/utils/logger');
      
      const sensitiveQuery = 'john.doe@company.com';
      mockDb.dbAll.mockResolvedValue([]);

      await contactService.search(sensitiveQuery);

      expect(sanitizeSearchQueryForLog).toHaveBeenCalledWith(sensitiveQuery);
      expect(logger.debug).toHaveBeenCalledWith(
        expect.stringContaining('Contact search'),
        expect.objectContaining({
          query: 'sanitized:john.doe@company.com'
        })
      );
    });
  });

  describe('Rate Limiting Protection', () => {
    it('should apply rate limiting to contact creation', async () => {
      const { rateLimiterManager } = require('../../../src/utils/rateLimiter');
      const mockLimiter = rateLimiterManager;
      
      const contactData = { first_name: 'Test', email: 'test@example.com' };
      mockDb.dbRun.mockResolvedValue({ lastID: 'test-id', changes: 1 });
      mockDb.dbGet.mockResolvedValue({ id: 'test-id', ...contactData });

      await contactService.create(contactData);

      expect(mockLimiter.checkLimit).toHaveBeenCalledWith('contact-creation', expect.any(Object));
      expect(mockLimiter.recordResult).toHaveBeenCalledWith('contact-creation', { userId: 'default' }, true);
    });

    it('should reject requests when rate limit is exceeded', async () => {
      const { rateLimiterManager } = require('../../../src/utils/rateLimiter');
      const mockLimiter = rateLimiterManager;
      mockLimiter.checkLimit.mockReturnValue({ allowed: false, retryAfter: 60 });

      const contactData = { first_name: 'Test', email: 'test@example.com' };

      await expect(contactService.create(contactData)).rejects.toThrow(
        'Rate limit exceeded. Try again in 60 seconds.'
      );

      expect(mockLimiter.recordResult).toHaveBeenCalledWith('contact-creation', { userId: 'default' }, false);
    });

    it('should apply rate limiting to search operations', async () => {
      const { rateLimiterManager } = require('../../../src/utils/rateLimiter');
      const mockLimiter = rateLimiterManager;
      
      mockDb.dbAll.mockResolvedValue([]);

      await contactService.search('test query');

      expect(mockLimiter.checkLimit).toHaveBeenCalledWith('contact-search', expect.any(Object));
      expect(mockLimiter.recordResult).toHaveBeenCalledWith('contact-search', { userId: 'default' }, true);
    });
  });

  describe('Input Validation and XSS Prevention', () => {
    it('should sanitize HTML content in contact fields', async () => {
      const { sanitizeInput } = require('../../../src/utils/validation');
      
      const maliciousContact = {
        first_name: 'John<script>alert("xss")</script>',
        last_name: 'Doe',
        notes: 'Contact notes with <script>malicious</script> content'
      };

      mockDb.dbRun.mockResolvedValue({ lastID: 'test-id', changes: 1 });
      mockDb.dbGet.mockResolvedValue({ id: 'test-id' });

      await contactService.create(maliciousContact);

      expect(sanitizeInput).toHaveBeenCalledWith(maliciousContact.first_name);
      expect(sanitizeInput).toHaveBeenCalledWith(maliciousContact.notes);
    });

    it('should validate email format before storage', async () => {
      const { validateEmail } = require('../../../src/utils/validation');
      
      const contactWithEmail = {
        first_name: 'Test',
        email: 'invalid-email'
      };

      // Mock validation failure
      validateEmail.mockReturnValue({ isValid: false, error: 'Invalid email format' });

      await expect(contactService.create(contactWithEmail)).rejects.toThrow(
        'Invalid email'
      );

      expect(validateEmail).toHaveBeenCalledWith(contactWithEmail.email);
    });

    it('should validate phone number format', async () => {
      const { validatePhone } = require('../../../src/utils/validation');
      
      const contactWithPhone = {
        first_name: 'Test',
        phone: 'invalid-phone-number'
      };

      validatePhone.mockReturnValue({ isValid: false, error: 'Invalid phone format' });

      await expect(contactService.create(contactWithPhone)).rejects.toThrow(
        'Invalid phone'
      );

      expect(validatePhone).toHaveBeenCalledWith(contactWithPhone.phone);
    });

    it('should validate URL format for LinkedIn and website fields', async () => {
      const { validateURL } = require('../../../src/utils/validation');
      
      const contactWithUrls = {
        first_name: 'Test',
        linkedin: 'javascript:alert("xss")',
        website: 'http://malicious-site.com'
      };

      validateURL.mockReturnValue({ isValid: false, error: 'Invalid or dangerous URL' });

      await expect(contactService.create(contactWithUrls)).rejects.toThrow(
        'Invalid or dangerous URL'
      );

      // Should validate LinkedIn URL (which fails first and throws error)
      expect(validateURL).toHaveBeenCalledWith(contactWithUrls.linkedin, 'LinkedIn URL');
      // Website validation doesn't occur since LinkedIn validation fails first
    });
  });

  describe('SQL Injection Prevention', () => {
    it('should use parameterized queries for search operations', async () => {
      const searchQuery = "'; DROP TABLE contacts; --";
      mockDb.dbAll.mockResolvedValue([]);

      await contactService.search(searchQuery);

      // Should use parameterized query, not string concatenation
      expect(mockDb.dbAll).toHaveBeenCalledWith(
        expect.stringMatching(/SELECT[\s\S]*WHERE[\s\S]*\?/),
        expect.arrayContaining([expect.stringContaining(searchQuery)])
      );
    });

    it('should use parameterized queries for contact updates', async () => {
      const maliciousUpdate = {
        first_name: "'; DROP TABLE contacts; --"
      };
      
      mockDb.dbRun.mockResolvedValue({ changes: 1 });
      mockDb.dbGet.mockResolvedValue({ id: 'test-id' });

      await contactService.update('test-id', maliciousUpdate);

      // Should use parameterized query
      expect(mockDb.dbRun).toHaveBeenCalledWith(
        expect.stringMatching(/UPDATE.*SET.*WHERE.*\?/),
        expect.any(Array)
      );
    });
  });

  describe('Error Handling Security', () => {
    it('should not expose sensitive data in error messages', async () => {
      const { logger } = require('../../../src/utils/logger');
      
      const sensitiveContact = {
        first_name: 'John',
        last_name: 'Doe',
        email: 'john.doe@company.com'
      };

      mockDb.dbRun.mockRejectedValue(new Error('Database connection failed with credentials: admin:password123'));

      await expect(contactService.create(sensitiveContact)).rejects.toThrow();

      // Should log sanitized error, not expose credentials
      expect(logger.error).toHaveBeenCalledWith(
        expect.stringContaining('Contact creation failed'),
        expect.not.objectContaining({
          error: expect.stringContaining('password123')
        })
      );
    });
  });

  describe('Data Encryption at Rest', () => {
    it('should mark sensitive fields for encryption before database storage', async () => {
      const contactWithSensitiveData = {
        first_name: 'John',
        last_name: 'Doe',
        email: 'john.doe@company.com',
        phone: '+1234567890',
        notes: 'Confidential business relationship details'
      };

      mockDb.dbRun.mockResolvedValue({ lastID: 'test-id', changes: 1 });
      mockDb.dbGet.mockResolvedValue({ id: 'test-id' });

      await contactService.create(contactWithSensitiveData);

      // Should use encrypted storage for sensitive fields
      const dbCall = mockDb.dbRun.mock.calls[0];
      const params = dbCall[1];
      
      // Email, phone, and notes should be encrypted (checked by presence of encryption markers)
      expect(params).toEqual(expect.arrayContaining([
        expect.any(String), // first_name (not encrypted)
        expect.any(String), // last_name (not encrypted)
        expect.stringMatching(/^encrypted:/), // email (encrypted)
        expect.stringMatching(/^encrypted:/), // phone (encrypted) 
        expect.stringMatching(/^encrypted:/), // notes (encrypted)
      ]));
    });
  });
}); 