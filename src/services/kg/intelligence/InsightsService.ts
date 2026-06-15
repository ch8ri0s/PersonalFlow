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
import type { IDatabaseAccess } from '../../../types/IDatabaseAccess';
import type { EntityType } from '../EntityService.types';
import type {
  InsightGeneration,
  GapSignal,
} from '../IntelligenceService.types';
import { safeExecute } from '../../../utils/modernErrorHandling';
import * as crypto from 'crypto';
import { ObservationRepository } from '../../../repositories/ObservationRepository';
import { isCompany, isContact, isMeeting, isNote } from '../entityType';

/**
 * Staleness window (days) for the `stale_interaction` gap (Epic 49).
 *
 * Single source of truth — Story 49.2 (`gapRollup`) and any future Epic 11
 * "Neglected" indicator MUST import this rather than redefine a threshold.
 * The recency signal itself reuses the canonical definition in
 * `EntityCacheService.recalculateActivityFields` (relations
 * `participated_in`/`has_note` → entities `Meeting`/`Call`/`Note`,
 * `MAX(created_at)`).
 */
export const STALE_INTERACTION_WINDOW_DAYS = 90;

/** Milliseconds in a day — local day-diff math, matches generateOutdatedInfoInsight. */
const MS_PER_DAY = 1000 * 60 * 60 * 24;

export class InsightsService extends BaseService {
  private readonly observationRepo: ObservationRepository;

  constructor(
    db: IDatabaseAccess,
    private entityService: any, // Will be injected
    private searchService: any // Will be injected
  ) {
    super('InsightsService', db as any);
    this.observationRepo = new ObservationRepository(db);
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
        if (isContact(entity)) {
          this.generateContactInsights(entity_id, entity, network, insights);
        } else if (isCompany(entity)) {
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
   * Profile Gap Analysis (Epic 49) — deterministic per-contact missing-data
   * signals. Pure graph reads (entity properties + direct relations + recency);
   * NO LLM/AI provider is invoked (NFR-GA1/GA5). This is the structured,
   * deterministic sibling of `generateInsights` and the single source of truth
   * for the Electron UI (Stories 49.3/49.5) and the MCP `gap-analysis` tool
   * (Story 32.8).
   *
   * Presence is checked across BOTH storage locations (entity `properties` AND
   * graph relations) so a contact whose email lives in `properties.emails[]`
   * but has no `has_email` relation does not falsely yield `missing_email`.
   */
  async gapAnalysis(entity_id: string): Promise<ServiceResult<GapSignal[]>> {
    return safeExecute(
      async () => {
        const gaps: GapSignal[] = [];

        const entityResult = await this.entityService.getEntity(entity_id);
        const entity = entityResult?.data;
        if (!entity) return gaps;

        // Taxonomy is contact-centric for now (non-contacts return no gaps).
        if (!isContact(entity)) return gaps;

        const properties = this.parseEntityProperties(entity);

        // Depth 1 is sufficient (and cheaper than generateInsights' depth 2):
        // we only need the contact's direct relations + immediately connected
        // Meeting/Call/Note entities for the recency signal.
        const networkResult = await this.searchService.getEntityNetwork(
          entity_id,
          1
        );
        const network = networkResult?.data;
        const relations: any[] = network?.relations ?? [];
        const connected: any[] = network?.connected_entities ?? [];

        this.checkOrphanGap(relations, gaps);
        this.checkContactMethodGaps(entity_id, properties, relations, gaps);
        this.checkRoleAndCompanyGap(entity_id, properties, relations, gaps);
        this.checkStaleInteractionGap(entity_id, relations, connected, gaps);

        return gaps;
      },
      {
        service: this.serviceName,
        operation: 'gapAnalysis',
      }
    );
  }

  /** Parse entity.properties (may be a JSON string from EntityService). */
  private parseEntityProperties(entity: any): Record<string, any> {
    const raw = entity?.properties;
    if (typeof raw === 'string') {
      try {
        return JSON.parse(raw) || {};
      } catch {
        return {};
      }
    }
    return raw || {};
  }

  /** True if the contact has a relation of `type` at either end (presence check). */
  private hasRelationOfType(
    entity_id: string,
    relations: any[],
    type: string
  ): boolean {
    return relations.some(
      (r) =>
        r.relation_type === type &&
        (r.from_entity_id === entity_id || r.to_entity_id === entity_id)
    );
  }

  /** orphan — contact has zero relations of any kind. */
  private checkOrphanGap(relations: any[], gaps: GapSignal[]): void {
    if (relations.length === 0) {
      gaps.push({
        gap_type: 'orphan',
        severity: 'high',
        description: 'This contact has no relationships of any kind.',
        recommended_action:
          'Link this contact to a company, email, or interaction.',
        confidence: 1.0,
      });
    }
  }

  /** missing_email / missing_phone / missing_linkedin — absent in BOTH props and relations. */
  private checkContactMethodGaps(
    entity_id: string,
    properties: Record<string, any>,
    relations: any[],
    gaps: GapSignal[]
  ): void {
    const hasEmail =
      this.hasRelationOfType(entity_id, relations, 'has_email') ||
      this.isNonEmptyArray(properties.emails) ||
      !!properties.email;
    if (!hasEmail) {
      gaps.push({
        gap_type: 'missing_email',
        severity: 'high',
        description: 'No email address on file.',
        recommended_action: 'Add an email address for this contact.',
        confidence: 1.0,
      });
    }

    const hasPhone =
      this.hasRelationOfType(entity_id, relations, 'has_phone') ||
      this.isNonEmptyArray(properties.phones) ||
      !!properties.phone;
    if (!hasPhone) {
      gaps.push({
        gap_type: 'missing_phone',
        severity: 'low',
        description: 'No phone number on file.',
        recommended_action: 'Add a phone number for this contact.',
        confidence: 1.0,
      });
    }

    const hasLinkedin =
      this.hasRelationOfType(entity_id, relations, 'has_social_profile') ||
      !!properties.linkedin ||
      !!properties.linkedin_url;
    if (!hasLinkedin) {
      gaps.push({
        gap_type: 'missing_linkedin',
        severity: 'low',
        description: 'No LinkedIn profile linked.',
        recommended_action: 'Find and link a LinkedIn profile for this contact.',
        confidence: 1.0,
      });
    }
  }

  /**
   * missing_company_relation vs incomplete_role (mutually exclusive).
   * Company presence = `works_at` relation OR company property.
   * Role presence = job_title / current_position / title property.
   */
  private checkRoleAndCompanyGap(
    entity_id: string,
    properties: Record<string, any>,
    relations: any[],
    gaps: GapSignal[]
  ): void {
    const hasCompany =
      this.hasRelationOfType(entity_id, relations, 'works_at') ||
      !!properties.company ||
      !!properties.company_id;
    if (hasCompany) return;

    const hasRole =
      !!properties.job_title ||
      !!properties.current_position ||
      !!properties.title;

    if (hasRole) {
      gaps.push({
        gap_type: 'missing_company_relation',
        severity: 'medium',
        description: 'Has a job title but is not linked to a company.',
        recommended_action: 'Link this contact to their company.',
        confidence: 1.0,
      });
    } else {
      gaps.push({
        gap_type: 'incomplete_role',
        severity: 'medium',
        description: 'No role or company information.',
        recommended_action: 'Add a job title and link a company.',
        confidence: 1.0,
      });
    }
  }

  /**
   * stale_interaction — most recent interaction older than
   * STALE_INTERACTION_WINDOW_DAYS, or none ever. Recency reuses the canonical
   * definition from EntityCacheService.recalculateActivityFields: MAX(created_at)
   * over entities reached via `participated_in`/`has_note` relations whose type
   * is Meeting/Call/Note.
   */
  private checkStaleInteractionGap(
    entity_id: string,
    relations: any[],
    connected: any[],
    gaps: GapSignal[]
  ): void {
    const lastInteractionMs = this.computeLastInteractionMs(
      entity_id,
      relations,
      connected
    );

    if (lastInteractionMs === null) {
      gaps.push({
        gap_type: 'stale_interaction',
        severity: 'medium',
        description: 'No interactions (meeting, call, or note) recorded yet.',
        recommended_action:
          'Log a meeting, call, or note to start tracking interactions.',
        confidence: 1.0,
      });
      return;
    }

    const daysSince = Math.floor((Date.now() - lastInteractionMs) / MS_PER_DAY);
    if (daysSince > STALE_INTERACTION_WINDOW_DAYS) {
      gaps.push({
        gap_type: 'stale_interaction',
        severity: 'medium',
        description: `Last interaction was ${daysSince} days ago.`,
        recommended_action: 'Reach out and log a fresh interaction.',
        confidence: 1.0,
      });
    }
  }

  /**
   * Canonical recency: MAX(created_at) over Meeting/Call/Note entities reached
   * from the contact via `participated_in`/`has_note` relations. Returns null
   * when there has never been such an interaction.
   */
  private computeLastInteractionMs(
    entity_id: string,
    relations: any[],
    connected: any[]
  ): number | null {
    const interactionTargetIds = new Set(
      relations
        .filter(
          (r) =>
            r.from_entity_id === entity_id &&
            (r.relation_type === 'participated_in' ||
              r.relation_type === 'has_note')
        )
        .map((r) => r.to_entity_id)
    );

    let maxMs: number | null = null;
    for (const e of connected) {
      if (!interactionTargetIds.has(e.id)) continue;
      if (!(isMeeting(e) || isNote(e) || e.type === 'Call')) continue;
      if (!e.created_at) continue;
      const ms = new Date(e.created_at).getTime();
      if (!Number.isNaN(ms) && (maxMs === null || ms > maxMs)) {
        maxMs = ms;
      }
    }
    return maxMs;
  }

  /** True when value is a non-empty array (hydrated emails/phones property). */
  private isNonEmptyArray(value: unknown): boolean {
    return Array.isArray(value) && value.length > 0;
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
    const meetings = network.connected_entities.filter((e: any) =>
      isMeeting(e)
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
        this.observationRepo.create({
          id: crypto.randomUUID(),
          entity_id: insight.entity_id,
          observation_type: insight.insight_type,
          category: 'ai_generated',
          content: insight.description,
          properties: {
            actionable: insight.actionable,
            recommendations: insight.recommendations,
          },
          confidence: insight.confidence,
          source: 'intelligence_service',
          inference_model: 'local_analyzer_v1',
          evidence: JSON.stringify(insight.evidence),
          created_by: userId,
        });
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
