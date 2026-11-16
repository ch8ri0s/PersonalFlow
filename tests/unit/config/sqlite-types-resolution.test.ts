/**
 * Type declarations for the encrypted SQLite driver must resolve from this
 * checkout's own install, under every tsconfig that uses bundler resolution.
 *
 * Why this needs a test: better-sqlite3-multiple-ciphers 13 ships `index.d.ts`
 * and names it in `types`, but its `exports` map points "." at `./lib/index.js`
 * with no `types` condition. Bundler resolution honours `exports`, so the
 * declarations are not found. Two things then hide the problem:
 *   - with `noImplicitAny: false` (tsconfig.main.json) the import silently
 *     becomes untyped instead of failing;
 *   - in a git worktree nested under the main checkout, TypeScript walks up
 *     the directory tree and finds the parent checkout's copy of the package,
 *     so the typecheck passes locally and fails in CI.
 * The resolution host below refuses to look outside the repository root, which
 * is what a CI runner sees.
 */
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

const realRequire = createRequire(import.meta.url);
const ts = realRequire('typescript') as typeof import('typescript');

const REPO_ROOT = path.resolve(__dirname, '../../..');
const DRIVER = 'better-sqlite3-multiple-ciphers';

/** tsconfigs that use bundler resolution and compile files importing the driver. */
const TSCONFIGS = [
  'tsconfig.main.json',
  'tsconfig.renderer.json',
  'tests/e2e/tsconfig.json',
  'tests/e2e-extension/tsconfig.json',
];

const insideRepo = (file: string): boolean => {
  const relative = path.relative(REPO_ROOT, path.resolve(file));
  return (
    relative !== '' && !relative.startsWith('..') && !path.isAbsolute(relative)
  );
};

/** A host that cannot see anything above the repository root. */
const repoOnlyHost: import('typescript').ModuleResolutionHost = {
  fileExists: (file) =>
    insideRepo(file) && fs.existsSync(file) && fs.statSync(file).isFile(),
  readFile: (file) =>
    insideRepo(file) && fs.existsSync(file)
      ? fs.readFileSync(file, 'utf8')
      : undefined,
  directoryExists: (dir) =>
    (path.resolve(dir) === REPO_ROOT || insideRepo(dir)) &&
    fs.existsSync(dir) &&
    fs.statSync(dir).isDirectory(),
  getCurrentDirectory: () => REPO_ROOT,
  realpath: (file) => file,
};

function compilerOptionsOf(
  tsconfig: string
): import('typescript').CompilerOptions {
  const configPath = path.join(REPO_ROOT, tsconfig);
  const read = ts.readConfigFile(configPath, ts.sys.readFile);
  expect(read.error, `${tsconfig} must be readable`).toBeUndefined();
  return ts.parseJsonConfigFileContent(
    read.config,
    ts.sys,
    path.dirname(configPath)
  ).options;
}

describe('SQLite driver type declarations', () => {
  it.each(TSCONFIGS)(
    '%s resolves the driver to a declaration file inside this checkout',
    (tsconfig) => {
      const importer = path.join(
        REPO_ROOT,
        'src/types/services/database.types.ts'
      );
      const { resolvedModule } = ts.resolveModuleName(
        DRIVER,
        importer,
        compilerOptionsOf(tsconfig),
        repoOnlyHost
      );

      expect(
        resolvedModule,
        `${DRIVER} did not resolve under ${tsconfig}`
      ).toBeDefined();
      // A .js result means the import is untyped: the declarations were skipped.
      expect(resolvedModule?.extension).toBe(ts.Extension.Dts);
      expect(insideRepo(resolvedModule?.resolvedFileName ?? '')).toBe(true);
    }
  );
});
