// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * Apple Contacts — Company Handler
 *
 * Extracted from AppleContactsSyncService.ts for module decomposition.
 * Finds or creates Company entities and links them via works_at relations.
 */

import type { ServiceResult } from '../../../utils/ServiceResultBuilder';
import type {
  Entity,
  EntityService,
} from '../../../services/kg/EntityService.types';
import type { RelationshipService } from '../../../services/kg/RelationshipService.types';
import type { SearchService } from '../../../services/kg/SearchService.types';

/** Dependencies required by company handler operations */
export interface CompanyHandlerDeps {
  entityService: EntityService;
  relationshipService: RelationshipService;
  searchService: SearchService;
}

/**
 * Find or create a Company entity for organization name.
 * Returns company entity ID, or null if creation fails.
 */
export async function findOrCreateCompany(
  deps: CompanyHandlerDeps,
  contactId: string,
  organizationName: string,
  jobTitle?: string
): Promise<string | null> {
  // Search for existing company by name
  const searchResult = await deps.searchService.searchByName(
    organizationName,
    'Company'
  );

  let companyId: string | null = null;

  if (
    searchResult.success &&
    searchResult.data &&
    searchResult.data.length > 0
  ) {
    // Check for exact match (case-insensitive)
    const exactMatch = searchResult.data.find(
      (e: Entity) =>
        (e.name || '').toLowerCase().trim() ===
        organizationName.toLowerCase().trim()
    );
    companyId = exactMatch ? exactMatch.id : null;
  }

  // Create new Company if none found
  if (!companyId) {
    const createResult = await deps.entityService.createEntity('Company', {
      name: organizationName,
    });
    if (createResult.success && createResult.data) {
      companyId = createResult.data.id;
    }
  }

  if (!companyId) return null;

  // Check if works_at relation already exists
  // Note: interface returns Promise<boolean>, but facade returns Promise<ServiceResult<boolean>>
  // Handle both to be safe at runtime where facade is injected
  const existsRaw = await deps.relationshipService.relationExists(
    contactId,
    companyId,
    'works_at'
  );
  const alreadyLinked =
    typeof existsRaw === 'boolean'
      ? existsRaw
      : ((existsRaw as unknown as ServiceResult<boolean>)?.data ?? false);

  if (alreadyLinked) {
    return companyId; // Already linked, skip
  }

  // Create works_at relation
  await deps.relationshipService.createRelation({
    from: contactId,
    to: companyId,
    type: 'works_at',
    properties: {
      job_title: jobTitle || undefined,
      is_current: true,
    },
  });

  return companyId;
}
