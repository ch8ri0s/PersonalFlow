// SPDX-License-Identifier: EUPL-1.2
/**
 * GapDispositionRepository (Epic 49, Story 49.4) — the reads behind gap
 * dismissals and snoozes.
 *
 * Three reads, each one query whatever the number of contacts, shared by the
 * per-contact `GapAnalysisService.analyze` (one id) and the graph-wide rollup
 * (every contact):
 * - the stored `gap_disposition` observations;
 * - merge ancestry: the contacts merged into each survivor, transitively
 *   (A into B into C), over `merge_history` rows that were not undone, so a
 *   survivor reads the dispositions of its losers without any write on merge;
 * - per-type relation-write evidence that ends a dismissal (Story 49.4 AC2).
 *
 * Read-only: every method is a SELECT, so it works on the MCP container's
 * read-only handle. Timestamps are read straight from SQLite (never through
 * `getEntity`, whose cache relation writers do not invalidate) and compared
 * through `julianday()`, since stored formats mix ISO and zone-less values.
 * No try/catch: an SQL error propagates to the caller's `safeExecute`.
 */

import type { IDatabaseAccess } from '../types/IDatabaseAccess';
import {
  GAP_DISPOSITION_OBSERVATION_TYPE,
  ObservationRepository,
  type ObservationRecord,
} from './ObservationRepository';

/** `ancestor_id` was merged, directly or through a chain, into `contact_id`. */
export interface MergeAncestorRow {
  contact_id: string;
  ancestor_id: string;
}

/**
 * The latest write (`created_at`, `updated_at` or `deleted_at`, as a Julian
 * day) of one entity's relations of one evidence key. Outgoing rows are keyed
 * by relation type, with LinkedIn social profiles split out as
 * {@link LINKEDIN_EVIDENCE_KEY}; incoming rows of every type share
 * {@link INCOMING_EVIDENCE_KEY}.
 */
export interface RelationWriteRow {
  entity_id: string;
  evidence_key: string;
  last_write_jd: number | null;
}

/** Evidence key of an outgoing `has_social_profile` that names LinkedIn. */
export const LINKEDIN_EVIDENCE_KEY = 'has_social_profile:linkedin';

/** Evidence key of every incoming relation (the orphan rule reads both directions). */
export const INCOMING_EVIDENCE_KEY = '*incoming';

/**
 * Merge edges that still hold: one row per (survivor, loser) of every merge
 * not undone. Malformed `source_entity_ids` are skipped.
 */
const MERGE_EDGES_SQL = `
  SELECT m.target_entity_id AS survivor_id, j.value AS loser_id
  FROM merge_history m,
       json_each(CASE WHEN json_valid(m.source_entity_ids)
                      THEN m.source_entity_ids ELSE '[]' END) j
  WHERE m.is_undone = 0`;

/**
 * Latest write of a relation row. The scalar `MAX` returns NULL when any
 * argument is NULL, hence the `COALESCE`s; a row with no parseable timestamp
 * at all yields 0 and never counts as "after" a disposition.
 */
const LAST_WRITE_JD_SQL = `MAX(
  COALESCE(julianday(r.created_at), 0),
  COALESCE(julianday(r.updated_at), 0),
  COALESCE(julianday(r.deleted_at), 0))`;

/**
 * Relation rows that are evidence: current, ended and soft-deleted alike, but
 * never a row the bulk merge copier marked (`merged_from_<loser>`), which
 * says nothing about the survivor's data having changed.
 */
const NOT_MERGE_COPY_SQL = `(r.source IS NULL OR r.source NOT LIKE 'merged_from_%')`;

/**
 * How close (in days, as a Julian-day difference) a relation write must be to
 * a merge into the same contact to count as written by that merge.
 * `merged_at` is a whole-second `CURRENT_TIMESTAMP` stamped as the merge
 * starts; its relation transfers follow within the same transaction.
 */
const MERGE_WRITE_WINDOW_DAYS = 60 / 86_400;

/**
 * The live merge (`MergeOperationsService.transferEntityRelations`) re-creates
 * the loser's relations on the survivor through plain `createRelation`, so
 * those rows carry no `merged_from_%` marker. A write on the survivor within
 * {@link MERGE_WRITE_WINDOW_DAYS} of a merge into it that was not undone is
 * therefore the merge's own write, not evidence that the survivor's data
 * changed. Applied per row, before the `MAX`, so a later real write still
 * counts. Read-only: nothing is written on merge.
 */
const NOT_MERGE_WRITE_SQL = `NOT EXISTS (
  SELECT 1 FROM merge_history m
  WHERE m.target_entity_id = w.entity_id
    AND m.is_undone = 0
    AND abs(w.write_jd - julianday(m.merged_at)) <= ${MERGE_WRITE_WINDOW_DAYS})`;

/** Same LinkedIn test as `gapPresence`'s `isLinkedinProfileRelation`. */
const IS_LINKEDIN_PROFILE_SQL = `(
  r.relation_type = 'has_social_profile' AND json_valid(r.properties) AND (
    lower(COALESCE(json_extract(r.properties, '$.platform'), '')) LIKE '%linkedin%'
    OR lower(COALESCE(json_extract(r.properties, '$.url'), '')) LIKE '%linkedin%'
    OR lower(COALESCE(json_extract(r.properties, '$.profile_url'), '')) LIKE '%linkedin%'))`;

export class GapDispositionRepository {
  private readonly observations: ObservationRepository;

  constructor(private readonly db: IDatabaseAccess) {
    this.observations = new ObservationRepository(db);
  }

  /**
   * Stored `gap_disposition` observations of `entity_ids` (every entity when
   * null), newest first by `observed_at`, then insertion order.
   */
  getDispositions(entity_ids: readonly string[] | null): ObservationRecord[] {
    return this.observations.findByEntityAndType(
      entity_ids,
      GAP_DISPOSITION_OBSERVATION_TYPE
    );
  }

  /**
   * Every contact merged into each of `contact_ids` (every survivor when null),
   * transitively, over merges that were not undone. `UNION` dedups, so a
   * malformed cyclic history still terminates.
   */
  getMergeAncestors(contact_ids: readonly string[] | null): MergeAncestorRow[] {
    if (contact_ids?.length === 0) return [];
    const seedFilter =
      contact_ids === null
        ? ''
        : 'WHERE e.survivor_id IN (SELECT value FROM json_each(?))';
    const params = contact_ids === null ? [] : [JSON.stringify(contact_ids)];
    return this.db
      .prepare(
        `WITH RECURSIVE
           edges(survivor_id, loser_id) AS (${MERGE_EDGES_SQL}),
           lineage(contact_id, ancestor_id) AS (
             SELECT e.survivor_id, e.loser_id FROM edges e ${seedFilter}
             UNION
             SELECT l.contact_id, e.loser_id
             FROM lineage l JOIN edges e ON e.survivor_id = l.ancestor_id
           )
         SELECT contact_id, ancestor_id FROM lineage
         WHERE ancestor_id != contact_id`
      )
      .all(...params) as MergeAncestorRow[];
  }

  /**
   * Latest relation write per evidence key for each of `entity_ids`: outgoing
   * rows by relation type (LinkedIn profiles split out), incoming rows under
   * one key, leaving out the writes a merge into the contact made. Two
   * grouped queries over the indexed endpoint columns.
   */
  getRelationWriteEvidence(entity_ids: readonly string[]): RelationWriteRow[] {
    if (entity_ids.length === 0) return [];
    const ids = JSON.stringify(entity_ids);
    const outgoing = this.db
      .prepare(
        `SELECT entity_id, evidence_key, MAX(write_jd) AS last_write_jd
         FROM (
           SELECT r.from_entity_id AS entity_id,
                  CASE WHEN ${IS_LINKEDIN_PROFILE_SQL}
                       THEN '${LINKEDIN_EVIDENCE_KEY}'
                       ELSE r.relation_type END AS evidence_key,
                  ${LAST_WRITE_JD_SQL} AS write_jd
           FROM relations r
           WHERE r.from_entity_id IN (SELECT value FROM json_each(?))
             AND ${NOT_MERGE_COPY_SQL}
         ) w
         WHERE ${NOT_MERGE_WRITE_SQL}
         GROUP BY entity_id, evidence_key`
      )
      .all(ids) as RelationWriteRow[];
    const incoming = this.db
      .prepare(
        `SELECT entity_id, '${INCOMING_EVIDENCE_KEY}' AS evidence_key,
                MAX(write_jd) AS last_write_jd
         FROM (
           SELECT r.to_entity_id AS entity_id,
                  ${LAST_WRITE_JD_SQL} AS write_jd
           FROM relations r
           WHERE r.to_entity_id IN (SELECT value FROM json_each(?))
             AND ${NOT_MERGE_COPY_SQL}
         ) w
         WHERE ${NOT_MERGE_WRITE_SQL}
         GROUP BY entity_id`
      )
      .all(ids) as RelationWriteRow[];
    return [...outgoing, ...incoming];
  }
}
