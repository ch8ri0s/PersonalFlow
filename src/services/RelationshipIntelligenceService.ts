import { DatabaseService } from './database';
import { BaseService } from './BaseService';
import { ServiceResult, ServiceResultBuilder } from '../types/services';
import { Contact } from '../types/database';
import { v4 as uuidv4 } from 'uuid';
import { logger } from '../utils/logger';
import i18n from '../renderer/src/i18n';

export interface RelationshipAnalysis {
  id: string;
  contact_id: string;
  relationship_score: number;
  relationship_label: 'Strong' | 'Moderate' | 'Weak' | 'Inactive';
  last_contacted?: string;
  next_action?: string;
  analysis_date: string;
  communication_stats: CommunicationStats;
  insights: Insights;
  raw_analysis_data?: any;
  llm_confidence: number;
  created_at: number;
  updated_at: number;
}

export interface CommunicationStats {
  email_threads: number;
  replies_sent: number;
  replies_received: number;
  meeting_count: number;
  avg_response_time?: number;
  communication_frequency: number;
  last_contact_days_ago: number;
  response_rate: number;
}

export interface Insights {
  strongest_indicator: string;
  concerns: string[];
  opportunities: string[];
  relationship_trend?: 'improving' | 'stable' | 'declining';
  engagement_level: 'high' | 'medium' | 'low';
}

export interface ContactHistoryBlock {
  type: string;
  occurred_at: number;
  metadata: string;
}

export interface DashboardData {
  totalAnalyzed: number;
  strongRelationships: number;
  moderateRelationships: number;
  weakRelationships: number;
  inactiveRelationships: number;
  recentAnalyses: RelationshipAnalysis[];
  topActionItems: ActionItem[];
}

export interface ActionItem {
  contactId: string;
  contactName: string;
  action: string;
  score: number;
}

interface ServiceDependencies {
  aiService?: any;
  contactService?: any;
  gmailService?: any;
}

interface NetworkGraphOptions {
  contactId?: string;
  depth?: number;
  includeCompanies?: boolean;
  minStrength?: number;
}

interface InfluentialContactsOptions {
  limit?: number;
  metric?: 'betweenness' | 'closeness' | 'degree' | 'pagerank';
  includeMetrics?: boolean;
}

interface BridgeContactsOptions {
  limit?: number;
  minBridgeScore?: number;
}

interface NetworkGraphNode {
  id: string;
  name: string;
  type: 'contact' | 'company';
  properties: any;
}

interface NetworkGraphEdge {
  source: string;
  target: string;
  strength: number;
  type: string;
  properties: any;
}

interface NetworkGraph {
  nodes: NetworkGraphNode[];
  edges: NetworkGraphEdge[];
  metadata: {
    totalNodes: number;
    totalEdges: number;
    centerNode?: string;
  };
}

class RelationshipIntelligenceService extends BaseService {
  private aiService?: any;
  private contactService?: any;
  private gmailService?: any;

  constructor(db: DatabaseService) {
    super('RelationshipIntelligenceService', db);
  }

  protected async initializeService(): Promise<void> {
    logger.info('RelationshipIntelligenceService initialized');
  }

  setServices(services: ServiceDependencies): void {
    this.aiService = services.aiService;
    this.contactService = services.contactService;
    this.gmailService = services.gmailService;
  }

  /**
   * Get localized relationship label based on score
   */
  private getLocalizedRelationshipLabel(score: number): 'Strong' | 'Moderate' | 'Weak' | 'Inactive' {
    if (score >= 0.8) return 'Strong';
    if (score >= 0.5) return 'Moderate';
    if (score >= 0.2) return 'Weak';
    return 'Inactive';
  }

  async analyzeContact(contactId: string): Promise<ServiceResult<RelationshipAnalysis>> {
    try {
      if (!this.contactService) {
        return { success: false, error: 'Contact service not available' };
      }

      // Get contact data
      const contactResult = await this.contactService.getById(contactId);
      if (!contactResult.success || !contactResult.data) {
        return { success: false, error: 'Contact not found' };
      }
      const contact = contactResult.data;

      // Get communication stats
      const communicationStats = await this.extractCommunicationStats(contactId);

      // Get contact history for LLM analysis
      const historyBlocks = await this.getContactHistory(contactId);

      // Generate LLM analysis
      const llmResult = await this.generateLLMAnalysis(contact, historyBlocks, communicationStats);
      if (!llmResult.success) {
        return { success: false, error: 'Failed to analyze contact with LLM' };
      }

      const llmData = llmResult.data!;

      // Generate insights
      const insights = this.generateInsights(communicationStats, llmData);

      // Create analysis object
      const relationshipScore = Math.max(0, Math.min(1, llmData.relationship_score));
      const analysis: RelationshipAnalysis = {
        id: uuidv4(),
        contact_id: contactId,
        relationship_score: relationshipScore,
        relationship_label: this.getLocalizedRelationshipLabel(relationshipScore),
        last_contacted: llmData.last_contacted,
        next_action: llmData.next_action,
        analysis_date: new Date().toISOString(),
        communication_stats: communicationStats,
        insights,
        raw_analysis_data: llmData,
        llm_confidence: llmData.confidence || 0.9,
        created_at: Math.floor(Date.now() / 1000),
        updated_at: Math.floor(Date.now() / 1000)
      };

      // Store in database
      await this.storeAnalysis(analysis);

      return { success: true, data: analysis };
    } catch (error) {
      logger.error('Error analyzing contact:', { error: String(error) });
      return { success: false, error: i18n.t('relationships.analysis.failed') };
    }
  }

  async analyzeBulk(contactIds?: string[], batchSize: number = 10): Promise<ServiceResult<RelationshipAnalysis[]>> {
    try {
      if (!this.contactService) {
        return { success: false, error: 'Contact service not available' };
      }

      let contacts: Contact[];

      if (contactIds) {
        // Analyze specific contacts
        const contactPromises = contactIds.map(id => this.contactService!.getById(id));
        const contactResults = await Promise.all(contactPromises);
        contacts = contactResults
          .filter(result => result.success && result.data)
          .map(result => result.data!) as Contact[];
      } else {
        // Analyze all contacts
        const allContactsResult = await this.contactService.getAll();
        contacts = allContactsResult.success && allContactsResult.data ? allContactsResult.data : [];
      }

      const results: RelationshipAnalysis[] = [];

      // Process in batches
      for (let i = 0; i < contacts.length; i += batchSize) {
        const batch = contacts.slice(i, i + batchSize);
        const batchPromises = batch.map(contact => this.analyzeContact(contact.id));
        const batchResults = await Promise.all(batchPromises);

        // Collect successful results
        batchResults.forEach(result => {
          if (result.success && result.data) {
            results.push(result.data);
          }
        });
      }

      return {
        success: true,
        data: results,
        message: `${i18n.t('relationships.analysis.complete')}: ${results.length} relationships`
      };
    } catch (error) {
      logger.error('Error in bulk analysis:', { error: String(error) });
      return { success: false, error: i18n.t('relationships.analysis.failed') };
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
      return { success: false, error: i18n.t('relationships.analysis.failed') };
    }
  }

  async getDashboard(): Promise<ServiceResult<DashboardData>> {
    try {
      // Get counts by relationship label
      const countsRow = await this.db!.dbGet(`
        SELECT 
          COUNT(*) as total,
          SUM(CASE WHEN relationship_label = 'Strong' THEN 1 ELSE 0 END) as strong,
          SUM(CASE WHEN relationship_label = 'Moderate' THEN 1 ELSE 0 END) as moderate,
          SUM(CASE WHEN relationship_label = 'Weak' THEN 1 ELSE 0 END) as weak,
          SUM(CASE WHEN relationship_label = 'Inactive' THEN 1 ELSE 0 END) as inactive
        FROM relationship_analyses
      `) as Record<string, any>;

      // Get recent analyses
      const recentAnalyses = await this.db!.dbAll(`
        SELECT ra.*, c.first_name, c.last_name
        FROM relationship_analyses ra
        LEFT JOIN contacts c ON ra.contact_id = c.id
        ORDER BY ra.created_at DESC
        LIMIT 10
      `) as Record<string, any>[];

      // Get top action items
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

  // =================== Network Analysis ===================

  /**
   * Get network graph for visualization
   */
  async getNetworkGraph(options?: NetworkGraphOptions): Promise<ServiceResult<NetworkGraph>> {
    return this.withErrorHandling(async () => {
      const { contactId, depth = 2, includeCompanies = true, minStrength = 0.1 } = options || {};
      
      const nodes: NetworkGraphNode[] = [];
      const edges: NetworkGraphEdge[] = [];
      const processedContacts = new Set<string>();

      // Start with specified contact or get all contacts
      let startingContacts: any[] = [];
      if (contactId) {
        const contact = await this.db!.dbGet('SELECT * FROM contacts WHERE id = ?', [contactId]);
        if (contact) {
          startingContacts = [contact];
        }
      } else {
        startingContacts = await this.db!.dbAll('SELECT * FROM contacts LIMIT 100');
      }

      // Build network graph
      for (const contact of startingContacts) {
        if (!processedContacts.has(contact.id)) {
          nodes.push({
            id: contact.id,
            name: `${contact.first_name} ${contact.last_name}`,
            type: 'contact',
            properties: {
              email: contact.email,
              organization: contact.organization
            }
          });
          processedContacts.add(contact.id);
        }

        // Get relationships for this contact
        const relationships = await this.db!.dbAll(
          'SELECT * FROM relationship_analyses WHERE contact_id = ?',
          [contact.id]
        );

        for (const rel of relationships) {
          if (rel.relationship_score >= minStrength && !processedContacts.has(rel.contact_id)) {
            // Add related contact as node
            const relatedContact = await this.db!.dbGet('SELECT * FROM contacts WHERE id = ?', [rel.contact_id]);
            if (relatedContact) {
              nodes.push({
                id: relatedContact.id,
                name: `${relatedContact.first_name} ${relatedContact.last_name}`,
                type: 'contact',
                properties: {
                  email: relatedContact.email,
                  organization: relatedContact.organization
                }
              });
              processedContacts.add(relatedContact.id);

              // Add edge
              edges.push({
                source: contact.id,
                target: relatedContact.id,
                strength: rel.relationship_score,
                type: 'relationship',
                properties: {
                  label: rel.relationship_label,
                  lastContacted: rel.last_contacted
                }
              });
            }
          }
        }

        // Add company connections if requested
        if (includeCompanies && contact.organization) {
          const companyId = `company_${contact.organization}`;
          
          // Add company node if not already added
          const existingCompanyNode = nodes.find(n => n.id === companyId);
          if (!existingCompanyNode) {
            nodes.push({
              id: companyId,
              name: contact.organization,
              type: 'company',
              properties: {
                domain: contact.organization
              }
            });
          }

          // Add edge between contact and company
          edges.push({
            source: contact.id,
            target: companyId,
            strength: 0.8,
            type: 'employment',
            properties: {
              role: contact.job_title || 'Unknown'
            }
          });
        }
      }

      const networkGraph: NetworkGraph = {
        nodes,
        edges,
        metadata: {
          totalNodes: nodes.length,
          totalEdges: edges.length,
          centerNode: contactId
        }
      };

      return networkGraph;
    }, 'getNetworkGraph');
  }

  /**
   * Calculate relationship strength between two contacts
   */
  async calculateRelationshipStrength(contactId1: string, contactId2: string): Promise<ServiceResult<{
    strength: number;
    factors: Array<{ factor: string; weight: number; description: string }>;
    confidence: number;
  }>> {
    return this.withErrorHandling(async () => {
      // Get interaction data between contacts
      const interactions = await this.db!.dbAll(
        `SELECT * FROM interactions 
         WHERE (contact_id = ? OR contact_id = ?) 
         AND JSON_EXTRACT(metadata, '$.related_contact') IN (?, ?)
         ORDER BY occurred_at DESC`,
        [contactId1, contactId2, contactId1, contactId2]
      );

      let strength = 0;
      const factors: Array<{ factor: string; weight: number; description: string }> = [];

      // Communication frequency factor (0-0.4)
      const communicationFactor = Math.min(0.4, interactions.length * 0.02);
      strength += communicationFactor;
      factors.push({
        factor: 'Communication Frequency',
        weight: communicationFactor,
        description: `${interactions.length} recorded interactions`
      });

      // Recency factor (0-0.3)
      if (interactions.length > 0) {
        const lastInteraction = interactions[0].occurred_at;
        const daysSince = (Date.now() / 1000 - lastInteraction) / 86400;
        const recencyFactor = Math.max(0, 0.3 * (1 - daysSince / 365));
        strength += recencyFactor;
        factors.push({
          factor: 'Recent Communication',
          weight: recencyFactor,
          description: `Last interaction ${Math.round(daysSince)} days ago`
        });
      }

      // Company connection factor (0-0.2)
      const [contact1, contact2] = await Promise.all([
        this.db!.dbGet('SELECT organization FROM contacts WHERE id = ?', [contactId1]),
        this.db!.dbGet('SELECT organization FROM contacts WHERE id = ?', [contactId2])
      ]);

      if (contact1?.organization && contact1.organization === contact2?.organization) {
        const companyFactor = 0.2;
        strength += companyFactor;
        factors.push({
          factor: 'Shared Organization',
          weight: companyFactor,
          description: `Both work at ${contact1.organization}`
        });
      }

      // Meeting factor (0-0.1)
      const meetings = interactions.filter(i => i.type === 'meeting');
      if (meetings.length > 0) {
        const meetingFactor = Math.min(0.1, meetings.length * 0.02);
        strength += meetingFactor;
        factors.push({
          factor: 'Face-to-face Meetings',
          weight: meetingFactor,
          description: `${meetings.length} recorded meetings`
        });
      }

      const confidence = Math.min(1, interactions.length * 0.1 + 0.3);

      return {
        strength: Math.min(1, strength),
        factors,
        confidence
      };
    }, 'calculateRelationshipStrength');
  }

  /**
   * Get most influential contacts in the network
   */
  async getInfluentialContacts(options?: InfluentialContactsOptions): Promise<ServiceResult<Array<{
    contact: Contact;
    influenceScore: number;
    metrics: {
      connectionCount: number;
      averageRelationshipStrength: number;
      reachabilityScore: number;
    };
    reasoning: string;
  }>>> {
    return this.withErrorHandling(async () => {
      const { limit = 10, metric = 'degree', includeMetrics = true } = options || {};

      const contacts = await this.db!.dbAll('SELECT * FROM contacts');
      const influentialContacts: Array<{
        contact: Contact;
        influenceScore: number;
        metrics: {
          connectionCount: number;
          averageRelationshipStrength: number;
          reachabilityScore: number;
        };
        reasoning: string;
      }> = [];

      for (const contact of contacts) {
        // Calculate influence metrics
        const relationships = await this.db!.dbAll(
          'SELECT * FROM relationship_analyses WHERE contact_id = ?',
          [contact.id]
        );

        const connectionCount = relationships.length;
        const averageStrength = relationships.length > 0 
          ? relationships.reduce((sum, r) => sum + r.relationship_score, 0) / relationships.length 
          : 0;

        // Calculate influence score based on selected metric
        let influenceScore = 0;
        let reasoning = '';

        switch (metric) {
          case 'degree':
            influenceScore = connectionCount * 0.1;
            reasoning = `${connectionCount} direct connections`;
            break;
          case 'betweenness':
            // Simplified betweenness calculation
            influenceScore = Math.min(1, connectionCount * averageStrength * 0.5);
            reasoning = `Bridge between ${connectionCount} contacts with avg strength ${averageStrength.toFixed(2)}`;
            break;
          case 'closeness':
            influenceScore = averageStrength;
            reasoning = `High closeness with average relationship strength ${averageStrength.toFixed(2)}`;
            break;
          case 'pagerank':
            // Simplified PageRank-like calculation
            influenceScore = connectionCount * averageStrength * 0.3;
            reasoning = `PageRank-style influence: ${connectionCount} connections × ${averageStrength.toFixed(2)} avg strength`;
            break;
        }

        if (influenceScore > 0.1) { // Only include contacts with meaningful influence
          influentialContacts.push({
            contact,
            influenceScore,
            metrics: {
              connectionCount,
              averageRelationshipStrength: averageStrength,
              reachabilityScore: Math.min(1, connectionCount * 0.05)
            },
            reasoning
          });
        }
      }

      // Sort by influence score and limit results
      influentialContacts.sort((a, b) => b.influenceScore - a.influenceScore);
      return influentialContacts.slice(0, limit);
    }, 'getInfluentialContacts');
  }

  /**
   * Get bridge contacts (connecting different groups)
   */
  async getBridgeContacts(options?: BridgeContactsOptions): Promise<ServiceResult<Array<{
    contact: Contact;
    bridgeScore: number;
    groupsConnected: Array<{ name: string; size: number }>;
    reasoning: string;
  }>>> {
    return this.withErrorHandling(async () => {
      const { limit = 10, minBridgeScore = 0.3 } = options || {};

      const contacts = await this.db!.dbAll('SELECT * FROM contacts');
      const bridgeContacts: Array<{
        contact: Contact;
        bridgeScore: number;
        groupsConnected: Array<{ name: string; size: number }>;
        reasoning: string;
      }> = [];

      for (const contact of contacts) {
        // Get contact's connections and group them by organization
        const relationships = await this.db!.dbAll(
          `SELECT c.*, ra.relationship_score 
           FROM contacts c
           JOIN relationship_analyses ra ON c.id = ra.contact_id
           WHERE ra.contact_id = ? AND ra.relationship_score > 0.3`,
          [contact.id]
        );

        // Group connections by organization
        const orgGroups = new Map<string, any[]>();
        for (const rel of relationships) {
          const org = rel.organization || 'Unknown';
          if (!orgGroups.has(org)) {
            orgGroups.set(org, []);
          }
          orgGroups.get(org)!.push(rel);
        }

        // Calculate bridge score - higher if connecting multiple organizations
        const bridgeScore = orgGroups.size > 1 
          ? Math.min(1, (orgGroups.size - 1) * 0.2 + relationships.length * 0.05)
          : 0;

        if (bridgeScore >= minBridgeScore) {
          const groupsConnected = Array.from(orgGroups.entries()).map(([name, members]) => ({
            name,
            size: members.length
          }));

          bridgeContacts.push({
            contact,
            bridgeScore,
            groupsConnected,
            reasoning: `Connects ${orgGroups.size} organizations with ${relationships.length} total relationships`
          });
        }
      }

      // Sort by bridge score and limit results
      bridgeContacts.sort((a, b) => b.bridgeScore - a.bridgeScore);
      return bridgeContacts.slice(0, limit);
    }, 'getBridgeContacts');
  }

  // =================== Interaction Analytics ===================

  /**
   * Get interaction timeline for a contact
   */
  async getInteractionTimeline(contactId: string, options?: {
    startDate?: string;
    endDate?: string;
    interactionTypes?: string[];
  }): Promise<ServiceResult<Array<{
    date: string;
    interactions: Array<{
      type: string;
      description: string;
      metadata: any;
    }>;
    summary: {
      totalInteractions: number;
      typeBreakdown: Record<string, number>;
    };
  }>>> {
    return this.withErrorHandling(async () => {
      const { startDate, endDate, interactionTypes } = options || {};
      
      let query = 'SELECT * FROM interactions WHERE contact_id = ?';
      const params = [contactId];
      
      if (startDate) {
        query += ' AND occurred_at >= ?';
        params.push((new Date(startDate).getTime() / 1000).toString());
      }
      
      if (endDate) {
        query += ' AND occurred_at <= ?';
        params.push((new Date(endDate).getTime() / 1000).toString());
      }
      
      if (interactionTypes?.length) {
        const placeholders = interactionTypes.map(() => '?').join(',');
        query += ` AND type IN (${placeholders})`;
        params.push(...interactionTypes);
      }
      
      query += ' ORDER BY occurred_at DESC';
      
      const interactions = await this.db!.dbAll(query, params);
      
      // Group by date
      const timelineMap = new Map<string, any>();
      
      for (const interaction of interactions) {
        const date = new Date(interaction.occurred_at * 1000).toISOString().split('T')[0];
        
        if (!timelineMap.has(date)) {
          timelineMap.set(date, {
            date,
            interactions: [],
            summary: {
              totalInteractions: 0,
              typeBreakdown: {}
            }
          });
        }
        
        const dayData = timelineMap.get(date);
        const metadata = JSON.parse(interaction.metadata || '{}');
        
        dayData.interactions.push({
          type: interaction.type,
          description: metadata.description || `${interaction.type} interaction`,
          metadata
        });
        
        dayData.summary.totalInteractions++;
        dayData.summary.typeBreakdown[interaction.type] = (dayData.summary.typeBreakdown[interaction.type] || 0) + 1;
      }
      
      return Array.from(timelineMap.values()).sort((a, b) => b.date.localeCompare(a.date));
    }, 'getInteractionTimeline');
  }

  /**
   * Get interaction frequency analysis
   */
  async getInteractionFrequency(options?: {
    timeframe?: 'week' | 'month' | 'quarter' | 'year';
    groupBy?: 'contact' | 'company' | 'type';
  }): Promise<ServiceResult<{
    period: string;
    totalInteractions: number;
    averagePerPeriod: number;
    breakdown: Array<{
      category: string;
      count: number;
      percentage: number;
    }>;
    trends: {
      direction: 'increasing' | 'decreasing' | 'stable';
      changePercent: number;
    };
  }>> {
    return this.withErrorHandling(async () => {
      const { timeframe = 'month', groupBy = 'type' } = options || {};
      
      // Calculate time window
      const now = Date.now();
      const periodMs = {
        week: 7 * 24 * 60 * 60 * 1000,
        month: 30 * 24 * 60 * 60 * 1000,
        quarter: 90 * 24 * 60 * 60 * 1000,
        year: 365 * 24 * 60 * 60 * 1000
      }[timeframe];
      
      const startTime = (now - periodMs) / 1000;
      
      const interactions = await this.db!.dbAll(
        'SELECT * FROM interactions WHERE occurred_at >= ? ORDER BY occurred_at DESC',
        [startTime]
      );
      
      let breakdown: Array<{ category: string; count: number; percentage: number }> = [];
      
      if (groupBy === 'type') {
        const typeMap = new Map<string, number>();
        for (const interaction of interactions) {
          typeMap.set(interaction.type, (typeMap.get(interaction.type) || 0) + 1);
        }
        breakdown = Array.from(typeMap.entries()).map(([category, count]) => ({
          category,
          count,
          percentage: (count / interactions.length) * 100
        }));
      } else if (groupBy === 'contact') {
        const contactMap = new Map<string, number>();
        for (const interaction of interactions) {
          contactMap.set(interaction.contact_id, (contactMap.get(interaction.contact_id) || 0) + 1);
        }
        
        // Get contact names for the breakdown
        const topContactIds = Array.from(contactMap.entries())
          .sort((a, b) => b[1] - a[1])
          .slice(0, 10)
          .map(([contactId]) => contactId);
          
        for (const contactId of topContactIds) {
          const contact = await this.db!.dbGet('SELECT first_name, last_name FROM contacts WHERE id = ?', [contactId]);
          const count = contactMap.get(contactId) || 0;
          breakdown.push({
            category: contact ? `${contact.first_name} ${contact.last_name}` : contactId,
            count,
            percentage: (count / interactions.length) * 100
          });
        }
      }
      
      // Calculate trend (simplified)
      const halfPeriodStart = (now - periodMs / 2) / 1000;
      const recentInteractions = interactions.filter(i => i.occurred_at >= halfPeriodStart).length;
      const olderInteractions = interactions.length - recentInteractions;
      
      let direction: 'increasing' | 'decreasing' | 'stable' = 'stable';
      let changePercent = 0;
      
      if (olderInteractions > 0) {
        changePercent = ((recentInteractions - olderInteractions) / olderInteractions) * 100;
        if (Math.abs(changePercent) > 10) {
          direction = changePercent > 0 ? 'increasing' : 'decreasing';
        }
      }
      
      return {
        period: timeframe,
        totalInteractions: interactions.length,
        averagePerPeriod: interactions.length / (timeframe === 'week' ? 1 : timeframe === 'month' ? 4 : timeframe === 'quarter' ? 12 : 52),
        breakdown: breakdown.sort((a, b) => b.count - a.count),
        trends: {
          direction,
          changePercent: Math.round(changePercent * 100) / 100
        }
      };
    }, 'getInteractionFrequency');
  }

  // =================== Dashboard and Metrics ===================

  /**
   * Get dashboard metrics
   */
  async getDashboardMetrics(): Promise<ServiceResult<{
    networkOverview: {
      totalContacts: number;
      totalRelationships: number;
      averageRelationshipStrength: number;
      networkDensity: number;
    };
    activityMetrics: {
      interactionsThisWeek: number;
      interactionsThisMonth: number;
      mostActiveContacts: Array<{ name: string; interactions: number }>;
    };
    relationshipHealth: {
      strongRelationships: number;
      weakRelationships: number;
      dormantRelationships: number;
      atRiskRelationships: number;
    };
    actionables: Array<{
      type: 'follow_up' | 'reconnect' | 'nurture';
      priority: 'high' | 'medium' | 'low';
      description: string;
      contactId: string;
      dueDate?: string;
    }>;
  }>> {
    return this.withErrorHandling(async () => {
      // Network overview
      const totalContacts = await this.db!.dbGet('SELECT COUNT(*) as count FROM contacts');
      const totalRelationships = await this.db!.dbGet('SELECT COUNT(*) as count FROM relationship_analyses');
      const avgStrength = await this.db!.dbGet('SELECT AVG(relationship_score) as avg FROM relationship_analyses');
      
      // Activity metrics
      const weekAgo = (Date.now() - 7 * 24 * 60 * 60 * 1000) / 1000;
      const monthAgo = (Date.now() - 30 * 24 * 60 * 60 * 1000) / 1000;
      
      const weeklyInteractions = await this.db!.dbGet(
        'SELECT COUNT(*) as count FROM interactions WHERE occurred_at >= ?',
        [weekAgo]
      );
      const monthlyInteractions = await this.db!.dbGet(
        'SELECT COUNT(*) as count FROM interactions WHERE occurred_at >= ?',
        [monthAgo]
      );
      
      // Most active contacts
      const activeContacts = await this.db!.dbAll(`
        SELECT c.first_name, c.last_name, COUNT(i.id) as interaction_count
        FROM contacts c
        LEFT JOIN interactions i ON c.id = i.contact_id AND i.occurred_at >= ?
        GROUP BY c.id
        ORDER BY interaction_count DESC
        LIMIT 5
      `, [monthAgo]);
      
      const mostActiveContacts = activeContacts.map(c => ({
        name: `${c.first_name} ${c.last_name}`,
        interactions: c.interaction_count
      }));
      
      // Relationship health
      const strongRels = await this.db!.dbGet(
        'SELECT COUNT(*) as count FROM relationship_analyses WHERE relationship_score >= 0.8'
      );
      const weakRels = await this.db!.dbGet(
        'SELECT COUNT(*) as count FROM relationship_analyses WHERE relationship_score < 0.5'
      );
      const dormantRels = await this.db!.dbGet(
        'SELECT COUNT(*) as count FROM relationship_analyses WHERE analysis_date < ?',
        [new Date(Date.now() - 90 * 24 * 60 * 60 * 1000).toISOString()]
      );
      
      // Generate actionables
      const actionables: Array<{
        type: 'follow_up' | 'reconnect' | 'nurture';
        priority: 'high' | 'medium' | 'low';
        description: string;
        contactId: string;
        dueDate?: string;
      }> = [];
      
      const staleRelationships = await this.db!.dbAll(`
        SELECT c.id, c.first_name, c.last_name, ra.relationship_score, ra.analysis_date
        FROM contacts c
        JOIN relationship_analyses ra ON c.id = ra.contact_id
        WHERE ra.analysis_date < ? AND ra.relationship_score > 0.5
        ORDER BY ra.relationship_score DESC
        LIMIT 10
      `, [new Date(Date.now() - 60 * 24 * 60 * 60 * 1000).toISOString()]);
      
      for (const rel of staleRelationships) {
        actionables.push({
          type: 'reconnect',
          priority: rel.relationship_score > 0.7 ? 'high' : 'medium',
          description: `Reconnect with ${rel.first_name} ${rel.last_name} - no recent activity`,
          contactId: rel.id
        });
      }
      
      return {
        networkOverview: {
          totalContacts: totalContacts?.count || 0,
          totalRelationships: totalRelationships?.count || 0,
          averageRelationshipStrength: avgStrength?.avg || 0,
          networkDensity: totalContacts?.count > 0 ? (totalRelationships?.count || 0) / (totalContacts.count * (totalContacts.count - 1)) : 0
        },
        activityMetrics: {
          interactionsThisWeek: weeklyInteractions?.count || 0,
          interactionsThisMonth: monthlyInteractions?.count || 0,
          mostActiveContacts
        },
        relationshipHealth: {
          strongRelationships: strongRels?.count || 0,
          weakRelationships: weakRels?.count || 0,
          dormantRelationships: dormantRels?.count || 0,
          atRiskRelationships: Math.max(0, (weakRels?.count || 0) - (dormantRels?.count || 0))
        },
        actionables
      };
    }, 'getDashboardMetrics');
  }

  /**
   * Get network health metrics
   */
  async getNetworkHealthMetrics(): Promise<ServiceResult<{
    overallScore: number;
    factors: Array<{
      name: string;
      score: number;
      weight: number;
      status: 'excellent' | 'good' | 'fair' | 'poor';
      recommendations: string[];
    }>;
    trends: {
      direction: 'improving' | 'stable' | 'declining';
      changeOverTime: number;
    };
    insights: string[];
  }>> {
    return this.withErrorHandling(async () => {
      const factors: Array<{
        name: string;
        score: number;
        weight: number;
        status: 'excellent' | 'good' | 'fair' | 'poor';
        recommendations: string[];
      }> = [];
      let overallScore = 0;
      const totalWeight = 1.0;
      
      // Factor 1: Network Size (weight: 0.2)
      const contactCount = await this.db!.dbGet('SELECT COUNT(*) as count FROM contacts');
      const sizeScore = Math.min(1, (contactCount?.count || 0) / 100); // Ideal: 100+ contacts
      factors.push({
        name: 'Network Size',
        score: sizeScore,
        weight: 0.2,
        status: sizeScore > 0.8 ? 'excellent' : sizeScore > 0.6 ? 'good' : sizeScore > 0.3 ? 'fair' : 'poor' as const,
        recommendations: sizeScore < 0.5 ? ['Focus on expanding your network', 'Attend networking events', 'Connect with colleagues'] : []
      });
      overallScore += sizeScore * 0.2;
      
      // Factor 2: Relationship Strength (weight: 0.3)
      const avgStrength = await this.db!.dbGet('SELECT AVG(relationship_score) as avg FROM relationship_analyses');
      const strengthScore = avgStrength?.avg || 0;
      factors.push({
        name: 'Relationship Quality',
        score: strengthScore,
        weight: 0.3,
        status: strengthScore > 0.8 ? 'excellent' : strengthScore > 0.6 ? 'good' : strengthScore > 0.4 ? 'fair' : 'poor' as const,
        recommendations: strengthScore < 0.6 ? ['Deepen existing relationships', 'Schedule regular check-ins', 'Provide value to your network'] : []
      });
      overallScore += strengthScore * 0.3;
      
      // Factor 3: Activity Level (weight: 0.3)
      const monthAgo = (Date.now() - 30 * 24 * 60 * 60 * 1000) / 1000;
      const recentInteractions = await this.db!.dbGet(
        'SELECT COUNT(*) as count FROM interactions WHERE occurred_at >= ?',
        [monthAgo]
      );
      const activityScore = Math.min(1, (recentInteractions?.count || 0) / 50); // Ideal: 50+ interactions/month
      factors.push({
        name: 'Activity Level',
        score: activityScore,
        weight: 0.3,
        status: activityScore > 0.8 ? 'excellent' : activityScore > 0.6 ? 'good' : activityScore > 0.3 ? 'fair' : 'poor' as const,
        recommendations: activityScore < 0.5 ? ['Increase interaction frequency', 'Set up regular touchpoints', 'Be more proactive in communication'] : []
      });
      overallScore += activityScore * 0.3;
      
      // Factor 4: Network Diversity (weight: 0.2)
      const orgCount = await this.db!.dbGet(
        'SELECT COUNT(DISTINCT organization) as count FROM contacts WHERE organization IS NOT NULL'
      );
      const diversityScore = Math.min(1, (orgCount?.count || 0) / 20); // Ideal: 20+ organizations
      factors.push({
        name: 'Network Diversity',
        score: diversityScore,
        weight: 0.2,
        status: diversityScore > 0.8 ? 'excellent' : diversityScore > 0.6 ? 'good' : diversityScore > 0.3 ? 'fair' : 'poor' as const,
        recommendations: diversityScore < 0.5 ? ['Connect across industries', 'Diversify professional circles', 'Join different professional groups'] : []
      });
      overallScore += diversityScore * 0.2;
      
      // Generate insights
      const insights = [
        `Your network health score is ${Math.round(overallScore * 100)}%`,
        factors.length > 0 ? `Strongest area: ${factors.reduce((max, f) => f.score > max.score ? f : max).name}` : 'No data available',
        factors.length > 0 ? `Area for improvement: ${factors.reduce((min, f) => f.score < min.score ? f : min).name}` : 'No data available'
      ];
      
      return {
        overallScore,
        factors,
        trends: {
          direction: 'stable' as const, // Simplified - would need historical data
          changeOverTime: 0
        },
        insights
      };
    }, 'getNetworkHealthMetrics');
  }

  // =================== Recommendations ===================

  /**
   * Get connection recommendations
   */
  async getConnectionRecommendations(contactId: string, options?: {
    limit?: number;
    criteria?: 'mutual_connections' | 'similar_industry' | 'complementary_skills';
  }): Promise<ServiceResult<Array<{
    contact: Contact;
    score: number;
    reasoning: string;
    mutualConnections: Array<{ id: string; name: string }>;
    actionSuggestion: string;
  }>>> {
    return this.withErrorHandling(async () => {
      const { limit = 10, criteria = 'mutual_connections' } = options || {};
      
      const targetContact = await this.db!.dbGet('SELECT * FROM contacts WHERE id = ?', [contactId]);
      if (!targetContact) {
        throw new Error('Target contact not found');
      }
      
      const allContacts = await this.db!.dbAll('SELECT * FROM contacts WHERE id != ?', [contactId]);
      const recommendations: Array<{
        contact: Contact;
        score: number;
        reasoning: string;
        mutualConnections: Array<{ id: string; name: string }>;
        actionSuggestion: string;
      }> = [];
      
      for (const contact of allContacts) {
        let score = 0;
        let reasoning = '';
        const mutualConnections: Array<{ id: string; name: string }> = [];
        
        // Calculate score based on criteria
        if (criteria === 'mutual_connections') {
          // Find mutual connections (simplified)
          const targetRels = await this.db!.dbAll(
            'SELECT contact_id FROM relationship_analyses WHERE contact_id = ?',
            [contactId]
          );
          const candidateRels = await this.db!.dbAll(
            'SELECT contact_id FROM relationship_analyses WHERE contact_id = ?',
            [contact.id]
          );
          
          const targetConnections = new Set(targetRels.map(r => r.contact_id));
          const mutualCount = candidateRels.filter(r => targetConnections.has(r.contact_id)).length;
          
          score = Math.min(1, mutualCount * 0.2);
          reasoning = `${mutualCount} mutual connections`;
          
        } else if (criteria === 'similar_industry') {
          if (targetContact.organization && contact.organization && 
              targetContact.organization === contact.organization) {
            score = 0.8;
            reasoning = `Works at same company: ${contact.organization}`;
          } else if (targetContact.industry && contact.industry && 
                     targetContact.industry === contact.industry) {
            score = 0.6;
            reasoning = `Works in same industry: ${contact.industry}`;
          } else {
            score = 0.1;
            reasoning = 'Different industry/company';
          }
        }
        
        // Only include recommendations with meaningful scores
        if (score > 0.2) {
          recommendations.push({
            contact,
            score,
            reasoning,
            mutualConnections,
            actionSuggestion: `Consider connecting with ${contact.first_name} ${contact.last_name} - ${reasoning.toLowerCase()}`
          });
        }
      }
      
      // Sort by score and limit results
      recommendations.sort((a, b) => b.score - a.score);
      return recommendations.slice(0, limit);
    }, 'getConnectionRecommendations');
  }

  /**
   * Get engagement suggestions
   */
  async getEngagementSuggestions(options?: {
    limit?: number;
    urgency?: 'high' | 'medium' | 'low';
  }): Promise<ServiceResult<Array<{
    contact: Contact;
    suggestion: string;
    urgency: 'high' | 'medium' | 'low';
    reasoning: string;
    lastInteraction?: string;
    actionType: 'follow_up' | 'check_in' | 'share_content' | 'schedule_meeting';
  }>>> {
    return this.withErrorHandling(async () => {
      const { limit = 20, urgency } = options || {};
      
      const suggestions: Array<{
        contact: Contact;
        suggestion: string;
        urgency: 'high' | 'medium' | 'low';
        reasoning: string;
        lastInteraction?: string;
        actionType: 'follow_up' | 'check_in' | 'share_content' | 'schedule_meeting';
      }> = [];
      
      // Get contacts with relationship data
      const contactsWithRels = await this.db!.dbAll(`
        SELECT c.*, ra.relationship_score, ra.analysis_date, ra.last_contacted
        FROM contacts c
        LEFT JOIN relationship_analyses ra ON c.id = ra.contact_id
        ORDER BY ra.relationship_score DESC
      `);
      
      for (const contact of contactsWithRels) {
        const lastContacted = contact.last_contacted ? new Date(contact.last_contacted) : null;
        const daysSinceContact = lastContacted 
          ? Math.floor((Date.now() - lastContacted.getTime()) / (1000 * 60 * 60 * 24))
          : 999;
        
        let suggestionUrgency: 'high' | 'medium' | 'low' = 'low';
        let suggestion = '';
        let reasoning = '';
        let actionType: 'follow_up' | 'check_in' | 'share_content' | 'schedule_meeting' = 'check_in';
        
        // High-value contacts not contacted recently
        if (contact.relationship_score > 0.7 && daysSinceContact > 30) {
          suggestionUrgency = 'high';
          suggestion = `Reach out to ${contact.first_name} - it's been ${daysSinceContact} days`;
          reasoning = 'Strong relationship that needs maintenance';
          actionType = 'follow_up';
        } 
        // Medium-value contacts
        else if (contact.relationship_score > 0.5 && daysSinceContact > 60) {
          suggestionUrgency = 'medium';
          suggestion = `Check in with ${contact.first_name} ${contact.last_name}`;
          reasoning = 'Good relationship that could be strengthened';
          actionType = 'check_in';
        }
        // Newer or weaker relationships
        else if (contact.relationship_score < 0.5 && daysSinceContact > 14) {
          suggestionUrgency = 'medium';
          suggestion = `Share something valuable with ${contact.first_name}`;
          reasoning = 'Opportunity to build relationship';
          actionType = 'share_content';
        }
        
        // Filter by urgency if specified
        if (!urgency || urgency === suggestionUrgency) {
          if (suggestion) {
            suggestions.push({
              contact,
              suggestion,
              urgency: suggestionUrgency,
              reasoning,
              lastInteraction: contact.last_contacted,
              actionType
            });
          }
        }
      }
      
      // Sort by urgency (high first) and relationship score
      const urgencyOrder = { high: 3, medium: 2, low: 1 };
      suggestions.sort((a, b) => {
        if (urgencyOrder[a.urgency] !== urgencyOrder[b.urgency]) {
          return urgencyOrder[b.urgency] - urgencyOrder[a.urgency];
        }
        return (b.contact.relationship_score || 0) - (a.contact.relationship_score || 0);
      });
      
      return suggestions.slice(0, limit);
    }, 'getEngagementSuggestions');
  }

  /**
   * Update relationship metadata
   */
  async updateRelationshipMetadata(relationshipId: string, metadata: any): Promise<ServiceResult<any>> {
    return this.withErrorHandling(async () => {
      const existing = await this.db!.dbGet(
        'SELECT * FROM relationship_analyses WHERE id = ?',
        [relationshipId]
      );
      
      if (!existing) {
        throw new Error('Relationship not found');
      }
      
      const updatedMetadata = {
        ...JSON.parse(existing.raw_analysis_data || '{}'),
        ...metadata,
        updated_at: Math.floor(Date.now() / 1000)
      };
      
      await this.db!.dbRun(
        'UPDATE relationship_analyses SET raw_analysis_data = ?, updated_at = ? WHERE id = ?',
        [JSON.stringify(updatedMetadata), Math.floor(Date.now() / 1000), relationshipId]
      );
      
      return { success: true, metadata: updatedMetadata };
    }, 'updateRelationshipMetadata');
  }

  /**
   * Record interaction between contacts
   */
  async recordInteraction(data: {
    fromContactId: string;
    toContactId: string;
    interactionType: string;
    metadata?: any;
  }): Promise<ServiceResult<any>> {
    return this.withErrorHandling(async () => {
      const interactionId = uuidv4();
      const timestamp = Math.floor(Date.now() / 1000);
      
      await this.db!.dbRun(
        `INSERT INTO interactions (id, contact_id, type, occurred_at, metadata)
         VALUES (?, ?, ?, ?, ?)`,
        [
          interactionId,
          data.fromContactId,
          data.interactionType,
          timestamp,
          JSON.stringify({
            ...data.metadata,
            related_contact: data.toContactId,
            direction: 'outbound'
          })
        ]
      );
      
      // Also record the reverse interaction
      if (data.fromContactId !== data.toContactId) {
        await this.db!.dbRun(
          `INSERT INTO interactions (id, contact_id, type, occurred_at, metadata)
           VALUES (?, ?, ?, ?, ?)`,
          [
            uuidv4(),
            data.toContactId,
            data.interactionType,
            timestamp,
            JSON.stringify({
              ...data.metadata,
              related_contact: data.fromContactId,
              direction: 'inbound'
            })
          ]
        );
      }
      
      logger.info('Interaction recorded', {
        fromContactId: data.fromContactId,
        toContactId: data.toContactId,
        type: data.interactionType
      });
      
      return { interactionId, timestamp };
    }, 'recordInteraction');
  }

  private async extractCommunicationStats(contactId: string): Promise<CommunicationStats> {
    try {
      const interactions = await this.db!.dbAll(
        'SELECT type, occurred_at, metadata FROM interactions WHERE contact_id = ? ORDER BY occurred_at DESC',
        [contactId]
      ) as Array<{ type: string; occurred_at: number; metadata: string }>;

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

      let emailsSent = 0;
      let emailsReceived = 0;
      let meetings = 0;
      const emailThreads = new Set<string>();

      interactions.forEach((interaction) => {
        try {
          const metadata = JSON.parse(interaction.metadata || '{}');
          
          switch (interaction.type) {
            case 'email_sent':
              emailsSent++;
              if (metadata.subject) {
                emailThreads.add(metadata.subject.replace(/^Re:\s*/i, ''));
              }
              break;
            case 'email_received':
              emailsReceived++;
              if (metadata.subject) {
                emailThreads.add(metadata.subject.replace(/^Re:\s*/i, ''));
              }
              break;
            case 'meeting':
              meetings++;
              break;
          }
        } catch {
          // Skip malformed metadata
        }
      });

      const mostRecentInteraction = interactions[0];
      const lastContactDaysAgo = Math.floor(
        (Date.now() / 1000 - mostRecentInteraction.occurred_at) / 86400
      );

      const totalEmails = emailsSent + emailsReceived;
      const responseRate = totalEmails > 0 ? Math.round((emailsReceived / totalEmails) * 100) : 0;

      return {
        email_threads: emailThreads.size,
        replies_sent: emailsSent,
        replies_received: emailsReceived,
        meeting_count: meetings,
        communication_frequency: totalEmails + meetings,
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

  private async getContactHistory(contactId: string): Promise<ContactHistoryBlock[]> {
    try {
      const interactions = await this.db!.dbAll(
        'SELECT type, occurred_at, metadata FROM interactions WHERE contact_id = ? ORDER BY occurred_at DESC LIMIT 50',
        [contactId]
      ) as Array<{ type: string; occurred_at: number; metadata: string }>;

      return interactions?.map(interaction => ({
        type: interaction.type,
        occurred_at: interaction.occurred_at,
        metadata: interaction.metadata
      })) || [];
    } catch (error) {
      logger.error('Error getting contact history:', { error: String(error) });
      return [];
    }
  }

  private async generateLLMAnalysis(
    contact: Contact,
    history: ContactHistoryBlock[],
    stats: CommunicationStats
  ): Promise<ServiceResult<any>> {
    try {
      if (!this.aiService) {
        return { success: false, error: 'AI service not available' };
      }

      const prompt = this.buildAnalysisPrompt(contact, history, stats);

      const response = await this.aiService.generateResponse(prompt, {
        temperature: 0.3,
        maxTokens: 2000,
        useLocal: true,
        metadata: {
          contactId: contact.id,
          contactEmail: contact.email,
          feature: 'relationship_intelligence',
          operation: 'analyze_relationship',
          communicationStats: stats,
          historyItemCount: history.length
        },
        tags: ['relationship-analysis', 'communication-scoring', 'ai-insights']
      });

      if (!response.success || !response.data?.response) {
        return { success: false, error: response.error || 'No response from AI service' };
      }

      // Parse the LLM response
      try {
        let responseText = response.data.response;
        
        // Extract JSON from markdown code blocks if present
        const jsonMatch = responseText.match(/```(?:json)?\n?(.*?)\n?```/s);
        if (jsonMatch) {
          responseText = jsonMatch[1];
        }

        const analysisResults = JSON.parse(responseText);
        
        // Handle array response (get first item)
        const analysis = Array.isArray(analysisResults) ? analysisResults[0] : analysisResults;

        return { success: true, data: analysis };
      } catch (parseError) {
        logger.error('Failed to parse LLM response:', { error: String(parseError) });
        return { success: false, error: 'Invalid LLM response format' };
      }
    } catch (error) {
      logger.error('Error generating LLM analysis:', { error: String(error) });
      return { success: false, error: 'LLM analysis failed' };
    }
  }

  private buildAnalysisPrompt(contact: Contact, history: ContactHistoryBlock[], stats: CommunicationStats): string {
    const historyText = history.map(h => {
      const metadata = JSON.parse(h.metadata || '{}');
      const date = new Date(h.occurred_at * 1000).toISOString().split('T')[0];
      return `${date}: ${h.type} - ${metadata.subject || metadata.title || 'No details'}`;
    }).join('\n');

    return `You are an assistant that analyzes communication history and relationship strength for professional contacts.

### Contact Information:
Name: ${contact.first_name} ${contact.last_name}
Email: ${contact.email}
Organization: ${contact.organization || 'Unknown'}

### Communication Statistics:
- Email threads: ${stats.email_threads}
- Emails sent: ${stats.replies_sent}
- Emails received: ${stats.replies_received}
- Meetings: ${stats.meeting_count}
- Last contact: ${stats.last_contact_days_ago} days ago
- Response rate: ${stats.response_rate}%

### Contact History:
${historyText || 'No interaction history available'}

Please analyze this contact's relationship strength and provide recommendations.

### Output Format:
Return your analysis as JSON in this exact format:
[{
  "name": "Contact Name",
  "email": "contact@email.com",
  "relationship_score": 0.85,
  "relationship_label": "Strong",
  "last_contacted": "YYYY-MM-DD",
  "next_action": "Specific recommended action"
}]

Relationship scores should be 0.0-1.0 where:
- 0.8-1.0 = ${i18n.t('relationships.labels.strong')}
- 0.5-0.7 = ${i18n.t('relationships.labels.moderate')}
- 0.2-0.4 = ${i18n.t('relationships.labels.weak')}
- 0.0-0.1 = ${i18n.t('relationships.labels.inactive')}

Focus on communication patterns, response rates, and engagement levels to determine relationship strength.`;
  }

  private generateInsights(stats: CommunicationStats, _llmData: any): Insights {
    const insights: Insights = {
      strongest_indicator: '',
      concerns: [],
      opportunities: [],
      relationship_trend: 'stable',
      engagement_level: 'medium'
    };

    // Determine strongest indicator
    if (stats.meeting_count >= 5) {
      insights.strongest_indicator = i18n.t('relationships.insights.highMeetingFrequency');
      insights.engagement_level = 'high';
    } else if (stats.response_rate >= 70) {
      insights.strongest_indicator = i18n.t('relationships.insights.highResponseRate');
      insights.engagement_level = 'high';
    } else if (stats.communication_frequency >= 10) {
      insights.strongest_indicator = i18n.t('relationships.insights.regularCommunication');
    } else {
      insights.strongest_indicator = i18n.t('relationships.insights.limitedData');
      insights.engagement_level = 'low';
    }

    // Identify concerns
    if (stats.last_contact_days_ago > 90) {
      insights.concerns.push(i18n.t('relationships.insights.noRecentCommunication'));
    }
    if (stats.response_rate < 30) {
      insights.concerns.push(i18n.t('relationships.insights.lowResponseRate'));
    }

    // Identify opportunities
    if (stats.response_rate >= 70) {
      insights.opportunities.push(i18n.t('relationships.insights.strongFoundation'));
    }
    if (stats.meeting_count > 0) {
      insights.opportunities.push(i18n.t('relationships.insights.meetingPotential'));
    }

    return insights;
  }

  private async storeAnalysis(analysis: RelationshipAnalysis): Promise<void> {
    try {
      await this.db!.dbRun(`
        INSERT OR REPLACE INTO relationship_analyses (
          id, contact_id, relationship_score, relationship_label, next_action,
          analysis_date, communication_stats, insights, raw_analysis_data,
          llm_confidence, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `, [
        analysis.id,
        analysis.contact_id,
        analysis.relationship_score,
        analysis.relationship_label,
        analysis.next_action,
        Math.floor(new Date(analysis.analysis_date).getTime() / 1000),
        JSON.stringify(analysis.communication_stats),
        JSON.stringify(analysis.insights),
        analysis.raw_analysis_data ? JSON.stringify(analysis.raw_analysis_data) : null,
        analysis.llm_confidence,
        analysis.created_at,
        analysis.updated_at
      ]);
    } catch (error) {
      logger.error('Error storing relationship analysis:', { error: String(error) });
      throw error;
    }
  }
}

export default RelationshipIntelligenceService; 