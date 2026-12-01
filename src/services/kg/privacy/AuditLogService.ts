// SPDX-License-Identifier: EUPL-1.2
/**
 * AuditLogService - Manages audit log entries in the Knowledge Graph
 *
 * Stores AuditLog entities for tracking data flow events including
 * imports, exports, syncs, AI processing, and consent changes.
 *
 * Story 6-6: View Audit Log
 */
import { BaseService } from '../../BaseService';
import type { ServiceResult } from '../../../utils/ServiceResultBuilder';
import type { IDatabaseAccess } from '../../../types/IDatabaseAccess';
import type { Entity, EntityService } from '../EntityService.types';
import { logger } from '../../../utils/logger';
import { safeExecute } from '../../../utils/modernErrorHandling';
import { extractEntitiesFromResult } from '../../../utils/extractEntities';
import { escapeCsvValue } from '../../../utils/csvUtils';
import {
  AGENT_ACTIVITY_PAGE_SIZE,
  type AgentActivityFilters,
  type AgentActivityPage,
  type AgentActivityPagination,
  type AgentActivityToolCount,
} from '../../../shared/agentSurface/agentActivity';
import {
  toAgentActivityEntry,
  type AgentActivityReader,
} from './agentActivityEntries';

/** Audit event types */
export type AuditEventType =
  | 'import'
  | 'export'
  | 'sync'
  | 'ai_processing'
  | 'consent_change'
  | 'data_access';

/** Audit log entry as returned by the service */
export interface AuditLogEntry {
  id: string;
  event_type: AuditEventType;
  description: string;
  integration: string | null;
  processed_locally: boolean;
  metadata_json: string | null;
  timestamp: string;
}

/** Filters for querying audit log */
export interface AuditLogFilters {
  event_type?: AuditEventType;
  integration?: string;
  date_from?: string;
  date_to?: string;
}

/** Pagination options */
export interface AuditLogPagination {
  limit?: number;
  offset?: number;
}

/** Paginated audit log result */
export interface AuditLogResult {
  entries: AuditLogEntry[];
  total: number;
  limit: number;
  offset: number;
}

/** Export format */
export type AuditExportFormat = 'csv' | 'json';

/** Retention policy: 90 days */
const RETENTION_DAYS = 90;

/** Maximum entries to export at once */
const MAX_EXPORT_ENTRIES = 10000;

/** Batch size for cleanup operations */
const CLEANUP_BATCH_SIZE = 100;

export class AuditLogService extends BaseService {
  constructor(
    db: IDatabaseAccess,
    private readonly entityService: EntityService,
    /** Story 71.6: Agent Activity's reads; absent in headless mode. */
    private readonly agentActivity?: AgentActivityReader
  ) {
    super('AuditLogService', db as any);
  }

  protected async initializeService(): Promise<void> {
    // No initialization required
  }

  /**
   * Log an audit event
   */
  async logEvent(
    eventType: AuditEventType,
    description: string,
    metadata?: {
      integration?: string;
      processed_locally?: boolean;
      metadata_json?: string;
    }
  ): Promise<ServiceResult<AuditLogEntry>> {
    return safeExecute(
      async () => {
        const now = new Date().toISOString();

        const createResult = await this.entityService.createEntity('AuditLog', {
          event_type: eventType,
          description,
          integration: metadata?.integration || null,
          processed_locally: metadata?.processed_locally || false,
          metadata_json: metadata?.metadata_json || null,
          timestamp: now,
        });

        if (!createResult.success) {
          throw new Error(
            createResult.error || 'Failed to create audit log entry'
          );
        }

        // non-null asserted after !success guard above — ServiceResult is not
        // a discriminated union in TS so the narrowing can't be expressed
        // structurally.
        const entity = createResult.data as Entity;

        return {
          id: entity.id,
          event_type: eventType,
          description,
          integration: metadata?.integration || null,
          processed_locally: metadata?.processed_locally || false,
          metadata_json: metadata?.metadata_json || null,
          timestamp: now,
        };
      },
      {
        service: this.serviceName,
        operation: 'logEvent',
      }
    );
  }

  /**
   * Get audit log entries with optional filtering and pagination
   */
  async getAuditLog(
    filters?: AuditLogFilters,
    pagination?: AuditLogPagination
  ): Promise<ServiceResult<AuditLogResult>> {
    return safeExecute(
      async () => {
        const limit = pagination?.limit || 50;
        const offset = pagination?.offset || 0;
        const queryFilter = this.buildQueryFilter(filters);
        const properties =
          Object.keys(queryFilter).length > 0 ? queryFilter : undefined;

        const queryResult = await this.entityService.queryEntities(
          { type: 'AuditLog', properties },
          { limit: limit + 1, offset }
        );

        const entities = extractEntitiesFromResult(queryResult);
        const filtered = this.applyDateFilter(entities, filters);
        filtered.sort(this.sortByTimestampDesc);

        const countResult = await this.entityService.countEntities({
          type: 'AuditLog',
          properties,
        });
        const total =
          countResult.success && countResult.data != null
            ? countResult.data
            : filtered.length;

        const entries = filtered.slice(0, limit).map(this.entityToAuditEntry);

        return { entries, total, limit, offset };
      },
      { service: this.serviceName, operation: 'getAuditLog' }
    );
  }

  /**
   * Story 71.6: agent calls only (never hello or consent rows), filtered by
   * host and outcome and paged in SQL, newest first.
   */
  async getAgentActivity(
    filters?: AgentActivityFilters,
    pagination?: AgentActivityPagination
  ): Promise<ServiceResult<AgentActivityPage>> {
    return safeExecute(
      async () => {
        const reader = this.requireAgentActivity();
        const limit = pagination?.limit || AGENT_ACTIVITY_PAGE_SIZE;
        const offset = pagination?.offset || 0;
        const { rows, total } = reader.listAgentCalls({
          host_id: filters?.host_id,
          outcome: filters?.outcome,
          limit,
          offset,
        });
        const entries = rows.flatMap((row) => {
          const entry = toAgentActivityEntry(row);
          return entry ? [entry] : [];
        });
        return { entries, total, limit, offset };
      },
      { service: this.serviceName, operation: 'getAgentActivity' }
    );
  }

  /** Story 71.6: succeeded agent calls since `since`, counted per tool. */
  async countSucceededAgentCalls(
    since: string
  ): Promise<ServiceResult<AgentActivityToolCount[]>> {
    return safeExecute(
      async () => this.requireAgentActivity().countSucceededCallsByTool(since),
      { service: this.serviceName, operation: 'countSucceededAgentCalls' }
    );
  }

  private requireAgentActivity(): AgentActivityReader {
    if (!this.agentActivity) {
      throw new Error('Agent activity is not available');
    }
    return this.agentActivity;
  }

  /**
   * Export audit log entries as CSV or JSON string
   */
  async exportAuditLog(
    format: AuditExportFormat,
    dateRange?: { from?: string; to?: string }
  ): Promise<ServiceResult<string>> {
    return safeExecute(
      async () => {
        this.validateDateRange(dateRange);
        const entries = await this.fetchEntriesForExport(dateRange);

        return format === 'json'
          ? this.formatAsJson(entries)
          : this.formatAsCsv(entries);
      },
      {
        service: this.serviceName,
        operation: 'exportAuditLog',
      }
    );
  }

  /**
   * Validate date range parameters
   */
  private validateDateRange(dateRange?: { from?: string; to?: string }): void {
    if (dateRange?.from && dateRange?.to && dateRange.from > dateRange.to) {
      throw new Error('Invalid date range: from date must be before to date');
    }
  }

  /**
   * Fetch entries for export
   */
  private async fetchEntriesForExport(dateRange?: {
    from?: string;
    to?: string;
  }): Promise<AuditLogEntry[]> {
    const result = await this.getAuditLog(
      {
        date_from: dateRange?.from,
        date_to: dateRange?.to,
      },
      { limit: MAX_EXPORT_ENTRIES, offset: 0 }
    );

    if (!result.success || !result.data) {
      throw new Error(result.error || 'Failed to fetch audit log');
    }

    return result.data.entries;
  }

  /**
   * Format entries as JSON
   */
  private formatAsJson(entries: AuditLogEntry[]): string {
    return JSON.stringify(entries, null, 2);
  }

  /**
   * Format entries as CSV
   */
  private formatAsCsv(entries: AuditLogEntry[]): string {
    const headers = [
      'id',
      'event_type',
      'description',
      'integration',
      'processed_locally',
      'timestamp',
      'metadata_json',
    ];
    const csvLines = [headers.join(',')];

    for (const entry of entries) {
      const row = [
        escapeCsvValue(entry.id),
        escapeCsvValue(entry.event_type),
        escapeCsvValue(entry.description),
        escapeCsvValue(entry.integration || ''),
        entry.processed_locally ? 'true' : 'false',
        escapeCsvValue(entry.timestamp),
        escapeCsvValue(entry.metadata_json || ''),
      ];
      csvLines.push(row.join(','));
    }

    return csvLines.join('\n');
  }

  /**
   * Clean up entries older than retention period (90 days)
   * Uses batched deletion to avoid memory issues with large datasets
   */
  async cleanupOldEntries(): Promise<ServiceResult<number>> {
    return safeExecute(
      async () => {
        const cutoffISO = this.calculateCutoffDate();
        const totalDeleted = await this.deleteBatchesOfOldEntries(cutoffISO);

        if (totalDeleted > 0) {
          logger.info(
            `AuditLogService: cleaned up ${totalDeleted} entries older than ${RETENTION_DAYS} days`
          );
        }

        return totalDeleted;
      },
      {
        service: this.serviceName,
        operation: 'cleanupOldEntries',
      }
    );
  }

  /**
   * Calculate cutoff date for retention policy
   */
  private calculateCutoffDate(): string {
    const cutoffDate = new Date();
    cutoffDate.setDate(cutoffDate.getDate() - RETENTION_DAYS);
    return cutoffDate.toISOString();
  }

  /**
   * Delete batches of old audit entries
   */
  private async deleteBatchesOfOldEntries(cutoffISO: string): Promise<number> {
    let totalDeleted = 0;
    let hasMore = true;

    while (hasMore) {
      const queryResult = await this.entityService.queryEntities(
        { type: 'AuditLog' },
        { limit: CLEANUP_BATCH_SIZE, offset: 0 }
      );

      const entities = extractEntitiesFromResult(queryResult);

      if (entities.length === 0) {
        break;
      }

      const batchDeleted = await this.deleteOldEntitiesFromBatch(
        entities,
        cutoffISO
      );
      totalDeleted += batchDeleted;

      // If nothing was deleted in this batch, all remaining entries are within retention
      if (batchDeleted === 0) break;
      hasMore = entities.length >= CLEANUP_BATCH_SIZE;
    }

    return totalDeleted;
  }

  /**
   * Delete old entities from a batch
   */
  private async deleteOldEntitiesFromBatch(
    entities: Entity[],
    cutoffISO: string
  ): Promise<number> {
    const oldEntities = entities.filter((entity: Entity) => {
      const timestamp = entity.properties?.timestamp || entity.created_at;
      return timestamp < cutoffISO;
    });

    let deletedCount = 0;
    for (const entity of oldEntities) {
      const deleteResult = await this.entityService.deleteEntity(entity.id);
      if (deleteResult.success) {
        deletedCount++;
      }
    }

    return deletedCount;
  }

  // ==================== Private Helpers ====================

  private buildQueryFilter(filters?: AuditLogFilters): Record<string, unknown> {
    const queryFilter: Record<string, unknown> = {};
    if (filters?.event_type) queryFilter.event_type = filters.event_type;
    if (filters?.integration) queryFilter.integration = filters.integration;
    return queryFilter;
  }

  private applyDateFilter(
    entities: Entity[],
    filters?: AuditLogFilters
  ): Entity[] {
    if (!filters?.date_from && !filters?.date_to) return entities;
    return entities.filter((entity: Entity) => {
      const timestamp = entity.properties?.timestamp || entity.created_at;
      if (filters?.date_from && timestamp < filters.date_from) return false;
      if (filters?.date_to && timestamp > filters.date_to) return false;
      return true;
    });
  }

  private sortByTimestampDesc(a: Entity, b: Entity): number {
    const tsA = a.properties?.timestamp || a.created_at || '';
    const tsB = b.properties?.timestamp || b.created_at || '';
    return tsB.localeCompare(tsA);
  }

  private entityToAuditEntry(entity: Entity): AuditLogEntry {
    return {
      id: entity.id,
      event_type: (entity.properties?.event_type ||
        'data_access') as AuditEventType,
      description: entity.properties?.description || '',
      integration: entity.properties?.integration || null,
      processed_locally:
        entity.properties?.processed_locally === true ||
        entity.properties?.processed_locally === 'true',
      metadata_json: entity.properties?.metadata_json || null,
      timestamp: entity.properties?.timestamp || entity.created_at || '',
    };
  }
}
