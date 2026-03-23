// SPDX-License-Identifier: EUPL-1.2
/**
 * Change Detector for Embedding Re-generation
 *
 * Determines when entity updates require regenerating embeddings.
 * Only key field changes trigger re-embedding for efficiency.
 */

import type { Entity } from '../../EntityService.types';
import { EMBEDDING_KEY_FIELDS, extractKeyFieldValues } from './text-builder';

/**
 * Result of change detection
 */
export interface ChangeDetectionResult {
  requiresReembedding: boolean;
  changedFields: string[];
  reason: string;
}

/**
 * Detect if entity changes require re-embedding
 *
 * Only changes to key fields (name, bio, job_title, etc.) trigger re-embedding.
 * Metadata changes (email, phone, updated_at) do not affect embeddings.
 */
export function detectEmbeddingChange(
  oldEntity: Entity,
  newEntity: Entity
): ChangeDetectionResult {
  // Different types should never happen, but handle it
  if (oldEntity.type !== newEntity.type) {
    return {
      requiresReembedding: true,
      changedFields: ['type'],
      reason: 'Entity type changed',
    };
  }

  const type = oldEntity.type;
  const keyFields = EMBEDDING_KEY_FIELDS[type] || [];

  // No key fields defined for this type
  if (keyFields.length === 0) {
    return {
      requiresReembedding: false,
      changedFields: [],
      reason: 'No key fields for entity type',
    };
  }

  const oldValues = extractKeyFieldValues(oldEntity);
  const newValues = extractKeyFieldValues(newEntity);

  const changedFields: string[] = [];

  // Check entity name change
  if (
    normalizeValue(oldEntity.name || '') !==
    normalizeValue(newEntity.name || '')
  ) {
    changedFields.push('name');
  }

  // Check key fields from properties
  for (const field of keyFields) {
    const oldVal = normalizeValue(oldValues[field]);
    const newVal = normalizeValue(newValues[field]);

    if (oldVal !== newVal) {
      changedFields.push(field);
    }
  }

  if (changedFields.length === 0) {
    return {
      requiresReembedding: false,
      changedFields: [],
      reason: 'No key field changes detected',
    };
  }

  return {
    requiresReembedding: true,
    changedFields,
    reason: `Changed fields: ${changedFields.join(', ')}`,
  };
}

/**
 * Normalize value for comparison
 * Handles undefined, null, and whitespace differences
 */
function normalizeValue(value: string | undefined): string {
  if (value === undefined || value === null) {
    return '';
  }
  return value.trim().toLowerCase();
}

/**
 * Check if entity has existing embedding
 */
export function hasExistingEmbedding(entity: Entity): boolean {
  const status = (entity as any).embedding_status;
  return status === 'ready' || status === 'complete';
}

/**
 * Get the embedding status of an entity
 */
export function getEmbeddingStatus(
  entity: Entity
): 'none' | 'pending' | 'ready' | 'failed' {
  const status = (entity as any).embedding_status;
  if (status === 'ready' || status === 'complete') return 'ready';
  if (status === 'pending' || status === 'processing') return 'pending';
  if (status === 'failed') return 'failed';
  return 'none';
}

/**
 * Get properties from entity
 */
function getEntityProperties(entity: Entity): Record<string, any> {
  return entity.properties || {};
}

/**
 * Determine if entity should be prioritized for embedding
 *
 * User-created entities get higher priority than imported ones.
 * Entities with more key fields filled get higher priority.
 */
export function calculateEmbeddingPriority(
  entity: Entity,
  isUserCreated: boolean
): number {
  let priority = 0;

  // User-created entities get base priority boost
  if (isUserCreated) {
    priority += 100;
  }

  // More filled fields = higher priority
  const keyFields = EMBEDDING_KEY_FIELDS[entity.type] || [];
  const props = getEntityProperties(entity);
  let filledCount = 0;

  // Count name if present
  if (entity.name && entity.name.trim()) {
    filledCount++;
  }

  for (const field of keyFields) {
    if (
      props[field] &&
      typeof props[field] === 'string' &&
      props[field].trim()
    ) {
      filledCount++;
    }
  }

  priority += filledCount * 10;

  return priority;
}

/**
 * Batch entities for embedding by priority
 * Higher priority entities come first
 */
export function sortEntitiesByPriority(
  entities: Array<{ entity: Entity; isUserCreated: boolean }>
): Entity[] {
  return entities
    .map(({ entity, isUserCreated }) => ({
      entity,
      priority: calculateEmbeddingPriority(entity, isUserCreated),
    }))
    .sort((a, b) => b.priority - a.priority)
    .map(({ entity }) => entity);
}
