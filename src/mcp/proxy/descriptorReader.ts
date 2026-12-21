// SPDX-License-Identifier: EUPL-1.2
/**
 * Reads the two files the app leaves for the proxy (Story 70.5): the ledger
 * descriptor (endpoint + per-launch key) and the "agent access is off"
 * marker (D2). Both are untrusted input.
 *
 * A file is only read when it is a regular file (never through a symlink:
 * `O_NOFOLLOW`; never blocking on a FIFO: `O_NONBLOCK`), belongs to the current user, has mode `0600` and holds at
 * most {@link MAX_LEDGER_FILE_BYTES}. The checks run on the opened file
 * descriptor, so the file cannot be swapped between check and read. Anything
 * else reads as "not running": the key of a file that fails a check is never
 * used.
 *
 * Windows (D6): the ledger never listens there yet, so neither file is read
 * and both answers are "no" (fail closed). The owner and mode checks are
 * POSIX-only by design.
 */
import {
  closeSync,
  constants as fsConstants,
  fstatSync,
  openSync,
  readSync,
} from 'node:fs';
import { dirname, join } from 'node:path';
import {
  DESCRIPTOR_FILE_MODE,
  LEDGER_DESCRIPTOR_VERSION,
  LEDGER_DISABLED_MARKER_FILE_NAME,
  LEDGER_DISABLED_MARKER_VERSION,
} from '../../shared/agentLedger/wire';

/** Largest descriptor or marker the proxy reads. */
export const MAX_LEDGER_FILE_BYTES = 4 * 1024;

const KEY_HEX = /^[0-9a-fA-F]{64}$/;

/** A descriptor that passed every check. */
export interface ReadLedgerDescriptor {
  endpoint: string;
  key: Buffer;
}

/** Why a descriptor was not used (diagnostics only, never logged with data). */
export type DescriptorRefusal =
  | 'unsupported_platform'
  | 'no_descriptor_argument'
  | 'unreadable'
  | 'not_regular_file'
  | 'wrong_owner'
  | 'wrong_mode'
  | 'too_large'
  | 'invalid_json'
  | 'invalid_shape';

export type DescriptorOutcome =
  | { ok: true; descriptor: ReadLedgerDescriptor }
  | { ok: false; reason: DescriptorRefusal };

/** Seams for tests: platform, the uid files must belong to, `process.kill`. */
export interface LedgerFileDeps {
  platform?: NodeJS.Platform;
  /** Defaults to `process.getuid()`. */
  uid?: number;
  /** Defaults to `process.kill`. */
  kill?: (pid: number, signal: 0) => void;
}

type PrivateFileOutcome =
  { ok: true; text: string } | { ok: false; reason: DescriptorRefusal };

function currentUid(deps: LedgerFileDeps): number | null {
  if (deps.uid !== undefined) return deps.uid;
  return typeof process.getuid === 'function' ? process.getuid() : null;
}

/** Opens without following a symlink, checks the open file, reads it. */
function readPrivateFile(
  path: string,
  deps: LedgerFileDeps
): PrivateFileOutcome {
  let fd: number;
  try {
    // O_NONBLOCK: opening a FIFO planted at the path must not block the
    // proxy before the isFile() check refuses it.
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- the path is the proxy's own launch argument
    fd = openSync(
      path,
      fsConstants.O_RDONLY | fsConstants.O_NOFOLLOW | fsConstants.O_NONBLOCK
    );
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    return {
      ok: false,
      reason: code === 'ELOOP' ? 'not_regular_file' : 'unreadable',
    };
  }
  try {
    const stats = fstatSync(fd);
    if (!stats.isFile()) return { ok: false, reason: 'not_regular_file' };
    const uid = currentUid(deps);
    if (uid === null || stats.uid !== uid) {
      return { ok: false, reason: 'wrong_owner' };
    }
    if ((stats.mode & 0o777) !== DESCRIPTOR_FILE_MODE) {
      return { ok: false, reason: 'wrong_mode' };
    }
    if (stats.size > MAX_LEDGER_FILE_BYTES) {
      return { ok: false, reason: 'too_large' };
    }
    // Read one byte past the cap so a file that grew after fstat is caught.
    const buffer = Buffer.alloc(MAX_LEDGER_FILE_BYTES + 1);
    let length = 0;
    while (length < buffer.length) {
      const read = readSync(fd, buffer, length, buffer.length - length, null);
      if (read === 0) break;
      length += read;
    }
    if (length > MAX_LEDGER_FILE_BYTES) {
      return { ok: false, reason: 'too_large' };
    }
    return { ok: true, text: buffer.subarray(0, length).toString('utf8') };
  } catch {
    return { ok: false, reason: 'unreadable' };
  } finally {
    closeSync(fd);
  }
}

function parseObject(text: string): Record<string, unknown> | null {
  try {
    const parsed: unknown = JSON.parse(text);
    return typeof parsed === 'object' &&
      parsed !== null &&
      !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

/**
 * Reads and validates the descriptor: `{version: 1, endpoint, key}` with a
 * non-empty `endpoint` and a 64-hex-character `key`.
 */
export function readLedgerDescriptor(
  descriptorPath: string | null,
  deps: LedgerFileDeps = {}
): DescriptorOutcome {
  if ((deps.platform ?? process.platform) === 'win32') {
    return { ok: false, reason: 'unsupported_platform' };
  }
  if (!descriptorPath) return { ok: false, reason: 'no_descriptor_argument' };
  const file = readPrivateFile(descriptorPath, deps);
  if (!file.ok) return file;
  const body = parseObject(file.text);
  if (!body) return { ok: false, reason: 'invalid_json' };
  const { version, endpoint, key } = body;
  if (
    version !== LEDGER_DESCRIPTOR_VERSION ||
    typeof endpoint !== 'string' ||
    endpoint.length === 0 ||
    typeof key !== 'string' ||
    !KEY_HEX.test(key)
  ) {
    return { ok: false, reason: 'invalid_shape' };
  }
  return { ok: true, descriptor: { endpoint, key: Buffer.from(key, 'hex') } };
}

/** The marker path: beside the descriptor. */
export function disabledMarkerPathFor(descriptorPath: string): string {
  return join(dirname(descriptorPath), LEDGER_DISABLED_MARKER_FILE_NAME);
}

/**
 * True when a valid disabled marker names a live pid (D2): the app runs with
 * agent access off. `process.kill(pid, 0)` succeeding means alive; `ESRCH`
 * (dead), `EPERM` (another user's pid) or any other failure means no. A pid
 * reused by an unrelated process of the same user reads as alive, which only
 * turns one refusal (`LEDGER_NOT_RUNNING`) into another (`MCP_DISABLED`).
 */
export function isLedgerDisabled(
  descriptorPath: string | null,
  deps: LedgerFileDeps = {}
): boolean {
  if ((deps.platform ?? process.platform) === 'win32') return false;
  if (!descriptorPath) return false;
  const file = readPrivateFile(disabledMarkerPathFor(descriptorPath), deps);
  if (!file.ok) return false;
  const body = parseObject(file.text);
  if (body?.version !== LEDGER_DISABLED_MARKER_VERSION) return false;
  const { pid } = body;
  if (typeof pid !== 'number' || !Number.isSafeInteger(pid) || pid <= 0) {
    return false;
  }
  try {
    if (deps.kill) deps.kill(pid, 0);
    else process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}
