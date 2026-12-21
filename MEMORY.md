# MEMORY.md — PersonalFLOW lessons ledger

> The append-only lessons ledger mandated by `CLAUDE.md` ("after any user
> correction, update MEMORY.md with a rule that prevents repeating the mistake").
>
> **How the Facts-First pipeline uses this file — the loop closes here:**
>
> - **Feed-back (Frame / Contract beat):** the pipeline reads the lessons below
>   as a _known-gotchas checklist_ the contract-check gate must clear before code.
> - **Capture (self-review beat):** at the tail of each slice, any new lesson —
>   a drift fix, a CI surprise, a convention trap — is appended here in the
>   **same PR** (never "next sprint").
>
> Lean by design: 1–3 preventive rules per slice. The heavy per-epic
> retrospective (`bmad-retrospective` → `_bmad-output/.../epic-N-retro.md`)
> stays an opt-in BMAD-engine extra; this file is the always-on, engine-agnostic
> minimum.
>
> Format per lesson: **Trigger** (when it bites) · **Rule** (do this) · **Evidence**.

---

## 2026-06-01 · Story 40.4 (PR #487, native pipeline POC)

### [ipc/preload] `window.kg.system` is a function, not a namespace

- **Trigger:** exposing a new `kg:<domain>:*` channel to the renderer.
- **Rule:** `window.kg.system` is already the `kg:system:operation` **function**.
  New system channels expose as `window.kg.<name>()` on the **root** `kg` object
  (`src/main/preload.ts`), not under `window.kg.system.<name>`. Read the preload
  root before writing any DevTools/contract access path.
- **Evidence:** drift caught + reconciled in the same commit; `contract.md` drift note.

### [ipc/tests] A new IPC channel turns TWO tests red — reconcile both in the same PR

- **Trigger:** adding any `factory.register({ channel })`.
- **Rule:** expect (a) `tests/unit/architecture/ipc-contract-integrity.test.ts`
  channel snapshot — update with `vitest -u` and verify the diff is **only** your
  channel; and (b) the handler file's "register all N handlers" count (e.g.
  `systemHandlers.test.ts`). Add a registration assertion for the new channel too.
- **Evidence:** PR #487 — snapshot diff was exactly `+ "kg:system:storageStats"`.

### [testing] Keep SQLite logic native-module-free so red→green runs without a rebuild

- **Trigger:** unit-testing code that reads SQLite when `better-sqlite3`'s native
  build may be absent (e.g. `npm ci --ignore-scripts`).
- **Rule:** import `better-sqlite3` as a **type only**, split pure compute from the
  DB read, and test via a mock db handle (`{ pragma, prepare }`). Red→green then
  needs no `npm run rebuild:node`.
- **Evidence:** `src/electron/handlers/migrated/storageStats.ts` compute/read split.

### [conventions] snake_case across IPC, camelCase for the method name

- **Trigger:** defining a data shape that crosses the IPC boundary.
- **Rule:** payload fields are snake_case (`total_db_bytes`); the renderer-facing
  method is camelCase (`storageStats`). (Reaffirms CLAUDE.md.)
- **Evidence:** PR #487.

## 2026-06-02 · PR #493 (pipeline scaffolding + CI coverage gate)

### [sonar] SonarCloud's server enforces SonarJS rules local ESLint omits

- **Trigger:** new code that `npm run lint` passes but Sonar flags (e.g. a new `.sort()`).
- **Rule:** `eslint .` carries only a subset of `eslint-plugin-sonarjs`; the
  SonarCloud server ruleset is larger. `Array.prototype.sort()` on non-strings
  needs an explicit comparator (**S2871**) or Sonar drops Reliability to **D** and
  **fails the quality gate**. Use e.g. `.sort((a, b) => a[0].localeCompare(b[0]))`.
- **Evidence:** PR #493 — `diff-coverage.cjs` S2871 Reliability-D gate failure.

### [ci/coverage] Never run `--coverage` on the blocking renderer test suite

- **Trigger:** wiring a coverage run into a CI job that runs the full renderer
  (happy-dom + `userEvent`) unit suite.
- **Rule:** v8 coverage instrumentation slows the suite enough that
  timing-sensitive `userEvent.type` / `waitFor` tests flake (scrambled input,
  `waitFor` timeouts). Run coverage in a **separate, non-blocking** job
  (`continue-on-error`, `--retry`, `|| true`); keep the blocking `tests` job
  uninstrumented. lcov is emitted regardless of test pass/fail.
- **Evidence:** PR #493 — `CompanyModal.test.tsx` flaked 4× under coverage; fixed
  by isolating coverage into the `coverage-gate` job.

### [audit] Inventory audits must read the integration branch, not your worktree

- **Trigger:** auditing any repo-wide registry or inventory — epic lists,
  `sprint-status.yaml`, route tables, migration sets — from whatever checkout
  you happen to be sitting in.
- **Rule:** a worktree can be **hundreds of commits behind `origin/dev`**, and a
  truncated inventory looks exactly like a complete one — nothing errors, the
  files simply stop early. Fetch, then read the integration branch directly
  (`git show origin/dev:<path>`, `git ls-tree -r origin/dev`) and cross-check
  against `git log --all`. Also check **more than one source**: registries
  disagree with each other. And when judging whether work shipped, verify **by
  content**, not reachability — a squash-merged PR leaves its story commits
  unreachable from `dev` even though the code is there.
- **Evidence:** 2026-09-02 — an epic-registry audit run from a worktree 121
  commits behind `origin/dev` reported "highest epic = 61". Reality on `dev`:
  epic files through **68**, with Epic 65 already shipping. `epics/index.md`
  stopped at 62 while `sprint-status.yaml` stopped at 62 and the files went to
  68; Epic 65's Phase 1 was on `dev` only via squash `bd7e479fc`, so
  `--contains` would have called five shipped stories unstarted.

## 2026-09-07 · CodeGraph replaced GitNexus

### [code-intel] GitNexus is gone; use CodeGraph

- **Trigger:** locating callers/callees, blast radius, or "how does X work" before an edit.
- **Rule:** Do **not** search for a `gitnexus` MCP or `.claude/skills/gitnexus/`.
  Live instructions are `AGENTS.md` → Code Intelligence and `CLAUDE.md` →
  CodeGraph. Use `codegraph_explore` (MCP) or `codegraph explore` / `codegraph
node` (CLI). Run `codegraph sync` after pull or at session start; a stale
  index returns "no indexed file matches" instead of erroring. Confirm negative
  claims with grep. Cursor session rules can still inject an old GitNexus block
  — re-read `CLAUDE.md` / `AGENTS.md` on disk rather than trusting that snapshot.
- **Evidence:** 2026-09-07 — follow-up work reported "GitNexus MCP not wired"
  after the repo had already switched to CodeGraph (`codegraph status`: ~39k
  nodes). The live files were already updated; the agent followed a stale
  always-applied rule blob.

## 2026-10-18 · Story 40.1 (entity-write inventory)

### [audit] A SQL-writer inventory built from single-line grep misses the main writers

- **Trigger:** inventorying every code path that writes a column (e.g. "who writes `entities.properties`?").
- **Rule:** Do not trust `rg "UPDATE entities SET"`. The real writers use
  multi-line template SQL (`UPDATE entities\n SET …`) or a dynamic
  `SET ${setClause}`. Scan multi-line, cut each SET clause at its `WHERE`,
  and keep the scan as a guard test so the inventory cannot rot
  (`tests/unit/architecture/entity-write-inventory.test.ts`).
- **Evidence:** 2026-10-18: the story's command found 3 hits (two migrations
  and `DedupeKeyService`); the multi-line pass found 7, including the only
  production choke point, `EntityUpdateService.performUpdate`.

## Story prose can claim a UI that never existed (slice 1-reconnect-ui, 2026-10-18)

- **Rule:** before scoping a "wire the existing UI" story, grep the renderer for the
  consumer. Story 55.2 said "the dead call in `useConnectionRecommendations.ts:77`
  / the tab already exists"; neither file existed, so the slice built the whole
  consumer (hook, list, tab, en+fr keys).
- **Evidence:** `connectionRecommendationTypes.ts` header already recorded that
  `EngagementSuggestionsTab` never existed; the typed client and type were the only
  renderer pieces.

## 2026-10-18 · Story 40.2 (field_update observations)

### [tests] `vitest run --silent <path>` swallows the path

- **Trigger:** running a subset of tests quietly, especially with `--coverage` for `coverage:diff`.
- **Rule:** Write `--silent=true` (or put `--silent` last). In vitest 4,
  `--silent` takes a value, so `--silent tests/unit/x` parses as
  `--silent=tests/unit/x` and either errors out or runs the whole suite
  without writing `coverage/lcov.info`. `coverage:diff` then reports "no
  changed in-scope source files" (diff not committed yet) or reads a stale lcov.
- **Evidence:** 2026-10-18: a 40.2 coverage run printed vitest's
  `Unexpected value "--silent=tests/unit/services/kg/audit"` error, and no
  lcov was produced until the flag became `--silent=true`.

## 2026-10-18 · Typed records slice 1a (ADR-0047 / ADR-0048)

### [ipc/renderer] `createIPCClient` joins namespace and method with ONE colon

- **Trigger:** adding a renderer client for a channel with more than two
  segments after the prefix (`kg:attribute:option:upsert`, `kg:attribute:value:set`).
- **Rule:** the Proxy builds `${namespace}:${method}`, so a method name cannot
  carry a colon. Give each deeper family its own client
  (`createIPCClient('kg:attribute:option')` → `.upsert`) and pin every channel
  name in a client test that asserts `window.kg.invoke`'s first argument.
- **Evidence:** `tests/unit/renderer/ipc/recordsClients.test.ts` pins all nine
  slice channels against the handler names in `recordsHandlers.ts`.

### [merge] `EntityMergeService.ts` sits at the 500-line ESLint cap

- **Trigger:** adding one more merge-time step to both merge paths.
- **Rule:** do not add a second call per path; widen the existing helper call
  instead. Slice 1a folded interaction re-homing and custom-value carry-over
  into `rehomeDuplicates()` (`merge/carryOverAttributeValues.ts`), which cost
  one argument per call site instead of eight lines.
- **Evidence:** the two separate `carryOverAttributeValues` calls took the file
  to 507 lines (`max-lines`); the combined helper keeps it under 500.

### [tests/e2e] A migration that creates a table turns `resetTestState.tableCoverage` red

- **Trigger:** any new `CREATE TABLE` under `src/database/migrations/`.
- **Rule:** classify the table in
  `tests/unit/handlers/resetTestState.tableCoverage.test.ts` (wiped / preserved /
  virtual / migration-internal) in the same commit. Run all of
  `tests/unit/handlers` before the PR, not only the handler file you touched:
  the guard lives there and a hand-picked file list skips it.
- **Evidence:** slice 1a's four satellites failed the guard on the full unit
  run after a narrower "affected" run had passed; all four are user data, so
  they went into `WIPED_TABLES`.

## 2026-10-18 · Story 11.2 (relationship strength score)

### [scheduler/events] A repository built in many places needs a module-level event port, and its listener fires before commit

- **Trigger:** a background loop must react to writes made through a repository
  that is constructed in several places (`ContactInteractionRepository` is built
  by the repository manager, handlers and the calendar plugin).
- **Rule:** do not thread the scheduler into each construction site. Emit from the
  one write choke point through a tiny module-level listener set
  (`contactInteractionEvents.ts`), only when the INSERT really created a row
  (`info.changes > 0`, not on a conflict no-op), and isolate listener exceptions.
  The event fires before any enclosing transaction commits, so the consumer must
  debounce (the score scheduler waits 30 s) rather than read immediately.
- **Evidence:** `RelationshipScoreScheduler` + `ContactInteractionRepository.insertEvent.test.ts`.

### [tests] Adding a renderer client import to a shared component breaks page tests that partially mock `ipc/clients`

- **Trigger:** mounting a new component that imports a client from `ipc/clients`
  inside `ContactDetailLoadedView` or the contacts table.
- **Rule:** vitest's strict mock factories throw on a missing export, so
  `tests/unit/pages/ContactDetail.test.tsx` (28 tests) went blank. Stub the new
  component at its barrel in that page test (and assert the stub renders) instead
  of growing every partial `ipc/clients` mock.
- **Evidence:** the `RelationshipStrength` barrel mock in `ContactDetail.test.tsx`.

### [tooling] Never run prettier on whole directories to format new files

- **Trigger:** `prettier --write src/services/kg ...` to tidy a slice's files.
- **Rule:** it silently reformats dozens of unrelated files already on the base
  branch. List the new files explicitly, or `git checkout --` the strays before
  committing.

## 2026-10-18 · Story 80.1 (graph-change port)

### [transactions] An AsyncLocalStorage scope only sees nesting within one async chain

- **Trigger:** buffering side effects (graph-change emission, audit flush) until a `TransactionManager.withTransaction` commits.
- **Rule:** The scope opened per attempt nests correctly for transactions started _inside_ the callback (inner COMMIT hands its buffer to the parent; inner ROLLBACK drops only its own). Two async transactions started from _unrelated_ chains are separate scopes even when SQLite turns the second `BEGIN` into a SAVEPOINT of the first (shared depth counter, see `async-tx-shared-depth-counter`), so each delivers on its own release. Do not treat after-commit delivery as a durability guarantee across interleaved transactions; serialise the family instead. Open one scope per retry attempt, and discard it in the same `catch` that rolls back — a failed COMMIT throws after the callback returned.
- **Evidence:** `src/services/kg/graphChange/graphChangeScope.ts` header; `tests/unit/services/kg/graphChange/afterCommitGraphChangePort.test.ts` (AC-005, AC-014).

## 2026-10-18 · Story 11-3 (record timeline)

### [kg/data] A KG entity kind can have several property shapes — read every writer's keys

- **Trigger:** reading `entities.properties` for a kind that more than one path writes, such as a `Meeting`.
- **Rule:** before you write a JSON path, list every writer of that kind and the keys each one stores. `MeetingProperties` (calendar sync) documents `startAt` and `externalId`. The KG `EntityService` path validates `title` and `start_time`, and it snake-cases data keys, so `externalId` is stored as `external_id`. Read every variant with `COALESCE`, and pin each variant with a fixture that uses the writer's real output, not the documented type.
- **Evidence:** 2026-10-18. The timeline's meeting/interaction dedup passed against a hand-seeded `externalId` fixture but failed on the KG harness. There the real `createEntity` stored `external_id`, and it also rejected a calendar-shaped Meeting that had no `title`/`start_time`.

## 2026-10-18 · M9 tasks (slice m9-1 due-date parser)

### [parsing] A lazy prefix plus an optional single-letter token eats the end of the word before it

- **Trigger:** a regex like `^(.*?)\s*(?:at\s+|t)?\s*(\d{1,2}):(\d{2})$` meant to accept an ISO `T` ("2026-07-04T14:30") and "at 9:05".
- **Rule:** The lazy group stops at `sa`, the optional `t` takes the last letter of "sat", and "sat 9:00" parses as unknown. Anchor the ISO separator with a lookbehind on a digit (`(?<=\d)t`) and require whitespace for the word forms. Add a test whose weekday ends in the separator letter.
- **Evidence:** caught by the "sat 9:00" test written after the first green run; the original 18 tests all passed.

## 2026-10-18 · M9 tasks (slice m9-2 Task entity + task_for)

### [graph] A new entity kind that must stay out of the graph needs the exclusion at every traversal site, and one real-SQLite test that wires them all

- **Trigger:** adding a kind/relation (`Task`, `task_for`) that lives in `entities`/`relations` but must not appear in graph views, path finding, network stats, dedup or global search.
- **Rule:** There is no single chokepoint. Traversal reads `relations` in about a dozen independent places (`NetworkCTEQueryBuilder`, `EntityNetworkQueryBuilder`, `RelationQueryRepository.getGraphEdgesForEntities`, `RelationStatsRepository`, `GraphConnectionRepository` (7 CTEs), `NetworkSearchService.fetchEntityRelations` and `getConnectionsForPathFinding`, `RelationshipNetworkService.traverseRelations/findPath`) and entities in the three search paths (`searchScored`, FTS and its LIKE fallback, semantic). Do NOT filter inside `RelationRepository.getEntityRelationsByDirection`: merge uses it and must still carry the relation to the survivor. Keep the list in `src/types/kg/hiddenKinds.ts` and add one integration test (`tests/integration/kg/task-graph-exclusions.test.ts`) with a fixture whose only A-B route is through the hidden kind.
- **Evidence:** the fixture failed 11 of 12 tests before the patches; `EntityNetworkQueryBuilder` stayed unpatched until a dedicated assertion was added (the first 12 tests did not touch it).

## 2026-10-18 · M9 tasks (slice m9-3 reminder scheduler)

### [testing] A main-process scheduler needs its Electron surface behind a port; the global electron mock lacks Notification and powerMonitor

- **Trigger:** unit-testing code that imports `Notification` or `powerMonitor` from `electron` (`tests/setup/vitest.setup.base.ts` mocks only app, ipc, dialog, safeStorage, net, shell).
- **Rule:** Keep the scheduler pure (ports for tasks, notifier, Activity Center, watermark; `createTaskReminderRuntime.ts` has no electron import) and bind Electron in one thin file. A per-file `vi.mock('electron')` is pre-empted by the global `Module.require` patch, but `Object.assign(electronNamespace, { Notification, powerMonitor })` on `import * as electron from 'electron'` works because named imports resolve at access time.
- **Evidence:** `tests/unit/electron/taskReminders.test.ts`.

### [scheduling] "Missed while closed" needs a persisted watermark, not per-task state

- **Rule:** Fire reminders with `reminder_at` in `(watermark, now]` and advance the watermark to `now` after each pass. It makes firing idempotent across restarts and defines the boot-time collapse ("N tasks overdue") without writing to the task (a task write would re-trigger the scheduler and broadcast `kg:change`). Clamp the timer to 2^31-1 ms and re-evaluate when it fires early.
- **Evidence:** `TaskReminderScheduler.test.ts` ("does not fire the missed reminders a second time", "never arms a timer longer than the setTimeout limit").

## 2026-10-18 · M9 tasks (slice m9-4 UI)

### [ui] A plain-letter shortcut cannot reuse the shell's chord rules

- **Trigger:** adding `t` (new task) to `useShellShortcuts`, whose ⌘K / ⌘⇧A chords deliberately fire from any target, text fields included.
- **Rule:** Keep the single `window` listener, but match the letter separately (`matchNewTaskShortcut`): no modifiers (Shift included), no key repeat, not `defaultPrevented`, not in `input` / `textarea` / `select` / `contenteditable` / `role=textbox`, and not while `selectModalOpen` (any modal or the palette). Do not widen `matchShellShortcut`: `CommandPalette` relies on it returning only `'commandPalette'`.
- **Evidence:** `tests/unit/hooks/ui/useShellShortcuts.test.ts` ("t - new task").

### [ui] A new live-view entity kind needs its `kg:change` subscription type added by hand

- **Rule:** The handler broadcasts `entityType: 'task'` (lowercased). `dataService.subscribe` only accepts `SubscribableEntityType`, so `'task'` had to be added next to `'tag'` in `UnifiedDataFacade.types.ts`; the backend `kg:subscribe` is a no-op, so nothing else is needed. Server-computed fields that depend on "today" (the due `bucket`) belong on the record, so every view groups identically.
