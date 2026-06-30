// SPDX-License-Identifier: EUPL-1.2
/**
 * ContactListService - Optimized Contact List with Materialized Views
 *
 * Responsibilities:
 * - Fast contact list retrieval using cache table
 * - Cache refresh and management
 * - Contact statistics
 */

import { DatabaseService as BaseServiceDB } from '../../BaseService';
import type { ServiceResult } from '../../../utils/ServiceResultBuilder';
import type { IDatabaseAccess } from '../../../types/IDatabaseAccess';
import { safeExecute } from '../../../utils/modernErrorHandling';
import type {
  ContactListOptions,
  ContactListResult,
  ContactListItem,
  ContactListStats,
} from '../../../types/kg';

export class ContactListService extends BaseServiceDB {
  constructor(db: IDatabaseAccess) {
    super('ContactListService', db as any);
  }

  protected async initializeService(): Promise<void> {
    // Ensure cache table exists
    await this.ensureCacheTable();
  }

  /**
   * Get contact list with filtering and pagination
   */
  async getContactList(
    options: ContactListOptions = {}
  ): Promise<ServiceResult<ContactListResult>> {
    return safeExecute(
      async () => {
        // Check cache population
        const cacheCount = this.executeQuery<{ count: number }>(
          'SELECT COUNT(*) as count FROM contact_list_cache'
        );

        if (!cacheCount || cacheCount[0]?.count === 0) {
          const refreshResult = await this.refreshContactCache();
          if (!refreshResult.success) {
            throw new Error(
              `Failed to refresh contact cache: ${refreshResult.error}`
            );
          }
        }

        // Build query
        const { sql, params } = this.buildContactListQuery(options);

        // Execute
        const contacts = this.executeQuery<ContactListItem>(sql, params);

        // Parse tags
        const parsed = contacts.map((c: ContactListItem) => ({
          ...c,
          tags: this.parseTagsJSON(c.tags),
        }));

        // Get total
        const { sql: countSql, params: countParams } =
          this.buildCountQuery(options);
        const totalResult = this.executeQuery<{ total: number }>(
          countSql,
          countParams
        );
        const total = totalResult[0]?.total || 0;

        return {
          contacts: parsed,
          total,
          limit: options.limit || 100,
          offset: options.offset || 0,
        };
      },
      {
        service: this.serviceName,
        operation: 'getContactList',
      }
    );
  }

  /**
   * Refresh contact cache
   */
  async refreshContactCache(): Promise<ServiceResult<void>> {
    return safeExecute(
      async () => {
        // Clear cache
        this.executeStatement('DELETE FROM contact_list_cache');

        // Rebuild (simplified version)
        // Schema must match EntityCacheService's schema
        const insertSql = `
          INSERT INTO contact_list_cache (
            id, name, primary_email, primary_phone,
            email_count, phone_count, current_company, current_company_id,
            current_position, tags, tag_count,
            last_interaction_date, last_interaction_type,
            meeting_count, note_count,
            created_at, updated_at, cached_at
          )
          SELECT
            e.id,
            COALESCE(e.name, json_extract(e.properties, '$.first_name') || ' ' || json_extract(e.properties, '$.last_name')) as name,
            NULL as primary_email,
            NULL as primary_phone,
            0 as email_count,
            0 as phone_count,
            NULL as current_company,
            NULL as current_company_id,
            json_extract(e.properties, '$.job_title') as current_position,
            '[]' as tags,
            0 as tag_count,
            NULL as last_interaction_date,
            NULL as last_interaction_type,
            0 as meeting_count,
            0 as note_count,
            e.created_at,
            e.updated_at,
            CURRENT_TIMESTAMP as cached_at
          FROM entities e
          WHERE e.type = 'Contact'
            AND e.deleted_at IS NULL
            AND e.is_current = 1
        `;

        this.executeStatement(insertSql);
      },
      {
        service: this.serviceName,
        operation: 'refreshContactCache',
      }
    );
  }

  /**
   * Get contact list stats
   */
  async getContactListStats(): Promise<ServiceResult<ContactListStats>> {
    return safeExecute(
      async () => {
        // Check cache population (same as getContactList)
        const cacheCount = this.executeQuery<{ count: number }>(
          'SELECT COUNT(*) as count FROM contact_list_cache'
        );

        if (!cacheCount || cacheCount[0]?.count === 0) {
          const refreshResult = await this.refreshContactCache();
          if (!refreshResult.success) {
            throw new Error(
              `Failed to refresh contact cache: ${refreshResult.error}`
            );
          }
        }

        const stats = this.executeQuery<ContactListStats>(`
          SELECT
            COUNT(*) as total_contacts,
            SUM(CASE WHEN primary_email IS NOT NULL THEN 1 ELSE 0 END) as with_email,
            SUM(CASE WHEN primary_phone IS NOT NULL THEN 1 ELSE 0 END) as with_phone,
            SUM(CASE WHEN current_company_id IS NOT NULL THEN 1 ELSE 0 END) as with_company,
            COUNT(*) as cache_size,
            MAX(cached_at) as last_refreshed
          FROM contact_list_cache
        `);

        return (
          stats[0] || {
            total_contacts: 0,
            with_email: 0,
            with_phone: 0,
            with_company: 0,
            cache_size: 0,
            last_refreshed: null,
          }
        );
      },
      {
        service: this.serviceName,
        operation: 'getContactListStats',
      }
    );
  }

  /**
   * Ensure cache table exists
   * Note: This table is also managed by EntityCacheService
   * Schema must match EntityCacheService's schema
   */
  private async ensureCacheTable(): Promise<void> {
    const createSql = `
      CREATE TABLE IF NOT EXISTS contact_list_cache (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        primary_email TEXT,
        primary_phone TEXT,
        email_count INTEGER DEFAULT 0,
        phone_count INTEGER DEFAULT 0,
        current_company TEXT,
        current_company_id TEXT,
        current_position TEXT,
        tags TEXT,
        tag_count INTEGER DEFAULT 0,
        last_interaction_date TEXT,
        last_interaction_type TEXT,
        meeting_count INTEGER DEFAULT 0,
        note_count INTEGER DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        cached_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (id) REFERENCES entities(id) ON DELETE CASCADE
      )
    `;

    this.executeStatement(createSql);
  }

  /**
   * Build contact list query
   */
  private buildContactListQuery(options: ContactListOptions): {
    sql: string;
    params: any[];
  } {
    const conditions: string[] = [];
    const params: any[] = [];

    if (options.search) {
      conditions.push(`(
        name LIKE ? OR
        primary_email LIKE ? OR
        current_company LIKE ?
      )`);
      const searchPattern = `%${options.search}%`;
      params.push(searchPattern, searchPattern, searchPattern);
    }

    if (options.company_id) {
      conditions.push('current_company_id = ?');
      params.push(options.company_id);
    }

    if (options.has_email !== undefined) {
      conditions.push(
        options.has_email
          ? 'primary_email IS NOT NULL'
          : 'primary_email IS NULL'
      );
    }

    if (options.has_phone !== undefined) {
      conditions.push(
        options.has_phone
          ? 'primary_phone IS NOT NULL'
          : 'primary_phone IS NULL'
      );
    }

    const whereClause =
      conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const orderClause = this.buildOrderClause(options);
    const limit = options.limit || 100;
    const offset = options.offset || 0;

    const sql = `
      SELECT * FROM contact_list_cache
      ${whereClause}
      ${orderClause}
      LIMIT ? OFFSET ?
    `;

    params.push(limit, offset);

    return { sql, params };
  }

  /**
   * Build count query
   */
  private buildCountQuery(options: ContactListOptions): {
    sql: string;
    params: any[];
  } {
    const conditions: string[] = [];
    const params: any[] = [];

    if (options.search) {
      conditions.push(`(
        name LIKE ? OR
        primary_email LIKE ? OR
        current_company LIKE ?
      )`);
      const searchPattern = `%${options.search}%`;
      params.push(searchPattern, searchPattern, searchPattern);
    }

    if (options.company_id) {
      conditions.push('current_company_id = ?');
      params.push(options.company_id);
    }

    const whereClause =
      conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const sql = `SELECT COUNT(*) as total FROM contact_list_cache ${whereClause}`;

    return { sql, params };
  }

  /**
   * Build ORDER BY clause
   */
  private buildOrderClause(options: ContactListOptions): string {
    const direction = options.order_direction || 'ASC';

    switch (options.order_by) {
      case 'company':
        return `ORDER BY current_company ${direction}, name ${direction}`;
      case 'last_interaction':
        return `ORDER BY last_interaction_date ${direction} NULLS LAST, name ASC`;
      case 'created_at':
        return `ORDER BY created_at ${direction}`;
      case 'name':
      default:
        return `ORDER BY name ${direction}`;
    }
  }

  /**
   * Parse tags JSON
   */
  private parseTagsJSON(tags: any): string[] {
    if (!tags) return [];
    if (Array.isArray(tags)) return tags;

    try {
      const parsed = JSON.parse(tags);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
}
