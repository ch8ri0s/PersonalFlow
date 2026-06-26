// SPDX-License-Identifier: EUPL-1.2
/* eslint-disable sonarjs/cognitive-complexity -- Duplicate detection scoring inherently branches per entity type */
import type { Entity, EntityType } from '../../EntityService.types';

/**
 * Pure scoring, similarity and row-mapping helpers extracted verbatim from
 * DuplicateSearchService so the service file stays under the max-lines
 * threshold. Behaviour is unchanged — the service delegates to these
 * functions. String-similarity-dependent helpers receive the comparison
 * function as a parameter (the service injects its Levenshtein-backed
 * `stringSimilarity`).
 */
export type StringSimilarityFn = (str1: string, str2: string) => number;

/**
 * Create searchable text from entity properties for embedding generation.
 */
export function createSearchTextFromProperties(
  entityType: EntityType,
  properties: Record<string, any>
): string {
  // Build text representation based on entity type
  const parts: string[] = [];

  if (entityType === 'Contact') {
    if (properties.first_name) parts.push(properties.first_name);
    if (properties.last_name) parts.push(properties.last_name);
    if (properties.job_title) parts.push(properties.job_title);
    if (properties.company) parts.push(properties.company);
    if (properties.bio) parts.push(properties.bio);
  } else if (entityType === 'Company') {
    if (properties.name) parts.push(properties.name);
    if (properties.description) parts.push(properties.description);
    if (properties.industry) parts.push(properties.industry);
    if (properties.location) parts.push(properties.location);
  } else {
    // Generic approach for other entity types
    if (properties.name) parts.push(properties.name);
    Object.values(properties).forEach((value) => {
      if (typeof value === 'string' && value.length > 0 && value.length < 200) {
        parts.push(value);
      }
    });
  }

  return parts.join(' ').trim();
}

/**
 * Identify which fields match between two entities.
 */
export function identifyMatchingFields(
  props1: Record<string, any>,
  props2: Record<string, any>
): string[] {
  const matches: string[] = [];

  for (const key of Object.keys(props1)) {
    if (props2[key] && props1[key] === props2[key]) {
      matches.push(key);
    }
  }

  return matches;
}

/**
 * Calculate similarity between two objects.
 */
export function calculateSimilarity(
  obj1: Record<string, any>,
  obj2: Record<string, any>,
  stringSimilarity: StringSimilarityFn
): number {
  const keys1 = new Set(Object.keys(obj1));
  const keys2 = new Set(Object.keys(obj2));
  const allKeys = new Set([...keys1, ...keys2]);

  let matches = 0;
  let total = 0;

  for (const key of allKeys) {
    total++;
    const val1 = obj1[key];
    const val2 = obj2[key];

    if (val1 && val2) {
      if (typeof val1 === 'string' && typeof val2 === 'string') {
        const similarity = stringSimilarity(
          val1.toLowerCase(),
          val2.toLowerCase()
        );
        matches += similarity;
      } else if (val1 === val2) {
        matches += 1;
      }
    }
  }

  return total > 0 ? matches / total : 0;
}

/**
 * Calculate contact-specific similarity.
 */
export function calculateContactSimilarity(
  contact1: Record<string, any>,
  contact2: Record<string, any>,
  stringSimilarity: StringSimilarityFn
): number {
  let score = 0;
  let factors = 0;

  // Name similarity (high weight)
  if (contact1.first_name && contact2.first_name) {
    score +=
      stringSimilarity(
        contact1.first_name.toLowerCase(),
        contact2.first_name.toLowerCase()
      ) * 0.4;
    factors += 0.4;
  }

  if (contact1.last_name && contact2.last_name) {
    score +=
      stringSimilarity(
        contact1.last_name.toLowerCase(),
        contact2.last_name.toLowerCase()
      ) * 0.4;
    factors += 0.4;
  }

  // Email similarity (exact match)
  if (contact1.email && contact2.email) {
    score +=
      (contact1.email.toLowerCase() === contact2.email.toLowerCase() ? 1 : 0) *
      0.3;
    factors += 0.3;
  }

  // Company similarity
  if (contact1.company && contact2.company) {
    score +=
      stringSimilarity(
        contact1.company.toLowerCase(),
        contact2.company.toLowerCase()
      ) * 0.2;
    factors += 0.2;
  }

  return factors > 0 ? score / factors : 0;
}

/**
 * Convert a database row to an Entity object. Verbatim copy of the service's
 * private rowToEntity (kept distinct from the EntityQueryHelper variant — the
 * two transformers intentionally differ in shape).
 */
export function rowToEntity(row: any): Entity {
  return {
    id: row.id,
    type: row.type,
    name: row.name,
    properties: JSON.parse(row.properties || '{}'),
    embedding: row.embedding,
    confidence: row.confidence,
    source: row.source,
    valid_from: row.valid_from,
    valid_to: row.valid_to,
    is_current: row.is_current,
    created_at: row.created_at,
    updated_at: row.updated_at,
    deleted_at: row.deleted_at || null,
    created_by: row.created_by,
    updated_by: row.updated_by,
  };
}
