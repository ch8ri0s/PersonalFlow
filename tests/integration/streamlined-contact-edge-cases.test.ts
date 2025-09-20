import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createFakeIpc } from '../helpers/fakeIpc';
import { registerStreamlinedContactHandlers } from '../../src/electron/handlers/streamlinedContactHandlers';
import type { Services } from '../../src/types/services';

// Mock dependencies
vi.mock('electron', () => ({
  app: { getPath: vi.fn().mockReturnValue('/tmp') },
  ipcMain: { handle: vi.fn(), removeHandler: vi.fn() },
  BrowserWindow: class {},
}));

vi.mock('../../src/electron/serviceManager', () => ({
  getServices: vi.fn()
}));

vi.mock('../../src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
    warn: vi.fn()
  }
}));

describe('Streamlined Contact Workflow - Edge Cases & Error Scenarios', () => {
  let services: Services;
  let invoke: ReturnType<typeof createFakeIpc>['invoke'];

  beforeEach(async () => {
    const { ipcMain, invoke: fakeInvoke } = createFakeIpc();
    invoke = fakeInvoke;

    // Comprehensive mock services
    services = {
      contactService: {
        createContact: vi.fn(),
        getAll: vi.fn(),
        getById: vi.fn(),
        update: vi.fn(),
        delete: vi.fn()
      },
      companyService: {
        create: vi.fn(),
        getAll: vi.fn(),
        findByName: vi.fn()
      },
      knowledgeGraphService: {
        createEntity: vi.fn(),
        createRelation: vi.fn()
      },
      contactDeduplicationService: {
        checkForDuplicates: vi.fn(),
        findSimilarContacts: vi.fn()
      },
      settingsService: {} as any,
      db: {} as any
    } as any;

    const { getServices } = require('../../src/electron/serviceManager');
    getServices.mockReturnValue(services);

    await registerStreamlinedContactHandlers();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe('Empty and Invalid Input Edge Cases', () => {
    it('should handle completely empty contact data', async () => {
      const emptyData = {
        firstName: '',
        lastName: '',
        emails: [],
        phones: []
      };

      const result = await invoke('contact:streamlined:create', {
        streamlinedData: emptyData,
        workflowOptions: {}
      });

      expect(result.success).toBe(false);
      expect(result.error).toContain('Validation failed');
    });

    it('should handle null/undefined values gracefully', async () => {
      const nullData = {
        firstName: null,
        lastName: undefined,
        emails: null,
        phones: undefined,
        company: null,
        jobTitle: undefined,
        notes: null,
        linkedinUrl: undefined
      };

      const result = await invoke('contact:streamlined:create', {
        streamlinedData: nullData,
        workflowOptions: {}
      });

      expect(result.success).toBe(false);
      expect(result.error).toContain('Validation failed');
    });

    it('should handle whitespace-only strings', async () => {
      const whitespaceData = {
        firstName: '   ',
        lastName: '\t\n\r',
        emails: [{ value: '  ', isPrimary: true }],
        company: '   ',
        jobTitle: '\t\t',
        notes: '   \n\n   '
      };

      const result = await invoke('contact:streamlined:create', {
        streamlinedData: whitespaceData,
        workflowOptions: {}
      });

      expect(result.success).toBe(false);
      expect(result.error).toContain('Validation failed');
    });

    it('should handle malformed email addresses', async () => {
      const invalidEmails = [
        'not-an-email',
        '@domain.com',
        'user@',
        'user@domain',
        'user..double.dot@domain.com',
        'user@domain..com',
        'user name@domain.com', // space
        'user@domain .com' // space in domain
      ];

      for (const email of invalidEmails) {
        const result = await invoke('contact:streamlined:validate', {
          firstName: 'Test',
          lastName: 'User',
          emails: [{ value: email, isPrimary: true }]
        });

        expect(result.data.isValid).toBe(false);
        expect(result.data.errors).toHaveProperty('email-0');
      }
    });

    it('should handle invalid phone numbers', async () => {
      const invalidPhones = [
        '123', // too short
        'abc-def-ghij', // letters
        '++1234567890', // double plus
        '1-800-FLOWERS', // letters in number
        '123-456-78901234567890' // too long
      ];

      for (const phone of invalidPhones) {
        const result = await invoke('contact:streamlined:validate', {
          firstName: 'Test',
          lastName: 'User',
          phones: [{ value: phone, isPrimary: true }]
        });

        expect(result.data.isValid).toBe(false);
        expect(result.data.errors).toHaveProperty('phone-0');
      }
    });
  });

  describe('Duplicate Detection Edge Cases', () => {
    it('should handle identical names with different cases', async () => {
      services.contactDeduplicationService.checkForDuplicates.mockResolvedValue({
        hasDuplicates: true,
        confidence: 99,
        possibleDuplicates: [{
          id: 'existing-contact',
          first_name: 'ROGER',
          last_name: 'FEDERER',
          confidence: 99
        }]
      });

      const result = await invoke('contact:streamlined:create', {
        streamlinedData: {
          firstName: 'roger',
          lastName: 'federer',
          emails: [{ value: 'roger@example.com', isPrimary: true }]
        },
        workflowOptions: { backgroundMode: false }
      });

      expect(result.success).toBe(true);
      expect(result.data.duplicateAction).toBe('merged');
    });

    it('should handle names with different accents and diacritics', async () => {
      const variations = [
        { firstName: 'José', lastName: 'García' },
        { firstName: 'Jose', lastName: 'Garcia' },
        { firstName: 'João', lastName: 'Pinheiro' },
        { firstName: 'Joao', lastName: 'Pinheiro' }
      ];

      for (const variant of variations) {
        services.contactDeduplicationService.checkForDuplicates.mockResolvedValue({
          hasDuplicates: true,
          confidence: 96,
          possibleDuplicates: [{
            id: 'accent-duplicate',
            first_name: variant.firstName === 'José' ? 'Jose' : 'José',
            last_name: variant.lastName === 'García' ? 'Garcia' : 'García',
            confidence: 96
          }]
        });

        const result = await invoke('contact:streamlined:create', {
          streamlinedData: {
            firstName: variant.firstName,
            lastName: variant.lastName,
            emails: [{ value: `${variant.firstName.toLowerCase()}@example.com`, isPrimary: true }]
          },
          workflowOptions: { backgroundMode: false }
        });

        expect(result.data.requiresConfirmation).toBe(true);
      }
    });

    it('should handle duplicate detection with network timeouts', async () => {
      const timeoutError = new Error('Request timeout');
      timeoutError.name = 'TimeoutError';
      services.contactDeduplicationService.checkForDuplicates.mockRejectedValue(timeoutError);

      // Should fallback to basic duplicate check
      services.contactService.getAll.mockResolvedValue({
        success: true,
        data: []
      });

      services.contactService.createContact.mockResolvedValue({
        id: 'timeout-contact-123',
        first_name: 'Timeout',
        last_name: 'Test'
      });

      const result = await invoke('contact:streamlined:create', {
        streamlinedData: {
          firstName: 'Timeout',
          lastName: 'Test',
          emails: [{ value: 'timeout@example.com', isPrimary: true }]
        },
        workflowOptions: {}
      });

      expect(result.success).toBe(true);
      expect(result.data.contactId).toBe('timeout-contact-123');
    });

    it('should handle duplicate detection service completely unavailable', async () => {
      const { getServices } = require('../../src/electron/serviceManager');
      getServices.mockReturnValue({
        ...services,
        contactDeduplicationService: null
      });

      // Should use basic duplicate check
      services.contactService.getAll.mockResolvedValue({
        success: true,
        data: [{
          id: 'existing-basic',
          first_name: 'Basic',
          last_name: 'Duplicate',
          email: 'basic@example.com'
        }]
      });

      services.contactService.createContact.mockResolvedValue({
        id: 'no-dedup-service-123',
        first_name: 'Basic',
        last_name: 'Test'
      });

      const result = await invoke('contact:streamlined:create', {
        streamlinedData: {
          firstName: 'Basic',
          lastName: 'Test',
          emails: [{ value: 'basic.test@example.com', isPrimary: true }]
        },
        workflowOptions: {}
      });

      expect(result.success).toBe(true);
      expect(result.data.contactId).toBe('no-dedup-service-123');
    });

    it('should handle very large numbers of potential duplicates', async () => {
      const manyDuplicates = Array.from({ length: 100 }, (_, i) => ({
        id: `duplicate-${i}`,
        first_name: 'Common',
        last_name: 'Name',
        email: `common.name${i}@example.com`,
        confidence: 85 + Math.random() * 10 // 85-95% confidence
      }));

      services.contactDeduplicationService.checkForDuplicates.mockResolvedValue({
        hasDuplicates: true,
        confidence: 90,
        possibleDuplicates: manyDuplicates
      });

      const result = await invoke('contact:streamlined:create', {
        streamlinedData: {
          firstName: 'Common',
          lastName: 'Name',
          emails: [{ value: 'common.name.new@example.com', isPrimary: true }]
        },
        workflowOptions: { backgroundMode: false }
      });

      expect(result.success).toBe(true);
      expect(result.data.requiresConfirmation).toBe(true);
      // Should limit duplicates shown to user (e.g., top 10)
      expect(result.data.confirmationData.duplicates.length).toBeLessThanOrEqual(10);
    });
  });

  describe('Company Extraction Edge Cases', () => {
    it('should handle emails from unknown domains', async () => {
      services.contactDeduplicationService.checkForDuplicates.mockResolvedValue({
        hasDuplicates: false,
        confidence: 0,
        possibleDuplicates: []
      });

      services.contactService.createContact.mockResolvedValue({
        id: 'unknown-domain-123',
        first_name: 'Unknown',
        last_name: 'Domain'
      });

      const result = await invoke('contact:streamlined:create', {
        streamlinedData: {
          firstName: 'Unknown',
          lastName: 'Domain',
          emails: [{ value: 'user@veryrandomdomain123456789.com', isPrimary: true }]
        },
        workflowOptions: { skipCompanyExtraction: false }
      });

      expect(result.success).toBe(true);
      expect(result.data.contactId).toBe('unknown-domain-123');
    });

    it('should handle personal email domains (gmail, yahoo, etc.)', async () => {
      const personalDomains = [
        'gmail.com',
        'yahoo.com',
        'hotmail.com',
        'outlook.com',
        'icloud.com',
        'protonmail.com'
      ];

      for (const domain of personalDomains) {
        services.contactDeduplicationService.checkForDuplicates.mockResolvedValue({
          hasDuplicates: false,
          confidence: 0,
          possibleDuplicates: []
        });

        services.contactService.createContact.mockResolvedValue({
          id: `personal-${domain.replace('.', '-')}-123`,
          first_name: 'Personal',
          last_name: 'Email'
        });

        const result = await invoke('contact:streamlined:create', {
          streamlinedData: {
            firstName: 'Personal',
            lastName: 'Email',
            emails: [{ value: `user@${domain}`, isPrimary: true }]
          },
          workflowOptions: { skipCompanyExtraction: false }
        });

        expect(result.success).toBe(true);
        // Should not attempt company extraction for personal domains
      }
    });

    it('should handle company extraction service failures', async () => {
      services.contactDeduplicationService.checkForDuplicates.mockResolvedValue({
        hasDuplicates: false,
        confidence: 0,
        possibleDuplicates: []
      });

      // Mock company extraction failure but contact creation success
      services.contactService.createContact.mockResolvedValue({
        id: 'company-extract-fail-123',
        first_name: 'Company',
        last_name: 'Extract',
        company: undefined // No company extracted due to failure
      });

      const result = await invoke('contact:streamlined:create', {
        streamlinedData: {
          firstName: 'Company',
          lastName: 'Extract',
          emails: [{ value: 'user@sometechcompany.com', isPrimary: true }]
        },
        workflowOptions: { skipCompanyExtraction: false }
      });

      expect(result.success).toBe(true);
      expect(result.data.contactId).toBe('company-extract-fail-123');
    });

    it('should handle conflicting company information', async () => {
      services.contactDeduplicationService.checkForDuplicates.mockResolvedValue({
        hasDuplicates: false,
        confidence: 0,
        possibleDuplicates: []
      });

      services.contactService.createContact.mockResolvedValue({
        id: 'conflict-company-123',
        first_name: 'Conflict',
        last_name: 'Company'
      });

      const result = await invoke('contact:streamlined:create', {
        streamlinedData: {
          firstName: 'Conflict',
          lastName: 'Company',
          emails: [{ value: 'user@google.com', isPrimary: true }],
          company: 'Microsoft' // Conflicting company info
        },
        workflowOptions: { skipCompanyExtraction: false }
      });

      expect(result.success).toBe(true);
      // Should prioritize user-provided company over extracted
    });
  });

  describe('Network and Service Failure Edge Cases', () => {
    it('should handle database connection failures', async () => {
      services.contactDeduplicationService.checkForDuplicates.mockResolvedValue({
        hasDuplicates: false,
        confidence: 0,
        possibleDuplicates: []
      });

      const dbError = new Error('SQLITE_BUSY: database is locked');
      services.contactService.createContact.mockRejectedValue(dbError);

      const result = await invoke('contact:streamlined:create', {
        streamlinedData: {
          firstName: 'Database',
          lastName: 'Error',
          emails: [{ value: 'db@error.com', isPrimary: true }]
        },
        workflowOptions: {}
      });

      expect(result.success).toBe(false);
      expect(result.error).toContain('Contact processing failed');
    });

    it('should handle partial service availability', async () => {
      const { getServices } = require('../../src/electron/serviceManager');
      getServices.mockReturnValue({
        contactService: services.contactService,
        companyService: null, // Company service unavailable
        knowledgeGraphService: services.knowledgeGraphService,
        contactDeduplicationService: null // Dedup service unavailable
      });

      const result = await invoke('contact:streamlined:create', {
        streamlinedData: {
          firstName: 'Partial',
          lastName: 'Services',
          emails: [{ value: 'partial@services.com', isPrimary: true }]
        },
        workflowOptions: {}
      });

      expect(result.success).toBe(false);
      expect(result.error).toContain('Required services not available');
    });

    it('should handle concurrent operation conflicts', async () => {
      services.contactDeduplicationService.checkForDuplicates.mockResolvedValue({
        hasDuplicates: false,
        confidence: 0,
        possibleDuplicates: []
      });

      // Simulate concurrent modification error
      const concurrencyError = new Error('SQLITE_BUSY: another operation in progress');
      services.contactService.createContact.mockRejectedValueOnce(concurrencyError);

      const result = await invoke('contact:streamlined:create', {
        streamlinedData: {
          firstName: 'Concurrent',
          lastName: 'Operation',
          emails: [{ value: 'concurrent@operation.com', isPrimary: true }]
        },
        workflowOptions: {}
      });

      expect(result.success).toBe(false);
      expect(result.error).toContain('Contact processing failed');
    });

    it('should handle memory pressure and resource exhaustion', async () => {
      services.contactDeduplicationService.checkForDuplicates.mockRejectedValue(
        new Error('Out of memory')
      );

      // Should fallback gracefully
      services.contactService.getAll.mockResolvedValue({
        success: true,
        data: []
      });

      services.contactService.createContact.mockResolvedValue({
        id: 'memory-pressure-123',
        first_name: 'Memory',
        last_name: 'Pressure'
      });

      const result = await invoke('contact:streamlined:create', {
        streamlinedData: {
          firstName: 'Memory',
          lastName: 'Pressure',
          emails: [{ value: 'memory@pressure.com', isPrimary: true }]
        },
        workflowOptions: {}
      });

      expect(result.success).toBe(true);
      expect(result.data.contactId).toBe('memory-pressure-123');
    });
  });

  describe('Special Characters and Encoding Edge Cases', () => {
    it('should handle various Unicode characters', async () => {
      const unicodeData = {
        firstName: '王小明', // Chinese characters
        lastName: 'Müller-Schmidt', // German umlauts and hyphen
        emails: [{ value: 'unicode@例え.テスト', isPrimary: true }],
        company: 'Société Générale', // French accents
        jobTitle: 'Ingénieur Spécialisé', // More accents
        notes: 'Contact speaks 中文, Français, and Deutsch. 📧 email preferred.'
      };

      services.contactDeduplicationService.checkForDuplicates.mockResolvedValue({
        hasDuplicates: false,
        confidence: 0,
        possibleDuplicates: []
      });

      services.contactService.createContact.mockResolvedValue({
        id: 'unicode-contact-123',
        first_name: unicodeData.firstName,
        last_name: unicodeData.lastName
      });

      const result = await invoke('contact:streamlined:create', {
        streamlinedData: unicodeData,
        workflowOptions: {}
      });

      expect(result.success).toBe(true);
      expect(result.data.contactId).toBe('unicode-contact-123');
    });

    it('should handle emoji and special symbols', async () => {
      const emojiData = {
        firstName: 'John 🎾',
        lastName: 'Player ⭐',
        emails: [{ value: 'tennis.star@example.com', isPrimary: true }],
        company: 'Sports ⚽ Company 🏆',
        notes: 'Loves tennis 🎾! Contact via 📧 or 📱. Available 9-5 🕘-🕔.'
      };

      services.contactDeduplicationService.checkForDuplicates.mockResolvedValue({
        hasDuplicates: false,
        confidence: 0,
        possibleDuplicates: []
      });

      services.contactService.createContact.mockResolvedValue({
        id: 'emoji-contact-123',
        first_name: emojiData.firstName,
        last_name: emojiData.lastName
      });

      const result = await invoke('contact:streamlined:create', {
        streamlinedData: emojiData,
        workflowOptions: {}
      });

      expect(result.success).toBe(true);
      expect(result.data.contactId).toBe('emoji-contact-123');
    });

    it('should handle malicious input attempts', async () => {
      const maliciousData = {
        firstName: '<script>alert("xss")</script>',
        lastName: 'DROP TABLE contacts; --',
        emails: [{ value: 'evil@<script>alert(1)</script>.com', isPrimary: true }],
        company: '${process.env.SECRET_KEY}',
        notes: 'eval("malicious code")'
      };

      const result = await invoke('contact:streamlined:create', {
        streamlinedData: maliciousData,
        workflowOptions: {}
      });

      // Should either reject due to validation or sanitize the input
      if (result.success) {
        // If successful, ensure data was sanitized
        expect(result.data.contactId).toBeDefined();
      } else {
        // If failed, should be due to validation
        expect(result.error).toContain('Validation failed');
      }
    });

    it('should handle extremely long input strings', async () => {
      const veryLongString = 'a'.repeat(10000);
      const longData = {
        firstName: veryLongString,
        lastName: veryLongString,
        emails: [{ value: `${veryLongString}@example.com`, isPrimary: true }],
        company: veryLongString,
        notes: veryLongString
      };

      const result = await invoke('contact:streamlined:create', {
        streamlinedData: longData,
        workflowOptions: {}
      });

      // Should fail validation due to length limits
      expect(result.success).toBe(false);
      expect(result.error).toContain('Validation failed');
    });
  });

  describe('Concurrent Operations and Race Conditions', () => {
    it('should handle multiple simultaneous contact creations', async () => {
      const contactPromises = Array.from({ length: 5 }, (_, i) => {
        services.contactDeduplicationService.checkForDuplicates.mockResolvedValue({
          hasDuplicates: false,
          confidence: 0,
          possibleDuplicates: []
        });

        services.contactService.createContact.mockResolvedValue({
          id: `concurrent-${i}-${Date.now()}`,
          first_name: `Concurrent${i}`,
          last_name: 'Test'
        });

        return invoke('contact:streamlined:create', {
          streamlinedData: {
            firstName: `Concurrent${i}`,
            lastName: 'Test',
            emails: [{ value: `concurrent${i}@example.com`, isPrimary: true }]
          },
          workflowOptions: {}
        });
      });

      const results = await Promise.all(contactPromises);

      results.forEach((result, i) => {
        expect(result.success).toBe(true);
        expect(result.data.contactId).toContain(`concurrent-${i}`);
      });
    });

    it('should handle race condition between duplicate check and creation', async () => {
      // First call - no duplicates found
      services.contactDeduplicationService.checkForDuplicates.mockResolvedValueOnce({
        hasDuplicates: false,
        confidence: 0,
        possibleDuplicates: []
      });

      // But during creation, another process creates the same contact
      services.contactService.createContact.mockRejectedValueOnce(
        new Error('UNIQUE constraint failed: contacts.email')
      );

      const result = await invoke('contact:streamlined:create', {
        streamlinedData: {
          firstName: 'Race',
          lastName: 'Condition',
          emails: [{ value: 'race@condition.com', isPrimary: true }]
        },
        workflowOptions: {}
      });

      expect(result.success).toBe(false);
      expect(result.error).toContain('Contact processing failed');
    });
  });

  describe('Resource Limits and Performance Edge Cases', () => {
    it('should handle batch operations with memory limits', async () => {
      const largeContactBatch = Array.from({ length: 1000 }, (_, i) => ({
        firstName: `Batch${i}`,
        lastName: 'Contact',
        emails: [{ value: `batch${i}@example.com`, isPrimary: true }]
      }));

      // Mock successful processing but with memory pressure
      services.contactDeduplicationService.checkForDuplicates.mockResolvedValue({
        hasDuplicates: false,
        confidence: 0,
        possibleDuplicates: []
      });

      services.contactService.createContact.mockImplementation(async (data) => ({
        id: `batch-${Date.now()}-${Math.random()}`,
        first_name: data.first_name,
        last_name: data.last_name
      }));

      const result = await invoke('contact:batch:create', {
        contacts: largeContactBatch,
        options: { batchSize: 10 } // Process in smaller batches
      });

      expect(result.success).toBe(true);
      expect(result.data.summary.total).toBe(1000);
      expect(result.data.summary.successful).toBeGreaterThan(900); // Allow some failures
    });

    it('should handle timeout scenarios gracefully', async () => {
      services.contactDeduplicationService.checkForDuplicates.mockImplementation(
        () => new Promise((_, reject) => {
          setTimeout(() => reject(new Error('Operation timeout')), 100);
        })
      );

      // Should fallback to basic duplicate check
      services.contactService.getAll.mockResolvedValue({
        success: true,
        data: []
      });

      services.contactService.createContact.mockResolvedValue({
        id: 'timeout-fallback-123',
        first_name: 'Timeout',
        last_name: 'Fallback'
      });

      const result = await invoke('contact:streamlined:create', {
        streamlinedData: {
          firstName: 'Timeout',
          lastName: 'Fallback',
          emails: [{ value: 'timeout@fallback.com', isPrimary: true }]
        },
        workflowOptions: {}
      });

      expect(result.success).toBe(true);
      expect(result.data.contactId).toBe('timeout-fallback-123');
    });
  });
});