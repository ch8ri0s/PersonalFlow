// SPDX-License-Identifier: EUPL-1.2
/**
 * sqlite-vec packaging guard.
 *
 * SQLite dlopen()s vec0.<dylib|dll|so>; a library inside app.asar cannot be
 * loaded. Every packaged build up to v2.0.4 shipped with vector search off
 * because the loader looked in Resources/node_modules and cwd, never in
 * app.asar.unpacked. vector-extension-loader.test.ts pins the loader side;
 * this file pins the packager side and both post-pack verifiers, which CI runs
 * on the real macOS / Windows packages (fixture runs here, since Windows
 * cannot be packaged on a dev machine).
 */
import { describe, it, expect, afterEach } from 'vitest';
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const require_ = createRequire(import.meta.url);
const builderConfig = require_('../../../electron-builder.config.cjs');

const ROOT = path.resolve(import.meta.dirname, '../../..');
const VEC_GLOB = '**/node_modules/sqlite-vec-*/**/*';

const tempDirs: string[] = [];
afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

function makeTree(files: string[]): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pf-vec-fixture-'));
  tempDirs.push(root);
  for (const rel of files) {
    const full = path.join(root, rel);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, '');
  }
  return root;
}

function runVerifier(script: string, args: string[]) {
  const result = spawnSync(
    process.execPath,
    [path.join(ROOT, script), ...args],
    {
      encoding: 'utf8',
    }
  );
  return { status: result.status, output: `${result.stdout}${result.stderr}` };
}

describe('electron-builder unpacks the sqlite-vec library', () => {
  it.each([
    ['global', builderConfig.asarUnpack],
    ['mac', builderConfig.mac.asarUnpack],
    ['win', builderConfig.win.asarUnpack],
    ['linux', builderConfig.linux.asarUnpack],
  ])('%s asarUnpack lists the sqlite-vec platform packages', (_name, globs) => {
    expect(globs).toContain(VEC_GLOB);
  });
});

describe('verify-packaged-mac-app.cjs — sqlite-vec', () => {
  const BASE = [
    'Contents/Resources/ContactsHelper',
    'Contents/Resources/app.asar',
  ];
  const UNPACKED_VEC =
    'Contents/Resources/app.asar.unpacked/node_modules/sqlite-vec-darwin-arm64/vec0.dylib';

  it('passes when vec0.dylib is in app.asar.unpacked', () => {
    const app = makeTree([...BASE, UNPACKED_VEC]);

    const { status, output } = runVerifier(
      'scripts/verify-packaged-mac-app.cjs',
      [app, '--skip-load-probe']
    );

    expect(output).toContain(`✓ ${UNPACKED_VEC}`);
    expect(status).toBe(0);
  });

  it('fails when vec0.dylib is missing from app.asar.unpacked', () => {
    const app = makeTree(BASE);

    const { status, output } = runVerifier(
      'scripts/verify-packaged-mac-app.cjs',
      [app, '--skip-load-probe']
    );

    expect(output).toContain(
      'MISSING: Contents/Resources/app.asar.unpacked/node_modules/sqlite-vec-darwin-<arch>/vec0.dylib'
    );
    expect(status).toBe(1);
  });

  it('fails the load probe when the bundle cannot load the library', () => {
    // No runnable executable / Info.plist in the fixture: the probe must
    // report a failure, never pass silently.
    const app = makeTree([...BASE, UNPACKED_VEC]);

    const { status, output } = runVerifier(
      'scripts/verify-packaged-mac-app.cjs',
      [app]
    );

    expect(output).toContain('sqlite-vec failed to load');
    expect(status).toBe(1);
  });
});

describe('verify-packaged-win-app.cjs — sqlite-vec', () => {
  const BASE = [
    'PersonalFLOW.exe',
    'resources/app.asar',
    // v13 layout: the driver's binary is a per-platform prebuild.
    'resources/app.asar.unpacked/node_modules/better-sqlite3-multiple-ciphers/prebuilds/win32-x64.node',
    'resources/app.asar.unpacked/node_modules/onnxruntime-node/bin/napi-v6/win32/x64/onnxruntime_binding.node',
    'resources/extensions/linkedin/manifest.json',
  ];
  const UNPACKED_VEC =
    'resources/app.asar.unpacked/node_modules/sqlite-vec-windows-x64/vec0.dll';

  it('passes when vec0.dll is in app.asar.unpacked', () => {
    const dir = makeTree([...BASE, UNPACKED_VEC]);

    const { status, output } = runVerifier(
      'scripts/verify-packaged-win-app.cjs',
      [dir]
    );

    expect(output).toContain(`✓ ${UNPACKED_VEC}`);
    expect(status).toBe(0);
  });

  it('fails when vec0.dll is missing from app.asar.unpacked', () => {
    const dir = makeTree(BASE);

    const { status, output } = runVerifier(
      'scripts/verify-packaged-win-app.cjs',
      [dir]
    );

    expect(output).toContain(`MISSING: ${UNPACKED_VEC}`);
    expect(status).toBe(1);
  });
});
