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

/** Descriptor format version. */
export const LEDGER_DESCRIPTOR_VERSION = 1;

/** Length of the per-launch key, in bytes. */
export const LEDGER_KEY_BYTES = 32;

/** Mode of the descriptor file. */
export const DESCRIPTOR_FILE_MODE = 0o600;

/** On-disk shape. `key` is the per-launch key, hex encoded. */
export interface LedgerDescriptor {
  version: typeof LEDGER_DESCRIPTOR_VERSION;
  endpoint: string;
  key: string;
}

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
  const tempPath = join(
    dirname(descriptorPath),
    `.descriptor-${randomUUID()}.tmp`
  );
  const fd = openSync(tempPath, 'wx', DESCRIPTOR_FILE_MODE);
  try {
    try {
      // The umask may have cleared bits from the requested mode; set it on
      // the descriptor itself (no path, so no race).
      fchmodSync(fd, DESCRIPTOR_FILE_MODE);
      writeSync(fd, `${JSON.stringify(body)}\n`);
    } finally {
      closeSync(fd);
    }
    renameSync(tempPath, descriptorPath);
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

function removeFile(path: string): boolean {
  try {
    unlinkSync(path);
    return true;
  } catch {
    return false;
  }
}
