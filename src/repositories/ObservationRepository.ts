// SPDX-License-Identifier: EUPL-1.2
/**
 * ObservationRepository
 *
 * Handles database operations for observations in the Knowledge Graph.
 * Observations are immutable records attached to entities.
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
    const sql = `
      INSERT INTO observations (
        id, entity_id, type, category, content, properties,
        confidence, source, inference_model, evidence,
        created_by
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `;

    this.db
      .prepare(sql)
      .run(
        observation.id,
        observation.entity_id,
        observation.type,
        observation.category,
        observation.content,
        JSON.stringify(observation.properties),
        observation.confidence,
        observation.source,
        observation.inference_model || null,
        observation.evidence || null,
        observation.created_by || null
      );
  }
}
