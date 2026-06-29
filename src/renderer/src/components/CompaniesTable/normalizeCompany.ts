// SPDX-License-Identifier: EUPL-1.2

/**
 * Internal company type for display - extends Entity type with display fields.
 * Carries both camelCase (unified data) and snake_case (legacy direct API)
 * variants so downstream consumers can read whichever they expect.
 */
export interface DisplayCompany {
  id: string;
  name: string;
  domain?: string;
  industry?: string;
  sector?: string;
  website?: string;
  location?: string;
  contactCount?: number; // camelCase from unified data
  contact_count?: number; // snake_case from direct API calls (legacy support)
  createdAt?: string; // camelCase from unified data
  created_at?: string; // snake_case from direct API calls (legacy support)
  updatedAt?: string; // camelCase from unified data
  updated_at?: string; // snake_case from direct API calls (legacy support)
}

// Helper to get value with fallback (camelCase or snake_case)
const getWithFallback = <T>(
  primary: T | undefined,
  fallback: T | undefined,
  defaultVal: T
): T => primary ?? fallback ?? defaultVal;

/**
 * Normalize company data from either camelCase or snake_case source into a
 * DisplayCompany carrying both shapes.
 */
export function normalizeCompany(company: any): DisplayCompany {
  const contactCount = getWithFallback(
    company.contactCount,
    company.contact_count,
    0
  );
  const createdAt = company.createdAt ?? company.created_at;
  const updatedAt = company.updatedAt ?? company.updated_at;

  return {
    id: company.id,
    name: company.name,
    domain: company.domain,
    industry: company.industry,
    sector: company.sector,
    website: company.website,
    location: company.location,
    contactCount,
    contact_count: contactCount,
    createdAt,
    created_at: createdAt,
    updatedAt,
    updated_at: updatedAt,
  };
}
