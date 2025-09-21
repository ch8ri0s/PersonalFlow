import { BaseService } from '../BaseService';
import { DatabaseService } from '../../types/services';
import { ServiceResult } from '../../types/services';
import { logger } from '../../utils/logger';
import { ICommunicationStatsCalculator } from './interfaces/ICommunicationStatsCalculator';
import {
  CommunicationStats,
  FrequencyOptions,
  FrequencyData,
  TimelineOptions,
  TimelineData,
  ContactHistoryBlock
} from './types';

export class CommunicationStatsCalculator extends BaseService implements ICommunicationStatsCalculator {
  constructor(db: DatabaseService) {
    super('CommunicationStatsCalculator', db);
  }

  protected async initializeService(): Promise<void> {
    logger.info('CommunicationStatsCalculator initialized');
  }

  async extractCommunicationStats(contactId: string): Promise<CommunicationStats> {
    try {
      const interactions = await this.db!.dbAll(
        'SELECT * FROM interactions WHERE contact_id = ? ORDER BY occurred_at DESC',
        [contactId]
      ) as any[];

      if (!interactions || interactions.length === 0) {
        return {
          email_threads: 0,
          replies_sent: 0,
          replies_received: 0,
          meeting_count: 0,
          communication_frequency: 0,
          last_contact_days_ago: 999,
          response_rate: 0
        };
      }

      let emailThreads = 0;
      let repliesSent = 0;
      let repliesReceived = 0;
      let meetingCount = 0;
      let lastContactTime: number | null = null;

      for (const interaction of interactions) {
        const metadata = interaction.metadata ? JSON.parse(interaction.metadata) : {};

        switch (interaction.type) {
          case 'email_sent':
            emailThreads++;
            if (metadata.subject) {
              repliesSent++;
            }
            break;
          case 'email_received':
            emailThreads++;
            if (metadata.subject) {
              repliesReceived++;
            }
            break;
          case 'meeting':
          case 'video_call':
            meetingCount++;
            break;
        }

        if (!lastContactTime || interaction.occurred_at > lastContactTime) {
          lastContactTime = interaction.occurred_at;
        }
      }

      const now = Date.now();
      const lastContactDaysAgo = lastContactTime
        ? Math.floor((now - lastContactTime * 1000) / (1000 * 60 * 60 * 24))
        : 999;

      const communicationFrequency = interactions.length > 1
        ? interactions.length / Math.max(1, lastContactDaysAgo)
        : 0;

      const responseRate = emailThreads > 0
        ? (repliesReceived / emailThreads) * 100
        : 0;

      const avgResponseTime = await this.calculateAverageResponseTime(contactId);

      return {
        email_threads: emailThreads,
        replies_sent: repliesSent,
        replies_received: repliesReceived,
        meeting_count: meetingCount,
        avg_response_time: avgResponseTime,
        communication_frequency: communicationFrequency,
        last_contact_days_ago: lastContactDaysAgo,
        response_rate: responseRate
      };
    } catch (error) {
      logger.error('Error extracting communication stats:', { error: String(error) });
      return {
        email_threads: 0,
        replies_sent: 0,
        replies_received: 0,
        meeting_count: 0,
        communication_frequency: 0,
        last_contact_days_ago: 999,
        response_rate: 0
      };
    }
  }

  async getInteractionFrequency(options?: FrequencyOptions): Promise<ServiceResult<FrequencyData>> {
    try {
      const {
        startDate,
        endDate,
        groupBy = 'month',
        topContacts
      } = options || {};

      let query = 'SELECT * FROM interactions WHERE 1=1';
      const params: any[] = [];

      if (startDate) {
        query += ' AND occurred_at >= ?';
        params.push(new Date(startDate).getTime() / 1000);
      }

      if (endDate) {
        query += ' AND occurred_at <= ?';
        params.push(new Date(endDate).getTime() / 1000);
      }

      query += ' ORDER BY occurred_at DESC';

      const interactions = await this.db!.dbAll(query, params) as any[];
      const frequency: Record<string, number> = {};

      if (groupBy === 'type') {
        for (const interaction of interactions) {
          const type = interaction.type;
          frequency[type] = (frequency[type] || 0) + 1;
        }
      } else if (groupBy === 'contact' && topContacts) {
        const contactCounts: Record<string, number> = {};
        for (const interaction of interactions) {
          contactCounts[interaction.contact_id] = (contactCounts[interaction.contact_id] || 0) + 1;
        }

        const topContactIds = Object.entries(contactCounts)
          .sort(([, a], [, b]) => b - a)
          .slice(0, topContacts)
          .map(([id]) => id);

        for (const contactId of topContactIds) {
          const contact = await this.db!.dbGet(
            'SELECT first_name, last_name FROM contacts WHERE id = ?',
            [contactId]
          ) as any;
          const name = contact ? `${contact.first_name} ${contact.last_name}` : contactId;
          frequency[name] = contactCounts[contactId];
        }
      } else {
        // Group by time period
        for (const interaction of interactions) {
          const date = new Date(interaction.occurred_at * 1000);
          let key: string;

          switch (groupBy) {
            case 'day':
              key = date.toISOString().split('T')[0];
              break;
            case 'week':
              const weekStart = new Date(date);
              weekStart.setDate(date.getDate() - date.getDay());
              key = weekStart.toISOString().split('T')[0];
              break;
            case 'month':
            default:
              key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
              break;
          }

          frequency[key] = (frequency[key] || 0) + 1;
        }
      }

      // Calculate trend if time-based grouping
      let trend;
      if (groupBy !== 'type' && groupBy !== 'contact') {
        const olderInteractions = await this.db!.dbGet(
          'SELECT COUNT(*) as count FROM interactions WHERE occurred_at < ?',
          [startDate ? new Date(startDate).getTime() / 1000 : Date.now() / 1000 - 30 * 24 * 3600]
        ) as any;

        const current = interactions.length;
        const previous = olderInteractions?.count || 0;
        const changePercent = previous > 0 ? ((current - previous) / previous) * 100 : 0;

        trend = { current, previous, changePercent };
      }

      return {
        success: true,
        data: {
          totalInteractions: interactions.length,
          frequency,
          trend
        }
      };
    } catch (error) {
      logger.error('Error getting interaction frequency:', { error: String(error) });
      return { success: false, error: 'Failed to get interaction frequency' };
    }
  }

  async getInteractionTimeline(
    contactId: string,
    options?: TimelineOptions
  ): Promise<ServiceResult<TimelineData[]>> {
    try {
      const {
        startDate,
        endDate,
        interactionTypes,
        groupByDate = true
      } = options || {};

      let query = 'SELECT * FROM interactions WHERE contact_id = ?';
      const params: any[] = [contactId];

      if (startDate) {
        query += ' AND occurred_at >= ?';
        params.push(new Date(startDate).getTime() / 1000);
      }

      if (endDate) {
        query += ' AND occurred_at <= ?';
        params.push(new Date(endDate).getTime() / 1000);
      }

      if (interactionTypes?.length) {
        query += ` AND type IN (${interactionTypes.map(() => '?').join(',')})`;
        params.push(...interactionTypes);
      }

      query += ' ORDER BY occurred_at DESC';

      const interactions = await this.db!.dbAll(query, params) as any[];

      if (!groupByDate) {
        return {
          success: true,
          data: interactions.map(i => ({
            date: new Date(i.occurred_at * 1000).toISOString(),
            interactions: [{
              id: i.id,
              type: i.type,
              metadata: JSON.parse(i.metadata || '{}'),
              occurred_at: i.occurred_at
            }]
          }))
        };
      }

      const timelineMap = new Map<string, any[]>();
      for (const interaction of interactions) {
        const date = new Date(interaction.occurred_at * 1000).toISOString().split('T')[0];

        if (!timelineMap.has(date)) {
          timelineMap.set(date, []);
        }

        timelineMap.get(date)!.push({
          id: interaction.id,
          type: interaction.type,
          metadata: JSON.parse(interaction.metadata || '{}'),
          occurred_at: interaction.occurred_at
        });
      }

      const timeline: TimelineData[] = Array.from(timelineMap.entries()).map(([date, interactions]) => ({
        date,
        interactions
      }));

      return { success: true, data: timeline };
    } catch (error) {
      logger.error('Error getting interaction timeline:', { error: String(error) });
      return { success: false, error: 'Failed to get interaction timeline' };
    }
  }

  async getContactHistory(contactId: string): Promise<ContactHistoryBlock[]> {
    try {
      const interactions = await this.db!.dbAll(
        'SELECT type, occurred_at, metadata FROM interactions WHERE contact_id = ? ORDER BY occurred_at DESC LIMIT 50',
        [contactId]
      ) as any[];

      return interactions.map(interaction => ({
        type: interaction.type,
        occurred_at: interaction.occurred_at,
        metadata: interaction.metadata || '{}'
      }));
    } catch (error) {
      logger.error('Error getting contact history:', { error: String(error) });
      return [];
    }
  }

  async calculateAverageResponseTime(contactId: string): Promise<number | undefined> {
    try {
      const emailInteractions = await this.db!.dbAll(
        `SELECT * FROM interactions
         WHERE contact_id = ? AND type IN ('email_sent', 'email_received')
         ORDER BY occurred_at ASC`,
        [contactId]
      ) as any[];

      if (emailInteractions.length < 2) {
        return undefined;
      }

      const responseTimes: number[] = [];
      for (let i = 1; i < emailInteractions.length; i++) {
        const prev = emailInteractions[i - 1];
        const curr = emailInteractions[i];

        if (prev.type !== curr.type) {
          const responseTime = (curr.occurred_at - prev.occurred_at) / 3600; // in hours
          if (responseTime < 168) { // Only consider responses within a week
            responseTimes.push(responseTime);
          }
        }
      }

      if (responseTimes.length === 0) {
        return undefined;
      }

      return responseTimes.reduce((a, b) => a + b, 0) / responseTimes.length;
    } catch (error) {
      logger.error('Error calculating average response time:', { error: String(error) });
      return undefined;
    }
  }

  async calculateCommunicationFrequency(contactId: string, periodDays: number = 90): Promise<number> {
    try {
      const cutoffTime = Math.floor(Date.now() / 1000) - periodDays * 24 * 3600;
      const result = await this.db!.dbGet(
        `SELECT COUNT(*) as count FROM interactions
         WHERE contact_id = ? AND occurred_at >= ?`,
        [contactId, cutoffTime]
      ) as any;

      return result?.count ? result.count / periodDays : 0;
    } catch (error) {
      logger.error('Error calculating communication frequency:', { error: String(error) });
      return 0;
    }
  }

  async getLastContactDaysAgo(contactId: string): Promise<number> {
    try {
      const lastInteraction = await this.db!.dbGet(
        'SELECT MAX(occurred_at) as last_contact FROM interactions WHERE contact_id = ?',
        [contactId]
      ) as any;

      if (!lastInteraction?.last_contact) {
        return 999;
      }

      const now = Math.floor(Date.now() / 1000);
      return Math.floor((now - lastInteraction.last_contact) / (24 * 3600));
    } catch (error) {
      logger.error('Error getting last contact days ago:', { error: String(error) });
      return 999;
    }
  }
}