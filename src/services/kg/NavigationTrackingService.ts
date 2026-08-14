// SPDX-License-Identifier: EUPL-1.2
/**
 * NavigationTrackingService
 * Story 3.8: Recent and Frequent Navigation
 *
 * Tracks entity visits to provide quick access to recently visited
 * and frequently accessed contacts/companies.
 *
 * Architecture: Uses a dedicated SQLite table for performance.
 * Storage limits: Max 100 entries to prevent unbounded growth.
 */
import { DatabaseService } from '../../services/BaseService';
import type { ServiceResult } from '../../utils/ServiceResultBuilder';
import type { IDatabaseAccess } from '../../types/IDatabaseAccess';
import { safeExecute } from '../../utils/modernErrorHandling';
import { logger } from '../../utils/logger';

/**
 * Navigation entry representing a tracked entity visit
 * Uses camelCase for frontend consumption (per naming conventions)
 */
export interface NavigationEntry {
  entityId: string;
  entityType: string;
  entityName: string;
  lastVisited: string;
  visitCount: number;
}

/**
 * Database row format (snake_case for backend)
 */
interface NavigationHistoryRow {
  entity_id: string;
  entity_type: string;
  entity_name: string;
  last_visited: string;
  visit_count: number;
}

/**
 * Maximum number of entries to store in navigation history
 * Prevents unbounded growth while keeping useful history
 */
const MAX_ENTRIES = 100;
const DEFAULT_RECENT_LIMIT = 100;
const DEFAULT_FREQUENT_LIMIT = 50;

/** Allowed entity types for navigation tracking */
const ALLOWED_ENTITY_TYPES = new Set(['Contact', 'Company']);

export class NavigationTrackingService extends DatabaseService {
  constructor(db: IDatabaseAccess) {
    super('NavigationTrackingService', db as any);
  }

  protected async initializeService(): Promise<void> {
    logger.debug('NavigationTrackingService initializing');
    // Table is created via migration, nothing to initialize here
  }

  /**
   * Track a visit to an entity
   * Creates a new entry or increments visit count for existing entry
   *
   * @param entityId - The entity ID being visited
   * @param entityType - Entity type (Contact, Company, etc.)
   * @param entityName - Display name for the entity
   */
  async trackVisit(
    entityId: string,
    entityType: string,
    entityName?: string
  ): Promise<ServiceResult<void>> {
    return safeExecute(
      async () => {
        if (!ALLOWED_ENTITY_TYPES.has(entityType)) {
          throw new Error(
            `Invalid entity type for navigation tracking: ${entityType}`
          );
        }

        const now = new Date().toISOString();

        // Use UPSERT pattern for efficient insert-or-update
        this.executeStatement(
          `INSERT INTO navigation_history (entity_id, entity_type, entity_name, last_visited, visit_count, created_at, updated_at)
           VALUES (?, ?, ?, ?, 1, ?, ?)
           ON CONFLICT(entity_id) DO UPDATE SET
             entity_name = COALESCE(excluded.entity_name, navigation_history.entity_name),
             last_visited = excluded.last_visited,
             visit_count = navigation_history.visit_count + 1,
             updated_at = excluded.updated_at`,
          [entityId, entityType, entityName || null, now, now, now]
        );

        // Prune old entries if we exceed the limit
        await this.pruneOldEntries();

        logger.debug('Tracked visit', { entityId, entityType, entityName });
      },
      {
        service: this.serviceName,
        operation: 'trackVisit',
      }
    );
  }

  /**
   * Get recently visited entities, sorted by last visit time
   *
   * @param limit - Maximum number of entries to return (default: 100)
   * @param entityType - Optional filter by entity type
   */
  async getRecent(
    limit: number = DEFAULT_RECENT_LIMIT,
    entityType?: string
  ): Promise<ServiceResult<NavigationEntry[]>> {
    return safeExecute(
      async () => {
        let sql = `
          SELECT entity_id, entity_type, entity_name, last_visited, visit_count
          FROM navigation_history
        `;
        const params: (string | number)[] = [];

        if (entityType) {
          sql += ` WHERE entity_type = ?`;
          params.push(entityType);
        }

        sql += ` ORDER BY last_visited DESC LIMIT ?`;
        params.push(limit);

        const rows = this.executeQuery<NavigationHistoryRow>(sql, params);
        return rows.map(this.transformRow);
      },
      {
        service: this.serviceName,
        operation: 'getRecent',
      }
    );
  }

  /**
   * Get frequently visited entities, sorted by visit count
   *
   * @param limit - Maximum number of entries to return (default: 50)
   * @param entityType - Optional filter by entity type
   */
  async getFrequent(
    limit: number = DEFAULT_FREQUENT_LIMIT,
    entityType?: string
  ): Promise<ServiceResult<NavigationEntry[]>> {
    return safeExecute(
      async () => {
        let sql = `
          SELECT entity_id, entity_type, entity_name, last_visited, visit_count
          FROM navigation_history
        `;
        const params: (string | number)[] = [];

        if (entityType) {
          sql += ` WHERE entity_type = ?`;
          params.push(entityType);
        }

        sql += ` ORDER BY visit_count DESC, last_visited DESC LIMIT ?`;
        params.push(limit);

        const rows = this.executeQuery<NavigationHistoryRow>(sql, params);
        return rows.map(this.transformRow);
      },
      {
        service: this.serviceName,
        operation: 'getFrequent',
      }
    );
  }

  /**
   * Clear all navigation history
   */
  async clearHistory(): Promise<ServiceResult<void>> {
    return safeExecute(
      async () => {
        this.executeStatement('DELETE FROM navigation_history', []);
        logger.info('Cleared navigation history');
      },
      {
        service: this.serviceName,
        operation: 'clearHistory',
      }
    );
  }

  /**
   * Remove a specific entry from navigation history
   *
   * @param entityId - The entity ID to remove
   */
  async removeEntry(entityId: string): Promise<ServiceResult<void>> {
    return safeExecute(
      async () => {
        this.executeStatement(
          'DELETE FROM navigation_history WHERE entity_id = ?',
          [entityId]
        );
        logger.debug('Removed navigation entry', { entityId });
      },
      {
        service: this.serviceName,
        operation: 'removeEntry',
      }
    );
  }

  /**
   * Prune old entries to keep the table size bounded
   * Removes least recently visited entries when exceeding MAX_ENTRIES
   */
  private async pruneOldEntries(): Promise<void> {
    const countResult = this.executeQuerySingle<{ count: number }>(
      'SELECT COUNT(*) as count FROM navigation_history',
      []
    );

    if (countResult && countResult.count > MAX_ENTRIES) {
      // Delete entries beyond the limit, keeping the most recent
      this.executeStatement(
        `DELETE FROM navigation_history
         WHERE entity_id NOT IN (
           SELECT entity_id FROM navigation_history
           ORDER BY last_visited DESC
           LIMIT ?
         )`,
        [MAX_ENTRIES]
      );
      logger.debug('Pruned navigation history', {
        removed: countResult.count - MAX_ENTRIES,
      });
    }
  }

  /**
   * Transform database row to NavigationEntry (snake_case to camelCase)
   */
  private transformRow(row: NavigationHistoryRow): NavigationEntry {
    return {
      entityId: row.entity_id,
      entityType: row.entity_type,
      entityName: row.entity_name || '',
      lastVisited: row.last_visited,
      visitCount: row.visit_count,
    };
  }
}
