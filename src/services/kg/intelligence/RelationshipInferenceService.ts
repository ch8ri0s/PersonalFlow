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
import type { ServiceResult } from '../../../types/services';
import type { DatabaseService } from '../../../types/services';
import type {
  RelationshipInferenceOptions,
  InferredRelation,
} from '../IntelligenceService.types';
import { safeExecute } from '../../../utils/modernErrorHandling';

export class RelationshipInferenceService extends BaseService {
  constructor(
    db: DatabaseService,
    private entityService: any, // Will be injected
    private searchService: any // Will be injected
  ) {
    super('RelationshipInferenceService', db);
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

        const inferences: InferredRelation[] = [];

        // Get the entity details
        const entityResult = await this.entityService.getEntity(entity_id);
        if (!entityResult.data) {
          return inferences;
        }

        const entity = entityResult.data;

        // Infer relationships based on entity type and properties
        if (entity.type === 'Contact') {
          // Look for email entities that might belong to this contact
          if (entity.properties.email) {
            const emailEntities = await this.searchService.findByEmail(
              entity.properties.email
            );
            if (emailEntities.data) {
              for (const emailEntity of emailEntities.data) {
                if (
                  emailEntity.type === 'Email' &&
                  emailEntity.id !== entity.id
                ) {
                  inferences.push({
                    from_entity_id: entity.id,
                    to_entity_id: emailEntity.id,
                    relation_type: 'has_email',
                    properties: { is_primary: true },
                    confidence: 0.9,
                    evidence: `Email ${entity.properties.email} matches entity`,
                  });
                }
              }
            }
          }

          // Look for company entities that might employ this contact
          if (entity.properties.company) {
            const companySearch = await this.searchService.search({
              query: entity.properties.company,
              entity_types: ['Company'],
              limit: 5,
            });

            if (companySearch.data) {
              for (const result of companySearch.data) {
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
                      role:
                        entity.properties.title || entity.properties.job_title,
                    },
                    confidence: similarity,
                    evidence: `Company name similarity: ${entity.properties.company} ≈ ${company.name}`,
                  });
                }
              }
            }
          }

          // Look for phone entities that might belong to this contact
          if (entity.properties.phone) {
            const phoneSearch = await this.searchService.findByPhone(
              entity.properties.phone
            );
            if (phoneSearch.data) {
              for (const phoneEntity of phoneSearch.data) {
                if (
                  phoneEntity.type === 'Phone' &&
                  phoneEntity.id !== entity.id
                ) {
                  inferences.push({
                    from_entity_id: entity.id,
                    to_entity_id: phoneEntity.id,
                    relation_type: 'has_phone',
                    properties: { is_primary: true },
                    confidence: 0.9,
                    evidence: `Phone ${entity.properties.phone} matches entity`,
                  });
                }
              }
            }
          }

          // Infer relationships with other contacts based on shared properties
          if (entity.properties.company) {
            const colleagueSearch = await this.searchService.search({
              query: entity.properties.company,
              entity_types: ['Contact'],
              limit: 10,
            });

            if (colleagueSearch.data) {
              for (const result of colleagueSearch.data) {
                const potentialColleague = result.entity;
                if (
                  potentialColleague.id !== entity.id &&
                  potentialColleague.properties.company
                ) {
                  const companySimilarity = this.calculateNameSimilarity(
                    entity.properties.company.toLowerCase(),
                    potentialColleague.properties.company.toLowerCase()
                  );

                  if (companySimilarity >= 0.85) {
                    inferences.push({
                      from_entity_id: entity.id,
                      to_entity_id: potentialColleague.id,
                      relation_type: 'colleague_of',
                      properties: {
                        shared_company: entity.properties.company,
                      },
                      confidence: companySimilarity * 0.8, // Lower confidence for colleague relationships
                      evidence: `Both work at ${entity.properties.company}`,
                    });
                  }
                }
              }
            }
          }
        } else if (entity.type === 'Company') {
          // Look for contacts that might work at this company
          const companyName = entity.properties.company_name || entity.name;
          const employeeSearch = await this.searchService.search({
            query: companyName,
            entity_types: ['Contact'],
            limit: 20,
          });

          if (employeeSearch.data) {
            for (const result of employeeSearch.data) {
              const contact = result.entity;
              if (contact.properties.company) {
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
                      role:
                        contact.properties.title ||
                        contact.properties.job_title,
                    },
                    confidence: similarity,
                    evidence: `Company name similarity: ${contact.properties.company} ≈ ${companyName}`,
                  });
                }
              }
            }
          }
        } else if (entity.type === 'Email') {
          // Look for contacts with matching email
          const emailAddress = entity.properties.address || entity.name;
          const contactSearch = await this.searchService.search({
            query: emailAddress,
            entity_types: ['Contact'],
            limit: 5,
          });

          if (contactSearch.data) {
            for (const result of contactSearch.data) {
              const contact = result.entity;
              if (
                contact.properties.email &&
                contact.properties.email.toLowerCase() ===
                  emailAddress.toLowerCase()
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
            }
          }
        }

        // Filter by confidence threshold and limit results
        return inferences
          .filter((inf) => inf.confidence >= confidence_threshold)
          .sort((a, b) => b.confidence - a.confidence)
          .slice(0, max_suggestions);
      },
      {
        service: this.serviceName,
        operation: 'inferRelationships',
      }
    );
  }

  /**
   * Calculate name similarity using Jaccard coefficient
   */
  private calculateNameSimilarity(name1: string, name2: string): number {
    // Jaccard similarity of word sets
    const words1 = new Set(name1.split(/\W+/).filter((w) => w.length > 0));
    const words2 = new Set(name2.split(/\W+/).filter((w) => w.length > 0));

    const intersection = new Set([...words1].filter((w) => words2.has(w)));
    const union = new Set([...words1, ...words2]);

    return union.size > 0 ? intersection.size / union.size : 0;
  }

  protected async execute<T>(
    operation: () => Promise<T> | T,
    operationName: string
  ): Promise<ServiceResult<T>> {
    return this.withErrorHandling(async () => operation(), operationName);
  }
}