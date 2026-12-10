// SPDX-License-Identifier: EUPL-1.2
/**
 * Guarded file I/O for the host-config writer (Story 92.3, AD-30).
 *
 * Every write to an assistant's files goes through here:
 * - {@link readGuardedFile} refuses a symlink (`lstat`, never followed) and a
 *   file without any write bit, and reports a missing file as such.
 * - {@link writeFileAtomically} optionally backs the original up as
 *   `<file>.personalflow-backup-<UTC stamp>` (newest 3 kept, only that
 *   pattern pruned), writes a temp file in the same directory with the
 *   original's mode (0600 when new), then renames it over the target.
 *
 * Only the leaf file is checked for a symlink: the parent directories are the
 * user's own layout (on macOS `/var` itself is a symlink), so following them
 * is fine. The file system is injected so tests run on `mkdtemp` folders and
 * can simulate a concurrent rewrite through {@link HostConfigFs.afterRename}.
 */
import * as nodeFs from 'node:fs/promises';
import type { Stats } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { basename, dirname, join } from 'node:path';

/** Why a file step refused or failed. Codes only: the renderer words them. */
export type ConfigFileFailureCode =
  | 'CONFIG_SYMLINK'
  | 'CONFIG_READ_ONLY'
  | 'WRITE_FAILED'
  /** The file changed between our read and our rename: nothing written. */
  | 'ENTRY_LOST_RESTART';

/** The file system the writer uses. Tests inject a recording wrapper. */
export interface HostConfigFs {
  lstat(path: string): Promise<Stats>;
  readFile(path: string): Promise<Buffer>;
  /** Writes with flag `wx`: the temp file must not exist yet. */
  writeFileExclusive(path: string, data: Buffer, mode: number): Promise<void>;
  chmod(path: string, mode: number): Promise<void>;
  rename(from: string, to: string): Promise<void>;
  mkdir(path: string): Promise<void>;
  readdir(path: string): Promise<string[]>;
  unlink(path: string): Promise<void>;
  /** Removes an empty folder (never recursive, Story 92.8). */
  rmdir(path: string): Promise<void>;
  /** Test hook: runs right before the rename, after the temp file is written. */
  beforeRename?(path: string): Promise<void>;
  /** Test hook: runs right after the rename, before the re-read. */
  afterRename?(path: string): Promise<void>;
}

export const nodeHostConfigFs: HostConfigFs = {
  lstat: (path) => nodeFs.lstat(path),
  readFile: (path) => nodeFs.readFile(path),
  // Flushed to disk before the rename, so a crash never leaves a short file.
  writeFileExclusive: async (path, data, mode) => {
    const handle = await nodeFs.open(path, 'wx', mode);
    try {
      await handle.writeFile(data);
      await handle.sync();
    } finally {
      await handle.close();
    }
  },
  chmod: (path, mode) => nodeFs.chmod(path, mode),
  rename: (from, to) => nodeFs.rename(from, to),
  mkdir: async (path) => {
    await nodeFs.mkdir(path, { recursive: true });
  },
  readdir: (path) => nodeFs.readdir(path),
  unlink: (path) => nodeFs.unlink(path),
  rmdir: (path) => nodeFs.rmdir(path),
};

/** Mode of a file the writer creates. Codex's config can hold tokens. */
export const NEW_FILE_MODE = 0o600;

/** How many `<file>.personalflow-backup-*` copies are kept. */
export const BACKUP_KEEP = 3;

const BACKUP_INFIX = '.personalflow-backup-';
/** `YYYYMMDDTHHMMSSmmmZ`: fixed width, so names sort by time. */
const STAMP_PATTERN = String.raw`\d{8}T\d{9}Z`;

export function errorCode(error: unknown): string | undefined {
  return typeof error === 'object' && error !== null && 'code' in error
    ? String((error as { code: unknown }).code)
    : undefined;
}

export function isPermissionError(error: unknown): boolean {
  const code = errorCode(error);
  return code === 'EACCES' || code === 'EPERM' || code === 'EROFS';
}

export type GuardedRead =
  | { kind: 'missing' }
  | { kind: 'present'; bytes: Buffer; mode: number }
  | { kind: 'refused'; code: ConfigFileFailureCode };

/**
 * Read a file the writer may replace. A symlink, a file with no write bit,
 * an unreadable file or a non-file is refused; nothing is followed.
 */
export async function readGuardedFile(
  path: string,
  fs: HostConfigFs
): Promise<GuardedRead> {
  let stats: Stats;
  try {
    stats = await fs.lstat(path);
  } catch (error) {
    if (errorCode(error) === 'ENOENT') return { kind: 'missing' };
    return {
      kind: 'refused',
      code: isPermissionError(error) ? 'CONFIG_READ_ONLY' : 'WRITE_FAILED',
    };
  }
  if (stats.isSymbolicLink())
    return { kind: 'refused', code: 'CONFIG_SYMLINK' };
  if (!stats.isFile()) return { kind: 'refused', code: 'WRITE_FAILED' };
  const mode = stats.mode & 0o7777;
  if ((mode & 0o222) === 0) {
    return { kind: 'refused', code: 'CONFIG_READ_ONLY' };
  }
  try {
    return { kind: 'present', bytes: await fs.readFile(path), mode };
  } catch (error) {
    return {
      kind: 'refused',
      code: isPermissionError(error) ? 'CONFIG_READ_ONLY' : 'WRITE_FAILED',
    };
  }
}

/** UTC stamp for a backup name, e.g. `20261208T170501123Z`. */
export function backupStamp(now: Date): string {
  return now.toISOString().replaceAll(/[-:.]/g, '');
}

function backupPattern(fileName: string): RegExp {
  const escaped = fileName.replaceAll(/[.*+?^${}()|[\]\\]/g, String.raw`\$&`);
  const infix = BACKUP_INFIX.replaceAll('.', String.raw`\.`);
  return new RegExp(`^${escaped}${infix}${STAMP_PATTERN}$`);
}

/** Delete all but the newest {@link BACKUP_KEEP} backups of `path`. */
async function pruneBackups(path: string, fs: HostConfigFs): Promise<void> {
  const dir = dirname(path);
  const pattern = backupPattern(basename(path));
  const backups = (await fs.readdir(dir))
    .filter((name) => pattern.test(name))
    .sort((a, b) => (a < b ? 1 : -1));
  await Promise.all(
    backups.slice(BACKUP_KEEP).map((stale) => fs.unlink(join(dir, stale)))
  );
}

export interface AtomicWriteInput {
  path: string;
  bytes: Buffer;
  /** The file as read, or `null` when it is new. */
  original: { bytes: Buffer; mode: number } | null;
  /** Back the original up first (config files yes, skill files no). */
  backup: boolean;
  now: Date;
}

export type AtomicWriteResult =
  | { ok: true; backup_path: string | null }
  | { ok: false; code: ConfigFileFailureCode };

/** Marks a file that changed between our read and our rename. */
class ConcurrentChangeError extends Error {}

/** Is the target still exactly what we read (or still missing)? */
async function targetUnchanged(
  input: AtomicWriteInput,
  fs: HostConfigFs
): Promise<boolean> {
  try {
    const current = await fs.readFile(input.path);
    return input.original !== null && current.equals(input.original.bytes);
  } catch (error) {
    return input.original === null && errorCode(error) === 'ENOENT';
  }
}

async function writeTempThenRename(
  input: AtomicWriteInput,
  mode: number,
  fs: HostConfigFs
): Promise<void> {
  const temp = join(
    dirname(input.path),
    `.${basename(input.path)}.personalflow-tmp-${randomBytes(6).toString('hex')}`
  );
  try {
    await fs.writeFileExclusive(temp, input.bytes, mode);
    // The mode passed at creation is reduced by the umask: set it exactly.
    await fs.chmod(temp, mode);
    await fs.beforeRename?.(input.path);
    // An assistant (or the user) that saved the file since our read would
    // lose its change to our rename: give up instead.
    if (!(await targetUnchanged(input, fs))) throw new ConcurrentChangeError();
    await fs.rename(temp, input.path);
  } catch (error) {
    await fs.unlink(temp).catch(() => undefined);
    throw error;
  }
}

/**
 * Back up (optionally), write a same-directory temp file with the original's
 * mode, and rename it over `path`. Missing folders are created. A permission
 * error anywhere is `CONFIG_READ_ONLY`; the original stays untouched.
 */
export async function writeFileAtomically(
  input: AtomicWriteInput,
  fs: HostConfigFs
): Promise<AtomicWriteResult> {
  const mode = input.original?.mode ?? NEW_FILE_MODE;
  try {
    await fs.mkdir(dirname(input.path));
    let backupPath: string | null = null;
    if (input.backup && input.original) {
      backupPath = `${input.path}${BACKUP_INFIX}${backupStamp(input.now)}`;
      await fs.unlink(backupPath).catch(() => undefined);
      await fs.writeFileExclusive(backupPath, input.original.bytes, mode);
      await fs.chmod(backupPath, mode);
      await pruneBackups(input.path, fs);
    }
    await writeTempThenRename(input, mode, fs);
    return { ok: true, backup_path: backupPath };
  } catch (error) {
    if (error instanceof ConcurrentChangeError) {
      return { ok: false, code: 'ENTRY_LOST_RESTART' };
    }
    return {
      ok: false,
      code: isPermissionError(error) ? 'CONFIG_READ_ONLY' : 'WRITE_FAILED',
    };
  }
}
