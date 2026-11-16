// SPDX-License-Identifier: EUPL-1.2
/**
 * Where the agent ledger's socket lives (Story 70.1, AD-21).
 *
 * Normally `<userData>/agent-ledger/ledger.sock`, inside a `0700` directory.
 * When that path would not fit in `sun_path` (104 bytes on macOS, 108 on
 * Linux), the socket moves to a short `0700` directory under `os.tmpdir()`
 * named by a hash of userData, so two profiles never share it. The descriptor
 * always stays under userData: the proxy finds it through `--descriptor`.
 */
import { createHash } from 'node:crypto';
import { tmpdir as osTmpdir } from 'node:os';
import { join } from 'node:path';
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

/** Short, stable directory name for a userData path. */
export function tmpdirFallbackName(userDataPath: string): string {
  const digest = createHash('sha256').update(userDataPath).digest('hex');
  return `${LEDGER_TMP_DIR_PREFIX}${digest.slice(0, 16)}`;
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
    tmpdirFallbackName(options.userDataPath)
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
