import { BaseService } from '../BaseService';
import { DatabaseService } from '../../types/services';
import { ServiceResult } from '../../types/services';
import { logger } from '../../utils/logger';
import { v4 as uuidv4 } from 'uuid';
import i18n from '../../renderer/src/i18n';
import { IRelationshipMetricsStore } from './interfaces/IRelationshipMetricsStore';
import {
  RelationshipAnalysis,
  DashboardData,
  DashboardMetrics,
  NetworkHealthMetrics,
  InteractionData,
  ActionItem,
  EngagementSuggestion
} from './types';

export class RelationshipMetricsStore extends BaseService implements IRelationshipMetricsStore {
  constructor(db: DatabaseService) {
    super('RelationshipMetricsStore', db);
  }

  protected async initializeService(): Promise<void> {
    logger.info('RelationshipMetricsStore initialized');
  }

  async storeAnalysis(analysis: RelationshipAnalysis): Promise<ServiceResult<void>> {
    try {
      await this.db!.dbRun(
        `INSERT OR REPLACE INTO relationship_analyses
         (id, contact_id, relationship_score, relationship_label, last_contacted,
          next_action, analysis_date, communication_stats, insights,
          raw_analysis_data, llm_confidence, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          analysis.id,
          analysis.contact_id,
          analysis.relationship_score,
          analysis.relationship_label,
          analysis.last_contacted || null,
          analysis.next_action || null,
          analysis.analysis_date,
          JSON.stringify(analysis.communication_stats),
          JSON.stringify(analysis.insights),
          analysis.raw_analysis_data ? JSON.stringify(analysis.raw_analysis_data) : null,
          analysis.llm_confidence,
          analysis.created_at,
          analysis.updated_at
        ]
      );

      return { success: true };
    } catch (error) {
      logger.error('Error storing relationship analysis:', { error: String(error) });
      return { success: false, error: 'Failed to store analysis' };
    }
  }

  async getAnalysis(contactId: string): Promise<ServiceResult<RelationshipAnalysis | null>> {
    try {
      const row = await this.db!.dbGet(
        'SELECT * FROM relationship_analyses WHERE contact_id = ? ORDER BY created_at DESC LIMIT 1',
        [contactId]
      ) as Record<string, any>;

      if (!row) {
        return { success: true, data: null };
      }

      const analysis: RelationshipAnalysis = {
        id: row.id,
        contact_id: row.contact_id,
        relationship_score: row.relationship_score,
        relationship_label: row.relationship_label,
        last_contacted: row.last_contacted,
        next_action: row.next_action,
        analysis_date: row.analysis_date,
        communication_stats: JSON.parse(row.communication_stats || '{}'),
        insights: JSON.parse(row.insights || '{}'),
        raw_analysis_data: row.raw_analysis_data ? JSON.parse(row.raw_analysis_data) : null,
        llm_confidence: row.llm_confidence,
        created_at: row.created_at,
        updated_at: row.updated_at
      };

      return { success: true, data: analysis };
    } catch (error) {
      logger.error('Error getting relationship analysis:', { error: String(error) });
      return { success: false, error: 'Failed to get analysis' };
    }
  }

  async getAllAnalyses(limit: number = 100): Promise<ServiceResult<RelationshipAnalysis[]>> {
    try {
      const rows = await this.db!.dbAll(
        'SELECT * FROM relationship_analyses ORDER BY created_at DESC LIMIT ?',
        [limit]
      ) as Record<string, any>[];

      const analyses = rows.map(row => ({
        id: row.id,
        contact_id: row.contact_id,
        relationship_score: row.relationship_score,
        relationship_label: row.relationship_label,
        last_contacted: row.last_contacted,
        next_action: row.next_action,
        analysis_date: row.analysis_date,
        communication_stats: JSON.parse(row.communication_stats || '{}'),
        insights: JSON.parse(row.insights || '{}'),
        raw_analysis_data: row.raw_analysis_data ? JSON.parse(row.raw_analysis_data) : null,
        llm_confidence: row.llm_confidence,
        created_at: row.created_at,
        updated_at: row.updated_at
      }));

      return { success: true, data: analyses };
    } catch (error) {
      logger.error('Error getting all analyses:', { error: String(error) });
      return { success: false, error: 'Failed to get analyses' };
    }
  }

  async updateRelationshipMetadata(relationshipId: string, metadata: any): Promise<ServiceResult<any>> {
    try {
      const existing = await this.db!.dbGet(
        'SELECT * FROM relationship_analyses WHERE id = ?',
        [relationshipId]
      );

      if (!existing) {
        return { success: false, error: 'Relationship analysis not found' };
      }

      const currentMetadata = existing.raw_analysis_data ? JSON.parse(existing.raw_analysis_data) : {};
      const updatedMetadata = { ...currentMetadata, ...metadata };

      await this.db!.dbRun(
        'UPDATE relationship_analyses SET raw_analysis_data = ?, updated_at = ? WHERE id = ?',
        [JSON.stringify(updatedMetadata), Math.floor(Date.now() / 1000), relationshipId]
      );

      return { success: true, data: updatedMetadata };
    } catch (error) {
      logger.error('Error updating relationship metadata:', { error: String(error) });
      return { success: false, error: 'Failed to update metadata' };
    }
  }

  async getDashboard(): Promise<ServiceResult<DashboardData>> {
    try {
      const countsRow = await this.db!.dbGet(`
        SELECT
          COUNT(*) as total,
          SUM(CASE WHEN relationship_label = 'Strong' THEN 1 ELSE 0 END) as strong,
          SUM(CASE WHEN relationship_label = 'Moderate' THEN 1 ELSE 0 END) as moderate,
          SUM(CASE WHEN relationship_label = 'Weak' THEN 1 ELSE 0 END) as weak,
          SUM(CASE WHEN relationship_label = 'Inactive' THEN 1 ELSE 0 END) as inactive
        FROM relationship_analyses
      `) as Record<string, any>;

      const recentAnalyses = await this.db!.dbAll(`
        SELECT ra.*, c.first_name, c.last_name
        FROM relationship_analyses ra
        LEFT JOIN contacts c ON ra.contact_id = c.id
        ORDER BY ra.created_at DESC
        LIMIT 10
      `) as Record<string, any>[];

      const actionItems = await this.db!.dbAll(`
        SELECT ra.contact_id as contactId,
               (c.first_name || ' ' || c.last_name) as contactName,
               ra.next_action as action,
               ra.relationship_score as score
        FROM relationship_analyses ra
        LEFT JOIN contacts c ON ra.contact_id = c.id
        WHERE ra.next_action IS NOT NULL AND ra.next_action != ''
        ORDER BY ra.relationship_score DESC
        LIMIT 10
      `) as ActionItem[];

      const dashboardData: DashboardData = {
        totalAnalyzed: countsRow?.total || 0,
        strongRelationships: countsRow?.strong || 0,
        moderateRelationships: countsRow?.moderate || 0,
        weakRelationships: countsRow?.weak || 0,
        inactiveRelationships: countsRow?.inactive || 0,
        recentAnalyses: recentAnalyses.map((row: any) => ({
          id: row.id,
          contact_id: row.contact_id,
          relationship_score: row.relationship_score,
          relationship_label: row.relationship_label,
          last_contacted: row.last_contacted,
          next_action: row.next_action,
          analysis_date: row.analysis_date,
          communication_stats: JSON.parse(row.communication_stats || '{}'),
          insights: JSON.parse(row.insights || '{}'),
          raw_analysis_data: row.raw_analysis_data ? JSON.parse(row.raw_analysis_data) : null,
          llm_confidence: row.llm_confidence,
          created_at: row.created_at,
          updated_at: row.updated_at
        })),
        topActionItems: actionItems || []
      };

      return { success: true, data: dashboardData };
    } catch (error) {
      logger.error('Error getting dashboard data:', { error: String(error) });
      return { success: false, error: i18n.t('relationships.analysis.failed') };
    }
  }

  async getDashboardMetrics(): Promise<ServiceResult<DashboardMetrics>> {
    try {
      const totalContacts = await this.db!.dbGet(
        'SELECT COUNT(*) as count FROM contacts'
      ) as Record<string, any>;

      const analyzedContacts = await this.db!.dbGet(
        'SELECT COUNT(DISTINCT contact_id) as count FROM relationship_analyses'
      ) as Record<string, any>;

      const avgScore = await this.db!.dbGet(
        'SELECT AVG(relationship_score) as avg FROM relationship_analyses'
      ) as Record<string, any>;

      const activeRelationships = await this.db!.dbGet(
        `SELECT COUNT(*) as count FROM relationship_analyses
         WHERE relationship_label IN ('Strong', 'Moderate')`
      ) as Record<string, any>;

      const distribution = await this.db!.dbAll(`
        SELECT relationship_label as label, COUNT(*) as count
        FROM relationship_analyses
        GROUP BY relationship_label
      `) as Array<{ label: string; count: number }>;

      const scoreRanges = await this.db!.dbAll(`
        SELECT
          CASE
            WHEN relationship_score >= 0.8 THEN '0.8-1.0'
            WHEN relationship_score >= 0.6 THEN '0.6-0.8'
            WHEN relationship_score >= 0.4 THEN '0.4-0.6'
            WHEN relationship_score >= 0.2 THEN '0.2-0.4'
            ELSE '0.0-0.2'
          END as range,
          COUNT(*) as count
        FROM relationship_analyses
        GROUP BY range
        ORDER BY range DESC
      `) as Array<{ range: string; count: number }>;

      const weeklyAnalyses = await this.db!.dbGet(`
        SELECT COUNT(*) as count
        FROM relationship_analyses
        WHERE created_at >= ?`,
        [Math.floor(Date.now() / 1000) - 7 * 24 * 3600]
      ) as Record<string, any>;

      const staleRelationships = await this.db!.dbAll(`
        SELECT ra.contact_id, c.first_name, c.last_name, ra.relationship_score,
               JSON_EXTRACT(ra.communication_stats, '$.last_contact_days_ago') as days_since_contact
        FROM relationship_analyses ra
        JOIN contacts c ON ra.contact_id = c.id
        WHERE JSON_EXTRACT(ra.communication_stats, '$.last_contact_days_ago') > 30
        ORDER BY ra.relationship_score DESC
        LIMIT 5
      `) as any[];

      const suggestions: EngagementSuggestion[] = staleRelationships.map(rel => ({
        contact: {
          id: rel.contact_id,
          first_name: rel.first_name,
          last_name: rel.last_name,
          relationship_score: rel.relationship_score
        } as any,
        suggestion: 'Reconnect with this contact',
        urgency: rel.days_since_contact > 60 ? 'high' : 'medium',
        reason: `No contact for ${rel.days_since_contact} days`,
        daysSinceContact: rel.days_since_contact
      }));

      const metrics: DashboardMetrics = {
        summary: {
          totalContacts: totalContacts?.count || 0,
          analyzedContacts: analyzedContacts?.count || 0,
          averageRelationshipScore: avgScore?.avg || 0,
          activeRelationships: activeRelationships?.count || 0
        },
        distribution: {
          byLabel: distribution.reduce((acc, item) => {
            acc[item.label] = item.count;
            return acc;
          }, {} as Record<string, number>),
          byScore: scoreRanges
        },
        trends: {
          weeklyAnalyses: weeklyAnalyses?.count || 0,
          scoreImprovement: 0, // Would need historical data to calculate
          newConnections: 0 // Would need historical data to calculate
        },
        actions: {
          pending: 0, // Would need action tracking
          completed: 0, // Would need action tracking
          overdue: 0, // Would need action tracking
          suggestions
        }
      };

      return { success: true, data: metrics };
    } catch (error) {
      logger.error('Error getting dashboard metrics:', { error: String(error) });
      return { success: false, error: 'Failed to get dashboard metrics' };
    }
  }

  async getNetworkHealthMetrics(): Promise<ServiceResult<NetworkHealthMetrics>> {
    try {
      const totalNodes = await this.db!.dbGet(
        'SELECT COUNT(*) as count FROM contacts'
      ) as Record<string, any>;

      const totalEdges = await this.db!.dbGet(
        'SELECT COUNT(*) as count FROM relationships'
      ) as Record<string, any>;

      const isolatedContacts = await this.db!.dbGet(
        `SELECT COUNT(*) as count FROM contacts c
         WHERE NOT EXISTS (
           SELECT 1 FROM relationships r
           WHERE r.from_contact_id = c.id OR r.to_contact_id = c.id
         )`
      ) as Record<string, any>;

      const topHubs = await this.db!.dbAll(`
        SELECT c.id, c.first_name, c.last_name,
               (SELECT COUNT(*) FROM relationships r
                WHERE r.from_contact_id = c.id OR r.to_contact_id = c.id) as connections
        FROM contacts c
        ORDER BY connections DESC
        LIMIT 5
      `) as any[];

      const density = totalNodes?.count > 1
        ? (2 * (totalEdges?.count || 0)) / ((totalNodes?.count || 0) * ((totalNodes?.count || 0) - 1))
        : 0;

      const metrics: NetworkHealthMetrics = {
        density,
        avgPathLength: 2.5, // Would need graph algorithm to calculate
        clustering: 0.35, // Would need graph algorithm to calculate
        components: 1, // Would need graph algorithm to calculate
        isolated: isolatedContacts?.count || 0,
        bridges: 0, // Would need graph algorithm to calculate
        hubs: topHubs.map(hub => ({
          contactId: hub.id,
          name: `${hub.first_name} ${hub.last_name}`,
          connections: hub.connections
        })),
        communities: [], // Would need community detection algorithm
        growth: {
          newNodes: 0, // Would need historical data
          newEdges: 0, // Would need historical data
          lostConnections: 0 // Would need historical data
        }
      };

      return { success: true, data: metrics };
    } catch (error) {
      logger.error('Error getting network health metrics:', { error: String(error) });
      return { success: false, error: 'Failed to get network health metrics' };
    }
  }

  async recordInteraction(data: InteractionData): Promise<ServiceResult<any>> {
    try {
      const interactionId = uuidv4();

      await this.db!.dbRun(
        `INSERT INTO interactions (id, contact_id, type, metadata, occurred_at)
         VALUES (?, ?, ?, ?, ?)`,
        [
          interactionId,
          data.fromContactId,
          data.type,
          JSON.stringify({ ...data.metadata, toContactId: data.toContactId }),
          data.occurredAt
        ]
      );

      if (data.fromContactId !== data.toContactId) {
        await this.db!.dbRun(
          `INSERT INTO interactions (id, contact_id, type, metadata, occurred_at)
           VALUES (?, ?, ?, ?, ?)`,
          [
            uuidv4(),
            data.toContactId,
            data.type,
            JSON.stringify({ ...data.metadata, fromContactId: data.fromContactId }),
            data.occurredAt
          ]
        );
      }

      return { success: true, data: { id: interactionId } };
    } catch (error) {
      logger.error('Error recording interaction:', { error: String(error) });
      return { success: false, error: 'Failed to record interaction' };
    }
  }

  async getInteractionsByContact(contactId: string, limit: number = 100): Promise<ServiceResult<any[]>> {
    try {
      const interactions = await this.db!.dbAll(
        `SELECT * FROM interactions
         WHERE contact_id = ?
         ORDER BY occurred_at DESC
         LIMIT ?`,
        [contactId, limit]
      ) as any[];

      return { success: true, data: interactions };
    } catch (error) {
      logger.error('Error getting interactions:', { error: String(error) });
      return { success: false, error: 'Failed to get interactions' };
    }
  }

  async deleteAnalysis(analysisId: string): Promise<ServiceResult<void>> {
    try {
      await this.db!.dbRun(
        'DELETE FROM relationship_analyses WHERE id = ?',
        [analysisId]
      );

      return { success: true };
    } catch (error) {
      logger.error('Error deleting analysis:', { error: String(error) });
      return { success: false, error: 'Failed to delete analysis' };
    }
  }
}