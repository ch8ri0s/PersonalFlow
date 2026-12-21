// SPDX-License-Identifier: EUPL-1.2
/**
 * Where the agent ledger's socket lives (Story 70.1, AD-21).
 *
 * Normally `<userData>/agent-ledger/ledger.sock`, inside a `0700` directory.
 * When that path would not fit in `sun_path` (104 bytes on macOS, 108 on
 * Linux), the socket moves to a short `0700` directory under `os.tmpdir()`
 * with an unguessable random name, so another local user on a shared `/tmp`
 * cannot pre-create it to keep agent access off. The descriptor always stays
 * under userData and records the real socket path: the proxy finds it through
 * `--descriptor`, and a crashed run's directory is found the same way.
 */
import { randomBytes } from 'node:crypto';
import { readFileSync, rmdirSync } from 'node:fs';
import { tmpdir as osTmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { agentLedgerPathsFor } from '../../../config/applicationPaths';
import { EndpointRefusedError, fitsSunPath } from '../ipcSocket/socketEndpoint';

/** File name of the ledger socket. */
export const LEDGER_SOCKET_FILE_NAME = 'ledger.sock';

/** Prefix of the tmpdir fallback directory. */
export const LEDGER_TMP_DIR_PREFIX = 'pf-ledger-';

export interface LedgerEndpointPaths {
  /** `0700` directory under userData holding the descriptor. */
  ledgerDirectory: string;
  /** Descriptor file path (always under userData). */
  descriptorPath: string;
  /** `0700` directory holding the socket (== ledgerDirectory unless fallback). */
  socketDirectory: string;
  /** Absolute socket path. */
  socketPath: string;
  /** True when the socket lives in the tmpdir fallback. */
  usesTmpdirFallback: boolean;
}

export interface ResolveLedgerEndpointOptions {
  userDataPath: string;
  platform?: NodeJS.Platform;
  tmpdir?: string;
}

/** Short, unguessable directory name: 64 random bits, new on every resolve. */
export function tmpdirFallbackName(): string {
  return `${LEDGER_TMP_DIR_PREFIX}${randomBytes(8).toString('hex')}`;
}

/** True for a directory this module could have made under `tmpdir`. */
function isFallbackDirectory(directory: string, tmpdir: string): boolean {
  return (
    dirname(directory) === tmpdir &&
    basename(directory).startsWith(LEDGER_TMP_DIR_PREFIX)
  );
}

/**
 * Removes the tmpdir fallback directory once its socket is gone. Never
 * throws; `rmdir` only succeeds on an empty directory, so a foreign file in
 * it is left alone.
 */
export function removeFallbackDirectory(
  endpoint: Pick<LedgerEndpointPaths, 'socketDirectory' | 'usesTmpdirFallback'>
): void {
  if (!endpoint.usesTmpdirFallback) return;
  try {
    rmdirSync(endpoint.socketDirectory);
  } catch {
    // Already gone, or not empty: nothing of ours to clean.
  }
}

/**
 * The fallback socket directory a previous run recorded in its descriptor,
 * or `null` when there is none (no descriptor, unreadable, or an endpoint
 * that is not a ledger fallback directory under `tmpdir`).
 */
export function recordedFallbackDirectory(
  descriptorPath: string,
  tmpdir: string = osTmpdir()
): string | null {
  try {
    const recorded = JSON.parse(readFileSync(descriptorPath, 'utf8')) as {
      endpoint?: unknown;
    };
    if (typeof recorded.endpoint !== 'string') return null;
    const directory = dirname(recorded.endpoint);
    return isFallbackDirectory(directory, tmpdir) ? directory : null;
  } catch {
    return null;
  }
}

/**
 * Resolves the ledger's paths. Throws {@link EndpointRefusedError} when even
 * the tmpdir fallback does not fit in `sun_path`.
 */
export function resolveLedgerEndpoint(
  options: ResolveLedgerEndpointOptions
): LedgerEndpointPaths {
  const platform = options.platform ?? process.platform;
  const { directory, descriptorPath } = agentLedgerPathsFor(
    options.userDataPath
  );
  const primary = join(directory, LEDGER_SOCKET_FILE_NAME);
  if (fitsSunPath(primary, platform)) {
    return {
      ledgerDirectory: directory,
      descriptorPath,
      socketDirectory: directory,
      socketPath: primary,
      usesTmpdirFallback: false,
    };
  }

  const socketDirectory = join(
    options.tmpdir ?? osTmpdir(),
    tmpdirFallbackName()
  );
  const socketPath = join(socketDirectory, LEDGER_SOCKET_FILE_NAME);
  if (!fitsSunPath(socketPath, platform)) {
    throw new EndpointRefusedError(
      'The agent socket path is too long for this system, even under the temporary directory',
      'path_too_long'
    );
  }
  return {
    ledgerDirectory: directory,
    descriptorPath,
    socketDirectory,
    socketPath,
    usesTmpdirFallback: true,
  };
}
