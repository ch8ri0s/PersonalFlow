import { BaseService } from '../BaseService';
import { DatabaseService } from '../../types/services';
import { ServiceResult } from '../../types/services';
import { Contact } from '../../types/database';
import { v4 as uuidv4 } from 'uuid';
import { logger } from '../../utils/logger';
import i18n from '../../renderer/src/i18n';
import { IRelationshipAnalyzer } from './interfaces/IRelationshipAnalyzer';
import { ICommunicationStatsCalculator } from './interfaces/ICommunicationStatsCalculator';
import { IRelationshipMetricsStore } from './interfaces/IRelationshipMetricsStore';
import {
  RelationshipAnalysis,
  CommunicationStats,
  ContactHistoryBlock,
  Insights
} from './types';

interface ServiceDependencies {
  communicationStats: ICommunicationStatsCalculator;
  metricsStore: IRelationshipMetricsStore;
  aiService?: any;
  contactService?: any;
}

export class RelationshipAnalyzer extends BaseService implements IRelationshipAnalyzer {
  private communicationStats: ICommunicationStatsCalculator;
  private metricsStore: IRelationshipMetricsStore;
  private aiService?: any;
  private contactService?: any;

  constructor(
    db: DatabaseService,
    dependencies: ServiceDependencies
  ) {
    super('RelationshipAnalyzer', db);
    this.communicationStats = dependencies.communicationStats;
    this.metricsStore = dependencies.metricsStore;
    this.aiService = dependencies.aiService;
    this.contactService = dependencies.contactService;
  }

  protected async initializeService(): Promise<void> {
    logger.info('RelationshipAnalyzer initialized');
  }

  setServices(services: { aiService?: any; contactService?: any }): void {
    this.aiService = services.aiService;
    this.contactService = services.contactService;
  }

  getRelationshipLabel(score: number): 'Strong' | 'Moderate' | 'Weak' | 'Inactive' {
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
      const communicationStats = await this.communicationStats.extractCommunicationStats(contactId);

      // Get contact history for LLM analysis
      const historyBlocks = await this.communicationStats.getContactHistory(contactId);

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
        relationship_label: this.getRelationshipLabel(relationshipScore),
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
      await this.metricsStore.storeAnalysis(analysis);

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

  async generateLLMAnalysis(
    contact: Contact,
    history: ContactHistoryBlock[],
    stats: CommunicationStats
  ): Promise<ServiceResult<any>> {
    try {
      if (!this.aiService) {
        return { success: false, error: 'AI service not available' };
      }

      const prompt = this.buildAnalysisPrompt(contact, history, stats);

      const response = await this.aiService.processRelationshipAnalysis({
        prompt,
        contactId: contact.id
      });

      if (!response.success || !response.data?.response) {
        return { success: false, error: 'Failed to get LLM analysis' };
      }

      // Parse the LLM response
      let analysisData;
      try {
        const responseText = response.data.response;
        const jsonMatch = responseText.match(/\{[\s\S]*\}/);
        if (jsonMatch) {
          analysisData = JSON.parse(jsonMatch[0]);
        } else {
          analysisData = {
            relationship_score: 0.5,
            next_action: 'Continue regular engagement',
            confidence: 0.7
          };
        }
      } catch (parseError) {
        logger.error('Error parsing LLM response:', { error: String(parseError) });
        analysisData = {
          relationship_score: 0.5,
          next_action: 'Continue regular engagement',
          confidence: 0.7
        };
      }

      return { success: true, data: analysisData };
    } catch (error) {
      logger.error('Error in LLM analysis:', { error: String(error) });
      return { success: false, error: 'Failed to generate LLM analysis' };
    }
  }

  buildAnalysisPrompt(
    contact: Contact,
    history: ContactHistoryBlock[],
    stats: CommunicationStats
  ): string {
    const recentHistory = history.slice(0, 10).map(h => {
      const date = new Date(h.occurred_at * 1000).toISOString().split('T')[0];
      return `${date}: ${h.type}`;
    }).join('\n');

    return `
Analyze the professional relationship with ${contact.first_name} ${contact.last_name}.

Contact Information:
- Name: ${contact.first_name} ${contact.last_name}
- Organization: ${contact.organization || 'N/A'}
- Job Title: ${contact.job_title || 'N/A'}

Communication Statistics:
- Email threads: ${stats.email_threads}
- Meetings: ${stats.meeting_count}
- Response rate: ${stats.response_rate.toFixed(1)}%
- Last contact: ${stats.last_contact_days_ago} days ago
- Communication frequency: ${stats.communication_frequency.toFixed(2)} interactions/day

Recent Interaction History:
${recentHistory || 'No recent interactions'}

Based on this data, provide a JSON response with:
{
  "relationship_score": <number between 0-1>,
  "relationship_strength": "<Strong/Moderate/Weak/Inactive>",
  "last_contacted": "<ISO date string or null>",
  "next_action": "<specific recommended action>",
  "analysis_summary": "<brief summary of relationship status>",
  "confidence": <number between 0-1>
}`;
  }

  generateInsights(stats: CommunicationStats, _llmData: any): Insights {
    const concerns: string[] = [];
    const opportunities: string[] = [];
    let strongestIndicator = 'Regular communication pattern';
    let relationshipTrend: 'improving' | 'stable' | 'declining' = 'stable';
    let engagementLevel: 'high' | 'medium' | 'low' = 'medium';

    // Analyze strongest indicators
    if (stats.meeting_count >= 5) {
      strongestIndicator = 'High meeting frequency';
      engagementLevel = 'high';
    } else if (stats.response_rate >= 80) {
      strongestIndicator = 'Excellent email response rate';
      engagementLevel = 'high';
    } else if (stats.last_contact_days_ago <= 7) {
      strongestIndicator = 'Recent active engagement';
    }

    // Identify concerns
    if (stats.last_contact_days_ago > 90) {
      concerns.push('No contact in over 90 days');
      relationshipTrend = 'declining';
    }
    if (stats.response_rate < 30) {
      concerns.push('Low email response rate');
    }

    // Identify opportunities
    if (stats.response_rate >= 70) {
      opportunities.push('Strong email engagement - consider deeper collaboration');
    }
    if (stats.meeting_count > 0) {
      opportunities.push('Meeting history shows trust - explore partnership opportunities');
    }

    // Determine engagement level
    if (stats.communication_frequency > 0.5 || stats.meeting_count > 3) {
      engagementLevel = 'high';
    } else if (stats.communication_frequency < 0.1 && stats.last_contact_days_ago > 60) {
      engagementLevel = 'low';
      relationshipTrend = 'declining';
    }

    return {
      strongest_indicator: strongestIndicator,
      concerns,
      opportunities,
      relationship_trend: relationshipTrend,
      engagement_level: engagementLevel
    };
  }
}