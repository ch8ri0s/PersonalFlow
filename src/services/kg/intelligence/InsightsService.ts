// SPDX-License-Identifier: EUPL-1.2
/**
 * InsightsService - Specialized service for generating and storing entity insights
 *
 * This service handles:
 * - Generating insights about entities and their relationships
 * - Analyzing relationship patterns and data completeness
 * - Storing insights as observations in the knowledge graph
 * - Providing actionable recommendations based on insights
 * - Determining required fields for different entity types
 *
 * Part of the IntelligenceService facade architecture
 */

import { BaseService } from '../../BaseService';
import type { ServiceResult } from '../../../types/services';
import type { DatabaseService } from '../../../types/services';
import type { EntityType } from '../EntityService.types';
import type { InsightGeneration } from '../IntelligenceService.types';
import { safeExecute } from '../../../utils/modernErrorHandling';
import * as crypto from 'crypto';

export class InsightsService extends BaseService {
  constructor(
    db: DatabaseService,
    private entityService: any, // Will be injected
    private searchService: any // Will be injected
  ) {
    super('InsightsService', db);
  }

  protected async initializeService(): Promise<void> {
    // Initialize any services if needed
  }

  /**
   * Generate insights about entities and their relationships
   */
  async generateInsights(
    entity_id: string
  ): Promise<ServiceResult<InsightGeneration[]>> {
    return safeExecute(
      async () => {
        const insights: InsightGeneration[] = [];

        // Get entity and its network
        const entityResult = await this.entityService.getEntity(entity_id);
        if (!entityResult.data) return insights;

        const entity = entityResult.data;

        // Get entity network for analysis
        const networkResult = await this.searchService.getEntityNetwork(
          entity_id,
          2
        );
        if (!networkResult.data) return insights;

        const network = networkResult.data;

        // Generate entity-type specific insights
        if (entity.type === 'Contact') {
          this.generateContactInsights(entity_id, entity, network, insights);
        } else if (entity.type === 'Company') {
          this.generateCompanyInsights(entity_id, entity, network, insights);
        }

        // Generate general insights
        this.generateDataCompletenessInsight(entity_id, entity, insights);
        this.generateOutdatedInfoInsight(entity_id, entity, insights);

        return insights;
      },
      {
        service: this.serviceName,
        operation: 'generateInsights',
      }
    );
  }

  /**
   * Generate insights specific to Contact entities
   */
  private generateContactInsights(
    entity_id: string,
    entity: any,
    network: any,
    insights: InsightGeneration[]
  ): void {
    this.analyzeEmailAddresses(entity_id, network, insights);
    this.analyzeCompanyRelationships(entity_id, network, insights);
    this.analyzeInteractionFrequency(entity_id, network, insights);
    this.analyzePhoneNumbers(entity_id, network, insights);
    this.analyzeSocialProfiles(entity_id, entity, network, insights);
  }

  /**
   * Generate insights specific to Company entities
   */
  private generateCompanyInsights(
    entity_id: string,
    entity: any,
    network: any,
    insights: InsightGeneration[]
  ): void {
    this.analyzeEmployeeRelationships(entity_id, network, insights);
    this.analyzeCompanyDetailsCompleteness(entity_id, entity, insights);
  }

  /**
   * Analyze email addresses for contact insights
   */
  private analyzeEmailAddresses(
    entity_id: string,
    network: any,
    insights: InsightGeneration[]
  ): void {
    const emailRelations = network.relations.filter(
      (r: any) => r.relation_type === 'has_email'
    );

    if (emailRelations.length > 1) {
      insights.push({
        entity_id,
        insight_type: 'pattern',
        description:
          'Contact has multiple email addresses, possibly personal and work',
        confidence: 0.8,
        evidence: emailRelations,
        actionable: true,
        recommendations: [
          'Categorize emails as personal/work',
          'Set primary email preference',
        ],
      });
    }
  }

  /**
   * Analyze company relationships for contact insights
   */
  private analyzeCompanyRelationships(
    entity_id: string,
    network: any,
    insights: InsightGeneration[]
  ): void {
    const companyRelations = network.relations.filter(
      (r: any) => r.relation_type === 'works_at'
    );

    if (companyRelations.length > 1) {
      insights.push({
        entity_id,
        insight_type: 'behavior',
        description: 'Contact has worked at multiple companies',
        confidence: 0.9,
        evidence: companyRelations,
        actionable: true,
        recommendations: [
          'Update current employment status',
          'Track career progression',
        ],
      });
    }
  }

  /**
   * Analyze interaction frequency for contact insights
   */
  private analyzeInteractionFrequency(
    entity_id: string,
    network: any,
    insights: InsightGeneration[]
  ): void {
    const meetings = network.connected_entities.filter(
      (e: any) => e.type === 'Meeting'
    );

    if (meetings.length > 5) {
      insights.push({
        entity_id,
        insight_type: 'behavior',
        description: 'High interaction frequency - important contact',
        confidence: 0.85,
        evidence: meetings,
        actionable: true,
        recommendations: ['Consider VIP status', 'Set up regular check-ins'],
      });
    }
  }

  /**
   * Analyze phone numbers for contact insights
   */
  private analyzePhoneNumbers(
    entity_id: string,
    network: any,
    insights: InsightGeneration[]
  ): void {
    const phoneRelations = network.relations.filter(
      (r: any) => r.relation_type === 'has_phone'
    );

    if (phoneRelations.length === 0) {
      insights.push({
        entity_id,
        insight_type: 'pattern',
        description: 'No phone number on file',
        confidence: 1.0,
        evidence: [],
        actionable: true,
        recommendations: ['Request phone number for better contact'],
      });
      return;
    }

    if (phoneRelations.length > 2) {
      insights.push({
        entity_id,
        insight_type: 'pattern',
        description: 'Multiple phone numbers detected',
        confidence: 0.9,
        evidence: phoneRelations,
        actionable: true,
        recommendations: [
          'Verify which number is primary',
          'Label phone numbers (mobile, work, home)',
        ],
      });
    }
  }

  /**
   * Analyze social profiles for contact insights
   */
  private analyzeSocialProfiles(
    entity_id: string,
    entity: any,
    network: any,
    insights: InsightGeneration[]
  ): void {
    const socialRelations = network.relations.filter(
      (r: any) =>
        r.relation_type === 'has_social_profile' || r.properties?.platform
    );
    const entityProps = entity.properties || {};

    if (socialRelations.length === 0 && entityProps.company) {
      insights.push({
        entity_id,
        insight_type: 'preference',
        description: 'Professional contact without LinkedIn profile',
        confidence: 0.7,
        evidence: [],
        actionable: true,
        recommendations: [
          'Search for LinkedIn profile',
          'Add social media connections',
        ],
      });
    }
  }

  /**
   * Analyze employee relationships for company insights
   */
  private analyzeEmployeeRelationships(
    entity_id: string,
    network: any,
    insights: InsightGeneration[]
  ): void {
    const employeeRelations = network.relations.filter(
      (r: any) => r.relation_type === 'works_at' && r.to_entity_id === entity_id
    );

    if (employeeRelations.length === 0) {
      insights.push({
        entity_id,
        insight_type: 'pattern',
        description: 'Company has no linked employees',
        confidence: 1.0,
        evidence: [],
        actionable: true,
        recommendations: [
          'Add employee contacts',
          'Link existing contacts to this company',
        ],
      });
      return;
    }

    if (employeeRelations.length > 10) {
      insights.push({
        entity_id,
        insight_type: 'trend',
        description: `Key account with ${employeeRelations.length} known contacts`,
        confidence: 0.95,
        evidence: employeeRelations.slice(0, 5),
        actionable: true,
        recommendations: [
          'Create organization chart',
          'Map key stakeholders',
          'Set up account management strategy',
        ],
      });
    }
  }

  /**
   * Analyze company details completeness
   */
  private analyzeCompanyDetailsCompleteness(
    entity_id: string,
    entity: any,
    insights: InsightGeneration[]
  ): void {
    const props = entity.properties || {};
    const hasWebsite = !!props.website;
    const hasIndustry = !!props.industry;
    const hasSize = !!props.size || !!props.employee_count;

    if (!hasWebsite || !hasIndustry || !hasSize) {
      const missingFields: string[] = [];
      if (!hasWebsite) missingFields.push('website');
      if (!hasIndustry) missingFields.push('industry');
      if (!hasSize) missingFields.push('company size');

      insights.push({
        entity_id,
        insight_type: 'pattern',
        description: `Missing company information: ${missingFields.join(', ')}`,
        confidence: 1.0,
        evidence: missingFields,
        actionable: true,
        recommendations: [
          'Research company details online',
          'Update company profile for better context',
        ],
      });
    }
  }

  /**
   * Generate data completeness insights
   */
  private generateDataCompletenessInsight(
    entity_id: string,
    entity: any,
    insights: InsightGeneration[]
  ): void {
    const requiredFields = this.getRequiredFieldsForEntity(entity.type);
    const entityProperties = entity.properties || {};
    const missingFields = requiredFields.filter(
      (field) => !entityProperties[field]
    );

    if (missingFields.length > 0) {
      insights.push({
        entity_id,
        insight_type: 'pattern',
        description: `Missing ${missingFields.length} key data fields`,
        confidence: 1.0,
        evidence: missingFields,
        actionable: true,
        recommendations: [`Collect missing data: ${missingFields.join(', ')}`],
      });
    }
  }

  /**
   * Generate outdated information insights
   */
  private generateOutdatedInfoInsight(
    entity_id: string,
    entity: any,
    insights: InsightGeneration[]
  ): void {
    if (!entity.updated_at) return;

    const daysSinceUpdate = Math.floor(
      (Date.now() - new Date(entity.updated_at).getTime()) /
        (1000 * 60 * 60 * 24)
    );

    if (daysSinceUpdate > 365) {
      insights.push({
        entity_id,
        insight_type: 'anomaly',
        description: `Information not updated for ${daysSinceUpdate} days`,
        confidence: 1.0,
        evidence: [{ last_updated: entity.updated_at }],
        actionable: true,
        recommendations: [
          'Review and update contact information',
          'Verify current employment status',
        ],
      });
    }
  }

  /**
   * Process and store insights as observations in the KG
   */
  async storeInsight(
    insight: InsightGeneration,
    userId?: string
  ): Promise<ServiceResult<void>> {
    return safeExecute(
      async () => {
        const observationId = crypto.randomUUID();

        // TODO(A4): migrate to ObservationRepository once created — single call
        // not worth a new repository at this stage.
        const stmt = (this.db as any).db.prepare(`
        INSERT INTO observations (
          id, entity_id, type, category, content, properties,
          confidence, source, inference_model, evidence,
          created_by
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);

        stmt.run(
          observationId,
          insight.entity_id,
          insight.insight_type,
          'ai_generated',
          insight.description,
          JSON.stringify({
            actionable: insight.actionable,
            recommendations: insight.recommendations,
          }),
          insight.confidence,
          'intelligence_service',
          'local_analyzer_v1',
          JSON.stringify(insight.evidence),
          userId
        );
      },
      {
        service: this.serviceName,
        operation: 'storeInsight',
      }
    );
  }

  /**
   * Get required fields for an entity type
   */
  getRequiredFieldsForEntity(entityType: EntityType): string[] {
    switch (entityType) {
      case 'Contact':
        return ['first_name', 'last_name', 'email'];
      case 'Company':
        return ['name', 'company_name'];
      case 'Email':
        return ['address'];
      case 'Phone':
        return ['number'];
      case 'Meeting':
        return ['title', 'start_time'];
      case 'Note':
        return ['content'];
      case 'Tag':
        return ['name'];
      case 'User':
        return ['username', 'email'];
      default:
        return ['name'];
    }
  }

  protected async execute<T>(
    operation: () => Promise<T> | T,
    operationName: string
  ): Promise<ServiceResult<T>> {
    return this.withErrorHandling(async () => operation(), operationName);
  }
}
