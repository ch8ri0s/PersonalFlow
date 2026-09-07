// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {
  acquireElectronWriterLock,
  holdsWriterLock,
  readWriterLock,
  releaseWriterLock,
  tryAcquireMcpWriterLock,
  writerLockPath,
} from '../../../src/database/dbWriterLock';

describe('dbWriterLock', () => {
  let dbPath: string;

  beforeEach(() => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pf-writer-lock-'));
    dbPath = path.join(dir, 'database.db');
    fs.writeFileSync(dbPath, '');
  });

  afterEach(() => {
    const dir = path.dirname(dbPath);
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('electron acquires an empty lock', () => {
    acquireElectronWriterLock(dbPath, { pid: 111, now: () => 't0' });
    expect(readWriterLock(dbPath)).toEqual({
      pid: 111,
      holder: 'electron',
      started_at: 't0',
    });
    expect(
      holdsWriterLock(dbPath, 'electron', { pid: 111, isAlive: () => true })
    ).toBe(true);
  });

  it('mcp acquires when free and refuses when electron is alive', () => {
    expect(
      tryAcquireMcpWriterLock(dbPath, {
        pid: 222,
        now: () => 't1',
        isAlive: () => false,
      })
    ).toBe(true);

    acquireElectronWriterLock(dbPath, {
      pid: 111,
      now: () => 't2',
      isAlive: () => true,
    });

    expect(
      tryAcquireMcpWriterLock(dbPath, {
        pid: 333,
        now: () => 't3',
        isAlive: (pid) => pid === 111,
      })
    ).toBe(false);
    expect(readWriterLock(dbPath)?.holder).toBe('electron');
  });

  it('electron steals a live mcp lock', () => {
    tryAcquireMcpWriterLock(dbPath, {
      pid: 222,
      now: () => 't1',
      isAlive: () => true,
    });
    acquireElectronWriterLock(dbPath, { pid: 111, now: () => 't2' });
    expect(readWriterLock(dbPath)).toEqual({
      pid: 111,
      holder: 'electron',
      started_at: 't2',
    });
  });

  it('mcp steals a stale (dead-pid) lock', () => {
    acquireElectronWriterLock(dbPath, { pid: 999, now: () => 'old' });
    expect(
      tryAcquireMcpWriterLock(dbPath, {
        pid: 222,
        now: () => 'new',
        isAlive: () => false,
      })
    ).toBe(true);
    expect(readWriterLock(dbPath)?.pid).toBe(222);
  });

  it('release only unlinks when pid+holder still own the file', () => {
    acquireElectronWriterLock(dbPath, { pid: 111, now: () => 't0' });
    releaseWriterLock(dbPath, 'mcp', { pid: 111 });
    expect(fs.existsSync(writerLockPath(dbPath))).toBe(true);

    releaseWriterLock(dbPath, 'electron', { pid: 111 });
    expect(fs.existsSync(writerLockPath(dbPath))).toBe(false);
  });

  it('treats corrupt lock files as absent', () => {
    fs.writeFileSync(writerLockPath(dbPath), 'not-json');
    expect(readWriterLock(dbPath)).toBeNull();
    expect(
      tryAcquireMcpWriterLock(dbPath, {
        pid: 222,
        now: () => 't',
        isAlive: () => true,
      })
    ).toBe(true);
  });
});
