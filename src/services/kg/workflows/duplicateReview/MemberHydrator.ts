// SPDX-License-Identifier: EUPL-1.2
/**
 * Hydrates duplicate-group members with their live entities.
 *
 * Extracted verbatim from DuplicateReviewService.hydrateMembers so the
 * orchestrator can delegate the side-by-side hydration concern.
 *
 * @module duplicateReview/MemberHydrator
 */
import type { Entity } from '../../../../types/kg';
import type { EntityServiceFacade } from '../../EntityServiceFacade';
import type { ContactHydrationService } from '../../contacts/ContactHydrationService';
import type { DuplicateGroupMember } from '../../../../repositories/DuplicateGroupRepository';

export class MemberHydrator {
  private entityService: EntityServiceFacade;
  private contactHydrationService: ContactHydrationService;

  constructor(
    entityService: EntityServiceFacade,
    contactHydrationService: ContactHydrationService
  ) {
    this.entityService = entityService;
    this.contactHydrationService = contactHydrationService;
  }

  /**
   * Hydrate group members with their live entities. Contact entities are
   * additionally enriched with related emails/phones/company via
   * ContactHydrationService — the same data the detection pipeline scored on —
   * so the side-by-side review compares exactly what matched.
   */
  async hydrateMembers(
    entity_type: 'Contact' | 'Company',
    members: DuplicateGroupMember[]
  ): Promise<Array<DuplicateGroupMember & { entity: Entity | null }>> {
    const withEntities = await Promise.all(
      members.map(async (member) => {
        const entityResult = await this.entityService.getEntity(
          member.entity_id
        );
        return {
          ...member,
          entity: entityResult.success ? entityResult.data || null : null,
        };
      })
    );

    if (entity_type !== 'Contact') return withEntities;

    const entities = withEntities
      .map((m) => m.entity)
      .filter((e): e is Entity => e != null);
    if (entities.length === 0) return withEntities;

    // meeting_ids are raw IDs — noise in a field-by-field review table
    const hydrationResult = await this.contactHydrationService.hydrateContacts(
      entities,
      { includeMeetingIds: false }
    );
    if (!hydrationResult.success || !hydrationResult.data) {
      return withEntities;
    }

    const hydratedById = new Map(hydrationResult.data.map((e) => [e.id, e]));
    return withEntities.map((member) =>
      member.entity
        ? {
            ...member,
            entity: hydratedById.get(member.entity.id) ?? member.entity,
          }
        : member
    );
  }
}
