#!/usr/bin/env node
// SPDX-License-Identifier: EUPL-1.2

/**
 * Repository test-coverage invariant.
 *
 * Every file in `src/repositories/*.ts` (excluding the abstract base, the
 * orchestrator, and barrel re-exports) MUST have a matching test file at
 *   - tests/unit/repositories/<name>.test.ts        OR
 *   - tests/integration/repositories/<name>.test.ts OR
 *   - tests/integration/<name>.test.ts
 *
 * Rationale: on 2026-05-19 the codebase shipped with `ObservationRepository`
 * writing 11 columns to a table whose migration defines only 8 different
 * columns. Every audit-observation write failed silently because all
 * callers wrap `.create()` in a try/catch + warn-log. The bug shipped
 * because the repository was the ONLY file under `src/repositories/` with
 * no test file. This invariant prevents that class of bug from recurring.
 *
 * Run via `npm run check:repo-coverage`. CI gates merges on it.
 */

const fs = require('node:fs');
const path = require('node:path');

const REPO_ROOT = path.resolve(__dirname, '..');
const REPOSITORIES_DIR = path.join(REPO_ROOT, 'src', 'repositories');
const TEST_DIRS = [
  path.join(REPO_ROOT, 'tests', 'unit', 'repositories'),
  path.join(REPO_ROOT, 'tests', 'integration', 'repositories'),
  path.join(REPO_ROOT, 'tests', 'integration'),
];

// Files in src/repositories/*.ts that are NOT concrete repositories:
//   - BaseRepository.ts is the abstract base; sub-repos exercise it.
//   - RepositoryManager.ts is the composition root, tested as a unit
//     via its own tests/unit/repositories/RepositoryManager.test.ts.
//   - index.ts is a barrel.
const NON_REPO_FILES = new Set(['BaseRepository.ts', 'index.ts']);

function listTopLevelTsFiles(dir) {
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .filter(
      (d) =>
        d.isFile() &&
        d.name.endsWith('.ts') &&
        // Type-only declaration files (`*.types.ts`, `*.d.ts`) hold no runtime
        // behaviour to test — they are not concrete repositories.
        !d.name.endsWith('.types.ts') &&
        !d.name.endsWith('.d.ts')
    )
    .map((d) => d.name);
}

function hasMatchingTest(repoBasename) {
  const expected = [
    `${repoBasename}.test.ts`,
    `${repoBasename}.integration.test.ts`,
  ];
  for (const dir of TEST_DIRS) {
    if (!fs.existsSync(dir)) continue;
    for (const candidate of expected) {
      if (fs.existsSync(path.join(dir, candidate))) {
        return true;
      }
    }
  }
  return false;
}

function main() {
  if (!fs.existsSync(REPOSITORIES_DIR)) {
    console.error(`✘ Repository source dir not found: ${REPOSITORIES_DIR}`);
    process.exit(2);
  }

  const repoFiles = listTopLevelTsFiles(REPOSITORIES_DIR).filter(
    (name) => !NON_REPO_FILES.has(name)
  );

  const missing = [];
  for (const file of repoFiles) {
    const basename = file.replace(/\.ts$/, '');
    if (!hasMatchingTest(basename)) {
      missing.push(basename);
    }
  }

  if (missing.length > 0) {
    console.error(
      '\n\x1b[31m✘ Repository test-coverage invariant failed\x1b[0m\n'
    );
    console.error('  The following repositories have no matching test file:');
    for (const name of missing) {
      console.error(`    • src/repositories/${name}.ts`);
    }
    console.error(
      '\n  Add at least one of these (any will satisfy the check):'
    );
    console.error('    • tests/unit/repositories/<name>.test.ts');
    console.error('    • tests/integration/repositories/<name>.test.ts');
    console.error('    • tests/integration/<name>.test.ts');
    console.error(
      '    • tests/integration/<name>.integration.test.ts\n'
    );
    console.error(
      '  See scripts/check-repository-test-coverage.cjs header for rationale.\n'
    );
    process.exit(1);
  }

  console.log(
    `\x1b[32m✓\x1b[0m All ${repoFiles.length} repositories have at least one matching test file.`
  );
}

main();
