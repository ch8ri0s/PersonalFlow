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

import {
  getVectorExtensionCandidates,
  loadVectorExtension,
} from '../../../../src/main/db/helpers/vector-extension-loader';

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

  it('does not look in <resourcesPath>/node_modules (no packaged layout puts it there)', () => {
    mockExistsSync.mockReturnValue(false);

    loadVectorExtension(makeDb());

    const paths = mockExistsSync.mock.calls.map((c: any[]) => c[0] as string);
    for (const p of paths) {
      expect(p).not.toMatch(/Resources[\\/]node_modules/);
    }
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

// ─────────────────────────────────────────────────────────────────────────────
// Packaged layout. electron-builder keeps vec0.<ext> listed in app.asar but
// writes the real file to Resources/app.asar.unpacked/ — a shared library
// inside app.asar cannot be dlopen()ed. A packaged app launched from Finder
// runs with cwd "/", so the cwd candidate never matches there.

const PACKAGED_RESOURCES = path.join(
  path.sep,
  'Applications',
  'PersonalFLOW.app',
  'Contents',
  'Resources'
);

describe('getVectorExtensionCandidates', () => {
  it('puts the app.asar.unpacked library first in a packaged app', () => {
    const candidates = getVectorExtensionCandidates({
      platform: 'darwin',
      arch: 'arm64',
      cwd: path.sep,
      resources_path: PACKAGED_RESOURCES,
    });

    expect(candidates[0]).toBe(
      path.join(
        PACKAGED_RESOURCES,
        'app.asar.unpacked',
        'node_modules',
        'sqlite-vec-darwin-arm64',
        'vec0.dylib'
      )
    );
  });

  it('never points inside app.asar itself', () => {
    const candidates = getVectorExtensionCandidates({
      platform: 'darwin',
      arch: 'arm64',
      cwd: path.sep,
      resources_path: PACKAGED_RESOURCES,
    });

    for (const candidate of candidates) {
      expect(candidate.split(path.sep)).not.toContain('app.asar');
    }
  });

  it('keeps the cwd node_modules candidate for development', () => {
    const cwd = path.join(path.sep, 'repo');
    const candidates = getVectorExtensionCandidates({
      platform: 'darwin',
      arch: 'arm64',
      cwd,
      resources_path: undefined,
    });

    expect(candidates).toEqual([
      path.join(cwd, 'node_modules', 'sqlite-vec-darwin-arm64', 'vec0.dylib'),
    ]);
  });

  it('uses the sqlite-vec-windows-<arch> package name on win32', () => {
    const candidates = getVectorExtensionCandidates({
      platform: 'win32',
      arch: 'x64',
      cwd: path.join(path.sep, 'repo'),
      resources_path: PACKAGED_RESOURCES,
    });

    expect(candidates.length).toBeGreaterThan(0);
    for (const candidate of candidates) {
      expect(candidate).toContain(
        path.join('sqlite-vec-windows-x64', 'vec0.dll')
      );
    }
  });
});

describe('loadVectorExtension — packaged app', () => {
  const originalResourcesPath = process.resourcesPath;
  const originalCwd = process.cwd;

  afterEach(() => {
    Object.defineProperty(process, 'resourcesPath', {
      value: originalResourcesPath,
      configurable: true,
      writable: true,
    });
    process.cwd = originalCwd;
  });

  it('loads the library from app.asar.unpacked when launched with cwd "/"', () => {
    setPlatform('darwin');
    Object.defineProperty(process, 'arch', {
      value: 'arm64',
      configurable: true,
    });
    Object.defineProperty(process, 'resourcesPath', {
      value: PACKAGED_RESOURCES,
      configurable: true,
      writable: true,
    });
    process.cwd = () => path.sep;
    const unpacked = path.join(
      PACKAGED_RESOURCES,
      'app.asar.unpacked',
      'node_modules',
      'sqlite-vec-darwin-arm64',
      'vec0.dylib'
    );
    // Only the file electron-builder actually writes to disk exists.
    mockExistsSync.mockImplementation((p: string) => p === unpacked);
    const db = makeDb();

    expect(loadVectorExtension(db)).toBe(true);
    expect(db.loadExtension).toHaveBeenCalledWith(unpacked);
  });
});
