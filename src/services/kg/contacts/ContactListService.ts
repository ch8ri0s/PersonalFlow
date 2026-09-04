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
   * Full cache rebuild against the migration schema
   * (20251008000000-add-contact-list-cache — no updated_at column).
   *
   * The table is normally maintained by the migration's triggers; this
   * rebuild recomputes every derived column with the same join logic the
   * triggers and EntityCacheService.refreshContactCache use. The previous
   * "simplified" rebuild wiped emails/phones/companies to NULL and named an
   * updated_at column that does not exist in the migrated schema.
   */
  async refreshContactCache(): Promise<ServiceResult<void>> {
    return safeExecute(
      async () => {
        this.executeStatement('DELETE FROM contact_list_cache');

        const insertSql = `
          INSERT INTO contact_list_cache (
            id, name, first_name, last_name,
            primary_email, primary_phone, email_count, phone_count,
            current_company, current_company_id, current_position,
            linkedin_url, tags, tag_count,
            last_interaction_date, last_interaction_type,
            note_count, meeting_count,
            confidence, created_at, cached_at
          )
          SELECT
            e.id,
            COALESCE(e.name, json_extract(e.properties, '$.first_name') || ' ' || json_extract(e.properties, '$.last_name')) as name,
            json_extract(e.properties, '$.first_name'),
            json_extract(e.properties, '$.last_name'),
            (
              SELECT em.properties->>'$.address'
              FROM entities em JOIN relations r ON r.to_entity_id = em.id
              WHERE r.from_entity_id = e.id AND r.relation_type = 'has_email'
                AND r.is_current = 1 AND em.is_current = 1 AND em.type = 'Email'
                AND json_extract(r.properties, '$.is_primary') IN (1, 'true')
              LIMIT 1
            ),
            (
              SELECT p.properties->>'$.number'
              FROM entities p JOIN relations r ON r.to_entity_id = p.id
              WHERE r.from_entity_id = e.id AND r.relation_type = 'has_phone'
                AND r.is_current = 1 AND p.is_current = 1 AND p.type = 'Phone'
                AND json_extract(r.properties, '$.is_primary') IN (1, 'true')
              LIMIT 1
            ),
            (
              SELECT COUNT(*)
              FROM relations r JOIN entities em ON r.to_entity_id = em.id
              WHERE r.from_entity_id = e.id AND r.relation_type = 'has_email'
                AND r.is_current = 1 AND em.is_current = 1 AND em.type = 'Email'
            ),
            (
              SELECT COUNT(*)
              FROM relations r JOIN entities p ON r.to_entity_id = p.id
              WHERE r.from_entity_id = e.id AND r.relation_type = 'has_phone'
                AND r.is_current = 1 AND p.is_current = 1 AND p.type = 'Phone'
            ),
            (
              SELECT c.name
              FROM entities c JOIN relations r ON r.to_entity_id = c.id
              WHERE r.from_entity_id = e.id AND r.relation_type = 'works_at'
                AND r.is_current = 1 AND c.is_current = 1 AND c.type = 'Company'
                AND json_extract(r.properties, '$.is_current') IN (1, 'true')
              ORDER BY r.created_at DESC LIMIT 1
            ),
            (
              SELECT r.to_entity_id
              FROM entities c JOIN relations r ON r.to_entity_id = c.id
              WHERE r.from_entity_id = e.id AND r.relation_type = 'works_at'
                AND r.is_current = 1 AND c.is_current = 1 AND c.type = 'Company'
                AND json_extract(r.properties, '$.is_current') IN (1, 'true')
              ORDER BY r.created_at DESC LIMIT 1
            ),
            COALESCE(
              (
                -- Fix (export-drift train): '$.title' is the canonical
                -- works_at title key; '$.position' / '$.job_title' are
                -- legacy fallbacks. NULLIF skips the canonical writer's ''.
                SELECT COALESCE(
                  NULLIF(json_extract(r.properties, '$.title'), ''),
                  NULLIF(json_extract(r.properties, '$.position'), ''),
                  json_extract(r.properties, '$.job_title')
                )
                FROM entities c JOIN relations r ON r.to_entity_id = c.id
                WHERE r.from_entity_id = e.id AND r.relation_type = 'works_at'
                  AND r.is_current = 1 AND c.is_current = 1 AND c.type = 'Company'
                  AND json_extract(r.properties, '$.is_current') IN (1, 'true')
                ORDER BY r.created_at DESC LIMIT 1
              ),
              json_extract(e.properties, '$.job_title')
            ),
            json_extract(e.properties, '$.linkedin_url'),
            (
              SELECT json_group_array(t.name)
              FROM relations r JOIN entities t ON r.to_entity_id = t.id
              WHERE r.from_entity_id = e.id
                AND r.relation_type IN ('tagged_with', 'has_tag')
                AND r.is_current = 1 AND t.is_current = 1 AND t.type = 'Tag'
            ),
            (
              SELECT COUNT(*)
              FROM relations r JOIN entities t ON r.to_entity_id = t.id
              WHERE r.from_entity_id = e.id
                AND r.relation_type IN ('tagged_with', 'has_tag')
                AND r.is_current = 1 AND t.is_current = 1 AND t.type = 'Tag'
            ),
            (
              SELECT MAX(i.created_at)
              FROM relations r JOIN entities i ON r.to_entity_id = i.id
              WHERE r.from_entity_id = e.id AND r.relation_type IN ('participated_in', 'has_note')
                AND r.is_current = 1 AND i.type IN ('Meeting', 'Call', 'Note') AND i.is_current = 1
            ),
            (
              SELECT i.type
              FROM relations r JOIN entities i ON r.to_entity_id = i.id
              WHERE r.from_entity_id = e.id AND r.relation_type IN ('participated_in', 'has_note')
                AND r.is_current = 1 AND i.type IN ('Meeting', 'Call', 'Note') AND i.is_current = 1
              ORDER BY i.created_at DESC LIMIT 1
            ),
            (
              SELECT COUNT(*)
              FROM relations r JOIN entities i ON r.to_entity_id = i.id
              WHERE r.from_entity_id = e.id AND r.relation_type = 'has_note'
                AND i.type = 'Note' AND r.is_current = 1 AND i.is_current = 1
            ),
            (
              SELECT COUNT(*)
              FROM relations r JOIN entities i ON r.to_entity_id = i.id
              WHERE r.from_entity_id = e.id AND r.relation_type = 'participated_in'
                AND i.type = 'Meeting' AND r.is_current = 1 AND i.is_current = 1
            ),
            e.confidence,
            e.created_at,
            CURRENT_TIMESTAMP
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
   * The table is owned by migration 20251008000000-add-contact-list-cache
   * (plus its trigger fix-ups). Creating a service-side variant here used to
   * produce a divergent schema in environments where migrations had not run;
   * fail loudly instead so the drift cannot reappear.
   */
  private async ensureCacheTable(): Promise<void> {
    const row = this.executeQuerySingle<{ name: string }>(
      `SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'contact_list_cache'`
    );
    if (!row) {
      throw new Error(
        'contact_list_cache table is missing — run database migrations (20251008000000-add-contact-list-cache) before using ContactListService'
      );
    }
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
