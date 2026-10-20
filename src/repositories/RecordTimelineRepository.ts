// SPDX-License-Identifier: EUPL-1.2
import type { IDatabaseAccess } from '../types/IDatabaseAccess';

/**
 * Story 11-3 (replica M4): per-source reads behind `kg:timeline:get`.
 *
 * Read-only. One method per timeline source; each one:
 *  - filters by the record id on an existing index (`idx_contact_interactions_latest`,
 *    `idx_relations_from`, `idx_observations_entity`, `idx_merge_history_target`);
 *  - normalises its timestamp to epoch milliseconds with `julianday`, because the
 *    sources mix `…Z` ISO, `+02:00` offsets, `YYYY-MM-DD HH:MM:SS` and date-only
 *    values, which do not compare lexicographically (same precedent as
 *    `ObservationRepository`). A NULL (unparseable) timestamp drops the row;
 *  - applies the keyset bound the service computed for this source's kind and
 *    stops at `limit` rows, ordered `(occurred_ms DESC, id ASC)`.
 *
 * Every JSON read goes through `CASE WHEN json_valid(x) THEN json_extract(x, …) END`:
 * `json_extract` raises on malformed JSON, and SQLite does not guarantee `AND`
 * short-circuits, whereas `CASE` evaluates lazily.
 *
 * The service owns merging, cursor encoding and payload parsing.
 */

/** Keyset position of the previous page's last event, as seen by one source. */
export interface TimelineKeysetBound {
  ts_ms: number;
  id: string;
  /**
   * `lt`: the source's kind sorts before the cursor's kind, so rows at the
   * cursor instant were already returned. `lte`: it sorts after, so they were
   * not. `tie`: same kind, so the id breaks the tie.
   */
  mode: 'lt' | 'lte' | 'tie';
}

export interface TimelineSourceQuery {
  entity_id: string;
  limit: number;
  bound?: TimelineKeysetBound;
}

export interface TimelineInteractionRow {
  id: string;
  occurred_ms: number;
  interaction_type: string;
  source: string;
}

export interface TimelineMeetingRow {
  id: string;
  occurred_ms: number;
  title: string | null;
  is_cancelled: number;
}

export interface TimelineNoteRow {
  id: string;
  occurred_ms: number;
  title: string | null;
}

export interface TimelineFieldUpdateRow {
  id: string;
  occurred_ms: number;
  /** Raw `observations.data`; may be NULL or malformed — parsed by the service. */
  data: string | null;
}

export interface TimelineMergeRow {
  id: string;
  occurred_ms: number;
  /** Raw JSON array text; may be malformed — parsed by the service. */
  source_entity_ids: string;
  merged_by: string;
  merge_strategy: string | null;
  is_undone: number;
}

const toMs = (expr: string): string =>
  `CAST(ROUND((julianday(${expr}) - 2440587.5) * 86400000) AS INTEGER)`;

const jsonText = (column: string, path: string): string =>
  `CASE WHEN json_valid(${column}) THEN json_extract(${column}, '${path}') END`;

export class RecordTimelineRepository {
  constructor(private readonly db: IDatabaseAccess) {}

  /**
   * A calendar interaction whose `source_ref` is the externalId of a Meeting
   * this contact participated in is the same event as that meeting, so the
   * meeting row wins. The id is read as `externalId` (MeetingProperties) or
   * `external_id` (EntityService snake-cases data keys).
   */
  listInteractions(q: TimelineSourceQuery): TimelineInteractionRow[] {
    return this.page<TimelineInteractionRow>(
      `SELECT ci.id AS id, ${toMs('ci.occurred_at')} AS occurred_ms,
              ci.interaction_type AS interaction_type, ci.source AS source
         FROM contact_interactions ci
        WHERE ci.contact_id = ?
          AND NOT (ci.source = 'calendar' AND EXISTS (
            SELECT 1 FROM relations r
              JOIN entities m ON m.id = r.to_entity_id
             WHERE r.from_entity_id = ci.contact_id
               AND r.relation_type = 'participated_in'
               AND r.is_current = 1 AND r.deleted_at IS NULL
               AND m.type = 'Meeting' AND m.is_current = 1
               AND ci.source_ref IN (
                 ${jsonText('m.properties', '$.externalId')},
                 ${jsonText('m.properties', '$.external_id')})))`,
      q
    );
  }

  listMeetings(q: TimelineSourceQuery): TimelineMeetingRow[] {
    return this.page<TimelineMeetingRow>(
      // Two Meeting writers, two shapes: calendar sync stores `startAt`
      // (MeetingProperties); the KG EntityService path validates `title` +
      // `start_time` (EntityValidationService). Read both, then created_at.
      `SELECT m.id AS id,
              COALESCE(${toMs(jsonText('m.properties', '$.startAt'))},
                       ${toMs(jsonText('m.properties', '$.start_time'))},
                       ${toMs('m.created_at')}) AS occurred_ms,
              COALESCE(m.name, ${jsonText('m.properties', '$.title')}) AS title,
              CASE WHEN ${jsonText('m.properties', '$.isCancelled')} THEN 1 ELSE 0 END
                AS is_cancelled
         FROM relations r
         JOIN entities m ON m.id = r.to_entity_id
        WHERE r.from_entity_id = ?
          AND r.relation_type = 'participated_in'
          AND r.is_current = 1 AND r.deleted_at IS NULL
          AND m.type = 'Meeting' AND m.is_current = 1`,
      q
    );
  }

  listNotes(q: TimelineSourceQuery): TimelineNoteRow[] {
    return this.page<TimelineNoteRow>(
      `SELECT n.id AS id, ${toMs('n.created_at')} AS occurred_ms,
              COALESCE(NULLIF(${jsonText('n.properties', '$.title')}, ''), n.name)
                AS title
         FROM relations r
         JOIN entities n ON n.id = r.to_entity_id
        WHERE r.from_entity_id = ?
          AND r.relation_type = 'has_note'
          AND r.is_current = 1 AND r.deleted_at IS NULL
          AND n.type = 'Note' AND n.is_current = 1`,
      q
    );
  }

  listFieldUpdates(q: TimelineSourceQuery): TimelineFieldUpdateRow[] {
    return this.page<TimelineFieldUpdateRow>(
      `SELECT o.id AS id, ${toMs('o.observed_at')} AS occurred_ms, o.data AS data
         FROM observations o
        WHERE o.entity_id = ? AND o.observation_type = 'field_update'`,
      q
    );
  }

  listMerges(q: TimelineSourceQuery): TimelineMergeRow[] {
    return this.page<TimelineMergeRow>(
      `SELECT h.id AS id, ${toMs('h.merged_at')} AS occurred_ms,
              h.source_entity_ids AS source_entity_ids, h.merged_by AS merged_by,
              h.merge_strategy AS merge_strategy,
              COALESCE(h.is_undone, 0) AS is_undone
         FROM merge_history h
        WHERE h.target_entity_id = ?`,
      q
    );
  }

  /**
   * Names for merged-away records. Soft-deleted rows are included on purpose:
   * a merge loser is exactly a non-current entity.
   */
  resolveEntityNames(ids: readonly string[]): Record<string, string> {
    if (ids.length === 0) return {};
    const placeholders = ids.map(() => '?').join(', ');
    const rows = this.db
      .prepare(
        `SELECT id, name FROM entities WHERE id IN (${placeholders}) AND name IS NOT NULL`
      )
      .all(...ids) as Array<{ id: string; name: string }>;
    const names: Record<string, string> = {};
    for (const row of rows) names[row.id] = row.name;
    return names;
  }

  /** Wraps one source's SELECT with the timestamp guard, keyset bound and limit. */
  private page<T>(innerSql: string, q: TimelineSourceQuery): T[] {
    const params: unknown[] = [q.entity_id];
    let boundSql = '';
    if (q.bound) {
      const { ts_ms, id, mode } = q.bound;
      if (mode === 'lt') {
        boundSql = 'AND occurred_ms < ?';
        params.push(ts_ms);
      } else if (mode === 'lte') {
        boundSql = 'AND occurred_ms <= ?';
        params.push(ts_ms);
      } else {
        boundSql = 'AND (occurred_ms < ? OR (occurred_ms = ? AND id > ?))';
        params.push(ts_ms, ts_ms, id);
      }
    }
    params.push(q.limit);
    return this.db
      .prepare(
        `SELECT * FROM (${innerSql})
          WHERE occurred_ms IS NOT NULL ${boundSql}
          ORDER BY occurred_ms DESC, id ASC
          LIMIT ?`
      )
      .all(...params) as T[];
  }
}
