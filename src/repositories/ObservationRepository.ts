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

export class ObservationRepository {
  private db: IDatabaseAccess;

  constructor(db: IDatabaseAccess) {
    this.db = db;
  }

  /**
   * Create a new observation record.
   * Observations are immutable — no update/delete methods.
   */
  create(observation: ObservationCreateData): void {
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
  }
}
