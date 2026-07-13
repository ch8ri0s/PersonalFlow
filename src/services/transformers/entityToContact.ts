// SPDX-License-Identifier: EUPL-1.2
/**
 * Entity to Contact Transformer
 * Converts backend snake_case entities to frontend camelCase contacts
 */

import type { Entity } from '../../types/kg/entity.types';
import { logger } from '../../utils/logger';

/**
 * Safely parse tags from any format into a string array.
 * Handles: null, undefined, string[], JSON string, bare string, invalid values.
 */
function parseTags(tags: unknown): string[] {
  if (!tags) return [];
  if (Array.isArray(tags)) return tags;
  if (typeof tags === 'string') {
    try {
      const parsed = JSON.parse(tags);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
}

// Define minimal types needed for transformation
interface DatabaseService {
  all<T = any>(query: string, params?: any[]): Promise<T[]>;
}

interface ContactEmail {
  id: string;
  contactId: string;
  email: string;
  type: string;
  isPrimary: boolean;
  createdAt: string;
}

interface ContactPhone {
  id: string;
  contactId: string;
  phone: string;
  type: string;
  isPrimary: boolean;
  isWhatsapp: boolean;
  createdAt: string;
}

interface Contact {
  id: string;
  firstName: string;
  lastName: string;
  displayName?: string | null;
  email?: string | null;
  phone?: string | null;
  company?: string | null;
  companyId?: string | null;
  jobTitle?: string | null;
  title?: string | null;
  location?: string | null;
  bio?: string | null;
  avatarUrl?: string | null;
  linkedin?: string | null;
  twitter?: string | null;
  github?: string | null;
  website?: string | null;
  notes?: string | null;
  tags?: string[] | null;
  lastContacted?: string | null;
  source?: string | null;
  userId?: string | null;
  createdAt: string;
  updatedAt: string;
  /** Story 55.1: last real verification event; null = never verified. */
  lastVerifiedAt?: string | null;
  /** Story 55.5: most-recent interaction timestamp; null = never interacted. */
  lastInteractionAt?: string | null;
  /** Story 55.5: type of the most-recent interaction (`'email'` / `'meeting'`). */
  lastInteractionType?: string | null;
  emails?: ContactEmail[];
  phones?: ContactPhone[];
}

/**
 * Transform a Contact entity with its relationships into a frontend Contact object
 * Backend uses snake_case, frontend uses camelCase
 */
// eslint-disable-next-line complexity
export async function transformEntityToContact(
  entity: Entity,
  db: DatabaseService
): Promise<Contact> {
  // Parse properties if it's a JSON string (EntityService returns string, not object)
  let properties: any = {};
  if (typeof entity.properties === 'string') {
    try {
      properties = JSON.parse(entity.properties);
    } catch (error) {
      logger.error('Failed to parse entity properties:', error as Error);
      properties = {};
    }
  } else {
    properties = (entity.properties as any) || {};
  }

  // Check for pre-hydrated emails/phones from ContactHydrationService
  // If present, use them; otherwise fall back to database fetch
  const hasHydratedEmails = Array.isArray(properties.emails);
  const hasHydratedPhones = Array.isArray(properties.phones);

  // Only fetch from DB if not already hydrated
  const emailRows = hasHydratedEmails
    ? []
    : await fetchRelatedEntities(db, entity.id, 'Email');
  const phoneRows = hasHydratedPhones
    ? []
    : await fetchRelatedEntities(db, entity.id, 'Phone');

  // Base contact from entity data
  // Convert snake_case (backend) to camelCase (frontend)
  // Build display name with fallbacks:
  // display_name -> entity.name -> first+last -> primary email -> 'Unnamed Contact'
  const firstName = properties.first_name || '';
  const lastName = properties.last_name || '';
  const fullName = `${firstName} ${lastName}`.trim();

  // Get primary email from hydrated data for fallback
  const primaryEmail = hasHydratedEmails
    ? properties.emails.find((e: any) => e.is_primary)?.address ||
      properties.emails[0]?.address ||
      null
    : null;

  const computedDisplayName =
    properties.display_name ||
    (entity.name ?? '') ||
    fullName ||
    primaryEmail ||
    'Unnamed Contact';

  const contact: Contact = {
    id: entity.id,
    firstName,
    lastName,
    displayName: computedDisplayName,
    email: properties.email || null,
    phone: properties.phone || null,
    company: properties.company || null,
    companyId: properties.company_id || null,
    jobTitle: properties.job_title || properties.current_position || null,
    title: properties.title || null,
    location: properties.location || null,
    bio: properties.bio || null,
    avatarUrl: properties.avatar_url || null,
    linkedin: properties.linkedin || properties.linkedin_url || null,
    twitter: properties.twitter || null,
    github: properties.github || null,
    website: properties.website || null,
    notes: properties.notes || null,
    tags: parseTags(properties.tags),
    lastContacted: properties.last_contacted || null,
    source: properties.source || null,
    userId: properties.user_id || null,
    createdAt: entity.created_at || new Date().toISOString(),
    updatedAt: entity.updated_at || new Date().toISOString(),
    // Story 55.1: verification timestamp (audit column, not a property).
    // null = never verified — the whole point is that it stays independent
    // of updatedAt.
    lastVerifiedAt: entity.last_verified_at ?? null,
    // Story 55.5: denormalized interaction recency (audit columns on `entities`,
    // not properties). `EntityQueryBuilder` does raw `SELECT *`, so these flow
    // through on the row. null = never interacted.
    lastInteractionAt: entity.last_interaction_at ?? null,
    lastInteractionType: entity.last_interaction_type ?? null,
  };

  // Transform emails from snake_case to camelCase
  // Use pre-hydrated data if available, otherwise use database rows
  if (hasHydratedEmails) {
    contact.emails = properties.emails.map(
      (hydratedEmail: any, index: number) => ({
        id: `email_${entity.id}_${index}`,
        contactId: entity.id,
        email: hydratedEmail.address || '',
        type: hydratedEmail.type || 'work',
        isPrimary: hydratedEmail.is_primary || index === 0,
        createdAt: entity.created_at || new Date().toISOString(),
      })
    );
  } else {
    contact.emails = emailRows.map((row, index) => {
      const props = (row.properties as any) || {};
      return {
        id: row.id,
        contactId: entity.id,
        email: props.email || props.address || '',
        type: props.type || 'work',
        isPrimary:
          props.is_primary === 1 || props.is_primary === true || index === 0,
        createdAt: row.created_at || new Date().toISOString(),
      } as ContactEmail;
    });
  }

  // Transform phones from snake_case to camelCase
  // Use pre-hydrated data if available, otherwise use database rows
  if (hasHydratedPhones) {
    contact.phones = properties.phones.map(
      (hydratedPhone: any, index: number) => ({
        id: `phone_${entity.id}_${index}`,
        contactId: entity.id,
        phone: hydratedPhone.number || '',
        type: hydratedPhone.type || 'work',
        isPrimary: hydratedPhone.is_primary || index === 0,
        isWhatsapp: false,
        createdAt: entity.created_at || new Date().toISOString(),
      })
    );
  } else {
    contact.phones = phoneRows.map((row, index) => {
      const props = (row.properties as any) || {};
      return {
        id: row.id,
        contactId: entity.id,
        phone: props.phone || props.number || '',
        type: props.type || 'work',
        isPrimary:
          props.is_primary === 1 || props.is_primary === true || index === 0,
        isWhatsapp:
          props.is_whatsapp === 1 || props.is_whatsapp === true || false,
        createdAt: row.created_at || new Date().toISOString(),
      } as ContactPhone;
    });
  }

  return contact;
}

/**
 * Fetch related entities by relationship type
 */
async function fetchRelatedEntities(
  db: DatabaseService,
  entityId: string,
  relatedType: string
): Promise<Entity[]> {
  try {
    // Uses UNION instead of OR for efficient index usage on relations table
    const query = `
      SELECT e.*
      FROM entities e
      INNER JOIN relations r ON r.from_entity_id = ? AND r.to_entity_id = e.id
      WHERE e.type = ? AND r.is_current = 1 AND e.is_current = 1 AND e.deleted_at IS NULL
      UNION
      SELECT e.*
      FROM entities e
      INNER JOIN relations r ON r.to_entity_id = ? AND r.from_entity_id = e.id
      WHERE e.type = ? AND r.is_current = 1 AND e.is_current = 1 AND e.deleted_at IS NULL
    `;

    return await db.all<Entity>(query, [
      entityId,
      relatedType,
      entityId,
      relatedType,
    ]);
  } catch (error) {
    // Graceful degradation is intentional and tested ("should handle
    // database query errors gracefully" — must NOT throw, so the contact
    // still renders without its emails/phones). The gap this closes is
    // observability: the previous log named neither the contact nor the
    // relation type, so an operator could see that a fetch failed but not
    // WHICH contact silently lost its methods. Log entityId + relatedType
    // so the degradation is traceable in monitoring.
    logger.error(`Failed to fetch related ${relatedType} entities`, {
      entityId,
      relatedType,
      error: (error as Error).message,
    });
    return [];
  }
}
