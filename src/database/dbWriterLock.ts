// SPDX-License-Identifier: EUPL-1.2
/**
 * App-level single-writer lock for the encrypted SQLite file (AD-2).
 *
 * SQLite WAL permits multiple connections; PersonalFLOW does not. Electron
 * main is the writer while the app runs. MCP may write only when no live
 * Electron (or other MCP) holder exists. Crash recovery: a lock whose PID
 * is dead is treated as free.
 */

import fs from 'node:fs';

export type WriterHolder = 'electron' | 'mcp';

export interface WriterLockRecord {
  pid: number;
  holder: WriterHolder;
  started_at: string;
}

export interface WriterLockDeps {
  pid?: number;
  now?: () => string;
  isAlive?: (pid: number) => boolean;
}

export function writerLockPath(dbPath: string): string {
  return `${dbPath}.writer.lock`;
}

export function isPidAlive(pid: number): boolean {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

function resolveDeps(deps?: WriterLockDeps): Required<WriterLockDeps> {
  return {
    pid: deps?.pid ?? process.pid,
    now: deps?.now ?? (() => new Date().toISOString()),
    isAlive: deps?.isAlive ?? isPidAlive,
  };
}

export function readWriterLock(dbPath: string): WriterLockRecord | null {
  const lockPath = writerLockPath(dbPath);
  try {
    const raw = fs.readFileSync(lockPath, 'utf8');
    const parsed = JSON.parse(raw) as Partial<WriterLockRecord>;
    if (
      typeof parsed.pid !== 'number' ||
      (parsed.holder !== 'electron' && parsed.holder !== 'mcp') ||
      typeof parsed.started_at !== 'string'
    ) {
      return null;
    }
    return {
      pid: parsed.pid,
      holder: parsed.holder,
      started_at: parsed.started_at,
    };
  } catch {
    return null;
  }
}

function writeLock(dbPath: string, record: WriterLockRecord): void {
  const lockPath = writerLockPath(dbPath);
  const tmpPath = `${lockPath}.${record.pid}.tmp`;
  const body = `${JSON.stringify(record)}\n`;
  fs.writeFileSync(tmpPath, body, 'utf8');
  fs.renameSync(tmpPath, lockPath);
}

/**
 * Electron always becomes the writer: steals a live MCP lock or a stale
 * (dead-PID) lock. The desktop app is authoritative while it runs.
 */
export function acquireElectronWriterLock(
  dbPath: string,
  deps?: WriterLockDeps
): void {
  const { pid, now } = resolveDeps(deps);
  writeLock(dbPath, {
    pid,
    holder: 'electron',
    started_at: now(),
  });
}

/**
 * MCP acquires only when the lock is free or stale, or already ours.
 * Returns false when a live Electron (or other MCP) holds the file.
 */
export function tryAcquireMcpWriterLock(
  dbPath: string,
  deps?: WriterLockDeps
): boolean {
  const { pid, now, isAlive } = resolveDeps(deps);
  const existing = readWriterLock(dbPath);

  if (existing && isAlive(existing.pid)) {
    if (existing.holder === 'mcp' && existing.pid === pid) {
      return true;
    }
    return false;
  }

  writeLock(dbPath, {
    pid,
    holder: 'mcp',
    started_at: now(),
  });
  return true;
}

/** True when the lock file names this process as the given holder. */
export function holdsWriterLock(
  dbPath: string,
  holder: WriterHolder,
  deps?: WriterLockDeps
): boolean {
  const { pid, isAlive } = resolveDeps(deps);
  const existing = readWriterLock(dbPath);
  if (!existing) return false;
  if (existing.holder !== holder || existing.pid !== pid) return false;
  return isAlive(existing.pid);
}

/**
 * Release only if we still own the lock (pid + holder). Safe no-op when
 * Electron has stolen it or the file is already gone.
 */
export function releaseWriterLock(
  dbPath: string,
  holder: WriterHolder,
  deps?: WriterLockDeps
): void {
  const { pid } = resolveDeps(deps);
  const existing = readWriterLock(dbPath);
  if (!existing) return;
  if (existing.holder !== holder || existing.pid !== pid) return;

  const lockPath = writerLockPath(dbPath);
  try {
    fs.unlinkSync(lockPath);
  } catch {
    // Already gone — fine
  }
}
