import { describe, it, expect, beforeEach, vi } from 'vitest';
import { FuzzyMatchingStrategy } from '../../../../../../src/services/contact/deduplication/strategies/FuzzyMatchingStrategy';
import { Contact } from '../../../../../../src/types';
import { UnifiedContactFormData } from '../../../../../../src/renderer/src/types/UnifiedContactModal';
import { DeduplicationConfig } from '../../../../../../src/services/contact/deduplication/interfaces';
import { DEFAULT_DEDUPLICATION_CONFIG } from '../../../../../../src/services/contact/deduplication/constants';

describe('FuzzyMatchingStrategy', () => {
  let strategy: FuzzyMatchingStrategy;
  let config: DeduplicationConfig;

  beforeEach(async () => {
    strategy = new FuzzyMatchingStrategy();
    await strategy.initialize();
    config = { ...DEFAULT_DEDUPLICATION_CONFIG };
  });

  // Helper functions
  const createContact = (overrides: Partial<Contact> = {}): Contact => ({
    id: 'contact-1',
    first_name: 'John',
    last_name: 'Doe',
    email: 'john.doe@example.com',
    phone: '+1-555-0123',
    company: 'Acme Corp',
    job_title: 'Developer',
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    ...overrides
  });

  const createFormData = (overrides: Partial<UnifiedContactFormData> = {}): UnifiedContactFormData => ({
    firstName: 'John',
    lastName: 'Doe',
    displayName: 'John Doe',
    emails: [{ value: 'john.doe@example.com', label: 'work', isPrimary: true }],
    phones: [{ value: '+1-555-0123', label: 'mobile', isPrimary: true }],
    addresses: [],
    company: 'Acme Corp',
    jobTitle: 'Developer',
    linkedinUrl: '',
    notes: '',
    tags: [],
    ...overrides
  });

  describe('initialization', () => {
    it('should initialize successfully', () => {
      expect(strategy.isAvailable()).toBe(true);
      expect(strategy.getName()).toBe('FuzzyMatching');
      expect(strategy.getPriority()).toBe(40);
    });

    it('should not be available before initialization', async () => {
      const newStrategy = new FuzzyMatchingStrategy();
      expect(newStrategy.isAvailable()).toBe(false);
      
      await newStrategy.initialize();
      expect(newStrategy.isAvailable()).toBe(true);
    });
  });

  describe('exact matches', () => {
    it('should detect exact name and email match with 100% confidence', async () => {
      const existingContacts = [createContact()];
      const newContact = createFormData();

      const result = await strategy.checkForDuplicates(newContact, existingContacts, config);

      expect(result.hasDuplicates).toBe(true);
      expect(result.confidence).toBe(100);
      expect(result.possibleDuplicates).toHaveLength(1);
      expect(result.possibleDuplicates[0].matchingFields).toContain('email');
    });

    it('should detect exact name match with different email', async () => {
      const existingContacts = [createContact({ email: 'john.doe@company.com' })];
      const newContact = createFormData({ emails: [{ value: 'j.doe@newcompany.com', label: 'work', isPrimary: true }] });

      const result = await strategy.checkForDuplicates(newContact, existingContacts, config);

      expect(result.hasDuplicates).toBe(true);
      expect(result.confidence).toBeGreaterThan(90);
      expect(result.possibleDuplicates[0].matchingFields).toContain('firstName');
      expect(result.possibleDuplicates[0].matchingFields).toContain('lastName');
    });
  });

  describe('name variations and typos', () => {
    it('should handle typos in last name (Roger Federer vs Roger Fedrer)', async () => {
      const existingContacts = [createContact({ 
        first_name: 'Roger', 
        last_name: 'Federer',
        email: 'roger@tennis.com'
      })];
      const newContact = createFormData({ 
        firstName: 'Roger', 
        lastName: 'Fedrer',
        emails: [{ value: 'roger.f@sports.com', label: 'work', isPrimary: true }]
      });

      const result = await strategy.checkForDuplicates(newContact, existingContacts, config);

      expect(result.hasDuplicates).toBe(true);
      expect(result.confidence).toBeGreaterThan(90);
      expect(result.reasoning).toContain('Roger Federer');
      expect(result.reasoning).toContain('similar');
    });

    it('should handle nickname variations (Robert vs Bob)', async () => {
      const existingContacts = [createContact({ 
        first_name: 'Robert', 
        last_name: 'Smith',
        email: 'robert.smith@gmail.com'
      })];
      const newContact = createFormData({ 
        firstName: 'Bob', 
        lastName: 'Smith',
        emails: [{ value: 'robert.smith@gmail.com', label: 'personal', isPrimary: true }]
      });

      const result = await strategy.checkForDuplicates(newContact, existingContacts, config);

      expect(result.hasDuplicates).toBe(true);
      expect(result.confidence).toBeGreaterThan(90); // High due to same email
    });

    it('should handle abbreviated names (Jonathan vs Jon)', async () => {
      const existingContacts = [createContact({ 
        first_name: 'Jonathan', 
        last_name: 'Miller'
      })];
      const newContact = createFormData({ 
        firstName: 'Jon', 
        lastName: 'Miller'
      });

      const result = await strategy.checkForDuplicates(newContact, existingContacts, config);

      expect(result.hasDuplicates).toBe(true);
      expect(result.confidence).toBeGreaterThan(80);
    });

    it('should handle middle name variations', async () => {
      const existingContacts = [createContact({ 
        first_name: 'David Michael', 
        last_name: 'Brown'
      })];
      const newContact = createFormData({ 
        firstName: 'David', 
        lastName: 'Brown'
      });

      const result = await strategy.checkForDuplicates(newContact, existingContacts, config);

      expect(result.hasDuplicates).toBe(true);
      expect(result.confidence).toBeGreaterThan(70);
    });

    it('should handle case insensitive matching', async () => {
      const existingContacts = [createContact({ 
        first_name: 'alice', 
        last_name: 'JOHNSON'
      })];
      const newContact = createFormData({ 
        firstName: 'ALICE', 
        lastName: 'johnson'
      });

      const result = await strategy.checkForDuplicates(newContact, existingContacts, config);

      expect(result.hasDuplicates).toBe(true);
      expect(result.confidence).toBeGreaterThan(95);
    });
  });

  describe('email matching', () => {
    it('should detect same email with different names', async () => {
      const existingContacts = [createContact({ 
        first_name: 'Robert', 
        last_name: 'Johnson',
        email: 'robert.smith@company.com'
      })];
      const newContact = createFormData({ 
        firstName: 'Bob', 
        lastName: 'Smith',
        emails: [{ value: 'robert.smith@company.com', label: 'work', isPrimary: true }]
      });

      const result = await strategy.checkForDuplicates(newContact, existingContacts, config);

      expect(result.hasDuplicates).toBe(true);
      expect(result.confidence).toBeGreaterThan(70); // Lower expectation for different names
      expect(result.possibleDuplicates[0].matchingFields).toContain('email');
    });

    it('should handle email variations (with/without dots)', async () => {
      const existingContacts = [createContact({ 
        email: 'johnsmith@gmail.com'
      })];
      const newContact = createFormData({ 
        emails: [{ value: 'john.smith@gmail.com', label: 'personal', isPrimary: true }]
      });

      const result = await strategy.checkForDuplicates(newContact, existingContacts, config);

      expect(result.hasDuplicates).toBe(true);
      expect(result.confidence).toBeGreaterThan(85);
    });

    it('should handle multiple email addresses', async () => {
      const existingContacts = [createContact({ 
        email: 'work@company.com'
      })];
      const newContact = createFormData({ 
        emails: [
          { value: 'personal@gmail.com', label: 'personal', isPrimary: false },
          { value: 'work@company.com', label: 'work', isPrimary: true }
        ]
      });

      const result = await strategy.checkForDuplicates(newContact, existingContacts, config);

      expect(result.hasDuplicates).toBe(true);
      expect(result.possibleDuplicates[0].matchingFields).toContain('email');
    });
  });

  describe('phone number matching', () => {
    it('should detect same phone number with different formatting', async () => {
      const existingContacts = [createContact({ 
        phone: '+33612345678'
      })];
      const newContact = createFormData({ 
        phones: [{ value: '+33-6-12-34-56-78', label: 'mobile', isPrimary: true }]
      });

      const result = await strategy.checkForDuplicates(newContact, existingContacts, config);

      expect(result.hasDuplicates).toBe(true);
      expect(result.confidence).toBeGreaterThan(80);
      expect(result.possibleDuplicates[0].matchingFields).toContain('phone');
    });

    it('should handle international phone number formats', async () => {
      const existingContacts = [createContact({ 
        phone: '15551234567'
      })];
      const newContact = createFormData({ 
        phones: [{ value: '+1 (555) 123-4567', label: 'work', isPrimary: true }]
      });

      const result = await strategy.checkForDuplicates(newContact, existingContacts, config);

      expect(result.hasDuplicates).toBe(true);
    });
  });

  describe('company matching', () => {
    it('should detect company name variations', async () => {
      const existingContacts = [createContact({ 
        company: 'IBM'
      })];
      const newContact = createFormData({ 
        company: 'International Business Machines'
      });

      const result = await strategy.checkForDuplicates(newContact, existingContacts, config);

      expect(result.hasDuplicates).toBe(true);
      expect(result.confidence).toBeGreaterThan(75);
    });

    it('should handle company abbreviations', async () => {
      const existingContacts = [createContact({ 
        company: 'General Electric'
      })];
      const newContact = createFormData({ 
        company: 'GE'
      });

      const result = await strategy.checkForDuplicates(newContact, existingContacts, config);

      expect(result.hasDuplicates).toBe(true);
    });
  });

  describe('multiple potential duplicates', () => {
    it('should return multiple matches sorted by confidence', async () => {
      const existingContacts = [
        createContact({ 
          id: 'contact-1',
          first_name: 'Michael', 
          last_name: 'Jordan',
          email: 'mjordan@bulls.com',
          company: 'Chicago Bulls'
        }),
        createContact({ 
          id: 'contact-2',
          first_name: 'Mike', 
          last_name: 'Jordan',
          email: 'mike.j@nba.com',
          company: 'NBA'
        }),
        createContact({ 
          id: 'contact-3',
          first_name: 'Michael', 
          last_name: 'Johnson',
          email: 'mj@different.com'
        })
      ];
      
      const newContact = createFormData({ 
        firstName: 'Michael', 
        lastName: 'Jordan',
        emails: [{ value: 'mj@basketball.com', label: 'work', isPrimary: true }],
        company: 'Chicago Bulls'
      });

      const result = await strategy.checkForDuplicates(newContact, existingContacts, config);

      expect(result.hasDuplicates).toBe(true);
      expect(result.possibleDuplicates.length).toBeGreaterThan(1);
      
      // Should be sorted by confidence (highest first)
      for (let i = 0; i < result.possibleDuplicates.length - 1; i++) {
        expect(result.possibleDuplicates[i].confidence)
          .toBeGreaterThanOrEqual(result.possibleDuplicates[i + 1].confidence);
      }
    });
  });

  describe('edge cases', () => {
    it('should handle empty input gracefully', async () => {
      const existingContacts = [createContact()];
      const newContact = createFormData({ 
        firstName: '', 
        lastName: '',
        emails: [],
        phones: []
      });

      const result = await strategy.checkForDuplicates(newContact, existingContacts, config);

      expect(result.hasDuplicates).toBe(false);
      expect(result.reasoning).toContain('No name provided');
    });

    it('should handle null/undefined values gracefully', async () => {
      const existingContacts = [createContact({ 
        first_name: undefined as any, 
        last_name: null as any,
        email: null as any
      })];
      const newContact = createFormData();

      const result = await strategy.checkForDuplicates(newContact, existingContacts, config);

      expect(result).toHaveProperty('hasDuplicates');
      expect(result).toHaveProperty('confidence');
      expect(result).toHaveProperty('possibleDuplicates');
    });

    it('should handle empty existing contacts list', async () => {
      const existingContacts: Contact[] = [];
      const newContact = createFormData();

      const result = await strategy.checkForDuplicates(newContact, existingContacts, config);

      expect(result.hasDuplicates).toBe(false);
      expect(result.possibleDuplicates).toHaveLength(0);
    });

    it('should handle special characters in names', async () => {
      const existingContacts = [createContact({ 
        first_name: 'José María', 
        last_name: 'García-López'
      })];
      const newContact = createFormData({ 
        firstName: 'Jose Maria', 
        lastName: 'Garcia-Lopez'
      });

      const result = await strategy.checkForDuplicates(newContact, existingContacts, config);

      expect(result.hasDuplicates).toBe(true);
      expect(result.confidence).toBeGreaterThan(85);
    });

    it('should handle very long names', async () => {
      const longName = 'A'.repeat(100);
      const existingContacts = [createContact({ 
        first_name: longName, 
        last_name: 'Smith'
      })];
      const newContact = createFormData({ 
        firstName: longName, 
        lastName: 'Smith'
      });

      const result = await strategy.checkForDuplicates(newContact, existingContacts, config);

      expect(result.hasDuplicates).toBe(true);
    });

    it('should respect confidence threshold', async () => {
      const existingContacts = [createContact({ 
        first_name: 'Very', 
        last_name: 'Different',
        email: 'completely@different.com'
      })];
      const newContact = createFormData();

      const highThresholdConfig = { ...config, confidenceThreshold: 95 };
      const result = await strategy.checkForDuplicates(newContact, existingContacts, highThresholdConfig);

      expect(result.hasDuplicates).toBe(false);
    });
  });

  describe('similarity calculations', () => {
    it('should calculate name similarity correctly', async () => {
      const testCases = [
        { name1: 'John', name2: 'John', expectedMin: 99 },
        { name1: 'John', name2: 'Jon', expectedMin: 80 },
        { name1: 'John', name2: 'Jane', expectedMin: 50 },
        { name1: 'John', name2: 'Mike', expectedMax: 90 }
      ];

      for (const testCase of testCases) {
        const existingContacts = [createContact({ 
          first_name: testCase.name1, 
          last_name: 'Doe'
        })];
        const newContact = createFormData({ 
          firstName: testCase.name2, 
          lastName: 'Doe'
        });

        const result = await strategy.checkForDuplicates(newContact, existingContacts, config);

        if (testCase.expectedMin) {
          expect(result.confidence).toBeGreaterThan(testCase.expectedMin);
        }
        if (testCase.expectedMax) {
          expect(result.confidence).toBeLessThan(testCase.expectedMax);
        }
      }
    });
  });

  describe('error handling', () => {
    it('should handle malformed contact data gracefully', async () => {
      const existingContacts = [createContact()];
      const malformedContact = {
        firstName: 'John',
        // Missing required fields
      } as UnifiedContactFormData;

      const result = await strategy.checkForDuplicates(malformedContact, existingContacts, config);

      expect(result).toHaveProperty('hasDuplicates');
      expect(result).toHaveProperty('confidence');
    });

    it('should handle corrupted existing contacts', async () => {
      const corruptedContacts = [
        { id: 'corrupt-1' } as Contact, // Missing most fields
        null as any,
        undefined as any
      ];
      const newContact = createFormData();

      const result = await strategy.checkForDuplicates(newContact, corruptedContacts, config);

      expect(result).toHaveProperty('hasDuplicates');
      expect(result).toHaveProperty('confidence');
    });
  });

  describe('performance', () => {
    it('should handle large datasets efficiently', async () => {
      // Create 1000 contacts
      const existingContacts = Array.from({ length: 1000 }, (_, i) => 
        createContact({ 
          id: `contact-${i}`,
          first_name: `Person${i}`, 
          last_name: `Last${i}`,
          email: `person${i}@example.com`
        })
      );
      
      const newContact = createFormData();

      const startTime = Date.now();
      const result = await strategy.checkForDuplicates(newContact, existingContacts, config);
      const endTime = Date.now();

      expect(endTime - startTime).toBeLessThan(5000); // Should complete within 5 seconds
      expect(result).toHaveProperty('hasDuplicates');
    });
  });
});