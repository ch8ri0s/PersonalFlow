import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import { CommunicationStatsCalculator } from '../../../../src/services/relationship/CommunicationStatsCalculator';
import { DatabaseService } from '../../../../src/types/services';
import {
  CommunicationStats,
  ContactHistoryBlock
} from '../../../../src/services/relationship/types';

describe('CommunicationStatsCalculator', () => {
  let calculator: CommunicationStatsCalculator;
  let mockDb: Partial<DatabaseService>;

  beforeEach(() => {
    mockDb = {
      isConnected: vi.fn().mockReturnValue(true),
      initialize: vi.fn().mockResolvedValue(undefined),
      dbGet: vi.fn(),
      dbAll: vi.fn(),
      checkConnection: vi.fn().mockResolvedValue({ success: true })
    };

    calculator = new CommunicationStatsCalculator(mockDb as DatabaseService);
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe('extractCommunicationStats', () => {
    it('should extract comprehensive communication statistics', async () => {
      const mockInteractions = [
        {
          id: '1',
          type: 'email_sent',
          occurred_at: Math.floor(Date.now() / 1000) - 86400, // 1 day ago
          metadata: '{"subject": "Test email"}'
        },
        {
          id: '2',
          type: 'email_received',
          occurred_at: Math.floor(Date.now() / 1000) - 172800, // 2 days ago
          metadata: '{"subject": "Re: Test email"}'
        },
        {
          id: '3',
          type: 'meeting',
          occurred_at: Math.floor(Date.now() / 1000) - 259200, // 3 days ago
          metadata: '{"duration": 60}'
        },
        {
          id: '4',
          type: 'video_call',
          occurred_at: Math.floor(Date.now() / 1000) - 345600, // 4 days ago
          metadata: '{}'
        }
      ];

      mockDb.dbAll = vi.fn().mockResolvedValue(mockInteractions);

      const stats = await calculator.extractCommunicationStats('contact-1');

      expect(stats).toMatchObject({
        email_threads: 2,
        replies_sent: 1,
        replies_received: 1,
        meeting_count: 2,
        last_contact_days_ago: 1,
        response_rate: expect.any(Number),
        communication_frequency: expect.any(Number)
      });
      expect(stats.communication_frequency).toBeGreaterThan(0);
    });

    it('should handle no interactions', async () => {
      mockDb.dbAll = vi.fn().mockResolvedValue([]);

      const stats = await calculator.extractCommunicationStats('contact-1');

      expect(stats).toMatchObject({
        email_threads: 0,
        replies_sent: 0,
        replies_received: 0,
        meeting_count: 0,
        communication_frequency: 0,
        last_contact_days_ago: 999,
        response_rate: 0
      });
    });

    it('should handle database errors gracefully', async () => {
      mockDb.dbAll = vi.fn().mockRejectedValue(new Error('DB error'));

      const stats = await calculator.extractCommunicationStats('contact-1');

      expect(stats).toMatchObject({
        email_threads: 0,
        replies_sent: 0,
        replies_received: 0,
        meeting_count: 0,
        communication_frequency: 0,
        last_contact_days_ago: 999,
        response_rate: 0
      });
    });
  });

  describe('getInteractionFrequency', () => {
    it('should calculate frequency by month', async () => {
      const mockInteractions = [
        { id: '1', type: 'email', occurred_at: new Date('2024-01-15').getTime() / 1000 },
        { id: '2', type: 'meeting', occurred_at: new Date('2024-01-20').getTime() / 1000 },
        { id: '3', type: 'email', occurred_at: new Date('2024-02-10').getTime() / 1000 }
      ];

      mockDb.dbAll = vi.fn().mockResolvedValue(mockInteractions);
      mockDb.dbGet = vi.fn().mockResolvedValue({ count: 5 });

      const result = await calculator.getInteractionFrequency({ groupBy: 'month' });

      expect(result.success).toBe(true);
      expect(result.data?.frequency).toHaveProperty('2024-01', 2);
      expect(result.data?.frequency).toHaveProperty('2024-02', 1);
      expect(result.data?.totalInteractions).toBe(3);
    });

    it('should calculate frequency by type', async () => {
      const mockInteractions = [
        { id: '1', type: 'email', occurred_at: Date.now() / 1000 },
        { id: '2', type: 'email', occurred_at: Date.now() / 1000 },
        { id: '3', type: 'meeting', occurred_at: Date.now() / 1000 },
        { id: '4', type: 'call', occurred_at: Date.now() / 1000 }
      ];

      mockDb.dbAll = vi.fn().mockResolvedValue(mockInteractions);

      const result = await calculator.getInteractionFrequency({ groupBy: 'type' });

      expect(result.success).toBe(true);
      expect(result.data?.frequency).toEqual({
        email: 2,
        meeting: 1,
        call: 1
      });
    });

    it('should handle date range filters', async () => {
      const startDate = '2024-01-01';
      const endDate = '2024-01-31';

      mockDb.dbAll = vi.fn().mockResolvedValue([]);

      const result = await calculator.getInteractionFrequency({
        startDate,
        endDate
      });

      expect(mockDb.dbAll).toHaveBeenCalledWith(
        expect.stringContaining('occurred_at >= ?'),
        expect.arrayContaining([
          new Date(startDate).getTime() / 1000,
          new Date(endDate).getTime() / 1000
        ])
      );
    });

    it('should get top contacts when requested', async () => {
      const mockInteractions = [
        { id: '1', contact_id: 'contact-1', type: 'email' },
        { id: '2', contact_id: 'contact-1', type: 'meeting' },
        { id: '3', contact_id: 'contact-2', type: 'email' },
        { id: '4', contact_id: 'contact-1', type: 'call' }
      ];

      mockDb.dbAll = vi.fn().mockResolvedValue(mockInteractions);
      mockDb.dbGet = vi.fn()
        .mockResolvedValueOnce({  // First call for contact-1
          first_name: 'John',
          last_name: 'Doe'
        })
        .mockResolvedValueOnce({  // Second call for contact-2
          first_name: 'Jane',
          last_name: 'Smith'
        });

      const result = await calculator.getInteractionFrequency({
        groupBy: 'contact',
        topContacts: 2
      });

      expect(result.success).toBe(true);
      expect(result.data?.frequency).toHaveProperty('John Doe', 3);
      expect(result.data?.frequency).toHaveProperty('Jane Smith', 1);
    });
  });

  describe('getInteractionTimeline', () => {
    it('should generate timeline grouped by date', async () => {
      const mockInteractions = [
        {
          id: '1',
          type: 'email',
          occurred_at: new Date('2024-01-15').getTime() / 1000,
          metadata: '{"subject": "Test"}'
        },
        {
          id: '2',
          type: 'meeting',
          occurred_at: new Date('2024-01-15').getTime() / 1000,
          metadata: '{}'
        },
        {
          id: '3',
          type: 'call',
          occurred_at: new Date('2024-01-16').getTime() / 1000,
          metadata: '{}'
        }
      ];

      mockDb.dbAll = vi.fn().mockResolvedValue(mockInteractions);

      const result = await calculator.getInteractionTimeline('contact-1');

      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(2);
      expect(result.data?.[0]).toMatchObject({
        date: '2024-01-15',
        interactions: expect.arrayContaining([
          expect.objectContaining({ type: 'email' }),
          expect.objectContaining({ type: 'meeting' })
        ])
      });
    });

    it('should filter by interaction types', async () => {
      mockDb.dbAll = vi.fn().mockResolvedValue([]);

      const result = await calculator.getInteractionTimeline('contact-1', {
        interactionTypes: ['email', 'meeting']
      });

      expect(mockDb.dbAll).toHaveBeenCalledWith(
        expect.stringContaining('type IN (?,?)'),
        expect.arrayContaining(['contact-1', 'email', 'meeting'])
      );
    });

    it('should handle ungrouped timeline', async () => {
      const mockInteractions = [
        {
          id: '1',
          type: 'email',
          occurred_at: new Date('2024-01-15T10:00:00').getTime() / 1000,
          metadata: '{}'
        },
        {
          id: '2',
          type: 'meeting',
          occurred_at: new Date('2024-01-15T14:00:00').getTime() / 1000,
          metadata: '{}'
        }
      ];

      mockDb.dbAll = vi.fn().mockResolvedValue(mockInteractions);

      const result = await calculator.getInteractionTimeline('contact-1', {
        groupByDate: false
      });

      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(2);
      expect(result.data?.[0].interactions).toHaveLength(1);
    });
  });

  describe('getContactHistory', () => {
    it('should retrieve contact history blocks', async () => {
      const mockHistory = [
        {
          type: 'email_sent',
          occurred_at: Date.now() / 1000,
          metadata: '{"subject": "Test"}'
        },
        {
          type: 'meeting',
          occurred_at: Date.now() / 1000 - 86400,
          metadata: '{"duration": 60}'
        }
      ];

      mockDb.dbAll = vi.fn().mockResolvedValue(mockHistory);

      const history = await calculator.getContactHistory('contact-1');

      expect(history).toHaveLength(2);
      expect(history[0]).toMatchObject({
        type: 'email_sent',
        occurred_at: expect.any(Number),
        metadata: '{"subject": "Test"}'
      });
    });

    it('should handle empty history', async () => {
      mockDb.dbAll = vi.fn().mockResolvedValue([]);

      const history = await calculator.getContactHistory('contact-1');

      expect(history).toEqual([]);
    });
  });

  describe('calculateAverageResponseTime', () => {
    it('should calculate average email response time', async () => {
      const mockEmails = [
        { id: '1', type: 'email_sent', occurred_at: 1000 },
        { id: '2', type: 'email_received', occurred_at: 3600 }, // 1 hour later
        { id: '3', type: 'email_sent', occurred_at: 7200 },
        { id: '4', type: 'email_received', occurred_at: 10800 } // 1 hour later
      ];

      mockDb.dbAll = vi.fn().mockResolvedValue(mockEmails);

      const avgTime = await calculator.calculateAverageResponseTime('contact-1');

      expect(avgTime).toBeCloseTo(0.9074, 3); // Average of response times in hours
    });

    it('should exclude responses over a week', async () => {
      const mockEmails = [
        { id: '1', type: 'email_sent', occurred_at: 1000 },
        { id: '2', type: 'email_received', occurred_at: 1000 + 8 * 24 * 3600 }, // 8 days later (excluded)
        { id: '3', type: 'email_sent', occurred_at: 1000 + 9 * 24 * 3600 },
        { id: '4', type: 'email_received', occurred_at: 1000 + 9 * 24 * 3600 + 3600 } // 1 hour later
      ];

      mockDb.dbAll = vi.fn().mockResolvedValue(mockEmails);

      const avgTime = await calculator.calculateAverageResponseTime('contact-1');

      // Average of: (24 hours from email 2->3) and (1 hour from email 3->4) = 12.5 hours
      expect(avgTime).toBe(12.5);
    });

    it('should return undefined for insufficient data', async () => {
      mockDb.dbAll = vi.fn().mockResolvedValue([
        { id: '1', type: 'email_sent', occurred_at: 1000 }
      ]);

      const avgTime = await calculator.calculateAverageResponseTime('contact-1');

      expect(avgTime).toBeUndefined();
    });
  });

  describe('calculateCommunicationFrequency', () => {
    it('should calculate frequency over period', async () => {
      mockDb.dbGet = vi.fn().mockResolvedValue({ count: 30 });

      const frequency = await calculator.calculateCommunicationFrequency('contact-1', 90);

      expect(frequency).toBeCloseTo(30 / 90, 2);
    });

    it('should handle zero interactions', async () => {
      mockDb.dbGet = vi.fn().mockResolvedValue({ count: 0 });

      const frequency = await calculator.calculateCommunicationFrequency('contact-1', 90);

      expect(frequency).toBe(0);
    });

    it('should handle null result', async () => {
      mockDb.dbGet = vi.fn().mockResolvedValue(null);

      const frequency = await calculator.calculateCommunicationFrequency('contact-1', 90);

      expect(frequency).toBe(0);
    });
  });

  describe('getLastContactDaysAgo', () => {
    it('should calculate days since last contact', async () => {
      const threeDaysAgo = Math.floor(Date.now() / 1000) - 3 * 24 * 3600;
      mockDb.dbGet = vi.fn().mockResolvedValue({ last_contact: threeDaysAgo });

      const days = await calculator.getLastContactDaysAgo('contact-1');

      expect(days).toBe(3);
    });

    it('should return 999 for no contact history', async () => {
      mockDb.dbGet = vi.fn().mockResolvedValue({ last_contact: null });

      const days = await calculator.getLastContactDaysAgo('contact-1');

      expect(days).toBe(999);
    });

    it('should handle database errors', async () => {
      mockDb.dbGet = vi.fn().mockRejectedValue(new Error('DB error'));

      const days = await calculator.getLastContactDaysAgo('contact-1');

      expect(days).toBe(999);
    });
  });
});