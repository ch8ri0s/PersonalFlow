// SPDX-License-Identifier: EUPL-1.2
/**
 * Entity Text Utilities
 * Shared utilities for converting entities to searchable text
 *
 * Phase 1F: Extracted from EntityEmbeddingService and TransformersService
 * to eliminate code duplication (DRY principle)
 */

import type { Entity, EntityType } from '../services/kg/EntityService.types';

/**
 * Add properties to parts array if they exist
 */
function addPropertiesIfPresent(
  parts: string[],
  props: Record<string, any>,
  propertyNames: string[]
): void {
  for (const propName of propertyNames) {
    if (props[propName]) {
      parts.push(props[propName]);
    }
  }
}

/**
 * Extract Contact-specific searchable text
 */
function extractContactText(parts: string[], props: Record<string, any>): void {
  addPropertiesIfPresent(parts, props, [
    'first_name',
    'last_name',
    'email',
    'company',
    'job_title',
    'title',
    'bio',
    'notes',
  ]);
}

/**
 * Extract Company-specific searchable text
 */
function extractCompanyText(parts: string[], props: Record<string, any>): void {
  addPropertiesIfPresent(parts, props, [
    'name',
    'company_name',
    'description',
    'industry',
    'location',
    'website',
  ]);
}

/**
 * Extract Meeting-specific searchable text
 */
function extractMeetingText(parts: string[], props: Record<string, any>): void {
  addPropertiesIfPresent(parts, props, ['title', 'description', 'agenda']);
}

/**
 * Extract Note-specific searchable text
 */
function extractNoteText(parts: string[], props: Record<string, any>): void {
  addPropertiesIfPresent(parts, props, ['content', 'title']);
}

/**
 * Extract default entity text (for unknown types)
 */
function extractDefaultText(parts: string[], props: Record<string, any>): void {
  Object.values(props).forEach((value) => {
    if (typeof value === 'string' && value.length > 0 && value.length < 500) {
      parts.push(value);
    }
  });
}

/**
 * Extract type-specific text from entity properties
 */
function extractTypeSpecificText(
  entityType: EntityType,
  props: Record<string, any>,
  parts: string[]
): void {
  switch (entityType) {
    case 'Contact':
      extractContactText(parts, props);
      break;
    case 'Company':
      extractCompanyText(parts, props);
      break;
    case 'Email':
      addPropertiesIfPresent(parts, props, ['address']);
      break;
    case 'Phone':
      addPropertiesIfPresent(parts, props, ['number']);
      break;
    case 'Meeting':
      extractMeetingText(parts, props);
      break;
    case 'Note':
      extractNoteText(parts, props);
      break;
    default:
      extractDefaultText(parts, props);
  }
}

/**
 * Convert entity to searchable text for embedding generation
 *
 * This is the canonical implementation used across the codebase for:
 * - Embedding generation (EntityEmbeddingService)
 * - LLM text processing (TransformersService)
 * - Search indexing (SearchService)
 *
 * @param entity - Entity to convert to searchable text
 * @returns Searchable text representation of entity
 */
export function entityToSearchableText(entity: Entity): string {
  const parts: string[] = [];
  const props = entity.properties || {};

  // Always include entity name and type
  if (entity.name) parts.push(entity.name);
  parts.push(entity.type);

  // Extract type-specific properties
  extractTypeSpecificText(entity.type, props, parts);

  // Add tags if present (used in TransformersService)
  if (props.tags && Array.isArray(props.tags)) {
    parts.push(...props.tags);
  }

  return parts.filter(Boolean).join(' ').trim();
}

/**
 * Get searchable fields for an entity type
 * Used for change detection in embedding regeneration
 *
 * @param entityType - Entity type to get searchable fields for
 * @returns Array of property names that are searchable
 */
export function getSearchableFields(entityType: EntityType): string[] {
  const searchableFields: Record<EntityType, string[]> = {
    Contact: [
      'first_name',
      'last_name',
      'email',
      'company',
      'job_title',
      'title',
      'bio',
      'notes',
    ],
    Company: [
      'name',
      'company_name',
      'description',
      'industry',
      'location',
      'website',
    ],
    Email: ['address'],
    Phone: ['number'],
    Meeting: ['title', 'description', 'agenda'],
    Note: ['content', 'title'],
    User: ['username', 'email'],
    Tag: ['name'],
    SocialProfile: ['username', 'url'],
    Call: ['notes', 'summary'],
    Activity: ['description'],
    Setting: [],
    Preference: [],
    Consent: [],
    Integration: [],
    SyncState: [],
    SyncConfig: [],
    VideoConferencePlatform: [],
    EmailProvider: [],
    SavedPath: ['name', 'notes'],
    AuditLog: ['description'],
    // Tasks are never embedded (hidden from search); no searchable fields.
    Task: [],
  };

  return searchableFields[entityType] || [];
}

/**
 * Check if any searchable fields have changed between old and new entity data
 * Used to determine if embedding regeneration is needed
 */
export function hasSearchableFieldsChanged(
  oldEntity: Entity,
  newProperties: Record<string, any>
): boolean {
  const fieldsToCheck = getSearchableFields(oldEntity.type);
  for (const field of fieldsToCheck) {
    const oldValue = oldEntity.properties?.[field];
    const newValue = newProperties[field];
    if (newValue !== undefined && oldValue !== newValue) {
      return true;
    }
  }
  return false;
}
