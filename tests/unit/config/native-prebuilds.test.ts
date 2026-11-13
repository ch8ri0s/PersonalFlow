// SPDX-License-Identifier: EUPL-1.2
/**
 * The legacy native-module scripts must stay safe on a Node-API SQLite
 * driver (better-sqlite3 / better-sqlite3-multiple-ciphers v13+).
 *
 * v13 ships one prebuilt binary per platform at `prebuilds/<platform>-<arch>.node`
 * and its loader (`lib/binding.js`) picks that file before it ever looks at
 * `build/Release`. The rebuild/ABI-switch machinery (rebuild-native,
 * native-module-cache, native-cache-manager, ensure-native-modules) was
 * written for the per-ABI `build/Release` layout and still runs from
 * postinstall, the pretest hooks, predev, the build scripts and CI. Until it
 * is deleted it must recognise a prebuild package, leave it alone, and exit 0.
 *
 * Every case runs the real script, copied into a throwaway repo under the OS
 * temp dir, against fixture packages with dummy `.node` files. Nothing here
 * reads or writes the checkout's own node_modules.
 */
import { createHash } from 'node:crypto';
import { execFileSync, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

const require_ = createRequire(import.meta.url);
const REPO = path.resolve(__dirname, '../../..');

const CIPHERS = 'better-sqlite3-multiple-ciphers';
const PLAIN = 'better-sqlite3';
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

// Mirrors getPrebuildPath() in the packages' lib/binding.js.
function hostTarget(): string {
  const musl =
    process.platform === 'linux' &&
    !(
      process.report.getReport() as { header: { glibcVersionRuntime?: string } }
    ).header.glibcVersionRuntime;
  return `${musl ? 'linuxmusl' : process.platform}-${process.arch}`;
}

const SCRIPTS = [
  'native-prebuild.cjs',
  'rebuild-native.cjs',
  'native-module-cache.cjs',
  'native-cache-manager.cjs',
  'ensure-native-modules.cjs',
  'verify-native-modules.cjs',
];

const roots: string[] = [];

afterEach(() => {
  for (const root of roots.splice(0)) {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

function write(file: string, content: string | Buffer, mode?: number): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
  if (mode !== undefined) fs.chmodSync(file, mode);
}

type PackageLayout =
  | { kind: 'prebuilds'; targets?: string[]; version?: string }
  | { kind: 'build-release'; abi: string; version?: string }
  | { kind: 'none'; version?: string };

/**
 * A throwaway repo: package.json naming Electron 42, copies of the scripts,
 * stub `electron` / `electron-rebuild` bins (so no command can reach the
 * network) and a stub `@electron/rebuild` (rebuild-native checks for it).
 */
function makeRepo(layouts: Record<string, PackageLayout>): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pf-native-prebuilds-'));
  roots.push(root);
  write(
    path.join(root, 'package.json'),
    JSON.stringify({
      name: 'fixture',
      private: true,
      devDependencies: { electron: '42.11.12' },
    })
  );
  const bin = path.join(root, 'node_modules', '.bin');
  write(path.join(bin, 'electron'), '#!/bin/sh\necho v42.11.12\n', 0o755);
  write(
    path.join(bin, 'electron-rebuild'),
    '#!/bin/sh\necho "electron-rebuild stub $*"\n',
    0o755
  );
  write(
    path.join(root, 'node_modules', '@electron', 'rebuild', 'package.json'),
    JSON.stringify({
      name: '@electron/rebuild',
      version: '0.0.0',
      main: 'index.js',
    })
  );
  write(
    path.join(root, 'node_modules', '@electron', 'rebuild', 'index.js'),
    'module.exports = {};\n'
  );

  for (const [name, layout] of Object.entries(layouts)) {
    const dir = path.join(root, 'node_modules', name);
    write(
      path.join(dir, 'package.json'),
      JSON.stringify({
        name,
        version: layout.version ?? '13.0.3',
        main: 'lib/index.js',
      })
    );
    // Stand-in for the driver: constructible, closable, never loads a binary.
    write(
      path.join(dir, 'lib', 'index.js'),
      'module.exports = function Database() { return { close() {}, exec() {} }; };\n'
    );
    if (layout.kind === 'prebuilds') {
      for (const target of layout.targets ?? ALL_PREBUILDS) {
        write(
          path.join(dir, 'prebuilds', `${target}.node`),
          `prebuild ${name} ${target}`
        );
      }
    } else if (layout.kind === 'build-release') {
      write(
        path.join(dir, 'build', 'Release', 'better_sqlite3.node'),
        `v12 ${name}`
      );
      write(
        path.join(dir, 'build', 'config.gypi'),
        `{ "variables": { "node_module_version": ${layout.abi} } }\n`
      );
    }
  }
  fs.mkdirSync(path.join(root, 'scripts'), { recursive: true });
  return root;
}

/** makeRepo plus copies of the scripts under test (those that exist). */
function makeRepoWithScripts(layouts: Record<string, PackageLayout>): string {
  const root = makeRepo(layouts);
  for (const script of SCRIPTS) {
    const src = path.join(REPO, 'scripts', script);
    if (fs.existsSync(src))
      fs.copyFileSync(src, path.join(root, 'scripts', script));
  }
  return root;
}

function run(
  root: string,
  script: string,
  args: string[],
  env: NodeJS.ProcessEnv = {}
) {
  const res = spawnSync(
    process.execPath,
    [path.join('scripts', script), ...args],
    {
      cwd: root,
      encoding: 'utf8',
      timeout: 60_000,
      env: {
        ...process.env,
        PATH: `${path.join(root, 'node_modules', '.bin')}${path.delimiter}${process.env.PATH ?? ''}`,
        SKIP_REBUILD: '',
        npm_config_offline: 'true',
        ...env,
      },
    }
  );
  return { status: res.status, out: `${res.stdout ?? ''}${res.stderr ?? ''}` };
}

function hashTree(dir: string): Record<string, string> {
  const out: Record<string, string> = {};
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir)) {
    out[entry] = createHash('sha256')
      .update(fs.readFileSync(path.join(dir, entry)))
      .digest('hex');
  }
  return out;
}

const V13 = {
  [CIPHERS]: { kind: 'prebuilds' },
  [PLAIN]: { kind: 'prebuilds' },
} as const;

const posixOnly = describe.skipIf(process.platform === 'win32');

posixOnly('verify-native-modules.cjs (start / predev gate)', () => {
  it('accepts a package whose binding is prebuilds/<platform>-<arch>.node', () => {
    const root = makeRepoWithScripts(V13);
    const { status, out } = run(root, 'verify-native-modules.cjs', []);
    expect(out).toContain(`prebuilds/${hostTarget()}.node`);
    expect(status).toBe(0);
  });

  it('rejects a package with no binding at all', () => {
    const root = makeRepoWithScripts({ [CIPHERS]: { kind: 'none' } });
    const { status, out } = run(root, 'verify-native-modules.cjs', []);
    expect(out).toContain('Installed but not built for Electron');
    expect(status).toBe(1);
  });

  it('rejects a prebuilds/ directory that lacks this platform', () => {
    const others = ALL_PREBUILDS.filter((t) => t !== hostTarget());
    const root = makeRepoWithScripts({
      [CIPHERS]: { kind: 'prebuilds', targets: others },
    });
    const { status } = run(root, 'verify-native-modules.cjs', []);
    expect(status).toBe(1);
  });

  it('still accepts a legacy build/Release binding built for the Electron ABI', () => {
    const root = makeRepoWithScripts({
      [CIPHERS]: { kind: 'build-release', abi: '146' },
    });
    const { status } = run(root, 'verify-native-modules.cjs', []);
    expect(status).toBe(0);
  });
});

posixOnly('rebuild-native.cjs on prebuild packages', () => {
  it.each(['node', 'electron', 'both'])(
    'target %s is a no-op that keeps prebuilds/',
    (target) => {
      const root = makeRepoWithScripts(V13);
      const before = {
        c: hashTree(path.join(root, 'node_modules', CIPHERS, 'prebuilds')),
        p: hashTree(path.join(root, 'node_modules', PLAIN, 'prebuilds')),
      };
      const { status, out } = run(root, 'rebuild-native.cjs', [target]);
      expect(out).toContain('prebuilt Node-API binary');
      expect(out).not.toMatch(/Rebuilding better-sqlite3/);
      expect(out).not.toContain('Clearing');
      expect(status).toBe(0);
      expect(
        hashTree(path.join(root, 'node_modules', CIPHERS, 'prebuilds'))
      ).toEqual(before.c);
      expect(
        hashTree(path.join(root, 'node_modules', PLAIN, 'prebuilds'))
      ).toEqual(before.p);
    }
  );

  it('verify mode reports the prebuild instead of "no native binding found"', () => {
    const root = makeRepoWithScripts(V13);
    const { status, out } = run(root, 'rebuild-native.cjs', ['verify']);
    expect(out).not.toContain('no native binding found');
    expect(status).toBe(0);
  });
});

/** The md5 key native-module-cache.cjs files a build/ tarball under. */
function cacheKey(
  module: string,
  version: string,
  target: 'node' | 'electron'
): string {
  const runtime = target === 'node' ? process.version : '42.11.12';
  return createHash('md5')
    .update(
      `${module}-${version}-${target}-${runtime}-${process.arch}-${process.platform}`
    )
    .digest('hex');
}

/**
 * Seed .native-cache/ with v12-era build/ tarballs: one under the key a v12
 * install wrote (what every dev machine and CI cache holds), and one under the
 * key the v13 install computes (the worst case: a key collision would make the
 * manager extract it on top of the v13 package).
 */
function seedStaleCache(root: string): void {
  const cacheDir = path.join(root, '.native-cache');
  const staging = path.join(root, 'staging');
  write(
    path.join(staging, 'build', 'Release', 'better_sqlite3.node'),
    'stale v12 binary'
  );
  write(
    path.join(staging, 'build', 'config.gypi'),
    '{ "variables": { "node_module_version": 146 } }\n'
  );
  fs.mkdirSync(cacheDir, { recursive: true });
  const index: Record<string, Record<string, unknown>> = {};
  for (const module of [CIPHERS, PLAIN]) {
    index[module] = {};
    for (const target of ['node', 'electron'] as const) {
      for (const version of ['12.11.1', '13.0.3']) {
        const key = cacheKey(module, version, target);
        const tar = path.join(cacheDir, `${key}.tar`);
        execFileSync('tar', ['-cf', tar, '-C', staging, 'build']);
        index[module][target] = { key, timestamp: 0, path: tar };
      }
    }
  }
  write(path.join(cacheDir, 'cache-index.json'), JSON.stringify(index));
  fs.rmSync(staging, { recursive: true, force: true });
}

posixOnly('native cache scripts with a stale v12 .native-cache', () => {
  const cases: Array<[string, string[]]> = [
    ['native-cache-manager.cjs', ['ensure', 'node']],
    ['native-cache-manager.cjs', ['ensure', 'electron']],
    ['native-cache-manager.cjs', ['switch', 'electron']],
    ['native-cache-manager.cjs', ['switch', 'node']],
    ['native-module-cache.cjs', ['switch', 'node']],
    ['native-module-cache.cjs', ['switch', 'electron']],
    ['native-module-cache.cjs', ['cache', 'node']],
  ];

  it.each(cases)(
    '%s %s never restores a cached build/ over prebuilds',
    (script, args) => {
      const root = makeRepoWithScripts(V13);
      seedStaleCache(root);
      const before = hashTree(
        path.join(root, 'node_modules', CIPHERS, 'prebuilds')
      );
      const tarsBefore = fs
        .readdirSync(path.join(root, '.native-cache'))
        .sort();

      const { status, out } = run(root, script, args);

      expect(status, out).toBe(0);
      for (const module of [CIPHERS, PLAIN]) {
        expect(
          fs.existsSync(path.join(root, 'node_modules', module, 'build')),
          `${module}/build`
        ).toBe(false);
      }
      expect(
        hashTree(path.join(root, 'node_modules', CIPHERS, 'prebuilds'))
      ).toEqual(before);
      // No new tarball of a prebuild package gets written either.
      expect(fs.readdirSync(path.join(root, '.native-cache')).sort()).toEqual(
        tarsBefore
      );
    }
  );

  it('native-cache-manager says why it does nothing', () => {
    const root = makeRepoWithScripts(V13);
    const { out } = run(root, 'native-cache-manager.cjs', ['ensure', 'node']);
    expect(out).toContain('prebuilt Node-API binar');
    expect(out).not.toContain('Switching from');
  });
});

posixOnly('ensure-native-modules.cjs (native:ensure, rebuild:force)', () => {
  it.each([{ NODE_ENV: 'test' }, { NODE_ENV: 'development' }])(
    'skips prebuild packages (%o)',
    (env) => {
      const root = makeRepoWithScripts(V13);
      const before = hashTree(
        path.join(root, 'node_modules', CIPHERS, 'prebuilds')
      );
      const { status, out } = run(root, 'ensure-native-modules.cjs', [], env);
      expect(status, out).toBe(0);
      expect(out).toContain('prebuilt Node-API binary');
      expect(out).not.toMatch(/Rebuilding better-sqlite3/);
      expect(
        hashTree(path.join(root, 'node_modules', CIPHERS, 'prebuilds'))
      ).toEqual(before);
    }
  );
});

posixOnly('native:clean', () => {
  const script = (
    require_(path.join(REPO, 'package.json')) as {
      scripts: Record<string, string>;
    }
  ).scripts['native:clean'];

  it('does not target any package prebuilds/ directory', () => {
    expect(script).not.toMatch(/prebuilds/);
  });

  it('leaves the prebuilt binaries in place when run', () => {
    const root = makeRepoWithScripts(V13);
    seedStaleCache(root);
    const before = hashTree(
      path.join(root, 'node_modules', CIPHERS, 'prebuilds')
    );
    execFileSync('sh', ['-c', script], { cwd: root });
    expect(
      hashTree(path.join(root, 'node_modules', CIPHERS, 'prebuilds'))
    ).toEqual(before);
    expect(fs.existsSync(path.join(root, '.native-cache'))).toBe(false);
  });
});
