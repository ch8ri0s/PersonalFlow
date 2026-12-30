// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 95.4 — the reads behind "How can I reach this person?"
 * (`IntroPathService`). Each method is one query, whatever the graph size.
 *
 * - `listMarkedContactIds`: contacts the user marked "I know them" (95.3): a
 *   current, undeleted `knows` row from a live `User` entity, the same join
 *   as `EntityQueryBuilder.appendKnownPersonallyCondition`.
 * - `listPathEdges`: every edge a path may walk —
 *   - a person relation (the 95.1 list) between two live contacts;
 *   - a `works_at` from a live contact to a live company whose
 *     `properties.is_current` is true (a shared-employer hop).
 *   Rows from a hidden source or `inferred` never count; a NULL source
 *   (a manual row) does. Requiring two contacts excludes the User marker,
 *   and the type whitelist excludes `met_at`, `participated_in` and the
 *   hidden relation types.
 * - `lastInteractionAt`: `entities.last_interaction_at` of the given ids
 *   (hidden-source interactions never move it, Story 89.5).
 * - `entityTypeOf` (Story 95.5): the `type` of a live entity, so the finder
 *   tells a company with no employees from a contact with no path.
 *
 * Read-only: no try/catch, so an SQL error reaches the caller.
 */
import type { IDatabaseAccess } from '../../types/IDatabaseAccess';
import { PERSON_RELATION_TYPES } from '../../shared/relations/personRelationTypes';
import {
  HIDDEN_SOURCES_JSON,
  recordedSourceSql,
} from '../helpers/recordedSources';
import { BaseRelationSliceRepository } from './BaseRelationSliceRepository';

/** One walkable edge. `company` edges run from a contact to a company. */
export interface IntroPathEdgeRow {
  id: string;
  from_entity_id: string;
  to_entity_id: string;
  relation_type: string;
  properties: string | null;
  /** 'person' between two contacts, 'employer' for current `works_at`. */
  edge_kind: 'person' | 'employer';
}

/** `last_interaction_at` of one entity (null: never contacted). */
export interface IntroPathRecencyRow {
  id: string;
  last_interaction_at: string | null;
}

/** Source a relation promoted by inference carries (never walked). */
const INFERRED_SOURCE = 'inferred';

const LIVE = (alias: string): string =>
  `${alias}.is_current = 1 AND ${alias}.deleted_at IS NULL`;

/**
 * Liveness and type of an endpoint reached by primary key. The unary `+`
 * keeps the planner on the primary key: with a plain column it probes
 * `idx_entities_type_current_created` / `idx_entities_deleted` instead and
 * walks every matching entity per relation (quadratic on a large graph).
 */
const LIVE_ENDPOINT = (alias: string, type: string): string =>
  `+${alias}.is_current = 1 AND +${alias}.deleted_at IS NULL AND +${alias}.type = '${type}'`;

/** NULL (manual) sources count; hidden and inferred ones never do. */
const COUNTED_SOURCE_SQL = `(r.source IS NULL OR (${recordedSourceSql(
  'r.source'
)} AND lower(trim(r.source)) <> '${INFERRED_SOURCE}'))`;

/**
 * `CROSS JOIN` pins the join order: one scan of `relations`, then a primary
 * key probe per endpoint.
 */
const PATH_EDGES_SQL = `
  SELECT r.id, r.from_entity_id, r.to_entity_id, r.relation_type,
         r.properties,
         CASE WHEN r.relation_type = 'works_at' THEN 'employer' ELSE 'person' END
           AS edge_kind
  FROM relations r
  CROSS JOIN entities f ON f.id = r.from_entity_id
  CROSS JOIN entities t ON t.id = r.to_entity_id
  WHERE ${LIVE('r')}
    AND ${LIVE_ENDPOINT('f', 'Contact')}
    AND +t.is_current = 1 AND +t.deleted_at IS NULL
    AND ${COUNTED_SOURCE_SQL}
    AND (
      (r.relation_type IN (SELECT value FROM json_each(?)) AND +t.type = 'Contact')
      OR (r.relation_type = 'works_at' AND +t.type = 'Company'
          AND json_extract(r.properties, '$.is_current') IN (1, 'true'))
    )`;

const MARKED_CONTACTS_SQL = `
  SELECT DISTINCT kp.to_entity_id AS id
  FROM relations kp
  JOIN entities kpu ON kpu.id = kp.from_entity_id AND kpu.type = 'User'
    AND ${LIVE('kpu')}
  JOIN entities c ON c.id = kp.to_entity_id AND c.type = 'Contact'
    AND ${LIVE('c')}
  WHERE kp.relation_type = 'knows' AND ${LIVE('kp')}`;

const RECENCY_SQL = `
  SELECT id, last_interaction_at FROM entities
  WHERE id IN (SELECT value FROM json_each(?))`;

const ENTITY_TYPE_SQL = `
  SELECT type FROM entities
  WHERE id = ? AND is_current = 1 AND deleted_at IS NULL`;

const PERSON_TYPES_JSON = JSON.stringify(PERSON_RELATION_TYPES);

export class IntroPathRepository extends BaseRelationSliceRepository {
  constructor(db: IDatabaseAccess) {
    super(db, 'relations');
  }

  /** Live contacts with a current "I know them" marker from a live User. */
  listMarkedContactIds(): string[] {
    return this.executeQuery<{ id: string }>(MARKED_CONTACTS_SQL).map(
      (row) => row.id
    );
  }

  /** Every edge an intro path may walk, in one read. */
  listPathEdges(): IntroPathEdgeRow[] {
    return this.executeQuery<IntroPathEdgeRow>(PATH_EDGES_SQL, [
      HIDDEN_SOURCES_JSON,
      PERSON_TYPES_JSON,
    ]);
  }

  /** `last_interaction_at` of each id that exists. */
  lastInteractionAt(ids: readonly string[]): IntroPathRecencyRow[] {
    if (ids.length === 0) return [];
    return this.executeQuery<IntroPathRecencyRow>(RECENCY_SQL, [
      JSON.stringify(ids),
    ]);
  }

  /** `type` of the live entity `id`, or null when none is live. */
  entityTypeOf(id: string): string | null {
    return (
      this.executeQuery<{ type: string }>(ENTITY_TYPE_SQL, [id])[0]?.type ??
      null
    );
  }
}
