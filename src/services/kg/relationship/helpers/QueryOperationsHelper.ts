// SPDX-License-Identifier: EUPL-1.2
import type {
  Relation,
  QueryRelationOptions,
  RelationType,
} from '../../RelationshipService.types';

/**
 * Helper class for query operations on relationships
 * Extracted from RelationshipCRUDService to reduce file size
 */
export class QueryOperationsHelper {
  /**
   * Query relationships with filters
   */
  async queryRelations(
    db: any,
    options: QueryRelationOptions,
    rowToRelation: (row: any) => Relation
  ): Promise<Relation[]> {
    // WORKAROUND: better-sqlite3 bug - SELECT queries ignore is_current in WHERE clause
    // Solution: Query without is_current filter, then filter in application code
    let query = 'SELECT * FROM relations WHERE 1=1';
    const params: any[] = [];

    if (options.from_entity_id) {
      query += ' AND from_entity_id = ?';
      params.push(options.from_entity_id);
    }

    if (options.to_entity_id) {
      query += ' AND to_entity_id = ?';
      params.push(options.to_entity_id);
    }

    if (options.relation_type) {
      query += ' AND relation_type = ?';
      params.push(options.relation_type);
    }

    query += ' ORDER BY created_at DESC';

    if (options.limit) {
      query += ' LIMIT ?';
      params.push(options.limit);
    }

    if (options.offset) {
      query += ' OFFSET ?';
      params.push(options.offset);
    }

    const stmt = db.prepare(query);
    const rows = stmt.all(...params) as any[];

    // Application-level filtering for is_current
    const targetIsCurrent =
      options.is_current !== undefined ? options.is_current : true;
    const filteredRows = rows.filter(
      (row) => row.is_current === (targetIsCurrent ? 1 : 0)
    );

    return filteredRows.map((row) => rowToRelation(row));
  }

  /**
   * Get all relationships for an entity
   */
  async getEntityRelations(
    db: any,
    entityId: string,
    direction: 'incoming' | 'outgoing' | 'both',
    rowToRelation: (row: any) => Relation
  ): Promise<Relation[]> {
    // WORKAROUND: better-sqlite3 bug - SELECT queries ignore is_current in WHERE clause
    // Solution: Query without is_current filter, then filter in application code
    let query: string;
    const params: any[] = [];

    if (direction === 'outgoing') {
      query = 'SELECT * FROM relations WHERE from_entity_id = ?';
      params.push(entityId);
    } else if (direction === 'incoming') {
      query = 'SELECT * FROM relations WHERE to_entity_id = ?';
      params.push(entityId);
    } else {
      query =
        'SELECT * FROM relations WHERE (from_entity_id = ? OR to_entity_id = ?)';
      params.push(entityId, entityId);
    }

    const stmt = db.prepare(query);
    const rows = stmt.all(...params) as any[];

    // Application-level filtering for is_current
    const filteredRows = rows.filter((row) => row.is_current === 1);

    return filteredRows.map((row) => rowToRelation(row));
  }

  /**
   * Check if relationship exists
   */
  async relationExists(
    db: any,
    from: string,
    to: string,
    type: RelationType | string
  ): Promise<boolean> {
    // WORKAROUND: better-sqlite3 bug - SELECT queries ignore is_current in WHERE clause
    const stmt = db.prepare(`
      SELECT COUNT(*) as count FROM relations
      WHERE from_entity_id = ? AND to_entity_id = ? AND relation_type = ?
    `);

    const result = stmt.get(from, to, type) as any;

    // Application-level filtering for is_current
    if (result.count > 0) {
      const checkStmt = db.prepare(`
        SELECT is_current FROM relations
        WHERE from_entity_id = ? AND to_entity_id = ? AND relation_type = ?
        LIMIT 1
      `);
      const row = checkStmt.get(from, to, type) as any;
      return row && row.is_current === 1;
    }

    return false;
  }
}
