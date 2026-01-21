import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import { RelationshipInsightsEngine } from '../../../../src/services/relationship/RelationshipInsightsEngine';
import { DatabaseService } from '../../../../src/types/services';
import { Contact } from '../../../../src/types/database';
import {
  IRelationshipMetricsStore,
  ICommunicationStatsCalculator
} from '../../../../src/services/relationship/interfaces';
import {
  RecommendationOptions,
  Recommendation,
  SuggestionOptions,
  EngagementSuggestion,
  ActionableInsight,
  CommunicationStats,
  RelationshipAnalysis
} from '../../../../src/services/relationship/types';

describe('RelationshipInsightsEngine', () => {
  let insightsEngine: RelationshipInsightsEngine;
  let mockDb: Partial<DatabaseService>;
  let mockMetricsStore: Partial<IRelationshipMetricsStore>;
  let mockCommunicationStats: Partial<ICommunicationStatsCalculator>;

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

  const mockTargetContact = {
    id: 'target-contact',
    first_name: 'Alice',
    last_name: 'Smith',
    email: 'alice@target.com',
    organization: 'Target Corp',
    job_title: 'VP Engineering'
  };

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

  beforeEach(() => {
    mockDb = {
      isConnected: vi.fn().mockReturnValue(true),
      initialize: vi.fn().mockResolvedValue(undefined),
      checkConnection: vi.fn().mockResolvedValue({ success: true }),
      dbGet: vi.fn(),
      dbAll: vi.fn(),
      dbRun: vi.fn()
    };

    mockMetricsStore = {
      getAnalysis: vi.fn().mockResolvedValue({
        success: true,
        data: mockAnalysis
      })
    };

    mockCommunicationStats = {
      extractCommunicationStats: vi.fn().mockResolvedValue(mockStats)
    };

    insightsEngine = new RelationshipInsightsEngine(mockDb as DatabaseService, {
      metricsStore: mockMetricsStore as IRelationshipMetricsStore,
      communicationStats: mockCommunicationStats as ICommunicationStatsCalculator
    });
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe('getConnectionRecommendations', () => {
    beforeEach(() => {
      // Mock database queries for connection recommendations
      mockDb.dbGet = vi.fn().mockImplementation((query: string, params: any[]) => {
        if (query.includes('SELECT * FROM contacts WHERE id = ?')) {
          return Promise.resolve(mockTargetContact);
        }
        return Promise.resolve(null);
      });

      mockDb.dbAll = vi.fn().mockImplementation((query: string, params: any[]) => {
        if (query.includes('SELECT * FROM contacts WHERE id != ?')) {
          return Promise.resolve([
            { ...mockContact, id: 'contact-1', organization: 'Acme Corp' },
            { ...mockContact, id: 'contact-2', organization: 'Target Corp' },
            { ...mockContact, id: 'contact-3', organization: 'Other Corp' }
          ]);
        }
        if (query.includes('SELECT DISTINCT c.id, c.first_name, c.last_name')) {
          return Promise.resolve([
            { id: 'mutual-1', first_name: 'Bob', last_name: 'Wilson' },
            { id: 'mutual-2', first_name: 'Carol', last_name: 'Johnson' }
          ]);
        }
        if (query.includes('SELECT t.name FROM tags')) {
          return Promise.resolve([
            { name: 'AI' },
            { name: 'Technology' }
          ]);
        }
        return Promise.resolve([]);
      });
    });

    it('should get connection recommendations based on mutual connections', async () => {
      const options: RecommendationOptions = {
        limit: 5,
        criteria: 'mutual_connections'
      };

      const result = await insightsEngine.getConnectionRecommendations('target-contact', options);

      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(3); // All 3 contacts have mutual connections
      expect(result.data![0]).toMatchObject({
        contact: expect.objectContaining({ id: 'contact-1' }),
        score: 0.4, // 2 mutual connections * 0.2
        reason: '2 mutual connections',
        commonConnections: ['Bob Wilson', 'Carol Johnson']
      });
      // All three contacts have the same score since they all have 2 mutual connections
      expect(result.data![1].score).toBe(0.4);
      expect(result.data![2].score).toBe(0.4);
    });

    it('should get recommendations based on same company', async () => {
      const options: RecommendationOptions = {
        criteria: 'same_company'
      };

      const result = await insightsEngine.getConnectionRecommendations('target-contact', options);

      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(1);
      expect(result.data![0]).toMatchObject({
        contact: expect.objectContaining({ id: 'contact-2' }),
        score: 0.8,
        reason: 'Both work at Target Corp',
        sharedAttributes: ['Target Corp']
      });
    });

    it('should get recommendations based on shared interests', async () => {
      const options: RecommendationOptions = {
        criteria: 'shared_interests'
      };

      const result = await insightsEngine.getConnectionRecommendations('target-contact', options);

      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(3); // All 3 contacts have shared interests
      expect(result.data![0]).toMatchObject({
        score: 0.3, // 2 shared tags * 0.15
        reason: '2 shared interests',
        sharedAttributes: ['AI', 'Technology']
      });
      // All contacts have the same shared interests
      expect(result.data![1].score).toBe(0.3);
      expect(result.data![2].score).toBe(0.3);
    });

    it('should handle contact not found', async () => {
      mockDb.dbGet = vi.fn().mockResolvedValue(null);

      const result = await insightsEngine.getConnectionRecommendations('nonexistent');

      expect(result.success).toBe(false);
      expect(result.error).toBe('Contact not found');
    });

    it('should limit results correctly', async () => {
      mockDb.dbAll = vi.fn().mockImplementation((query: string) => {
        if (query.includes('SELECT * FROM contacts WHERE id != ?')) {
          return Promise.resolve([
            { ...mockContact, id: 'contact-1' },
            { ...mockContact, id: 'contact-2' },
            { ...mockContact, id: 'contact-3' }
          ]);
        }
        if (query.includes('SELECT DISTINCT c.id')) {
          return Promise.resolve([
            { id: 'mutual-1', first_name: 'Bob', last_name: 'Wilson' }
          ]);
        }
        return Promise.resolve([]);
      });

      const result = await insightsEngine.getConnectionRecommendations('target-contact', { limit: 2 });

      expect(result.success).toBe(true);
      expect(result.data!.length).toBeLessThanOrEqual(2);
    });

    it('should handle database errors', async () => {
      mockDb.dbGet = vi.fn().mockRejectedValue(new Error('Database error'));

      const result = await insightsEngine.getConnectionRecommendations('target-contact');

      expect(result.success).toBe(false);
      expect(result.error).toBe('Failed to get recommendations');
    });
  });

  describe('getEngagementSuggestions', () => {
    beforeEach(() => {
      mockDb.dbAll = vi.fn().mockResolvedValue([
        {
          id: 'contact-1',
          first_name: 'John',
          last_name: 'Doe',
          relationship_score: 0.8,
          days_since_contact: 35
        },
        {
          id: 'contact-2',
          first_name: 'Jane',
          last_name: 'Smith',
          relationship_score: 0.2,
          days_since_contact: 10
        },
        {
          id: 'contact-3',
          first_name: 'Bob',
          last_name: 'Wilson',
          relationship_score: 0.5,
          days_since_contact: 120
        }
      ]);
    });

    it('should get high urgency suggestions for strong relationships needing attention', async () => {
      const result = await insightsEngine.getEngagementSuggestions();

      expect(result.success).toBe(true);
      const highUrgency = result.data!.filter(s => s.urgency === 'high');
      expect(highUrgency).toHaveLength(1); // Only contact-1 (strong + 35 days)

      const strongSuggestion = highUrgency.find(s => s.contact.id === 'contact-1');
      expect(strongSuggestion).toMatchObject({
        suggestion: 'Schedule a check-in with this key relationship',
        urgency: 'high',
        reason: 'High-value relationship needs attention',
        daysSinceContact: 35
      });
    });

    it('should get medium urgency suggestions for developing relationships', async () => {
      const result = await insightsEngine.getEngagementSuggestions();

      expect(result.success).toBe(true);
      const mediumSuggestions = result.data!.filter(s => s.urgency === 'medium');
      expect(mediumSuggestions.length).toBeGreaterThan(0);

      const developingSuggestion = mediumSuggestions.find(s => s.contact.id === 'contact-2');
      expect(developingSuggestion).toMatchObject({
        suggestion: 'Follow up to strengthen this developing relationship',
        urgency: 'medium',
        reason: 'Recent interaction with growth potential'
      });
    });

    it('should get stale relationship suggestions', async () => {
      const options: SuggestionOptions = {
        includeStale: true
      };

      const result = await insightsEngine.getEngagementSuggestions(options);

      expect(result.success).toBe(true);
      const staleSuggestion = result.data!.find(s => s.contact.id === 'contact-3');
      expect(staleSuggestion).toMatchObject({
        suggestion: 'Reconnect after extended period of no contact',
        urgency: 'low',
        reason: 'No contact for 120 days',
        daysSinceContact: 120
      });
    });

    it('should filter by urgency', async () => {
      const options: SuggestionOptions = {
        urgency: 'high'
      };

      const result = await insightsEngine.getEngagementSuggestions(options);

      expect(result.success).toBe(true);
      expect(result.data!.every(s => s.urgency === 'high')).toBe(true);
    });

    it('should limit results', async () => {
      const options: SuggestionOptions = {
        limit: 1
      };

      const result = await insightsEngine.getEngagementSuggestions(options);

      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(1);
    });

    it('should handle database errors', async () => {
      mockDb.dbAll = vi.fn().mockRejectedValue(new Error('Database error'));

      const result = await insightsEngine.getEngagementSuggestions();

      expect(result.success).toBe(false);
      expect(result.error).toBe('Failed to get suggestions');
    });
  });

  describe('generateActionableInsights', () => {
    beforeEach(() => {
      mockDb.dbGet = vi.fn().mockResolvedValue(mockContact);
    });

    it('should generate risk insight for strong relationship with no recent contact', async () => {
      const riskStats = { ...mockStats, last_contact_days_ago: 65, meeting_count: 0 };
      mockCommunicationStats.extractCommunicationStats = vi.fn().mockResolvedValue(riskStats);

      const result = await insightsEngine.generateActionableInsights('contact-1');

      expect(result.success).toBe(true);
      expect(result.data!.length).toBeGreaterThanOrEqual(2); // At least risk and opportunity insights

      const riskInsight = result.data!.find(i => i.type === 'risk');
      expect(riskInsight).toMatchObject({
        contactId: 'contact-1',
        type: 'risk',
        priority: 'high',
        message: 'Strong relationship at risk due to lack of contact',
        suggestedAction: 'Schedule a meeting or call within the next week'
      });

      // There should be at least one opportunity insight
      const opportunityInsights = result.data!.filter(i => i.type === 'opportunity');
      expect(opportunityInsights.length).toBeGreaterThan(0);
      // Check that one of them is about email engagement
      const emailInsight = opportunityInsights.find(i =>
        i.message.includes('email engagement') || i.message.includes('Highly engaged')
      );
      expect(emailInsight).toBeDefined();
    });

    it('should generate opportunity insight for email-only engagement', async () => {
      const emailStats = { ...mockStats, meeting_count: 0, email_threads: 15 };
      mockCommunicationStats.extractCommunicationStats = vi.fn().mockResolvedValue(emailStats);

      const result = await insightsEngine.generateActionableInsights('contact-1');

      expect(result.success).toBe(true);
      const opportunity = result.data!.find(insight => insight.type === 'opportunity');
      expect(opportunity).toMatchObject({
        type: 'opportunity',
        priority: 'medium',
        message: 'Strong email engagement but no meetings',
        suggestedAction: 'Suggest a video call to deepen the relationship'
      });
    });

    it('should generate opportunity insight for highly engaged contact', async () => {
      const engagedStats = { ...mockStats, response_rate: 85, communication_frequency: 0.6 };
      mockCommunicationStats.extractCommunicationStats = vi.fn().mockResolvedValue(engagedStats);

      const result = await insightsEngine.generateActionableInsights('contact-1');

      expect(result.success).toBe(true);
      const opportunity = result.data!.find(insight =>
        insight.message === 'Highly engaged contact'
      );
      expect(opportunity).toMatchObject({
        type: 'opportunity',
        priority: 'medium',
        suggestedAction: 'Consider collaboration opportunities or referrals'
      });
    });

    it('should generate action insight for recent re-engagement', async () => {
      const reEngagementStats = { ...mockStats, last_contact_days_ago: 5, communication_frequency: 0.05 };
      mockCommunicationStats.extractCommunicationStats = vi.fn().mockResolvedValue(reEngagementStats);

      const result = await insightsEngine.generateActionableInsights('contact-1');

      expect(result.success).toBe(true);
      const action = result.data!.find(insight => insight.type === 'action');
      expect(action).toMatchObject({
        type: 'action',
        priority: 'low',
        message: 'Recent re-engagement with dormant contact',
        suggestedAction: 'Maintain momentum with regular follow-ups'
      });
    });

    it('should handle contact not found', async () => {
      mockDb.dbGet = vi.fn().mockResolvedValue(null);

      const result = await insightsEngine.generateActionableInsights('nonexistent');

      expect(result.success).toBe(false);
      expect(result.error).toBe('Contact not found');
    });

    it('should handle errors gracefully', async () => {
      mockDb.dbGet = vi.fn().mockRejectedValue(new Error('Database error'));

      const result = await insightsEngine.generateActionableInsights('contact-1');

      expect(result.success).toBe(false);
      expect(result.error).toBe('Failed to generate insights');
    });
  });

  describe('identifyRelationshipRisks', () => {
    beforeEach(() => {
      mockDb.dbGet = vi.fn().mockResolvedValue(mockContact);
    });

    it('should identify stale relationship risk', async () => {
      const staleStats = { ...mockStats, last_contact_days_ago: 95 };
      mockCommunicationStats.extractCommunicationStats = vi.fn().mockResolvedValue(staleStats);

      const result = await insightsEngine.identifyRelationshipRisks('contact-1');

      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(1);
      expect(result.data![0]).toMatchObject({
        risk: 'Relationship becoming stale',
        severity: 'high', // Strong relationship score makes it high severity
        mitigation: 'Send a personalized check-in message within the next week'
      });
    });

    it('should identify low engagement risk', async () => {
      const lowEngagementStats = { ...mockStats, response_rate: 15, email_threads: 8 };
      mockCommunicationStats.extractCommunicationStats = vi.fn().mockResolvedValue(lowEngagementStats);

      const result = await insightsEngine.identifyRelationshipRisks('contact-1');

      expect(result.success).toBe(true);
      const risk = result.data!.find(r => r.risk === 'Low engagement despite outreach efforts');
      expect(risk).toMatchObject({
        severity: 'medium',
        mitigation: 'Try different communication channels or topics'
      });
    });

    it('should identify strong relationship lacking contact risk', async () => {
      const strongRelationshipAnalysis = { ...mockAnalysis, relationship_label: 'Strong' as const };
      mockMetricsStore.getAnalysis = vi.fn().mockResolvedValue({
        success: true,
        data: strongRelationshipAnalysis
      });

      const lowFrequencyStats = { ...mockStats, communication_frequency: 0.03 };
      mockCommunicationStats.extractCommunicationStats = vi.fn().mockResolvedValue(lowFrequencyStats);

      const result = await insightsEngine.identifyRelationshipRisks('contact-1');

      expect(result.success).toBe(true);
      const risk = result.data!.find(r => r.risk === 'Strong relationship lacking regular contact');
      expect(risk).toMatchObject({
        severity: 'high',
        mitigation: 'Set up recurring touchpoints or calendar reminders'
      });
    });

    it('should identify declining trend risk', async () => {
      // Mock the calculateRecentTrend method to return declining trend
      mockDb.dbGet = vi.fn().mockImplementation((query: string) => {
        if (query.includes('SELECT COUNT(*) as count FROM interactions')) {
          if (query.includes('occurred_at >= ?') && !query.includes('occurred_at < ?')) {
            return Promise.resolve({ count: 2 }); // Recent count
          }
          return Promise.resolve({ count: 10 }); // Previous count
        }
        return Promise.resolve(mockContact);
      });

      const result = await insightsEngine.identifyRelationshipRisks('contact-1');

      expect(result.success).toBe(true);
      const risk = result.data!.find(r => r.risk === 'Declining engagement trend');
      expect(risk).toMatchObject({
        severity: 'medium',
        mitigation: 'Review recent interactions and address any issues'
      });
    });

    it('should handle errors gracefully', async () => {
      mockMetricsStore.getAnalysis = vi.fn().mockRejectedValue(new Error('Store error'));

      const result = await insightsEngine.identifyRelationshipRisks('contact-1');

      expect(result.success).toBe(false);
      expect(result.error).toBe('Failed to identify risks');
    });
  });

  describe('identifyGrowthOpportunities', () => {
    beforeEach(() => {
      mockDb.dbGet = vi.fn().mockImplementation((query: string) => {
        if (query.includes('SELECT * FROM contacts WHERE id = ?')) {
          return Promise.resolve(mockContact);
        }
        if (query.includes('SELECT COUNT(*) as count FROM relationships')) {
          return Promise.resolve({ count: 12 });
        }
        return Promise.resolve(null);
      });
    });

    it('should identify high email engagement opportunity', async () => {
      const highEmailStats = { ...mockStats, response_rate: 75, meeting_count: 1 };
      mockCommunicationStats.extractCommunicationStats = vi.fn().mockResolvedValue(highEmailStats);

      const result = await insightsEngine.identifyGrowthOpportunities('contact-1');

      expect(result.success).toBe(true);
      const opportunity = result.data!.find(o =>
        o.opportunity === 'High email engagement ready for deeper connection'
      );
      expect(opportunity).toMatchObject({
        potential: 'high',
        nextSteps: [
          'Propose a video call or in-person meeting',
          'Share more strategic or collaborative content',
          'Explore mutual business opportunities'
        ]
      });
    });

    it('should identify organizational partnership opportunity', async () => {
      const strongMeetingStats = { ...mockStats, meeting_count: 4 };
      mockCommunicationStats.extractCommunicationStats = vi.fn().mockResolvedValue(strongMeetingStats);

      const result = await insightsEngine.identifyGrowthOpportunities('contact-1');

      expect(result.success).toBe(true);
      const opportunity = result.data!.find(o =>
        o.opportunity === 'Strong relationship for organizational partnership'
      );
      expect(opportunity).toMatchObject({
        potential: 'high',
        nextSteps: [
          'Discuss potential partnership opportunities',
          'Request introductions to other team members',
          'Propose collaborative projects'
        ]
      });
    });

    it('should identify relationship upgrade opportunity', async () => {
      const moderateAnalysis = { ...mockAnalysis, relationship_label: 'Moderate' as const };
      mockMetricsStore.getAnalysis = vi.fn().mockResolvedValue({
        success: true,
        data: moderateAnalysis
      });

      const frequentStats = { ...mockStats, communication_frequency: 0.4 };
      mockCommunicationStats.extractCommunicationStats = vi.fn().mockResolvedValue(frequentStats);

      const result = await insightsEngine.identifyGrowthOpportunities('contact-1');

      expect(result.success).toBe(true);
      const opportunity = result.data!.find(o =>
        o.opportunity === 'Frequent interaction ready for relationship upgrade'
      );
      expect(opportunity).toMatchObject({
        potential: 'medium',
        nextSteps: [
          'Share more personal or strategic insights',
          'Invite to exclusive events or groups',
          'Offer assistance with their goals'
        ]
      });
    });

    it('should identify network expansion opportunity', async () => {
      const result = await insightsEngine.identifyGrowthOpportunities('contact-1');

      expect(result.success).toBe(true);
      const opportunity = result.data!.find(o =>
        o.opportunity === 'Well-connected contact for network expansion'
      );
      expect(opportunity).toMatchObject({
        potential: 'medium',
        nextSteps: [
          'Request strategic introductions',
          'Collaborate on networking events',
          'Exchange referrals'
        ]
      });
    });

    it('should handle errors gracefully', async () => {
      mockDb.dbGet = vi.fn().mockRejectedValue(new Error('Database error'));

      const result = await insightsEngine.identifyGrowthOpportunities('contact-1');

      expect(result.success).toBe(false);
      expect(result.error).toBe('Failed to identify opportunities');
    });
  });

  describe('suggestNextBestAction', () => {
    it('should suggest check-in for long period of no contact', async () => {
      const staleStats = { ...mockStats, last_contact_days_ago: 65 };
      mockCommunicationStats.extractCommunicationStats = vi.fn().mockResolvedValue(staleStats);

      const result = await insightsEngine.suggestNextBestAction('contact-1');

      expect(result.success).toBe(true);
      expect(result.data).toMatchObject({
        action: 'Send a personalized check-in message',
        reason: 'Re-engage after period of no contact',
        expectedOutcome: 'Reactivate dormant relationship'
      });
    });

    it('should suggest meeting for high email engagement', async () => {
      const emailOnlyStats = { ...mockStats, response_rate: 85, meeting_count: 0, last_contact_days_ago: 10 };
      mockCommunicationStats.extractCommunicationStats = vi.fn().mockResolvedValue(emailOnlyStats);

      const result = await insightsEngine.suggestNextBestAction('contact-1');

      expect(result.success).toBe(true);
      expect(result.data).toMatchObject({
        action: 'Propose a video call or coffee meeting',
        reason: 'High email engagement indicates readiness for deeper connection',
        expectedOutcome: 'Strengthen relationship through face-to-face interaction'
      });
    });

    it('should suggest value-add for strong relationships', async () => {
      const strongStats = { ...mockStats, last_contact_days_ago: 25 };
      mockCommunicationStats.extractCommunicationStats = vi.fn().mockResolvedValue(strongStats);

      const result = await insightsEngine.suggestNextBestAction('contact-1');

      expect(result.success).toBe(true);
      expect(result.data).toMatchObject({
        action: 'Share valuable content or opportunity',
        reason: 'Maintain strong relationship with value-add interaction',
        expectedOutcome: 'Reinforce relationship value and stay top-of-mind'
      });
    });

    it('should suggest recurring schedule for recent engagement', async () => {
      const recentStats = { ...mockStats, communication_frequency: 0.08, last_contact_days_ago: 10 };
      mockCommunicationStats.extractCommunicationStats = vi.fn().mockResolvedValue(recentStats);

      const result = await insightsEngine.suggestNextBestAction('contact-1');

      expect(result.success).toBe(true);
      expect(result.data).toMatchObject({
        action: 'Set up recurring touchpoint schedule',
        reason: 'Recent engagement needs consistent follow-through',
        expectedOutcome: 'Build momentum and establish regular cadence'
      });
    });

    it('should suggest collaboration for well-established relationships', async () => {
      const establishedStats = { ...mockStats, meeting_count: 6, last_contact_days_ago: 20 };
      mockCommunicationStats.extractCommunicationStats = vi.fn().mockResolvedValue(establishedStats);

      const result = await insightsEngine.suggestNextBestAction('contact-1');

      expect(result.success).toBe(true);
      expect(result.data).toMatchObject({
        action: 'Explore collaboration or partnership opportunity',
        reason: 'Strong foundation ready for business development',
        expectedOutcome: 'Convert relationship into tangible value'
      });
    });

    it('should default to follow-up email', async () => {
      const neutralStats = { ...mockStats, last_contact_days_ago: 15, response_rate: 50, meeting_count: 2 };
      mockCommunicationStats.extractCommunicationStats = vi.fn().mockResolvedValue(neutralStats);
      mockMetricsStore.getAnalysis = vi.fn().mockResolvedValue({
        success: true,
        data: { ...mockAnalysis, relationship_label: 'Moderate' }
      });

      const result = await insightsEngine.suggestNextBestAction('contact-1');

      expect(result.success).toBe(true);
      expect(result.data).toMatchObject({
        action: 'Send a follow-up email',
        reason: 'Maintain regular contact',
        expectedOutcome: 'Keep relationship active'
      });
    });

    it('should handle errors gracefully', async () => {
      mockMetricsStore.getAnalysis = vi.fn().mockRejectedValue(new Error('Store error'));

      const result = await insightsEngine.suggestNextBestAction('contact-1');

      expect(result.success).toBe(false);
      expect(result.error).toBe('Failed to suggest action');
    });
  });
});