// SPDX-License-Identifier: EUPL-1.2
/**
 * Entity to Company Transformer
 * Converts backend snake_case entities to frontend camelCase companies
 */

import type { Entity } from '../../types/kg/entity.types';

// Define minimal types needed for transformation
interface DatabaseService {
  all<T = any>(query: string, params?: any[]): Promise<T[]>;
}

interface Company {
  id: string;
  name: string;
  industry?: string | null;
  website?: string | null;
  location?: string | null;
  size?: string | null;
  founded?: string | null;
  description?: string | null;
  specialties?: string[] | null;
  linkedinUrl?: string | null;
  contactCount?: number;
  revenue?: string | null;
  employees?: number | null;
  type?: string | null;
  logoUrl?: string | null;
  domain?: string | null;
  sector?: string | null;
  source?: string | null;
  tags?: string[] | null;
  userId?: string | null;
  createdAt: string;
  updatedAt: string;
}

/**
 * Transform a Company entity into a frontend Company object
 * Backend uses snake_case, frontend uses camelCase
 */
// eslint-disable-next-line complexity
export async function transformEntityToCompany(
  entity: Entity,
  db: DatabaseService,
  preloadedContactCount?: number
): Promise<Company> {
  // Parse properties if it's a JSON string (EntityService returns string, not object)
  let properties: any = {};
  if (typeof entity.properties === 'string') {
    try {
      properties = JSON.parse(entity.properties);
    } catch (error) {
      // eslint-disable-next-line no-console
      console.error('Failed to parse entity properties:', error);
      properties = {};
    }
  } else {
    properties = (entity.properties as any) || {};
  }

  // Use preloaded count if available, otherwise fetch individually
  const contactCount =
    preloadedContactCount ?? (await getCompanyContactCount(db, entity.id));

  // Base company from entity data
  // Convert snake_case (backend) to camelCase (frontend)
  const company: Company = {
    id: entity.id,
    name: (entity.name ?? '') || properties.name || '',
    industry: properties.industry || null,
    website: properties.website || null,
    location: properties.location || null,
    size: properties.size || null,
    founded: properties.founded || null,
    description: properties.description || null,
    specialties: properties.specialties || null,
    linkedinUrl: properties.linkedin_url || properties.linkedinUrl || null,
    contactCount: contactCount,
    revenue: properties.revenue || null,
    employees: properties.employees || null,
    type: properties.type || null,
    logoUrl: properties.logo_url || properties.logoUrl || null,
    domain: properties.domain || null,
    sector: properties.sector || null,
    source: properties.source || null,
    tags: properties.tags || null,
    userId: properties.user_id || null,
    createdAt: entity.created_at || new Date().toISOString(),
    updatedAt: entity.updated_at || new Date().toISOString(),
  };

  return company;
}

/**
 * Get count of contacts related to this company
 * Uses UNION instead of OR for efficient index usage
 */
async function getCompanyContactCount(
  db: DatabaseService,
  companyId: string
): Promise<number> {
  try {
    const query = `
      SELECT COUNT(*) as count FROM (
        SELECT DISTINCT e.id
        FROM entities e
        INNER JOIN relations r ON r.from_entity_id = ? AND r.to_entity_id = e.id
        WHERE e.type = 'Contact' AND e.is_current = 1 AND r.is_current = 1
        UNION
        SELECT DISTINCT e.id
        FROM entities e
        INNER JOIN relations r ON r.to_entity_id = ? AND r.from_entity_id = e.id
        WHERE e.type = 'Contact' AND e.is_current = 1 AND r.is_current = 1
      )
    `;

    const result = await db.all<{ count: number }>(query, [
      companyId,
      companyId,
    ]);
    return result[0]?.count || 0;
  } catch (error) {
    // eslint-disable-next-line no-console
    console.error('Failed to fetch company contact count:', error);
    return 0;
  }
}
