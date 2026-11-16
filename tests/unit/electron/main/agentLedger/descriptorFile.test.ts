// SPDX-License-Identifier: EUPL-1.2
/**
 * Ledger descriptor writes — Story 70.1: a failed write never leaves the
 * temp file (which may already hold key bytes) behind.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const failures = vi.hoisted(() => ({ writeSync: false, fchmodSync: false }));

vi.mock('fs', async (importOriginal) => {
  const actual = await importOriginal<typeof import('fs')>();
  return {
    ...actual,
    writeSync: (...args: Parameters<typeof actual.writeSync>) => {
      if (failures.writeSync) throw new Error('ENOSPC: disk full');
      return actual.writeSync(...args);
    },
    fchmodSync: (...args: Parameters<typeof actual.fchmodSync>) => {
      if (failures.fchmodSync) throw new Error('EPERM');
      return actual.fchmodSync(...args);
    },
  };
});

import { mkdtempSync, readdirSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  generateLedgerKey,
  readDescriptor,
  writeDescriptor,
} from '../../../../../src/electron/main/agentLedger/descriptorFile';

describe('writeDescriptor', () => {
  let directory: string;

  beforeEach(() => {
    directory = mkdtempSync(join(tmpdir(), 'pf-desc-'));
    failures.writeSync = false;
    failures.fchmodSync = false;
  });

  afterEach(() => {
    rmSync(directory, { recursive: true, force: true });
  });

  it('writes a 0600 descriptor and leaves no temp file', () => {
    const path = join(directory, 'descriptor.json');
    writeDescriptor(path, { endpoint: '/s.sock', key: generateLedgerKey() });

    expect(readDescriptor(path).endpoint).toBe('/s.sock');
    expect(statSync(path).mode & 0o777).toBe(0o600);
    expect(readdirSync(directory)).toEqual(['descriptor.json']);
  });

  it.each(['writeSync', 'fchmodSync'] as const)(
    'removes the temp file and rethrows when %s fails',
    (step) => {
      failures[step] = true;
      const path = join(directory, 'descriptor.json');

      expect(() =>
        writeDescriptor(path, { endpoint: '/s.sock', key: generateLedgerKey() })
      ).toThrow();
      expect(readdirSync(directory)).toEqual([]);
    }
  );

  it('removes the temp file when the rename fails', () => {
    // Renaming a file onto an existing directory fails.
    const path = join(directory, 'taken');
    mkdtempSync(`${path}`);
    const target = readdirSync(directory)[0];

    expect(() =>
      writeDescriptor(join(directory, target), {
        endpoint: '/s.sock',
        key: generateLedgerKey(),
      })
    ).toThrow();
    expect(readdirSync(directory)).toEqual([target]);
  });
});
