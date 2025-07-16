/**
 * Unit tests for enrichment IPC handlers
 * Tests handler registration, parameter validation, and service integration
 */

import { ipcMain } from 'electron';
import { registerEnrichmentHandlers } from '../../../src/electron/handlers/enrichmentHandlers';
import { getServices } from '../../../src/electron/serviceManager';
import { ContactEnhancementService } from '../../../src/services/ContactEnhancementService';
import { DatabaseService } from '../../../src/services/DatabaseService';

// Mock dependencies
jest.mock('electron');
jest.mock('../../../src/electron/serviceManager');
jest.mock('../../../src/services/ContactEnhancementService');
jest.mock('../../../src/services/DatabaseService');

const mockGetServices = getServices as jest.MockedFunction<typeof getServices>;
const mockIpcMain = ipcMain as jest.Mocked<typeof ipcMain>;

// Mock handler factory
const mockHandlerFactoryCreate = jest.fn();
jest.mock('../../../src/electron/handlers/HandlerFactory', () => ({
  HandlerFactory: {
    createCustomHandler: mockHandlerFactoryCreate
  }
}));

describe('Enrichment Handlers - TDD Tests', () => {
  let mockContactEnhancementService: jest.Mocked<ContactEnhancementService>;
  let mockDatabaseService: jest.Mocked<DatabaseService>;
  let mockServices: any;

  beforeEach(() => {
    jest.clearAllMocks();
    
    // Setup mock services
    mockContactEnhancementService = {
      getEnhancementHistory: jest.fn(),
    } as any;

    mockDatabaseService = {
      dbAll: jest.fn(),
    } as any;

    mockServices = {
      contactEnhancementService: mockContactEnhancementService,
      db: mockDatabaseService,
    };

    mockGetServices.mockReturnValue(mockServices);
    
    // Mock HandlerFactory to return event names
    mockHandlerFactoryCreate.mockImplementation((ipcMain, eventName, handler, options) => {
      return eventName;
    });
  });

  describe('Handler Registration', () => {
    test('should register all enrichment handlers when services are available', () => {
      // Act
      const result = registerEnrichmentHandlers();

      // Assert
      expect(result).toEqual([
        'enrichment:get-history',
        'enrichment:get-stats',
        'enrichment:get-recent'
      ]);
      
      expect(mockHandlerFactoryCreate).toHaveBeenCalledTimes(3);
    });

    test('should skip registration when contact enhancement service is missing', () => {
      // Arrange
      mockServices.contactEnhancementService = null;
      mockGetServices.mockReturnValue(mockServices);

      // Act
      const result = registerEnrichmentHandlers();

      // Assert
      expect(result).toEqual([]);
      expect(mockHandlerFactoryCreate).not.toHaveBeenCalled();
    });

    test('should skip registration when database service is missing', () => {
      // Arrange
      mockServices.db = null;
      mockGetServices.mockReturnValue(mockServices);

      // Act
      const result = registerEnrichmentHandlers();

      // Assert
      expect(result).toEqual([]);
      expect(mockHandlerFactoryCreate).not.toHaveBeenCalled();
    });

    test('should handle service errors gracefully during registration', () => {
      // Arrange
      mockGetServices.mockImplementation(() => {
        throw new Error('Service manager error');
      });

      // Act
      const result = registerEnrichmentHandlers();

      // Assert
      expect(result).toEqual([]);
    });
  });

  describe('Get Enrichment History Handler', () => {
    test('should call service method with correct parameters', async () => {
      // Arrange
      const mockHistory = [
        {
          id: 'test-id',
          contact_id: 'contact-123',
          enrichment_type: 'title',
          field_updated: 'job_title',
          previous_value: null,
          new_value: 'Software Engineer',
          confidence_score: 0.9,
          source: 'ai-analysis',
          enrichment_agent: 'mistral-7b',
          created_at: '2024-01-01T00:00:00.000Z'
        }
      ];
      
      mockContactEnhancementService.getEnhancementHistory.mockResolvedValue({
        success: true,
        data: mockHistory
      });

      // Register handlers to get access to the wrapper
      registerEnrichmentHandlers();
      
      // Get the handler function from the mock call
      const getHistoryCall = mockHandlerFactoryCreate.mock.calls.find(
        call => call[1] === 'enrichment:get-history'
      );
      expect(getHistoryCall).toBeDefined();
      
      const handlerFunction = getHistoryCall![2];
      
      // Act
      const result = await handlerFunction('contact-123', 0.8);

      // Assert
      expect(mockContactEnhancementService.getEnhancementHistory).toHaveBeenCalledWith('contact-123', 0.8);
      expect(result).toEqual({
        success: true,
        data: mockHistory
      });
    });

    test('should handle service errors properly', async () => {
      // Arrange
      mockContactEnhancementService.getEnhancementHistory.mockResolvedValue({
        success: false,
        message: 'Database error'
      });

      registerEnrichmentHandlers();
      const getHistoryCall = mockHandlerFactoryCreate.mock.calls.find(
        call => call[1] === 'enrichment:get-history'
      );
      const handlerFunction = getHistoryCall![2];
      
      // Act
      const result = await handlerFunction('contact-123');

      // Assert
      expect(result.success).toBe(false);
      expect(result.message).toBe('Database error');
    });

    test('should validate parameters correctly', () => {
      // Register handlers
      registerEnrichmentHandlers();
      
      // Get the validation function
      const getHistoryCall = mockHandlerFactoryCreate.mock.calls.find(
        call => call[1] === 'enrichment:get-history'
      );
      expect(getHistoryCall).toBeDefined();
      
      const options = getHistoryCall![3];
      const validateParams = options.validateParams;
      
      // Test valid parameters
      expect(validateParams(['contact-123'])).toBe(true);
      expect(validateParams(['contact-123', 0.8])).toBe(true);
      
      // Test invalid parameters
      expect(validateParams([''])).toBe(false);
      expect(validateParams([null])).toBe(false);
      expect(validateParams(['contact-123', -0.1])).toBe(false);
      expect(validateParams(['contact-123', 1.1])).toBe(false);
      expect(validateParams(['contact-123', 'invalid'])).toBe(false);
    });
  });

  describe('Get Enrichment Stats Handler', () => {
    test('should query database for enrichment statistics', async () => {
      // Arrange
      const mockStats = [
        {
          enrichment_type: 'title',
          source: 'ai-analysis',
          enrichment_agent: 'mistral-7b',
          count: 5,
          avg_confidence: 0.85,
          max_confidence: 0.95,
          min_confidence: 0.7
        }
      ];
      
      mockDatabaseService.dbAll.mockResolvedValue(mockStats);

      registerEnrichmentHandlers();
      const getStatsCall = mockHandlerFactoryCreate.mock.calls.find(
        call => call[1] === 'enrichment:get-stats'
      );
      const handlerFunction = getStatsCall![2];
      
      // Act
      const result = await handlerFunction();

      // Assert
      expect(mockDatabaseService.dbAll).toHaveBeenCalledWith(
        expect.stringContaining('SELECT'),
        []
      );
      expect(result).toEqual({
        success: true,
        data: mockStats
      });
    });

    test('should filter by contact ID when provided', async () => {
      // Arrange
      mockDatabaseService.dbAll.mockResolvedValue([]);

      registerEnrichmentHandlers();
      const getStatsCall = mockHandlerFactoryCreate.mock.calls.find(
        call => call[1] === 'enrichment:get-stats'
      );
      const handlerFunction = getStatsCall![2];
      
      // Act
      await handlerFunction('contact-123');

      // Assert
      expect(mockDatabaseService.dbAll).toHaveBeenCalledWith(
        expect.stringContaining('WHERE contact_id = ?'),
        ['contact-123']
      );
    });

    test('should handle database errors in stats query', async () => {
      // Arrange
      mockDatabaseService.dbAll.mockRejectedValue(new Error('Database error'));

      registerEnrichmentHandlers();
      const getStatsCall = mockHandlerFactoryCreate.mock.calls.find(
        call => call[1] === 'enrichment:get-stats'
      );
      const handlerFunction = getStatsCall![2];
      
      // Act
      const result = await handlerFunction();

      // Assert
      expect(result.success).toBe(false);
      expect(result.message).toBe('Failed to retrieve enrichment statistics');
    });
  });

  describe('Get Recent Enrichments Handler', () => {
    test('should query for recent enrichments with contact names', async () => {
      // Arrange
      const mockRecentEnrichments = [
        {
          id: 'test-id',
          contact_id: 'contact-123',
          enrichment_type: 'title',
          field_updated: 'job_title',
          previous_value: null,
          new_value: 'Software Engineer',
          confidence_score: 0.9,
          source: 'ai-analysis',
          enrichment_agent: 'mistral-7b',
          created_at: '2024-01-01T00:00:00.000Z',
          first_name: 'John',
          last_name: 'Doe'
        }
      ];
      
      mockDatabaseService.dbAll.mockResolvedValue(mockRecentEnrichments);

      registerEnrichmentHandlers();
      const getRecentCall = mockHandlerFactoryCreate.mock.calls.find(
        call => call[1] === 'enrichment:get-recent'
      );
      const handlerFunction = getRecentCall![2];
      
      // Act
      const result = await handlerFunction(20);

      // Assert
      expect(mockDatabaseService.dbAll).toHaveBeenCalledWith(
        expect.stringContaining('INNER JOIN contacts c ON e.contact_id = c.id'),
        [20]
      );
      expect(result).toEqual({
        success: true,
        data: mockRecentEnrichments
      });
    });

    test('should use default limit when not provided', async () => {
      // Arrange
      mockDatabaseService.dbAll.mockResolvedValue([]);

      registerEnrichmentHandlers();
      const getRecentCall = mockHandlerFactoryCreate.mock.calls.find(
        call => call[1] === 'enrichment:get-recent'
      );
      const handlerFunction = getRecentCall![2];
      
      // Act
      await handlerFunction();

      // Assert
      expect(mockDatabaseService.dbAll).toHaveBeenCalledWith(
        expect.any(String),
        [50] // default limit
      );
    });

    test('should handle database errors in recent enrichments query', async () => {
      // Arrange
      mockDatabaseService.dbAll.mockRejectedValue(new Error('Database error'));

      registerEnrichmentHandlers();
      const getRecentCall = mockHandlerFactoryCreate.mock.calls.find(
        call => call[1] === 'enrichment:get-recent'
      );
      const handlerFunction = getRecentCall![2];
      
      // Act
      const result = await handlerFunction();

      // Assert
      expect(result.success).toBe(false);
      expect(result.message).toBe('Failed to retrieve recent enrichments');
    });
  });

  describe('Error Handling and Edge Cases', () => {
    test('should handle missing services gracefully in wrapper methods', async () => {
      // Arrange
      mockServices.contactEnhancementService = null;
      mockServices.db = null;
      mockGetServices.mockReturnValue(mockServices);

      registerEnrichmentHandlers();
      
      // Get handler functions
      const getHistoryCall = mockHandlerFactoryCreate.mock.calls.find(
        call => call[1] === 'enrichment:get-history'
      );
      const getStatsCall = mockHandlerFactoryCreate.mock.calls.find(
        call => call[1] === 'enrichment:get-stats'
      );
      
      // Note: These would only be called if registration succeeded,
      // but we can test the wrapper class directly
      expect(getHistoryCall).toBeUndefined();
      expect(getStatsCall).toBeUndefined();
    });

    test('should log appropriate messages during registration', () => {
      // Arrange
      const consoleSpy = jest.spyOn(console, 'info').mockImplementation();

      // Act
      registerEnrichmentHandlers();

      // Assert
      expect(consoleSpy).toHaveBeenCalledWith('EnrichmentServiceWrapper constructed');
      
      consoleSpy.mockRestore();
    });
  });
});