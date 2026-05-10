// SPDX-License-Identifier: EUPL-1.2
/**
 * Entity lifecycle sub-repository — owns soft-deleted lookups and
 * version-history queries (findDeleted, getVersions,
 * getEntityHistory). Composed by `EntityRepositoryFacade`. Phase
 * 2.7 split.
 */

import { BaseEntitySliceRepository } from './BaseEntitySliceRepository';
import type { Entity } from '../interfaces/IEntityRepository';
import type { IDatabaseAccess } from '../../types/IDatabaseAccess';
import { mapRowToEntity } from '../helpers/EntityMapperHelper';

export class EntityLifecycleRepository extends BaseEntitySliceRepository {
  constructor(db: IDatabaseAccess) {
    super(db, 'entities');
  }

  async findDeleted(type?: string): Promise<Entity[]> {
    let whereConditions = ['is_current = 0'];
    let params: any[] = [];

    if (type) {
      whereConditions.push('type = ?');
      params.push(type);
    }

    const sql = `
      SELECT * FROM entities
      WHERE ${whereConditions.join(' AND ')}
      ORDER BY updated_at DESC
    `;

    const rows = this.executeQuery<any>(sql, params);
    return rows.map((row) => mapRowToEntity(row));
  }

  async getVersions(id: string): Promise<Entity[]> {
    const sql = `
      SELECT * FROM entities
      WHERE id = ?
      ORDER BY created_at ASC
    `;

    const rows = this.executeQuery<any>(sql, [id]);
    return rows.map((row) => mapRowToEntity(row));
  }

  /**
   * Get all versions of an entity ordered by creation date (newest first).
   * Includes soft-deleted versions — used by EntityServiceFacade.getEntityHistory.
   */
  async getEntityHistory(id: string): Promise<Entity[]> {
    const sql = `
      SELECT * FROM entities
      WHERE id = ?
      ORDER BY created_at DESC
    `;

    const rows = this.executeQuery<any>(sql, [id]);
    return rows.map((row) => mapRowToEntity(row));
  }
}
