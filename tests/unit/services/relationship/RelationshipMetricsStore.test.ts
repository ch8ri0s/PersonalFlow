import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import { RelationshipMetricsStore } from '../../../../src/services/relationship/RelationshipMetricsStore';
import { DatabaseService } from '../../../../src/types/services';
import {
  RelationshipAnalysis,
  DashboardData,
  InteractionData
} from '../../../../src/services/relationship/types';

describe('RelationshipMetricsStore', () => {
  let store: RelationshipMetricsStore;
  let mockDb: Partial<DatabaseService>;

  beforeEach(() => {
    mockDb = {
      isConnected: vi.fn().mockReturnValue(true),
      initialize: vi.fn().mockResolvedValue(undefined),
      dbRun: vi.fn().mockResolvedValue(undefined),
      dbGet: vi.fn(),
      dbAll: vi.fn(),
      checkConnection: vi.fn().mockResolvedValue({ success: true })
    };

    store = new RelationshipMetricsStore(mockDb as DatabaseService);
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe('storeAnalysis', () => {
    it('should store analysis successfully', async () => {
      const analysis: RelationshipAnalysis = {
        id: 'test-id',
        contact_id: 'contact-1',
        relationship_score: 0.75,
        relationship_label: 'Strong',
        last_contacted: '2024-01-15',
        next_action: 'Follow up',
        analysis_date: '2024-01-20',
        communication_stats: {
          email_threads: 10,
          replies_sent: 5,
          replies_received: 7,
          meeting_count: 3,
          avg_response_time: 24,
          communication_frequency: 0.5,
          last_contact_days_ago: 5,
          response_rate: 70
        },
        insights: {
          strongest_indicator: 'High meeting frequency',
          concerns: [],
          opportunities: ['Partnership potential'],
          relationship_trend: 'improving',
          engagement_level: 'high'
        },
        llm_confidence: 0.9,
        created_at: Date.now(),
        updated_at: Date.now()
      };

      const result = await store.storeAnalysis(analysis);

      expect(result.success).toBe(true);
      expect(mockDb.dbRun).toHaveBeenCalledWith(
        expect.stringContaining('INSERT OR REPLACE INTO relationship_analyses'),
        expect.arrayContaining([
          analysis.id,
          analysis.contact_id,
          analysis.relationship_score
        ])
      );
    });

    it('should handle storage errors', async () => {
      mockDb.dbRun = vi.fn().mockRejectedValue(new Error('DB error'));

      const analysis = {
        id: 'test-id',
        contact_id: 'contact-1',
        relationship_score: 0.5
      } as RelationshipAnalysis;

      const result = await store.storeAnalysis(analysis);

      expect(result.success).toBe(false);
      expect(result.error).toBe('Failed to store analysis');
    });
  });

  describe('getAnalysis', () => {
    it('should retrieve analysis for contact', async () => {
      const mockAnalysis = {
        id: 'test-id',
        contact_id: 'contact-1',
        relationship_score: 0.75,
        relationship_label: 'Strong',
        communication_stats: '{"email_threads":10}',
        insights: '{"strongest_indicator":"test"}',
        created_at: Date.now(),
        updated_at: Date.now()
      };

      mockDb.dbGet = vi.fn().mockResolvedValue(mockAnalysis);

      const result = await store.getAnalysis('contact-1');

      expect(result.success).toBe(true);
      expect(result.data).toMatchObject({
        id: 'test-id',
        contact_id: 'contact-1',
        relationship_score: 0.75
      });
      expect(result.data?.communication_stats).toEqual({ email_threads: 10 });
    });

    it('should return null when no analysis found', async () => {
      mockDb.dbGet = vi.fn().mockResolvedValue(null);

      const result = await store.getAnalysis('contact-999');

      expect(result.success).toBe(true);
      expect(result.data).toBeNull();
    });

    it('should handle retrieval errors', async () => {
      mockDb.dbGet = vi.fn().mockRejectedValue(new Error('DB error'));

      const result = await store.getAnalysis('contact-1');

      expect(result.success).toBe(false);
      expect(result.error).toBe('Failed to get analysis');
    });
  });

  describe('getAllAnalyses', () => {
    it('should retrieve all analyses with limit', async () => {
      const mockAnalyses = [
        {
          id: 'test-1',
          contact_id: 'contact-1',
          relationship_score: 0.75,
          communication_stats: '{}',
          insights: '{}'
        },
        {
          id: 'test-2',
          contact_id: 'contact-2',
          relationship_score: 0.5,
          communication_stats: '{}',
          insights: '{}'
        }
      ];

      mockDb.dbAll = vi.fn().mockResolvedValue(mockAnalyses);

      const result = await store.getAllAnalyses(50);

      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(2);
      expect(mockDb.dbAll).toHaveBeenCalledWith(
        expect.stringContaining('LIMIT ?'),
        [50]
      );
    });
  });

  describe('getDashboard', () => {
    it('should return dashboard data', async () => {
      const mockCounts = {
        total: 100,
        strong: 30,
        moderate: 40,
        weak: 20,
        inactive: 10
      };

      const mockRecentAnalyses = [
        {
          id: 'test-1',
          contact_id: 'contact-1',
          relationship_score: 0.8,
          relationship_label: 'Strong',
          communication_stats: '{}',
          insights: '{}'
        }
      ];

      const mockActionItems = [
        {
          contactId: 'contact-1',
          contactName: 'John Doe',
          action: 'Follow up',
          score: 0.8
        }
      ];

      mockDb.dbGet = vi.fn().mockResolvedValue(mockCounts);
      mockDb.dbAll = vi.fn()
        .mockResolvedValueOnce(mockRecentAnalyses)
        .mockResolvedValueOnce(mockActionItems);

      const result = await store.getDashboard();

      expect(result.success).toBe(true);
      expect(result.data).toMatchObject({
        totalAnalyzed: 100,
        strongRelationships: 30,
        moderateRelationships: 40,
        weakRelationships: 20,
        inactiveRelationships: 10
      });
      expect(result.data?.recentAnalyses).toHaveLength(1);
      expect(result.data?.topActionItems).toHaveLength(1);
    });
  });

  describe('getDashboardMetrics', () => {
    it('should return comprehensive dashboard metrics', async () => {
      mockDb.dbGet = vi.fn()
        .mockResolvedValueOnce({ count: 500 }) // total contacts
        .mockResolvedValueOnce({ count: 350 }) // analyzed contacts
        .mockResolvedValueOnce({ avg: 0.65 }) // avg score
        .mockResolvedValueOnce({ count: 200 }) // active relationships
        .mockResolvedValueOnce({ count: 50 }); // weekly analyses

      mockDb.dbAll = vi.fn()
        .mockResolvedValueOnce([
          { label: 'Strong', count: 100 },
          { label: 'Moderate', count: 150 }
        ]) // distribution by label
        .mockResolvedValueOnce([
          { range: '0.8-1.0', count: 100 },
          { range: '0.6-0.8', count: 150 }
        ]) // score ranges
        .mockResolvedValueOnce([]); // stale relationships

      const result = await store.getDashboardMetrics();

      expect(result.success).toBe(true);
      expect(result.data?.summary).toMatchObject({
        totalContacts: 500,
        analyzedContacts: 350,
        averageRelationshipScore: 0.65,
        activeRelationships: 200
      });
      expect(result.data?.distribution.byLabel).toHaveProperty('Strong', 100);
      expect(result.data?.trends.weeklyAnalyses).toBe(50);
    });
  });

  describe('getNetworkHealthMetrics', () => {
    it('should calculate network health metrics', async () => {
      mockDb.dbGet = vi.fn()
        .mockResolvedValueOnce({ count: 100 }) // total nodes
        .mockResolvedValueOnce({ count: 450 }) // total edges
        .mockResolvedValueOnce({ count: 5 }); // isolated contacts

      mockDb.dbAll = vi.fn()
        .mockResolvedValue([
          { id: 'contact-1', first_name: 'John', last_name: 'Doe', connections: 25 },
          { id: 'contact-2', first_name: 'Jane', last_name: 'Smith', connections: 20 }
        ]);

      const result = await store.getNetworkHealthMetrics();

      expect(result.success).toBe(true);
      expect(result.data).toMatchObject({
        density: expect.any(Number),
        isolated: 5,
        hubs: expect.arrayContaining([
          expect.objectContaining({
            contactId: 'contact-1',
            name: 'John Doe',
            connections: 25
          })
        ])
      });
    });
  });

  describe('updateRelationshipMetadata', () => {
    it('should update metadata successfully', async () => {
      const existing = {
        id: 'rel-1',
        raw_analysis_data: '{"existing": "data"}'
      };

      mockDb.dbGet = vi.fn().mockResolvedValue(existing);
      mockDb.dbRun = vi.fn().mockResolvedValue(undefined);

      const newMetadata = { new: 'data', updated: true };
      const result = await store.updateRelationshipMetadata('rel-1', newMetadata);

      expect(result.success).toBe(true);
      expect(result.data).toEqual({
        existing: 'data',
        new: 'data',
        updated: true
      });
    });

    it('should handle non-existent relationship', async () => {
      mockDb.dbGet = vi.fn().mockResolvedValue(null);

      const result = await store.updateRelationshipMetadata('rel-999', {});

      expect(result.success).toBe(false);
      expect(result.error).toBe('Relationship analysis not found');
    });
  });

  describe('recordInteraction', () => {
    it('should record interaction for single contact', async () => {
      const interactionData: InteractionData = {
        type: 'email_sent',
        fromContactId: 'contact-1',
        toContactId: 'contact-1',
        occurredAt: Date.now(),
        metadata: { subject: 'Test email' }
      };

      const result = await store.recordInteraction(interactionData);

      expect(result.success).toBe(true);
      expect(result.data).toHaveProperty('id');
      expect(mockDb.dbRun).toHaveBeenCalledTimes(1);
    });

    it('should record interaction between two contacts', async () => {
      const interactionData: InteractionData = {
        type: 'meeting',
        fromContactId: 'contact-1',
        toContactId: 'contact-2',
        occurredAt: Date.now(),
        metadata: { duration: 60 }
      };

      const result = await store.recordInteraction(interactionData);

      expect(result.success).toBe(true);
      expect(mockDb.dbRun).toHaveBeenCalledTimes(2); // Once for each contact
    });

    it('should handle recording errors', async () => {
      mockDb.dbRun = vi.fn().mockRejectedValue(new Error('DB error'));

      const result = await store.recordInteraction({
        type: 'email',
        fromContactId: 'contact-1',
        toContactId: 'contact-1',
        occurredAt: Date.now()
      });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Failed to record interaction');
    });
  });

  describe('getInteractionsByContact', () => {
    it('should retrieve interactions for contact', async () => {
      const mockInteractions = [
        { id: 'int-1', type: 'email', occurred_at: Date.now() },
        { id: 'int-2', type: 'meeting', occurred_at: Date.now() - 86400000 }
      ];

      mockDb.dbAll = vi.fn().mockResolvedValue(mockInteractions);

      const result = await store.getInteractionsByContact('contact-1', 50);

      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(2);
      expect(mockDb.dbAll).toHaveBeenCalledWith(
        expect.stringContaining('WHERE contact_id = ?'),
        ['contact-1', 50]
      );
    });
  });

  describe('deleteAnalysis', () => {
    it('should delete analysis successfully', async () => {
      const result = await store.deleteAnalysis('analysis-1');

      expect(result.success).toBe(true);
      expect(mockDb.dbRun).toHaveBeenCalledWith(
        'DELETE FROM relationship_analyses WHERE id = ?',
        ['analysis-1']
      );
    });

    it('should handle deletion errors', async () => {
      mockDb.dbRun = vi.fn().mockRejectedValue(new Error('DB error'));

      const result = await store.deleteAnalysis('analysis-1');

      expect(result.success).toBe(false);
      expect(result.error).toBe('Failed to delete analysis');
    });
  });
});