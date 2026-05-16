// SPDX-License-Identifier: EUPL-1.2
/**
 * Generic Data Source IPC Handlers
 * Story 5.10: Provides a factory function that registers standard scan/disconnect
 * IPC channels for any data source, delegating to a DataSourceScanOrchestrator.
 *
 * Suggestion CRUD is NOT duplicated here — use existing generic `suggestion:*`
 * handlers from suggestionHandlers.ts with sourceContext filtering.
 */
import { IPCHandlerFactory } from '../ipcHandlerFactory';
import { logger } from '../../../utils/logger';
import { z } from 'zod';
import type { DataSourceScanOrchestrator } from '../../../services/kg/integrations/scanning/DataSourceScanOrchestrator';
import { ContactSuggestionPipeline } from '../../../services/kg/integrations/ContactSuggestionPipeline';
import { getMainWindow } from '../../windowManager';
import type { ScanProgress } from '../../../services/kg/integrations/GmailScanService.types';
import type { AISuggestionRepository } from '../../../repositories/AISuggestionRepository';
import type { ActivityRegistryService } from '../../../services/kg/orchestration/ActivityRegistryService';

/**
 * Narrow service interface for the generic data-source handler factory.
 * Plugins (Gmail, future LinkedIn, etc.) provide just the fields these
 * handlers actually consume — no `Services` 30-field aggregate required.
 */
export interface DataSourceHandlerServices {
  /** AI suggestion repo — used to persist suggestions when a scan completes. */
  suggestionRepository: AISuggestionRepository | null;
  /** Activity registry — optional; null disables activity tracking. */
  activityRegistryService: ActivityRegistryService | null;
}

// ── Zod schemas for generic data source handlers ─────────────────────

export const dataSourceScanStartSchema = z.object({
  incremental: z.boolean().optional().default(false),
  max_emails: z.number().int().positive().optional(),
});

export const dataSourceScanCancelSchema = z.object({});
export const dataSourceScanProgressSchema = z.object({});
export const dataSourceScanStatusSchema = z.object({});

export const dataSourceRefreshSchema = z.object({
  max_emails: z.number().int().positive().optional(),
  force: z.boolean().optional(),
});

export const dataSourceDisconnectSchema = z.object({});

// ── Progress listener setup ──────────────────────────────────────────

const pipeline = new ContactSuggestionPipeline();

function setupDataSourceProgressListener(
  orchestrator: DataSourceScanOrchestrator,
  sourceId: string,
  services: DataSourceHandlerServices
): void {
  const mainWindow = getMainWindow();
  if (!mainWindow || mainWindow.isDestroyed()) return;

  let suggestionsCreatedForScan = false;

  orchestrator.onProgress((progress: ScanProgress) => {
    if (mainWindow.isDestroyed()) return;

    // Emit on both generic and source-specific channels
    mainWindow.webContents.send(
      `datasource:${sourceId}:scan:progress`,
      progress
    );

    // Auto-create suggestions when scan completes
    if (
      progress.status === 'completed' &&
      services.suggestionRepository &&
      !suggestionsCreatedForScan
    ) {
      suggestionsCreatedForScan = true;
      const contactsResult = orchestrator.getDiscoveredContacts();
      if (contactsResult.success && contactsResult.data) {
        pipeline
          .processDiscoveredContacts(
            contactsResult.data,
            services.suggestionRepository,
            `${sourceId}_scan`
          )
          .then((result) => {
            if (result.success && result.data && !mainWindow.isDestroyed()) {
              mainWindow.webContents.send(
                `datasource:${sourceId}:scan:suggestionsCreated`,
                result.data
              );
            }
          })
          .catch((err) =>
            logger.warn(`Auto-create suggestions failed for ${sourceId}:`, err)
          );
      }
    }
  });
}

// ── Factory function ─────────────────────────────────────────────────

/**
 * Register standard data source IPC handlers for a given source.
 *
 * Channels created:
 * - `datasource:${sourceId}:scan:start`
 * - `datasource:${sourceId}:scan:cancel`
 * - `datasource:${sourceId}:scan:progress`
 * - `datasource:${sourceId}:scan:status`
 * - `datasource:${sourceId}:refresh`
 * - `datasource:${sourceId}:disconnect`
 *
 * Suggestion CRUD is handled by existing generic `suggestion:*` handlers.
 */
export function registerDataSourceHandlers(
  factory: IPCHandlerFactory,
  services: DataSourceHandlerServices,
  sourceId: string,
  orchestrator: DataSourceScanOrchestrator
): string[] {
  // Story 15.3: Wire activity registry into suggestion pipeline
  if (services.activityRegistryService) {
    pipeline.setActivityRegistry(services.activityRegistryService);
  }
  // datasource:${sourceId}:scan:start
  factory.register({
    channel: `datasource:${sourceId}:scan:start`,
    schema: dataSourceScanStartSchema,
    rateLimit: { maxRequests: 2, windowMs: 60000 },
    handler: async (params) => {
      setupDataSourceProgressListener(orchestrator, sourceId, services);

      return await orchestrator.startScan({
        incremental: params.incremental,
        max_emails: params.max_emails,
      });
    },
  });

  // datasource:${sourceId}:scan:cancel
  factory.register({
    channel: `datasource:${sourceId}:scan:cancel`,
    schema: dataSourceScanCancelSchema,
    rateLimit: { maxRequests: 5, windowMs: 60000 },
    handler: async () => {
      return orchestrator.cancelScan();
    },
  });

  // datasource:${sourceId}:scan:progress
  factory.register({
    channel: `datasource:${sourceId}:scan:progress`,
    schema: dataSourceScanProgressSchema,
    rateLimit: { maxRequests: 60, windowMs: 60000 },
    handler: async () => {
      return orchestrator.getProgress();
    },
  });

  // datasource:${sourceId}:scan:status
  factory.register({
    channel: `datasource:${sourceId}:scan:status`,
    schema: dataSourceScanStatusSchema,
    rateLimit: { maxRequests: 30, windowMs: 60000 },
    handler: async () => {
      return orchestrator.getProgress();
    },
  });

  // datasource:${sourceId}:refresh (incremental or force-full)
  factory.register({
    channel: `datasource:${sourceId}:refresh`,
    schema: dataSourceRefreshSchema,
    rateLimit: { maxRequests: 2, windowMs: 60000 },
    handler: async (params) => {
      setupDataSourceProgressListener(orchestrator, sourceId, services);

      return await orchestrator.startScan({
        incremental: !params.force,
        max_emails: params.max_emails ?? (params.force ? 500 : undefined),
      });
    },
  });

  // datasource:${sourceId}:disconnect
  factory.register({
    channel: `datasource:${sourceId}:disconnect`,
    schema: dataSourceDisconnectSchema,
    rateLimit: { maxRequests: 5, windowMs: 60000 },
    handler: async () => {
      // Cancel any active scan
      const progressResult = orchestrator.getProgress();
      if (
        progressResult.success &&
        progressResult.data?.status === 'scanning'
      ) {
        await orchestrator.cancelScan();
        logger.info(`Active scan cancelled during ${sourceId} disconnect`);
      }

      // Clear pending suggestions for this source
      let suggestionsCleared = 0;
      if (services.suggestionRepository) {
        try {
          suggestionsCleared =
            await services.suggestionRepository.clearBySource(
              `${sourceId}_scan`
            );
          logger.info(
            `Cleared ${suggestionsCleared} pending suggestions for ${sourceId}`
          );
        } catch (error) {
          logger.warn(
            `Failed to clear suggestions during ${sourceId} disconnect:`,
            error as Error
          );
        }
      }

      return {
        success: true,
        data: {
          disconnected: true,
          source_id: sourceId,
          suggestions_cleared: suggestionsCleared,
        },
      };
    },
  });

  logger.info(`Data source handlers registered for '${sourceId}'`);
  return [
    `datasource:${sourceId}:scan:start`,
    `datasource:${sourceId}:scan:cancel`,
    `datasource:${sourceId}:scan:progress`,
    `datasource:${sourceId}:scan:status`,
    `datasource:${sourceId}:refresh`,
    `datasource:${sourceId}:disconnect`,
  ];
}
