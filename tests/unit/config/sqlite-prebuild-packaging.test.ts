// SPDX-License-Identifier: EUPL-1.2
/**
 * Packaging for the Node-API SQLite driver (better-sqlite3-multiple-ciphers v13+).
 *
 * v13 ships every platform's binary at `prebuilds/<platform>-<arch>.node`.
 * electron-builder must ship only the target's file (plus the JS loader), and
 * the Windows post-pack verifier must look where the v13 loader looks. The
 * verifier runs only on the Windows CI leg, so these cases run it here against
 * a fixture `win-unpacked/` directory.
 */
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

const require_ = createRequire(import.meta.url);
const REPO = path.resolve(__dirname, '../../..');
const CIPHERS = 'better-sqlite3-multiple-ciphers';
const ALL_PREBUILDS = [
  'darwin-arm64',
  'darwin-x64',
  'linux-arm64',
  'linux-x64',
  'linuxmusl-arm64',
  'linuxmusl-x64',
  'win32-arm64',
  'win32-x64',
];

const roots: string[] = [];

afterEach(() => {
  for (const root of roots.splice(0)) {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

function write(file: string, content: string): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
}

describe('verify-packaged-win-app.cjs', () => {
  const WIN_SQLITE =
    'resources/app.asar.unpacked/node_modules/better-sqlite3-multiple-ciphers';

  function winUnpacked(sqliteRel: string): string {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pf-win-unpacked-'));
    roots.push(root);
    const dir = path.join(root, 'win-unpacked');
    for (const rel of [
      'PersonalFLOW.exe',
      'resources/app.asar',
      'resources/app.asar.unpacked/node_modules/onnxruntime-node/bin/napi-v6/win32/x64/onnxruntime_binding.node',
      'resources/extensions/linkedin/manifest.json',
      // The verifier also requires the sqlite-vec library (added separately);
      // include it so these cases fail or pass on the SQLite driver alone.
      'resources/app.asar.unpacked/node_modules/sqlite-vec-windows-x64/vec0.dll',
      sqliteRel,
    ]) {
      write(path.join(dir, rel), 'x');
    }
    return dir;
  }

  function verify(dir: string) {
    return spawnSync(
      process.execPath,
      [path.join(REPO, 'scripts', 'verify-packaged-win-app.cjs'), dir],
      {
        encoding: 'utf8',
      }
    );
  }

  it('passes on the v13 layout (prebuilds/win32-x64.node)', () => {
    const res = verify(winUnpacked(`${WIN_SQLITE}/prebuilds/win32-x64.node`));
    expect(res.stdout + res.stderr).toContain('prebuilds/win32-x64.node');
    expect(res.status).toBe(0);
  });

  it('fails when only the old build/Release binding is present', () => {
    const res = verify(
      winUnpacked(`${WIN_SQLITE}/build/Release/better_sqlite3.node`)
    );
    expect(res.status).toBe(1);
  });

  it('checks the file the installed package loads on win32-x64', () => {
    // Read-only: the package's own win32-x64 entry point names its binary.
    const entry = fs.readFileSync(
      path.join(
        path.dirname(require_.resolve(`${CIPHERS}/package.json`)),
        'lib',
        'win32-x64.js'
      ),
      'utf8'
    );
    expect(entry).toContain("'../prebuilds/win32-x64.node'");
    const verifier = fs.readFileSync(
      path.join(REPO, 'scripts', 'verify-packaged-win-app.cjs'),
      'utf8'
    );
    expect(verifier).toContain(`${WIN_SQLITE}/prebuilds/win32-x64.node`);
  });
});

describe('electron-builder prebuild filter', () => {
  const config = require_(path.join(REPO, 'electron-builder.config.cjs')) as {
    files: string[];
    asarUnpack: string[];
    mac: { files?: string[] };
    win: { files?: string[] };
    linux: { files?: string[] };
  };
  const { Minimatch } = require_(
    require_.resolve('minimatch', {
      paths: [path.dirname(require_.resolve('app-builder-lib'))],
    })
  ) as typeof import('minimatch');

  /** Mirrors electron-builder: node_modules only honours `!` patterns, in order. */
  function shipped(
    platformFiles: string[] | undefined,
    arch: string,
    rel: string
  ): boolean {
    let keep = true;
    for (const raw of [...config.files, ...(platformFiles ?? [])]) {
      if (!raw.startsWith('!')) continue;
      const m = new Minimatch(raw.replace(/\$\{arch\}/g, arch), { dot: true });
      if (!m.match(rel)) keep = false;
    }
    return keep;
  }

  const cases: Array<['mac' | 'win' | 'linux', string, string]> = [
    ['mac', 'arm64', 'darwin-arm64'],
    ['mac', 'x64', 'darwin-x64'],
    ['win', 'x64', 'win32-x64'],
    ['win', 'arm64', 'win32-arm64'],
    ['linux', 'x64', 'linux-x64'],
    ['linux', 'arm64', 'linux-arm64'],
  ];

  it.each(cases)(
    '%s %s ships only prebuilds/%s.node',
    (platform, arch, keep) => {
      for (const target of ALL_PREBUILDS) {
        const rel = `node_modules/${CIPHERS}/prebuilds/${target}.node`;
        expect(shipped(config[platform].files, arch, rel), target).toBe(
          target === keep
        );
      }
    }
  );

  it.each([
    'deps/sqlite3/sqlite3.c',
    'src/better_sqlite3.cpp',
    'build/Release/better_sqlite3.node',
  ])('drops %s (not needed at run time)', (file) => {
    expect(
      shipped(config.mac.files, 'arm64', `node_modules/${CIPHERS}/${file}`)
    ).toBe(false);
  });

  it('keeps the loader and still unpacks every .node from the asar', () => {
    expect(
      shipped(
        config.mac.files,
        'arm64',
        `node_modules/${CIPHERS}/lib/binding.js`
      )
    ).toBe(true);
    expect(config.asarUnpack).toContain('**/*.node');
  });

  it.each(['mac', 'win', 'linux'] as const)(
    '%s files repeat the whole shared list (a platform list replaces it)',
    (platform) => {
      // electron-builder takes the app file set from a platform's `files`
      // when it is set; a filter-only list packed the entire repo.
      expect(config[platform].files?.slice(0, config.files.length)).toEqual(
        config.files
      );
    }
  );
});
