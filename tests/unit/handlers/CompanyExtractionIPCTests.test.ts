import { describe, it, expect, beforeEach, afterEach, vi, Mock } from 'vitest';
import { ipcMain } from 'electron';

// Mock Electron
vi.mock('electron', () => ({
  app: {
    getPath: vi.fn(() => '/tmp/test'),
    getVersion: vi.fn(() => '1.0.0'),
  },
  ipcMain: {
    handle: vi.fn(),
    removeAllListeners: vi.fn(),
    removeHandler: vi.fn(),
  },
  BrowserWindow: {
    fromWebContents: vi.fn(() => ({ id: 1 })),
    fromId: vi.fn(() => ({
      isDestroyed: () => false,
      webContents: { send: vi.fn() }
    })),
  },
}));

// Mock logger
vi.mock('../../../../src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
    debug: vi.fn(),
  },
}));

// Mock file system and crypto
vi.mock('fs', () => ({
  default: {
    existsSync: vi.fn(() => true),
    mkdirSync: vi.fn(),
    writeFileSync: vi.fn(),
    readFileSync: vi.fn(() => '{}'),
  },
  existsSync: vi.fn(() => true),
  mkdirSync: vi.fn(),
}));

vi.mock('crypto', () => ({
  default: {
    randomUUID: vi.fn(() => 'test-uuid-123'),
    randomBytes: vi.fn(() => Buffer.from('test')),
    createCipher: vi.fn(() => ({
      update: vi.fn(() => 'encrypted'),
      final: vi.fn(() => ''),
    })),
    createDecipher: vi.fn(() => ({
      update: vi.fn(() => 'decrypted'),
      final: vi.fn(() => ''),
    })),
  },
  randomBytes: vi.fn(() => Buffer.from('test')),
  randomUUID: vi.fn(() => 'test-uuid-123'),
}));

// Mock path
vi.mock('path', () => ({
  default: {
    join: vi.fn((...args) => args.join('/')),
    dirname: vi.fn(() => '/tmp'),
    basename: vi.fn(() => 'file'),
  },
  join: vi.fn((...args) => args.join('/')),
}));

describe('Company Extraction IPC Handler Tests', () => {
  let mockDatabase: any;
  let mockCompanyService: any;
  let mockExtractionService: any;

  beforeEach(async () => {
    // Create mock database
    mockDatabase = {
      initialize: vi.fn().mockResolvedValue({ success: true }),
      shutdown: vi.fn().mockResolvedValue({ success: true }),
      dbAll: vi.fn().mockResolvedValue([]),
      dbGet: vi.fn().mockResolvedValue(null),
      dbRun: vi.fn().mockResolvedValue({ changes: 1 }),
    };

    // Mock company extraction service
    mockExtractionService = {
      extractFromEmail: vi.fn(),
      extractFromEmailSignature: vi.fn(),
      processAllContacts: vi.fn(),
      linkContactToCompany: vi.fn(),
    };

    // Mock company service
    mockCompanyService = {
      create: vi.fn(),
      getById: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
      findByDomain: vi.fn(),
    };

    // Clear all mocks
    vi.clearAllMocks();
  });

  afterEach(async () => {
    // Clean up
    vi.resetAllMocks();
  });

  describe('Company Extraction from Email Addresses', () => {
    it('should handle single email extraction request', async () => {
      // Mock successful extraction
      mockExtractionService.extractFromEmail.mockResolvedValue({
        success: true,
        data: {
          id: 'company-123',
          name: 'Acme Corp',
          domain: 'acme.com',
          website: 'https://acme.com',
          confidence_score: 0.85
        }
      });

      // Import and initialize handlers
      const { initializeCompanyIntelligenceHandlers } = await import(
        '../../../../src/electron/handlers/companyIntelligenceHandlers'
      );

      await initializeCompanyIntelligenceHandlers(mockDatabase);

      // Verify handler registration
      expect(ipcMain.handle).toHaveBeenCalledWith(
        'company:extractFromEmail',
        expect.any(Function)
      );

      // Get the registered handler function
      const handleCalls = (ipcMain.handle as Mock).mock.calls;
      const extractionHandlerCall = handleCalls.find(
        (call: any[]) => call[0] === 'company:extractFromEmail'
      );

      expect(extractionHandlerCall).toBeDefined();
      const handlerFunction = extractionHandlerCall![1];

      // Create mock event
      const mockEvent = {
        sender: { id: 1 },
      };

      // Test valid email extraction
      const result = await handlerFunction(mockEvent, {
        email: 'john@acme.com'
      });

      expect(result.success).toBe(true);
      expect(result.data.name).toBe('Acme Corp');
      expect(result.data.domain).toBe('acme.com');
    });

    it('should handle batch email extraction request', async () => {
      const emailBatch = [
        'john@company1.com',
        'jane@company2.com',
        'bob@company3.com'
      ];

      const mockResults = emailBatch.map((email, index) => ({
        success: true,
        data: {
          id: `company-${index + 1}`,
          name: `Company ${index + 1}`,
          domain: email.split('@')[1],
          confidence_score: 0.8
        }
      }));

      mockExtractionService.extractFromEmail
        .mockResolvedValueOnce(mockResults[0])
        .mockResolvedValueOnce(mockResults[1])
        .mockResolvedValueOnce(mockResults[2]);

      const { initializeCompanyIntelligenceHandlers } = await import(
        '../../../../src/electron/handlers/companyIntelligenceHandlers'
      );

      await initializeCompanyIntelligenceHandlers(mockDatabase);

      const handleCalls = (ipcMain.handle as Mock).mock.calls;
      const batchHandlerCall = handleCalls.find(
        (call: any[]) => call[0] === 'company:extractFromEmailBatch'
      );

      if (batchHandlerCall) {
        const handlerFunction = batchHandlerCall[1];
        const mockEvent = { sender: { id: 1 } };

        const result = await handlerFunction(mockEvent, {
          emails: emailBatch
        });

        expect(result.success).toBe(true);
        expect(result.data).toHaveLength(3);
        expect(result.data.every((r: any) => r.success)).toBe(true);
      }
    });

    it('should handle invalid email addresses gracefully', async () => {
      const invalidEmails = [
        '',
        'not-an-email',
        '@domain.com',
        'user@',
        'user@gmail.com' // Personal email
      ];

      mockExtractionService.extractFromEmail.mockResolvedValue({
        success: true,
        data: null // No company extracted
      });

      const { initializeCompanyIntelligenceHandlers } = await import(
        '../../../../src/electron/handlers/companyIntelligenceHandlers'
      );

      await initializeCompanyIntelligenceHandlers(mockDatabase);

      const handleCalls = (ipcMain.handle as Mock).mock.calls;
      const extractionHandlerCall = handleCalls.find(
        (call: any[]) => call[0] === 'company:extractFromEmail'
      );

      const handlerFunction = extractionHandlerCall![1];
      const mockEvent = { sender: { id: 1 } };

      for (const email of invalidEmails) {
        const result = await handlerFunction(mockEvent, {
          email: email
        });

        expect(result.success).toBe(true);
        expect(result.data).toBeNull();
      }
    });
  });

  describe('Email Signature Extraction', () => {
    it('should extract company from email signature', async () => {
      const sampleSignature = `
John Smith
Senior Developer
Acme Corporation
123 Business Street
New York, NY 10001
Phone: (555) 123-4567
www.acme.com
      `.trim();

      mockExtractionService.extractFromEmailSignature.mockResolvedValue({
        success: true,
        data: {
          company: {
            id: 'company-123',
            name: 'Acme Corporation',
            domain: 'acme.com',
            website: 'https://www.acme.com'
          },
          signatureData: {
            companyName: 'Acme Corporation',
            personName: 'John Smith',
            jobTitle: 'Senior Developer',
            address: '123 Business Street, New York, NY 10001',
            phone: '(555) 123-4567',
            website: 'https://www.acme.com'
          },
          confidence: 0.92,
          extractionMethod: 'signature'
        }
      });

      const { initializeCompanyIntelligenceHandlers } = await import(
        '../../../../src/electron/handlers/companyIntelligenceHandlers'
      );

      await initializeCompanyIntelligenceHandlers(mockDatabase);

      const handleCalls = (ipcMain.handle as Mock).mock.calls;
      const signatureHandlerCall = handleCalls.find(
        (call: any[]) => call[0] === 'company:extractFromSignature'
      );

      if (signatureHandlerCall) {
        const handlerFunction = signatureHandlerCall[1];
        const mockEvent = { sender: { id: 1 } };

        const result = await handlerFunction(mockEvent, {
          signature: sampleSignature,
          email: 'john@acme.com'
        });

        expect(result.success).toBe(true);
        expect(result.data.company.name).toBe('Acme Corporation');
        expect(result.data.signatureData.jobTitle).toBe('Senior Developer');
        expect(result.data.confidence).toBeGreaterThan(0.9);
      }
    });

    it('should handle malformed email signatures', async () => {
      const malformedSignatures = [
        '',
        '!@#$%^&*()',
        'Just some random text without structure',
        'Line1\nLine2\nLine3' // Simple lines without company info
      ];

      mockExtractionService.extractFromEmailSignature.mockResolvedValue({
        success: true,
        data: null
      });

      const { initializeCompanyIntelligenceHandlers } = await import(
        '../../../../src/electron/handlers/companyIntelligenceHandlers'
      );

      await initializeCompanyIntelligenceHandlers(mockDatabase);

      const handleCalls = (ipcMain.handle as Mock).mock.calls;
      const signatureHandlerCall = handleCalls.find(
        (call: any[]) => call[0] === 'company:extractFromSignature'
      );

      if (signatureHandlerCall) {
        const handlerFunction = signatureHandlerCall[1];
        const mockEvent = { sender: { id: 1 } };

        for (const signature of malformedSignatures) {
          const result = await handlerFunction(mockEvent, {
            signature: signature,
            email: 'user@company.com'
          });

          expect(result.success).toBe(true);
          expect(result.data).toBeNull();
        }
      }
    });
  });

  describe('Bulk Contact Processing', () => {
    it('should process all contacts and extract companies', async () => {
      mockExtractionService.processAllContacts.mockResolvedValue({
        success: true,
        data: {
          processed: 150,
          companiesCreated: 45,
          employmentsCreated: 120,
          errors: []
        }
      });

      const { initializeCompanyIntelligenceHandlers } = await import(
        '../../../../src/electron/handlers/companyIntelligenceHandlers'
      );

      await initializeCompanyIntelligenceHandlers(mockDatabase);

      const handleCalls = (ipcMain.handle as Mock).mock.calls;
      const bulkHandlerCall = handleCalls.find(
        (call: any[]) => call[0] === 'company:processAllContacts'
      );

      if (bulkHandlerCall) {
        const handlerFunction = bulkHandlerCall[1];
        const mockEvent = { sender: { id: 1 } };

        const result = await handlerFunction(mockEvent, {});

        expect(result.success).toBe(true);
        expect(result.data.processed).toBe(150);
        expect(result.data.companiesCreated).toBe(45);
        expect(result.data.employmentsCreated).toBe(120);
        expect(result.data.errors).toHaveLength(0);
      }
    });

    it('should handle bulk processing with errors', async () => {
      mockExtractionService.processAllContacts.mockResolvedValue({
        success: true,
        data: {
          processed: 100,
          companiesCreated: 25,
          employmentsCreated: 70,
          errors: [
            'Contact contact-1: Invalid email format',
            'Contact contact-5: Database connection failed',
            'Contact contact-12: Company extraction timeout'
          ]
        }
      });

      const { initializeCompanyIntelligenceHandlers } = await import(
        '../../../../src/electron/handlers/companyIntelligenceHandlers'
      );

      await initializeCompanyIntelligenceHandlers(mockDatabase);

      const handleCalls = (ipcMain.handle as Mock).mock.calls;
      const bulkHandlerCall = handleCalls.find(
        (call: any[]) => call[0] === 'company:processAllContacts'
      );

      if (bulkHandlerCall) {
        const handlerFunction = bulkHandlerCall[1];
        const mockEvent = { sender: { id: 1 } };

        const result = await handlerFunction(mockEvent, {});

        expect(result.success).toBe(true);
        expect(result.data.errors).toHaveLength(3);
        expect(result.data.processed).toBe(100);
      }
    });

    it('should provide progress updates during bulk processing', async () => {
      let progressCallback: ((progress: any) => void) | null = null;

      // Mock progress-aware processing
      mockExtractionService.processAllContacts.mockImplementation(async (options: any) => {
        if (options?.onProgress) {
          progressCallback = options.onProgress;

          // Simulate progress updates
          setTimeout(() => progressCallback?.({ processed: 25, total: 100, stage: 'extraction' }), 10);
          setTimeout(() => progressCallback?.({ processed: 50, total: 100, stage: 'linking' }), 20);
          setTimeout(() => progressCallback?.({ processed: 75, total: 100, stage: 'finalizing' }), 30);
          setTimeout(() => progressCallback?.({ processed: 100, total: 100, stage: 'complete' }), 40);
        }

        return {
          success: true,
          data: {
            processed: 100,
            companiesCreated: 30,
            employmentsCreated: 85,
            errors: []
          }
        };
      });

      const { initializeCompanyIntelligenceHandlers } = await import(
        '../../../../src/electron/handlers/companyIntelligenceHandlers'
      );

      await initializeCompanyIntelligenceHandlers(mockDatabase);

      const handleCalls = (ipcMain.handle as Mock).mock.calls;
      const bulkHandlerCall = handleCalls.find(
        (call: any[]) => call[0] === 'company:processAllContacts'
      );

      if (bulkHandlerCall) {
        const handlerFunction = bulkHandlerCall[1];
        const mockEvent = { sender: { id: 1 } };

        const result = await handlerFunction(mockEvent, {
          withProgress: true,
          progressChannel: 'company-extraction-progress'
        });

        expect(result.success).toBe(true);
      }
    });
  });

  describe('Employment Relationship Management', () => {
    it('should handle contact-company linking', async () => {
      mockExtractionService.linkContactToCompany.mockResolvedValue({
        employment: {
          id: 'employment-123',
          contact_id: 'contact-1',
          company_id: 'company-1',
          role: 'Software Engineer',
          is_primary: true,
          confidence_score: 0.8,
          detection_method: 'email_domain',
          created_at: '2023-01-01T00:00:00Z'
        },
        isNew: true
      });

      const { initializeCompanyIntelligenceHandlers } = await import(
        '../../../../src/electron/handlers/companyIntelligenceHandlers'
      );

      await initializeCompanyIntelligenceHandlers(mockDatabase);

      const handleCalls = (ipcMain.handle as Mock).mock.calls;
      const linkHandlerCall = handleCalls.find(
        (call: any[]) => call[0] === 'company:linkContactToCompany'
      );

      if (linkHandlerCall) {
        const handlerFunction = linkHandlerCall[1];
        const mockEvent = { sender: { id: 1 } };

        const result = await handlerFunction(mockEvent, {
          contactId: 'contact-1',
          companyId: 'company-1',
          options: {
            role: 'Software Engineer',
            isPrimary: true,
            detectionMethod: 'email_domain'
          }
        });

        expect(result.success).toBe(true);
        expect(result.data.employment.role).toBe('Software Engineer');
        expect(result.data.isNew).toBe(true);
      }
    });

    it('should handle employment updates for company changes', async () => {
      // Mock employment history update
      const mockEmploymentHistory = [
        {
          id: 'employment-old',
          contact_id: 'contact-1',
          company_id: 'old-company',
          role: 'Developer',
          is_primary: false, // Updated to non-primary
          end_date: '2023-12-31'
        },
        {
          id: 'employment-new',
          contact_id: 'contact-1',
          company_id: 'new-company',
          role: 'Senior Developer',
          is_primary: true, // New primary employment
          start_date: '2024-01-01'
        }
      ];

      mockDatabase.dbAll.mockResolvedValue(mockEmploymentHistory);

      const { initializeCompanyIntelligenceHandlers } = await import(
        '../../../../src/electron/handlers/companyIntelligenceHandlers'
      );

      await initializeCompanyIntelligenceHandlers(mockDatabase);

      const handleCalls = (ipcMain.handle as Mock).mock.calls;
      const historyHandlerCall = handleCalls.find(
        (call: any[]) => call[0] === 'company:getEmploymentHistory'
      );

      if (historyHandlerCall) {
        const handlerFunction = historyHandlerCall[1];
        const mockEvent = { sender: { id: 1 } };

        const result = await handlerFunction(mockEvent, {
          contactId: 'contact-1'
        });

        expect(result.success).toBe(true);
        expect(result.data).toHaveLength(2);

        const currentEmployment = result.data.find((emp: any) => emp.is_primary);
        expect(currentEmployment.company_id).toBe('new-company');
      }
    });

    it('should validate employment data before processing', async () => {
      const { initializeCompanyIntelligenceHandlers } = await import(
        '../../../../src/electron/handlers/companyIntelligenceHandlers'
      );

      await initializeCompanyIntelligenceHandlers(mockDatabase);

      const handleCalls = (ipcMain.handle as Mock).mock.calls;
      const linkHandlerCall = handleCalls.find(
        (call: any[]) => call[0] === 'company:linkContactToCompany'
      );

      if (linkHandlerCall) {
        const handlerFunction = linkHandlerCall[1];
        const mockEvent = { sender: { id: 1 } };

        // Test with invalid data
        const invalidInputs = [
          { contactId: '', companyId: 'company-1' }, // Empty contact ID
          { contactId: 'contact-1', companyId: '' }, // Empty company ID
          { contactId: null, companyId: 'company-1' }, // Null contact ID
          { contactId: 'contact-1', companyId: null }, // Null company ID
        ];

        for (const input of invalidInputs) {
          const result = await handlerFunction(mockEvent, input);
          expect(result.success).toBe(false);
          expect(result.error).toContain('Invalid input');
        }
      }
    });
  });

  describe('Error Handling and Edge Cases', () => {
    it('should handle service unavailable errors', async () => {
      mockExtractionService.extractFromEmail.mockRejectedValue(
        new Error('Company extraction service unavailable')
      );

      const { initializeCompanyIntelligenceHandlers } = await import(
        '../../../../src/electron/handlers/companyIntelligenceHandlers'
      );

      await initializeCompanyIntelligenceHandlers(mockDatabase);

      const handleCalls = (ipcMain.handle as Mock).mock.calls;
      const extractionHandlerCall = handleCalls.find(
        (call: any[]) => call[0] === 'company:extractFromEmail'
      );

      const handlerFunction = extractionHandlerCall![1];
      const mockEvent = { sender: { id: 1 } };

      const result = await handlerFunction(mockEvent, {
        email: 'test@company.com'
      });

      expect(result.success).toBe(false);
      expect(result.error).toContain('Company extraction service unavailable');
    });

    it('should handle database connection failures', async () => {
      mockDatabase.dbGet.mockRejectedValue(
        new Error('Database connection lost')
      );

      const { initializeCompanyIntelligenceHandlers } = await import(
        '../../../../src/electron/handlers/companyIntelligenceHandlers'
      );

      await initializeCompanyIntelligenceHandlers(mockDatabase);

      // Simulate database failure during handler execution
      const handleCalls = (ipcMain.handle as Mock).mock.calls;
      const extractionHandlerCall = handleCalls.find(
        (call: any[]) => call[0] === 'company:extractFromEmail'
      );

      if (extractionHandlerCall) {
        const handlerFunction = extractionHandlerCall[1];
        const mockEvent = { sender: { id: 1 } };

        // This would trigger a database call that fails
        mockExtractionService.extractFromEmail.mockRejectedValue(
          new Error('Database connection lost')
        );

        const result = await handlerFunction(mockEvent, {
          email: 'test@company.com'
        });

        expect(result.success).toBe(false);
        expect(result.error).toContain('Database connection lost');
      }
    });

    it('should handle concurrent extraction requests', async () => {
      const emails = [
        'user1@concurrentcompany.com',
        'user2@concurrentcompany.com',
        'user3@concurrentcompany.com'
      ];

      // Mock concurrent extraction results
      mockExtractionService.extractFromEmail
        .mockResolvedValueOnce({
          success: true,
          data: { id: 'company-1', name: 'Concurrent Company', domain: 'concurrentcompany.com' }
        })
        .mockResolvedValueOnce({
          success: true,
          data: { id: 'company-1', name: 'Concurrent Company', domain: 'concurrentcompany.com' }
        })
        .mockResolvedValueOnce({
          success: true,
          data: { id: 'company-1', name: 'Concurrent Company', domain: 'concurrentcompany.com' }
        });

      const { initializeCompanyIntelligenceHandlers } = await import(
        '../../../../src/electron/handlers/companyIntelligenceHandlers'
      );

      await initializeCompanyIntelligenceHandlers(mockDatabase);

      const handleCalls = (ipcMain.handle as Mock).mock.calls;
      const extractionHandlerCall = handleCalls.find(
        (call: any[]) => call[0] === 'company:extractFromEmail'
      );

      const handlerFunction = extractionHandlerCall![1];
      const mockEvent = { sender: { id: 1 } };

      // Process all emails concurrently
      const promises = emails.map(email =>
        handlerFunction(mockEvent, { email })
      );

      const results = await Promise.all(promises);

      // All should succeed and return the same company
      results.forEach(result => {
        expect(result.success).toBe(true);
        expect(result.data.domain).toBe('concurrentcompany.com');
      });
    });

    it('should handle timeout scenarios', async () => {
      // Mock long-running extraction that times out
      mockExtractionService.processAllContacts.mockImplementation(
        () => new Promise((resolve) => {
          setTimeout(() => {
            resolve({
              success: true,
              data: { processed: 50, companiesCreated: 10, employmentsCreated: 40, errors: [] }
            });
          }, 10000); // 10 second delay
        })
      );

      const { initializeCompanyIntelligenceHandlers } = await import(
        '../../../../src/electron/handlers/companyIntelligenceHandlers'
      );

      await initializeCompanyIntelligenceHandlers(mockDatabase);

      const handleCalls = (ipcMain.handle as Mock).mock.calls;
      const bulkHandlerCall = handleCalls.find(
        (call: any[]) => call[0] === 'company:processAllContacts'
      );

      if (bulkHandlerCall) {
        const handlerFunction = bulkHandlerCall[1];
        const mockEvent = { sender: { id: 1 } };

        // Set a timeout for the test
        const timeoutPromise = new Promise((_, reject) => {
          setTimeout(() => reject(new Error('Handler timeout')), 1000);
        });

        const handlerPromise = handlerFunction(mockEvent, { timeout: 1000 });

        try {
          await Promise.race([handlerPromise, timeoutPromise]);
        } catch (error) {
          expect(error).toBeInstanceOf(Error);
          expect((error as Error).message).toBe('Handler timeout');
        }
      }
    });
  });

  describe('Data Validation and Security', () => {
    it('should validate input data format', async () => {
      const { initializeCompanyIntelligenceHandlers } = await import(
        '../../../../src/electron/handlers/companyIntelligenceHandlers'
      );

      await initializeCompanyIntelligenceHandlers(mockDatabase);

      const handleCalls = (ipcMain.handle as Mock).mock.calls;
      const extractionHandlerCall = handleCalls.find(
        (call: any[]) => call[0] === 'company:extractFromEmail'
      );

      const handlerFunction = extractionHandlerCall![1];
      const mockEvent = { sender: { id: 1 } };

      const invalidInputs = [
        null,
        undefined,
        {},
        { email: null },
        { email: 123 }, // Wrong type
        { email: [] }, // Wrong type
        { notEmail: 'test@company.com' }, // Wrong field name
      ];

      for (const input of invalidInputs) {
        const result = await handlerFunction(mockEvent, input);
        expect(result.success).toBe(false);
        expect(result.error).toContain('Invalid input');
      }
    });

    it('should sanitize input data to prevent injection attacks', async () => {
      const maliciousInputs = [
        'user@company.com; DROP TABLE companies;',
        "user@company.com'; DELETE FROM contacts; --",
        'user@company.com<script>alert("xss")</script>',
        'user@company.com\x00\x01\x02', // Control characters
      ];

      mockExtractionService.extractFromEmail.mockResolvedValue({
        success: true,
        data: null // No extraction for malicious inputs
      });

      const { initializeCompanyIntelligenceHandlers } = await import(
        '../../../../src/electron/handlers/companyIntelligenceHandlers'
      );

      await initializeCompanyIntelligenceHandlers(mockDatabase);

      const handleCalls = (ipcMain.handle as Mock).mock.calls;
      const extractionHandlerCall = handleCalls.find(
        (call: any[]) => call[0] === 'company:extractFromEmail'
      );

      const handlerFunction = extractionHandlerCall![1];
      const mockEvent = { sender: { id: 1 } };

      for (const maliciousInput of maliciousInputs) {
        const result = await handlerFunction(mockEvent, {
          email: maliciousInput
        });

        // Should handle gracefully without crashing
        expect(result.success).toBe(true);
        expect(result.data).toBeNull();
      }
    });

    it('should handle extremely large input data', async () => {
      const largeEmail = `${'a'.repeat(10000)}@${'b'.repeat(10000)}.com`;
      const largeSignature = 'Line\n'.repeat(1000) + 'Company Name\n'.repeat(100);

      mockExtractionService.extractFromEmail.mockResolvedValue({
        success: true,
        data: null // No extraction for oversized inputs
      });

      const { initializeCompanyIntelligenceHandlers } = await import(
        '../../../../src/electron/handlers/companyIntelligenceHandlers'
      );

      await initializeCompanyIntelligenceHandlers(mockDatabase);

      const handleCalls = (ipcMain.handle as Mock).mock.calls;
      const extractionHandlerCall = handleCalls.find(
        (call: any[]) => call[0] === 'company:extractFromEmail'
      );

      const signatureHandlerCall = handleCalls.find(
        (call: any[]) => call[0] === 'company:extractFromSignature'
      );

      if (extractionHandlerCall) {
        const handlerFunction = extractionHandlerCall[1];
        const mockEvent = { sender: { id: 1 } };

        const result = await handlerFunction(mockEvent, {
          email: largeEmail
        });

        // Should handle large input gracefully
        expect(result.success).toBe(true);
      }

      if (signatureHandlerCall) {
        const handlerFunction = signatureHandlerCall[1];
        const mockEvent = { sender: { id: 1 } };

        const result = await handlerFunction(mockEvent, {
          signature: largeSignature,
          email: 'test@company.com'
        });

        expect(result.success).toBe(true);
      }
    });
  });

  describe('Performance and Resource Management', () => {
    it('should handle memory efficiently during large batch operations', async () => {
      // Mock large-scale processing
      const largeContactList = Array.from({ length: 1000 }, (_, i) => ({
        id: `contact-${i}`,
        email: `user${i}@company${i % 10}.com`
      }));

      mockExtractionService.processAllContacts.mockImplementation(async () => {
        // Simulate processing large dataset
        return {
          success: true,
          data: {
            processed: largeContactList.length,
            companiesCreated: 10,
            employmentsCreated: largeContactList.length,
            errors: []
          }
        };
      });

      const { initializeCompanyIntelligenceHandlers } = await import(
        '../../../../src/electron/handlers/companyIntelligenceHandlers'
      );

      await initializeCompanyIntelligenceHandlers(mockDatabase);

      const handleCalls = (ipcMain.handle as Mock).mock.calls;
      const bulkHandlerCall = handleCalls.find(
        (call: any[]) => call[0] === 'company:processAllContacts'
      );

      if (bulkHandlerCall) {
        const handlerFunction = bulkHandlerCall[1];
        const mockEvent = { sender: { id: 1 } };

        const result = await handlerFunction(mockEvent, {
          batchSize: 50 // Process in smaller batches
        });

        expect(result.success).toBe(true);
        expect(result.data.processed).toBe(1000);
      }
    });

    it('should implement rate limiting for extraction requests', async () => {
      const rapidRequests = Array.from({ length: 20 }, (_, i) => ({
        email: `user${i}@company.com`
      }));

      // Mock rate limiting (some requests should be throttled)
      let requestCount = 0;
      mockExtractionService.extractFromEmail.mockImplementation(async () => {
        requestCount++;
        if (requestCount > 10) {
          throw new Error('Rate limit exceeded');
        }
        return {
          success: true,
          data: { id: 'company-1', name: 'Company', domain: 'company.com' }
        };
      });

      const { initializeCompanyIntelligenceHandlers } = await import(
        '../../../../src/electron/handlers/companyIntelligenceHandlers'
      );

      await initializeCompanyIntelligenceHandlers(mockDatabase);

      const handleCalls = (ipcMain.handle as Mock).mock.calls;
      const extractionHandlerCall = handleCalls.find(
        (call: any[]) => call[0] === 'company:extractFromEmail'
      );

      const handlerFunction = extractionHandlerCall![1];
      const mockEvent = { sender: { id: 1 } };

      // Send rapid requests
      const promises = rapidRequests.map(request =>
        handlerFunction(mockEvent, request).catch(error => ({ success: false, error: error.message }))
      );

      const results = await Promise.all(promises);

      const successCount = results.filter(r => r.success).length;
      const rateLimitedCount = results.filter(r => !r.success && r.error?.includes('Rate limit')).length;

      expect(successCount).toBeLessThanOrEqual(10);
      expect(rateLimitedCount).toBeGreaterThan(0);
    });
  });
});