// SPDX-License-Identifier: EUPL-1.2
/**
 * ObservationRepository
 *
 * Handles database operations for observations in the Knowledge Graph.
 * Observations are immutable records attached to entities.
 *
 * The observations table serves dual purpose:
 * 1. Legacy: audit/insight observations (observation_type, observer_type, data)
 * 2. CRDT: field-level source-attributed observations (field_path, op, hlc)
 */

import type { IDatabaseAccess } from '../types/IDatabaseAccess';

export interface ObservationCreateData {
  id: string;
  entity_id: string;
  type: string;
  category: string;
  content: string;
  properties: Record<string, unknown>;
  confidence: number;
  source: string;
  inference_model?: string;
  evidence?: string;
  created_by?: string;
}

export interface CrdtObservation {
  id: string;
  entity_id: string;
  source: string;
  source_record_id?: string;
  field_path: string;
  op: 'assert' | 'retract';
  data: unknown;
  hlc: string;
  confidence?: number;
  causal_context?: Record<string, string>;
}

export interface StoredObservation {
  id: string;
  entity_id: string;
  field_path: string | null;
  op: string | null;
  data: string | null;
  properties: string | null;
  hlc: string | null;
  source: string | null;
  source_record_id: string | null;
  confidence: number;
  superseded_by: string | null;
  observed_at: string | null;
  created_at: string;
}

export class ObservationRepository {
  private db: IDatabaseAccess;

  constructor(db: IDatabaseAccess) {
    this.db = db;
  }

  /**
   * Create a legacy observation (insights, audit).
   * Maps the repository interface to the actual table columns.
   */
  create(observation: ObservationCreateData): void {
    const sql = `
      INSERT INTO observations (
        id, entity_id, observed_at, observer_type,
        observation_type, data, confidence,
        source, category, content, properties,
        inference_model, evidence, created_by
      ) VALUES (?, ?, datetime('now'), ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `;

    this.db
      .prepare(sql)
      .run(
        observation.id,
        observation.entity_id,
        'system',
        observation.type,
        JSON.stringify(observation.properties),
        observation.confidence,
        observation.source,
        observation.category,
        observation.content,
        JSON.stringify(observation.properties),
        observation.inference_model || null,
        observation.evidence || null,
        observation.created_by || null
      );
  }

  /**
   * Assert a CRDT observation (field-level, source-attributed).
   */
  assert(obs: CrdtObservation): void {
    const sql = `
      INSERT INTO observations (
        id, entity_id, observed_at, observer_type, observation_type,
        data, confidence, source, source_record_id,
        field_path, op, hlc, causal_context
      ) VALUES (?, ?, datetime('now'), 'source', 'crdt_field',
        ?, ?, ?, ?, ?, 'assert', ?, ?)
    `;

    this.db
      .prepare(sql)
      .run(
        obs.id,
        obs.entity_id,
        JSON.stringify(obs.data),
        obs.confidence ?? 1.0,
        obs.source,
        obs.source_record_id || null,
        obs.field_path,
        obs.hlc,
        obs.causal_context ? JSON.stringify(obs.causal_context) : null
      );
  }

  /**
   * Retract a CRDT observation (OR-Set remove).
   */
  retract(obs: CrdtObservation): void {
    const sql = `
      INSERT INTO observations (
        id, entity_id, observed_at, observer_type, observation_type,
        data, confidence, source, source_record_id,
        field_path, op, hlc, causal_context
      ) VALUES (?, ?, datetime('now'), 'source', 'crdt_field',
        ?, ?, ?, ?, ?, 'retract', ?, ?)
    `;

    this.db
      .prepare(sql)
      .run(
        obs.id,
        obs.entity_id,
        JSON.stringify(obs.data),
        obs.confidence ?? 1.0,
        obs.source,
        obs.source_record_id || null,
        obs.field_path,
        obs.hlc,
        obs.causal_context ? JSON.stringify(obs.causal_context) : null
      );
  }

  /**
   * Batch assert multiple CRDT observations in a single transaction.
   */
  assertBatch(observations: CrdtObservation[]): void {
    if (observations.length === 0) return;

    const sql = `
      INSERT INTO observations (
        id, entity_id, observed_at, observer_type, observation_type,
        data, confidence, source, source_record_id,
        field_path, op, hlc, causal_context
      ) VALUES (?, ?, datetime('now'), 'source', 'crdt_field',
        ?, ?, ?, ?, ?, 'assert', ?, ?)
    `;

    const stmt = this.db.prepare(sql);
    this.db.withTransaction(() => {
      for (const obs of observations) {
        stmt.run(
          obs.id,
          obs.entity_id,
          JSON.stringify(obs.data),
          obs.confidence ?? 1.0,
          obs.source,
          obs.source_record_id || null,
          obs.field_path,
          obs.hlc,
          obs.causal_context ? JSON.stringify(obs.causal_context) : null
        );
      }
    });
  }

  /**
   * Get all CRDT observations for an entity, ordered by field_path and HLC.
   */
  getByEntity(entity_id: string): StoredObservation[] {
    const sql = `
      SELECT id, entity_id, field_path, op, data, properties,
             hlc, source, source_record_id, confidence,
             superseded_by, observed_at, created_at
      FROM observations
      WHERE entity_id = ?
        AND observation_type = 'crdt_field'
        AND superseded_by IS NULL
      ORDER BY field_path, hlc DESC
    `;

    return this.db.prepare(sql).all(entity_id) as StoredObservation[];
  }

  /**
   * Get CRDT observations for a specific field on an entity.
   */
  getByEntityField(entity_id: string, field_path: string): StoredObservation[] {
    const sql = `
      SELECT id, entity_id, field_path, op, data, properties,
             hlc, source, source_record_id, confidence,
             superseded_by, observed_at, created_at
      FROM observations
      WHERE entity_id = ?
        AND field_path = ?
        AND observation_type = 'crdt_field'
        AND superseded_by IS NULL
      ORDER BY hlc DESC
    `;

    return this.db
      .prepare(sql)
      .all(entity_id, field_path) as StoredObservation[];
  }

  /**
   * Check if an observation with this source + source_record_id already exists.
   * Used for idempotent ingest.
   */
  existsBySourceRecord(
    source: string,
    source_record_id: string,
    field_path: string
  ): boolean {
    const sql = `
      SELECT 1 FROM observations
      WHERE source = ? AND source_record_id = ? AND field_path = ?
      LIMIT 1
    `;

    const row = this.db.prepare(sql).get(source, source_record_id, field_path);
    return row != null;
  }

  /**
   * Mark an observation as superseded by a newer one.
   */
  markSuperseded(observation_id: string, superseded_by: string): void {
    const sql = `
      UPDATE observations SET superseded_by = ? WHERE id = ?
    `;

    this.db.prepare(sql).run(superseded_by, observation_id);
  }
}
