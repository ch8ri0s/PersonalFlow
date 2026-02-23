// SPDX-License-Identifier: EUPL-1.2
import type { Entity, EntityType } from '../../EntityService.types';

/**
 * Helper class for entity database queries
 * Extracted from DuplicateSearchService to reduce file size
 */
export class EntityQueryHelper {
  /**
   * Find entities by email address
   */
  async findByEmail(
    db: any,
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
    const rows = db.prepare(sql).all(email) as any[];
    return rows.map(rowToEntity);
  }

  /**
   * Find entities by phone number
   */
  async findByPhone(
    db: any,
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
    const rows = db.prepare(sql).all(phone, normalizedPhone) as any[];
    return rows.map(rowToEntity);
  }

  /**
   * Search entities by name
   */
  async searchByName(
    db: any,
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
    const rows = db.prepare(sql).all(entityType, `%${name}%`) as any[];
    return rows.map(rowToEntity);
  }

  /**
   * Get entity by ID
   */
  async getEntityById(
    db: any,
    entityId: string,
    rowToEntity: (row: any) => Entity
  ): Promise<Entity | null> {
    const stmt = db.prepare(`
      SELECT * FROM entities WHERE id = ? AND is_current = 1
    `);
    const row = stmt.get(entityId) as any;
    return row ? rowToEntity(row) : null;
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
      source_metadata: row.source_metadata
        ? JSON.parse(row.source_metadata)
        : undefined,
      is_encrypted: row.is_encrypted,
      encryption_key_id: row.encryption_key_id,
      encrypted_properties: row.encrypted_properties,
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
