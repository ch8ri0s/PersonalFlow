// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 6-3 AC4 — "Export encrypted database": copy the live database file
 * to a place the user picks. The file is copied byte for byte, so a
 * database encrypted at rest stays encrypted with the same key.
 *
 * The WAL is checkpointed (TRUNCATE) first so the single copied file holds
 * every committed write. SQLite reports a checkpoint it could not finish
 * (another connection, e.g. the read-only MCP process, holds a read) as
 * `busy = 1` without throwing; copying then would give a backup that is
 * missing recent writes, so the export fails instead and the user retries.
 */
import { dialog } from 'electron';
import * as fs from 'node:fs';
import type { IDatabaseAccess } from '../../../types/IDatabaseAccess';
import { logger } from '../../../utils/logger';
import { DATABASE_EXPORT_CANCELLED } from '../../../shared/databaseExport';

export interface ExportDatabaseResult {
  success: boolean;
  data?: { path: string };
  error?: string;
}

interface CheckpointRow {
  busy: number;
  log: number;
  checkpointed: number;
}

/** Exported for tests. Returns an error message, or null when the WAL is flushed. */
export function checkpointWal(db: IDatabaseAccess | null): string | null {
  if (!db) return 'Database is not available';
  try {
    const row = db.prepare('PRAGMA wal_checkpoint(TRUNCATE)').get() as
      CheckpointRow | undefined;
    if (row && row.busy !== 0) {
      return 'The database is busy. Try again in a moment.';
    }
    return null;
  } catch (error) {
    logger.error(
      'WAL checkpoint failed before database export',
      error as Error
    );
    return error instanceof Error ? error.message : 'WAL checkpoint failed';
  }
}

export async function exportDatabaseBackup(options: {
  db: IDatabaseAccess | null;
  dbPath: string;
}): Promise<ExportDatabaseResult> {
  // Electron's types for showSaveDialog differ by overload; the real API
  // returns SaveDialogReturnValue.
  const dialogResult = (await dialog.showSaveDialog({
    title: 'Export Encrypted Database',
    defaultPath: `personalflow-backup-${new Date().toISOString().slice(0, 10)}.db`,
    filters: [{ name: 'SQLite Database', extensions: ['db'] }],
  })) as { canceled: boolean; filePath?: string };

  if (dialogResult.canceled || !dialogResult.filePath) {
    return { success: false, error: DATABASE_EXPORT_CANCELLED };
  }
  const exportPath = dialogResult.filePath;

  const checkpointError = checkpointWal(options.db);
  if (checkpointError) {
    return { success: false, error: checkpointError };
  }

  try {
    fs.copyFileSync(options.dbPath, exportPath);
    logger.info('Encrypted database exported', { destination: exportPath });
    return { success: true, data: { path: exportPath } };
  } catch (error) {
    logger.error('Failed to export database', error as Error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Export failed',
    };
  }
}
