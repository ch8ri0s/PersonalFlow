// SPDX-License-Identifier: EUPL-1.2
/**
 * Contact Relation Repository
 *
 * Read-only repository that fetches the relation rows needed to hydrate a
 * batch of contacts with their related emails, phones, company, and meeting
 * IDs. It joins `relations` to `entities` and returns flat snake_case
 * `HydrationRow` records.
 *
 * It exists so that ContactHydrationService no longer reaches into
 * `db.db.prepare(...)` directly: all SQL now flows through
 * `BaseRepository.executeQuery`, gaining prepared-statement caching and
 * performance monitoring while staying injection-safe (fully parameterized,
 * including the relation_type list).
 *
 * Lifecycle CRUD (create/update/delete) is intentionally unsupported — this
 * repo only reads. It extends `BaseRelationSliceRepository`, which supplies
 * the six required throw-stubs.
 *
 * @module ContactRelationRepository
 */

import type { IDatabaseAccess } from '../types/IDatabaseAccess';
import { BaseRelationSliceRepository } from './relation/BaseRelationSliceRepository';

/**
 * Row type for the contact hydration query result.
 *
 * Shared with ContactHydrationService (re-exported there for backwards
 * compatibility) so both layers agree on one snake_case shape.
 */
export interface HydrationRow {
  contact_id: string;
  relation_type: string;
  relation_properties: string | null;
  entity_id: string;
  entity_name: string | null;
  entity_properties: string | null;
  /** When the relation was created (oldest-primary tie-break for dedup keys). */
  relation_created_at?: string | null;
}

export class ContactRelationRepository extends BaseRelationSliceRepository {
  constructor(db: IDatabaseAccess) {
    super(db, 'relations');
  }

  /**
   * Fetch the relation rows used to hydrate the given contacts.
   *
   * Returns rows for the requested relation types only, excluding
   * soft-deleted relations and entities, and non-current entities. Ordering
   * matches the legacy query (from_entity_id, relation_type, created_at DESC)
   * so that "most recent current employment" semantics are preserved by
   * downstream processing.
   *
   * The relation_type list is parameterized (not string-concatenated) so the
   * statement is cacheable and injection-safe.
   *
   * @param contactIds - Contact entity IDs to fetch relations for
   * @param relationTypes - Bare relation type strings (e.g. ['has_email'])
   * @returns Flat HydrationRow records (synchronous)
   */
  findHydrationRowsForContacts(
    contactIds: string[],
    relationTypes: string[]
  ): HydrationRow[] {
    if (contactIds.length === 0 || relationTypes.length === 0) {
      return [];
    }

    const contactPlaceholders = contactIds.map(() => '?').join(',');
    const typePlaceholders = relationTypes.map(() => '?').join(',');

    const sql = `
      SELECT
        r.from_entity_id as contact_id,
        r.relation_type,
        r.properties as relation_properties,
        r.created_at as relation_created_at,
        e.id as entity_id,
        e.name as entity_name,
        e.properties as entity_properties
      FROM relations r
      INNER JOIN entities e ON r.to_entity_id = e.id
      WHERE r.from_entity_id IN (${contactPlaceholders})
        AND r.relation_type IN (${typePlaceholders})
        AND r.deleted_at IS NULL
        AND e.is_current = 1
        AND e.deleted_at IS NULL
      ORDER BY r.from_entity_id, r.relation_type, r.created_at DESC
    `;

    return this.executeQuery<HydrationRow>(sql, [
      ...contactIds,
      ...relationTypes,
    ]);
  }
}
