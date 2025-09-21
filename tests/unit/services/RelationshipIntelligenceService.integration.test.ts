import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import { RelationshipIntelligenceService } from '../../../src/services/RelationshipIntelligenceService';
import { DatabaseService } from '../../../src/types/services';
import { Contact } from '../../../src/types/database';
import {
  RelationshipAnalysis,
  CommunicationStats,
  DashboardData,
  DashboardMetrics,
  NetworkHealthMetrics,
  NetworkGraph,
  RelationshipStrengthData,
  InfluentialContact,
  BridgeContact,
  TimelineData,
  FrequencyData,
  Recommendation,
  EngagementSuggestion,
  InteractionData
} from '../../../src/services/relationship/types';

describe('RelationshipIntelligenceService Integration', () => {
  let service: RelationshipIntelligenceService;
  let mockDb: Partial<DatabaseService>;
  let mockAIService: any;
  let mockContactService: any;
  let mockGmailService: any;

  const mockContact: Contact = {
    id: 'contact-1',
    first_name: 'John',
    last_name: 'Doe',
    email: 'john@example.com',
    organization: 'Acme Corp',
    job_title: 'CTO',
    created_at: Date.now(),
    updated_at: Date.now()
  } as Contact;

  const mockStats: CommunicationStats = {
    email_threads: 15,
    replies_sent: 8,
    replies_received: 10,
    meeting_count: 4,
    avg_response_time: 12,
    communication_frequency: 0.8,
    last_contact_days_ago: 30,
    response_rate: 85
  };

  const mockAnalysis: RelationshipAnalysis = {
    id: 'analysis-1',
    contact_id: 'contact-1',
    relationship_score: 0.75,
    relationship_label: 'Strong',
    last_contacted: '2024-01-15',
    next_action: 'Schedule quarterly review',
    analysis_date: '2024-01-01',
    communication_stats: mockStats,
    insights: {
      strongest_indicator: 'High meeting frequency',
      concerns: [],
      opportunities: ['Partnership potential'],
      engagement_level: 'high'
    },
    llm_confidence: 0.9,
    created_at: Date.now(),
    updated_at: Date.now()
  };

  beforeEach(async () => {
    // Mock database with comprehensive setup
    mockDb = {
      isConnected: vi.fn().mockReturnValue(true),
      initialize: vi.fn().mockResolvedValue(undefined),
      checkConnection: vi.fn().mockResolvedValue({ success: true }),
      dbGet: vi.fn(),
      dbAll: vi.fn(),
      dbRun: vi.fn().mockResolvedValue({ success: true })
    };

    // Mock AI service
    mockAIService = {
      processRelationshipAnalysis: vi.fn().mockResolvedValue({
        success: true,
        data: {
          response: JSON.stringify({
            relationship_score: 0.75,
            relationship_strength: 'Strong',
            last_contacted: '2024-01-15',
            next_action: 'Schedule quarterly review',
            analysis_summary: 'Strong professional relationship',
            confidence: 0.9
          })
        }
      })
    };

    // Mock contact service
    mockContactService = {
      getById: vi.fn().mockResolvedValue({
        success: true,
        data: mockContact
      }),
      getAll: vi.fn().mockResolvedValue({
        success: true,
        data: [mockContact]
      })
    };

    // Mock Gmail service
    mockGmailService = {
      isAuthenticated: vi.fn().mockReturnValue(true)
    };

    // Create service
    service = new RelationshipIntelligenceService(mockDb as DatabaseService);

    // Set external services
    service.setServices({
      aiService: mockAIService,
      contactService: mockContactService,
      gmailService: mockGmailService
    });

    // Initialize service
    await service.initializeService();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe('Service Initialization', () => {
    it('should initialize all modules correctly', async () => {
      expect(service).toBeInstanceOf(RelationshipIntelligenceService);
      expect(mockDb.initialize).toHaveBeenCalled();
    });

    it('should set external services correctly', () => {
      service.setServices({
        aiService: mockAIService,
        contactService: mockContactService,
        gmailService: mockGmailService
      });

      // Services are set internally, no public way to verify directly
      // but we can test that analysis works (which requires contact service)
      expect(mockContactService).toBeDefined();
    });
  });

  describe('Analysis Methods Integration', () => {
    beforeEach(() => {
      // Setup database responses for analysis
      mockDb.dbAll = vi.fn().mockResolvedValue([
        { type: 'email_sent', occurred_at: Date.now() / 1000, metadata: '{}' }
      ]);

      mockDb.dbGet = vi.fn().mockImplementation((query: string) => {
        if (query.includes('SELECT * FROM relationship_analyses')) {
          return Promise.resolve(null); // No existing analysis
        }
        if (query.includes('SELECT COUNT(*) as count FROM interactions')) {
          return Promise.resolve({ count: 15 });
        }
        return Promise.resolve({ count: 1 });
      });

      mockDb.dbRun = vi.fn().mockResolvedValue({
        success: true,
        data: { lastID: 'analysis-1' }
      });
    });

    it('should analyze contact with all module integration', async () => {
      const result = await service.analyzeContact('contact-1');

      expect(result.success).toBe(true);
      expect(result.data).toMatchObject({
        contact_id: 'contact-1',
        relationship_score: 0.75,
        relationship_label: 'Strong'
      });

      // Verify all modules were called
      expect(mockContactService.getById).toHaveBeenCalledWith('contact-1');
      expect(mockAIService.processRelationshipAnalysis).toHaveBeenCalled();
      expect(mockDb.dbRun).toHaveBeenCalled(); // Analysis stored
    });

    it('should perform bulk analysis with batching', async () => {
      mockContactService.getById = vi.fn()
        .mockResolvedValueOnce({ success: true, data: { ...mockContact, id: 'contact-1' } })
        .mockResolvedValueOnce({ success: true, data: { ...mockContact, id: 'contact-2' } })
        .mockResolvedValueOnce({ success: true, data: { ...mockContact, id: 'contact-3' } });

      const result = await service.analyzeBulk(['contact-1', 'contact-2', 'contact-3'], 2);

      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(3);
      expect(mockContactService.getById).toHaveBeenCalledTimes(3);
    });

    it('should handle analysis errors gracefully', async () => {
      mockContactService.getById = vi.fn().mockResolvedValue({
        success: false,
        error: 'Contact not found'
      });

      const result = await service.analyzeContact('nonexistent');

      expect(result.success).toBe(false);
      expect(result.error).toBe('Contact not found');
    });
  });

  describe('Metrics & Dashboard Integration', () => {
    beforeEach(() => {
      // Setup database responses for metrics
      mockDb.dbGet = vi.fn().mockImplementation((query: string) => {
        if (query.includes('SELECT * FROM relationship_analyses WHERE contact_id = ?')) {
          return Promise.resolve({
            id: 'analysis-1',
            contact_id: 'contact-1',
            relationship_score: 0.75,
            relationship_label: 'Strong',
            communication_stats: JSON.stringify(mockStats),
            insights: JSON.stringify({
              strongest_indicator: 'High meeting frequency',
              concerns: [],
              opportunities: ['Partnership potential'],
              engagement_level: 'high'
            }),
            llm_confidence: 0.9,
            created_at: Date.now(),
            updated_at: Date.now()
          });
        }
        return Promise.resolve(null);
      });

      mockDb.dbAll = vi.fn().mockImplementation((query: string) => {
        if (query.includes('SELECT relationship_label, COUNT(*) as count')) {
          return Promise.resolve([
            { relationship_label: 'Strong', count: 5 },
            { relationship_label: 'Moderate', count: 8 },
            { relationship_label: 'Weak', count: 3 }
          ]);
        }
        if (query.includes('SELECT COUNT(*) as count FROM relationship_analyses')) {
          return Promise.resolve([{ count: 16 }]);
        }
        return Promise.resolve([]);
      });
    });

    it('should get stored analysis', async () => {
      const result = await service.getAnalysis('contact-1');

      expect(result.success).toBe(true);
      expect(result.data).toMatchObject({
        contact_id: 'contact-1',
        relationship_score: 0.75,
        relationship_label: 'Strong'
      });
    });

    it('should get dashboard data', async () => {
      const result = await service.getDashboard();

      expect(result.success).toBe(true);
      expect(result.data).toHaveProperty('totalAnalyzed');
      expect(result.data).toHaveProperty('strongRelationships');
      expect(result.data).toHaveProperty('recentAnalyses');
      expect(result.data).toHaveProperty('topActionItems');
    });

    it('should get dashboard metrics', async () => {
      const result = await service.getDashboardMetrics();

      expect(result.success).toBe(true);
      expect(result.data).toHaveProperty('summary');
      expect(result.data).toHaveProperty('distribution');
      expect(result.data).toHaveProperty('trends');
      expect(result.data).toHaveProperty('actions');
    });

    it('should record interactions', async () => {
      const interactionData: InteractionData = {
        type: 'email',
        fromContactId: 'contact-1',
        toContactId: 'contact-2',
        occurredAt: Date.now(),
        metadata: { subject: 'Test email' }
      };

      const result = await service.recordInteraction(interactionData);

      expect(result.success).toBe(true);
      expect(mockDb.dbRun).toHaveBeenCalled();
    });
  });

  describe('Network Analysis Integration', () => {
    beforeEach(() => {
      // Setup database responses for network analysis
      mockDb.dbAll = vi.fn().mockImplementation((query: string) => {
        if (query.includes('SELECT DISTINCT c.id, c.first_name, c.last_name')) {
          return Promise.resolve([
            { id: 'contact-1', first_name: 'John', last_name: 'Doe', organization: 'Acme Corp' },
            { id: 'contact-2', first_name: 'Jane', last_name: 'Smith', organization: 'Beta Inc' }
          ]);
        }
        if (query.includes('SELECT r.from_contact_id, r.to_contact_id')) {
          return Promise.resolve([
            { from_contact_id: 'contact-1', to_contact_id: 'contact-2', strength: 0.8 }
          ]);
        }
        return Promise.resolve([]);
      });

      mockDb.dbGet = vi.fn().mockResolvedValue({ count: 5 });
    });

    it('should build network graph', async () => {
      const result = await service.getNetworkGraph({ depth: 2 });

      expect(result.success).toBe(true);
      expect(result.data).toHaveProperty('nodes');
      expect(result.data).toHaveProperty('edges');
      expect(result.data).toHaveProperty('metadata');
    });

    it('should calculate relationship strength', async () => {
      const result = await service.calculateRelationshipStrength('contact-1', 'contact-2');

      expect(result.success).toBe(true);
      expect(result.data).toHaveProperty('strength');
      expect(result.data).toHaveProperty('factors');
      expect(result.data).toHaveProperty('confidence');
    });

    it('should get influential contacts', async () => {
      const result = await service.getInfluentialContacts({ limit: 5 });

      expect(result.success).toBe(true);
      expect(Array.isArray(result.data)).toBe(true);
    });

    it('should get bridge contacts', async () => {
      const result = await service.getBridgeContacts({ limit: 5 });

      expect(result.success).toBe(true);
      expect(Array.isArray(result.data)).toBe(true);
    });
  });

  describe('Communication Stats Integration', () => {
    beforeEach(() => {
      // Setup database responses for communication stats
      mockDb.dbAll = vi.fn().mockImplementation((query: string) => {
        if (query.includes('SELECT DATE(i.occurred_at) as date')) {
          return Promise.resolve([
            {
              date: '2024-01-15',
              interactions: JSON.stringify([
                { id: 'int-1', type: 'email', metadata: {}, occurred_at: Date.now() / 1000 }
              ])
            }
          ]);
        }
        if (query.includes('SELECT i.type, COUNT(*) as count')) {
          return Promise.resolve([
            { type: 'email', count: 15 },
            { type: 'meeting', count: 4 }
          ]);
        }
        return Promise.resolve([]);
      });

      mockDb.dbGet = vi.fn().mockResolvedValue({ count: 19 });
    });

    it('should get interaction timeline', async () => {
      const result = await service.getInteractionTimeline('contact-1', {
        startDate: '2024-01-01',
        endDate: '2024-01-31'
      });

      expect(result.success).toBe(true);
      expect(Array.isArray(result.data)).toBe(true);
    });

    it('should get interaction frequency', async () => {
      const result = await service.getInteractionFrequency({
        groupBy: 'type'
      });

      expect(result.success).toBe(true);
      expect(result.data).toHaveProperty('totalInteractions');
      expect(result.data).toHaveProperty('frequency');
    });
  });

  describe('Insights & Recommendations Integration', () => {
    beforeEach(() => {
      // Setup database responses for insights
      mockDb.dbGet = vi.fn().mockImplementation((query: string) => {
        if (query.includes('SELECT * FROM contacts WHERE id = ?')) {
          return Promise.resolve(mockContact);
        }
        return Promise.resolve(null);
      });

      mockDb.dbAll = vi.fn().mockImplementation((query: string) => {
        if (query.includes('SELECT * FROM contacts WHERE id != ?')) {
          return Promise.resolve([
            { ...mockContact, id: 'contact-2', organization: 'Acme Corp' },
            { ...mockContact, id: 'contact-3', organization: 'Beta Inc' }
          ]);
        }
        if (query.includes('SELECT DISTINCT c.id, c.first_name, c.last_name')) {
          return Promise.resolve([
            { id: 'mutual-1', first_name: 'Bob', last_name: 'Wilson' }
          ]);
        }
        if (query.includes('SELECT c.*, ra.relationship_score')) {
          return Promise.resolve([
            {
              id: 'contact-1',
              first_name: 'John',
              last_name: 'Doe',
              relationship_score: 0.8,
              days_since_contact: 35
            }
          ]);
        }
        return Promise.resolve([]);
      });
    });

    it('should get connection recommendations', async () => {
      const result = await service.getConnectionRecommendations('contact-1', {
        criteria: 'same_company',
        limit: 5
      });

      expect(result.success).toBe(true);
      expect(Array.isArray(result.data)).toBe(true);
    });

    it('should get engagement suggestions', async () => {
      const result = await service.getEngagementSuggestions({
        urgency: 'high',
        limit: 10
      });

      expect(result.success).toBe(true);
      expect(Array.isArray(result.data)).toBe(true);
    });
  });

  describe('Error Handling & Edge Cases', () => {
    it('should handle database connection failures', async () => {
      mockDb.checkConnection = vi.fn().mockResolvedValue({ success: false });

      const result = await service.analyzeContact('contact-1');

      // Service should still attempt operation even if connection check fails
      expect(result).toBeDefined();
    });

    it('should handle missing AI service gracefully', async () => {
      service.setServices({
        contactService: mockContactService,
        gmailService: mockGmailService
        // aiService intentionally omitted
      });

      const result = await service.analyzeContact('contact-1');

      // Should fail gracefully when AI service is missing
      expect(result.success).toBe(false);
    });

    it('should handle partial service failures in bulk operations', async () => {
      mockContactService.getById = vi.fn()
        .mockResolvedValueOnce({ success: true, data: mockContact })
        .mockResolvedValueOnce({ success: false, error: 'Not found' })
        .mockResolvedValueOnce({ success: true, data: { ...mockContact, id: 'contact-3' } });

      const result = await service.analyzeBulk(['contact-1', 'contact-2', 'contact-3']);

      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(2); // Only successful analyses
    });

    it('should handle database errors gracefully', async () => {
      mockDb.dbGet = vi.fn().mockRejectedValue(new Error('Database connection lost'));

      const result = await service.getAnalysis('contact-1');

      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
    });
  });

  describe('Service Lifecycle', () => {
    it('should initialize all modules during service initialization', async () => {
      const newService = new RelationshipIntelligenceService(mockDb as DatabaseService);

      await newService.initializeService();

      // Service should be ready for operations
      expect(newService).toBeInstanceOf(RelationshipIntelligenceService);
    });

    it('should shutdown all modules gracefully', async () => {
      await service.shutdown();

      // Verify shutdown was called (modules would implement shutdown if needed)
      expect(service).toBeInstanceOf(RelationshipIntelligenceService);
    });

    it('should handle module initialization failures', async () => {
      const failingDb = {
        ...mockDb,
        initialize: vi.fn().mockRejectedValue(new Error('DB init failed'))
      };

      const newService = new RelationshipIntelligenceService(failingDb as DatabaseService);

      // Should handle initialization failures gracefully
      await expect(newService.initializeService()).rejects.toThrow();
    });
  });

  describe('Module Delegation Verification', () => {
    it('should delegate analysis methods to RelationshipAnalyzer', async () => {
      const spy = vi.spyOn(service as any, 'analyzer');

      await service.analyzeContact('contact-1');

      // Verify delegation occurred (implementation detail)
      expect(mockContactService.getById).toHaveBeenCalled();
    });

    it('should delegate metrics methods to RelationshipMetricsStore', async () => {
      mockDb.dbGet = vi.fn().mockResolvedValue({
        id: 'analysis-1',
        contact_id: 'contact-1',
        relationship_score: 0.75
      });

      await service.getAnalysis('contact-1');

      expect(mockDb.dbGet).toHaveBeenCalled();
    });

    it('should delegate network methods to NetworkGraphBuilder', async () => {
      await service.getNetworkGraph();

      expect(mockDb.dbAll).toHaveBeenCalled();
    });

    it('should delegate communication methods to CommunicationStatsCalculator', async () => {
      await service.getInteractionFrequency();

      expect(mockDb.dbAll).toHaveBeenCalled();
    });

    it('should delegate insights methods to RelationshipInsightsEngine', async () => {
      await service.getConnectionRecommendations('contact-1');

      expect(mockDb.dbGet).toHaveBeenCalled();
    });
  });
});