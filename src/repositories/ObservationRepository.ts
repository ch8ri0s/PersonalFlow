// SPDX-License-Identifier: EUPL-1.2
/**
 * ObservationRepository
 *
 * Handles database operations for observations in the Knowledge Graph.
 * Observations are immutable records attached to entities.
 *
 * Schema alignment (2026-05-19): the `observations` table defined by
 * migration `20251001000000-create-kg-core-tables` has the columns:
 *   id, entity_id, observed_at, observer_type, observation_type,
 *   data (JSON), confidence, created_at
 *
 * Caller-facing fields like `category`, `content`, `source`,
 * `properties`, `inference_model`, `evidence`, and `created_by` are
 * folded into the `data` JSON column — that is exactly what the column
 * was designed for. `observer_type` is derived from whether
 * `created_by` is set (user-attributed vs. system-attributed),
 * matching the convention used by `RelationshipEventEmitter`.
 */

import type { IDatabaseAccess } from '../types/IDatabaseAccess';

/**
 * `observation_type` of a dismiss / snooze / clear on a profile gap (Story
 * 49.4). Exported once: every site that filters or counts observations
 * imports it to leave these UI-state rows out.
 */
export const GAP_DISPOSITION_OBSERVATION_TYPE = 'gap_disposition';

/**
 * `observation_type` of a value change on a built-in or custom field
 * (ADR-0048). User-facing history: it IS counted in observation views.
 */
export const FIELD_UPDATE_OBSERVATION_TYPE = 'field_update';

/** The `data` payload of a `field_update` observation (ADR-0048 §2). */
export interface FieldUpdateData {
  field: string;
  list_id: string | null;
  old_value: string | number | null;
  new_value: string | number | null;
  source: string;
}

export interface ObservationCreateData {
  id: string;
  entity_id: string;
  observation_type: string;
  category: string;
  content: string;
  properties: Record<string, unknown>;
  confidence: number;
  source: string;
  inference_model?: string;
  evidence?: string;
  created_by?: string;
}

/** A stored observation with its `data` JSON parsed. */
export interface ObservationRecord {
  id: string;
  entity_id: string;
  observed_at: string;
  created_at: string | null;
  observation_type: string;
  /** SQLite `rowid`: insertion order, the tie-break after `observed_at`. */
  seq: number;
  data: Record<string, unknown>;
}

interface ObservationRow {
  id: string;
  entity_id: string;
  observed_at: string;
  created_at: string | null;
  observation_type: string;
  seq: number;
  data: string;
}

export class ObservationRepository {
  private readonly db: IDatabaseAccess;

  constructor(db: IDatabaseAccess) {
    this.db = db;
  }

  /**
   * Observations of one type on any of `entity_ids` (every entity when null),
   * newest first: by `observed_at` (compared through `julianday`, since stored
   * formats mix ISO and zone-less values), then insertion order. Rows whose
   * `data` is not valid JSON are skipped. Read-only, so it works on a
   * read-only handle.
   */
  findByEntityAndType(
    entity_ids: readonly string[] | null,
    observation_type: string
  ): ObservationRecord[] {
    if (entity_ids?.length === 0) return [];
    const entityFilter =
      entity_ids === null
        ? ''
        : 'AND entity_id IN (SELECT value FROM json_each(?))';
    const params: unknown[] =
      entity_ids === null
        ? [observation_type]
        : [observation_type, JSON.stringify(entity_ids)];
    const rows: ObservationRow[] = this.db
      .prepare(
        `SELECT id, entity_id, observed_at, created_at, observation_type,
                rowid AS seq, data
         FROM observations
         WHERE observation_type = ?
           ${entityFilter}
           AND json_valid(data)
         ORDER BY julianday(observed_at) DESC, rowid DESC`
      )
      .all(...params);
    return rows.map((row) => ({ ...row, data: JSON.parse(row.data) ?? {} }));
  }

  /**
   * Append one `field_update` history row (ADR-0048). `data` is stored
   * verbatim — `{field, list_id, old_value, new_value, source}` — and is NOT
   * wrapped in the category/content envelope `create()` uses, so built-in
   * and custom field writers share one shape. Runs inside the caller's
   * transaction; errors propagate so the value write rolls back.
   */
  appendFieldUpdate(entry: {
    id: string;
    entity_id: string;
    observed_at: string;
    data: FieldUpdateData;
  }): void {
    this.db
      .prepare(
        `INSERT INTO observations (
           id, entity_id, observed_at, observer_type,
           observation_type, data, confidence, created_at
         ) VALUES (?, ?, ?, 'system', ?, ?, 1.0, ?)`
      )
      .run(
        entry.id,
        entry.entity_id,
        entry.observed_at,
        FIELD_UPDATE_OBSERVATION_TYPE,
        JSON.stringify(entry.data),
        entry.observed_at
      );
  }

  /**
   * Create a new observation record, stamped with the write time, which it
   * returns (stored as both `observed_at` and `created_at`).
   * Observations are immutable — no update/delete methods.
   */
  create(observation: ObservationCreateData): string {
    const timestamp = new Date().toISOString();
    const observerType = observation.created_by ? 'user' : 'system';

    const data: Record<string, unknown> = {
      category: observation.category,
      content: observation.content,
      source: observation.source,
      properties: observation.properties,
    };
    if (observation.inference_model !== undefined) {
      data.inference_model = observation.inference_model;
    }
    if (observation.evidence !== undefined) {
      data.evidence = observation.evidence;
    }
    if (observation.created_by !== undefined) {
      data.created_by = observation.created_by;
    }

    const sql = `
      INSERT INTO observations (
        id, entity_id, observed_at, observer_type,
        observation_type, data, confidence, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `;

    this.db
      .prepare(sql)
      .run(
        observation.id,
        observation.entity_id,
        timestamp,
        observerType,
        observation.observation_type,
        JSON.stringify(data),
        observation.confidence,
        timestamp
      );
    return timestamp;
  }
}
