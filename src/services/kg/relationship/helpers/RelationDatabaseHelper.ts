// SPDX-License-Identifier: EUPL-1.2
import type { Relation } from '../../RelationshipService.types';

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
    const stmt = prepare(`
      INSERT INTO relations (
        id, from_entity_id, to_entity_id, relation_type, properties,
        confidence, source,
        is_current, valid_from, valid_to,
        created_at, updated_at, created_by
      ) VALUES (
        ?, ?, ?, ?, ?,
        ?, ?,
        ?, ?, ?,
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
      source_metadata: properties.source_metadata,
      valid_from: row.valid_from ? new Date(row.valid_from) : undefined,
      valid_to: row.valid_to ? new Date(row.valid_to) : undefined,
      is_current: Boolean(row.is_current),
      created_at: row.created_at ? new Date(row.created_at) : undefined,
      updated_at: row.updated_at ? new Date(row.updated_at) : undefined,
      created_by: row.created_by,
    };
  }
}
