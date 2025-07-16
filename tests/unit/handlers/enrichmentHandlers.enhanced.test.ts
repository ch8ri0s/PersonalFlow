/**
 * Test suite for enrichment handlers with enhanced history and statistics
 * Tests the IPC handlers for enrichment history and statistics retrieval
 */

import { ipcMain } from 'electron';
import { registerEnrichmentHandlers } from '../../../src/electron/handlers/enrichmentHandlers';
import { getServices } from '../../../src/electron/serviceManager';
import { ContactEnhancementService } from '../../../src/services/ContactEnhancementService';
import { DatabaseService } from '../../../src/types/services';
import { ContactEnrichmentLog } from '../../../src/types/database';

// Mock modules
jest.mock('../../../src/electron/serviceManager');

const mockGetServices = getServices as jest.MockedFunction<typeof getServices>;
const mockIpcMain = {
  handle: jest.fn(),
  removeHandler: jest.fn()
} as any;

describe('Enrichment Handlers - Enhanced History and Statistics', () => {
  let mockContactEnhancementService: jest.Mocked<ContactEnhancementService>;
  let mockDatabaseService: jest.Mocked<DatabaseService>;
  let handleGetEnrichmentHistory: (event: any, contactId: string, minConfidence?: number) => Promise<any>;
  let handleGetEnrichmentStats: (event: any, contactId?: string) => Promise<any>;
  let handleGetRecentEnrichments: (event: any, limit?: number) => Promise<any>;

  beforeEach(() => {
    jest.clearAllMocks();

    mockContactEnhancementService = {
      getEnhancementHistory: jest.fn(),
      enhanceContact: jest.fn(),
      initialize: jest.fn(),
      shutdown: jest.fn()
    } as any;

    mockDatabaseService = {
      dbAll: jest.fn(),
      dbRun: jest.fn(),
      initialize: jest.fn(),
      shutdown: jest.fn()
    } as any;

    mockGetServices.mockReturnValue({
      contactEnhancementService: mockContactEnhancementService,
      db: mockDatabaseService
    } as any);

    // Register handlers and capture the specific handlers
    registerEnrichmentHandlers(mockIpcMain);
    
    const historyCall = mockIpcMain.handle.mock.calls.find(
      call => call[0] === 'enrichment:getHistory'
    );
    expect(historyCall).toBeDefined();
    handleGetEnrichmentHistory = historyCall![1];

    const statsCall = mockIpcMain.handle.mock.calls.find(
      call => call[0] === 'enrichment:getStats'
    );
    expect(statsCall).toBeDefined();
    handleGetEnrichmentStats = statsCall![1];

    const recentCall = mockIpcMain.handle.mock.calls.find(
      call => call[0] === 'enrichment:getRecent'
    );
    expect(recentCall).toBeDefined();
    handleGetRecentEnrichments = recentCall![1];
  });

  describe('Enhanced enrichment history retrieval', () => {
    it('should retrieve complete enrichment history for a contact', async () => {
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
          field_updated: 'start',
          previous_value: '',
          new_value: 'Starting AI analysis',
          confidence_score: 1.0,
          source: 'ai-analysis',
          enrichment_agent: 'mistral-7b',
          created_at: '2024-01-01T00:01:00Z'
        },
        {
          id: 'log-3',
          contact_id: 'test-contact-id',
          enrichment_type: 'ai_analysis',
          field_updated: 'complete',
          previous_value: '',
          new_value: 'Found 2 suggestions',
          confidence_score: 0.9,
          source: 'ai-analysis',
          enrichment_agent: 'mistral-7b',
          created_at: '2024-01-01T00:02:00Z'
        },
        {
          id: 'log-4',
          contact_id: 'test-contact-id',
          enrichment_type: 'enrichment_completed',
          field_updated: 'complete',
          previous_value: '',
          new_value: 'Enhancement completed with 2 changes',
          confidence_score: 1.0,
          source: 'system',
          enrichment_agent: 'enhancement-service',
          created_at: '2024-01-01T00:03:00Z'
        }
      ];

      mockContactEnhancementService.getEnhancementHistory.mockResolvedValue({
        success: true,
        data: mockHistory
      });

      // Act
      const result = await handleGetEnrichmentHistory({}, 'test-contact-id');

      // Assert
      expect(result.success).toBe(true);
      expect(result.data).toEqual(mockHistory);
      expect(mockContactEnhancementService.getEnhancementHistory).toHaveBeenCalledWith(
        'test-contact-id',
        undefined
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

      mockContactEnhancementService.getEnhancementHistory.mockResolvedValue({
        success: true,
        data: mockHistory
      });

      // Act
      const result = await handleGetEnrichmentHistory({}, 'test-contact-id', 0.9);

      // Assert
      expect(result.success).toBe(true);
      expect(result.data).toEqual(mockHistory);
      expect(mockContactEnhancementService.getEnhancementHistory).toHaveBeenCalledWith(
        'test-contact-id',
        0.9
      );
    });

    it('should handle enrichment history service errors', async () => {
      // Arrange
      mockContactEnhancementService.getEnhancementHistory.mockResolvedValue({
        success: false,
        message: 'Contact not found'
      });

      // Act
      const result = await handleGetEnrichmentHistory({}, 'nonexistent-contact');

      // Assert
      expect(result.success).toBe(false);
      expect(result.message).toBe('Contact not found');
    });

    it('should handle missing contact enhancement service', async () => {
      // Arrange
      mockGetServices.mockReturnValue({
        contactEnhancementService: null,
        db: mockDatabaseService
      } as any);

      // Act
      const result = await handleGetEnrichmentHistory({}, 'test-contact-id');

      // Assert
      expect(result.success).toBe(false);
      expect(result.message).toBe('Contact enhancement service not available');
    });
  });

  describe('Enhanced enrichment statistics', () => {
    it('should retrieve global enrichment statistics', async () => {
      // Arrange
      const mockStats = [
        {
          enrichment_type: 'ai_analysis',
          source: 'ai-analysis',
          enrichment_agent: 'mistral-7b',
          count: 150,
          avg_confidence: 0.85,
          max_confidence: 0.98,
          min_confidence: 0.65
        },
        {
          enrichment_type: 'linkedin_enrichment',
          source: 'linkedin',
          enrichment_agent: 'linkedin-scraper',
          count: 75,
          avg_confidence: 0.92,
          max_confidence: 0.99,
          min_confidence: 0.80
        }
      ];

      mockDatabaseService.dbAll.mockResolvedValue(mockStats);

      // Act
      const result = await handleGetEnrichmentStats({});

      // Assert
      expect(result.success).toBe(true);
      expect(result.data).toEqual(mockStats);
      expect(mockDatabaseService.dbAll).toHaveBeenCalledWith(
        expect.stringContaining('SELECT'),
        []
      );
    });

    it('should retrieve enrichment statistics for specific contact', async () => {
      // Arrange
      const mockContactStats = [
        {
          enrichment_type: 'ai_analysis',
          source: 'ai-analysis',
          enrichment_agent: 'mistral-7b',
          count: 3,
          avg_confidence: 0.90,
          max_confidence: 0.95,
          min_confidence: 0.85
        }
      ];

      mockDatabaseService.dbAll.mockResolvedValue(mockContactStats);

      // Act
      const result = await handleGetEnrichmentStats({}, 'test-contact-id');

      // Assert
      expect(result.success).toBe(true);
      expect(result.data).toEqual(mockContactStats);
      expect(mockDatabaseService.dbAll).toHaveBeenCalledWith(
        expect.stringContaining('WHERE contact_id = ?'),
        ['test-contact-id']
      );
    });

    it('should handle database errors for statistics', async () => {
      // Arrange
      mockDatabaseService.dbAll.mockRejectedValue(new Error('Database connection failed'));

      // Act
      const result = await handleGetEnrichmentStats({});

      // Assert
      expect(result.success).toBe(false);
      expect(result.message).toBe('Failed to retrieve enrichment statistics');
    });

    it('should handle missing database service for statistics', async () => {
      // Arrange
      mockGetServices.mockReturnValue({
        contactEnhancementService: mockContactEnhancementService,
        db: null
      } as any);

      // Act
      const result = await handleGetEnrichmentStats({});

      // Assert
      expect(result.success).toBe(false);
      expect(result.message).toBe('Database service not available');
    });
  });

  describe('Recent enrichments retrieval', () => {
    it('should retrieve recent enrichments with default limit', async () => {
      // Arrange
      const mockRecentEnrichments = [
        {
          id: 'log-1',
          contact_id: 'contact-1',
          enrichment_type: 'ai_analysis',
          field_updated: 'job_title',
          previous_value: '',
          new_value: 'Software Engineer',
          confidence_score: 0.9,
          source: 'ai-analysis',
          enrichment_agent: 'mistral-7b',
          created_at: '2024-01-01T10:00:00Z',
          first_name: 'John',
          last_name: 'Doe'
        },
        {
          id: 'log-2',
          contact_id: 'contact-2',
          enrichment_type: 'linkedin_enrichment',
          field_updated: 'company',
          previous_value: '',
          new_value: 'Tech Corp',
          confidence_score: 0.95,
          source: 'linkedin',
          enrichment_agent: 'linkedin-scraper',
          created_at: '2024-01-01T09:30:00Z',
          first_name: 'Jane',
          last_name: 'Smith'
        }
      ];

      mockDatabaseService.dbAll.mockResolvedValue(mockRecentEnrichments);

      // Act
      const result = await handleGetRecentEnrichments({});

      // Assert
      expect(result.success).toBe(true);
      expect(result.data).toEqual(mockRecentEnrichments);
      expect(mockDatabaseService.dbAll).toHaveBeenCalledWith(
        expect.stringContaining('LIMIT 50'),
        []
      );
    });

    it('should retrieve recent enrichments with custom limit', async () => {
      // Arrange
      const mockRecentEnrichments = [
        {
          id: 'log-1',
          contact_id: 'contact-1',
          enrichment_type: 'ai_analysis',
          field_updated: 'job_title',
          previous_value: '',
          new_value: 'Software Engineer',
          confidence_score: 0.9,
          source: 'ai-analysis',
          enrichment_agent: 'mistral-7b',
          created_at: '2024-01-01T10:00:00Z',
          first_name: 'John',
          last_name: 'Doe'
        }
      ];

      mockDatabaseService.dbAll.mockResolvedValue(mockRecentEnrichments);

      // Act
      const result = await handleGetRecentEnrichments({}, 10);

      // Assert
      expect(result.success).toBe(true);
      expect(result.data).toEqual(mockRecentEnrichments);
      expect(mockDatabaseService.dbAll).toHaveBeenCalledWith(
        expect.stringContaining('LIMIT 10'),
        []
      );
    });

    it('should join contact information in recent enrichments', async () => {
      // Arrange
      mockDatabaseService.dbAll.mockResolvedValue([]);

      // Act
      await handleGetRecentEnrichments({});

      // Assert
      expect(mockDatabaseService.dbAll).toHaveBeenCalledWith(
        expect.stringContaining('LEFT JOIN contacts c ON e.contact_id = c.id'),
        expect.any(Array)
      );
    });

    it('should order recent enrichments by creation date descending', async () => {
      // Arrange
      mockDatabaseService.dbAll.mockResolvedValue([]);

      // Act
      await handleGetRecentEnrichments({});

      // Assert
      expect(mockDatabaseService.dbAll).toHaveBeenCalledWith(
        expect.stringContaining('ORDER BY e.created_at DESC'),
        expect.any(Array)
      );
    });

    it('should handle database errors for recent enrichments', async () => {
      // Arrange
      mockDatabaseService.dbAll.mockRejectedValue(new Error('Query failed'));

      // Act
      const result = await handleGetRecentEnrichments({});

      // Assert
      expect(result.success).toBe(false);
      expect(result.message).toBe('Failed to retrieve recent enrichments');
    });
  });

  describe('Handler registration', () => {
    it('should register all enrichment handlers', () => {
      // Assert - All expected handlers should be registered
      const registeredEvents = mockIpcMain.handle.mock.calls.map(call => call[0]);
      
      expect(registeredEvents).toContain('enrichment:getHistory');
      expect(registeredEvents).toContain('enrichment:getStats');
      expect(registeredEvents).toContain('enrichment:getRecent');
    });

    it('should handle missing services gracefully during registration', () => {
      // Arrange
      mockGetServices.mockReturnValue({
        contactEnhancementService: null,
        db: null
      } as any);

      // Act & Assert - Should not throw during registration
      expect(() => registerEnrichmentHandlers(mockIpcMain)).not.toThrow();
    });
  });

  describe('Enhanced enrichment workflow tracking', () => {
    it('should track complete enrichment workflow in history', async () => {
      // Arrange
      const mockCompleteWorkflow: ContactEnrichmentLog[] = [
        {
          id: 'step-1',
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
          id: 'step-2',
          contact_id: 'test-contact-id',
          enrichment_type: 'ai_analysis',
          field_updated: 'start',
          previous_value: '',
          new_value: 'Starting AI analysis',
          confidence_score: 1.0,
          source: 'ai-analysis',
          enrichment_agent: 'mistral-7b',
          created_at: '2024-01-01T00:01:00Z'
        },
        {
          id: 'step-3',
          contact_id: 'test-contact-id',
          enrichment_type: 'ai_analysis',
          field_updated: 'job_title',
          previous_value: '',
          new_value: 'Software Engineer',
          confidence_score: 0.9,
          source: 'ai-analysis',
          enrichment_agent: 'mistral-7b',
          created_at: '2024-01-01T00:01:30Z'
        },
        {
          id: 'step-4',
          contact_id: 'test-contact-id',
          enrichment_type: 'ai_analysis',
          field_updated: 'complete',
          previous_value: '',
          new_value: 'Found 1 suggestions',
          confidence_score: 0.9,
          source: 'ai-analysis',
          enrichment_agent: 'mistral-7b',
          created_at: '2024-01-01T00:02:00Z'
        },
        {
          id: 'step-5',
          contact_id: 'test-contact-id',
          enrichment_type: 'linkedin_enrichment',
          field_updated: 'start',
          previous_value: '',
          new_value: 'Starting LinkedIn profile analysis',
          confidence_score: 1.0,
          source: 'linkedin',
          enrichment_agent: 'linkedin-scraper',
          created_at: '2024-01-01T00:02:30Z'
        },
        {
          id: 'step-6',
          contact_id: 'test-contact-id',
          enrichment_type: 'linkedin_enrichment',
          field_updated: 'complete',
          previous_value: '',
          new_value: 'LinkedIn enrichment successful',
          confidence_score: 0.95,
          source: 'linkedin',
          enrichment_agent: 'linkedin-scraper',
          created_at: '2024-01-01T00:03:00Z'
        },
        {
          id: 'step-7',
          contact_id: 'test-contact-id',
          enrichment_type: 'enrichment_completed',
          field_updated: 'complete',
          previous_value: '',
          new_value: 'Enhancement completed with 1 changes',
          confidence_score: 1.0,
          source: 'system',
          enrichment_agent: 'enhancement-service',
          created_at: '2024-01-01T00:03:30Z'
        }
      ];

      mockContactEnhancementService.getEnhancementHistory.mockResolvedValue({
        success: true,
        data: mockCompleteWorkflow
      });

      // Act
      const result = await handleGetEnrichmentHistory({}, 'test-contact-id');

      // Assert
      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(7);
      
      // Verify workflow progression
      const workflow = result.data;
      expect(workflow[0].enrichment_type).toBe('enrichment_started');
      expect(workflow[1].enrichment_type).toBe('ai_analysis');
      expect(workflow[1].field_updated).toBe('start');
      expect(workflow[4].enrichment_type).toBe('linkedin_enrichment');
      expect(workflow[6].enrichment_type).toBe('enrichment_completed');
    });
  });
});