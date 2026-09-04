// SPDX-License-Identifier: EUPL-1.2
/**
 * MainDatabaseService helpers for AD-2 `{dbPath}.writer.lock`.
 */

import { logger } from '../../../utils/logger';
import {
  acquireElectronWriterLock,
  releaseWriterLock,
  tryAcquireMcpWriterLock,
  type WriterHolder,
} from '../../../database/dbWriterLock';

/** MCP sets PERSONALFLOW_MCP=1; Electron never does. */
export function resolveWriterHolder(): WriterHolder {
  return process.env.PERSONALFLOW_MCP === '1' ? 'mcp' : 'electron';
}

/**
 * Electron always takes the lock (steals live MCP). MCP takes it only when
 * free; otherwise stays connected for reads.
 */
export function acquireDbWriterLock(
  dbPath: string,
  holder: WriterHolder
): boolean {
  if (holder === 'electron') {
    acquireElectronWriterLock(dbPath);
    return true;
  }

  const acquired = tryAcquireMcpWriterLock(dbPath);
  if (!acquired) {
    logger.warn(
      'MCP opened the database without the writer lock — write/delete tools will be denied until PersonalFLOW is closed'
    );
  }
  return acquired;
}

/** Release only when this open() acquired the lock. Returns false after release. */
export function releaseDbWriterLock(
  dbPath: string,
  holder: WriterHolder,
  held: boolean
): boolean {
  if (!held) return false;
  releaseWriterLock(dbPath, holder);
  return false;
}
