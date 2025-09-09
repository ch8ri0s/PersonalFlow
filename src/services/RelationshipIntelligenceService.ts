import DatabaseService from './database';
import AIService from './AIService';
import ContactService from './ContactService';
import { GmailService } from './gmail/index';
import { ServiceResult } from '../types/services';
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
  aiService: AIService;
  contactService: ContactService;
  gmailService: GmailService;
}

class RelationshipIntelligenceService {
  private db: DatabaseService;
  private aiService?: AIService;
  private contactService?: ContactService;
  private gmailService?: GmailService;

  constructor(db: DatabaseService) {
    this.db = db;
  }

  async initialize(): Promise<void> {
    try {
      logger.info('Initializing RelationshipIntelligenceService');
      // Service initialization logic if needed
    } catch (error) {
      logger.error('Failed to initialize RelationshipIntelligenceService:', { error: String(error) });
      throw error;
    }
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
      const row = await this.db.dbGet(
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
      const countsRow = await this.db.dbGet(`
        SELECT 
          COUNT(*) as total,
          SUM(CASE WHEN relationship_label = 'Strong' THEN 1 ELSE 0 END) as strong,
          SUM(CASE WHEN relationship_label = 'Moderate' THEN 1 ELSE 0 END) as moderate,
          SUM(CASE WHEN relationship_label = 'Weak' THEN 1 ELSE 0 END) as weak,
          SUM(CASE WHEN relationship_label = 'Inactive' THEN 1 ELSE 0 END) as inactive
        FROM relationship_analyses
      `) as Record<string, any>;

      // Get recent analyses
      const recentAnalyses = await this.db.dbAll(`
        SELECT ra.*, c.first_name, c.last_name
        FROM relationship_analyses ra
        LEFT JOIN contacts c ON ra.contact_id = c.id
        ORDER BY ra.created_at DESC
        LIMIT 10
      `) as Record<string, any>[];

      // Get top action items
      const actionItems = await this.db.dbAll(`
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

  private async extractCommunicationStats(contactId: string): Promise<CommunicationStats> {
    try {
      const interactions = await this.db.dbAll(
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
      const interactions = await this.db.dbAll(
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
      await this.db.dbRun(`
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