// SPDX-License-Identifier: EUPL-1.2
/**
 * Tests for the SQLite vector extension loader.
 * Uses vi.mock for fs and process.platform overrides for cross-platform paths.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import path from 'path';

// ── Hoist shared fn so vi.mock factory can reference it ───────────────────────
const { mockExistsSync } = vi.hoisted(() => ({
  mockExistsSync: vi.fn(),
}));

// ── fs mock ───────────────────────────────────────────────────────────────────
// Source uses: import fs from 'fs'; then fs.existsSync(...)
vi.mock('fs', () => ({
  default: { existsSync: mockExistsSync },
  existsSync: mockExistsSync,
}));

// ── logger mock ───────────────────────────────────────────────────────────────
vi.mock('../../../../src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

import { loadVectorExtension } from '../../../../src/main/db/helpers/vector-extension-loader';

// Helper: build a mock BetterSqlite3.Database
function makeDb(loadExtensionImpl?: () => void) {
  return {
    loadExtension: vi.fn(loadExtensionImpl ?? (() => undefined)),
  } as any;
}

// Helper: override process.platform temporarily
function setPlatform(platform: NodeJS.Platform) {
  Object.defineProperty(process, 'platform', {
    value: platform,
    configurable: true,
  });
}

const originalPlatform = process.platform;
const originalArch = process.arch;

afterEach(() => {
  setPlatform(originalPlatform as NodeJS.Platform);
  Object.defineProperty(process, 'arch', {
    value: originalArch,
    configurable: true,
  });
  vi.clearAllMocks();
});

// ─────────────────────────────────────────────────────────────────────────────

describe('loadVectorExtension — platform suffix selection', () => {
  it('uses .dylib on darwin', () => {
    setPlatform('darwin');
    mockExistsSync.mockReturnValue(false);

    loadVectorExtension(makeDb());

    const calls = mockExistsSync.mock.calls.map((c: any[]) => c[0] as string);
    expect(calls.length).toBeGreaterThan(0);
    expect(calls.every((p) => p.endsWith('.dylib'))).toBe(true);
  });

  it('uses .dll on win32', () => {
    setPlatform('win32');
    mockExistsSync.mockReturnValue(false);

    loadVectorExtension(makeDb());

    const calls = mockExistsSync.mock.calls.map((c: any[]) => c[0] as string);
    expect(calls.length).toBeGreaterThan(0);
    expect(calls.every((p) => p.endsWith('.dll'))).toBe(true);
  });

  it('uses .so on linux', () => {
    setPlatform('linux');
    mockExistsSync.mockReturnValue(false);

    loadVectorExtension(makeDb());

    const calls = mockExistsSync.mock.calls.map((c: any[]) => c[0] as string);
    expect(calls.length).toBeGreaterThan(0);
    expect(calls.every((p) => p.endsWith('.so'))).toBe(true);
  });
});

// ─────────────────────────────────────────────────────────────────────────────

describe('loadVectorExtension — path resolution', () => {
  beforeEach(() => {
    setPlatform('darwin');
  });

  it('loads dev path when it exists and returns true', () => {
    const devPath = path.join(
      process.cwd(),
      'node_modules',
      `sqlite-vec-darwin-${process.arch}`,
      'vec0.dylib'
    );

    mockExistsSync.mockImplementation((p: string) => p === devPath);

    const db = makeDb();
    const result = loadVectorExtension(db);

    expect(result).toBe(true);
    expect(db.loadExtension).toHaveBeenCalledTimes(1);
    expect(db.loadExtension).toHaveBeenCalledWith(devPath);
  });

  it('loads prod path when dev path is absent and returns true', () => {
    const devPath = path.join(
      process.cwd(),
      'node_modules',
      `sqlite-vec-darwin-${process.arch}`,
      'vec0.dylib'
    );

    // dev path → false; everything else (prod path) → true
    mockExistsSync.mockImplementation((p: string) => p !== devPath);

    const db = makeDb();
    const result = loadVectorExtension(db);

    expect(result).toBe(true);
    expect(db.loadExtension).toHaveBeenCalledTimes(1);

    const loadedPath: string = db.loadExtension.mock.calls[0][0];
    expect(loadedPath).toContain('vec0.dylib');
    expect(loadedPath).not.toBe(devPath);
  });

  it('returns false when neither dev nor prod path exists', () => {
    mockExistsSync.mockReturnValue(false);
    const db = makeDb();

    const result = loadVectorExtension(db);

    expect(result).toBe(false);
    expect(db.loadExtension).not.toHaveBeenCalled();
  });

  it('returns false (not throw) when loadExtension throws', () => {
    mockExistsSync.mockReturnValue(true);
    const db = makeDb(() => {
      throw new Error('loadExtension boom');
    });

    let result: boolean | undefined;
    expect(() => {
      result = loadVectorExtension(db);
    }).not.toThrow();
    expect(result).toBe(false);
  });
});

// ─────────────────────────────────────────────────────────────────────────────

describe('loadVectorExtension — package name construction', () => {
  it('includes platform and arch in the package directory name', () => {
    setPlatform('linux');
    Object.defineProperty(process, 'arch', {
      value: 'x64',
      configurable: true,
    });
    mockExistsSync.mockReturnValue(false);

    loadVectorExtension(makeDb());

    const paths = mockExistsSync.mock.calls.map((c: any[]) => c[0] as string);
    expect(paths.length).toBeGreaterThan(0);
    expect(paths.some((p) => p.includes('sqlite-vec-linux-x64'))).toBe(true);
  });
});
