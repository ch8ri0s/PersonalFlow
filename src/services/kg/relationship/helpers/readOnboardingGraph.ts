// SPDX-License-Identifier: EUPL-1.2
/**
 * The onboarding graph pane's one read (Story 93.2): true counts plus capped
 * contact, organisation and current `works_at` rows, in arrival order.
 *
 * Compact on purpose: ids, organisation names and link pairs only, no
 * property blobs, so a 10,000-contact address book stays one cheap read the
 * pane can repeat on every `kg:change`.
 *
 * Links are read as every current `works_at` pair (one index range on
 * `relation_type`) and filtered here against the returned ids. Joining
 * relations to the capped id sets in SQL made the planner probe every
 * contact × organisation pair: ~1s on 10k contacts and 800 organisations,
 * against a few ms this way. No id list is ever bound as SQL parameters
 * (SQLite caps those at 999).
 */
import type { IDatabaseAccess } from '../../../../types/IDatabaseAccess';
import type { OnboardingGraphSnapshot } from '../../RelationshipService.types';

/** Most contacts (and organisations) one read returns. */
export const ONBOARDING_GRAPH_MAX_ROWS = 10000;

/** A contact can hold several current roles; links are capped at twice the rows. */
const LINKS_PER_ROW = 2;

const LIVE_ENTITY = 'is_current = 1 AND deleted_at IS NULL';

type EntityKind = 'Contact' | 'Company';

async function countLive(
  db: IDatabaseAccess,
  type: EntityKind
): Promise<number> {
  const rows = await db.all<{ total: number }>(
    `SELECT COUNT(*) AS total FROM entities WHERE type = ? AND ${LIVE_ENTITY}`,
    [type]
  );
  return rows[0]?.total ?? 0;
}

function readCapped<T>(
  db: IDatabaseAccess,
  columns: string,
  type: EntityKind,
  cap: number
): Promise<T[]> {
  return db.all<T>(
    `SELECT ${columns} FROM entities
     WHERE type = ? AND ${LIVE_ENTITY}
     ORDER BY created_at, id
     LIMIT ?`,
    [type, cap]
  );
}

export async function readOnboardingGraph(
  db: IDatabaseAccess,
  limit: number = ONBOARDING_GRAPH_MAX_ROWS
): Promise<OnboardingGraphSnapshot> {
  const cap = Math.max(
    0,
    Math.min(Math.floor(limit), ONBOARDING_GRAPH_MAX_ROWS)
  );

  const [contactTotal, organisationTotal, contacts, organisations, pairs] =
    await Promise.all([
      countLive(db, 'Contact'),
      countLive(db, 'Company'),
      readCapped<{ id: string }>(db, 'id', 'Contact', cap),
      readCapped<{ id: string; name: string | null }>(
        db,
        'id, name',
        'Company',
        cap
      ),
      db.all<{ contact_id: string; organisation_id: string }>(
        `SELECT from_entity_id AS contact_id, to_entity_id AS organisation_id
         FROM relations
         WHERE relation_type = 'works_at'
           AND is_current = 1
           AND deleted_at IS NULL
         ORDER BY created_at, id`
      ),
    ]);

  const contactIds = new Set(contacts.map((row) => row.id));
  const organisationIds = new Set(organisations.map((row) => row.id));
  const links = pairs
    .filter(
      (pair) =>
        contactIds.has(pair.contact_id) &&
        organisationIds.has(pair.organisation_id)
    )
    .slice(0, cap * LINKS_PER_ROW)
    .map((pair) => ({
      contact_id: pair.contact_id,
      organisation_id: pair.organisation_id,
    }));

  return {
    contact_total: contactTotal,
    organisation_total: organisationTotal,
    contacts: contacts.map((row) => ({ id: row.id })),
    organisations: organisations.map((row) => ({
      id: row.id,
      name: row.name ?? '',
    })),
    links,
  };
}
