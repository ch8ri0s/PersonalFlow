#!/usr/bin/env node
/**
 * mutation-diff.cjs — PR-scoped mutation testing ("test the tests" gate)
 *
 * Companion to scripts/diff-coverage.cjs (ADR-014): where the coverage gate
 * asks "are the changed lines executed by tests?", this gate asks "would the
 * tests notice if the changed logic were wrong?".
 *
 * Mechanics:
 *   1. Diff the changed files against a base ref (MUTATION_DIFF_BASE).
 *   2. Intersect with the Stryker `mutate` allowlist — stryker.config.json
 *      is the single source of truth for what is mutable.
 *   3. Run Stryker on just those files; Stryker's `thresholds.break`
 *      decides pass/fail of the run.
 *
 * Env:
 *   MUTATION_DIFF_BASE  Base ref/sha to diff against (default: origin/dev)
 *   MUTATION_ENFORCE    '1' => exit non-zero when the mutation score is
 *                       below the break threshold. Default: observe mode —
 *                       report, warn, exit 0 (mirrors DIFF_COVERAGE_ENFORCE).
 */
const { execFileSync, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');

/**
 * Convert a Stryker mutate glob to a RegExp. Supports '**', '*' and
 * literals — sufficient for the allowlist patterns we use.
 */
function globToRegExp(glob) {
  const GLOBSTAR_TOKEN = '__GLOBSTAR__';
  const escaped = glob
    .replace(/[.+^${}()|[\]\\]/g, '\\$&')
    .replace(/\*\*/g, GLOBSTAR_TOKEN)
    .replace(/\*/g, '[^/]*')
    .replaceAll(GLOBSTAR_TOKEN, '.*');
  return new RegExp(`^${escaped}$`);
}

function loadMutateAllowlist() {
  const configPath = path.join(ROOT, 'stryker.config.json');
  const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
  const include = [];
  const exclude = [];
  for (const pattern of config.mutate ?? []) {
    if (pattern.startsWith('!')) {
      exclude.push(globToRegExp(pattern.slice(1)));
    } else {
      include.push(globToRegExp(pattern));
    }
  }
  return { include, exclude };
}

function changedFiles(base) {
  const output = execFileSync(
    'git',
    ['diff', '--name-only', '--diff-filter=ACM', `${base}...HEAD`],
    { cwd: ROOT, encoding: 'utf8' }
  );
  return output.split('\n').filter(Boolean);
}

function main() {
  const base = process.env.MUTATION_DIFF_BASE || 'origin/dev';
  const enforce = process.env.MUTATION_ENFORCE === '1';
  const { include, exclude } = loadMutateAllowlist();

  let files;
  try {
    files = changedFiles(base);
  } catch (error) {
    console.error(
      `mutation-diff: cannot diff against '${base}': ${error.message}`
    );
    process.exit(enforce ? 1 : 0);
  }

  const mutable = files.filter(
    (file) =>
      include.some((re) => re.test(file)) &&
      !exclude.some((re) => re.test(file))
  );

  if (mutable.length === 0) {
    console.log(
      `mutation-diff: no allowlisted files changed vs ${base} — nothing to mutate.`
    );
    return;
  }

  console.log(
    `mutation-diff: ${mutable.length} allowlisted file(s) changed vs ${base}:`
  );
  for (const file of mutable) console.log(`  - ${file}`);
  console.log(
    `mutation-diff: mode = ${
      enforce
        ? 'ENFORCE (blocks below break threshold)'
        : 'observe (report only)'
    }`
  );

  // Invoke Stryker via the absolute node binary + the package's own bin
  // entry instead of PATH-searched `npx` (Sonar S4036: PATH lookup of
  // executables is security-sensitive; process.execPath is absolute and
  // unambiguous). The package `exports` field blocks require.resolve of
  // the bin subpath, so read it from package.json.
  const strykerPkgDir = path.join(
    ROOT,
    'node_modules',
    '@stryker-mutator',
    'core'
  );
  const strykerPkg = JSON.parse(
    fs.readFileSync(path.join(strykerPkgDir, 'package.json'), 'utf8')
  );
  const strykerBin = path.join(strykerPkgDir, strykerPkg.bin.stryker);
  const result = spawnSync(
    process.execPath,
    [strykerBin, 'run', '--mutate', mutable.join(',')],
    { cwd: ROOT, stdio: 'inherit' }
  );

  if (result.status !== 0) {
    if (enforce) {
      console.error(
        'mutation-diff: mutation score below break threshold — blocking (MUTATION_ENFORCE=1).'
      );
      process.exit(result.status ?? 1);
    }
    console.warn(
      'mutation-diff: mutation score below break threshold — observe mode, not blocking. Set MUTATION_ENFORCE=1 to enforce.'
    );
  }
}

main();
