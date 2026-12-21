// SPDX-License-Identifier: EUPL-1.2
/**
 * The ledger descriptor (Story 70.1, AD-21): a `0600` JSON file holding the
 * endpoint and the per-launch key. It is written before `listen`, rewritten
 * every launch, and removed on quit and on unbind. The proxy receives its
 * path as the launch argument `--descriptor <path>`, never through env.
 */
import { randomBytes, randomUUID } from 'node:crypto';
import {
  closeSync,
  fchmodSync,
  openSync,
  readFileSync,
  renameSync,
  unlinkSync,
  writeSync,
} from 'node:fs';
import { dirname, join } from 'node:path';

import {
  DESCRIPTOR_FILE_MODE,
  LEDGER_DESCRIPTOR_VERSION,
  type LedgerDescriptor,
} from '../../../shared/agentLedger/wire';

// The on-disk shape is shared with the proxy's reader (Story 70.5).
export {
  DESCRIPTOR_FILE_MODE,
  LEDGER_DESCRIPTOR_VERSION,
} from '../../../shared/agentLedger/wire';
export type { LedgerDescriptor } from '../../../shared/agentLedger/wire';

/** Length of the per-launch key, in bytes. */
export const LEDGER_KEY_BYTES = 32;

/** 32 CSPRNG bytes. */
export function generateLedgerKey(): Buffer {
  return randomBytes(LEDGER_KEY_BYTES);
}

/**
 * Writes the descriptor atomically: a fresh `0600` temp file created with
 * `wx` in the same (private) directory, then renamed over the target, so a
 * symlink planted at the target is replaced rather than followed.
 */
export function writeDescriptor(
  descriptorPath: string,
  descriptor: { endpoint: string; key: Buffer }
): void {
  const body: LedgerDescriptor = {
    version: LEDGER_DESCRIPTOR_VERSION,
    endpoint: descriptor.endpoint,
    key: descriptor.key.toString('hex'),
  };
  writePrivateFileAtomic(descriptorPath, `${JSON.stringify(body)}\n`);
}

/**
 * Writes `text` to `targetPath` atomically with mode `0600`: a fresh temp
 * file created with `wx` in the same (private) directory, then renamed over
 * the target, so a symlink planted at the target is replaced rather than
 * followed. Shared by the descriptor and the disabled marker (Story 70.5).
 */
export function writePrivateFileAtomic(targetPath: string, text: string): void {
  const tempPath = join(dirname(targetPath), `.descriptor-${randomUUID()}.tmp`);
  const fd = openSync(tempPath, 'wx', DESCRIPTOR_FILE_MODE);
  try {
    try {
      // The umask may have cleared bits from the requested mode; set it on
      // the file itself (no path, so no race).
      fchmodSync(fd, DESCRIPTOR_FILE_MODE);
      writeSync(fd, text);
    } finally {
      closeSync(fd);
    }
    renameSync(tempPath, targetPath);
  } catch (error) {
    // Never leave a temp file behind: it may already hold key bytes.
    removeFile(tempPath);
    throw error;
  }
}

/** Reads a descriptor back (tests and diagnostics; the proxy has its own). */
export function readDescriptor(descriptorPath: string): LedgerDescriptor {
  return JSON.parse(readFileSync(descriptorPath, 'utf8')) as LedgerDescriptor;
}

/** Removes the descriptor. Never throws. */
export function removeDescriptor(descriptorPath: string): boolean {
  return removeFile(descriptorPath);
}

/** Removes a file. Never throws; true when a file was removed. */
export function removeFile(path: string): boolean {
  try {
    unlinkSync(path);
    return true;
  } catch {
    return false;
  }
}
