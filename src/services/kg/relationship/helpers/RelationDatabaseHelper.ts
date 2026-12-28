// SPDX-License-Identifier: EUPL-1.2
import type { Relation } from '../../RelationshipService.types';
import { sqliteToBool } from '../../../../utils/sqliteBooleans';

/**
 * Helper class for database operations on relationships
 * Extracted from RelationshipCRUDService to reduce file size
 */
export class RelationDatabaseHelper {
  /**
   * Insert relation into database
   */
  insertRelationToDatabase(
    prepare: (sql: string) => any,
    relation: Relation,
    properties: Record<string, any>
  ): void {
    // `valid_from` is intentionally NOT written: it was always bound to `null`
    // (never a real value) and Story 56.1 / ADR-015 dropped the dead column.
    // `valid_to` is a live tombstone column (set by endRelation/deleteRelation),
    // so a new relation starts with `valid_to = null` (still current).
    const stmt = prepare(`
      INSERT INTO relations (
        id, from_entity_id, to_entity_id, relation_type, properties,
        confidence, source,
        is_current, valid_to,
        created_at, updated_at, created_by
      ) VALUES (
        ?, ?, ?, ?, ?,
        ?, ?,
        ?, ?,
        ?, ?, ?
      )
    `);

    const result = stmt.run(
      relation.id,
      relation.from_entity_id,
      relation.to_entity_id,
      relation.relation_type,
      JSON.stringify(properties),
      relation.confidence,
      relation.source,
      1,
      null,
      relation.created_at?.toISOString() || new Date().toISOString(),
      relation.updated_at?.toISOString() || new Date().toISOString(),
      relation.created_by
    );

    if (result.changes === 0) {
      throw new Error('Failed to insert relation into database');
    }
  }

  /**
   * Execute the database update for a relation
   */
  executeRelationUpdate(
    prepare: (sql: string) => any,
    updateData: {
      id: string;
      updatedProperties: Record<string, any>;
      updates: { valid_to?: string; confidence?: number };
      existing: Relation;
      userId?: string;
    }
  ): void {
    const { id, updatedProperties, updates, existing, userId } = updateData;

    const stmt = prepare(`
      UPDATE relations
      SET
        properties = ?,
        valid_to = ?,
        confidence = ?,
        updated_at = ?,
        created_by = ?
      WHERE id = ?
    `);

    stmt.run(
      JSON.stringify(updatedProperties),
      updates.valid_to || existing.valid_to || null,
      updates.confidence !== undefined
        ? updates.confidence
        : existing.confidence,
      new Date().toISOString(),
      userId || existing.created_by,
      id
    );
  }

  /**
   * Atomically end a relation as of a given date.
   *
   * Sets `valid_to = asOfDate` AND `is_current = 0` AND `updated_at = now()`
   * in a single SQL statement. This is the canonical "close a temporal range"
   * primitive — `updateRelation` only writes `valid_to` (without flipping
   * `is_current`), and `deleteRelation` is a tombstone (it sets `is_current`,
   * `deleted_at` and `valid_to`, hiding the row); neither matches the "ended
   * as of" semantic.
   *
   * @param prepare - Statement-cache-aware prepare function (bound from CRUD service)
   * @param id - Relation ID to end
   * @param asOfDate - ISO timestamp for `valid_to`
   * @param userId - Optional user attribution for `created_by`; when absent
   *   the stored `created_by` is kept
   * @returns true if a row was updated, false if no matching row was found
   */
  endRelation(
    prepare: (sql: string) => any,
    id: string,
    asOfDate: string,
    userId?: string
  ): boolean {
    const stmt = prepare(`
      UPDATE relations
      SET
        valid_to = ?,
        is_current = ?,
        updated_at = ?,
        created_by = COALESCE(?, created_by)
      WHERE id = ?
    `);

    // No user given (the profile's End, Story 95.2): keep the stored creator.
    const result = stmt.run(
      asOfDate,
      0, // is_current = 0
      new Date().toISOString(),
      userId || null,
      id
    );

    return result.changes > 0;
  }

  /**
   * Reopen an ended, undeleted relation: `is_current = 1`, `valid_to = NULL`,
   * stamp `updated_at`. Only the "I know them" marker is reopened (Story
   * 95.3); relations between two contacts are never reopened (Story 95.2).
   *
   * @returns true if a row was reopened, false if none matched
   */
  reopenRelation(
    prepare: (sql: string) => {
      run(...params: unknown[]): { changes: number };
    },
    id: string
  ): boolean {
    const result = prepare(`
      UPDATE relations
      SET is_current = 1, valid_to = NULL, updated_at = ?
      WHERE id = ? AND deleted_at IS NULL
    `).run(new Date().toISOString(), id);
    return result.changes > 0;
  }

  /**
   * Convert database row to Relation object
   */
  rowToRelation(row: any): Relation {
    const properties = row.properties ? JSON.parse(row.properties) : {};

    return {
      id: row.id,
      from_entity_id: row.from_entity_id,
      to_entity_id: row.to_entity_id,
      relation_type: row.relation_type,
      properties,
      strength: properties.strength,
      confidence: row.confidence,
      source: row.source,
      valid_from: row.valid_from ? new Date(row.valid_from) : undefined,
      valid_to: row.valid_to ? new Date(row.valid_to) : undefined,
      is_current: sqliteToBool(row.is_current),
      created_at: row.created_at ? new Date(row.created_at) : undefined,
      updated_at: row.updated_at ? new Date(row.updated_at) : undefined,
      created_by: row.created_by,
    };
  }
}
