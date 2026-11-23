// SPDX-License-Identifier: EUPL-1.2
// @vitest-environment node
/**
 * scripts/ensure-electron-binary.cjs runs from `postinstall` and `predev`.
 * The electron package ships without its binary; `electron-vite dev` aborts
 * with "Electron uninstall" unless `path.txt` and `dist/` exist. The script
 * detects a missing or stale binary and runs Electron's own installer.
 *
 * Every case uses a throwaway fixture under the OS temp dir with a fake
 * installer; nothing here touches the checkout's node_modules or the network.
 */
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';

type BinaryState =
  | { state: 'ready'; execPath: string }
  | { state: 'missing'; reason: string }
  | { state: 'absent' };
type EnsureResult =
  { ok: true; installed: boolean } | { ok: false; reason: string };

const require_ = createRequire(import.meta.url);
const REPO = path.resolve(__dirname, '../../..');
const SCRIPT = path.join(REPO, 'scripts', 'ensure-electron-binary.cjs');
const { electronBinaryState, ensureElectronBinary, postinstallSkipReason } =
  require_(SCRIPT) as {
    electronBinaryState: (root?: string) => BinaryState;
    ensureElectronBinary: (
      root?: string,
      install?: (root: string) => number
    ) => EnsureResult;
    postinstallSkipReason: (
      env: Record<string, string | undefined>,
      root: string
    ) => string | null;
  };

const EXEC = 'Electron.app/Contents/MacOS/Electron';
const roots: string[] = [];

afterEach(() => {
  for (const root of roots.splice(0)) {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

function electronDir(root: string): string {
  return path.join(root, 'node_modules', 'electron');
}

/** A fixture repo; `version` undefined means no electron package at all. */
function fixture(version?: string): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pf-ensure-electron-'));
  roots.push(root);
  if (version !== undefined) {
    fs.mkdirSync(electronDir(root), { recursive: true });
    fs.writeFileSync(
      path.join(electronDir(root), 'package.json'),
      JSON.stringify({ name: 'electron', version })
    );
  }
  return root;
}

/** Lay down what electron/install.js produces for `version`. */
function installBinary(root: string, version: string): void {
  const dir = electronDir(root);
  fs.mkdirSync(path.dirname(path.join(dir, 'dist', EXEC)), { recursive: true });
  fs.writeFileSync(path.join(dir, 'dist', EXEC), '');
  fs.writeFileSync(path.join(dir, 'dist', 'version'), version);
  fs.writeFileSync(path.join(dir, 'path.txt'), EXEC);
}

describe('electronBinaryState', () => {
  it('reports absent when the electron package is not installed', () => {
    expect(electronBinaryState(fixture())).toEqual({ state: 'absent' });
  });

  it('reports missing right after a fresh install (no path.txt)', () => {
    expect(electronBinaryState(fixture('42.0.0'))).toEqual({
      state: 'missing',
      reason: 'path.txt is missing',
    });
  });

  it('reports missing when path.txt points at a binary that is gone', () => {
    const root = fixture('42.0.0');
    installBinary(root, '42.0.0');
    fs.rmSync(path.join(electronDir(root), 'dist', EXEC));
    expect(electronBinaryState(root)).toEqual({
      state: 'missing',
      reason: `${EXEC} is missing from dist/`,
    });
  });

  it('reports missing when dist holds another Electron version', () => {
    const root = fixture('42.1.0');
    installBinary(root, 'v42.0.0');
    expect(electronBinaryState(root)).toEqual({
      state: 'missing',
      reason: 'dist holds Electron 42.0.0, package is 42.1.0',
    });
  });

  it('reports ready with the executable path when versions match', () => {
    const root = fixture('42.0.0');
    installBinary(root, '42.0.0');
    expect(electronBinaryState(root)).toEqual({
      state: 'ready',
      execPath: path.join(electronDir(root), 'dist', EXEC),
    });
  });
});

describe('ensureElectronBinary', () => {
  it('does not run the installer when the binary is already usable', () => {
    const root = fixture('42.0.0');
    installBinary(root, '42.0.0');
    const install = vi.fn(() => 0);
    expect(ensureElectronBinary(root, install)).toEqual({
      ok: true,
      installed: false,
    });
    expect(install).not.toHaveBeenCalled();
  });

  it('runs the installer when the binary is missing', () => {
    const root = fixture('42.0.0');
    const install = vi.fn((r: string) => {
      installBinary(r, '42.0.0');
      return 0;
    });
    expect(ensureElectronBinary(root, install)).toEqual({
      ok: true,
      installed: true,
    });
    expect(install).toHaveBeenCalledExactlyOnceWith(root);
  });

  it('fails when the installer exits non-zero', () => {
    const root = fixture('42.0.0');
    expect(ensureElectronBinary(root, () => 1)).toEqual({
      ok: false,
      reason: 'electron/install.js exited with 1',
    });
  });

  it('fails when the installer succeeds but leaves no usable binary', () => {
    const root = fixture('42.0.0');
    expect(ensureElectronBinary(root, () => 0)).toEqual({
      ok: false,
      reason:
        'installer ran but the binary is still not usable (path.txt is missing)',
    });
  });

  it('fails without running the installer when the package is absent', () => {
    const install = vi.fn(() => 0);
    expect(ensureElectronBinary(fixture(), install)).toEqual({
      ok: false,
      reason: 'the electron package is not installed',
    });
    expect(install).not.toHaveBeenCalled();
  });
});

describe('postinstallSkipReason', () => {
  it('runs for a normal local install', () => {
    expect(postinstallSkipReason({}, fixture('42.0.0'))).toBeNull();
  });

  it('skips when ELECTRON_SKIP_BINARY_DOWNLOAD is set', () => {
    expect(
      postinstallSkipReason(
        { ELECTRON_SKIP_BINARY_DOWNLOAD: '1' },
        fixture('42.0.0')
      )
    ).toBe('ELECTRON_SKIP_BINARY_DOWNLOAD is set');
  });

  it('skips in CI', () => {
    expect(postinstallSkipReason({ CI: 'true' }, fixture('42.0.0'))).toBe(
      'CI is set'
    );
  });

  it('skips when the electron package is not installed', () => {
    expect(postinstallSkipReason({}, fixture())).toBe(
      'the electron package is not installed'
    );
  });
});
