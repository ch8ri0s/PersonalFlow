// SPDX-License-Identifier: EUPL-1.2
/**
 * GapRollupRepository (Epic 49, Story 49.2) — bulk reads behind the
 * graph-wide gap rollup.
 *
 * Each method is one query over the whole contact population, so the rollup
 * runs a constant number of queries however many contacts there are. The gap
 * rules themselves are not here: `InsightsService.gapRollup` groups these
 * rows by contact and runs the same `evaluateGaps` that `gapAnalysis` uses,
 * so the two cannot disagree. Property presence stays in JS because
 * `hasMeaningfulValue` recurses and trims with JS whitespace semantics that
 * SQL `TRIM` / `json_tree` do not reproduce.
 *
 * Each read mirrors the per-contact read path of `GapAnalysisService.analyze`:
 * - population: `getEntity` filters `deleted_at IS NULL`; the rollup also
 *   requires `is_current = 1` and `type = 'Contact'`;
 * - relations: `getEntityRelationsByDirection` filters `relations.is_current`
 *   only, so a relation to a soft-deleted endpoint still counts;
 * - notes: dated by the Note entity, which `getEntity` returns only while
 *   `deleted_at IS NULL`;
 * - interactions: the newest recorded `contact_interactions` row at or before
 *   a bound, as `ContactInteractionRepository.getLatestInteraction(id,
 *   notAfter)` — hidden-source rows excluded the same way (Story 89.5).
 *
 * Orphan predicate: a contact is an orphan when no current relation names it
 * as either endpoint. {@link CONNECTED_IDS_SQL} is that definition; the MCP
 * `crm-summary` tool keeps its own copy of the same SQL for
 * `orphan_contacts`, held equal by `gapRollupParity.test.ts`. `crm-summary`'s
 * `contacts_missing_info` (no email AND no phone, properties only) is a
 * different predicate and not a gap type.
 *
 * Read-only and transaction-safe: no try/catch, so an SQL error propagates and
 * the caller's `safeExecute` reports a failure instead of zero counts.
 */

import { BaseRepository } from './BaseRepository';
import {
  HIDDEN_SOURCES_JSON,
  recordedSourceSql,
} from './helpers/recordedSources';
import type { IDatabaseAccess } from '../types/IDatabaseAccess';
import type { Entity } from '../services/kg/EntityService.types';
import type { Relation } from '../services/kg/RelationshipService.types';
import { notKnownPersonallyMarkerSql } from '../types/kg/hiddenKinds';
import {
  agentCompanyBlindPropertiesSql,
  agentConnectedIdsSql,
  agentHiddenEmployerIdsSql,
  agentScopedEntitySql,
  agentScopedRelationSql,
  type AgentReadScope,
} from '../types/kg/agentReadScope';

/** One current contact with the columns the gap rules read. */
export interface GapRollupContactRow {
  id: string;
  /** `entities.name`, a display-name fallback for the Story 49.5 review list. */
  name: string | null;
  properties: string | null;
  created_at: string | null;
  last_interaction_at: string | null;
}

/** A Note owned by a contact, dated by the Note entity. */
export interface GapRollupNoteRow {
  contact_id: string;
  created_at: string | null;
}

/** A contact's newest interaction at or before the bound. */
export interface GapRollupInteractionRow {
  contact_id: string;
  occurred_at: string;
}

interface RelationRow {
  id: string;
  from_entity_id: string;
  to_entity_id: string;
  relation_type: string;
  properties: string | null;
}

/** Outgoing relation types the presence and recency rules read. */
const PRESENCE_RELATION_TYPES = [
  'has_email',
  'has_phone',
  'has_social_profile',
  'works_at',
  'has_note',
] as const;

/** The rollup population: current, non-deleted contacts. */
const CONTACT_POPULATION_SQL = `
  e.type = 'Contact' AND e.is_current = 1 AND e.deleted_at IS NULL`;

/**
 * Every entity some current relation names as an endpoint. Two indexed
 * single-column reads joined by `UNION`, not an `OR` across columns.
 */
const CONNECTED_IDS_SQL = `
  SELECT from_entity_id FROM relations WHERE is_current = 1
    AND ${notKnownPersonallyMarkerSql()}
  UNION
  SELECT to_entity_id FROM relations WHERE is_current = 1
    AND ${notKnownPersonallyMarkerSql()}`;

/** ` AND <e in scope>` with an agent scope (Story 72.5), `''` without one. */
function scopedContactClause(agent_scope?: AgentReadScope): string {
  return agent_scope ? `\n         AND ${agentScopedEntitySql('e')}` : '';
}

/**
 * Parse relation properties as `mapRowToRelation` does (NULL → `{}`). Invalid
 * JSON reads as `{}` instead of throwing: `gapAnalysis` fails outright for
 * such a contact, and one corrupt row must not fail the whole rollup.
 */
function parseRelationProperties(raw: string | null): Record<string, any> {
  if (raw === null) return {};
  try {
    return JSON.parse(raw);
  } catch {
    return {};
  }
}

/** BaseRepository CRUD is not supported here; rejects like the async API it stands in for. */
function notSupported<T>(): Promise<T> {
  return Promise.reject(
    new Error('not supported: read-only gap rollup repository')
  );
}

export class GapRollupRepository extends BaseRepository<Entity> {
  constructor(db: IDatabaseAccess) {
    super(db, 'entities');
  }

  /**
   * Every current contact. Story 72.5: with an agent scope, in-scope
   * contacts only, and a contact whose company is hidden (D2 / D7 / D8)
   * comes without its company-bearing keys, so no gap rule reads them.
   */
  getContacts(agent_scope?: AgentReadScope): GapRollupContactRow[] {
    if (!agent_scope) {
      return this.executeQuery<GapRollupContactRow>(
        `SELECT e.id, e.name, e.properties, e.created_at, e.last_interaction_at
       FROM entities e
       WHERE ${CONTACT_POPULATION_SQL}${scopedContactClause(agent_scope)}`
      );
    }
    const hidden = agentHiddenEmployerIdsSql(agent_scope);
    return this.executeQuery<GapRollupContactRow>(
      `SELECT e.id, e.name,
         CASE WHEN e.id IN (${hidden.sql})
           THEN ${agentCompanyBlindPropertiesSql('e')}
           ELSE e.properties END AS properties,
         e.created_at, e.last_interaction_at
       FROM entities e
       WHERE ${CONTACT_POPULATION_SQL}${scopedContactClause(agent_scope)}`,
      hidden.params
    );
  }

  /** Ids of current contacts with at least one current relation, either direction. */
  getConnectedContactIds(agent_scope?: AgentReadScope): string[] {
    return this.executeQuery<{ id: string }>(
      `SELECT e.id FROM entities e
       WHERE ${CONTACT_POPULATION_SQL}${scopedContactClause(agent_scope)}
         AND e.id IN (${agent_scope ? agentConnectedIdsSql() : CONNECTED_IDS_SQL})`
    ).map((row) => row.id);
  }

  /**
   * Current outgoing presence relations (email, phone, social profile,
   * employment, note) of every current contact, with parsed properties.
   */
  getPresenceRelations(agent_scope?: AgentReadScope): Relation[] {
    const placeholders = PRESENCE_RELATION_TYPES.map(() => '?').join(', ');
    return this.executeQuery<RelationRow>(
      `SELECT r.id, r.from_entity_id, r.to_entity_id, r.relation_type,
              r.properties
       FROM relations r
       JOIN entities e ON e.id = r.from_entity_id
       WHERE r.is_current = 1
         AND r.relation_type IN (${placeholders})
         AND ${CONTACT_POPULATION_SQL}${
           agent_scope
             ? ` AND ${agentScopedEntitySql('e')} AND ${agentScopedRelationSql('r')}`
             : ''
         }`,
      [...PRESENCE_RELATION_TYPES]
    ).map((row) => ({
      id: row.id,
      from_entity_id: row.from_entity_id,
      to_entity_id: row.to_entity_id,
      relation_type: row.relation_type,
      properties: parseRelationProperties(row.properties),
    }));
  }

  /**
   * Creation time of every non-deleted entity a current contact owns through
   * a current `has_note`, one row per relation. Never the relation's own
   * `created_at`: a merge re-creates the relation.
   *
   * The unary `+` keeps SQLite off `idx_entities_deleted` for the Note lookup.
   * Without the `+`, the planner used that index and each note row scanned
   * every live entity (740 ms at 10k contacts); with it, the lookup seeks the
   * primary key.
   */
  getNoteTimestamps(agent_scope?: AgentReadScope): GapRollupNoteRow[] {
    return this.executeQuery<GapRollupNoteRow>(
      `SELECT r.from_entity_id AS contact_id, n.created_at
       FROM relations r
       JOIN entities e ON e.id = r.from_entity_id
       JOIN entities n ON n.id = r.to_entity_id AND +n.deleted_at IS NULL
       WHERE r.relation_type = 'has_note'
         AND r.is_current = 1
         AND ${CONTACT_POPULATION_SQL}${
           agent_scope
             ? ` AND ${agentScopedEntitySql('e')} AND ${agentScopedEntitySql('n')}`
             : ''
         }`
    );
  }

  /**
   * Each contact's newest `contact_interactions.occurred_at` at or before
   * `notAfter` (canonical UTC ISO, compared lexicographically like
   * `getLatestInteraction`), so a far-future row cannot hide an older one.
   * Hidden-source rows do not count (Story 89.5).
   */
  getLatestInteractions(notAfter: string): GapRollupInteractionRow[] {
    return this.executeQuery<GapRollupInteractionRow>(
      `SELECT contact_id, MAX(occurred_at) AS occurred_at
       FROM contact_interactions
       WHERE occurred_at <= ?
         AND ${recordedSourceSql()}
       GROUP BY contact_id`,
      [notAfter, HIDDEN_SOURCES_JSON]
    );
  }

  // ---------------------------------------------------------------------------
  // Read-only rollup repository: BaseRepository's CRUD abstracts are not
  // supported. Per the project's "abstract-base stub tax" guidance these are
  // deliberate throwing stubs, not dead code.
  // ---------------------------------------------------------------------------

  create(): Promise<Entity> {
    return notSupported();
  }

  createMany(): Promise<Entity[]> {
    return notSupported();
  }

  findById(): Promise<Entity | null> {
    return notSupported();
  }

  findByIds(): Promise<Entity[]> {
    return notSupported();
  }

  update(): Promise<Entity | null> {
    return notSupported();
  }

  delete(): Promise<boolean> {
    return notSupported();
  }
}
