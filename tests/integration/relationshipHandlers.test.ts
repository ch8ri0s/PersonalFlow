import {
  describe,
  it,
  expect,
  beforeEach,
  afterEach,
  jest,
} from '@jest/globals';
import { IpcMain } from 'electron';
import { registerRelationshipHandlers } from '../../src/electron/handlers/relationshipHandlers';
import { Services } from '../../src/types/services';
import RelationshipIntelligenceService from '../../src/services/RelationshipIntelligenceService';
import DatabaseService from '../../src/services/database';

// Mock dependencies
jest.mock('../../src/services/RelationshipIntelligenceService');
jest.mock('../../src/services/database/index');

describe('Relationship Intelligence IPC Handlers', () => {
  let mockIpcMain: jest.Mocked<IpcMain>;
  let mockServices: Services;
  let mockRelationshipService: jest.Mocked<RelationshipIntelligenceService>;
  let registeredHandlers: string[];

  const mockRelationshipAnalysis = {
    id: 'analysis-1',
    contact_id: 'contact-1',
    relationship_score: 0.85,
    relationship_label: 'Strong' as const,
    last_contacted: '2024-12-15',
    next_action: 'Follow up on project status',
    analysis_date: '2024-12-16T10:00:00.000Z',
    communication_stats: {
      email_threads: 5,
      replies_sent: 8,
      replies_received: 6,
      meeting_count: 3,
      avg_response_time: 24,
      communication_frequency: 12,
      last_contact_days_ago: 2,
      response_rate: 75,
    },
    insights: {
      strongest_indicator:
        'High meeting frequency indicates strong working relationship',
      concerns: [],
      opportunities: ['Strong relationship foundation worth maintaining'],
      relationship_trend: 'stable' as const,
      engagement_level: 'high' as const,
    },
    raw_analysis_data: {},
    llm_confidence: 0.9,
    created_at: Math.floor(Date.now() / 1000),
    updated_at: Math.floor(Date.now() / 1000),
  };

  const mockDashboardData = {
    totalAnalyzed: 45,
    strongRelationships: 12,
    moderateRelationships: 18,
    weakRelationships: 10,
    inactiveRelationships: 5,
    recentAnalyses: [mockRelationshipAnalysis],
    topActionItems: [
      {
        contactId: 'contact-1',
        contactName: 'John Doe',
        action: 'Follow up on project status',
        score: 0.85,
      },
      {
        contactId: 'contact-2',
        contactName: 'Jane Smith',
        action: 'Reconnect after long gap',
        score: 0.45,
      },
    ],
  };

  beforeEach(() => {
    // Setup mock IpcMain
    mockIpcMain = {
      handle: jest.fn(),
      removeHandler: jest.fn(),
      on: jest.fn(),
      once: jest.fn(),
      removeListener: jest.fn(),
      removeAllListeners: jest.fn(),
      setMaxListeners: jest.fn(),
      getMaxListeners: jest.fn(),
      listeners: jest.fn(),
      rawListeners: jest.fn(),
      emit: jest.fn(),
      listenerCount: jest.fn(),
      prependListener: jest.fn(),
      prependOnceListener: jest.fn(),
      eventNames: jest.fn(),
      off: jest.fn(),
      addListener: jest.fn(),
    } as unknown as jest.Mocked<IpcMain>;

    // Setup mock relationship service
    mockRelationshipService = {
      initialize: jest.fn(),
      analyzeContact: jest.fn(),
      analyzeBulk: jest.fn(),
      getAnalysis: jest.fn(),
      getDashboard: jest.fn(),
      setServices: jest.fn(),
    } as unknown as jest.Mocked<RelationshipIntelligenceService>;

    // Setup mock services
    mockServices = {
      relationshipIntelligenceService: mockRelationshipService,
    } as unknown as Services;

    // Clear mocks
    jest.clearAllMocks();
  });

  afterEach(() => {
    jest.resetAllMocks();
  });

  describe('Handler Registration', () => {
    it('should register all relationship intelligence handlers', () => {
      registeredHandlers = registerRelationshipHandlers(
        mockIpcMain,
        mockServices
      );

      expect(registeredHandlers).toEqual([
        'relationship:analyzeContact',
        'relationship:analyzeBulk',
        'relationship:getAnalysis',
        'relationship:getDashboard',
        'relationship:getRecommendations',
        'relationship:getTrends',
        'relationship:getStats',
      ]);

      expect(mockIpcMain.handle).toHaveBeenCalledTimes(7);
    });

    it('should return empty array if service not available', () => {
      const servicesWithoutRelationship = {
        relationshipIntelligenceService: null,
      } as unknown as Services;

      registeredHandlers = registerRelationshipHandlers(
        mockIpcMain,
        servicesWithoutRelationship
      );

      expect(registeredHandlers).toEqual([]);
      expect(mockIpcMain.handle).not.toHaveBeenCalled();
    });
  });

  describe('relationship:analyzeContact Handler', () => {
    let analyzeContactHandler: Function;

    beforeEach(() => {
      registerRelationshipHandlers(mockIpcMain, mockServices);
      analyzeContactHandler = mockIpcMain.handle.mock.calls.find(
        (call) => call[0] === 'relationship:analyzeContact'
      )?.[1];
    });

    it('should analyze contact successfully', async () => {
      mockRelationshipService.analyzeContact = jest.fn().mockResolvedValue({
        success: true,
        data: mockRelationshipAnalysis,
      });

      const result = await analyzeContactHandler({}, 'contact-1');

      expect(result.success).toBe(true);
      expect(result.data).toEqual(mockRelationshipAnalysis);
      expect(result.message).toBe('Contact relationship analyzed successfully');
      expect(mockRelationshipService.analyzeContact).toHaveBeenCalledWith(
        'contact-1'
      );
    });

    it('should handle missing contact ID', async () => {
      const result = await analyzeContactHandler({}, null);

      expect(result.success).toBe(false);
      expect(result.error).toBe('Contact ID is required');
      expect(result.code).toBe(400); // VALIDATION_ERROR
    });

    it('should handle service errors', async () => {
      mockRelationshipService.analyzeContact = jest.fn().mockResolvedValue({
        success: false,
        error: 'Analysis failed',
      });

      const result = await analyzeContactHandler({}, 'contact-1');

      expect(result.success).toBe(false);
      expect(result.error).toBe('Analysis failed');
      expect(result.code).toBe(500); // INTERNAL_ERROR
    });

    it('should handle service exceptions', async () => {
      mockRelationshipService.analyzeContact = jest
        .fn()
        .mockRejectedValue(new Error('Service unavailable'));

      const result = await analyzeContactHandler({}, 'contact-1');

      expect(result.success).toBe(false);
      expect(result.code).toBe(503); // SERVICE_UNAVAILABLE
    });
  });

  describe('relationship:analyzeBulk Handler', () => {
    let analyzeBulkHandler: Function;

    beforeEach(() => {
      registerRelationshipHandlers(mockIpcMain, mockServices);
      analyzeBulkHandler = mockIpcMain.handle.mock.calls.find(
        (call) => call[0] === 'relationship:analyzeBulk'
      )?.[1];
    });

    it('should perform bulk analysis successfully', async () => {
      const bulkResults = [
        mockRelationshipAnalysis,
        { ...mockRelationshipAnalysis, id: 'analysis-2' },
      ];

      mockRelationshipService.analyzeBulk = jest.fn().mockResolvedValue({
        success: true,
        data: bulkResults,
        message: 'Analyzed 2 relationships successfully',
      });

      const result = await analyzeBulkHandler(
        {},
        ['contact-1', 'contact-2'],
        5
      );

      expect(result.success).toBe(true);
      expect(result.data).toEqual(bulkResults);
      expect(result.message).toBe('Analyzed 2 relationships successfully');
      expect(mockRelationshipService.analyzeBulk).toHaveBeenCalledWith(
        ['contact-1', 'contact-2'],
        5
      );
    });

    it('should handle bulk analysis without specific contacts', async () => {
      mockRelationshipService.analyzeBulk = jest.fn().mockResolvedValue({
        success: true,
        data: [mockRelationshipAnalysis],
        message: 'Bulk analysis completed',
      });

      const result = await analyzeBulkHandler({});

      expect(result.success).toBe(true);
      expect(mockRelationshipService.analyzeBulk).toHaveBeenCalledWith(
        undefined,
        undefined
      );
    });

    it('should handle bulk analysis errors', async () => {
      mockRelationshipService.analyzeBulk = jest.fn().mockResolvedValue({
        success: false,
        error: 'Bulk analysis failed',
      });

      const result = await analyzeBulkHandler({}, ['contact-1']);

      expect(result.success).toBe(false);
      expect(result.error).toBe('Bulk analysis failed');
    });
  });

  describe('relationship:getAnalysis Handler', () => {
    let getAnalysisHandler: Function;

    beforeEach(() => {
      registerRelationshipHandlers(mockIpcMain, mockServices);
      getAnalysisHandler = mockIpcMain.handle.mock.calls.find(
        (call) => call[0] === 'relationship:getAnalysis'
      )?.[1];
    });

    it('should retrieve existing analysis', async () => {
      mockRelationshipService.getAnalysis = jest.fn().mockResolvedValue({
        success: true,
        data: mockRelationshipAnalysis,
      });

      const result = await getAnalysisHandler({}, 'contact-1');

      expect(result.success).toBe(true);
      expect(result.data).toEqual(mockRelationshipAnalysis);
      expect(mockRelationshipService.getAnalysis).toHaveBeenCalledWith(
        'contact-1'
      );
    });

    it('should handle non-existent analysis', async () => {
      mockRelationshipService.getAnalysis = jest.fn().mockResolvedValue({
        success: true,
        data: null,
      });

      const result = await getAnalysisHandler({}, 'nonexistent-contact');

      expect(result.success).toBe(true);
      expect(result.data).toBeNull();
    });

    it('should validate contact ID parameter', async () => {
      const result = await getAnalysisHandler({}, '');

      expect(result.success).toBe(false);
      expect(result.error).toBe('Contact ID is required');
      expect(result.code).toBe(400);
    });
  });

  describe('relationship:getDashboard Handler', () => {
    let getDashboardHandler: Function;

    beforeEach(() => {
      registerRelationshipHandlers(mockIpcMain, mockServices);
      getDashboardHandler = mockIpcMain.handle.mock.calls.find(
        (call) => call[0] === 'relationship:getDashboard'
      )?.[1];
    });

    it('should retrieve dashboard data', async () => {
      mockRelationshipService.getDashboard = jest.fn().mockResolvedValue({
        success: true,
        data: mockDashboardData,
      });

      const result = await getDashboardHandler({});

      expect(result.success).toBe(true);
      expect(result.data).toEqual(mockDashboardData);
      expect(result.message).toBe('Dashboard data retrieved successfully');
    });

    it('should handle dashboard data errors', async () => {
      mockRelationshipService.getDashboard = jest.fn().mockResolvedValue({
        success: false,
        error: 'Failed to load dashboard data',
      });

      const result = await getDashboardHandler({});

      expect(result.success).toBe(false);
      expect(result.error).toBe('Failed to load dashboard data');
    });
  });

  describe('relationship:getRecommendations Handler', () => {
    let getRecommendationsHandler: Function;

    beforeEach(() => {
      registerRelationshipHandlers(mockIpcMain, mockServices);
      getRecommendationsHandler = mockIpcMain.handle.mock.calls.find(
        (call) => call[0] === 'relationship:getRecommendations'
      )?.[1];
    });

    it('should retrieve action recommendations', async () => {
      mockRelationshipService.getDashboard = jest.fn().mockResolvedValue({
        success: true,
        data: mockDashboardData,
      });

      const result = await getRecommendationsHandler({}, 5);

      expect(result.success).toBe(true);
      expect(result.data).toEqual(mockDashboardData.topActionItems.slice(0, 5));
      expect(result.message).toBe('Recommendations retrieved successfully');
    });

    it('should use default limit when not specified', async () => {
      mockRelationshipService.getDashboard = jest.fn().mockResolvedValue({
        success: true,
        data: mockDashboardData,
      });

      const result = await getRecommendationsHandler({});

      expect(result.success).toBe(true);
      expect(result.data).toEqual(
        mockDashboardData.topActionItems.slice(0, 10)
      );
    });

    it('should handle dashboard service errors', async () => {
      mockRelationshipService.getDashboard = jest.fn().mockResolvedValue({
        success: false,
        error: 'Dashboard unavailable',
      });

      const result = await getRecommendationsHandler({});

      expect(result.success).toBe(false);
      expect(result.error).toBe('Failed to get recommendations');
    });
  });

  describe('relationship:getTrends Handler', () => {
    let getTrendsHandler: Function;

    beforeEach(() => {
      registerRelationshipHandlers(mockIpcMain, mockServices);
      getTrendsHandler = mockIpcMain.handle.mock.calls.find(
        (call) => call[0] === 'relationship:getTrends'
      )?.[1];
    });

    it('should retrieve trend data with default parameters', async () => {
      const result = await getTrendsHandler({});

      expect(result.success).toBe(true);
      expect(result.data).toMatchObject({
        contactId: 'all',
        periodDays: 90,
        dataPoints: expect.any(Array),
        insights: expect.any(Array),
      });
      expect(result.message).toBe('Trend data retrieved successfully');
    });

    it('should retrieve trend data for specific contact', async () => {
      const result = await getTrendsHandler({}, 'contact-1', 30);

      expect(result.success).toBe(true);
      expect(result.data.contactId).toBe('contact-1');
      expect(result.data.periodDays).toBe(30);
    });

    it('should include trend insights', async () => {
      const result = await getTrendsHandler({});

      expect(result.data.insights).toContain(
        'Overall relationship scores trending upward'
      );
      expect(result.data.insights).toContain(
        'Increased contact engagement in recent months'
      );
    });
  });

  describe('relationship:getStats Handler', () => {
    let getStatsHandler: Function;

    beforeEach(() => {
      registerRelationshipHandlers(mockIpcMain, mockServices);
      getStatsHandler = mockIpcMain.handle.mock.calls.find(
        (call) => call[0] === 'relationship:getStats'
      )?.[1];
    });

    it('should retrieve statistics successfully', async () => {
      mockRelationshipService.getDashboard = jest.fn().mockResolvedValue({
        success: true,
        data: mockDashboardData,
      });

      const result = await getStatsHandler({});

      expect(result.success).toBe(true);
      expect(result.data).toMatchObject({
        totalAnalyzed: 45,
        distributionByLabel: {
          strong: 12,
          moderate: 18,
          weak: 10,
          inactive: 5,
        },
        pendingActions: 2,
        lastAnalysisDate: expect.any(String),
      });
      expect(result.message).toBe('Statistics retrieved successfully');
    });

    it('should handle missing recent analyses', async () => {
      const dashboardWithoutAnalyses = {
        ...mockDashboardData,
        recentAnalyses: [],
      };

      mockRelationshipService.getDashboard = jest.fn().mockResolvedValue({
        success: true,
        data: dashboardWithoutAnalyses,
      });

      const result = await getStatsHandler({});

      expect(result.success).toBe(true);
      expect(result.data.lastAnalysisDate).toBeNull();
    });

    it('should handle service errors', async () => {
      mockRelationshipService.getDashboard = jest.fn().mockResolvedValue({
        success: false,
        error: 'Database error',
      });

      const result = await getStatsHandler({});

      expect(result.success).toBe(false);
      expect(result.error).toBe('Failed to get statistics');
    });
  });

  describe('Error Handling and Edge Cases', () => {
    beforeEach(() => {
      registerRelationshipHandlers(mockIpcMain, mockServices);
    });

    it('should handle undefined contact IDs gracefully', async () => {
      const analyzeContactHandler = mockIpcMain.handle.mock.calls.find(
        (call) => call[0] === 'relationship:analyzeContact'
      )?.[1];

      const result = await analyzeContactHandler({}, undefined);

      expect(result.success).toBe(false);
      expect(result.error).toBe('Contact ID is required');
    });

    it('should handle service method exceptions', async () => {
      const getDashboardHandler = mockIpcMain.handle.mock.calls.find(
        (call) => call[0] === 'relationship:getDashboard'
      )?.[1];

      mockRelationshipService.getDashboard = jest
        .fn()
        .mockRejectedValue(new Error('Unexpected service error'));

      const result = await getDashboardHandler({});

      expect(result.success).toBe(false);
      expect(result.code).toBe(503); // SERVICE_UNAVAILABLE
    });

    it('should handle network timeout scenarios', async () => {
      const analyzeBulkHandler = mockIpcMain.handle.mock.calls.find(
        (call) => call[0] === 'relationship:analyzeBulk'
      )?.[1];

      mockRelationshipService.analyzeBulk = jest
        .fn()
        .mockImplementation(
          () =>
            new Promise((_, reject) =>
              setTimeout(() => reject(new Error('Network timeout')), 100)
            )
        );

      const result = await analyzeBulkHandler({}, ['contact-1']);

      expect(result.success).toBe(false);
    });

    it('should validate parameter types', async () => {
      const getRecommendationsHandler = mockIpcMain.handle.mock.calls.find(
        (call) => call[0] === 'relationship:getRecommendations'
      )?.[1];

      mockRelationshipService.getDashboard = jest.fn().mockResolvedValue({
        success: true,
        data: mockDashboardData,
      });

      // Test with non-numeric limit
      const result = await getRecommendationsHandler({}, 'invalid-limit');

      expect(result.success).toBe(true); // Should handle gracefully
      expect(result.data).toEqual(
        mockDashboardData.topActionItems.slice(0, 10)
      ); // Default to 10
    });
  });

  describe('Performance and Reliability', () => {
    beforeEach(() => {
      registerRelationshipHandlers(mockIpcMain, mockServices);
    });

    it('should handle large bulk analysis requests', async () => {
      const analyzeBulkHandler = mockIpcMain.handle.mock.calls.find(
        (call) => call[0] === 'relationship:analyzeBulk'
      )?.[1];

      const largeContactList = Array.from(
        { length: 1000 },
        (_, i) => `contact-${i}`
      );
      const mockLargeResults = Array.from({ length: 1000 }, (_, i) => ({
        ...mockRelationshipAnalysis,
        id: `analysis-${i}`,
        contact_id: `contact-${i}`,
      }));

      mockRelationshipService.analyzeBulk = jest.fn().mockResolvedValue({
        success: true,
        data: mockLargeResults,
        message: 'Analyzed 1000 relationships successfully',
      });

      const result = await analyzeBulkHandler({}, largeContactList, 50);

      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(1000);
      expect(mockRelationshipService.analyzeBulk).toHaveBeenCalledWith(
        largeContactList,
        50
      );
    });

    it('should handle concurrent requests', async () => {
      const analyzeContactHandler = mockIpcMain.handle.mock.calls.find(
        (call) => call[0] === 'relationship:analyzeContact'
      )?.[1];

      mockRelationshipService.analyzeContact = jest.fn().mockResolvedValue({
        success: true,
        data: mockRelationshipAnalysis,
      });

      // Simulate concurrent requests
      const promises = Array.from({ length: 10 }, (_, i) =>
        analyzeContactHandler({}, `contact-${i}`)
      );

      const results = await Promise.all(promises);

      results.forEach((result) => {
        expect(result.success).toBe(true);
      });
      expect(mockRelationshipService.analyzeContact).toHaveBeenCalledTimes(10);
    });
  });
});
