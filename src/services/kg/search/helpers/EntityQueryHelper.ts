// SPDX-License-Identifier: EUPL-1.2
import type { Entity, EntityType } from '../../EntityService.types';
import type { IDatabaseAccess } from '../../../../types/IDatabaseAccess';

/**
 * Helper class for entity database queries
 * Extracted from DuplicateSearchService to reduce file size
 *
 * Queries route through the canonical IDatabaseAccess `all()` / `get()` API
 * (LRU-cached prepared statements) — never the raw better-sqlite3 handle.
 */
export class EntityQueryHelper {
  /**
   * Find entities by email address
   */
  async findByEmail(
    db: IDatabaseAccess,
    email: string,
    rowToEntity: (row: any) => Entity
  ): Promise<Entity[]> {
    // Search ONLY Email entities (arrays-only structure)
    const sql = `
      SELECT * FROM entities
      WHERE type = 'Email'
        AND json_extract(properties, '$.address') = ?
        AND is_current = 1
    `;
    const rows = await db.all<any>(sql, [email]);
    return rows.map(rowToEntity);
  }

  /**
   * Find entities by phone number
   */
  async findByPhone(
    db: IDatabaseAccess,
    phone: string,
    rowToEntity: (row: any) => Entity
  ): Promise<Entity[]> {
    // Normalize phone number for search (remove formatting)
    const normalizedPhone = phone.replace(/\D/g, '');

    const sql = `
      SELECT * FROM entities
      WHERE type = 'Phone'
        AND (json_extract(properties, '$.number') = ?
          OR json_extract(properties, '$.number') = ?)
        AND is_current = 1
    `;
    const rows = await db.all<any>(sql, [phone, normalizedPhone]);
    return rows.map(rowToEntity);
  }

  /**
   * Search entities by name
   */
  async searchByName(
    db: IDatabaseAccess,
    name: string,
    entityType: EntityType,
    rowToEntity: (row: any) => Entity
  ): Promise<Entity[]> {
    const sql = `
      SELECT * FROM entities
      WHERE type = ?
        AND name LIKE ?
        AND is_current = 1
      ORDER BY created_at DESC
      LIMIT 100
    `;
    const rows = await db.all<any>(sql, [entityType, `%${name}%`]);
    return rows.map(rowToEntity);
  }

  /**
   * Get entity by ID
   */
  async getEntityById(
    db: IDatabaseAccess,
    entityId: string,
    rowToEntity: (row: any) => Entity
  ): Promise<Entity | null> {
    const sql = `
      SELECT * FROM entities WHERE id = ? AND is_current = 1
    `;
    const row = await db.get(sql, [entityId]);
    return row ? rowToEntity(row) : null;
  }

  /**
   * Get multiple entities by ID in a single query, returned as a Map
   * keyed by id. Lets callers hydrate a list of ids without an N+1
   * `getEntityById` round trip. Ids are deduped before binding; missing
   * or soft-deleted ids are simply absent from the map. Returns an empty
   * map for an empty input. Candidate id sets here are small (vector hits
   * / relation endpoints), well under SQLite's bind-parameter limit, so
   * no chunking is needed.
   */
  async getEntitiesByIds(
    db: IDatabaseAccess,
    entityIds: string[],
    rowToEntity: (row: any) => Entity
  ): Promise<Map<string, Entity>> {
    const byId = new Map<string, Entity>();
    if (entityIds.length === 0) {
      return byId;
    }

    const uniqueIds = [...new Set(entityIds)];
    const placeholders = uniqueIds.map(() => '?').join(', ');
    const sql = `
      SELECT * FROM entities
      WHERE id IN (${placeholders}) AND is_current = 1
    `;
    const rows = await db.all<any>(sql, uniqueIds);
    for (const row of rows) {
      const entity = rowToEntity(row);
      byId.set(entity.id, entity);
    }
    return byId;
  }

  /**
   * Convert database row to Entity object
   */
  rowToEntity(row: any): Entity {
    return {
      id: row.id,
      type: row.type,
      name: row.name,
      properties: row.properties ? JSON.parse(row.properties) : null,
      confidence: row.confidence ?? 1.0,
      source: row.source,
      is_encrypted: row.is_encrypted,
      encryption_key_id: row.encryption_key_id,
      valid_from: row.valid_from,
      valid_to: row.valid_to,
      is_current: row.is_current ?? 1,
      created_at: row.created_at ?? new Date().toISOString(),
      updated_at: row.updated_at ?? new Date().toISOString(),
      deleted_at: row.deleted_at ?? null,
      created_by: row.created_by,
      updated_by: row.updated_by,
    };
  }
}
