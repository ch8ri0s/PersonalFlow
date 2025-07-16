/**
 * Unit tests for ContactEnhancementService
 * Tests enrichment logging, history retrieval, and integration flows
 */

import { ContactEnhancementService } from '../../../src/services/ContactEnhancementService';
import { Contact, ContactEnrichmentLog, EnhancementResult } from '../../../src/types/database';
import { DatabaseService } from '../../../src/services/DatabaseService';
import { v4 as uuidv4 } from 'uuid';

// Mock the DatabaseService
jest.mock('../../../src/services/DatabaseService');
const MockDatabaseService = DatabaseService as jest.MockedClass<typeof DatabaseService>;

// Mock external dependencies
const mockAIService = {
  enhanceContact: jest.fn(),
};

const mockLinkedInService = {
  enrichContact: jest.fn(),
};

const mockContactService = {
  getById: jest.fn(),
  update: jest.fn(),
};

describe('ContactEnhancementService - TDD Tests', () => {
  let service: ContactEnhancementService;
  let mockDatabaseService: jest.Mocked<DatabaseService>;

  beforeEach(() => {
    jest.clearAllMocks();
    
    // Create mock database service instance
    mockDatabaseService = new MockDatabaseService() as jest.Mocked<DatabaseService>;
    
    // Setup default mock implementations
    mockDatabaseService.dbRun = jest.fn().mockResolvedValue(undefined);
    mockDatabaseService.dbAll = jest.fn().mockResolvedValue([]);
    mockDatabaseService.dbGet = jest.fn().mockResolvedValue(null);

    service = new ContactEnhancementService(
      mockAIService as any,
      mockLinkedInService as any,
      mockContactService as any,
      mockDatabaseService
    );
  });

  describe('Enrichment Logging', () => {
    const sampleContact: Contact = {
      id: 'test-contact-id',
      first_name: 'John',
      last_name: 'Doe',
      created_at: '2024-01-01T00:00:00.000Z',
      updated_at: '2024-01-01T00:00:00.000Z',
      tags: []
    };

    const sampleEnhancementResults: EnhancementResult[] = [
      {
        field: 'job_title',
        oldValue: null,
        newValue: 'Software Engineer',
        confidence: 0.9
      },
      {
        field: 'company',
        oldValue: null,
        newValue: 'Tech Corp',
        confidence: 0.85
      },
      {
        field: 'linkedin',
        oldValue: null,
        newValue: 'https://linkedin.com/in/johndoe',
        confidence: 0.95
      }
    ];

    test('should log enrichment changes to database', async () => {
      // Arrange
      const contactId = sampleContact.id;
      const source = 'ai-analysis';
      const agent = 'mistral-7b';

      // Act
      await (service as any).logEnrichmentChanges(
        contactId,
        sampleEnhancementResults,
        source,
        agent
      );

      // Assert
      expect(mockDatabaseService.dbRun).toHaveBeenCalledTimes(3);
      
      // Verify each enrichment change was logged
      sampleEnhancementResults.forEach((change, index) => {
        const call = mockDatabaseService.dbRun.mock.calls[index];
        expect(call[0]).toContain('INSERT INTO contact_enrichment_log');
        
        const params = call[1];
        expect(params).toEqual([
          expect.any(String), // UUID
          contactId,
          expect.any(String), // enrichment_type (mapped from field)
          change.field,
          change.oldValue,
          change.newValue,
          change.confidence,
          source,
          agent,
          expect.any(String) // timestamp
        ]);
      });
    });

    test('should map field names to enrichment types correctly', () => {
      // Test the private method indirectly by checking logged data
      const expectedMappings = [
        { field: 'job_title', expectedType: 'title' },
        { field: 'company', expectedType: 'company' },
        { field: 'linkedin', expectedType: 'social' },
        { field: 'twitter', expectedType: 'social' },
        { field: 'email', expectedType: 'contact' },
        { field: 'phone', expectedType: 'contact' },
        { field: 'address', expectedType: 'location' },
        { field: 'unknown_field', expectedType: 'other' }
      ];

      expectedMappings.forEach(({ field, expectedType }) => {
        const result = (service as any).getEnrichmentType(field);
        expect(result).toBe(expectedType);
      });
    });

    test('should handle database errors gracefully when logging', async () => {
      // Arrange
      mockDatabaseService.dbRun.mockRejectedValue(new Error('Database error'));
      const consoleSpy = jest.spyOn(console, 'error').mockImplementation();

      // Act - should not throw error
      await expect(
        (service as any).logEnrichmentChanges(
          sampleContact.id,
          sampleEnhancementResults,
          'ai-analysis',
          'mistral-7b'
        )
      ).resolves.not.toThrow();

      // Assert
      expect(consoleSpy).toHaveBeenCalled();
      consoleSpy.mockRestore();
    });

    test('should skip logging when database service is not available', async () => {
      // Arrange
      const serviceWithoutDb = new ContactEnhancementService(
        mockAIService as any,
        mockLinkedInService as any,
        mockContactService as any,
        undefined
      );

      // Act
      await (serviceWithoutDb as any).logEnrichmentChanges(
        sampleContact.id,
        sampleEnhancementResults,
        'ai-analysis',
        'mistral-7b'
      );

      // Assert
      expect(mockDatabaseService.dbRun).not.toHaveBeenCalled();
    });
  });

  describe('Enrichment History Retrieval', () => {
    const sampleHistoryData: ContactEnrichmentLog[] = [
      {
        id: uuidv4(),
        contact_id: 'test-contact-id',
        enrichment_type: 'title',
        field_updated: 'job_title',
        previous_value: null,
        new_value: 'Software Engineer',
        confidence_score: 0.9,
        source: 'ai-analysis',
        enrichment_agent: 'mistral-7b',
        created_at: '2024-01-01T00:00:00.000Z'
      },
      {
        id: uuidv4(),
        contact_id: 'test-contact-id',
        enrichment_type: 'company',
        field_updated: 'company',
        previous_value: null,
        new_value: 'Tech Corp',
        confidence_score: 0.85,
        source: 'linkedin',
        enrichment_agent: 'linkedin-scraper',
        created_at: '2024-01-01T01:00:00.000Z'
      }
    ];

    test('should retrieve enrichment history for a contact', async () => {
      // Arrange
      mockDatabaseService.dbAll.mockResolvedValue(sampleHistoryData);
      const contactId = 'test-contact-id';

      // Act
      const result = await service.getEnhancementHistory(contactId);

      // Assert
      expect(result.success).toBe(true);
      expect(result.data).toEqual(sampleHistoryData);
      expect(mockDatabaseService.dbAll).toHaveBeenCalledWith(
        expect.stringContaining('SELECT * FROM contact_enrichment_log'),
        [contactId]
      );
    });

    test('should filter by minimum confidence when specified', async () => {
      // Arrange
      const filteredData = sampleHistoryData.filter(item => item.confidence_score >= 0.9);
      mockDatabaseService.dbAll.mockResolvedValue(filteredData);
      const contactId = 'test-contact-id';
      const minConfidence = 0.9;

      // Act
      const result = await service.getEnhancementHistory(contactId, minConfidence);

      // Assert
      expect(result.success).toBe(true);
      expect(result.data).toEqual(filteredData);
      expect(mockDatabaseService.dbAll).toHaveBeenCalledWith(
        expect.stringContaining('AND confidence_score >= ?'),
        [contactId, minConfidence]
      );
    });

    test('should handle database errors when retrieving history', async () => {
      // Arrange
      mockDatabaseService.dbAll.mockRejectedValue(new Error('Database error'));
      const contactId = 'test-contact-id';

      // Act
      const result = await service.getEnhancementHistory(contactId);

      // Assert
      expect(result.success).toBe(false);
      expect(result.message).toBe('Failed to retrieve enrichment history');
    });

    test('should return error when database service is not available', async () => {
      // Arrange
      const serviceWithoutDb = new ContactEnhancementService(
        mockAIService as any,
        mockLinkedInService as any,
        mockContactService as any,
        undefined
      );

      // Act
      const result = await serviceWithoutDb.getEnhancementHistory('test-contact-id');

      // Assert
      expect(result.success).toBe(false);
      expect(result.message).toBe('DatabaseService not available');
    });
  });

  describe('Enhancement Integration Flow', () => {
    const sampleContact: Contact = {
      id: 'test-contact-id',
      first_name: 'John',
      last_name: 'Doe',
      created_at: '2024-01-01T00:00:00.000Z',
      updated_at: '2024-01-01T00:00:00.000Z',
      tags: []
    };

    test('should log AI enhancement changes during enhancement process', async () => {
      // Arrange
      const enhancementData = {
        contact: { ...sampleContact, job_title: 'Software Engineer' },
        changes: [
          {
            field: 'job_title',
            oldValue: null,
            newValue: 'Software Engineer',
            confidence: 0.9
          }
        ],
        relationships: [],
        rawOutput: 'AI analysis complete'
      };

      mockContactService.getById.mockResolvedValue(sampleContact);
      mockAIService.enhanceContact.mockResolvedValue(enhancementData);
      mockContactService.update.mockResolvedValue({ success: true });
      mockContactService.getById.mockResolvedValueOnce(sampleContact)
        .mockResolvedValueOnce(enhancementData.contact);

      // Act
      const result = await service.enhanceContact('test-contact-id');

      // Assert
      expect(result.success).toBe(true);
      expect(mockDatabaseService.dbRun).toHaveBeenCalledWith(
        expect.stringContaining('INSERT INTO contact_enrichment_log'),
        expect.arrayContaining([
          expect.any(String), // UUID
          'test-contact-id',
          'title', // mapped from job_title
          'job_title',
          null,
          'Software Engineer',
          0.9,
          'ai-analysis',
          'mistral-7b',
          expect.any(String) // timestamp
        ])
      );
    });

    test('should log LinkedIn enhancement changes separately', async () => {
      // Arrange
      const aiData = {
        contact: sampleContact,
        changes: [],
        relationships: [],
        rawOutput: 'AI analysis complete'
      };

      const linkedInData = {
        success: true,
        data: {
          data: { linkedin: 'https://linkedin.com/in/johndoe' },
          changes: [
            {
              field: 'linkedin',
              oldValue: null,
              newValue: 'https://linkedin.com/in/johndoe',
              confidence: 0.95
            }
          ]
        }
      };

      mockContactService.getById.mockResolvedValue({ ...sampleContact, linkedin: 'existing-url' });
      mockAIService.enhanceContact.mockResolvedValue(aiData);
      mockLinkedInService.enrichContact.mockResolvedValue(linkedInData);
      mockContactService.update.mockResolvedValue({ success: true });
      mockContactService.getById.mockResolvedValueOnce(sampleContact)
        .mockResolvedValueOnce({ ...sampleContact, linkedin: 'https://linkedin.com/in/johndoe' });

      // Act
      const result = await service.enhanceContact('test-contact-id');

      // Assert
      expect(result.success).toBe(true);
      
      // Should have logged LinkedIn changes
      expect(mockDatabaseService.dbRun).toHaveBeenCalledWith(
        expect.stringContaining('INSERT INTO contact_enrichment_log'),
        expect.arrayContaining([
          expect.any(String), // UUID
          'test-contact-id',
          'social', // mapped from linkedin
          'linkedin',
          null,
          'https://linkedin.com/in/johndoe',
          0.95,
          'linkedin',
          'linkedin-scraper',
          expect.any(String) // timestamp
        ])
      );
    });

    test('should handle enhancement failures gracefully without affecting logging', async () => {
      // Arrange
      mockContactService.getById.mockResolvedValue(sampleContact);
      mockAIService.enhanceContact.mockRejectedValue(new Error('AI service error'));

      // Act
      const result = await service.enhanceContact('test-contact-id');

      // Assert
      expect(result.success).toBe(false);
      expect(result.message).toBe('Enhancement failed');
      // Should not have attempted to log anything
      expect(mockDatabaseService.dbRun).not.toHaveBeenCalled();
    });
  });

  describe('Service Lifecycle', () => {
    test('should initialize successfully', async () => {
      // Act & Assert
      await expect(service.initialize()).resolves.not.toThrow();
    });

    test('should shutdown successfully', async () => {
      // Act & Assert
      await expect(service.shutdown()).resolves.not.toThrow();
    });

    test('should throw error if required services are missing during initialization', async () => {
      // Arrange
      const invalidService = new ContactEnhancementService(
        null as any,
        mockLinkedInService as any,
        mockContactService as any,
        mockDatabaseService
      );

      // Act & Assert
      await expect(invalidService.initialize()).rejects.toThrow('Required services not provided');
    });
  });
});