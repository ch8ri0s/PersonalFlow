import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import { RelationshipAnalyzer } from '../../../../src/services/relationship/RelationshipAnalyzer';
import { DatabaseService } from '../../../../src/types/services';
import { Contact } from '../../../../src/types/database';
import {
  ICommunicationStatsCalculator,
  IRelationshipMetricsStore
} from '../../../../src/services/relationship/interfaces';
import {
  RelationshipAnalysis,
  CommunicationStats,
  ContactHistoryBlock,
  Insights
} from '../../../../src/services/relationship/types';

describe('RelationshipAnalyzer', () => {
  let analyzer: RelationshipAnalyzer;
  let mockDb: Partial<DatabaseService>;
  let mockCommunicationStats: Partial<ICommunicationStatsCalculator>;
  let mockMetricsStore: Partial<IRelationshipMetricsStore>;
  let mockAIService: any;
  let mockContactService: any;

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
    last_contact_days_ago: 3,
    response_rate: 75
  };

  beforeEach(() => {
    mockDb = {
      isConnected: vi.fn().mockReturnValue(true),
      initialize: vi.fn().mockResolvedValue(undefined),
      checkConnection: vi.fn().mockResolvedValue({ success: true })
    };

    mockCommunicationStats = {
      extractCommunicationStats: vi.fn().mockResolvedValue(mockStats),
      getContactHistory: vi.fn().mockResolvedValue([
        { type: 'email', occurred_at: Date.now() / 1000, metadata: '{}' }
      ])
    };

    mockMetricsStore = {
      storeAnalysis: vi.fn().mockResolvedValue({ success: true })
    };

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

    mockContactService = {
      getById: vi.fn().mockResolvedValue({
        success: true,
        data: mockContact
      })
    };

    analyzer = new RelationshipAnalyzer(mockDb as DatabaseService, {
      communicationStats: mockCommunicationStats as ICommunicationStatsCalculator,
      metricsStore: mockMetricsStore as IRelationshipMetricsStore,
      aiService: mockAIService,
      contactService: mockContactService
    });
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe('analyzeContact', () => {
    it('should analyze contact successfully', async () => {
      const result = await analyzer.analyzeContact('contact-1');

      expect(result.success).toBe(true);
      expect(result.data).toMatchObject({
        contact_id: 'contact-1',
        relationship_score: 0.75,
        relationship_label: 'Moderate', // 0.75 is in the Moderate range (0.5-0.8)
        last_contacted: '2024-01-15',
        next_action: 'Schedule quarterly review',
        communication_stats: mockStats,
        llm_confidence: 0.9
      });
      expect(result.data?.insights).toBeDefined();
      expect(mockMetricsStore.storeAnalysis).toHaveBeenCalled();
    });

    it('should handle missing contact service', async () => {
      analyzer.setServices({ aiService: mockAIService });
      const analyzerNoContact = new RelationshipAnalyzer(mockDb as DatabaseService, {
        communicationStats: mockCommunicationStats as ICommunicationStatsCalculator,
        metricsStore: mockMetricsStore as IRelationshipMetricsStore,
        aiService: mockAIService,
        contactService: undefined
      });

      const result = await analyzerNoContact.analyzeContact('contact-1');

      expect(result.success).toBe(false);
      expect(result.error).toBe('Contact service not available');
    });

    it('should handle contact not found', async () => {
      mockContactService.getById = vi.fn().mockResolvedValue({
        success: false,
        error: 'Not found'
      });

      const result = await analyzer.analyzeContact('contact-999');

      expect(result.success).toBe(false);
      expect(result.error).toBe('Contact not found');
    });

    it('should handle LLM analysis failure', async () => {
      mockAIService.processRelationshipAnalysis = vi.fn().mockResolvedValue({
        success: false,
        error: 'LLM error'
      });

      const result = await analyzer.analyzeContact('contact-1');

      expect(result.success).toBe(false);
      expect(result.error).toBe('Failed to analyze contact with LLM');
    });

    it('should handle malformed LLM response', async () => {
      mockAIService.processRelationshipAnalysis = vi.fn().mockResolvedValue({
        success: true,
        data: {
          response: 'Invalid JSON response'
        }
      });

      const result = await analyzer.analyzeContact('contact-1');

      expect(result.success).toBe(true);
      expect(result.data?.relationship_score).toBe(0.5); // Default fallback
      expect(result.data?.next_action).toBe('Continue regular engagement'); // Default fallback
    });
  });

  describe('analyzeBulk', () => {
    it('should analyze multiple contacts', async () => {
      const mockContacts = [
        { ...mockContact, id: 'contact-1' },
        { ...mockContact, id: 'contact-2' },
        { ...mockContact, id: 'contact-3' }
      ];

      // Mock getById to return each contact
      mockContactService.getById = vi.fn()
        .mockImplementation((id: string) => {
          const contact = mockContacts.find(c => c.id === id);
          return Promise.resolve({ success: true, data: contact });
        });

      const result = await analyzer.analyzeBulk(['contact-1', 'contact-2', 'contact-3'], 2);

      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(3);
      expect(mockContactService.getById).toHaveBeenCalledTimes(6); // 3 for getting contacts, 3 for analyzeContact calls
    });

    it('should analyze all contacts when no IDs provided', async () => {
      mockContactService.getAll = vi.fn().mockResolvedValue({
        success: true,
        data: [mockContact]
      });

      const result = await analyzer.analyzeBulk(undefined, 10);

      expect(result.success).toBe(true);
      expect(mockContactService.getAll).toHaveBeenCalled();
    });

    it('should handle partial failures in batch', async () => {
      mockContactService.getById = vi.fn()
        .mockImplementation((id: string) => {
          if (id === 'contact-2') {
            // This contact fails during fetch
            return Promise.resolve({ success: false, error: 'Not found' });
          }
          return Promise.resolve({
            success: true,
            data: { ...mockContact, id }
          });
        });

      const result = await analyzer.analyzeBulk(['contact-1', 'contact-2', 'contact-3'], 10);

      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(2); // Only successful analyses (contact-1 and contact-3)
    });
  });

  describe('getRelationshipLabel', () => {
    it('should return correct labels for scores', () => {
      expect(analyzer.getRelationshipLabel(0.9)).toBe('Strong');
      expect(analyzer.getRelationshipLabel(0.6)).toBe('Moderate');
      expect(analyzer.getRelationshipLabel(0.3)).toBe('Weak');
      expect(analyzer.getRelationshipLabel(0.1)).toBe('Inactive');
    });
  });

  describe('generateLLMAnalysis', () => {
    it('should generate analysis with AI service', async () => {
      const history: ContactHistoryBlock[] = [
        { type: 'email', occurred_at: Date.now() / 1000, metadata: '{}' }
      ];

      const result = await analyzer.generateLLMAnalysis(mockContact, history, mockStats);

      expect(result.success).toBe(true);
      expect(result.data).toMatchObject({
        relationship_score: 0.75,
        next_action: 'Schedule quarterly review',
        confidence: 0.9
      });
    });

    it('should handle missing AI service', async () => {
      const analyzerNoAI = new RelationshipAnalyzer(mockDb as DatabaseService, {
        communicationStats: mockCommunicationStats as ICommunicationStatsCalculator,
        metricsStore: mockMetricsStore as IRelationshipMetricsStore,
        contactService: mockContactService
      });

      const result = await analyzerNoAI.generateLLMAnalysis(
        mockContact,
        [],
        mockStats
      );

      expect(result.success).toBe(false);
      expect(result.error).toBe('AI service not available');
    });
  });

  describe('buildAnalysisPrompt', () => {
    it('should build comprehensive analysis prompt', () => {
      const history: ContactHistoryBlock[] = [
        { type: 'email_sent', occurred_at: Date.now() / 1000, metadata: '{}' },
        { type: 'meeting', occurred_at: Date.now() / 1000 - 86400, metadata: '{}' }
      ];

      const prompt = analyzer.buildAnalysisPrompt(mockContact, history, mockStats);

      expect(prompt).toContain('John Doe');
      expect(prompt).toContain('Acme Corp');
      expect(prompt).toContain('CTO');
      expect(prompt).toContain('Email threads: 15');
      expect(prompt).toContain('Meetings: 4');
      expect(prompt).toContain('Response rate: 75.0%');
      expect(prompt).toContain('email_sent');
      expect(prompt).toContain('meeting');
    });

    it('should handle empty history', () => {
      const prompt = analyzer.buildAnalysisPrompt(mockContact, [], mockStats);

      expect(prompt).toContain('No recent interactions');
    });
  });

  describe('generateInsights', () => {
    it('should generate insights for strong relationship', () => {
      const strongStats: CommunicationStats = {
        ...mockStats,
        meeting_count: 6,
        response_rate: 85,
        last_contact_days_ago: 5
      };

      const insights = analyzer.generateInsights(strongStats, {});

      expect(insights.strongest_indicator).toBe('High meeting frequency');
      expect(insights.engagement_level).toBe('high');
      expect(insights.opportunities).toContain('Meeting history shows trust - explore partnership opportunities');
    });

    it('should identify concerns for weak relationship', () => {
      const weakStats: CommunicationStats = {
        ...mockStats,
        last_contact_days_ago: 95,
        response_rate: 25,
        meeting_count: 0,
        communication_frequency: 0.05 // Low frequency to trigger 'low' engagement
      };

      const insights = analyzer.generateInsights(weakStats, {});

      expect(insights.concerns).toContain('No contact in over 90 days');
      expect(insights.concerns).toContain('Low email response rate');
      expect(insights.relationship_trend).toBe('declining');
      expect(insights.engagement_level).toBe('low');
    });

    it('should identify opportunities', () => {
      const opportunityStats: CommunicationStats = {
        ...mockStats,
        response_rate: 75,
        meeting_count: 2
      };

      const insights = analyzer.generateInsights(opportunityStats, {});

      expect(insights.opportunities).toContain('Strong email engagement - consider deeper collaboration');
      expect(insights.opportunities).toContain('Meeting history shows trust - explore partnership opportunities');
    });

    it('should determine engagement level', () => {
      const highEngagement: CommunicationStats = {
        ...mockStats,
        communication_frequency: 0.6,
        meeting_count: 4
      };

      const lowEngagement: CommunicationStats = {
        ...mockStats,
        communication_frequency: 0.05,
        last_contact_days_ago: 70,
        meeting_count: 0
      };

      expect(analyzer.generateInsights(highEngagement, {}).engagement_level).toBe('high');
      expect(analyzer.generateInsights(lowEngagement, {}).engagement_level).toBe('low');
    });
  });
});