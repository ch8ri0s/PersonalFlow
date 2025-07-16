/**
 * Focused test suite for ContactEnhancementService logging functionality
 * Tests the detailed step-by-step enrichment logging
 */

import { ContactEnhancementService } from '../../../src/services/ContactEnhancementService';
import { Contact } from '../../../src/types/database';
import { AIService, LinkedInService, ContactService, DatabaseService } from '../../../src/types/services';

describe('ContactEnhancementService - Detailed Logging', () => {
  let service: ContactEnhancementService;
  let mockDatabaseService: jest.Mocked<DatabaseService>;
  let mockAIService: jest.Mocked<AIService>;
  let mockLinkedInService: jest.Mocked<LinkedInService>;
  let mockContactService: jest.Mocked<ContactService>;

  beforeEach(() => {
    mockDatabaseService = {
      dbRun: jest.fn(),
      dbAll: jest.fn(),
      initialize: jest.fn(),
      shutdown: jest.fn()
    } as unknown as jest.Mocked<DatabaseService>;

    mockAIService = {
      enhanceContact: jest.fn(),
      initialize: jest.fn(),
      shutdown: jest.fn()
    } as unknown as jest.Mocked<AIService>;

    mockLinkedInService = {
      enrichContact: jest.fn(),
      initialize: jest.fn(),
      shutdown: jest.fn()
    } as unknown as jest.Mocked<LinkedInService>;

    mockContactService = {
      getById: jest.fn(),
      update: jest.fn(),
      initialize: jest.fn(),
      shutdown: jest.fn()
    } as unknown as jest.Mocked<ContactService>;

    service = new ContactEnhancementService(
      mockAIService,
      mockLinkedInService,
      mockContactService,
      mockDatabaseService
    );

    jest.clearAllMocks();
  });

  describe('Step-by-step enrichment logging', () => {
    it('should log all enrichment steps in correct order', async () => {
      // Arrange
      const mockContact: Contact = {
        id: 'test-contact-id',
        first_name: 'John',
        last_name: 'Doe',
        email: 'john@example.com',
        linkedin: 'https://linkedin.com/in/johndoe',
        created_at: '2024-01-01T00:00:00Z',
        updated_at: '2024-01-01T00:00:00Z'
      };

      const mockAIEnhancements = {
        contact: { ...mockContact, job_title: 'Software Engineer' },
        changes: [{ field: 'job_title', oldValue: null, newValue: 'Software Engineer', confidence: 0.9 }],
        relationships: [],
        rawOutput: 'AI analysis completed'
      };

      const mockLinkedInResult = {
        success: true,
        data: {
          data: { company: 'Tech Corp' },
          changes: [{ field: 'company', oldValue: null, newValue: 'Tech Corp', confidence: 0.95 }]
        }
      };

      mockContactService.getById.mockResolvedValue(mockContact);
      mockAIService.enhanceContact.mockResolvedValue(mockAIEnhancements);
      mockLinkedInService.enrichContact.mockResolvedValue(mockLinkedInResult);
      mockContactService.update.mockResolvedValue({ success: true, data: mockContact });
      mockDatabaseService.dbRun.mockResolvedValue({ changes: 1, lastID: 1 });

      // Act
      await service.enhanceContact('test-contact-id');

      // Assert - Check the order of logged steps
      const dbRunCalls = mockDatabaseService.dbRun.mock.calls;
      const stepLogCalls = dbRunCalls.filter(call => 
        call[0].includes('INSERT INTO contact_enrichment_log')
      );

      // Should have logged multiple steps
      expect(stepLogCalls.length).toBeGreaterThanOrEqual(6);

      // Verify specific step types are logged
      const loggedStepTypes = stepLogCalls.map(call => call[1][2]); // enrichment_type column
      expect(loggedStepTypes).toContain('enrichment_started');
      expect(loggedStepTypes).toContain('ai_analysis');
      expect(loggedStepTypes).toContain('linkedin_enrichment');
      expect(loggedStepTypes).toContain('enrichment_completed');
    });

    it('should log enrichment start with system metadata', async () => {
      // Arrange
      const mockContact: Contact = {
        id: 'test-contact-id',
        first_name: 'John',
        last_name: 'Doe',
        created_at: '2024-01-01T00:00:00Z',
        updated_at: '2024-01-01T00:00:00Z'
      };

      mockContactService.getById.mockResolvedValue(mockContact);
      mockAIService.enhanceContact.mockResolvedValue({
        contact: mockContact,
        changes: [],
        relationships: [],
        rawOutput: ''
      });
      mockContactService.update.mockResolvedValue({ success: true, data: mockContact });
      mockDatabaseService.dbRun.mockResolvedValue({ changes: 1, lastID: 1 });

      // Act
      await service.enhanceContact('test-contact-id');

      // Assert
      expect(mockDatabaseService.dbRun).toHaveBeenCalledWith(
        expect.stringContaining('INSERT INTO contact_enrichment_log'),
        expect.arrayContaining([
          expect.any(String), // id (UUID)
          'test-contact-id',
          'enrichment_started',
          'start',
          '',
          'Enhancement process initiated',
          1.0,
          'system',
          'enhancement-service',
          expect.stringMatching(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/) // ISO timestamp
        ])
      );
    });

    it('should log AI analysis phases with correct metadata', async () => {
      // Arrange
      const mockContact: Contact = {
        id: 'test-contact-id',
        first_name: 'John',
        last_name: 'Doe',
        created_at: '2024-01-01T00:00:00Z',
        updated_at: '2024-01-01T00:00:00Z'
      };

      const mockAIEnhancements = {
        contact: mockContact,
        changes: [
          { field: 'job_title', oldValue: null, newValue: 'Software Engineer', confidence: 0.9 },
          { field: 'company', oldValue: null, newValue: 'Tech Corp', confidence: 0.85 }
        ],
        relationships: [],
        rawOutput: 'AI analysis completed'
      };

      mockContactService.getById.mockResolvedValue(mockContact);
      mockAIService.enhanceContact.mockResolvedValue(mockAIEnhancements);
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
          'Found 2 suggestions',
          0.9,
          'ai-analysis',
          'mistral-7b',
          expect.any(String)
        ])
      );
    });

    it('should log LinkedIn enrichment success with detailed metadata', async () => {
      // Arrange
      const mockContact: Contact = {
        id: 'test-contact-id',
        first_name: 'John',
        last_name: 'Doe',
        linkedin: 'https://linkedin.com/in/johndoe',
        created_at: '2024-01-01T00:00:00Z',
        updated_at: '2024-01-01T00:00:00Z'
      };

      const mockLinkedInResult = {
        success: true,
        data: {
          data: { headline: 'Senior Developer' },
          changes: [{ field: 'job_title', oldValue: null, newValue: 'Senior Developer', confidence: 0.95 }]
        }
      };

      mockContactService.getById.mockResolvedValue(mockContact);
      mockAIService.enhanceContact.mockResolvedValue({
        contact: mockContact,
        changes: [],
        relationships: [],
        rawOutput: ''
      });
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

    it('should log LinkedIn enrichment failure with error details', async () => {
      // Arrange
      const mockContact: Contact = {
        id: 'test-contact-id',
        first_name: 'John',
        last_name: 'Doe',
        linkedin: 'https://linkedin.com/in/johndoe',
        created_at: '2024-01-01T00:00:00Z',
        updated_at: '2024-01-01T00:00:00Z'
      };

      const linkedInError = new Error('Profile not accessible');

      mockContactService.getById.mockResolvedValue(mockContact);
      mockAIService.enhanceContact.mockResolvedValue({
        contact: mockContact,
        changes: [],
        relationships: [],
        rawOutput: ''
      });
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
          'Profile not accessible',
          0.0,
          'linkedin',
          'linkedin-scraper',
          expect.any(String)
        ])
      );
    });

    it('should log enrichment completion with summary statistics', async () => {
      // Arrange
      const mockContact: Contact = {
        id: 'test-contact-id',
        first_name: 'John',
        last_name: 'Doe',
        linkedin: 'https://linkedin.com/in/johndoe',
        created_at: '2024-01-01T00:00:00Z',
        updated_at: '2024-01-01T00:00:00Z'
      };

      const mockAIEnhancements = {
        contact: mockContact,
        changes: [
          { field: 'job_title', oldValue: null, newValue: 'Software Engineer', confidence: 0.9 },
          { field: 'skills', oldValue: null, newValue: 'JavaScript, Python', confidence: 0.8 }
        ],
        relationships: [],
        rawOutput: ''
      };

      const mockLinkedInResult = {
        success: true,
        data: {
          data: { company: 'Tech Corp' },
          changes: [{ field: 'company', oldValue: null, newValue: 'Tech Corp', confidence: 0.95 }]
        }
      };

      mockContactService.getById.mockResolvedValue(mockContact);
      mockAIService.enhanceContact.mockResolvedValue(mockAIEnhancements);
      mockLinkedInService.enrichContact.mockResolvedValue(mockLinkedInResult);
      mockContactService.update.mockResolvedValue({ success: true, data: mockContact });
      mockDatabaseService.dbRun.mockResolvedValue({ changes: 1, lastID: 1 });

      // Act
      await service.enhanceContact('test-contact-id');

      // Assert - Enrichment completion with total change count
      expect(mockDatabaseService.dbRun).toHaveBeenCalledWith(
        expect.stringContaining('INSERT INTO contact_enrichment_log'),
        expect.arrayContaining([
          expect.any(String),
          'test-contact-id',
          'enrichment_completed',
          'complete',
          '',
          'Enhancement completed with 3 changes', // AI (2) + LinkedIn (1)
          1.0,
          'system',
          'enhancement-service',
          expect.any(String)
        ])
      );
    });
  });

  describe('Logging error handling', () => {
    it('should continue enrichment when step logging fails', async () => {
      // Arrange
      const mockContact: Contact = {
        id: 'test-contact-id',
        first_name: 'John',
        last_name: 'Doe',
        created_at: '2024-01-01T00:00:00Z',
        updated_at: '2024-01-01T00:00:00Z'
      };

      mockContactService.getById.mockResolvedValue(mockContact);
      mockAIService.enhanceContact.mockResolvedValue({
        contact: mockContact,
        changes: [],
        relationships: [],
        rawOutput: ''
      });
      mockContactService.update.mockResolvedValue({ success: true, data: mockContact });
      
      // First logging call fails, subsequent ones succeed
      mockDatabaseService.dbRun
        .mockRejectedValueOnce(new Error('Database logging failed'))
        .mockResolvedValue({ changes: 1, lastID: 1 });

      // Act
      const result = await service.enhanceContact('test-contact-id');

      // Assert - Should succeed despite logging failure
      expect(result.success).toBe(true);
      expect(mockContactService.update).toHaveBeenCalled();
    });

    it('should handle missing database service gracefully for logging', async () => {
      // Arrange
      const serviceWithoutDB = new ContactEnhancementService(
        mockAIService,
        mockLinkedInService,
        mockContactService
        // No database service
      );

      const mockContact: Contact = {
        id: 'test-contact-id',
        first_name: 'John',
        last_name: 'Doe',
        created_at: '2024-01-01T00:00:00Z',
        updated_at: '2024-01-01T00:00:00Z'
      };

      mockContactService.getById.mockResolvedValue(mockContact);
      mockAIService.enhanceContact.mockResolvedValue({
        contact: mockContact,
        changes: [],
        relationships: [],
        rawOutput: ''
      });
      mockContactService.update.mockResolvedValue({ success: true, data: mockContact });

      // Act
      const result = await serviceWithoutDB.enhanceContact('test-contact-id');

      // Assert - Should succeed without logging
      expect(result.success).toBe(true);
      expect(mockDatabaseService.dbRun).not.toHaveBeenCalled();
    });
  });

  describe('Timestamp and ID generation', () => {
    it('should generate unique IDs for each log entry', async () => {
      // Arrange
      const mockContact: Contact = {
        id: 'test-contact-id',
        first_name: 'John',
        last_name: 'Doe',
        created_at: '2024-01-01T00:00:00Z',
        updated_at: '2024-01-01T00:00:00Z'
      };

      mockContactService.getById.mockResolvedValue(mockContact);
      mockAIService.enhanceContact.mockResolvedValue({
        contact: mockContact,
        changes: [],
        relationships: [],
        rawOutput: ''
      });
      mockContactService.update.mockResolvedValue({ success: true, data: mockContact });
      mockDatabaseService.dbRun.mockResolvedValue({ changes: 1, lastID: 1 });

      // Act
      await service.enhanceContact('test-contact-id');

      // Assert
      const dbRunCalls = mockDatabaseService.dbRun.mock.calls;
      const stepLogCalls = dbRunCalls.filter(call => 
        call[0].includes('INSERT INTO contact_enrichment_log')
      );

      // Each log entry should have a unique ID (first parameter after the query)
      const logIds = stepLogCalls.map(call => call[1][0]);
      const uniqueIds = new Set(logIds);
      expect(uniqueIds.size).toBe(logIds.length);

      // All IDs should be UUID format
      logIds.forEach(id => {
        expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);
      });
    });

    it('should generate ISO timestamps for each log entry', async () => {
      // Arrange
      const mockContact: Contact = {
        id: 'test-contact-id',
        first_name: 'John',
        last_name: 'Doe',
        created_at: '2024-01-01T00:00:00Z',
        updated_at: '2024-01-01T00:00:00Z'
      };

      mockContactService.getById.mockResolvedValue(mockContact);
      mockAIService.enhanceContact.mockResolvedValue({
        contact: mockContact,
        changes: [],
        relationships: [],
        rawOutput: ''
      });
      mockContactService.update.mockResolvedValue({ success: true, data: mockContact });
      mockDatabaseService.dbRun.mockResolvedValue({ changes: 1, lastID: 1 });

      // Act
      await service.enhanceContact('test-contact-id');

      // Assert
      const dbRunCalls = mockDatabaseService.dbRun.mock.calls;
      const stepLogCalls = dbRunCalls.filter(call => 
        call[0].includes('INSERT INTO contact_enrichment_log')
      );

      // Each log entry should have a valid ISO timestamp (last parameter)
      stepLogCalls.forEach(call => {
        const timestamp = call[1][9]; // created_at is the 10th parameter (index 9)
        expect(timestamp).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
        expect(new Date(timestamp).getTime()).not.toBeNaN();
      });
    });
  });
});