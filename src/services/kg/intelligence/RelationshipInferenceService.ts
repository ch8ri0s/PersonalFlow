// SPDX-License-Identifier: EUPL-1.2
/**
 * RelationshipInferenceService - Specialized service for inferring relationships between entities
 *
 * This service handles:
 * - Inferring potential relationships based on entity properties
 * - Finding email and phone relationships for contacts
 * - Matching contacts to companies based on company name similarity
 * - Calculating confidence scores for inferred relationships
 *
 * Part of the IntelligenceService facade architecture
 */

import { BaseService } from '../../BaseService';
import type { ServiceResult } from '../../../utils/ServiceResultBuilder';
import type { IDatabaseAccess } from '../../../types/IDatabaseAccess';
import type {
  RelationshipInferenceOptions,
  InferredRelation,
} from '../IntelligenceService.types';
import { safeExecute } from '../../../utils/modernErrorHandling';
import { isCompany, isContact, isEmail, isPhone } from '../entityType';

export class RelationshipInferenceService extends BaseService {
  constructor(
    db: IDatabaseAccess,
    private entityService: any, // Will be injected
    private searchService: any // Will be injected
  ) {
    super('RelationshipInferenceService', db as any);
  }

  protected async initializeService(): Promise<void> {
    // Initialize any services if needed
  }

  /**
   * Infer potential relationships between entities
   */
  async inferRelationships(
    options: RelationshipInferenceOptions
  ): Promise<ServiceResult<InferredRelation[]>> {
    return safeExecute(
      async () => {
        const {
          entity_id,
          max_suggestions = 10,
          confidence_threshold = 0.6,
        } = options;

        const entityResult = await this.entityService.getEntity(entity_id);
        if (!entityResult.data) return [];

        const entity = entityResult.data;
        const inferences: InferredRelation[] = [];

        if (isContact(entity)) {
          await this.inferContactRelationships(entity, inferences);
        } else if (isCompany(entity)) {
          await this.inferCompanyRelationships(entity, inferences);
        } else if (isEmail(entity)) {
          await this.inferEmailRelationships(entity, inferences);
        }

        return inferences
          .filter((inf) => inf.confidence >= confidence_threshold)
          .sort((a, b) => b.confidence - a.confidence)
          .slice(0, max_suggestions);
      },
      { service: this.serviceName, operation: 'inferRelationships' }
    );
  }

  private async inferContactRelationships(
    entity: any,
    inferences: InferredRelation[]
  ): Promise<void> {
    await this.inferEmailRelationshipsForContact(entity, inferences);
    await this.inferCompanyRelationshipsForContact(entity, inferences);
    await this.inferPhoneRelationshipsForContact(entity, inferences);
    await this.inferColleagueRelationships(entity, inferences);
  }

  private async inferEmailRelationshipsForContact(
    entity: any,
    inferences: InferredRelation[]
  ): Promise<void> {
    if (!entity.properties.email) return;

    const emailEntities = await this.searchService.findByEmail(
      entity.properties.email
    );
    if (!emailEntities.data) return;

    emailEntities.data.forEach((emailEntity: any) => {
      if (isEmail(emailEntity) && emailEntity.id !== entity.id) {
        inferences.push({
          from_entity_id: entity.id,
          to_entity_id: emailEntity.id,
          relation_type: 'has_email',
          properties: { is_primary: true },
          confidence: 0.9,
          evidence: `Email ${entity.properties.email} matches entity`,
        });
      }
    });
  }

  private async inferCompanyRelationshipsForContact(
    entity: any,
    inferences: InferredRelation[]
  ): Promise<void> {
    if (!entity.properties.company) return;

    const companySearch = await this.searchService.search({
      query: entity.properties.company,
      entity_types: ['Company'],
      limit: 5,
    });

    if (!companySearch.data) return;

    companySearch.data.forEach((result: any) => {
      const company = result.entity;
      const similarity = this.calculateNameSimilarity(
        entity.properties.company.toLowerCase(),
        company.name.toLowerCase()
      );

      if (similarity >= 0.8) {
        inferences.push({
          from_entity_id: entity.id,
          to_entity_id: company.id,
          relation_type: 'works_at',
          properties: {
            role: entity.properties.title || entity.properties.job_title,
          },
          confidence: similarity,
          evidence: `Company name similarity: ${entity.properties.company} ≈ ${company.name}`,
        });
      }
    });
  }

  private async inferPhoneRelationshipsForContact(
    entity: any,
    inferences: InferredRelation[]
  ): Promise<void> {
    if (!entity.properties.phone) return;

    const phoneSearch = await this.searchService.findByPhone(
      entity.properties.phone
    );
    if (!phoneSearch.data) return;

    phoneSearch.data.forEach((phoneEntity: any) => {
      if (isPhone(phoneEntity) && phoneEntity.id !== entity.id) {
        inferences.push({
          from_entity_id: entity.id,
          to_entity_id: phoneEntity.id,
          relation_type: 'has_phone',
          properties: { is_primary: true },
          confidence: 0.9,
          evidence: `Phone ${entity.properties.phone} matches entity`,
        });
      }
    });
  }

  private async inferColleagueRelationships(
    entity: any,
    inferences: InferredRelation[]
  ): Promise<void> {
    if (!entity.properties.company) return;

    const colleagueSearch = await this.searchService.search({
      query: entity.properties.company,
      entity_types: ['Contact'],
      limit: 10,
    });

    if (!colleagueSearch.data) return;

    colleagueSearch.data.forEach((result: any) => {
      const colleague = result.entity;
      if (colleague.id === entity.id || !colleague.properties.company) return;

      const similarity = this.calculateNameSimilarity(
        entity.properties.company.toLowerCase(),
        colleague.properties.company.toLowerCase()
      );

      if (similarity >= 0.85) {
        inferences.push({
          from_entity_id: entity.id,
          to_entity_id: colleague.id,
          relation_type: 'colleague_of',
          properties: { shared_company: entity.properties.company },
          confidence: similarity * 0.8,
          evidence: `Both work at ${entity.properties.company}`,
        });
      }
    });
  }

  private async inferCompanyRelationships(
    entity: any,
    inferences: InferredRelation[]
  ): Promise<void> {
    const companyName = entity.properties.company_name || entity.name;
    const employeeSearch = await this.searchService.search({
      query: companyName,
      entity_types: ['Contact'],
      limit: 20,
    });

    if (!employeeSearch.data) return;

    employeeSearch.data.forEach((result: any) => {
      const contact = result.entity;
      if (!contact.properties.company) return;

      const similarity = this.calculateNameSimilarity(
        companyName.toLowerCase(),
        contact.properties.company.toLowerCase()
      );

      if (similarity >= 0.8) {
        inferences.push({
          from_entity_id: contact.id,
          to_entity_id: entity.id,
          relation_type: 'works_at',
          properties: {
            role: contact.properties.title || contact.properties.job_title,
          },
          confidence: similarity,
          evidence: `Company name similarity: ${contact.properties.company} ≈ ${companyName}`,
        });
      }
    });
  }

  private async inferEmailRelationships(
    entity: any,
    inferences: InferredRelation[]
  ): Promise<void> {
    const emailAddress = entity.properties.address || entity.name;
    const contactSearch = await this.searchService.search({
      query: emailAddress,
      entity_types: ['Contact'],
      limit: 5,
    });

    if (!contactSearch.data) return;

    contactSearch.data.forEach((result: any) => {
      const contact = result.entity;
      if (
        contact.properties.email?.toLowerCase() === emailAddress.toLowerCase()
      ) {
        inferences.push({
          from_entity_id: contact.id,
          to_entity_id: entity.id,
          relation_type: 'has_email',
          properties: { is_primary: true },
          confidence: 0.95,
          evidence: `Email address matches contact's email property`,
        });
      }
    });
  }

  private calculateNameSimilarity(name1: string, name2: string): number {
    const words1 = new Set(name1.split(/\W+/).filter((w) => w.length > 0));
    const words2 = new Set(name2.split(/\W+/).filter((w) => w.length > 0));
    const intersection = new Set([...words1].filter((w) => words2.has(w)));
    const union = new Set([...words1, ...words2]);
    return union.size > 0 ? intersection.size / union.size : 0;
  }
}
