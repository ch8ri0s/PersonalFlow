// SPDX-License-Identifier: EUPL-1.2
/**
 * Minimal shape the MCP layer needs from AuditLogService.
 *
 * Its own module so the agent catalog types can name it without importing
 * `audit.ts`, which itself reads the catalog.
 */
export interface AuditLogSink {
  logEvent(
    eventType: 'data_access',
    description: string,
    metadata?: {
      integration?: string;
      processed_locally?: boolean;
      metadata_json?: string;
    }
  ): Promise<{ success: boolean; error?: string }>;
}
