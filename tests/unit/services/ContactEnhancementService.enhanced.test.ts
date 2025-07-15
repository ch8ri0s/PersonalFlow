/**
 * Comprehensive test suite for ContactEnhancementService with enhanced logging
 * Tests the full enrichment flow with step-by-step logging functionality
 */

import { ContactEnhancementService } from '../../../src/services/ContactEnhancementService';
import { Contact, EnhancementResult, Relationship, ContactEnrichmentLog } from '../../../src/types/database';
import { AIService, LinkedInService, ContactService, DatabaseService, ServiceResult } from '../../../src/types/services';

// Mock implementations
const mockDatabaseService = {
  dbRun: jest.fn(),
  dbAll: jest.fn(),
  initialize: jest.fn(),
  shutdown: jest.fn()
} as unknown as jest.Mocked<DatabaseService>;

const mockAIService = {
  enhanceContact: jest.fn(),
  initialize: jest.fn(),
  shutdown: jest.fn()
} as unknown as jest.Mocked<AIService>;

const mockLinkedInService = {
  enrichContact: jest.fn(),
  initialize: jest.fn(),
  shutdown: jest.fn()
} as unknown as jest.Mocked<LinkedInService>;

const mockContactService = {
  getById: jest.fn(),
  update: jest.fn(),
  initialize: jest.fn(),
  shutdown: jest.fn()
} as unknown as jest.Mocked<ContactService>;

describe('ContactEnhancementService Enhanced Logging', () => {
  let service: ContactEnhancementService;
  let mockContact: Contact;
  let mockAIEnhancements: any;
  let mockLinkedInResult: ServiceResult<any>;

  beforeEach(() => {
    jest.clearAllMocks();
    
    service = new ContactEnhancementService(
      mockAIService,
      mockLinkedInService,
      mockContactService,
      mockDatabaseService
    );

    mockContact = {
      id: 'test-contact-id',
      first_name: 'John',
      last_name: 'Doe',
      email: 'john.doe@example.com',
      linkedin: 'https://linkedin.com/in/johndoe',
      created_at: '2024-01-01T00:00:00Z',
      updated_at: '2024-01-01T00:00:00Z'
    };

    mockAIEnhancements = {
      contact: { ...mockContact, job_title: 'Software Engineer' },
      changes: [
        {
          field: 'job_title',
          oldValue: null,
          newValue: 'Software Engineer',
          confidence: 0.9,
          source: 'ai-analysis'
        }
      ],
      relationships: [],
      rawOutput: 'AI analysis completed'
    };

    mockLinkedInResult = {
      success: true,
      data: {
        data: { company: 'Tech Corp' },
        changes: [
          {
            field: 'company',
            oldValue: null,
            newValue: 'Tech Corp',
            confidence: 0.95,
            source: 'linkedin'
          }
        ]
      }
    };
  });

  describe('Enhanced enrichment with step logging', () => {
    it('should log enrichment start step', async () => {
      // Arrange
      mockContactService.getById.mockResolvedValue(mockContact);
      mockAIService.enhanceContact.mockResolvedValue(mockAIEnhancements);
      mockLinkedInService.enrichContact.mockResolvedValue(mockLinkedInResult);
      mockContactService.update.mockResolvedValue({ success: true, data: mockContact });
      mockDatabaseService.dbRun.mockResolvedValue({ changes: 1, lastID: 1 });

      // Act
      await service.enhanceContact('test-contact-id');

      // Assert
      expect(mockDatabaseService.dbRun).toHaveBeenCalledWith(
        expect.stringContaining('INSERT INTO contact_enrichment_log'),
        expect.arrayContaining([
          expect.any(String), // id
          'test-contact-id',
          'enrichment_started',
          'start',
          '',
          'Enhancement process initiated',
          1.0,
          'system',
          'enhancement-service',
          expect.any(String) // timestamp
        ])
      );
    });

    it('should log AI analysis start and completion steps', async () => {
      // Arrange
      mockContactService.getById.mockResolvedValue(mockContact);
      mockAIService.enhanceContact.mockResolvedValue(mockAIEnhancements);
      mockLinkedInService.enrichContact.mockResolvedValue(mockLinkedInResult);
      mockContactService.update.mockResolvedValue({ success: true, data: mockContact });
      mockDatabaseService.dbRun.mockResolvedValue({ changes: 1, lastID: 1 });

      // Act
      await service.enhanceContact('test-contact-id');

      // Assert - AI analysis start
      expect(mockDatabaseService.dbRun).toHaveBeenCalledWith(
        expect.stringContaining('INSERT INTO contact_enrichment_log'),
        expect.arrayContaining([
          expect.any(String),
          'test-contact-id',
          'ai_analysis',
          'start',
          '',
          'Starting AI analysis',
          1.0,
          'ai-analysis',
          'mistral-7b',
          expect.any(String)
        ])
      );

      // Assert - AI analysis completion
      expect(mockDatabaseService.dbRun).toHaveBeenCalledWith(
        expect.stringContaining('INSERT INTO contact_enrichment_log'),
        expect.arrayContaining([
          expect.any(String),
          'test-contact-id',
          'ai_analysis',
          'complete',
          '',
          'Found 1 suggestions',
          0.9,
          'ai-analysis',
          'mistral-7b',
          expect.any(String)
        ])
      );
    });

    it('should log LinkedIn enrichment steps when LinkedIn URL is available', async () => {
      // Arrange
      mockContactService.getById.mockResolvedValue(mockContact);
      mockAIService.enhanceContact.mockResolvedValue(mockAIEnhancements);
      mockLinkedInService.enrichContact.mockResolvedValue(mockLinkedInResult);
      mockContactService.update.mockResolvedValue({ success: true, data: mockContact });
      mockDatabaseService.dbRun.mockResolvedValue({ changes: 1, lastID: 1 });

      // Act
      await service.enhanceContact('test-contact-id');

      // Assert - LinkedIn enrichment start
      expect(mockDatabaseService.dbRun).toHaveBeenCalledWith(
        expect.stringContaining('INSERT INTO contact_enrichment_log'),
        expect.arrayContaining([
          expect.any(String),
          'test-contact-id',
          'linkedin_enrichment',
          'start',
          '',
          'Starting LinkedIn profile analysis',
          1.0,
          'linkedin',
          'linkedin-scraper',
          expect.any(String)
        ])
      );

      // Assert - LinkedIn enrichment success
      expect(mockDatabaseService.dbRun).toHaveBeenCalledWith(
        expect.stringContaining('INSERT INTO contact_enrichment_log'),
        expect.arrayContaining([
          expect.any(String),
          'test-contact-id',
          'linkedin_enrichment',
          'complete',
          '',
          'LinkedIn enrichment successful',
          0.95,
          'linkedin',
          'linkedin-scraper',
          expect.any(String)
        ])
      );
    });

    it('should log LinkedIn enrichment error when LinkedIn service fails', async () => {
      // Arrange
      const linkedInError = new Error('LinkedIn service unavailable');
      mockContactService.getById.mockResolvedValue(mockContact);
      mockAIService.enhanceContact.mockResolvedValue(mockAIEnhancements);
      mockLinkedInService.enrichContact.mockRejectedValue(linkedInError);
      mockContactService.update.mockResolvedValue({ success: true, data: mockContact });
      mockDatabaseService.dbRun.mockResolvedValue({ changes: 1, lastID: 1 });

      // Act
      await service.enhanceContact('test-contact-id');

      // Assert - LinkedIn enrichment error
      expect(mockDatabaseService.dbRun).toHaveBeenCalledWith(
        expect.stringContaining('INSERT INTO contact_enrichment_log'),
        expect.arrayContaining([
          expect.any(String),
          'test-contact-id',
          'linkedin_enrichment',
          'error',
          '',
          'LinkedIn service unavailable',
          0.0,
          'linkedin',
          'linkedin-scraper',
          expect.any(String)
        ])
      );
    });

    it('should log enrichment completion with total changes count', async () => {
      // Arrange
      mockContactService.getById.mockResolvedValue(mockContact);
      mockAIService.enhanceContact.mockResolvedValue(mockAIEnhancements);
      mockLinkedInService.enrichContact.mockResolvedValue(mockLinkedInResult);
      mockContactService.update.mockResolvedValue({ success: true, data: mockContact });
      mockDatabaseService.dbRun.mockResolvedValue({ changes: 1, lastID: 1 });

      // Act
      await service.enhanceContact('test-contact-id');

      // Assert - Enrichment completion
      expect(mockDatabaseService.dbRun).toHaveBeenCalledWith(
        expect.stringContaining('INSERT INTO contact_enrichment_log'),
        expect.arrayContaining([
          expect.any(String),
          'test-contact-id',
          'enrichment_completed',
          'complete',
          '',
          'Enhancement completed with 2 changes', // AI + LinkedIn changes
          1.0,
          'system',
          'enhancement-service',
          expect.any(String)
        ])
      );
    });

    it('should skip LinkedIn enrichment when no LinkedIn URL is provided', async () => {
      // Arrange
      const contactWithoutLinkedIn = { ...mockContact, linkedin: undefined };
      mockContactService.getById.mockResolvedValue(contactWithoutLinkedIn);
      mockAIService.enhanceContact.mockResolvedValue(mockAIEnhancements);
      mockContactService.update.mockResolvedValue({ success: true, data: contactWithoutLinkedIn });
      mockDatabaseService.dbRun.mockResolvedValue({ changes: 1, lastID: 1 });

      // Act
      await service.enhanceContact('test-contact-id');

      // Assert - LinkedIn service should not be called
      expect(mockLinkedInService.enrichContact).not.toHaveBeenCalled();
      
      // Assert - Only AI analysis and completion steps logged
      const dbRunCalls = mockDatabaseService.dbRun.mock.calls;
      const linkedInCalls = dbRunCalls.filter(call => 
        call[1].includes('linkedin_enrichment')
      );
      expect(linkedInCalls).toHaveLength(0);
    });

    it('should handle database logging failures gracefully', async () => {
      // Arrange
      mockContactService.getById.mockResolvedValue(mockContact);
      mockAIService.enhanceContact.mockResolvedValue(mockAIEnhancements);
      mockLinkedInService.enrichContact.mockResolvedValue(mockLinkedInResult);
      mockContactService.update.mockResolvedValue({ success: true, data: mockContact });
      mockDatabaseService.dbRun
        .mockRejectedValueOnce(new Error('Database logging failed'))
        .mockResolvedValue({ changes: 1, lastID: 1 });

      // Act & Assert - Should not throw error
      const result = await service.enhanceContact('test-contact-id');
      expect(result.success).toBe(true);
    });
  });

  describe('Enhanced enrichment history retrieval', () => {
    it('should retrieve enrichment history with all logged steps', async () => {
      // Arrange
      const mockHistory: ContactEnrichmentLog[] = [
        {
          id: 'log-1',
          contact_id: 'test-contact-id',
          enrichment_type: 'enrichment_started',
          field_updated: 'start',
          previous_value: '',
          new_value: 'Enhancement process initiated',
          confidence_score: 1.0,
          source: 'system',
          enrichment_agent: 'enhancement-service',
          created_at: '2024-01-01T00:00:00Z'
        },
        {
          id: 'log-2',
          contact_id: 'test-contact-id',
          enrichment_type: 'ai_analysis',
          field_updated: 'complete',
          previous_value: '',
          new_value: 'Found 1 suggestions',
          confidence_score: 0.9,
          source: 'ai-analysis',
          enrichment_agent: 'mistral-7b',
          created_at: '2024-01-01T00:01:00Z'
        }
      ];
      mockDatabaseService.dbAll.mockResolvedValue(mockHistory);

      // Act
      const result = await service.getEnhancementHistory('test-contact-id');

      // Assert
      expect(result.success).toBe(true);
      expect(result.data).toEqual(mockHistory);
      expect(mockDatabaseService.dbAll).toHaveBeenCalledWith(
        expect.stringContaining('SELECT * FROM contact_enrichment_log'),
        ['test-contact-id']
      );
    });

    it('should filter enrichment history by minimum confidence', async () => {
      // Arrange
      const mockHistory: ContactEnrichmentLog[] = [
        {
          id: 'log-1',
          contact_id: 'test-contact-id',
          enrichment_type: 'ai_analysis',
          field_updated: 'job_title',
          previous_value: '',
          new_value: 'Software Engineer',
          confidence_score: 0.95,
          source: 'ai-analysis',
          enrichment_agent: 'mistral-7b',
          created_at: '2024-01-01T00:00:00Z'
        }
      ];
      mockDatabaseService.dbAll.mockResolvedValue(mockHistory);

      // Act
      const result = await service.getEnhancementHistory('test-contact-id', 0.9);

      // Assert
      expect(result.success).toBe(true);
      expect(mockDatabaseService.dbAll).toHaveBeenCalledWith(
        expect.stringContaining('AND confidence_score >= ?'),
        ['test-contact-id', 0.9]
      );
    });

    it('should return error when database service is not available', async () => {
      // Arrange
      const serviceWithoutDB = new ContactEnhancementService(
        mockAIService,
        mockLinkedInService,
        mockContactService
      );

      // Act
      const result = await serviceWithoutDB.getEnhancementHistory('test-contact-id');

      // Assert
      expect(result.success).toBe(false);
      expect(result.message).toBe('DatabaseService not available');
    });
  });

  describe('Integration with enrichment change logging', () => {
    it('should log both step tracking and change details', async () => {
      // Arrange
      mockContactService.getById.mockResolvedValue(mockContact);
      mockAIService.enhanceContact.mockResolvedValue(mockAIEnhancements);
      mockContactService.update.mockResolvedValue({ success: true, data: mockContact });
      mockDatabaseService.dbRun.mockResolvedValue({ changes: 1, lastID: 1 });

      // Act
      await service.enhanceContact('test-contact-id');

      // Assert - Should have both step logging and change logging calls
      const dbRunCalls = mockDatabaseService.dbRun.mock.calls;
      
      // Step logging calls (enrichment_started, ai_analysis start/complete, enrichment_completed)
      const stepLogCalls = dbRunCalls.filter(call => 
        call[1][2] === 'enrichment_started' || 
        call[1][2] === 'ai_analysis' ||
        call[1][2] === 'enrichment_completed'
      );
      expect(stepLogCalls.length).toBeGreaterThanOrEqual(4);

      // Change detail logging calls (for actual field changes)
      const changeLogCalls = dbRunCalls.filter(call => 
        call[1][2] === 'title' // job_title change
      );
      expect(changeLogCalls.length).toBeGreaterThanOrEqual(1);
    });
  });
});