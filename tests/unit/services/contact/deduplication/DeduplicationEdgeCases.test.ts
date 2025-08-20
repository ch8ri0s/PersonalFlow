import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import { ContactDeduplicationService } from '../../../../../src/services/contact/ContactDeduplicationService';
import { FuzzyMatchingStrategy } from '../../../../../src/services/contact/deduplication/strategies/FuzzyMatchingStrategy';
import { ContactVectorDeduplicationService } from '../../../../../src/services/contact/ContactVectorDeduplicationService';
import { Contact } from '../../../../../src/types';
import { UnifiedContactFormData } from '../../../../../src/renderer/src/types/UnifiedContactModal';

// Mock the logger
vi.mock('../../../../../src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    debug: vi.fn(),
    warn: vi.fn(),
    error: vi.fn()
  }
}));

describe('Deduplication Edge Cases and Error Handling', () => {
  let deduplicationService: ContactDeduplicationService;
  let mockServices: any;

  beforeEach(async () => {
    mockServices = {
      promptManager: {
        getPrompt: vi.fn().mockResolvedValue('CONFIDENCE_THRESHOLD: 75\nTest prompt'),
        updatePrompt: vi.fn().mockResolvedValue(undefined)
      },
      aiService: {
        generateResponse: vi.fn().mockResolvedValue({
          success: true,
          data: { possibleDuplicates: [], reasoning: 'AI analysis' }
        })
      },
      contactService: {
        getAll: vi.fn().mockResolvedValue([
          {
            id: 'test-1',
            first_name: 'John',
            last_name: 'Doe',
            email: 'john@example.com',
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString()
          }
        ]),
        getById: vi.fn().mockImplementation((id: string) => ({
          id,
          first_name: 'Test',
          last_name: 'Contact',
          email: `${id}@example.com`
        }))
      },
      vectorService: null,
      embeddingsService: null,
      monitoringService: null
    };

    deduplicationService = new ContactDeduplicationService(
      mockServices.promptManager,
      mockServices.aiService,
      mockServices.contactService,
      mockServices.monitoringService,
      mockServices.vectorService,
      mockServices.embeddingsService,
      null
    );

    await deduplicationService.initialize();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  // Helper functions
  const createFormData = (overrides: Partial<UnifiedContactFormData> = {}): UnifiedContactFormData => ({
    firstName: 'Test',
    lastName: 'User',
    displayName: 'Test User',
    emails: [{ value: 'test@example.com', label: 'work', isPrimary: true }],
    phones: [{ value: '+1-555-0123', label: 'mobile', isPrimary: true }],
    addresses: [],
    company: 'Test Corp',
    jobTitle: 'Tester',
    linkedinUrl: '',
    notes: '',
    tags: [],
    ...overrides
  });

  describe('malformed and corrupted data handling', () => {
    it('should handle completely null contact form data', async () => {
      const result = await deduplicationService.checkForDuplicates(null as any);

      expect(result.hasDuplicates).toBe(false);
      expect(result.confidence).toBe(0);
      expect(result.reasoning).toContain('No name provided');
    });

    it('should handle undefined contact form data', async () => {
      const result = await deduplicationService.checkForDuplicates(undefined as any);

      expect(result.hasDuplicates).toBe(false);
      expect(result.confidence).toBe(0);
    });

    it('should handle contact with circular references', async () => {
      const circularContact: any = createFormData();
      circularContact.self = circularContact; // Create circular reference

      const result = await deduplicationService.checkForDuplicates(circularContact);

      expect(result).toHaveProperty('hasDuplicates');
      expect(result).toHaveProperty('confidence');
    });

    it('should handle extremely long field values', async () => {
      const longString = 'a'.repeat(10000);
      const longFieldContact = createFormData({
        firstName: longString,
        lastName: longString,
        company: longString
      });

      const result = await deduplicationService.checkForDuplicates(longFieldContact);

      expect(result).toHaveProperty('hasDuplicates');
      expect(result).toHaveProperty('confidence');
    });

    it('should handle special characters and Unicode', async () => {
      const specialCharsContact = createFormData({
        firstName: '🚀💎✨',
        lastName: '中文测试',
        emails: [{ value: 'test@測試.com', label: 'work', isPrimary: true }],
        company: 'Тест Компания'
      });

      const result = await deduplicationService.checkForDuplicates(specialCharsContact);

      expect(result).toHaveProperty('hasDuplicates');
      expect(result).toHaveProperty('confidence');
    });

    it('should handle contacts with only whitespace', async () => {
      const whitespaceContact = createFormData({
        firstName: '   ',
        lastName: '\t\n',
        emails: [{ value: '  ', label: 'work', isPrimary: true }],
        company: ''
      });

      const result = await deduplicationService.checkForDuplicates(whitespaceContact);

      expect(result.hasDuplicates).toBe(false);
      expect(result.reasoning).toContain('No name provided');
    });

    it('should handle arrays with mixed data types', async () => {
      const mixedArrayContact = createFormData({
        emails: [
          { value: 'valid@email.com', label: 'work', isPrimary: true },
          null as any,
          undefined as any,
          { value: '', label: '', isPrimary: false },
          'invalid-string' as any
        ],
        phones: [
          null as any,
          { value: '+1-555-0123', label: 'mobile', isPrimary: true },
          42 as any
        ]
      });

      const result = await deduplicationService.checkForDuplicates(mixedArrayContact);

      expect(result).toHaveProperty('hasDuplicates');
      expect(result).toHaveProperty('confidence');
    });
  });

  describe('service failure scenarios', () => {
    it('should handle database connection timeouts', async () => {
      mockServices.contactService.getAll.mockImplementation(() => 
        new Promise((_, reject) => 
          setTimeout(() => reject(new Error('Connection timeout')), 100)
        )
      );

      const result = await deduplicationService.checkForDuplicates(createFormData());

      expect(result.hasDuplicates).toBe(false);
      expect(result.confidence).toBe(0);
    });

    it('should handle AI service rate limiting', async () => {
      mockServices.aiService.generateResponse.mockResolvedValue({
        success: false,
        error: 'Rate limit exceeded',
        retryAfter: 60
      });

      const result = await deduplicationService.checkForDuplicates(createFormData());

      expect(result.reasoning).toContain('[FuzzyMatching]');
    });

    it('should handle partial service failures gracefully', async () => {
      // Prompt manager fails
      mockServices.promptManager.getPrompt.mockRejectedValue(new Error('Prompt service down'));
      
      const result = await deduplicationService.checkForDuplicates(createFormData());

      expect(result).toHaveProperty('hasDuplicates');
      expect(result).toHaveProperty('confidence');
    });

    it('should handle memory pressure scenarios', async () => {
      // Simulate memory pressure by having services throw out-of-memory errors
      mockServices.contactService.getAll.mockRejectedValue(new Error('JavaScript heap out of memory'));

      const result = await deduplicationService.checkForDuplicates(createFormData());

      expect(result.hasDuplicates).toBe(false);
      expect(result.confidence).toBe(0);
    });

    it('should handle network interruptions', async () => {
      let callCount = 0;
      mockServices.aiService.generateResponse.mockImplementation(() => {
        callCount++;
        if (callCount <= 2) {
          return Promise.reject(new Error('Network error'));
        }
        return Promise.resolve({
          success: true,
          data: { possibleDuplicates: [], reasoning: 'Success after retries' }
        });
      });

      const result = await deduplicationService.checkForDuplicates(createFormData());

      // Should fall back to fuzzy matching when AI fails
      expect(result.reasoning).toContain('[FuzzyMatching]');
    });
  });

  describe('concurrent access and race conditions', () => {
    it('should handle simultaneous duplicate checks', async () => {
      const contact1 = createFormData({ firstName: 'User1' });
      const contact2 = createFormData({ firstName: 'User2' });
      const contact3 = createFormData({ firstName: 'User3' });

      const promises = [
        deduplicationService.checkForDuplicates(contact1),
        deduplicationService.checkForDuplicates(contact2),
        deduplicationService.checkForDuplicates(contact3)
      ];

      const results = await Promise.all(promises);

      results.forEach(result => {
        expect(result).toHaveProperty('hasDuplicates');
        expect(result).toHaveProperty('confidence');
        expect(result).toHaveProperty('possibleDuplicates');
      });
    });

    it('should handle configuration changes during processing', async () => {
      const contact = createFormData();

      // Start a duplicate check
      const checkPromise = deduplicationService.checkForDuplicates(contact);

      // Change configuration while processing
      setTimeout(() => {
        deduplicationService.updateConfig({ confidenceThreshold: 95 });
      }, 10);

      const result = await checkPromise;

      expect(result).toHaveProperty('hasDuplicates');
      expect(result).toHaveProperty('confidence');
    });

    it('should handle rapid successive calls with same data', async () => {
      const contact = createFormData();
      const rapidCalls = Array.from({ length: 20 }, () => 
        deduplicationService.checkForDuplicates(contact)
      );

      const results = await Promise.all(rapidCalls);

      // All results should be consistent
      results.forEach((result, index) => {
        expect(result).toHaveProperty('hasDuplicates');
        if (index > 0) {
          expect(result.hasDuplicates).toBe(results[0].hasDuplicates);
        }
      });
    });
  });

  describe('resource exhaustion scenarios', () => {
    it('should handle very large contact datasets', async () => {
      // Mock 50,000 contacts
      const largeDataset = Array.from({ length: 50000 }, (_, i) => ({
        id: `contact-${i}`,
        first_name: `Person${i}`,
        last_name: `Lastname${i % 1000}`, // Some duplicate last names
        email: `person${i}@example.com`,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      }));

      mockServices.contactService.getAll.mockResolvedValue(largeDataset);

      const contact = createFormData();
      const startTime = Date.now();
      const result = await deduplicationService.checkForDuplicates(contact);
      const endTime = Date.now();

      expect(endTime - startTime).toBeLessThan(30000); // Should complete within 30 seconds
      expect(result).toHaveProperty('hasDuplicates');
    });

    it('should handle deeply nested contact structures', async () => {
      const deeplyNested: any = createFormData();
      
      // Create deep nesting
      let current = deeplyNested;
      for (let i = 0; i < 1000; i++) {
        current.nested = { level: i };
        current = current.nested;
      }

      const result = await deduplicationService.checkForDuplicates(deeplyNested);

      expect(result).toHaveProperty('hasDuplicates');
    });

    it('should handle contacts with massive email/phone arrays', async () => {
      const massiveArraysContact = createFormData({
        emails: Array.from({ length: 1000 }, (_, i) => ({
          value: `email${i}@example.com`,
          label: `email${i}`,
          isPrimary: i === 0
        })),
        phones: Array.from({ length: 1000 }, (_, i) => ({
          value: `+1-555-${String(i).padStart(4, '0')}`,
          label: `phone${i}`,
          isPrimary: i === 0
        }))
      });

      const result = await deduplicationService.checkForDuplicates(massiveArraysContact);

      expect(result).toHaveProperty('hasDuplicates');
    });
  });

  describe('boundary conditions', () => {
    it('should handle minimum valid contact data', async () => {
      const minimalContact = {
        firstName: 'A',
        lastName: 'B',
        emails: [],
        phones: [],
        addresses: [],
        displayName: '',
        company: '',
        jobTitle: '',
        linkedinUrl: '',
        notes: '',
        tags: []
      } as UnifiedContactFormData;

      const result = await deduplicationService.checkForDuplicates(minimalContact);

      expect(result).toHaveProperty('hasDuplicates');
      expect(result).toHaveProperty('confidence');
    });

    it('should handle maximum field lengths', async () => {
      const maxLengthContact = createFormData({
        firstName: 'A'.repeat(255),
        lastName: 'B'.repeat(255),
        company: 'C'.repeat(500),
        jobTitle: 'D'.repeat(200),
        notes: 'E'.repeat(10000)
      });

      const result = await deduplicationService.checkForDuplicates(maxLengthContact);

      expect(result).toHaveProperty('hasDuplicates');
    });

    it('should handle zero-confidence scenarios', async () => {
      // Mock AI to return 0 confidence
      mockServices.aiService.generateResponse.mockResolvedValue({
        success: true,
        data: { 
          possibleDuplicates: [{ id: 'test-1', confidence: 0 }], 
          reasoning: 'No similarity found' 
        }
      });

      const result = await deduplicationService.checkForDuplicates(createFormData());

      expect(result.confidence).toBe(0);
      expect(result.hasDuplicates).toBe(false);
    });

    it('should handle 100% confidence scenarios', async () => {
      mockServices.aiService.generateResponse.mockResolvedValue({
        success: true,
        data: { 
          possibleDuplicates: [{ id: 'test-1', confidence: 100 }], 
          reasoning: 'Perfect match' 
        }
      });

      const result = await deduplicationService.checkForDuplicates(createFormData());

      expect(result.confidence).toBe(100);
      expect(result.hasDuplicates).toBe(true);
    });
  });

  describe('integration failure modes', () => {
    it('should handle vector service initialization failure', async () => {
      const mockVectorService = {
        isReady: vi.fn().mockReturnValue(false),
        checkForDuplicates: vi.fn().mockRejectedValue(new Error('Vector service not ready'))
      };

      const serviceWithVector = new ContactDeduplicationService(
        mockServices.promptManager,
        mockServices.aiService,
        mockServices.contactService,
        mockServices.monitoringService,
        mockServices.vectorService,
        mockServices.embeddingsService,
        mockVectorService
      );
      await serviceWithVector.initialize();

      const result = await serviceWithVector.checkForDuplicates(createFormData());

      expect(result.reasoning).toContain('[FuzzyMatching]');
    });

    it('should handle strategy coordination failures', async () => {
      // Create a service where all strategies fail
      const failingAI = {
        generateResponse: vi.fn().mockRejectedValue(new Error('AI completely down'))
      };

      const failingContactService = {
        getAll: vi.fn().mockRejectedValue(new Error('Database corrupted')),
        getById: vi.fn().mockRejectedValue(new Error('Database corrupted'))
      };

      const failingService = new ContactDeduplicationService(
        mockServices.promptManager,
        failingAI,
        failingContactService
      );
      await failingService.initialize();

      const result = await failingService.checkForDuplicates(createFormData());

      expect(result.hasDuplicates).toBe(false);
      expect(result.confidence).toBe(0);
    });

    it('should handle partial data corruption in existing contacts', async () => {
      mockServices.contactService.getAll.mockResolvedValue([
        { id: 'contact-1', first_name: 'John' }, // Missing required fields
        { id: 'contact-2', first_name: null, last_name: null }, // Null values
        { id: 'contact-3', first_name: 'Jane', last_name: 'Doe', email: 'jane@example.com' }, // Valid
        null, // Null contact
        undefined, // Undefined contact
        { corrupted: 'data' } // Wrong structure
      ]);

      const result = await deduplicationService.checkForDuplicates(createFormData());

      expect(result).toHaveProperty('hasDuplicates');
      expect(result).toHaveProperty('confidence');
    });
  });

  describe('performance degradation scenarios', () => {
    it('should handle slow AI service responses', async () => {
      mockServices.aiService.generateResponse.mockImplementation(() => 
        new Promise(resolve => 
          setTimeout(() => resolve({
            success: true,
            data: { possibleDuplicates: [], reasoning: 'Slow AI response' }
          }), 5000) // 5 second delay
        )
      );

      const startTime = Date.now();
      const result = await deduplicationService.checkForDuplicates(createFormData());
      const endTime = Date.now();

      // Should either complete with AI or fall back to fuzzy within reasonable time
      expect(endTime - startTime).toBeLessThan(15000);
      expect(result).toHaveProperty('hasDuplicates');
    });

    it('should handle memory leaks in long-running operations', async () => {
      // Simulate multiple operations that might cause memory leaks
      const operations = Array.from({ length: 100 }, (_, i) => 
        deduplicationService.checkForDuplicates(createFormData({ firstName: `User${i}` }))
      );

      const results = await Promise.all(operations);

      results.forEach(result => {
        expect(result).toHaveProperty('hasDuplicates');
        expect(result).toHaveProperty('confidence');
      });
    });
  });

  describe('security and validation edge cases', () => {
    it('should handle potential injection attempts in names', async () => {
      const injectionContact = createFormData({
        firstName: '<script>alert("xss")</script>',
        lastName: 'DROP TABLE contacts;',
        emails: [{ value: 'test@evil.com"; DROP TABLE emails; --', label: 'work', isPrimary: true }]
      });

      const result = await deduplicationService.checkForDuplicates(injectionContact);

      expect(result).toHaveProperty('hasDuplicates');
      expect(result).toHaveProperty('confidence');
    });

    it('should handle extremely malformed email addresses', async () => {
      const malformedEmailContact = createFormData({
        emails: [
          { value: 'not-an-email', label: 'work', isPrimary: true },
          { value: '@invalid.com', label: 'personal', isPrimary: false },
          { value: 'test@', label: 'other', isPrimary: false },
          { value: '.test@example.com', label: 'work2', isPrimary: false }
        ]
      });

      const result = await deduplicationService.checkForDuplicates(malformedEmailContact);

      expect(result).toHaveProperty('hasDuplicates');
    });

    it('should handle potential buffer overflow attempts', async () => {
      const bufferOverflowContact = createFormData({
        firstName: 'A'.repeat(100000),
        lastName: 'B'.repeat(100000),
        notes: 'C'.repeat(1000000)
      });

      const result = await deduplicationService.checkForDuplicates(bufferOverflowContact);

      expect(result).toHaveProperty('hasDuplicates');
    });
  });
});