// SPDX-License-Identifier: EUPL-1.2
/**
 * Production KG adapters for the EmailMetadataTagWorkflow (Epic 46).
 *
 * The workflow depends on two narrow ports — `ContactResolverLike` (email →
 * contact id) and `TaggedWithCheckerLike` (does contact already have this tag?).
 * These adapters bind those ports to the real Knowledge Graph services.
 *
 * Email storage in the KG: addresses are their own `Email` entities, linked to
 * their owner via a `Contact -[has_email]-> Email` relation. So resolving a
 * contact from an address is: findByEmail(addr) → Email entity id → reverse
 * `has_email` lookup → `from_entity_id` is the Contact. The `tagged_with` check
 * reuses the exact relation-query shape proven in `TagNormalizationService`.
 */

import type { ServiceResult } from '../../../../utils/ServiceResultBuilder';
import type { Entity } from '../../EntityService.types';
import type {
  ContactResolverLike,
  TaggedWithCheckerLike,
} from '../EmailMetadataTagWorkflow';

interface RelationLite {
  id: string;
  from_entity_id: string;
  to_entity_id: string;
  relation_type: string;
}

/** Narrow slice of SearchService used to find an Email entity by address. */
export interface EmailEntitySearchLike {
  findByEmail(email: string): Promise<ServiceResult<Entity[]>>;
}

/** Narrow slice of RelationshipService used for reverse + existence queries. */
export interface RelationQueryLike {
  queryRelations(
    options: Record<string, unknown>
  ): Promise<ServiceResult<RelationLite[]>>;
}

/**
 * Resolves a normalized (lowercased) email address to the id of the Contact
 * entity that owns it, or `null` when no contact matches.
 */
export class KgContactEmailResolver implements ContactResolverLike {
  constructor(
    private readonly search: EmailEntitySearchLike,
    private readonly relations: RelationQueryLike
  ) {}

  async resolveContactIdByEmail(email: string): Promise<string | null> {
    const found = await this.search.findByEmail(email);
    if (!found.success || !found.data || found.data.length === 0) return null;

    for (const emailEntity of found.data) {
      const owner = await this.relations.queryRelations({
        to_entity_id: emailEntity.id,
        relation_type: 'has_email',
        is_current: true,
      });
      const first = owner.success ? owner.data?.[0] : undefined;
      if (first?.from_entity_id) return first.from_entity_id;
    }
    return null;
  }
}

/**
 * Checks whether a Contact already has an active `tagged_with` relation to a
 * given Tag — used to suppress redundant suggestions.
 */
export class KgTaggedWithChecker implements TaggedWithCheckerLike {
  constructor(private readonly relations: RelationQueryLike) {}

  async hasActiveTaggedWith(
    contactId: string,
    tagId: string
  ): Promise<boolean> {
    const result = await this.relations.queryRelations({
      from_entity_id: contactId,
      to_entity_id: tagId,
      relation_type: 'tagged_with',
      is_current: true,
    });
    return !!(result.success && result.data && result.data.length > 0);
  }
}
