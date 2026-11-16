// SPDX-License-Identifier: EUPL-1.2
// @vitest-environment node
/**
 * When getSqliteModule() cannot load the SQLite driver, its error must point
 * at a command that exists (the per-ABI rebuild scripts are gone).
 */
import Module from 'node:module';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { getSqliteModule } from '../../../src/database/sqliteLoader';

const realLoad = (
  Module as unknown as { _load: (...args: unknown[]) => unknown }
)._load;

afterEach(() => {
  (Module as unknown as { _load: unknown })._load = realLoad;
  vi.restoreAllMocks();
});

describe('getSqliteModule', () => {
  it('names a reinstall command when the driver fails to load', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    (Module as unknown as { _load: unknown })._load = function (
      this: unknown,
      request: string,
      ...rest: unknown[]
    ) {
      if (
        request === 'better-sqlite3' ||
        request === 'better-sqlite3-multiple-ciphers'
      ) {
        throw new Error('simulated missing binding');
      }
      return realLoad.call(this, request, ...rest);
    };

    expect(() => getSqliteModule()).toThrow(
      /^Failed to load better-sqlite3(-multiple-ciphers)?\. Reinstall dependencies: npm ci$/
    );
  });
});
