// SPDX-License-Identifier: EUPL-1.2
/**
 * Export IPC Handlers using Factory Pattern
 * Story 6-7: Export Contact Graph
 *
 * Handles contact export to vCard and CSV formats with file dialog integration.
 */
import * as path from 'node:path';
import { dialog, app } from 'electron';
import { IPCHandlerFactory } from '../ipcHandlerFactory';
import type { ExportHandlerServices } from './export-services.types';
import { schemas } from '../../validation/schemas';
import { logger } from '../../../utils/logger';
import { getMainWindow } from '../../windowManager';
import { ExportService } from '../../../services/kg/export/ExportService';
import type { AuditLogService } from '../../../services/kg/privacy/AuditLogService';
import { paths } from '../../appSetup';

export function registerExportHandlers(
  factory: IPCHandlerFactory,
  services: ExportHandlerServices,
  getAuditLogService?: () => AuditLogService
): void {
  let exportService: ExportService | null = null;

  function getExportService(): ExportService {
    if (
      !exportService &&
      services.db &&
      services.kgEntityService &&
      services.kgRelationshipService
    ) {
      exportService = new ExportService(
        services.db,
        services.kgEntityService,
        services.kgRelationshipService
      );
    }
    if (!exportService) {
      throw new Error(
        'ExportService not available: required services not initialized'
      );
    }
    return exportService;
  }

  // Get exportable fields for CSV field selection
  factory.register({
    channel: 'export:getFields',
    schema: schemas.export.getFields,
    rateLimit: { maxRequests: 100, windowMs: 60000 },
    handler: async () => {
      const fields = getExportService().getExportableFields();
      return { success: true, data: fields };
    },
  });

  // Export contacts to vCard format
  factory.register({
    channel: 'export:toVCard',
    schema: schemas.export.toVCard,
    rateLimit: { maxRequests: 10, windowMs: 60000 },
    handler: async (params) => {
      const exportDir = paths.exportsPath || app.getPath('documents');
      const defaultPath = `${exportDir}/contacts-${new Date().toISOString().slice(0, 10)}.vcf`;

      const dialogResult = (await (dialog.showSaveDialog as any)({
        title: 'Export Contacts as vCard',
        defaultPath,
        filters: [{ name: 'vCard Files', extensions: ['vcf'] }],
      })) as { canceled: boolean; filePath?: string };

      if (dialogResult.canceled || !dialogResult.filePath) {
        return { success: false, error: 'Export cancelled by user' };
      }

      const svc = getExportService();
      const result = await svc.exportToVCard(
        params.contact_ids,
        dialogResult.filePath,
        (progress) => {
          emitProgress(progress.current, progress.total, progress.phase);
        }
      );

      if (result.success && result.data) {
        await logExportEvent('vcard', result.data.count, dialogResult.filePath);
      }

      return result;
    },
  });

  // Export contacts to CSV format
  factory.register({
    channel: 'export:toCsv',
    schema: schemas.export.toCsv,
    rateLimit: { maxRequests: 10, windowMs: 60000 },
    handler: async (params) => {
      const exportDir = paths.exportsPath || app.getPath('documents');
      // Story 10.2 AC #4 / W5: filename must include "personalflow-" prefix
      const defaultPath = `${exportDir}/personalflow-contacts-${new Date().toISOString().slice(0, 10)}.csv`;

      const dialogResult = (await (dialog.showSaveDialog as any)({
        title: 'Export Contacts as CSV',
        defaultPath,
        filters: [{ name: 'CSV Files', extensions: ['csv'] }],
      })) as { canceled: boolean; filePath?: string };

      if (dialogResult.canceled || !dialogResult.filePath) {
        return { success: false, error: 'Export cancelled by user' };
      }

      const svc = getExportService();
      const result = await svc.exportToCsv(
        params.contact_ids,
        params.selected_fields,
        dialogResult.filePath,
        (progress) => {
          emitProgress(progress.current, progress.total, progress.phase);
        }
      );

      if (result.success && result.data) {
        await logExportEvent('csv', result.data.count, dialogResult.filePath);
      }

      return result;
    },
  });

  /**
   * Emit progress events to the renderer process
   */
  function emitProgress(current: number, total: number, phase: string): void {
    try {
      const win = getMainWindow();
      if (win && !win.isDestroyed()) {
        win.webContents.send('export:progress', {
          current,
          total,
          percentage: total > 0 ? Math.round((current / total) * 100) : 0,
          phase,
        });
      }
    } catch (error) {
      logger.debug('Failed to emit export progress', { error });
    }
  }

  /**
   * Log export event to audit log
   */
  async function logExportEvent(
    format: string,
    count: number,
    filePath: string
  ): Promise<void> {
    if (!getAuditLogService) return;
    try {
      const audit = getAuditLogService();
      await audit.logEvent(
        'export',
        `Exported ${count} contacts to ${format.toUpperCase()}`,
        {
          processed_locally: true,
          metadata_json: JSON.stringify({
            format,
            count,
            filename: path.basename(filePath),
          }),
        }
      );
    } catch (error) {
      logger.warn('Failed to log export audit event', { error });
    }
  }

  logger.info('Export handlers registered with factory');
}
