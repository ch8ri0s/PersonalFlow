// SPDX-License-Identifier: EUPL-1.2
/**
 * The "agent access is off" marker (Story 70.5, D2).
 *
 * While the app runs with `mcp_enabled` off and holds the single-instance
 * lock, it writes `{version: 1, pid}` (`0600`) beside the descriptor, so the
 * stdio proxy can answer `MCP_DISABLED` instead of `LEDGER_NOT_RUNNING`. The
 * marker holds no key, endpoint or other secret: a stale or forged one can
 * only change which refusal a proxy returns, never grant access.
 */
import { dirname } from 'node:path';
import {
  LEDGER_DISABLED_MARKER_VERSION,
  type LedgerDisabledMarker,
} from '../../../shared/agentLedger/wire';
import { ensurePrivateDirectory } from '../ipcSocket/socketEndpoint';
import { removeFile, writePrivateFileAtomic } from './descriptorFile';

export interface WriteDisabledMarkerOptions {
  /** Pid the marker names; defaults to this process. */
  pid?: number;
  /** Uid the ledger directory must belong to (tests). */
  expectedUid?: number | null;
}

/**
 * Writes (or rewrites) the marker. The ledger directory is created `0700`
 * when missing; a directory with the wrong owner or mode throws instead.
 */
export function writeDisabledMarker(
  markerPath: string,
  options: WriteDisabledMarkerOptions = {}
): void {
  ensurePrivateDirectory(dirname(markerPath), {
    expectedUid: options.expectedUid,
  });
  const body: LedgerDisabledMarker = {
    version: LEDGER_DISABLED_MARKER_VERSION,
    pid: options.pid ?? process.pid,
  };
  writePrivateFileAtomic(markerPath, `${JSON.stringify(body)}\n`);
}

/** Removes the marker. Never throws. */
export function removeDisabledMarker(markerPath: string): boolean {
  return removeFile(markerPath);
}
