/**
 * Entity Text Utilities
 * Shared utilities for converting entities to searchable text
 *
 * Phase 1F: Extracted from EntityEmbeddingService and TransformersService
 * to eliminate code duplication (DRY principle)
 */

import type { Entity, EntityType } from '../services/kg/EntityService.types';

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

  // Always include entity name and type
  if (entity.name) parts.push(entity.name);
  parts.push(entity.type);

  // Extract type-specific properties
  const props = entity.properties || {};

  switch (entity.type) {
    case 'Contact':
      if (props.first_name) parts.push(props.first_name);
      if (props.last_name) parts.push(props.last_name);
      if (props.email) parts.push(props.email);
      if (props.company) parts.push(props.company);
      if (props.job_title) parts.push(props.job_title);
      if (props.title) parts.push(props.title);
      if (props.bio) parts.push(props.bio);
      if (props.notes) parts.push(props.notes);
      break;

    case 'Company':
      if (props.name) parts.push(props.name);
      if (props.company_name) parts.push(props.company_name); // TransformersService used this
      if (props.description) parts.push(props.description);
      if (props.industry) parts.push(props.industry);
      if (props.location) parts.push(props.location);
      if (props.website) parts.push(props.website);
      break;

    case 'Email':
      if (props.address) parts.push(props.address);
      break;

    case 'Phone':
      if (props.number) parts.push(props.number);
      break;

    case 'Meeting':
      if (props.title) parts.push(props.title);
      if (props.description) parts.push(props.description);
      if (props.agenda) parts.push(props.agenda);
      break;

    case 'Note':
      if (props.content) parts.push(props.content);
      if (props.title) parts.push(props.title);
      break;

    default:
      // For other types, include name and any text-like properties
      Object.values(props).forEach((value) => {
        if (typeof value === 'string' && value.length > 0 && value.length < 500) {
          parts.push(value);
        }
      });
  }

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
    Contact: ['first_name', 'last_name', 'email', 'company', 'job_title', 'title', 'bio', 'notes'],
    Company: ['name', 'company_name', 'description', 'industry', 'location', 'website'],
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
  };

  return searchableFields[entityType] || [];
}
