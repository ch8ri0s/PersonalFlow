#!/usr/bin/env node
// SPDX-License-Identifier: EUPL-1.2

/**
 * Repository test-coverage invariant.
 *
 * Every file under `src/repositories/**\/*.ts` (recursive — including the
 * `entity/`, `relation/`, `aiSuggestion/`, `helpers/`, and `vector/`
 * sub-repository directories introduced by the god-class splits), excluding
 * abstract bases, the orchestrator, barrels, and type-only files, MUST have
 * a matching test file at one of:
 *   - tests/unit/repositories/**\/<name>.test.ts        OR
 *   - tests/integration/repositories/**\/<name>.test.ts OR
 *   - tests/integration/**\/<name>.test.ts
 * (searched recursively; `<name>.<suffix>.test.ts` variants also match, e.g.
 * `EntityRepository.edge-cases.test.ts`).
 *
 * Rationale: on 2026-05-19 the codebase shipped with `ObservationRepository`
 * writing 11 columns to a table whose migration defines only 8 different
 * columns. Every audit-observation write failed silently because all
 * callers wrap `.create()` in a try/catch + warn-log. The bug shipped
 * because the repository was the ONLY file under `src/repositories/` with
 * no test file. This invariant prevents that class of bug from recurring.
 *
 * NOTE (2026-07): the original version of this script only listed
 * *top-level* `src/repositories/*.ts` files, so the sub-repositories added
 * by the Entity/Relation/AISuggestion god-class splits (each decomposed
 * into a `<X>RepositoryFacade` + several slice repos under `entity/`,
 * `relation/`, `aiSuggestion/`) were invisible to the gate. Those splits
 * kept the legacy top-level file (e.g. `EntityRepository.ts`) alive as a
 * one-line re-export shim for the new Facade, so the *existing* legacy
 * test file (e.g. `EntityRepository.test.ts`) already exercises the
 * Facade and everything it composes — just under the pre-split name. See
 * FACADE_TEST_ALIASES below.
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

// Files that are NOT concrete repositories, keyed by basename (matched
// regardless of which subdirectory they live in):
//   - BaseRepository.ts / Base*SliceRepository.ts are abstract bases; the
//     concrete slice repos that extend them are what carries behaviour.
//   - RepositoryManager.ts is the composition root, tested as a unit via
//     tests/unit/repositories/RepositoryManager.test.ts.
//   - index.ts is a barrel (appears in src/repositories/ and vector/).
const NON_REPO_BASENAMES = new Set([
  'BaseRepository',
  'BaseEntitySliceRepository',
  'BaseRelationSliceRepository',
  'BaseAISuggestionSliceRepository',
  'RepositoryManager',
  'index',
]);

// The `interfaces/` directory holds only TypeScript interface declarations
// (IEntityRepository, IRelationRepository, IRepository, IVectorRepository)
// with no runtime behaviour to test.
const NON_REPO_DIR_BASENAMES = new Set(['interfaces']);

// Sub-repositories composed by a `<X>RepositoryFacade` are exercised by the
// legacy shim's pre-split test file (the Facade IS `<X>Repository` at
// runtime — see e.g. src/repositories/EntityRepository.ts). Map each
// slice's basename to the alternate basename(s) its coverage may live
// under. Keep this in sync with the `import { ... } from './<Slice>'`
// lines in each `*RepositoryFacade.ts`.
const FACADE_TEST_ALIASES = {
  // entity/ family -> legacy EntityRepository.{test,edge-cases.test,tags.test}.ts
  EntityRepositoryFacade: ['EntityRepository'],
  EntityCRUDRepository: ['EntityRepository'],
  EntityLifecycleRepository: ['EntityRepository'],
  EntityTagRepository: ['EntityRepository'],
  EntityMapperHelper: ['EntityRepository', 'EntityEmbeddingRepository'],
  EntityEmbeddingHelper: ['EntityEmbeddingRepository'],
  // relation/ family -> legacy RelationRepository.{test,edge-cases.test,orphan-cleanup.test}.ts
  RelationRepositoryFacade: ['RelationRepository'],
  RelationCRUDRepository: ['RelationRepository'],
  RelationGraphRepository: ['RelationRepository'],
  RelationBatchRepository: ['RelationRepository'],
  RelationEntityHelper: ['RelationRepository'],
  RelationMapperHelper: ['RelationRepository', 'RelationStatsRepository'],
  RelationQueryHelper: ['RelationRepository'],
  RelationSearchHelper: ['RelationRepository', 'RelationStatsRepository'],
  // aiSuggestion/ family -> legacy AISuggestionRepository.{test,clearBySource.test}.ts
  AISuggestionRepositoryFacade: ['AISuggestionRepository'],
  AISuggestionCRUDRepository: ['AISuggestionRepository'],
  AISuggestionAuditRepository: ['AISuggestionRepository'],
  AISuggestionQueryRepository: ['AISuggestionRepository'],
  AISuggestionMapper: ['AISuggestionRepository'],
};

// Genuinely untested repository classes surfaced by the recursive scan.
// Each entry needs either a real test (preferred, tracked as a follow-up —
// NOT added in the dead-code/gate-hardening cleanup PR that introduced this
// allowlist) or a stronger alias above. Do not add entries here to silence
// the gate for new code — this is a closed list.
const ALLOWLIST = {
  // TODO(repo-coverage): has real behavioural coverage, but under a test
  // file name the basename/alias matcher can't discover automatically —
  // tests/integration/vector/vec-entities-sync.integration.test.ts
  // directly instantiates `new SqliteVecRepository(...)` and exercises
  // insert/sync/search. Rename that test to align with this gate's
  // convention, or extend the matcher, in a follow-up.
  SqliteVecRepository:
    'tested via tests/integration/vector/vec-entities-sync.integration.test.ts (name mismatch)',
  // TODO(dead-code): zero importers found anywhere under src/ at audit
  // time (2026-07) -- looks orphaned (superseded by inline is_current
  // filtering at call sites?). Not part of the dead-code deletions in this
  // PR because it wasn't in the audited list; evaluate for removal in a
  // follow-up rather than silently exempting it forever.
  CurrentStateFilterHelper: 'appears unused/dead -- verify and remove, not test, in a follow-up',
};

function listTsFilesRecursive(dir) {
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (NON_REPO_DIR_BASENAMES.has(entry.name)) continue;
      results.push(...listTsFilesRecursive(path.join(dir, entry.name)));
      continue;
    }
    if (
      entry.isFile() &&
      entry.name.endsWith('.ts') &&
      // Type-only declaration files (`*.types.ts`, `*.d.ts`) hold no runtime
      // behaviour to test — they are not concrete repositories.
      !entry.name.endsWith('.types.ts') &&
      !entry.name.endsWith('.d.ts')
    ) {
      results.push(path.join(dir, entry.name));
    }
  }
  return results;
}

function listTestFilesRecursive(dir) {
  if (!fs.existsSync(dir)) return [];
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...listTestFilesRecursive(full));
    } else if (entry.isFile() && entry.name.endsWith('.test.ts')) {
      results.push(entry.name);
    }
  }
  return results;
}

function hasMatchingTest(repoBasename, allTestFilenames) {
  const candidates = [repoBasename, ...(FACADE_TEST_ALIASES[repoBasename] || [])];
  return candidates.some((basename) =>
    allTestFilenames.some(
      (testFile) =>
        testFile === `${basename}.test.ts` ||
        testFile === `${basename}.integration.test.ts` ||
        testFile.startsWith(`${basename}.`)
    )
  );
}

function main() {
  if (!fs.existsSync(REPOSITORIES_DIR)) {
    console.error(`✘ Repository source dir not found: ${REPOSITORIES_DIR}`);
    process.exit(2);
  }

  const repoFiles = listTsFilesRecursive(REPOSITORIES_DIR)
    .map((full) => path.relative(REPOSITORIES_DIR, full))
    .filter(
      (rel) => !NON_REPO_BASENAMES.has(path.basename(rel).replace(/\.ts$/, ''))
    );

  const allTestFilenames = TEST_DIRS.flatMap((dir) => listTestFilesRecursive(dir));

  const missing = [];
  let allowlisted = 0;
  for (const rel of repoFiles) {
    const basename = path.basename(rel).replace(/\.ts$/, '');
    if (ALLOWLIST[basename]) {
      allowlisted += 1;
      continue;
    }
    if (!hasMatchingTest(basename, allTestFilenames)) {
      missing.push(rel);
    }
  }

  if (missing.length > 0) {
    console.error(
      '\n\x1b[31m✘ Repository test-coverage invariant failed\x1b[0m\n'
    );
    console.error('  The following repositories have no matching test file:');
    for (const rel of missing) {
      console.error(`    • src/repositories/${rel}`);
    }
    console.error(
      '\n  Add at least one of these (any will satisfy the check):'
    );
    console.error('    • tests/unit/repositories/**/<name>.test.ts');
    console.error('    • tests/integration/repositories/**/<name>.test.ts');
    console.error('    • tests/integration/**/<name>.test.ts');
    console.error(
      '    • tests/integration/**/<name>.integration.test.ts\n'
    );
    console.error(
      '  If the class is genuinely composed-and-exercised under a different\n' +
        '  name (facade/shim pattern), add a FACADE_TEST_ALIASES entry instead\n' +
        '  of writing a duplicate test. If it is truly untested, write a test —\n' +
        '  do not add it to ALLOWLIST to silence this gate.\n'
    );
    console.error(
      '  See scripts/check-repository-test-coverage.cjs header for rationale.\n'
    );
    process.exit(1);
  }

  console.log(
    `\x1b[32m✓\x1b[0m All ${repoFiles.length - allowlisted} repositories have at least one matching test file` +
      (allowlisted > 0 ? ` (${allowlisted} allowlisted -- see ALLOWLIST).` : '.')
  );
}

main();
