// SPDX-License-Identifier: EUPL-1.2
import { EntitySearchHelpers } from './EntitySearchHelpers';

export interface CompanyDashboardOptions {
  search?: string;
  industry?: string;
  limit?: number;
  offset?: number;
  orderBy?: 'name' | 'contact_count' | 'created_at';
  orderDirection?: 'ASC' | 'DESC';
}

export interface CompanyDashboardItem {
  id: string;
  name: string;
  domain?: string;
  industry?: string;
  sector?: string;
  website?: string;
  location?: string;
  contact_count: number;
  created_at: string;
  updated_at: string;
}

/**
 * Helper for company dashboard operations
 */
export class CompanyDashboardHelper {
  /**
   * Build SQL query for company dashboard
   */
  static buildDashboardSQL(options: CompanyDashboardOptions): {
    sql: string;
    params: any[];
  } {
    let sql = `
      SELECT
        e.id,
        e.name,
        e.properties,
        e.created_at,
        e.updated_at,
        COUNT(DISTINCT CASE
          WHEN r.relation_type = 'works_at' AND r.is_current = 1
          THEN r.from_entity_id
        END) as contact_count
      FROM entities e
      LEFT JOIN relations r ON r.to_entity_id = e.id
      WHERE e.type = 'Company'
        AND e.is_current = 1
    `;

    const params: any[] = [];

    if (options.search) {
      sql += ` AND e.name LIKE ?`;
      params.push(`%${options.search}%`);
    }

    if (options.industry) {
      sql += ` AND json_extract(e.properties, '$.industry') = ?`;
      params.push(options.industry);
    }

    sql += ` GROUP BY e.id`;

    sql += this.buildOrderByClause(options);

    const limit = options.limit || 50;
    const offset = options.offset || 0;
    sql += ` LIMIT ? OFFSET ?`;
    params.push(limit, offset);

    return { sql, params };
  }

  private static buildOrderByClause(options: CompanyDashboardOptions): string {
    const orderBy = options.orderBy || 'name';
    const orderDirection = options.orderDirection || 'ASC';

    const allowedColumns = new Set(['name', 'created_at', 'updated_at']);

    if (orderBy === 'contact_count') {
      return ` ORDER BY contact_count ${orderDirection}`;
    }

    if (allowedColumns.has(orderBy)) {
      return ` ORDER BY e.${orderBy} ${orderDirection}`;
    }

    return ` ORDER BY e.name ASC`;
  }

  /**
   * Transform database rows to CompanyDashboardItems
   */
  static transformToCompanyDashboardItems(rows: any[]): CompanyDashboardItem[] {
    return rows.map((row) => {
      const properties = EntitySearchHelpers.parseRowProperties(row);

      return {
        id: row.id,
        name: row.name,
        domain: properties.domain,
        industry: properties.industry,
        sector: properties.sector,
        website: properties.website,
        location: properties.location,
        contact_count: row.contact_count || 0,
        created_at: row.created_at,
        updated_at: row.updated_at,
      };
    });
  }
}
