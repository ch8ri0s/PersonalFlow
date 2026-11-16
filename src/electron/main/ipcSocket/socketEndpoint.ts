// SPDX-License-Identifier: EUPL-1.2
/**
 * Unix-socket endpoint mechanics shared by every local socket Electron main
 * opens (the macOS extension bridge, Epic 64, and the agent ledger, Story
 * 70.1): private directory preparation, the `sun_path` limit, and the
 * probe-then-unlink rule for a socket file left by an earlier run.
 *
 * No TCP anywhere: every function here takes a filesystem path.
 */
import { connect } from 'node:net';
import { existsSync, lstatSync, mkdirSync, unlinkSync } from 'node:fs';

/** Mode of a directory that holds a private socket or descriptor. */
export const PRIVATE_DIRECTORY_MODE = 0o700;

/** Mode a private socket file is set to right after bind. */
export const PRIVATE_SOCKET_MODE = 0o600;

/** How long the stale-socket probe waits for `connect()` to settle. */
const PROBE_TIMEOUT_MS = 1000;

/**
 * The endpoint cannot be served safely. Callers refuse to listen and show a
 * notice; they never fall back to a weaker endpoint.
 */
export class EndpointRefusedError extends Error {
  constructor(
    message: string,
    readonly reason: EndpointRefusalReason
  ) {
    super(message);
    this.name = 'EndpointRefusedError';
  }
}

export type EndpointRefusalReason =
  | 'directory_not_private'
  | 'directory_wrong_owner'
  | 'directory_not_a_directory'
  | 'path_not_a_socket'
  | 'socket_in_use'
  | 'socket_probe_failed'
  | 'path_too_long';

/**
 * Byte capacity of `sockaddr_un.sun_path`, including its NUL terminator:
 * 104 on macOS (and the BSDs), 108 on Linux.
 */
export function sunPathLimit(
  platform: NodeJS.Platform = process.platform
): number {
  return platform === 'linux' ? 108 : 104;
}

/** True when `socketPath` plus its NUL terminator fits in `sun_path`. */
export function fitsSunPath(
  socketPath: string,
  platform: NodeJS.Platform = process.platform
): boolean {
  return Buffer.byteLength(socketPath, 'utf8') + 1 <= sunPathLimit(platform);
}

/** The effective uid of this process, or null where uids do not exist. */
export function currentUid(): number | null {
  return typeof process.getuid === 'function' ? process.getuid() : null;
}

export interface EnsurePrivateDirectoryOptions {
  /** Uid the directory must belong to; defaults to this process's uid. */
  expectedUid?: number | null;
}

/**
 * Makes sure `directory` exists, is a real directory (not a symlink), belongs
 * to the current user and has mode `0700`. A missing directory is created
 * with mode `0700` (never chmod-ed afterwards); an existing one is checked
 * every time, and a wrong owner or mode is refused, not repaired.
 */
export function ensurePrivateDirectory(
  directory: string,
  options: EnsurePrivateDirectoryOptions = {}
): void {
  if (!existsSync(directory)) {
    // Parents get the same mode; umask can only clear bits, never add any.
    mkdirSync(directory, { recursive: true, mode: PRIVATE_DIRECTORY_MODE });
  }
  assertPrivateDirectory(directory, options);
}

/** Owner and mode check for an existing private directory. */
export function assertPrivateDirectory(
  directory: string,
  options: EnsurePrivateDirectoryOptions = {}
): void {
  const stats = lstatSync(directory);
  if (!stats.isDirectory()) {
    throw new EndpointRefusedError(
      `${directory} is not a directory`,
      'directory_not_a_directory'
    );
  }
  const expectedUid =
    options.expectedUid === undefined ? currentUid() : options.expectedUid;
  if (expectedUid !== null && stats.uid !== expectedUid) {
    throw new EndpointRefusedError(
      `${directory} belongs to another user`,
      'directory_wrong_owner'
    );
  }
  const mode = stats.mode & 0o777;
  if (mode !== PRIVATE_DIRECTORY_MODE) {
    throw new EndpointRefusedError(
      `${directory} has mode ${mode.toString(8)}, expected 700`,
      'directory_not_private'
    );
  }
}

/** Outcome of {@link clearStaleSocket}. */
export type StaleSocketOutcome = 'absent' | 'cleared';

/**
 * Probe-then-unlink. A socket file left at `socketPath` is removed only when
 * `connect()` to it fails with `ECONNREFUSED` (nobody is listening). A socket
 * that accepts the connection belongs to a live process and is never
 * unlinked; any other probe failure is refused too, because it proves
 * nothing about the socket's owner.
 */
export async function clearStaleSocket(
  socketPath: string
): Promise<StaleSocketOutcome> {
  if (!existsSync(socketPath)) return 'absent';
  if (!lstatSync(socketPath).isSocket()) {
    throw new EndpointRefusedError(
      `${socketPath} exists and is not a socket`,
      'path_not_a_socket'
    );
  }

  const probe = await probeSocket(socketPath);
  if (probe === 'live') {
    throw new EndpointRefusedError(
      `${socketPath} is in use by another process`,
      'socket_in_use'
    );
  }
  if (probe === 'ENOENT') return 'absent';
  if (probe !== 'ECONNREFUSED') {
    throw new EndpointRefusedError(
      `Could not probe ${socketPath} (${probe})`,
      'socket_probe_failed'
    );
  }

  unlinkSync(socketPath);
  return 'cleared';
}

/** `'live'` when something accepts a connection, else the error code. */
function probeSocket(socketPath: string): Promise<string> {
  return new Promise((resolve) => {
    const socket = connect(socketPath);
    const settle = (outcome: string): void => {
      clearTimeout(timer);
      socket.removeAllListeners();
      socket.on('error', () => undefined);
      socket.destroy();
      resolve(outcome);
    };
    const timer = setTimeout(() => settle('ETIMEDOUT'), PROBE_TIMEOUT_MS);
    socket.once('connect', () => settle('live'));
    socket.once('error', (error: NodeJS.ErrnoException) =>
      settle(error.code ?? 'UNKNOWN')
    );
  });
}

/** Removes `socketPath` if it is still a socket file. Never throws. */
export function unlinkSocketFile(socketPath: string): boolean {
  try {
    if (!existsSync(socketPath)) return false;
    if (!lstatSync(socketPath).isSocket()) return false;
    unlinkSync(socketPath);
    return true;
  } catch {
    return false;
  }
}
