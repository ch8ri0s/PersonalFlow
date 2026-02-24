// SPDX-License-Identifier: EUPL-1.2
/**
 * Text Builder for Embedding Generation
 *
 * Converts entity properties into searchable text for embedding generation.
 * Handles different entity types with specialized text composition.
 */

import type { Entity } from '../../EntityService.types';

/**
 * Key fields that contribute to embedding text by entity type
 */
export const EMBEDDING_KEY_FIELDS: Record<string, string[]> = {
  Contact: ['first_name', 'last_name', 'job_title', 'bio'],
  Company: ['name', 'industry', 'description', 'sector'],
  Note: ['content', 'summary'],
  Email: ['address'],
  Phone: ['number'],
  Tag: ['name', 'description'],
};

/**
 * Get properties from entity (handles both properties and name fields)
 */
function getEntityProperties(entity: Entity): Record<string, any> {
  return entity.properties || {};
}

/**
 * Build searchable text from entity for embedding generation
 *
 * Combines key fields into a single text string that captures
 * the semantic meaning of the entity for similarity matching.
 */
export function buildEmbeddingText(entity: Entity): string {
  const type = entity.type;
  const props = getEntityProperties(entity);
  const keyFields = EMBEDDING_KEY_FIELDS[type] || [];

  const parts: string[] = [];

  // Add entity type as context
  parts.push(type);

  // Add entity name if available
  if (entity.name) {
    parts.push(entity.name);
  }

  // Add key fields from properties
  for (const field of keyFields) {
    const value = props[field];
    if (value && typeof value === 'string' && value.trim()) {
      parts.push(value.trim());
    }
  }

  // For Company, include website domain if available
  if (type === 'Company' && props.website) {
    const website = props.website as string;
    try {
      const domain = new URL(website).hostname.replace('www.', '');
      parts.push(domain);
    } catch {
      // Invalid URL, skip
    }
  }

  // Join and normalize
  return normalizeText(parts.join(' '));
}

/**
 * Normalize text for embedding generation
 *
 * - Lowercase
 * - Remove excessive whitespace
 * - Truncate to max tokens (256 tokens ≈ 1000 chars)
 */
export function normalizeText(text: string): string {
  const MAX_CHARS = 1000;

  return text.toLowerCase().replace(/\s+/g, ' ').trim().substring(0, MAX_CHARS);
}

/**
 * Check if entity has enough content for meaningful embedding
 *
 * Returns true if the entity has at least some key field content.
 * Entities without meaningful content get lower quality embeddings.
 */
export function hasEmbeddableContent(entity: Entity): boolean {
  const type = entity.type;
  const props = getEntityProperties(entity);
  const keyFields = EMBEDDING_KEY_FIELDS[type] || [];

  // Check entity name first
  if (entity.name && entity.name.trim().length >= 2) {
    return true;
  }

  // Check key fields from properties
  for (const field of keyFields) {
    const value = props[field];
    if (value && typeof value === 'string' && value.trim().length >= 2) {
      return true;
    }
  }

  return false;
}

/**
 * Get the key fields for an entity type
 */
export function getKeyFieldsForType(entityType: string): string[] {
  return EMBEDDING_KEY_FIELDS[entityType] || [];
}

/**
 * Extract key field values from entity
 * Returns a map of field name to value for embedding-relevant fields
 */
export function extractKeyFieldValues(
  entity: Entity
): Record<string, string | undefined> {
  const type = entity.type;
  const props = getEntityProperties(entity);
  const keyFields = EMBEDDING_KEY_FIELDS[type] || [];

  const values: Record<string, string | undefined> = {};

  // Also include name as a special key field
  if (entity.name) {
    values._name = entity.name;
  }

  for (const field of keyFields) {
    const value = props[field];
    if (typeof value === 'string') {
      values[field] = value;
    }
  }

  return values;
}
