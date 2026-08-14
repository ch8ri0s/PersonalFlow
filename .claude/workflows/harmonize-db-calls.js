export const meta = {
  name: 'harmonize-db-calls',
  description:
    'Harmonize leaked direct SQLite calls onto the repository/IDatabaseAccess pattern, deprecate legacy direct access via an ESLint guard, and backfill test coverage to the diff-coverage gate.',
  whenToUse:
    'Run to migrate leaked direct `.db.prepare/.all/.get/.run/.exec` call sites in src/ (outside src/database and src/repositories) onto the canonical repository layer, classifying intentional sites as KEEP, with per-file verification, adversarial review, and coverage backfill. Pass args.apply=true to actually mutate code (default is a read-only plan).',
  // args:
  //   apply:  boolean  -> false (default) = discover+classify+plan+report only, NO code mutation.
  //                       true            = additionally apply migrations in isolated worktrees + add tests.
  //   scope:  'services' | 'plugins' | 'utils' | 'handlers' | 'all'  -> which tiers to include (default 'services').
  //   files:  string[] -> optional explicit file allow-list, overrides discovery.
  //   guard:  boolean  -> true (default) = also draft the ESLint no-restricted-syntax deprecation guard.
  phases: [
    { title: 'Discover', detail: 'scan src/ for direct DB call sites outside the sanctioned dirs' },
    { title: 'Classify', detail: 'rubric: MIGRATE (CRUD leak) vs KEEP (intentional) per file' },
    { title: 'Plan', detail: 'per MIGRATE file: canonical-pattern migration blueprint + test plan' },
    { title: 'Harmonize', detail: 'apply migration in an isolated worktree, add/extend tests (apply mode)' },
    { title: 'Verify', detail: 'typecheck + lint + affected tests + adversarial diff review (apply mode)' },
    { title: 'Guard', detail: 'draft ESLint rule banning new direct .db access outside sanctioned dirs' },
    { title: 'Report', detail: 'synthesize ready changes, kept sites with justification, coverage delta' },
  ],
}

// ----------------------------------------------------------------------------
// Run config. NOTE: the Workflow `args` channel proved inert in this harness
// (the script never received it), so the knobs live here. Tolerate args if it
// ever arrives (object or JSON string); otherwise use the CONFIG defaults below.
// To re-run in a different mode, edit CONFIG and re-invoke with {scriptPath}.
// ----------------------------------------------------------------------------
const CONFIG = {
  apply: false, // true = mutate code (apply mode); false = read-only plan (SAFE DEFAULT)
  scope: 'services', // 'services' | 'plugins' | 'utils' | 'handlers' | 'all' (ignored when files set)
  guard: true, // true = also draft the ESLint deprecation guard
  files: [
    // Explicit allow-list overrides discovery scope. Empty -> use scope. An explicit list
    // also bypasses the conservative KEEP classifier (forces the listed files to MIGRATE).
    // To apply a batch: set apply:true and list repo-relative paths here.
  ],
}

let _args = args
if (typeof _args === 'string') {
  try {
    _args = JSON.parse(_args)
  } catch {
    _args = null
  }
}
if (!_args || typeof _args !== 'object') _args = {}

const APPLY = (_args.apply ?? CONFIG.apply) === true
const SCOPE = _args.scope ?? CONFIG.scope
const WANT_GUARD = (_args.guard ?? CONFIG.guard) !== false
const _files = Array.isArray(_args.files) ? _args.files : CONFIG.files
const EXPLICIT_FILES = _files && _files.length > 0 ? _files : null

// Directories where direct better-sqlite3 access is SANCTIONED (never flagged).
const SANCTIONED = [
  'src/database/',                       // migrations, seeds, scripts, migrationConfig
  'src/repositories/',                   // the repository layer itself
  'src/main/db/',                        // MainDatabaseService = the IDatabaseAccess impl
  'src/services/kg/DatabaseAccess.ts',   // the abstraction wrapper
]

// Tier -> path predicate, so scope can narrow the blast radius.
const TIER_GLOBS = {
  services: 'src/services/',
  plugins: 'src/plugins/',
  utils: 'src/utils/',
  handlers: 'src/electron/handlers/',
}

const CLASSIFY_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['files'],
  properties: {
    files: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['path', 'siteCount', 'tier', 'classification', 'reason'],
        properties: {
          path: { type: 'string' },
          siteCount: { type: 'integer' },
          tier: { type: 'string', enum: ['services', 'plugins', 'utils', 'handlers', 'other'] },
          classification: { type: 'string', enum: ['MIGRATE', 'KEEP'] },
          reason: { type: 'string', description: 'Why migrate, or why this direct access is intentional.' },
          targetRepository: {
            type: 'string',
            description: 'For MIGRATE: existing or new repository/IDatabaseAccess method that should own these calls. Empty for KEEP.',
          },
        },
      },
    },
  },
}

const PLAN_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['path', 'edits', 'deprecation', 'testPlan', 'risk'],
  properties: {
    path: { type: 'string' },
    edits: {
      type: 'array',
      description: 'Ordered concrete edits to route each direct call through the canonical layer.',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['location', 'change'],
        properties: {
          location: { type: 'string', description: 'function / line anchor' },
          change: { type: 'string', description: 'what the call becomes (repo method or IDatabaseAccess call)' },
        },
      },
    },
    deprecation: {
      type: 'string',
      description: 'How the old direct-call path is retired (removed, @deprecated JSDoc, or delegated).',
    },
    testPlan: {
      type: 'array',
      items: { type: 'string' },
      description: 'Specific test cases (file + scenario) to add/extend to keep diff-coverage >= 80% on changed lines.',
    },
    risk: { type: 'string', enum: ['low', 'medium', 'high'] },
  },
}

const VERIFY_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['path', 'typecheckPass', 'lintPass', 'testsPass', 'reviewVerdict', 'notes'],
  properties: {
    path: { type: 'string' },
    typecheckPass: { type: 'boolean' },
    lintPass: { type: 'boolean' },
    testsPass: { type: 'boolean' },
    reviewVerdict: { type: 'string', enum: ['ready', 'needs-changes', 'reverted'] },
    notes: { type: 'string' },
  },
}

// ----------------------------------------------------------------------------
// Phase 1 — Discover. Read-only scan, one focused agent.
// ----------------------------------------------------------------------------
phase('Discover')
log(`mode=${APPLY ? 'APPLY (mutating)' : 'PLAN (read-only)'} · scope=${SCOPE} · guard=${WANT_GUARD}`)

const scopeGlobs =
  SCOPE === 'all'
    ? Object.values(TIER_GLOBS)
    : [TIER_GLOBS[SCOPE]].filter(Boolean)

const discovery = await agent(
  `You are auditing the PersonalFlow repo for LEAKED direct SQLite access — code that calls SQLite directly
instead of going through the repository / IDatabaseAccess abstraction.

CANONICAL pattern (do NOT flag these): Service -> Repository(extends BaseRepository) -> IDatabaseAccess -> SQLite.
Blessed primitives: BaseRepository.executeQuery/executeQueryOne/executeStatement and IDatabaseAccess.all/get/run/withTransaction.

SANCTIONED directories where direct .db access is LEGITIMATE and must be IGNORED:
${SANCTIONED.map((s) => '  - ' + s).join('\n')}

${EXPLICIT_FILES ? `Restrict your scan to EXACTLY these files:\n${EXPLICIT_FILES.map((f) => '  - ' + f).join('\n')}` : `Restrict your scan to these path prefixes (scope=${SCOPE}):\n${scopeGlobs.map((g) => '  - ' + g).join('\n')}`}

Find every site that does direct SQLite I/O outside the sanctioned dirs: \`.db.prepare(\`, \`.db.all(\`,
\`.db.get(\`, \`.db.run(\`, \`.db.exec(\`, \`.pragma(\`, raw \`new Database(\`, or inline SQL string literals
(SELECT/INSERT/UPDATE/DELETE) executed against a handle.

For each file return: path, siteCount, tier, classification, reason, targetRepository.

CLASSIFICATION RUBRIC — be conservative, KEEP anything intentional:
  MIGRATE  = plain CRUD / query leak that has (or should have) a natural repository home and gains nothing
             from bypassing it. These are the harmonization targets.
  KEEP     = intentional low-level access. Mark KEEP (with reason) for: SAVEPOINT/transaction control
             (TransactionManager), FTS5 / sqlite-vec prepared-statement caches that are perf-critical,
             plugin repositories isolated by ADR (e.g. src/plugins/apple-contacts/** operational metadata),
             pre-initialization handlers that run before services exist, pragma/dbstat statistics, and
             anything in or delegating to the abstraction itself.

Return the structured classification. Read code to justify each call — do not guess. Do NOT edit anything.`,
  { label: 'discover+classify', phase: 'Discover', schema: CLASSIFY_SCHEMA, agentType: 'Explore' },
)

const allFiles = discovery?.files ?? []
// An explicit allow-list means the caller already decided these are harmonization targets.
// Do NOT let the conservative KEEP rubric veto them (it over-keeps FTS/cache-bearing files).
// Force everything discovered to MIGRATE; keep the agent's siteCount/targetRepository hints.
const migrateFiles = EXPLICIT_FILES
  ? allFiles.map((f) => ({ ...f, classification: 'MIGRATE' }))
  : allFiles.filter((f) => f.classification === 'MIGRATE')
const keepFiles = EXPLICIT_FILES ? [] : allFiles.filter((f) => f.classification === 'KEEP')
log(`discovered ${allFiles.length} files · MIGRATE=${migrateFiles.length} · KEEP=${keepFiles.length}`)

// ----------------------------------------------------------------------------
// Phase 2/3/4 — Plan, then (apply mode) Harmonize + Verify, pipelined per file.
// No barrier: a file can be applying while another is still planning.
// ----------------------------------------------------------------------------
phase('Plan')

const planStage = (f) =>
  agent(
    `Design the migration to harmonize direct DB calls in ${f.path} onto the canonical repository/IDatabaseAccess pattern.

Context: ${f.siteCount} direct site(s). Suggested owner: ${f.targetRepository || '(decide — reuse an existing repository method or add one)'}.
Reason it leaks: ${f.reason}

Produce a concrete blueprint:
  - edits: each direct call -> the repository method (preferred) or IDatabaseAccess.all/get/run it becomes.
    If a needed repository method does not exist, specify the new method signature and which repository owns it.
  - deprecation: how the old direct path is retired (remove it, or @deprecated JSDoc + delegate).
  - testPlan: specific test files + scenarios to add/extend so the CHANGED lines clear the 80% diff-coverage gate
    (ADR-014). Prefer extending existing repo/service tests; tests use real in-memory SQLite via vi.unmock('better-sqlite3').
  - risk: low/medium/high (medium+ if it touches transaction semantics, FTS, or shared base classes).

Honor PersonalFlow conventions: snake_case at the SQL/service boundary, ServiceResult envelopes, soft-delete via is_current.
Do NOT edit files — output the plan only.`,
    { label: `plan:${f.path.split('/').pop()}`, phase: 'Plan', schema: PLAN_SCHEMA },
  )

let plans = []
let applied = []

if (!APPLY) {
  // Read-only: just produce plans for every MIGRATE file (concurrent, barrier ok — small set).
  plans = (await parallel(migrateFiles.map((f) => () => planStage(f)))).filter(Boolean)
} else {
  // Apply mode: SEQUENTIAL + IN-PLACE (no worktree isolation). A coordinated multi-file
  // refactor must accumulate in ONE working tree — several plans add methods to shared files
  // (src/repositories/index.ts, EntityQueryRepository, RelationStatsRepository), which
  // concurrent per-file worktrees could not merge cleanly. Sequential also prevents two agents
  // editing a shared file at once. The whole session already runs in an isolated worktree, so
  // these edits land there, not in the user's checkout.
  phase('Harmonize')
  for (const f of migrateFiles) {
    const plan = await planStage(f)
    if (!plan) continue
    const summary = await agent(
      `Apply this DB-harmonization plan. Edit IN PLACE in your current working directory (an isolated
git worktree). CRITICAL PATH RULE: the plan shows OUTER-repo absolute paths
(/Users/olivier/Projects/PersonalFlow/src/...); operate on the SAME repo-relative path under your CWD
instead — use repo-relative paths like src/services/...  Do NOT edit the outer repo checkout.

Route every direct SQLite call through the canonical repository/IDatabaseAccess layer per the blueprint,
retire the legacy direct path, and add the tests in the test plan.

PLAN:
${JSON.stringify(plan, null, 2)}

Requirements:
  - Behavior-preserving. Same SQL semantics, snake_case row shapes, ServiceResult envelopes.
  - Add/extend the tests from testPlan so changed lines clear 80% diff-coverage. Tests use real
    in-memory SQLite via vi.unmock('better-sqlite3').
  - Delete any stale compiled .js sibling the plan flags (it shadows the .ts under vitest).
  - If the plan adds a method to a shared repository/index file, edit that shared file in place too.
Return a one-paragraph summary of exactly what you changed (files + the gist).`,
      { label: `apply:${f.path.split('/').pop()}`, phase: 'Harmonize' },
    )
    const verify = await agent(
      `Verify the DB-harmonization change just applied to ${f.path} in this worktree. Operate on
repo-relative paths under your CWD (an isolated worktree) — never the outer repo. Implementer reported:
${summary}

Run and report honestly:
  - npx tsc --noEmit (delete *.tsbuildinfo first if interface/return types changed) -> typecheckPass
  - npx eslint on the changed files (no pipe to tail; capture the real exit code) -> lintPass
  - the affected unit/integration tests -> testsPass
Then adversarially review the diff: behavior changed? SQL semantics / row shape drift? Legacy path truly
retired (not just shadowed by a stale .js)? new-code coverage actually >= 80% on changed lines?
reviewVerdict: 'ready' only if all gates pass and no behavior change; else 'needs-changes'; 'reverted' if
backed out. Be skeptical — default to 'needs-changes' if uncertain.`,
      { label: `verify:${f.path.split('/').pop()}`, phase: 'Verify', schema: VERIFY_SCHEMA },
    )
    applied.push({ plan, verify })
  }
  plans = applied.map((r) => r.plan)
}

// ----------------------------------------------------------------------------
// Phase 5 — Guard. Draft the ESLint rule that deprecates future direct access.
// ----------------------------------------------------------------------------
let guard = null
if (WANT_GUARD) {
  phase('Guard')
  guard = await agent(
    `Draft (do NOT enable yet) an ESLint guard that DEPRECATES new leaked direct SQLite access so the
harmonization does not regress. PersonalFlow already uses no-restricted-imports / no-restricted-syntax patterns
(see eslint config and the plugin-boundary rules).

Design a \`no-restricted-syntax\` (or a tiny local rule) that flags \`.db.prepare/.all/.get/.run/.exec\` and
\`new Database(\` OUTSIDE the sanctioned dirs:
${SANCTIONED.map((s) => '  - ' + s).join('\n')}
It must NOT fire inside the sanctioned dirs (use an overrides[] block keyed to those globs) and must not break
the current ${keepFiles.length} legitimately-KEPT site(s) — list how each KEEP file is exempted (per-file
override or inline eslint-disable with justification).

Return: the exact ESLint config snippet, the override/exemption strategy, and the message string. Read the
existing eslint config first so the snippet drops in cleanly. Do NOT modify the config — output it for review.`,
    { label: 'eslint-guard', phase: 'Guard' },
  )
}

// ----------------------------------------------------------------------------
// Phase 6 — Report.
// ----------------------------------------------------------------------------
phase('Report')

const readyCount = applied.filter((r) => r.verify?.reviewVerdict === 'ready').length
const needsCount = applied.filter((r) => r.verify?.reviewVerdict !== 'ready').length

return {
  mode: APPLY ? 'apply' : 'plan',
  scope: SCOPE,
  summary: {
    filesScanned: allFiles.length,
    migrateTargets: migrateFiles.length,
    keptIntentional: keepFiles.length,
    applied: applied.length,
    ready: readyCount,
    needsChanges: needsCount,
  },
  migratePlans: plans,
  keepWithJustification: keepFiles.map((f) => ({ path: f.path, sites: f.siteCount, reason: f.reason })),
  appliedResults: applied.map((r) => ({
    path: r.plan?.path,
    verdict: r.verify?.reviewVerdict,
    typecheck: r.verify?.typecheckPass,
    lint: r.verify?.lintPass,
    tests: r.verify?.testsPass,
    notes: r.verify?.notes,
  })),
  deprecationGuard: guard,
}
