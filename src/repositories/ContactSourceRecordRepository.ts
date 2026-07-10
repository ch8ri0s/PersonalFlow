// SPDX-License-Identifier: EUPL-1.2
import { randomUUID } from 'node:crypto';
import type { IDatabaseAccess } from '../types/IDatabaseAccess';
import {
  isSourceConnector,
  type ContactSourceRecordRow,
  type SourceConnector,
} from '../types/merge-source';

/**
 * Thrown when a caller attempts to upsert a source record under a connector
 * other than the one it is scoped to write (Story 52.1 AC5). This keeps a
 * connector's sync loop from ever clobbering another connector's raw record
 * for the same entity.
 */
export class CrossConnectorWriteError extends Error {
  constructor(attempted: string, expected: SourceConnector) {
    super(
      `Cross-connector write rejected: attempted to write as '${attempted}' but caller is scoped to '${expected}'`
    );
    this.name = 'CrossConnectorWriteError';
  }
}

export interface ContactSourceRecordInput {
  entityId: string;
  connector: SourceConnector;
  remoteId: string | null;
  payload: unknown;
  provenance: unknown;
  observedAt: number;
}

export interface ContactSourceRecord {
  id: string;
  entityId: string;
  connector: SourceConnector;
  remoteId: string | null;
  payload: unknown;
  provenance: unknown;
  observedAt: number;
  createdAt: number;
  updatedAt: number;
}

export class ContactSourceRecordRepository {
  constructor(private readonly db: IDatabaseAccess) {}

  /**
   * Insert or replace the raw record for (connector, remoteId). Rejects
   * writes whose connector does not match `expectedConnector` — the caller
   * (a connector's own sync/import path) must never write another
   * connector's row (AC5, AC3: non-mutation of other connectors' records).
   */
  upsert(
    record: ContactSourceRecordInput,
    expectedConnector: SourceConnector
  ): void {
    if (!isSourceConnector(record.connector)) {
      throw new CrossConnectorWriteError(record.connector, expectedConnector);
    }
    if (record.connector !== expectedConnector) {
      throw new CrossConnectorWriteError(record.connector, expectedConnector);
    }

    const now = Date.now();
    const id = randomUUID();

    const stmt = this.db.prepare(`
      INSERT INTO contact_source_records
        (id, entity_id, connector, remote_id, payload, provenance, observed_at, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(connector, remote_id) DO UPDATE SET
        entity_id = excluded.entity_id,
        payload = excluded.payload,
        provenance = excluded.provenance,
        observed_at = excluded.observed_at,
        updated_at = excluded.updated_at
    `);

    stmt.run(
      id,
      record.entityId,
      record.connector,
      record.remoteId,
      JSON.stringify(record.payload),
      JSON.stringify(record.provenance),
      record.observedAt,
      now,
      now
    );
  }

  getByEntity(entityId: string): ContactSourceRecord[] {
    const stmt = this.db.prepare(`
      SELECT id, entity_id, connector, remote_id, payload, provenance, observed_at, created_at, updated_at
      FROM contact_source_records
      WHERE entity_id = ?
    `);
    const rows = stmt.all(entityId) as ContactSourceRecordRow[];
    return rows.map((row) => this.toRecord(row));
  }

  getByConnectorRemoteId(
    connector: SourceConnector,
    remoteId: string
  ): ContactSourceRecord | null {
    const stmt = this.db.prepare(`
      SELECT id, entity_id, connector, remote_id, payload, provenance, observed_at, created_at, updated_at
      FROM contact_source_records
      WHERE connector = ? AND remote_id = ?
    `);
    const row = stmt.get(connector, remoteId) as
      | ContactSourceRecordRow
      | undefined;
    return row ? this.toRecord(row) : null;
  }

  deleteByEntity(entityId: string): void {
    const stmt = this.db.prepare(
      `DELETE FROM contact_source_records WHERE entity_id = ?`
    );
    stmt.run(entityId);
  }

  private toRecord(row: ContactSourceRecordRow): ContactSourceRecord {
    return {
      id: row.id,
      entityId: row.entity_id,
      connector: row.connector,
      remoteId: row.remote_id,
      payload: JSON.parse(row.payload),
      provenance: JSON.parse(row.provenance),
      observedAt: row.observed_at,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }
}
