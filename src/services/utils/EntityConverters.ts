/**
 * Entity Converters
 *
 * Utility functions to convert between Knowledge Graph entities
 * and domain models (Contact, Company, etc.)
 */

import { Entity } from '../../types/knowledgeGraph';
import { Contact, Company } from '../../types/database';

/**
 * Convert KG Entity to Contact domain model
 */
export function entityToContact(entity: Entity): Contact {
  const properties = entity.properties || {};

  return {
    id: entity.id,
    first_name: properties.first_name || '',
    last_name: properties.last_name || '',
    full_name:
      properties.full_name ||
      `${properties.first_name || ''} ${properties.last_name || ''}`.trim(),
    email: properties.email || null,
    phone: properties.phone || null,
    company: properties.company || null,
    position: properties.position || null,
    bio: properties.bio || null,
    avatar_url: properties.avatar_url || null,
    linkedin: properties.linkedin_url || null,
    twitter_url: properties.twitter_url || null,
    website_url: properties.website_url || null,
    last_contacted_at: properties.last_contacted_at || null,
    created_at: entity.created_at?.toISOString() || new Date().toISOString(),
    updated_at: entity.updated_at?.toISOString() || new Date().toISOString(),
    tags: properties.tags || [],
    notes: properties.notes || '',
    is_favorite: properties.is_favorite || false,
    custom_fields: properties.custom_fields || {},
    embeddings: properties.embeddings,
    embeddings_version: properties.embeddings_version,
  };
}

/**
 * Convert KG Entity to Company domain model
 */
export function entityToCompany(entity: Entity): Company {
  const properties = entity.properties || {};

  return {
    id: entity.id,
    name: entity.name || properties.name || '',
    domain: properties.domain || null,
    industry: properties.industry || null,
    size: properties.size || null,
    website: properties.website || null,
    linkedin: properties.linkedin_url || null,
    // twitter_url is not part of Company type, use custom_fields instead
    description: properties.description || null,
    logo_url: properties.logo_url || null,
    created_at: entity.created_at?.toISOString() || new Date().toISOString(),
    updated_at: entity.updated_at?.toISOString() || new Date().toISOString(),
  };
}

/**
 * Convert Contact domain model to Entity properties
 */
export function contactToEntityProperties(
  contact: Partial<Contact>
): Record<string, any> {
  // Remove id and timestamp fields that are managed by Entity
  const { id, created_at, updated_at, ...properties } = contact;

  return {
    ...properties,
    full_name:
      contact.full_name ||
      `${contact.first_name || ''} ${contact.last_name || ''}`.trim(),
  };
}

/**
 * Convert Company domain model to Entity properties
 */
export function companyToEntityProperties(
  company: Partial<Company>
): Record<string, any> {
  // Remove id and timestamp fields that are managed by Entity
  const { id, created_at, updated_at, ...properties } = company;

  return properties;
}

/**
 * Safe conversion with type checking
 */
export function safeEntityToContact(
  entity: Entity | null | undefined
): Contact | null {
  if (!entity) return null;
  if (entity.type !== 'Contact') return null;
  return entityToContact(entity);
}

/**
 * Safe conversion with type checking
 */
export function safeEntityToCompany(
  entity: Entity | null | undefined
): Company | null {
  if (!entity) return null;
  if (entity.type !== 'Company') return null;
  return entityToCompany(entity);
}

/**
 * Convert array of entities to contacts
 */
export function entitiesToContacts(entities: Entity[]): Contact[] {
  return entities.filter((e) => e.type === 'Contact').map(entityToContact);
}

/**
 * Convert array of entities to companies
 */
export function entitiesToCompanies(entities: Entity[]): Company[] {
  return entities.filter((e) => e.type === 'Company').map(entityToCompany);
}
