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
import type { ServiceResult } from '../../../utils/ServiceResultBuilder';
import type { IDatabaseAccess } from '../../../types/IDatabaseAccess';
import type { EntityService, EntityType } from '../EntityService.types';
import type { RelationshipService } from '../RelationshipService.types';
import type {
  InsightGeneration,
  GapSignal,
  GapAnalysisOptions,
  GapRollup,
  GapReviewOptions,
  GapReviewPage,
  GapDispositionRecord,
  RecordGapDispositionOptions,
} from '../IntelligenceService.types';
import { safeExecute } from '../../../utils/modernErrorHandling';
import * as crypto from 'node:crypto';
import { ObservationRepository } from '../../../repositories/ObservationRepository';
import { isCompany, isContact, isMeeting } from '../entityType';
import { stalenessCutoffIso } from '../staleness/stalenessConstants';
import { ContactInteractionRepository } from '../../../repositories/ContactInteractionRepository';
import { GapRollupRepository } from '../../../repositories/GapRollupRepository';
import { GapDispositionRepository } from '../../../repositories/GapDispositionRepository';
import { GapAnalysisService } from './GapAnalysisService';
import { GapDispositionRecorder } from './GapDispositionRecorder';
import { computeGapRollup, scopedGapReads, type GapScope } from './gapRollup';
import { computeGapReview } from './gapReview';
import { hasLinkedin, hasPhone } from './gapPresence';
import {
  NOOP_GRAPH_CHANGE_PORT,
  type GraphChangePort,
} from '../graphChange/GraphChangePort';

export class InsightsService extends BaseService {
  private readonly observationRepo: ObservationRepository;
  private readonly gapAnalysisService: GapAnalysisService;
  private readonly gapRollupRepo: GapRollupRepository;
  private readonly gapDispositionRepo: GapDispositionRepository;
  private readonly gapDispositionRecorder: GapDispositionRecorder;
  private readonly graphChangePort: GraphChangePort;

  constructor(
    db: IDatabaseAccess,
    private readonly entityService: Pick<EntityService, 'getEntity'>,
    private readonly searchService: any, // Will be injected
    // Used only to build GapAnalysisService (Epic 49); typed so the narrowed
    // reader contract is checked here, not just inside GapAnalysisService.
    relationshipService: Pick<RelationshipService, 'getEntityRelations'>,
    /** AD-28 (Story 80.3): announces the contact a gap disposition touched. */
    graphChangePort: GraphChangePort = NOOP_GRAPH_CHANGE_PORT
  ) {
    super('InsightsService', db as any);
    this.graphChangePort = graphChangePort;
    this.observationRepo = new ObservationRepository(db);
    this.gapDispositionRepo = new GapDispositionRepository(db);
    this.gapAnalysisService = new GapAnalysisService(
      entityService,
      relationshipService,
      new ContactInteractionRepository(db),
      this.gapDispositionRepo
    );
    this.gapRollupRepo = new GapRollupRepository(db);
    this.gapDispositionRecorder = new GapDispositionRecorder(
      db,
      this.gapAnalysisService,
      this.gapDispositionRepo,
      this.observationRepo
    );
  }

  protected async initializeService(): Promise<void> {
    // Initialize any services if needed
  }

  /**
   * Deterministic per-contact gap analysis (Epic 49, Story 49.1). Delegates to
   * the headless-constructible GapAnalysisService; no AI/LLM path is touched.
   * Returns `GapSignal[]` sorted by severity (high → low).
   */
  async gapAnalysis(
    entityId: string,
    options?: GapAnalysisOptions,
    agent_scope?: GapScope
  ): Promise<ServiceResult<GapSignal[]>> {
    return safeExecute(
      async () =>
        this.gapAnalysisService.analyze(entityId, options, agent_scope),
      { service: this.serviceName, operation: 'gapAnalysis' }
    );
  }

  /**
   * Graph-wide count of contacts per gap type (Epic 49, Story 49.2), computed
   * by `computeGapRollup` with the same rules as `gapAnalysis` and one clock.
   * A failed query fails the result, never zero counts.
   */
  async gapRollup(scope?: GapScope): Promise<ServiceResult<GapRollup>> {
    return safeExecute(
      // safeExecute awaits inside its try, so a synchronous throw still fails
      // the result.
      () =>
        computeGapRollup(
          scopedGapReads(this.gapRollupRepo, scope),
          this.gapDispositionRepo,
          Date.now()
        ),
      {
        service: this.serviceName,
        operation: 'gapRollup',
      }
    );
  }

  /**
   * One page of the prioritized "What to Fix" list (Epic 49, Story 49.5):
   * contacts with open gaps, from the same bulk pass and suppression as
   * `gapRollup`. Invalid paging or a failed query fails the result, never an
   * empty list. Only the known option fields are passed on.
   */
  async gapReview(
    options: GapReviewOptions = {},
    agent_scope?: GapScope
  ): Promise<ServiceResult<GapReviewPage>> {
    const reads = scopedGapReads(this.gapRollupRepo, agent_scope);
    const { page, page_size, focus_entity_ids, exclude_gap_types } = options;
    return safeExecute(
      () =>
        computeGapReview(reads, this.gapDispositionRepo, {
          ...{ page, page_size, focus_entity_ids, exclude_gap_types },
          now: Date.now(),
        }),
      { service: this.serviceName, operation: 'gapReview' }
    );
  }

  /**
   * Dismiss, snooze or un-dismiss / un-snooze one of a contact's gaps (Epic 49,
   * Story 49.4), appended as an immutable `gap_disposition` observation. Fails
   * for an invalid contact, a gap not currently shown, a snooze outside 1–365
   * whole days, or a clear with nothing to clear; nothing is written then.
   */
  async recordGapDisposition(
    options: RecordGapDispositionOptions
  ): Promise<ServiceResult<GapDispositionRecord>> {
    return safeExecute(
      async () => {
        const record = await this.gapDispositionRecorder.record(options);
        // The disposition is an observation, not a facade write: announce
        // the contact so every open Profile Gaps panel refetches.
        this.graphChangePort.emit({
          entity_type: 'Contact',
          operation: 'updated',
          entity_ids: [options.entity_id],
        });
        return record;
      },
      { service: this.serviceName, operation: 'recordGapDisposition' }
    );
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

        // Story 55.3: verification-staleness is a CONTACT concept — only
        // contacts carry `last_verified_at`. Companies/meetings would all
        // wrongly emit "never verified", so gate on the contact predicate.
        if (isContact(entity)) {
          this.generateOutdatedInfoInsight(entity_id, entity, insights);
        }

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
    this.analyzePhoneNumbers(entity_id, entity, network, insights);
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
    entity: any,
    network: any,
    insights: InsightGeneration[]
  ): void {
    const phoneRelations = network.relations.filter(
      (r: any) => r.relation_type === 'has_phone'
    );

    // Same presence rule as the missing_phone gap (Epic 49), so the two
    // surfaces never disagree: a phone stored only in properties counts.
    if (
      phoneRelations.length === 0 &&
      !hasPhone(entity_id, entity?.properties ?? {}, network.relations)
    ) {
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
    const entityProps = entity.properties || {};

    // Same LinkedIn presence rule as the missing_linkedin gap (Epic 49): a
    // non-LinkedIn social profile does not count, a linkedin_url property does.
    if (
      !hasLinkedin(entity_id, entityProps, network.relations) &&
      entityProps.company
    ) {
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
   * Generate outdated (unverified) information insights.
   *
   * Story 55.3: keyed off `last_verified_at` (verification recency), NOT
   * `updated_at` ("last touched" — reset by any edit). A contact edited
   * recently but verified long ago (or never) still flags. Called only for
   * contacts (gated at the call site). Uses the SHARED cutoff
   * (`stalenessCutoffIso`) so this insight agrees exactly with the filter/tile.
   *
   * A brand-new never-verified contact is NOT flagged: it only becomes
   * "overdue" once it has existed past the staleness window without
   * verification (guards against spamming an insight on every fresh contact).
   */
  private generateOutdatedInfoInsight(
    entity_id: string,
    entity: any,
    insights: InsightGeneration[]
  ): void {
    const cutoffMs = new Date(stalenessCutoffIso(new Date())).getTime();

    // Never verified. Only flag once the contact is older than the staleness
    // window — a contact created within the window is not overdue yet.
    if (!entity.last_verified_at) {
      const createdMs = entity.created_at
        ? new Date(entity.created_at).getTime()
        : Number.NaN;
      if (!Number.isNaN(createdMs) && createdMs >= cutoffMs) {
        return; // brand-new contact — not stale yet
      }
      insights.push({
        entity_id,
        insight_type: 'anomaly',
        description: 'Information has never been verified',
        confidence: 1.0,
        evidence: [{ last_verified: null }],
        actionable: true,
        recommendations: [
          'Review and verify contact information',
          'Verify current employment status',
        ],
      });
      return;
    }

    const verifiedMs = new Date(entity.last_verified_at).getTime();

    if (verifiedMs < cutoffMs) {
      const daysSinceVerified = Math.floor(
        (Date.now() - verifiedMs) / (1000 * 60 * 60 * 24)
      );
      insights.push({
        entity_id,
        insight_type: 'anomaly',
        description: `Information not verified for ${daysSinceVerified} days`,
        confidence: 1.0,
        evidence: [{ last_verified: entity.last_verified_at }],
        actionable: true,
        recommendations: [
          'Review and verify contact information',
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
