import { BaseService } from '../BaseService';
import { DatabaseService, ServiceResult } from '../../types/services';
import { Contact } from '../../types/database';
import { v4 as uuidv4 } from 'uuid';
import { logger } from '../../utils/logger';
import { IRelationshipInsightsEngine } from './interfaces/IRelationshipInsightsEngine';
import { IRelationshipMetricsStore } from './interfaces/IRelationshipMetricsStore';
import { ICommunicationStatsCalculator } from './interfaces/ICommunicationStatsCalculator';
import {
  RecommendationOptions,
  Recommendation,
  SuggestionOptions,
  EngagementSuggestion,
  ActionableInsight
} from './types';

interface ServiceDependencies {
  metricsStore: IRelationshipMetricsStore;
  communicationStats: ICommunicationStatsCalculator;
}

export class RelationshipInsightsEngine extends BaseService implements IRelationshipInsightsEngine {
  private metricsStore: IRelationshipMetricsStore;
  private communicationStats: ICommunicationStatsCalculator;

  constructor(
    db: DatabaseService,
    dependencies: ServiceDependencies
  ) {
    super('RelationshipInsightsEngine', db);
    this.metricsStore = dependencies.metricsStore;
    this.communicationStats = dependencies.communicationStats;
  }

  protected async initializeService(): Promise<void> {
    logger.info('RelationshipInsightsEngine initialized');
  }

  async getConnectionRecommendations(
    contactId: string,
    options?: RecommendationOptions
  ): Promise<ServiceResult<Recommendation[]>> {
    try {
      const { limit = 10, criteria = 'mutual_connections' } = options || {};

      // Get target contact
      const targetContact = await this.db!.dbGet(
        'SELECT * FROM contacts WHERE id = ?',
        [contactId]
      ) as any;

      if (!targetContact) {
        return { success: false, error: 'Contact not found' };
      }

      // Get all contacts except target
      const allContacts = await this.db!.dbAll(
        'SELECT * FROM contacts WHERE id != ?',
        [contactId]
      ) as any[];

      const recommendations: Recommendation[] = [];

      for (const contact of allContacts) {
        let score = 0;
        let reason = '';
        const commonConnections: string[] = [];
        const sharedAttributes: string[] = [];

        // Apply criteria-specific scoring
        if (criteria === 'mutual_connections') {
          // Find mutual connections
          const mutualConnections = await this.db!.dbAll(`
            SELECT DISTINCT c.id, c.first_name, c.last_name
            FROM relationships r1
            JOIN relationships r2 ON r1.to_contact_id = r2.from_contact_id
            JOIN contacts c ON c.id = r1.to_contact_id
            WHERE r1.from_contact_id = ? AND r2.to_contact_id = ?
          `, [contactId, contact.id]) as any[];

          score = mutualConnections.length * 0.2;
          reason = `${mutualConnections.length} mutual connections`;
          commonConnections.push(...mutualConnections.map((c: any) => `${c.first_name} ${c.last_name}`));

        } else if (criteria === 'same_company') {
          if (targetContact.organization && contact.organization &&
              targetContact.organization === contact.organization) {
            score = 0.8;
            reason = `Both work at ${targetContact.organization}`;
            sharedAttributes.push(targetContact.organization);
          }

        } else if (criteria === 'shared_interests') {
          // Would need tags/interests data
          const sharedTags = await this.db!.dbAll(`
            SELECT t.name FROM tags t
            JOIN contact_tags ct1 ON ct1.tag_id = t.id
            JOIN contact_tags ct2 ON ct2.tag_id = t.id
            WHERE ct1.contact_id = ? AND ct2.contact_id = ?
          `, [contactId, contact.id]) as any[];

          score = sharedTags.length * 0.15;
          reason = `${sharedTags.length} shared interests`;
          sharedAttributes.push(...sharedTags.map((t: any) => t.name));
        }

        if (score > 0.2) {
          recommendations.push({
            contact: contact as Contact,
            score: Math.min(1, score),
            reason,
            commonConnections: commonConnections.length > 0 ? commonConnections : undefined,
            sharedAttributes: sharedAttributes.length > 0 ? sharedAttributes : undefined
          });
        }
      }

      // Sort by score and limit
      recommendations.sort((a, b) => b.score - a.score);
      return { success: true, data: recommendations.slice(0, limit) };

    } catch (error) {
      logger.error('Error getting connection recommendations:', { error: String(error) });
      return { success: false, error: 'Failed to get recommendations' };
    }
  }

  async getEngagementSuggestions(
    options?: SuggestionOptions
  ): Promise<ServiceResult<EngagementSuggestion[]>> {
    try {
      const { limit = 10, urgency, includeStale = true } = options || {};

      // Get contacts with relationship analyses
      const contactsWithRels = await this.db!.dbAll(`
        SELECT c.*, ra.relationship_score,
               JSON_EXTRACT(ra.communication_stats, '$.last_contact_days_ago') as days_since_contact
        FROM contacts c
        LEFT JOIN relationship_analyses ra ON c.id = ra.contact_id
        ORDER BY ra.relationship_score DESC
      `) as any[];

      const suggestions: EngagementSuggestion[] = [];

      for (const contact of contactsWithRels) {
        let suggestion: string | null = null;
        let suggestionUrgency: 'high' | 'medium' | 'low' = 'medium';
        let suggestionReason = '';

        const daysSinceContact = contact.days_since_contact || 999;

        // High value relationships that need attention
        if (contact.relationship_score > 0.7 && daysSinceContact > 30) {
          suggestion = 'Schedule a check-in with this key relationship';
          suggestionUrgency = 'high';
          suggestionReason = 'High-value relationship needs attention';

        } else if (contact.relationship_score < 0.3 && daysSinceContact < 14) {
          // Weak relationships with recent contact - opportunity to strengthen
          suggestion = 'Follow up to strengthen this developing relationship';
          suggestionUrgency = 'medium';
          suggestionReason = 'Recent interaction with growth potential';

        } else if (includeStale && daysSinceContact > 90) {
          // Stale relationships
          suggestion = 'Reconnect after extended period of no contact';
          suggestionUrgency = daysSinceContact > 180 ? 'high' : 'low';
          suggestionReason = `No contact for ${daysSinceContact} days`;
        }

        if (!urgency || urgency === suggestionUrgency) {
          if (suggestion) {
            suggestions.push({
              contact: { ...contact, relationship_score: contact.relationship_score },
              suggestion,
              urgency: suggestionUrgency,
              reason: suggestionReason,
              daysSinceContact
            });
          }
        }
      }

      // Sort by urgency and score
      const urgencyOrder = { high: 0, medium: 1, low: 2 };
      suggestions.sort((a, b) => {
        if (urgencyOrder[a.urgency] !== urgencyOrder[b.urgency]) {
          return urgencyOrder[a.urgency] - urgencyOrder[b.urgency];
        }
        return (b.contact.relationship_score || 0) - (a.contact.relationship_score || 0);
      });

      return { success: true, data: suggestions.slice(0, limit) };

    } catch (error) {
      logger.error('Error getting engagement suggestions:', { error: String(error) });
      return { success: false, error: 'Failed to get suggestions' };
    }
  }

  async generateActionableInsights(contactId: string): Promise<ServiceResult<ActionableInsight[]>> {
    try {
      const insights: ActionableInsight[] = [];

      // Get contact and analysis
      const contact = await this.db!.dbGet(
        'SELECT * FROM contacts WHERE id = ?',
        [contactId]
      ) as any;

      if (!contact) {
        return { success: false, error: 'Contact not found' };
      }

      const analysis = await this.metricsStore.getAnalysis(contactId);
      const stats = await this.communicationStats.extractCommunicationStats(contactId);

      // Generate insights based on patterns
      if (stats.last_contact_days_ago > 60 && analysis.data?.relationship_score && analysis.data.relationship_score > 0.6) {
        insights.push({
          id: uuidv4(),
          contactId,
          type: 'risk',
          priority: 'high',
          message: 'Strong relationship at risk due to lack of contact',
          suggestedAction: 'Schedule a meeting or call within the next week'
        });
      }

      if (stats.meeting_count === 0 && stats.email_threads > 10) {
        insights.push({
          id: uuidv4(),
          contactId,
          type: 'opportunity',
          priority: 'medium',
          message: 'Strong email engagement but no meetings',
          suggestedAction: 'Suggest a video call to deepen the relationship'
        });
      }

      if (stats.response_rate > 80 && stats.communication_frequency > 0.5) {
        insights.push({
          id: uuidv4(),
          contactId,
          type: 'opportunity',
          priority: 'medium',
          message: 'Highly engaged contact',
          suggestedAction: 'Consider collaboration opportunities or referrals'
        });
      }

      if (stats.last_contact_days_ago < 7 && stats.communication_frequency < 0.1) {
        insights.push({
          id: uuidv4(),
          contactId,
          type: 'action',
          priority: 'low',
          message: 'Recent re-engagement with dormant contact',
          suggestedAction: 'Maintain momentum with regular follow-ups'
        });
      }

      return { success: true, data: insights };

    } catch (error) {
      logger.error('Error generating actionable insights:', { error: String(error) });
      return { success: false, error: 'Failed to generate insights' };
    }
  }

  async identifyRelationshipRisks(contactId: string): Promise<ServiceResult<Array<{
    risk: string;
    severity: 'high' | 'medium' | 'low';
    mitigation: string;
  }>>> {
    try {
      const risks: Array<{
        risk: string;
        severity: 'high' | 'medium' | 'low';
        mitigation: string;
      }> = [];

      const analysis = await this.metricsStore.getAnalysis(contactId);
      const stats = await this.communicationStats.extractCommunicationStats(contactId);

      // Identify risks
      if (stats.last_contact_days_ago > 90) {
        risks.push({
          risk: 'Relationship becoming stale',
          severity: analysis.data?.relationship_score && analysis.data.relationship_score > 0.6 ? 'high' : 'medium',
          mitigation: 'Send a personalized check-in message within the next week'
        });
      }

      if (stats.response_rate < 20 && stats.email_threads > 5) {
        risks.push({
          risk: 'Low engagement despite outreach efforts',
          severity: 'medium',
          mitigation: 'Try different communication channels or topics'
        });
      }

      if (stats.communication_frequency < 0.05 && analysis.data?.relationship_label === 'Strong') {
        risks.push({
          risk: 'Strong relationship lacking regular contact',
          severity: 'high',
          mitigation: 'Set up recurring touchpoints or calendar reminders'
        });
      }

      const recentTrend = await this.calculateRecentTrend(contactId);
      if (recentTrend < -0.2) {
        risks.push({
          risk: 'Declining engagement trend',
          severity: 'medium',
          mitigation: 'Review recent interactions and address any issues'
        });
      }

      return { success: true, data: risks };

    } catch (error) {
      logger.error('Error identifying relationship risks:', { error: String(error) });
      return { success: false, error: 'Failed to identify risks' };
    }
  }

  async identifyGrowthOpportunities(contactId: string): Promise<ServiceResult<Array<{
    opportunity: string;
    potential: 'high' | 'medium' | 'low';
    nextSteps: string[];
  }>>> {
    try {
      const opportunities: Array<{
        opportunity: string;
        potential: 'high' | 'medium' | 'low';
        nextSteps: string[];
      }> = [];

      const analysis = await this.metricsStore.getAnalysis(contactId);
      const stats = await this.communicationStats.extractCommunicationStats(contactId);
      const contact = await this.db!.dbGet('SELECT * FROM contacts WHERE id = ?', [contactId]) as any;

      // Identify opportunities
      if (stats.response_rate > 70 && stats.meeting_count < 2) {
        opportunities.push({
          opportunity: 'High email engagement ready for deeper connection',
          potential: 'high',
          nextSteps: [
            'Propose a video call or in-person meeting',
            'Share more strategic or collaborative content',
            'Explore mutual business opportunities'
          ]
        });
      }

      if (contact?.organization && stats.meeting_count > 3) {
        opportunities.push({
          opportunity: 'Strong relationship for organizational partnership',
          potential: 'high',
          nextSteps: [
            'Discuss potential partnership opportunities',
            'Request introductions to other team members',
            'Propose collaborative projects'
          ]
        });
      }

      if (stats.communication_frequency > 0.3 && analysis.data?.relationship_label === 'Moderate') {
        opportunities.push({
          opportunity: 'Frequent interaction ready for relationship upgrade',
          potential: 'medium',
          nextSteps: [
            'Share more personal or strategic insights',
            'Invite to exclusive events or groups',
            'Offer assistance with their goals'
          ]
        });
      }

      const connections = await this.db!.dbGet(
        'SELECT COUNT(*) as count FROM relationships WHERE from_contact_id = ? OR to_contact_id = ?',
        [contactId, contactId]
      ) as any;

      if (connections?.count > 10) {
        opportunities.push({
          opportunity: 'Well-connected contact for network expansion',
          potential: 'medium',
          nextSteps: [
            'Request strategic introductions',
            'Collaborate on networking events',
            'Exchange referrals'
          ]
        });
      }

      return { success: true, data: opportunities };

    } catch (error) {
      logger.error('Error identifying growth opportunities:', { error: String(error) });
      return { success: false, error: 'Failed to identify opportunities' };
    }
  }

  async suggestNextBestAction(contactId: string): Promise<ServiceResult<{
    action: string;
    reason: string;
    expectedOutcome: string;
  }>> {
    try {
      const analysis = await this.metricsStore.getAnalysis(contactId);
      const stats = await this.communicationStats.extractCommunicationStats(contactId);

      let action = 'Send a follow-up email';
      let reason = 'Maintain regular contact';
      let expectedOutcome = 'Keep relationship active';

      // Decision tree for next best action
      if (stats.last_contact_days_ago > 60) {
        action = 'Send a personalized check-in message';
        reason = 'Re-engage after period of no contact';
        expectedOutcome = 'Reactivate dormant relationship';

      } else if (stats.response_rate > 80 && stats.meeting_count === 0) {
        action = 'Propose a video call or coffee meeting';
        reason = 'High email engagement indicates readiness for deeper connection';
        expectedOutcome = 'Strengthen relationship through face-to-face interaction';

      } else if (analysis.data?.relationship_label === 'Strong' && stats.last_contact_days_ago > 21) {
        action = 'Share valuable content or opportunity';
        reason = 'Maintain strong relationship with value-add interaction';
        expectedOutcome = 'Reinforce relationship value and stay top-of-mind';

      } else if (stats.communication_frequency < 0.1 && stats.last_contact_days_ago < 14) {
        action = 'Set up recurring touchpoint schedule';
        reason = 'Recent engagement needs consistent follow-through';
        expectedOutcome = 'Build momentum and establish regular cadence';

      } else if (stats.meeting_count > 5 && stats.last_contact_days_ago < 30) {
        action = 'Explore collaboration or partnership opportunity';
        reason = 'Strong foundation ready for business development';
        expectedOutcome = 'Convert relationship into tangible value';
      }

      return {
        success: true,
        data: {
          action,
          reason,
          expectedOutcome
        }
      };

    } catch (error) {
      logger.error('Error suggesting next best action:', { error: String(error) });
      return { success: false, error: 'Failed to suggest action' };
    }
  }

  private async calculateRecentTrend(contactId: string): Promise<number> {
    try {
      // Compare interaction frequency between recent 30 days and previous 30 days
      const now = Math.floor(Date.now() / 1000);
      const thirtyDaysAgo = now - 30 * 24 * 3600;
      const sixtyDaysAgo = now - 60 * 24 * 3600;

      const recentCount = await this.db!.dbGet(
        'SELECT COUNT(*) as count FROM interactions WHERE contact_id = ? AND occurred_at >= ?',
        [contactId, thirtyDaysAgo]
      ) as any;

      const previousCount = await this.db!.dbGet(
        'SELECT COUNT(*) as count FROM interactions WHERE contact_id = ? AND occurred_at >= ? AND occurred_at < ?',
        [contactId, sixtyDaysAgo, thirtyDaysAgo]
      ) as any;

      const recent = recentCount?.count || 0;
      const previous = previousCount?.count || 0;

      if (previous === 0) return recent > 0 ? 1 : 0;
      return (recent - previous) / previous;

    } catch (error) {
      logger.error('Error calculating recent trend:', { error: String(error) });
      return 0;
    }
  }
}