/**
 * Comprehensive test suite for ContactIntelligenceService
 * Tests duplicate detection, similarity scoring, and merge operations
 */

import ContactIntelligenceService from '../../../src/services/ContactIntelligenceService';
import DatabaseService from '../../../src/services/DatabaseService';
import { ExtendedContactService } from '../../../src/services/ExtendedContactService';
import { Contact } from '../../../src/types/database';
import { ServiceResult } from '../../../src/types/services';

// Mock the logger to avoid console output during tests
jest.mock('../../../src/utils/logger', () => ({
  logger: {
    info: jest.fn(),
    error: jest.fn(),
    warn: jest.fn(),
    debug: jest.fn()
  }
}));

// Create mock contacts for testing
const createMockContact = (overrides: Partial<Contact> = {}): Contact => ({
  id: 'test-id',
  first_name: 'John',
  last_name: 'Doe',
  email: 'john.doe@example.com',
  phone: '+1-555-0123',
  company: 'Test Corp',
  job_title: 'Software Engineer',
  notes: 'Test notes',
  linkedin: 'linkedin.com/in/johndoe',
  created_at: '2024-01-01T00:00:00Z',
  updated_at: '2024-01-01T00:00:00Z',
  ...overrides
});

// Mock database service
const mockDatabaseService = {
  dbGet: jest.fn(),
  dbRun: jest.fn(),
  dbAll: jest.fn(),
  getInstance: jest.fn()
} as any;

// Mock contact service
const mockContactService = {
  getAll: jest.fn(),
  getById: jest.fn(),
  create: jest.fn(),
  update: jest.fn(),
  delete: jest.fn()
} as any;

describe('ContactIntelligenceService', () => {
  let service: ContactIntelligenceService;
  
  beforeEach(() => {
    jest.clearAllMocks();
    service = new ContactIntelligenceService(mockDatabaseService, mockContactService);
  });

  describe('Constructor and Initialization', () => {
    it('should initialize with database and contact service', () => {
      expect(service).toBeInstanceOf(ContactIntelligenceService);
    });

    it('should accept valid service dependencies', () => {
      const newService = new ContactIntelligenceService(mockDatabaseService, mockContactService);
      expect(newService).toBeInstanceOf(ContactIntelligenceService);
    });
  });

  describe('String Similarity Calculations', () => {
    it('should return 1 for identical strings', () => {
      // Access private method using bracket notation
      const similarity = (service as any).calculateStringSimilarity('hello', 'hello');
      expect(similarity).toBe(1);
    });

    it('should return low similarity for completely different strings', () => {
      const similarity = (service as any).calculateStringSimilarity('hello', 'xyz');
      expect(similarity).toBeGreaterThanOrEqual(0);
      expect(similarity).toBeLessThan(0.5);
    });

    it('should return 0 for empty strings', () => {
      const similarity1 = (service as any).calculateStringSimilarity('', 'hello');
      const similarity2 = (service as any).calculateStringSimilarity('hello', '');
      const similarity3 = (service as any).calculateStringSimilarity('', '');
      
      expect(similarity1).toBe(0);
      expect(similarity2).toBe(0);
      expect(similarity3).toBe(1); // Both empty strings are identical
    });

    it('should handle case differences properly', () => {
      const similarity = (service as any).calculateStringSimilarity('Hello', 'hello');
      expect(similarity).toBeGreaterThanOrEqual(0.8);
    });

    it('should calculate reasonable similarity for similar strings', () => {
      const similarity = (service as any).calculateStringSimilarity('John Smith', 'Jon Smith');
      expect(similarity).toBeGreaterThan(0.8);
      expect(similarity).toBeLessThan(1);
    });
  });

  describe('Phone Number Normalization', () => {
    it('should normalize US phone numbers correctly', () => {
      const normalized1 = (service as any).normalizePhone('+1-555-0123');
      const normalized2 = (service as any).normalizePhone('1-555-0123');
      const normalized3 = (service as any).normalizePhone('(555) 012-3456');
      
      expect(normalized1).toBe('5550123');
      expect(normalized2).toBe('5550123');
      expect(normalized3).toBe('5550123456');
    });

    it('should handle international numbers', () => {
      const normalized = (service as any).normalizePhone('+44-20-7946-0958');
      expect(normalized).toBe('442079460958');
    });

    it('should handle malformed phone numbers', () => {
      const normalized1 = (service as any).normalizePhone('abc-def-ghij');
      const normalized2 = (service as any).normalizePhone('');
      
      expect(normalized1).toBe('');
      expect(normalized2).toBe('');
    });
  });

  describe('Contact Similarity Scoring', () => {
    it('should give high confidence for identical contacts', () => {
      const contact1 = createMockContact();
      const contact2 = createMockContact();
      
      const result = (service as any).calculateContactSimilarity(contact1, contact2);
      
      expect(result.confidence).toBe(100);
      expect(result.conflicts).toHaveLength(0);
    });

    it('should detect name similarity properly', () => {
      const contact1 = createMockContact({ first_name: 'John', last_name: 'Doe' });
      const contact2 = createMockContact({ first_name: 'Jon', last_name: 'Doe' });
      
      const result = (service as any).calculateContactSimilarity(contact1, contact2);
      
      expect(result.confidence).toBeGreaterThan(90);
    });

    it('should detect email conflicts', () => {
      const contact1 = createMockContact({ email: 'john@company1.com' });
      const contact2 = createMockContact({ email: 'john@company2.com' });
      
      const result = (service as any).calculateContactSimilarity(contact1, contact2);
      
      expect(result.conflicts).toContain('email');
    });

    it('should detect phone conflicts', () => {
      const contact1 = createMockContact({ phone: '+1-555-0123' });
      const contact2 = createMockContact({ phone: '+1-555-0124' });
      
      const result = (service as any).calculateContactSimilarity(contact1, contact2);
      
      expect(result.conflicts).toContain('phone');
    });

    it('should detect company conflicts', () => {
      const contact1 = createMockContact({ company: 'Company A' });
      const contact2 = createMockContact({ company: 'Completely Different Corporation' });
      
      const result = (service as any).calculateContactSimilarity(contact1, contact2);
      
      expect(result.conflicts).toContain('company');
    });

    it('should handle missing email gracefully', () => {
      const contact1 = createMockContact({ email: 'john@company.com' });
      const contact2 = createMockContact({ email: '' });
      
      const result = (service as any).calculateContactSimilarity(contact1, contact2);
      
      expect(result.conflicts).toContain('email');
    });

    it('should give bonus for same email domain', () => {
      const contact1 = createMockContact({ 
        first_name: 'John', 
        last_name: 'Smith', 
        email: 'john@company.com' 
      });
      const contact2 = createMockContact({ 
        first_name: 'Jane', 
        last_name: 'Doe', 
        email: 'jane@company.com' 
      });
      
      const result = (service as any).calculateContactSimilarity(contact1, contact2);
      
      // Should get some points for same domain even with different names
      expect(result.confidence).toBeGreaterThan(10);
    });
  });

  describe('Merge Suggestion Generation', () => {
    it('should prefer most recent contact data', () => {
      const contact1 = createMockContact({ 
        first_name: 'John',
        updated_at: '2024-01-01T00:00:00Z'
      });
      const contact2 = createMockContact({ 
        first_name: 'Jonathan',
        updated_at: '2024-06-01T00:00:00Z'
      });
      
      const similarity = { confidence: 90, conflicts: [] };
      const suggestion = (service as any).generateMergeSuggestion(contact1, contact2, similarity);
      
      expect(suggestion.first_name).toBe('Jonathan');
    });

    it('should prefer non-empty fields', () => {
      const contact1 = createMockContact({ 
        email: 'john@company.com',
        phone: '',
        company: 'Company A'
      });
      const contact2 = createMockContact({ 
        email: '',
        phone: '+1-555-0123',
        company: ''
      });
      
      const similarity = { confidence: 90, conflicts: [] };
      const suggestion = (service as any).generateMergeSuggestion(contact1, contact2, similarity);
      
      expect(suggestion.email).toBe('john@company.com');
      expect(suggestion.phone).toBe('+1-555-0123');
      expect(suggestion.company).toBe('Company A');
    });

    it('should merge notes properly', () => {
      const contact1 = createMockContact({ notes: 'First note' });
      const contact2 = createMockContact({ notes: 'Second note' });
      
      const similarity = { confidence: 90, conflicts: [] };
      const suggestion = (service as any).generateMergeSuggestion(contact1, contact2, similarity);
      
      expect(suggestion.notes).toBe('First note\n---\nSecond note');
    });

    it('should prefer longer company names', () => {
      const contact1 = createMockContact({ company: 'Apple' });
      const contact2 = createMockContact({ company: 'Apple Inc.' });
      
      const similarity = { confidence: 90, conflicts: [] };
      const suggestion = (service as any).generateMergeSuggestion(contact1, contact2, similarity);
      
      expect(suggestion.company).toBe('Apple Inc.');
    });

    it('should set keepHistory to true by default', () => {
      const contact1 = createMockContact();
      const contact2 = createMockContact();
      
      const similarity = { confidence: 90, conflicts: [] };
      const suggestion = (service as any).generateMergeSuggestion(contact1, contact2, similarity);
      
      expect(suggestion.keepHistory).toBe(true);
    });
  });

  describe('Find Duplicates Functionality', () => {
    const mockContacts = [
      createMockContact({ 
        id: 'contact-1', 
        first_name: 'John', 
        last_name: 'Doe',
        email: 'john.doe@company.com' 
      }),
      createMockContact({ 
        id: 'contact-2', 
        first_name: 'John', 
        last_name: 'Doe',
        email: 'john.doe@company.com',
        phone: '+1-555-0124' // Different phone
      }),
      createMockContact({ 
        id: 'contact-3', 
        first_name: 'Jane', 
        last_name: 'Smith',
        email: 'jane.smith@company.com' 
      })
    ];

    beforeEach(() => {
      mockContactService.getAll.mockResolvedValue({
        success: true,
        data: mockContacts
      });
    });

    it('should find duplicates with high confidence', async () => {
      const duplicates = await service.findDuplicates();
      
      expect(mockContactService.getAll).toHaveBeenCalled();
      expect(duplicates).toBeInstanceOf(Array);
      
      // Should find the John Doe duplicates
      const johnDuplicates = duplicates.filter(dup => dup.name.includes('John Doe'));
      expect(johnDuplicates.length).toBeGreaterThan(0);
    });

    it('should filter duplicates by contact ID when provided', async () => {
      const duplicates = await service.findDuplicates('contact-1');
      
      expect(mockContactService.getAll).toHaveBeenCalled();
      expect(duplicates).toBeInstanceOf(Array);
    });

    it('should return empty array when no duplicates found', async () => {
      const lowSimilarityContacts = [
        createMockContact({ 
          id: 'contact-1', 
          first_name: 'John', 
          last_name: 'Doe',
          email: 'john@company1.com' 
        }),
        createMockContact({ 
          id: 'contact-2', 
          first_name: 'Jane', 
          last_name: 'Smith',
          email: 'jane@company2.com' 
        })
      ];

      mockContactService.getAll.mockResolvedValue({
        success: true,
        data: lowSimilarityContacts
      });

      const duplicates = await service.findDuplicates();
      expect(duplicates).toHaveLength(0);
    });

    it('should handle contact service errors gracefully', async () => {
      mockContactService.getAll.mockResolvedValue({
        success: false,
        error: 'Database error'
      });

      await expect(service.findDuplicates()).rejects.toThrow('Failed to fetch contacts for duplicate analysis');
    });

    it('should include merge preview in duplicate results', async () => {
      const duplicates = await service.findDuplicates();
      
      if (duplicates.length > 0) {
        const duplicate = duplicates[0];
        expect(duplicate).toHaveProperty('mergePreview');
        expect(duplicate.mergePreview).toHaveProperty('primaryContact');
        expect(duplicate.mergePreview).toHaveProperty('duplicateContact');
        expect(duplicate.mergePreview).toHaveProperty('suggestedMerge');
      }
    });
  });

  describe('Get Merge Preview', () => {
    beforeEach(() => {
      mockContactService.getById.mockImplementation((id: string) => {
        if (id === 'contact-1') {
          return Promise.resolve({
            success: true,
            data: createMockContact({ id: 'contact-1', first_name: 'John' })
          });
        }
        if (id === 'contact-2') {
          return Promise.resolve({
            success: true,
            data: createMockContact({ id: 'contact-2', first_name: 'Jonathan' })
          });
        }
        return Promise.resolve({ success: false, error: 'Contact not found' });
      });
    });

    it('should generate merge preview for valid duplicate ID', async () => {
      const duplicateId = 'dup-contact-1___contact-2';
      
      const preview = await service.getMergePreview(duplicateId);
      
      expect(preview).toHaveProperty('id', duplicateId);
      expect(preview).toHaveProperty('primaryContact');
      expect(preview).toHaveProperty('duplicateContact');
      expect(preview).toHaveProperty('suggestedMerge');
      expect(preview).toHaveProperty('conflictFields');
      expect(preview).toHaveProperty('confidence');
    });

    it('should throw error for invalid duplicate ID format', async () => {
      const invalidId = 'invalid-format';
      
      await expect(service.getMergePreview(invalidId)).rejects.toThrow('Invalid duplicate ID format');
    });

    it('should throw error when contacts cannot be fetched', async () => {
      mockContactService.getById.mockResolvedValue({
        success: false,
        error: 'Database error'
      });

      const duplicateId = 'dup-contact-1___contact-2';
      
      await expect(service.getMergePreview(duplicateId)).rejects.toThrow('Failed to fetch contacts for merge preview');
    });
  });

  describe('Merge Duplicate Contacts', () => {
    beforeEach(() => {
      mockContactService.getById.mockImplementation((id: string) => {
        if (id === 'contact-1') {
          return Promise.resolve({
            success: true,
            data: createMockContact({ id: 'contact-1', first_name: 'John' })
          });
        }
        if (id === 'contact-2') {
          return Promise.resolve({
            success: true,
            data: createMockContact({ id: 'contact-2', first_name: 'Jonathan' })
          });
        }
        return Promise.resolve({ success: false, error: 'Contact not found' });
      });

      mockContactService.update.mockResolvedValue({ success: true });
      mockContactService.delete.mockResolvedValue({ success: true });
    });

    it('should successfully merge duplicate contacts', async () => {
      const duplicateId = 'dup-contact-1___contact-2';
      
      const result = await service.mergeDuplicateContacts(duplicateId);
      
      expect(result.success).toBe(true);
      expect(result.primaryContactId).toBe('contact-1');
      expect(result.deletedContactId).toBe('contact-2');
      expect(mockContactService.update).toHaveBeenCalledWith('contact-1', expect.any(Object));
      expect(mockContactService.delete).toHaveBeenCalledWith('contact-2');
    });

    it('should use custom merge data when provided', async () => {
      const duplicateId = 'dup-contact-1___contact-2';
      const customMerge = { first_name: 'Johnny', last_name: 'Doe' };
      
      const result = await service.mergeDuplicateContacts(duplicateId, customMerge);
      
      expect(result.success).toBe(true);
      expect(result.mergedData).toEqual(customMerge);
      expect(mockContactService.update).toHaveBeenCalledWith('contact-1', customMerge);
    });

    it('should throw error when primary contact update fails', async () => {
      mockContactService.update.mockResolvedValue({
        success: false,
        error: 'Update failed'
      });

      const duplicateId = 'dup-contact-1___contact-2';
      
      await expect(service.mergeDuplicateContacts(duplicateId)).rejects.toThrow('Failed to update primary contact');
    });

    it('should throw error when duplicate contact deletion fails', async () => {
      mockContactService.delete.mockResolvedValue({
        success: false,
        error: 'Delete failed'
      });

      const duplicateId = 'dup-contact-1___contact-2';
      
      await expect(service.mergeDuplicateContacts(duplicateId)).rejects.toThrow('Failed to delete duplicate contact');
    });

    it('should throw error for invalid duplicate ID format', async () => {
      const invalidId = 'invalid-format';
      
      await expect(service.mergeDuplicateContacts(invalidId)).rejects.toThrow('Invalid duplicate ID format');
    });
  });

  describe('Edge Cases and Error Handling', () => {
    it('should handle empty contact list', async () => {
      mockContactService.getAll.mockResolvedValue({
        success: true,
        data: []
      });

      const duplicates = await service.findDuplicates();
      expect(duplicates).toHaveLength(0);
    });

    it('should handle contacts with minimal data', async () => {
      const minimalContacts = [
        { id: 'contact-1', first_name: 'John', last_name: 'Doe' },
        { id: 'contact-2', first_name: 'John', last_name: 'Doe' }
      ] as Contact[];

      mockContactService.getAll.mockResolvedValue({
        success: true,
        data: minimalContacts
      });

      const duplicates = await service.findDuplicates();
      expect(duplicates).toBeInstanceOf(Array);
    });

    it('should handle contacts with null/undefined fields', async () => {
      const contact1 = createMockContact({ 
        email: null as any, 
        phone: undefined as any,
        company: null as any
      });
      const contact2 = createMockContact({ 
        email: 'john@company.com',
        phone: '+1-555-0123',
        company: 'Test Corp'
      });

      const result = (service as any).calculateContactSimilarity(contact1, contact2);
      expect(result.confidence).toBeGreaterThan(0);
    });

    it('should not return duplicates below confidence threshold', async () => {
      const lowSimilarityContacts = [
        createMockContact({ 
          id: 'contact-1',
          first_name: 'John',
          last_name: 'Doe',
          email: 'john@company1.com',
          phone: '+1-555-0123',
          company: 'Company A'
        }),
        createMockContact({ 
          id: 'contact-2',
          first_name: 'Jane',
          last_name: 'Smith',
          email: 'jane@company2.com',
          phone: '+1-555-9999',
          company: 'Company B'
        })
      ];

      mockContactService.getAll.mockResolvedValue({
        success: true,
        data: lowSimilarityContacts
      });

      const duplicates = await service.findDuplicates();
      expect(duplicates).toHaveLength(0);
    });
  });

  describe('Performance and Scalability', () => {
    it('should handle large contact lists efficiently', async () => {
      // Generate 100 contacts with some duplicates
      const largeContactList = [];
      for (let i = 0; i < 100; i++) {
        largeContactList.push(createMockContact({
          id: `contact-${i}`,
          first_name: i < 10 ? 'John' : `Person${i}`,
          last_name: i < 10 ? 'Doe' : `LastName${i}`,
          email: i < 10 ? 'john.doe@company.com' : `person${i}@company.com`
        }));
      }

      mockContactService.getAll.mockResolvedValue({
        success: true,
        data: largeContactList
      });

      const startTime = Date.now();
      const duplicates = await service.findDuplicates();
      const endTime = Date.now();

      // Should complete within reasonable time (less than 5 seconds)
      expect(endTime - startTime).toBeLessThan(5000);
      expect(duplicates).toBeInstanceOf(Array);
    });

    it('should avoid duplicate pair processing', async () => {
      const contacts = [
        createMockContact({ id: 'contact-1', first_name: 'John', last_name: 'Doe' }),
        createMockContact({ id: 'contact-2', first_name: 'John', last_name: 'Doe' }),
        createMockContact({ id: 'contact-3', first_name: 'John', last_name: 'Doe' })
      ];

      mockContactService.getAll.mockResolvedValue({
        success: true,
        data: contacts
      });

      const duplicates = await service.findDuplicates();
      
      // Should not have duplicate pairs (e.g., both 1-2 and 2-1)
      const pairIds = duplicates.map(dup => dup.id);
      const uniquePairIds = new Set(pairIds);
      expect(pairIds.length).toBe(uniquePairIds.size);
    });
  });
});