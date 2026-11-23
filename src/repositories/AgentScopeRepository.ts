// SPDX-License-Identifier: EUPL-1.2
/**
 * AgentScopeRepository (Story 72.5) — the reads that build an agent's
 * `AgentReadScope` and check a relation against it.
 *
 * Read-only, no try/catch: a missing `entity_sensitivity` table (a headless
 * database the app has not migrated yet) throws, and the caller refuses the
 * call (fail closed) instead of serving it unscoped.
 */

import type { IDatabaseAccess } from '../types/IDatabaseAccess';
import {
  agentScopedRelationSql,
  type AgentReadScope,
} from '../types/kg/agentReadScope';

/** A contact's legacy company text (D7), straight from its properties. */
export interface AgentContactCompanyText {
  id: string;
  company: unknown;
  company_name: unknown;
}

/** `json_extract` that yields NULL instead of raising on invalid JSON. */
function propertySql(key: string, column = 'properties'): string {
  return `CASE WHEN json_valid(${column})
    THEN json_extract(${column}, '$.${key}') END`;
}

export class AgentScopeRepository {
  constructor(private readonly db: IDatabaseAccess) {}

  /** Throws when `entity_sensitivity` cannot be read. */
  probeSensitivity(): void {
    this.db.prepare(`SELECT entity_id FROM entity_sensitivity LIMIT 1`).all();
  }

  /**
   * Names of the Companies marked Sensitive (any currency: a soft-deleted
   * Sensitive Company keeps hiding its name). `name` column first, then
   * `properties.name`.
   */
  getSensitiveCompanyNames(): string[] {
    const rows = this.db
      .prepare(
        `SELECT e.name AS name, ${propertySql('name', 'e.properties')} AS prop_name
         FROM entity_sensitivity s
         JOIN entities e ON e.id = s.entity_id
         WHERE e.type = 'Company'`
      )
      .all() as { name: unknown; prop_name: unknown }[];
    const names: string[] = [];
    for (const row of rows) {
      for (const value of [row.name, row.prop_name]) {
        if (typeof value === 'string' && value.trim()) names.push(value);
      }
    }
    return names;
  }

  /** Current contacts that carry `company` or `company_name` text. */
  getContactCompanyTexts(): AgentContactCompanyText[] {
    return this.db
      .prepare(
        `SELECT id, ${propertySql('company')} AS company,
                ${propertySql('company_name')} AS company_name
         FROM entities
         WHERE type = 'Contact' AND is_current = 1 AND deleted_at IS NULL
           AND (${propertySql('company')} IS NOT NULL
             OR ${propertySql('company_name')} IS NOT NULL)`
      )
      .all() as AgentContactCompanyText[];
  }

  /** True when the relation is current and both its endpoints are in scope. */
  isRelationInScope(relationId: string, _scope: AgentReadScope): boolean {
    const rows = this.db
      .prepare(
        `SELECT 1 AS x FROM relations r WHERE r.id = ? AND ${agentScopedRelationSql('r')}`
      )
      .all(relationId) as unknown[];
    return rows.length > 0;
  }
}
