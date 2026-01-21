/**
 * Unit Tests for ContactDeduplicationService
 *
 * Tests the deduplication service in isolation with comprehensive coverage of:
 * - Fuzzy string matching algorithms
 * - Confidence scoring and thresholds
 * - Various duplicate detection scenarios
 * - Edge cases and error handling
 */

import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import { ContactDeduplicationService } from '../../../src/services/contact/ContactDeduplicationService';
import { UnifiedContactFormData, DuplicateContact } from '../../../src/renderer/src/types/UnifiedContactModal';
import { Contact } from '../../../src/types';

// Mock Contact Service
const createMockContactService = () => ({
  getAll: vi.fn(),
  getById: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
  delete: vi.fn(),
  checkDuplicates: vi.fn(),
});

// Test Data Factory
class DeduplicationTestData {
  static createFormData(overrides: Partial<UnifiedContactFormData> = {}): UnifiedContactFormData {
    return {
      firstName: 'John',
      lastName: 'Doe',
      displayName: '',
      emails: [{ id: 'email-1', value: 'john.doe@example.com', isPrimary: true }],
      phones: [{ id: 'phone-1', value: '+1-555-123-4567', isPrimary: true }],
      addresses: [],
      meetingIds: [],
      company: 'Example Corp',
      jobTitle: 'Software Engineer',
      linkedinUrl: 'https://linkedin.com/in/johndoe',
      notes: 'Test contact',
      skipDuplicateCheck: false,
      ...overrides
    };
  }

  static createExistingContact(overrides: Partial<Contact> = {}): Contact {
    return {
      id: 'existing-123',
      first_name: 'John',
      last_name: 'Doe',
      email: 'john.doe@example.com',
      phone: '+1-555-123-4567',
      company: 'Example Corp',
      job_title: 'Software Engineer',
      notes: 'Existing contact',
      created_at: '2024-01-01T00:00:00Z',
      updated_at: '2024-01-01T00:00:00Z',
      ...overrides
    } as Contact;
  }

  static createTestCases() {
    return {
      exactMatch: {
        new: this.createFormData({
          firstName: 'Roger',
          lastName: 'Federer',
          emails: [{ id: 'email-1', value: 'roger@tennis.com', isPrimary: true }]
        }),
        existing: this.createExistingContact({
          id: 'roger-123',
          first_name: 'Roger',
          last_name: 'Federer',
          email: 'roger@tennis.com'
        })
      },
      nameTypo: {
        new: this.createFormData({
          firstName: 'Roger',
          lastName: 'Fedrer', // Missing 'e'
          emails: [{ id: 'email-1', value: 'roger@tennis.com', isPrimary: true }]
        }),
        existing: this.createExistingContact({
          id: 'roger-123',
          first_name: 'Roger',
          last_name: 'Federer',
          email: 'roger@tennis.com'
        })
      },
      nameVariation: {
        new: this.createFormData({
          firstName: 'Bob',
          lastName: 'Smith',
          emails: [{ id: 'email-1', value: 'bob.smith@company.com', isPrimary: true }]
        }),
        existing: this.createExistingContact({
          id: 'robert-123',
          first_name: 'Robert',
          last_name: 'Smith',
          email: 'bob.smith@company.com'
        })
      },
      partialNameMatch: {
        new: this.createFormData({
          firstName: 'J.',
          lastName: 'Doe',
          emails: [{ id: 'email-1', value: 'john.doe@example.com', isPrimary: true }]
        }),
        existing: this.createExistingContact({
          id: 'john-123',
          first_name: 'John',
          last_name: 'Doe',
          email: 'john.doe@example.com'
        })
      },
      emailOnlyMatch: {
        new: this.createFormData({
          firstName: 'Johnny',
          lastName: 'Different',
          emails: [{ id: 'email-1', value: 'john.doe@example.com', isPrimary: true }]
        }),
        existing: this.createExistingContact({
          id: 'john-123',
          first_name: 'John',
          last_name: 'Doe',
          email: 'john.doe@example.com'
        })
      },
      phoneOnlyMatch: {
        new: this.createFormData({
          firstName: 'Different',
          lastName: 'Person',
          emails: [{ id: 'email-1', value: 'different@example.com', isPrimary: true }],
          phones: [{ id: 'phone-1', value: '+1-555-123-4567', isPrimary: true }]
        }),
        existing: this.createExistingContact({
          id: 'john-123',
          first_name: 'John',
          last_name: 'Doe',
          email: 'john.doe@example.com',
          phone: '+1-555-123-4567'
        })
      },
      noDuplicate: {
        new: this.createFormData({
          firstName: 'Unique',
          lastName: 'Person',
          emails: [{ id: 'email-1', value: 'unique@example.com', isPrimary: true }]
        }),
        existing: this.createExistingContact({
          id: 'john-123',
          first_name: 'John',
          last_name: 'Doe',
          email: 'john.doe@example.com'
        })
      }
    };
  }
}

describe('ContactDeduplicationService', () => {
  let service: ContactDeduplicationService;
  let mockContactService: ReturnType<typeof createMockContactService>;

  beforeEach(async () => {
    mockContactService = createMockContactService();
    service = new ContactDeduplicationService(
      mockContactService as any,
      null, // vectorStoreService
      null  // contactVectorDeduplicationService
    );
    await service.initialize();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe('Initialization', () => {
    it('should initialize successfully', async () => {
      const newService = new ContactDeduplicationService();
      await expect(newService.initialize()).resolves.not.toThrow();
    });

    it('should handle initialization without contact service', async () => {
      const newService = new ContactDeduplicationService();
      await newService.initialize();

      const result = await newService.checkForDuplicates(DeduplicationTestData.createFormData());
      expect(result.hasDuplicates).toBe(false);
      expect(result.reasoning).toContain('No contact service available');
    });
  });

  describe('Exact Duplicate Detection', () => {
    it('should detect exact name and email match with 99%+ confidence', async () => {
      const testCase = DeduplicationTestData.createTestCases().exactMatch;
      mockContactService.getAll.mockResolvedValue({
        success: true,
        data: [testCase.existing]
      });

      const result = await service.checkForDuplicates(testCase.new);

      expect(result.hasDuplicates).toBe(true);
      expect(result.confidence).toBeGreaterThanOrEqual(99);
      expect(result.possibleDuplicates).toHaveLength(1);
      expect(result.possibleDuplicates[0]).toMatchObject({
        id: 'roger-123',
        name: 'Roger Federer',
        email: 'roger@tennis.com',
        confidence: expect.any(Number)
      });
    });

    it('should identify matching fields correctly for exact matches', async () => {
      const testCase = DeduplicationTestData.createTestCases().exactMatch;
      mockContactService.getAll.mockResolvedValue({
        success: true,
        data: [testCase.existing]
      });

      const result = await service.checkForDuplicates(testCase.new);

      const duplicate = result.possibleDuplicates[0];
      expect(duplicate.matchingFields).toContain('name');
      expect(duplicate.matchingFields).toContain('email');
    });
  });

  describe('Fuzzy Name Matching', () => {
    it('should detect typos in names with high confidence', async () => {
      const testCase = DeduplicationTestData.createTestCases().nameTypo;
      mockContactService.getAll.mockResolvedValue({
        success: true,
        data: [testCase.existing]
      });

      const result = await service.checkForDuplicates(testCase.new);

      expect(result.hasDuplicates).toBe(true);
      expect(result.confidence).toBeGreaterThanOrEqual(90);
      expect(result.possibleDuplicates[0].matchingFields).toContain('email');
    });

    it('should match name variations like "Bob" vs "Robert"', async () => {
      const testCase = DeduplicationTestData.createTestCases().nameVariation;
      mockContactService.getAll.mockResolvedValue({
        success: true,
        data: [testCase.existing]
      });

      const result = await service.checkForDuplicates(testCase.new);

      expect(result.hasDuplicates).toBe(true);
      expect(result.confidence).toBeGreaterThanOrEqual(85);
    });

    it('should match partial names like "J." vs "John"', async () => {
      const testCase = DeduplicationTestData.createTestCases().partialNameMatch;
      mockContactService.getAll.mockResolvedValue({
        success: true,
        data: [testCase.existing]
      });

      const result = await service.checkForDuplicates(testCase.new);

      expect(result.hasDuplicates).toBe(true);
      expect(result.confidence).toBeGreaterThanOrEqual(85);
    });
  });

  describe('Contact Method Matching', () => {
    it('should match contacts based on email even with different names', async () => {
      const testCase = DeduplicationTestData.createTestCases().emailOnlyMatch;
      mockContactService.getAll.mockResolvedValue({
        success: true,
        data: [testCase.existing]
      });

      const result = await service.checkForDuplicates(testCase.new);

      expect(result.hasDuplicates).toBe(true);
      expect(result.possibleDuplicates[0].matchingFields).toContain('email');
    });

    it('should match contacts based on phone number', async () => {
      const testCase = DeduplicationTestData.createTestCases().phoneOnlyMatch;
      mockContactService.getAll.mockResolvedValue({
        success: true,
        data: [testCase.existing]
      });

      const result = await service.checkForDuplicates(testCase.new);

      expect(result.hasDuplicates).toBe(true);
      expect(result.possibleDuplicates[0].matchingFields).toContain('phone');
    });

    it('should handle multiple emails and find matches', async () => {
      const newContact = DeduplicationTestData.createFormData({
        emails: [
          { id: 'email-1', value: 'primary@example.com', isPrimary: true },
          { id: 'email-2', value: 'john.doe@example.com', isPrimary: false }
        ]
      });

      const existingContact = DeduplicationTestData.createExistingContact({
        email: 'john.doe@example.com'
      });

      mockContactService.getAll.mockResolvedValue({
        success: true,
        data: [existingContact]
      });

      const result = await service.checkForDuplicates(newContact);

      expect(result.hasDuplicates).toBe(true);
      expect(result.possibleDuplicates[0].matchingFields).toContain('email');
    });

    it('should handle multiple phones and find matches', async () => {
      const newContact = DeduplicationTestData.createFormData({
        phones: [
          { id: 'phone-1', value: '+1-555-999-8888', isPrimary: true },
          { id: 'phone-2', value: '+1-555-123-4567', isPrimary: false }
        ]
      });

      const existingContact = DeduplicationTestData.createExistingContact({
        phone: '+1-555-123-4567'
      });

      mockContactService.getAll.mockResolvedValue({
        success: true,
        data: [existingContact]
      });

      const result = await service.checkForDuplicates(newContact);

      expect(result.hasDuplicates).toBe(true);
      expect(result.possibleDuplicates[0].matchingFields).toContain('phone');
    });
  });

  describe('Confidence Scoring', () => {
    it('should assign higher confidence to exact matches', async () => {
      const exactMatch = DeduplicationTestData.createTestCases().exactMatch;
      const typoMatch = DeduplicationTestData.createTestCases().nameTypo;

      // Test exact match
      mockContactService.getAll.mockResolvedValue({
        success: true,
        data: [exactMatch.existing]
      });

      const exactResult = await service.checkForDuplicates(exactMatch.new);

      // Test typo match
      mockContactService.getAll.mockResolvedValue({
        success: true,
        data: [typoMatch.existing]
      });

      const typoResult = await service.checkForDuplicates(typoMatch.new);

      expect(exactResult.confidence).toBeGreaterThan(typoResult.confidence);
    });

    it('should calculate weighted scores correctly', async () => {
      const testCase = DeduplicationTestData.createTestCases().exactMatch;
      mockContactService.getAll.mockResolvedValue({
        success: true,
        data: [testCase.existing]
      });

      const result = await service.checkForDuplicates(testCase.new);

      // Should have high confidence due to exact name + email match
      expect(result.confidence).toBeGreaterThanOrEqual(95);
    });

    it('should handle cases with no matching contact methods', async () => {
      const newContact = DeduplicationTestData.createFormData({
        firstName: 'John',
        lastName: 'Doe',
        emails: [],
        phones: []
      });

      const existingContact = DeduplicationTestData.createExistingContact({
        first_name: 'John',
        last_name: 'Doe',
        email: '',
        phone: ''
      });

      mockContactService.getAll.mockResolvedValue({
        success: true,
        data: [existingContact]
      });

      const result = await service.checkForDuplicates(newContact);

      // Should still detect based on name similarity
      expect(result.hasDuplicates).toBe(true);
      expect(result.confidence).toBeGreaterThan(0);
    });
  });

  describe('String Similarity Algorithm', () => {
    it('should calculate correct Levenshtein distance', async () => {
      // Test the private method indirectly through duplicate detection
      const testCases = [
        { str1: 'Federer', str2: 'Fedrer', expectedSimilarity: 85 }, // Missing one char
        { str1: 'Smith', str2: 'Smith', expectedSimilarity: 100 },  // Exact match
        { str1: 'John', str2: 'Jon', expectedSimilarity: 75 },      // Missing one char
        { str1: 'completely', str2: 'different', expectedSimilarity: 0 } // No similarity
      ];

      for (const testCase of testCases) {
        const newContact = DeduplicationTestData.createFormData({
          firstName: 'Test',
          lastName: testCase.str1,
          emails: [{ id: 'email-1', value: 'test@example.com', isPrimary: true }]
        });

        const existingContact = DeduplicationTestData.createExistingContact({
          first_name: 'Test',
          last_name: testCase.str2,
          email: 'test@example.com'
        });

        mockContactService.getAll.mockResolvedValue({
          success: true,
          data: [existingContact]
        });

        const result = await service.checkForDuplicates(newContact);

        if (testCase.expectedSimilarity >= 80) {
          expect(result.hasDuplicates).toBe(true);
        } else {
          expect(result.hasDuplicates).toBe(false);
        }
      }
    });
  });

  describe('Phone Normalization', () => {
    it('should normalize phone numbers for comparison', async () => {
      const newContact = DeduplicationTestData.createFormData({
        phones: [{ id: 'phone-1', value: '+1 (555) 123-4567', isPrimary: true }]
      });

      const existingContact = DeduplicationTestData.createExistingContact({
        phone: '15551234567' // Normalized format
      });

      mockContactService.getAll.mockResolvedValue({
        success: true,
        data: [existingContact]
      });

      const result = await service.checkForDuplicates(newContact);

      expect(result.hasDuplicates).toBe(true);
      expect(result.possibleDuplicates[0].matchingFields).toContain('phone');
    });

    it('should match phones with different formatting', async () => {
      const formats = [
        '+1-555-123-4567',
        '+1 555 123 4567',
        '(555) 123-4567',
        '555.123.4567',
        '15551234567'
      ];

      for (let i = 0; i < formats.length - 1; i++) {
        const newContact = DeduplicationTestData.createFormData({
          phones: [{ id: 'phone-1', value: formats[i], isPrimary: true }]
        });

        const existingContact = DeduplicationTestData.createExistingContact({
          phone: formats[i + 1]
        });

        mockContactService.getAll.mockResolvedValue({
          success: true,
          data: [existingContact]
        });

        const result = await service.checkForDuplicates(newContact);

        expect(result.hasDuplicates).toBe(true);
        expect(result.possibleDuplicates[0].matchingFields).toContain('phone');
      }
    });
  });

  describe('Email Domain Matching', () => {
    it('should give partial credit for same domain different username', async () => {
      const newContact = DeduplicationTestData.createFormData({
        firstName: 'John',
        lastName: 'Doe',
        emails: [{ id: 'email-1', value: 'john.doe@company.com', isPrimary: true }]
      });

      const existingContact = DeduplicationTestData.createExistingContact({
        first_name: 'John',
        last_name: 'Doe',
        email: 'j.doe@company.com' // Same domain, different username
      });

      mockContactService.getAll.mockResolvedValue({
        success: true,
        data: [existingContact]
      });

      const result = await service.checkForDuplicates(newContact);

      expect(result.hasDuplicates).toBe(true);
      // Should have some confidence due to name match and same domain
      expect(result.confidence).toBeGreaterThan(70);
    });
  });

  describe('Multiple Duplicates Handling', () => {
    it('should return multiple duplicates sorted by confidence', async () => {
      const newContact = DeduplicationTestData.createFormData({
        firstName: 'John',
        lastName: 'Smith',
        emails: [{ id: 'email-1', value: 'john@example.com', isPrimary: true }]
      });

      const existingContacts = [
        DeduplicationTestData.createExistingContact({
          id: 'john-1',
          first_name: 'John',
          last_name: 'Smith',
          email: 'john@example.com' // Exact match - highest confidence
        }),
        DeduplicationTestData.createExistingContact({
          id: 'john-2',
          first_name: 'John',
          last_name: 'Smith',
          email: 'john.smith@different.com' // Name match only - lower confidence
        }),
        DeduplicationTestData.createExistingContact({
          id: 'john-3',
          first_name: 'Johnny',
          last_name: 'Smith',
          email: 'john@example.com' // Email match + similar name - medium confidence
        })
      ];

      mockContactService.getAll.mockResolvedValue({
        success: true,
        data: existingContacts
      });

      const result = await service.checkForDuplicates(newContact);

      expect(result.hasDuplicates).toBe(true);
      expect(result.possibleDuplicates.length).toBeGreaterThan(1);

      // Should be sorted by confidence (highest first)
      for (let i = 0; i < result.possibleDuplicates.length - 1; i++) {
        expect(result.possibleDuplicates[i].confidence)
          .toBeGreaterThanOrEqual(result.possibleDuplicates[i + 1].confidence);
      }
    });
  });

  describe('Edge Cases', () => {
    it('should handle empty contact list', async () => {
      mockContactService.getAll.mockResolvedValue({
        success: true,
        data: []
      });

      const result = await service.checkForDuplicates(
        DeduplicationTestData.createFormData()
      );

      expect(result.hasDuplicates).toBe(false);
      expect(result.confidence).toBe(0);
      expect(result.possibleDuplicates).toHaveLength(0);
    });

    it('should handle null/undefined contact data', async () => {
      const newContact = DeduplicationTestData.createFormData({
        firstName: '',
        lastName: '',
        emails: [],
        phones: []
      });

      const existingContact = DeduplicationTestData.createExistingContact({
        first_name: null as any,
        last_name: null as any,
        email: null as any,
        phone: null as any
      });

      mockContactService.getAll.mockResolvedValue({
        success: true,
        data: [existingContact]
      });

      const result = await service.checkForDuplicates(newContact);

      expect(result.hasDuplicates).toBe(false);
    });

    it('should handle very long names', async () => {
      const longName = 'a'.repeat(1000);
      const newContact = DeduplicationTestData.createFormData({
        firstName: longName,
        lastName: longName
      });

      const existingContact = DeduplicationTestData.createExistingContact({
        first_name: longName,
        last_name: longName
      });

      mockContactService.getAll.mockResolvedValue({
        success: true,
        data: [existingContact]
      });

      const result = await service.checkForDuplicates(newContact);

      expect(result.hasDuplicates).toBe(true);
      expect(result.confidence).toBeGreaterThan(90);
    });

    it('should handle special characters in names', async () => {
      const newContact = DeduplicationTestData.createFormData({
        firstName: 'José',
        lastName: "O'Connor-Smith"
      });

      const existingContact = DeduplicationTestData.createExistingContact({
        first_name: 'José',
        last_name: "O'Connor-Smith"
      });

      mockContactService.getAll.mockResolvedValue({
        success: true,
        data: [existingContact]
      });

      const result = await service.checkForDuplicates(newContact);

      expect(result.hasDuplicates).toBe(true);
      expect(result.confidence).toBeGreaterThan(90);
    });
  });

  describe('Error Handling', () => {
    it('should handle contact service errors gracefully', async () => {
      mockContactService.getAll.mockRejectedValue(new Error('Database error'));

      const result = await service.checkForDuplicates(
        DeduplicationTestData.createFormData()
      );

      expect(result.hasDuplicates).toBe(false);
      expect(result.confidence).toBe(0);
      expect(result.reasoning).toContain('Error occurred during duplicate checking');
    });

    it('should handle invalid contact service response', async () => {
      mockContactService.getAll.mockResolvedValue({
        success: false,
        data: null
      });

      const result = await service.checkForDuplicates(
        DeduplicationTestData.createFormData()
      );

      expect(result.hasDuplicates).toBe(false);
      expect(result.reasoning).toContain('Could not retrieve existing contacts');
    });

    it('should handle malformed existing contact data', async () => {
      mockContactService.getAll.mockResolvedValue({
        success: true,
        data: [
          { id: 'bad-1' }, // Missing required fields
          null,            // Null contact
          undefined        // Undefined contact
        ]
      });

      const result = await service.checkForDuplicates(
        DeduplicationTestData.createFormData()
      );

      // Should not crash and should handle gracefully
      expect(result.hasDuplicates).toBe(false);
    });
  });

  describe('Threshold Behavior', () => {
    it('should only return duplicates above 80% threshold', async () => {
      const newContact = DeduplicationTestData.createFormData({
        firstName: 'John',
        lastName: 'Smith'
      });

      // Create contacts with varying similarity levels
      const existingContacts = [
        DeduplicationTestData.createExistingContact({
          id: 'low-similarity',
          first_name: 'Jane',
          last_name: 'Doe',
          email: 'jane@different.com' // Very low similarity
        }),
        DeduplicationTestData.createExistingContact({
          id: 'medium-similarity',
          first_name: 'John',
          last_name: 'Different',
          email: 'john@example.com' // Medium similarity (name partial match)
        }),
        DeduplicationTestData.createExistingContact({
          id: 'high-similarity',
          first_name: 'John',
          last_name: 'Smith',
          email: 'john.smith@example.com' // High similarity (name match)
        })
      ];

      mockContactService.getAll.mockResolvedValue({
        success: true,
        data: existingContacts
      });

      const result = await service.checkForDuplicates(newContact);

      // Should only include contacts above 80% threshold
      result.possibleDuplicates.forEach(duplicate => {
        expect(duplicate.confidence).toBeGreaterThan(80);
      });
    });
  });

  describe('Performance', () => {
    it('should handle large contact lists efficiently', async () => {
      const newContact = DeduplicationTestData.createFormData();

      // Create 1000 contacts
      const largeContactList = Array.from({ length: 1000 }, (_, i) =>
        DeduplicationTestData.createExistingContact({
          id: `contact-${i}`,
          first_name: `Contact${i}`,
          last_name: `LastName${i}`,
          email: `contact${i}@example.com`
        })
      );

      mockContactService.getAll.mockResolvedValue({
        success: true,
        data: largeContactList
      });

      const startTime = Date.now();
      const result = await service.checkForDuplicates(newContact);
      const duration = Date.now() - startTime;

      // Should complete in reasonable time (under 1 second for 1000 contacts)
      expect(duration).toBeLessThan(1000);
      expect(result).toBeDefined();
    });
  });
});