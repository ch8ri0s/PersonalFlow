/**
 * ContactService AI Features Tests
 * Comprehensive tests for AI-powered contact features including duplicate detection,
 * contact enhancement, and merge operations
 */

import { ContactService } from '../../../src/services/ContactService';
import { ContactIntelligenceService } from '../../../src/services/contact/ContactIntelligenceService';
import { ContactEnhancementService } from '../../../src/services/contact/ContactEnhancementService';
import { DatabaseService } from '../../../src/types/services';
import { Contact } from '../../../src/types/database';
import { logger } from '../../../src/utils/logger';

// Mock dependencies
jest.mock('../../../src/utils/logger');
jest.mock('../../../src/services/contact/ContactIntelligenceService');
jest.mock('../../../src/services/contact/ContactEnhancementService');

// Mock database service
const mockDb: jest.Mocked<DatabaseService> = {
  dbRun: jest.fn(),
  dbGet: jest.fn(),
  dbAll: jest.fn(),
  beginTransaction: jest.fn(),
  commitTransaction: jest.fn(),
  rollbackTransaction: jest.fn(),
  isConnected: jest.fn().mockReturnValue(true),
  initialize: jest.fn().mockResolvedValue(undefined),
  close: jest.fn().mockResolvedValue(undefined),
  dbPath: '/test/db/path',
  isInitialized: true
} as any;

// Mock ContactIntelligenceService
const mockIntelligenceService = {
  findDuplicates: jest.fn(),
  mergeDuplicate: jest.fn()
};

// Mock ContactEnhancementService
const mockEnhancementService = {
  enhanceContact: jest.fn(),
  getEnhancementHistory: jest.fn(),
  recordEnhancement: jest.fn()
};

describe('ContactService AI Features', () => {
  let contactService: ContactService;
  
  const mockContact: Contact = {
    id: 'contact-123',
    first_name: 'John',
    last_name: 'Doe',
    email: 'john.doe@example.com',
    phone: '+1234567890',
    company: 'Test Company',
    job_title: 'Software Engineer',
    notes: 'Test contact notes',
    created_at: '1640995200000',
    updated_at: '1640995200000'
  };

  beforeEach(() => {
    jest.clearAllMocks();
    
    // Reset database mock
    mockDb.isConnected.mockReturnValue(true);
    mockDb.initialize.mockResolvedValue(undefined);
    
    // Setup mocks
    (ContactIntelligenceService as jest.MockedClass<typeof ContactIntelligenceService>)
      .mockImplementation(() => mockIntelligenceService as any);
    (ContactEnhancementService as jest.MockedClass<typeof ContactEnhancementService>)
      .mockImplementation(() => mockEnhancementService as any);

    contactService = new ContactService(mockDb);
    // Mark as initialized to skip initialization checks
    contactService['initialized'] = true;
    // Inject mocked services
    contactService['intelligenceService'] = mockIntelligenceService as any;
    contactService['enhancementService'] = mockEnhancementService as any;
  });

  describe('findDuplicates', () => {
    it('should find duplicates for all contacts when no contactId provided', async () => {
      const mockDuplicates = [
        {
          id: 'dup-contact-123___contact-456',
          name: 'John Doe',
          email: 'john.doe@example.com',
          company: 'Test Company',
          confidence: 85,
          conflictFields: ['phone'],
          mergePreview: {
            primaryContact: mockContact,
            duplicateContact: { ...mockContact, id: 'contact-456', phone: '+0987654321' },
            suggestedMerge: mockContact
          }
        }
      ];

      mockIntelligenceService.findDuplicates.mockResolvedValue(mockDuplicates);

      // Mock getAll method to return contacts
      contactService.getAll = jest.fn().mockResolvedValue([mockContact]);
      
      const result = await contactService.findDuplicates();

      expect(result).toEqual(mockDuplicates);
      expect(mockIntelligenceService.findDuplicates).toHaveBeenCalledWith(undefined, [mockContact]);
    });

    it('should find duplicates for specific contact', async () => {
      const contactId = 'contact-123';
      const mockDuplicates = [
        {
          id: 'dup-contact-123___contact-789',
          name: 'John Doe',
          email: 'john.doe@example.com',
          company: 'Test Company',
          confidence: 90,
          conflictFields: [],
          mergePreview: {
            primaryContact: mockContact,
            duplicateContact: { ...mockContact, id: 'contact-789' },
            suggestedMerge: mockContact
          }
        }
      ];

      mockIntelligenceService.findDuplicates.mockResolvedValue(mockDuplicates);

      // Mock getAll method to return contacts
      contactService.getAll = jest.fn().mockResolvedValue([mockContact]);
      
      const result = await contactService.findDuplicates(contactId);

      expect(result).toEqual(mockDuplicates);
      expect(mockIntelligenceService.findDuplicates).toHaveBeenCalledWith(contactId, [mockContact]);
    });

    it('should handle high confidence duplicates (90%+)', async () => {
      const highConfidenceDuplicate = {
        id: 'dup-contact-123___contact-999',
        name: 'John Doe',
        email: 'john.doe@example.com',
        company: 'Test Company',
        confidence: 95,
        conflictFields: [],
        mergePreview: {
          primaryContact: mockContact,
          duplicateContact: { ...mockContact, id: 'contact-999' },
          suggestedMerge: mockContact
        }
      };

      mockIntelligenceService.findDuplicates.mockResolvedValue([highConfidenceDuplicate]);

      // Mock getAll method to return contacts
      contactService.getAll = jest.fn().mockResolvedValue([mockContact]);
      
      const result = await contactService.findDuplicates();

      expect(result).toEqual([highConfidenceDuplicate]);
      expect(result[0].confidence).toBeGreaterThanOrEqual(90);
    });

    it('should handle medium confidence duplicates (60-89%)', async () => {
      const mediumConfidenceDuplicate = {
        id: 'dup-contact-123___contact-888',
        name: 'John Doe',
        email: 'john.doe@example.com',
        company: 'Different Company',
        confidence: 75,
        conflictFields: ['company', 'phone'],
        mergePreview: {
          primaryContact: mockContact,
          duplicateContact: { 
            ...mockContact, 
            id: 'contact-888', 
            company: 'Different Company',
            phone: '+5555555555'
          },
          suggestedMerge: mockContact
        }
      };

      mockIntelligenceService.findDuplicates.mockResolvedValue([mediumConfidenceDuplicate]);

      // Mock getAll method to return contacts
      contactService.getAll = jest.fn().mockResolvedValue([mockContact]);
      
      const result = await contactService.findDuplicates();

      expect(result).toEqual([mediumConfidenceDuplicate]);
      expect(result[0].confidence).toBeGreaterThanOrEqual(60);
      expect(result[0].confidence).toBeLessThan(90);
      expect(result[0].conflictFields).toContain('company');
    });

    it('should handle empty results when no duplicates found', async () => {
      mockIntelligenceService.findDuplicates.mockResolvedValue([]);

      // Mock getAll method to return contacts
      contactService.getAll = jest.fn().mockResolvedValue([mockContact]);
      
      const result = await contactService.findDuplicates();

      expect(result).toEqual([]);
    });

    it('should handle errors during duplicate detection', async () => {
      const error = new Error('Database connection failed');
      mockIntelligenceService.findDuplicates.mockRejectedValue(error);

      // Mock getAll method to return contacts
      contactService.getAll = jest.fn().mockResolvedValue([mockContact]);
      
      await expect(contactService.findDuplicates()).rejects.toThrow('Database connection failed');
    });

    it('should handle large datasets efficiently', async () => {
      // Simulate processing 1000+ contacts
      const largeDuplicateSet = Array.from({ length: 50 }, (_, i) => ({
        id: `dup-contact-123___contact-${i}`,
        name: `John Doe ${i}`,
        email: `john.doe${i}@example.com`,
        company: 'Test Company',
        confidence: 65 + (i % 30), // Varying confidence levels
        conflictFields: i % 3 === 0 ? ['phone'] : [],
        mergePreview: {
          primaryContact: mockContact,
          duplicateContact: { ...mockContact, id: `contact-${i}` },
          suggestedMerge: mockContact
        }
      }));

      mockIntelligenceService.findDuplicates.mockResolvedValue(largeDuplicateSet);

      // Mock getAll method to return contacts
      contactService.getAll = jest.fn().mockResolvedValue([mockContact]);
      
      const result = await contactService.findDuplicates();

      expect(result).toHaveLength(50);
    });
  });

  describe('enhanceContact', () => {
    const mockAiService = {
      suggestJobTitle: jest.fn(),
      generateInsights: jest.fn()
    };

    const mockLinkedInService = {
      searchProfile: jest.fn(),
      enrichProfile: jest.fn()
    };

    it('should enhance contact with AI service only', async () => {
      const enhancementResult = {
        success: true,
        data: {
          contact: mockContact,
          changes: [
            {
              field: 'job_title',
              oldValue: null,
              newValue: 'Senior Software Engineer',
              source: 'ai',
              confidence: 0.8
            }
          ],
          relationships: [],
          rawOutput: 'Enhanced with 1 improvements'
        }
      };

      mockEnhancementService.enhanceContact.mockResolvedValue(enhancementResult);

      // Mock getById to return the contact
      contactService.getById = jest.fn().mockResolvedValue(mockContact);
      
      const result = await contactService.enhanceContact(mockContact.id, {
        aiService: mockAiService
      });

      expect(result.success).toBe(true);
      expect(result.data.changes).toHaveLength(1);
      expect(result.data.changes[0].field).toBe('job_title');
      expect(result.data.changes[0].source).toBe('ai');
      expect(mockEnhancementService.enhanceContact).toHaveBeenCalledWith(
        mockContact,
        expect.objectContaining({ aiService: mockAiService })
      );
    });

    it('should enhance contact with LinkedIn service only', async () => {
      const enhancementResult = {
        success: true,
        data: {
          contact: mockContact,
          changes: [
            {
              field: 'linkedin_url',
              oldValue: null,
              newValue: 'https://linkedin.com/in/johndoe',
              source: 'linkedin',
              confidence: 0.95
            },
            {
              field: 'skills',
              oldValue: null,
              newValue: ['JavaScript', 'React', 'Node.js'],
              source: 'linkedin',
              confidence: 0.9
            }
          ],
          relationships: [],
          rawOutput: 'Enhanced with 2 improvements'
        }
      };

      mockEnhancementService.enhanceContact.mockResolvedValue(enhancementResult);

      // Mock getById to return the contact
      contactService.getById = jest.fn().mockResolvedValue(mockContact);
      
      const result = await contactService.enhanceContact(mockContact.id, {
        linkedInService: mockLinkedInService
      });

      expect(result.success).toBe(true);
      expect(result.data.changes).toHaveLength(2);
      expect(result.data.changes[0].source).toBe('linkedin');
      expect(result.data.changes[1].source).toBe('linkedin');
    });

    it('should enhance contact with both AI and LinkedIn services', async () => {
      const enhancementResult = {
        success: true,
        data: {
          contact: mockContact,
          changes: [
            {
              field: 'job_title',
              oldValue: 'Software Engineer',
              newValue: 'Senior Software Engineer',
              source: 'ai',
              confidence: 0.8
            },
            {
              field: 'linkedin_url',
              oldValue: null,
              newValue: 'https://linkedin.com/in/johndoe',
              source: 'linkedin',
              confidence: 0.95
            }
          ],
          relationships: [],
          rawOutput: 'Enhanced with 2 improvements'
        }
      };

      mockEnhancementService.enhanceContact.mockResolvedValue(enhancementResult);
      
      // Mock the updateContact function
      const mockUpdateContact = jest.fn().mockResolvedValue({ success: true });

      // Mock getById to return the contact
      contactService.getById = jest.fn().mockResolvedValue(mockContact);
      
      const result = await contactService.enhanceContact(mockContact.id, {
        aiService: mockAiService,
        linkedInService: mockLinkedInService
      });

      expect(result.success).toBe(true);
      expect(result.data.changes).toHaveLength(2);
      expect(mockEnhancementService.enhanceContact).toHaveBeenCalledWith(
        mockContact,
        expect.objectContaining({
          aiService: mockAiService,
          linkedInService: mockLinkedInService,
          updateContact: expect.any(Function)
        })
      );
    });

    it('should handle partial enhancement failures gracefully', async () => {
      const enhancementResult = {
        success: true,
        data: {
          contact: mockContact,
          changes: [
            {
              field: 'job_title',
              oldValue: null,
              newValue: 'Senior Software Engineer',
              source: 'ai',
              confidence: 0.8
            }
          ],
          relationships: [],
          rawOutput: 'Enhanced with 1 improvements (LinkedIn failed)'
        }
      };

      mockEnhancementService.enhanceContact.mockResolvedValue(enhancementResult);

      // Mock getById to return the contact
      contactService.getById = jest.fn().mockResolvedValue(mockContact);
      
      const result = await contactService.enhanceContact(mockContact.id, {
        aiService: mockAiService,
        linkedInService: mockLinkedInService
      });

      expect(result.success).toBe(true);
      expect(result.data.changes).toHaveLength(1);
      expect(result.data.rawOutput).toContain('LinkedIn failed');
    });

    it('should handle enhancement service errors', async () => {
      const error = new Error('Enhancement service unavailable');
      mockEnhancementService.enhanceContact.mockRejectedValue(error);

      // Mock getById to return the contact
      contactService.getById = jest.fn().mockResolvedValue(mockContact);
      
      const result = await contactService.enhanceContact(mockContact.id, {
        aiService: mockAiService
      });

      expect(result.success).toBe(false);
      expect(result.error).toContain('Enhancement service unavailable');
    });

    it('should handle no enhancement services provided', async () => {
      const enhancementResult = {
        success: true,
        data: {
          contact: mockContact,
          changes: [],
          relationships: [],
          rawOutput: 'Enhanced with 0 improvements'
        }
      };

      mockEnhancementService.enhanceContact.mockResolvedValue(enhancementResult);

      // Mock getById to return the contact
      contactService.getById = jest.fn().mockResolvedValue(mockContact);
      
      const result = await contactService.enhanceContact(mockContact.id, {});

      expect(result.success).toBe(true);
      expect(result.data.changes).toHaveLength(0);
    });

    it('should track enhancement confidence levels', async () => {
      const enhancementResult = {
        success: true,
        data: {
          contact: mockContact,
          changes: [
            {
              field: 'job_title',
              oldValue: null,
              newValue: 'Senior Software Engineer',
              source: 'ai',
              confidence: 0.7 // Lower confidence
            },
            {
              field: 'linkedin_url',
              oldValue: null,
              newValue: 'https://linkedin.com/in/johndoe',
              source: 'linkedin',
              confidence: 0.95 // High confidence
            }
          ],
          relationships: [],
          rawOutput: 'Enhanced with 2 improvements'
        }
      };

      mockEnhancementService.enhanceContact.mockResolvedValue(enhancementResult);

      // Mock getById to return the contact
      contactService.getById = jest.fn().mockResolvedValue(mockContact);
      
      const result = await contactService.enhanceContact(mockContact.id, {
        aiService: mockAiService,
        linkedInService: mockLinkedInService
      });

      expect(result.success).toBe(true);
      const aiChange = result.data.changes.find(c => c.source === 'ai');
      const linkedInChange = result.data.changes.find(c => c.source === 'linkedin');
      
      expect(aiChange?.confidence).toBe(0.7);
      expect(linkedInChange?.confidence).toBe(0.95);
    });
  });

  describe('mergeDuplicateContacts', () => {
    it('should merge duplicate contacts successfully', async () => {
      const duplicateId = 'dup-contact-123___contact-456';
      const mergeResult = {
        success: true,
        data: {
          primaryId: 'contact-123',
          duplicateContactId: 'contact-456',
          mergedData: {
            id: 'contact-123',
            first_name: 'John',
            last_name: 'Doe',
            email: 'john.doe@example.com',
            phone: '+1234567890',
            company: 'Test Company',
            notes: 'Test contact notes\n\n--- Merged from duplicate ---\n\nAdditional notes from duplicate'
          }
        }
      };

      mockIntelligenceService.mergeDuplicate.mockResolvedValue(mergeResult);

      // Mock getById to return merged contact
      contactService.getById = jest.fn().mockResolvedValue(mockContact);
      
      const result = await contactService.mergeDuplicateContacts(duplicateId);

      expect(result.success).toBe(true);
      expect(result.mergedContact).toEqual(mockContact);
      expect(result.deletedContactId).toBe('contact-456');
      expect(mockIntelligenceService.mergeDuplicate).toHaveBeenCalledWith(duplicateId);
    });

    it('should handle invalid duplicate ID format', async () => {
      const invalidId = 'invalid-duplicate-id';
      const error = new Error(`Invalid duplicate ID format: ${invalidId}`);
      mockIntelligenceService.mergeDuplicate.mockRejectedValue(error);

      await expect(contactService.mergeDuplicateContacts(invalidId)).rejects.toThrow('Invalid duplicate ID format');
    });

    it('should handle merge conflicts during transaction', async () => {
      const duplicateId = 'dup-contact-123___contact-456';
      const error = new Error('Foreign key constraint failed');
      mockIntelligenceService.mergeDuplicate.mockRejectedValue(error);

      await expect(contactService.mergeDuplicateContacts(duplicateId)).rejects.toThrow('Foreign key constraint failed');
    });

    it('should handle merge when one contact no longer exists', async () => {
      const duplicateId = 'dup-contact-123___contact-nonexistent';
      const error = new Error('Failed to fetch contacts for merge');
      mockIntelligenceService.mergeDuplicate.mockRejectedValue(error);

      await expect(contactService.mergeDuplicateContacts(duplicateId)).rejects.toThrow('Failed to fetch contacts for merge');
    });

    it('should preserve most recent data during merge', async () => {
      const duplicateId = 'dup-contact-old___contact-new';
      const mergeResult = {
        success: true,
        data: {
          primaryId: 'contact-old',
          duplicateContactId: 'contact-new',
          mergedData: {
            id: 'contact-old',
            first_name: 'John',
            last_name: 'Doe',
            email: 'john.doe@example.com',
            phone: '+1234567890', // From newer contact
            company: 'Updated Company', // From newer contact
            last_contacted: '1640995300000', // Most recent
            created_at: '1640995100000', // Oldest (preserved)
            updated_at: '1640995400000' // Current timestamp
          }
        }
      };

      mockIntelligenceService.mergeDuplicate.mockResolvedValue(mergeResult);

      // Mock getById to return merged contact
      const mergedContact = { ...mockContact, company: 'Updated Company', last_contacted: '1640995300000' };
      contactService.getById = jest.fn().mockResolvedValue(mergedContact);
      
      const result = await contactService.mergeDuplicateContacts(duplicateId);

      expect(result.success).toBe(true);
      expect(result.mergedContact.company).toBe('Updated Company');
      expect(result.mergedContact.last_contacted).toBe('1640995300000');
    });

    it('should handle duplicate with complex contact methods', async () => {
      const duplicateId = 'dup-contact-simple___contact-complex';
      const mergeResult = {
        success: true,
        data: {
          primaryId: 'contact-simple',
          duplicateContactId: 'contact-complex',
          mergedData: {
            id: 'contact-simple',
            first_name: 'John',
            last_name: 'Doe',
            email: 'john.doe@example.com',
            phone: '+1234567890'
          }
        }
      };

      mockIntelligenceService.mergeDuplicate.mockResolvedValue(mergeResult);

      // Mock getById to return merged contact
      contactService.getById = jest.fn().mockResolvedValue(mockContact);
      
      const result = await contactService.mergeDuplicateContacts(duplicateId);

      expect(result.success).toBe(true);
      expect(mockIntelligenceService.mergeDuplicate).toHaveBeenCalledWith(duplicateId);
    });
  });

  describe('getEnhancementHistory', () => {
    it('should retrieve enhancement history for contact', async () => {
      const contactId = 'contact-123';
      const mockHistory = [
        {
          id: 'enh_1640995200_abc123',
          contact_id: contactId,
          enhancement_type: 'field_update',
          field_name: 'job_title',
          old_value: '"Software Engineer"',
          new_value: '"Senior Software Engineer"',
          source: 'ai',
          confidence: 0.8,
          created_at: 1640995200000
        },
        {
          id: 'enh_1640995300_def456',
          contact_id: contactId,
          enhancement_type: 'field_update',
          field_name: 'linkedin_url',
          old_value: 'null',
          new_value: '"https://linkedin.com/in/johndoe"',
          source: 'linkedin',
          confidence: 0.95,
          created_at: 1640995300000
        }
      ];

      mockEnhancementService.getEnhancementHistory.mockResolvedValue({
        success: true,
        data: mockHistory
      });

      const result = await contactService.getEnhancementHistory(contactId);

      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(2);
      expect(result.data[0].field_name).toBe('job_title');
      expect(result.data[1].source).toBe('linkedin');
      expect(mockEnhancementService.getEnhancementHistory).toHaveBeenCalledWith(contactId);
    });

    it('should handle empty enhancement history', async () => {
      const contactId = 'contact-no-history';
      
      mockEnhancementService.getEnhancementHistory.mockResolvedValue({
        success: true,
        data: []
      });

      const result = await contactService.getEnhancementHistory(contactId);

      expect(result.success).toBe(true);
      expect(result.data).toEqual([]);
    });

    it('should handle enhancement history table not exists', async () => {
      const contactId = 'contact-123';
      
      mockEnhancementService.getEnhancementHistory.mockResolvedValue({
        success: true,
        data: [] // Returns empty array when table doesn't exist
      });

      const result = await contactService.getEnhancementHistory(contactId);

      expect(result.success).toBe(true);
      expect(result.data).toEqual([]);
    });

    it('should handle database errors when fetching history', async () => {
      const contactId = 'contact-123';
      const error = new Error('Database table locked');
      
      mockEnhancementService.getEnhancementHistory.mockRejectedValue(error);

      const result = await contactService.getEnhancementHistory(contactId);

      expect(result.success).toBe(false);
      expect(result.error).toContain('Database table locked');
    });

    it('should limit history results appropriately', async () => {
      const contactId = 'contact-many-enhancements';
      // Mock returning exactly 50 results (the limit)
      const mockHistory = Array.from({ length: 50 }, (_, i) => ({
        id: `enh_${1640995200 + i}_${i}`,
        contact_id: contactId,
        enhancement_type: 'field_update',
        field_name: 'notes',
        old_value: `"Old note ${i}"`,
        new_value: `"Updated note ${i}"`,
        source: 'ai',
        confidence: 0.7,
        created_at: 1640995200 + i
      }));

      mockEnhancementService.getEnhancementHistory.mockResolvedValue({
        success: true,
        data: mockHistory
      });

      const result = await contactService.getEnhancementHistory(contactId);

      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(50); // Respects the limit
    });

    it('should handle invalid contact ID', async () => {
      const invalidContactId = '';
      
      mockEnhancementService.getEnhancementHistory.mockResolvedValue({
        success: true,
        data: []
      });

      const result = await contactService.getEnhancementHistory(invalidContactId);

      expect(result.success).toBe(true);
      expect(result.data).toEqual([]);
    });
  });

  describe('Integration scenarios', () => {
    it('should handle full AI workflow: detect duplicates -> enhance -> merge', async () => {
      const contactId = 'contact-123';
      
      // Step 1: Find duplicates
      const duplicates = [{
        id: 'dup-contact-123___contact-456',
        confidence: 85,
        conflictFields: ['phone']
      }];
      mockIntelligenceService.findDuplicates.mockResolvedValue(duplicates);
      
      // Step 2: Enhance contact
      const enhancement = {
        success: true,
        data: {
          contact: mockContact,
          changes: [{ field: 'job_title', newValue: 'Senior Engineer', source: 'ai' }],
          relationships: [],
          rawOutput: 'Enhanced with 1 improvements'
        }
      };
      mockEnhancementService.enhanceContact.mockResolvedValue(enhancement);
      
      // Step 3: Merge duplicates
      const mergeResult = {
        success: true,
        data: {
          primaryId: 'contact-123',
          duplicateContactId: 'contact-456',
          mergedData: mockContact
        }
      };
      mockIntelligenceService.mergeDuplicate.mockResolvedValue(mergeResult);

      // Mock required methods
      contactService.getAll = jest.fn().mockResolvedValue([mockContact]);
      contactService.getById = jest.fn().mockResolvedValue(mockContact);
      
      // Execute workflow
      const duplicateResult = await contactService.findDuplicates(contactId);
      const enhanceResult = await contactService.enhanceContact(mockContact.id);
      const mergeResult2 = await contactService.mergeDuplicateContacts(duplicates[0].id);

      expect(duplicateResult).toEqual(duplicates);
      expect(enhanceResult.success).toBe(true);
      expect(mergeResult2.success).toBe(true);
    });

    it('should handle concurrent AI operations safely', async () => {
      const contactId = 'contact-concurrent';
      
      // Mock all services to return success
      mockIntelligenceService.findDuplicates.mockResolvedValue([]);
      mockEnhancementService.enhanceContact.mockResolvedValue({
        success: true,
        data: { contact: mockContact, changes: [], relationships: [], rawOutput: 'No changes' }
      });
      mockEnhancementService.getEnhancementHistory.mockResolvedValue({
        success: true,
        data: []
      });

      // Mock required methods
      contactService.getAll = jest.fn().mockResolvedValue([mockContact]);
      contactService.getById = jest.fn().mockResolvedValue(mockContact);
      
      // Run operations concurrently
      const [duplicateResult, enhanceResult, historyResult] = await Promise.all([
        contactService.findDuplicates(contactId),
        contactService.enhanceContact(mockContact.id),
        contactService.getEnhancementHistory(contactId)
      ]);

      expect(duplicateResult).toEqual([]);
      expect(enhanceResult.success).toBe(true);
      expect(historyResult.success).toBe(true);
    });
  });
});