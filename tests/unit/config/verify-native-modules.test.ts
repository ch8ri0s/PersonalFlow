// SPDX-License-Identifier: EUPL-1.2
// @vitest-environment node
/**
 * scripts/verify-native-modules.cjs gates `npm start` and `predev`: it loads
 * better-sqlite3-multiple-ciphers and opens an in-memory database. The v13
 * Node-API prebuild loads under Node and Electron alike, so loading it here
 * proves the binary the app will use exists for this machine.
 *
 * The failure cases use throwaway fixture packages under the OS temp dir;
 * nothing here writes to the checkout's node_modules.
 */
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

const require_ = createRequire(import.meta.url);
const REPO = path.resolve(__dirname, '../../..');
const SCRIPT = path.join(REPO, 'scripts', 'verify-native-modules.cjs');
const { checkSqliteDriver } = require_(SCRIPT) as {
  checkSqliteDriver: (
    root?: string
  ) => { ok: true; binding: string } | { ok: false; reason: string };
};

const roots: string[] = [];

afterEach(() => {
  for (const root of roots.splice(0)) {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

/** A fixture repo whose driver package has the given index.js. */
function fixture(indexJs?: string): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pf-verify-native-'));
  roots.push(root);
  if (indexJs !== undefined) {
    const dir = path.join(
      root,
      'node_modules',
      'better-sqlite3-multiple-ciphers'
    );
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'package.json'), '{"main":"index.js"}');
    fs.writeFileSync(path.join(dir, 'index.js'), indexJs);
  }
  return root;
}

describe('verify-native-modules.cjs', () => {
  it('passes on the installed driver and names the prebuild it loaded', () => {
    const res = spawnSync(process.execPath, [SCRIPT], { encoding: 'utf8' });
    const musl =
      process.platform === 'linux' &&
      !(
        process.report.getReport() as {
          header: { glibcVersionRuntime?: string };
        }
      ).header.glibcVersionRuntime;
    const target = `${musl ? 'linuxmusl' : process.platform}-${process.arch}`;
    expect(res.stdout).toContain(`prebuilds/${target}.node`);
    expect(res.status).toBe(0);
  });

  it('fails when the package is not installed', () => {
    const result = checkSqliteDriver(fixture());
    expect(result.ok).toBe(false);
    expect(!result.ok && result.reason).toMatch(
      /^cannot load better-sqlite3-multiple-ciphers/
    );
  });

  it('fails when the package loads but its binding does not initialise', () => {
    const result = checkSqliteDriver(
      fixture(
        "module.exports = function Database() { throw new Error('bad binding'); };"
      )
    );
    expect(result.ok).toBe(false);
    expect(!result.ok && result.reason).toContain(
      'native binding failed: bad binding'
    );
  });

  it('falls back to build/Release when the package has no prebuild loader', () => {
    const result = checkSqliteDriver(
      fixture(
        'module.exports = function Database() { return { close() {} }; };'
      )
    );
    expect(result).toEqual({ ok: true, binding: 'build/Release' });
  });
});
