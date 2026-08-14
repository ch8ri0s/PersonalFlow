// SPDX-License-Identifier: EUPL-1.2
import type { Entity } from '../../../../types/kg';
import type {
  DeduplicationStrategy,
  NormalizedEntity,
  SimilarityScore,
  FieldWeights,
} from './interfaces';
import {
  normalizeCompanyName,
  normalizeDomain,
} from '../../../../utils/normalizationUtils';
import { generateBlockingKeys } from '../../../../utils/helpers/blockingKeys';
import { DEFAULT_DEDUP_CONFIG } from './config/DeduplicationConfig';
import * as fuzz from 'fuzzball';

/**
 * Company Deduplication Strategy
 *
 * Field weights are sourced from DeduplicationConfig.companyWeights
 * and can be overridden via the constructor.
 *
 * Blocking keys:
 * - domain:acme.com (full domain match)
 * - domain_tld:com (TLD-based grouping)
 * - name_initial:a (first letter of company name)
 */
export class CompanyDeduplicationStrategy implements DeduplicationStrategy<Entity> {
  public readonly entityType = 'Company';

  private readonly fieldWeights: FieldWeights;

  /**
   * @param weights - Optional custom field weights. If not provided,
   *                  derives from DEFAULT_DEDUP_CONFIG.companyWeights
   *                  for the fields this strategy supports (domain, name).
   *                  Weights are renormalized to sum to 1.0.
   */
  constructor(weights?: Partial<FieldWeights>) {
    if (weights) {
      this.fieldWeights = { ...weights } as FieldWeights;
    } else {
      // Use config weights for supported fields and renormalize
      const configWeights = DEFAULT_DEDUP_CONFIG.companyWeights;
      const rawDomain = configWeights.domain;
      const rawName = configWeights.name;
      const total = rawDomain + rawName;
      this.fieldWeights = {
        domain: rawDomain / total,
        name: rawName / total,
      };
    }
  }

  /**
   * Normalize company entity for consistent comparison
   */

  normalizeEntity(entity: Entity): NormalizedEntity {
    const properties = entity.properties || {};
    const normalizedFields: Record<string, any> = {};

    // Normalize company name (strip suffixes, lowercase)
    if (properties.name !== undefined && properties.name !== null) {
      normalizedFields.name =
        properties.name === '' ? '' : normalizeCompanyName(properties.name);
    }

    // Normalize domain
    if (properties.domain !== undefined && properties.domain !== null) {
      normalizedFields.domain =
        properties.domain === '' ? '' : normalizeDomain(properties.domain);
    }

    // Normalize website
    if (properties.website !== undefined && properties.website !== null) {
      normalizedFields.website =
        properties.website === '' ? '' : normalizeDomain(properties.website);
    }

    return {
      id: entity.id,
      type: entity.type,
      normalizedFields,
      blockingKeys: this.getBlockingKeys(entity),
      originalEntity: entity,
    };
  }

  /**
   * Calculate similarity between two companies
   *
   * Thin wrapper: normalizes both raw entities and delegates the actual
   * scoring to `calculateSimilarityFromNormalized`. Callers that already
   * hold normalized entities (e.g. the Comparison pipeline stage) should
   * call `calculateSimilarityFromNormalized` directly to avoid repeating
   * normalization work per pair.
   */

  calculateSimilarity(entity1: Entity, entity2: Entity): SimilarityScore {
    return this.calculateSimilarityFromNormalized(
      this.normalizeEntity(entity1),
      this.normalizeEntity(entity2)
    );
  }

  /**
   * Calculate similarity between two ALREADY-normalized company entities.
   *
   * Does NOT re-normalize — both inputs are expected to already carry
   * `normalizedFields` from the Preprocessing stage.
   */
  calculateSimilarityFromNormalized(
    norm1: NormalizedEntity,
    norm2: NormalizedEntity
  ): SimilarityScore {
    const fieldScores: Record<string, number> = {};

    // Domain comparison (exact match after normalization)
    // Only score if both entities have domain
    if (norm1.normalizedFields.domain && norm2.normalizedFields.domain) {
      fieldScores.domain =
        norm1.normalizedFields.domain === norm2.normalizedFields.domain
          ? 1.0
          : 0.0;
    }

    // Company name comparison (token-based fuzzy match)
    // token_set_ratio handles word reordering and subset matching better than ratio
    // e.g., "Swiss Federal Railways" vs "Federal Railways Swiss" → 100%
    if (norm1.normalizedFields.name && norm2.normalizedFields.name) {
      fieldScores.name =
        fuzz.token_set_ratio(
          norm1.normalizedFields.name,
          norm2.normalizedFields.name
        ) / 100;
    }

    // Website comparison (exact match after normalization)
    // Only score if both entities have website
    if (norm1.normalizedFields.website && norm2.normalizedFields.website) {
      fieldScores.website =
        norm1.normalizedFields.website === norm2.normalizedFields.website
          ? 1.0
          : 0.0;
    }

    // Calculate weighted overall score
    let overall = 0;
    let totalWeight = 0;

    for (const [field, weight] of Object.entries(this.fieldWeights)) {
      if (fieldScores[field] !== undefined) {
        overall += fieldScores[field] * weight;
        totalWeight += weight;
      }
    }

    // Normalize overall score by total weight used
    if (totalWeight > 0) {
      overall = overall / totalWeight;
    }

    return {
      overall,
      fieldScores,
    };
  }

  /**
   * Get field weights for company matching
   */
  getFieldWeights(): FieldWeights {
    return { ...this.fieldWeights };
  }

  /**
   * Generate blocking keys for efficient candidate selection
   */
  getBlockingKeys(entity: Entity): string[] {
    return generateBlockingKeys(entity, 'Company');
  }
}
