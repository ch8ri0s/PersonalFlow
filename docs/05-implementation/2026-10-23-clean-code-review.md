# Clean-code review against Eleven Labs and refactoring.guru

- **Date:** 2026-10-23
- **Code reviewed:** `origin/dev` at `3f01d3d26` (`src/` only, tests/stories/`.d.ts` excluded: 2,341 files, ~280k code lines, 16,210 functions, 435 classes)
- **Sources:** [Eleven Labs — Clean Code](https://eleven-labs.com/blog/clean-code/) (10 principles + SOLID + team practices) and [refactoring.guru](https://refactoring.guru/refactoring/smells) (code-smell catalog: Bloaters, OO Abusers, Change Preventers, Dispensables, Couplers)
- **Method:** a TypeScript-AST scan of every source file (function length, cyclomatic complexity, nesting, parameter lists, class size, delegation ratio, `switch` statements, message chains, normalized function-body hashes for duplication, exports never imported), then a manual read of the worst offenders to separate real smells from deliberate design. Read-only: nothing was changed.
- **Status:** findings + ranked backlog. Items #1 (override → suppressions: 150 violations in 109 files frozen) and #3 (dead hooks, commented exports) landed with this document on `feature/clean-code-quick-wins`; the rest is unscheduled.

## TL;DR

The repo already automates most of what the two sources ask for (size, complexity, nesting and parameter caps; SonarJS duplicate rules; Prettier; diff coverage, mutation testing, madge). The gaps are not missing tools but **holes in the tools that exist**:

1. **One ESLint override block raises the limits to 650 lines/function and complexity 45 for whole directories**: all renderer `hooks/`, `pages/`, `stores/`, and several service folders. The longest functions in the codebase, 400–620-line hooks and components, live there. This single block explains most of the "Long Method" findings.
2. **`@typescript-eslint/no-explicit-any` is off.** The scan counts ~2,230 `any` sites. This is the codebase's biggest Primitive-Obsession / type-safety debt and it has no ratchet.
3. **Duplication escapes `sonarjs/no-identical-functions` because that rule only compares within one file.** There are 58 groups of byte-identical function bodies spread across files, plus 4 orphaned hook copies that nothing imports.
4. **The facades are sanctioned Middle Men** (architecture.md §Facades). But `IntelligenceServiceFacade` has grown to 45 methods and 11 constructor dependencies, which breaks the same doc's rule that "new behavior goes on a specialist, not a growing facade".

The ranked backlog is at the end.

## Scorecard — principle → what enforces it today

| Source principle | Enforced by | Verdict |
| --- | --- | --- |
| KISS / short functions (Long Method) | `max-lines-per-function` 150, `complexity` 15, `sonarjs/cognitive-complexity` 15; `check:components` (100-line functions, ratchet baseline of 41) | **Partial**: the override block raises limits to 650 / 45 for hooks, pages, stores and 6 service paths |
| SRP / Large Class | `max-lines` 500 (400 for `.tsx`) | **Holds at file level** (1 file > 500 code lines in each layer). Class *responsibility* is not measured: see §Large Class |
| DRY | `sonarjs/no-identical-functions`, `no-duplicated-branches` | **Gap**: these rules only look inside one file; 58 cross-file identical bodies remain |
| YAGNI / Speculative Generality | none | Not enforced. See dead exports and phase-placeholder comments |
| Self-documenting code, comments say *why* | review only | **Mostly good**: about 20% comment lines in the backend; sampled comments explain intent. A few roadmap comments have gone stale |
| Few parameters | `max-params` 5 + options-object rule (CLAUDE.md) | **Holds**: only 7 functions exceed 5, all but 3 of them DI constructors |
| Guard clauses / shallow nesting | `max-depth` 5 (7 in override) | **Holds**: maximum observed nesting is 5, in 9 functions |
| Clear error handling | `ServiceResult` convention + typed error codes | **Deliberate divergence** from "prefer exceptions": see §Divergences |
| Remove dead code | `@typescript-eslint/no-unused-vars` (**warn**), `check:legacy` | **Gap**: unused *exports* and orphaned files are not detected |
| Testable code | diff coverage ≥ 80 %, Stryker on hot paths, `check:repo-coverage` | **Strong**, beyond what either source asks |
| Static analysis / typing | ESLint + SonarCloud + TS strict | **Gap**: `no-explicit-any` off |
| Formatting / conventions | Prettier, lint-staged, CLAUDE.md naming rules | **Strong** |
| Logic out of the view (Eleven Labs' `useUsers` example) | `no-restricted-syntax` bans `window.kg` in renderer | **Partial**: 55 `.tsx` components import IPC clients/operations directly (123 hooks do it properly) |
| Boy-Scout rule / continuous refactoring | ratchets: eslint suppressions (`lint:prune`), component baseline, graph-change ratchet | **Strong mechanism**, but the override block has no ratchet |

## Findings by smell

Counts below are from the AST scan. Every file cited was opened to confirm the finding. Paths are relative to the repo root.

### Bloaters

**Long Method.** Across the codebase there are 1,365 functions over 50 lines and 418 over 100. The renderer accounts for 274 of the 418.

| Lines | CC | Function |
| --- | --- | --- |
| 619 | 5 | `SigmaCanvasInner`: `src/renderer/src/components/RelationshipGraph/SigmaGraphCanvas.tsx:48` |
| 603 | 13 | `GmailOnboarding`: `src/renderer/src/pages/onboarding/GmailOnboarding.tsx:50` |
| 547 | 3 | `useDuplicateDetection`: `src/renderer/src/hooks/domain/useDuplicateDetection.ts:58` |
| 541 | 4 | `useExpandCollapseGraph`: `src/renderer/src/hooks/domain/useExpandCollapseGraph.ts:169` |
| 516 | 6 | `VirtualizedContactTable`: `src/renderer/src/components/ContactTable/VirtualizedContactTable.tsx:75` |
| 485 | 1 | `useAppleSync`: `src/renderer/src/components/settings/panels/hooks/useAppleSync.ts:52` |
| 441 | 1 | `useCompanyIntelligence`: `src/renderer/src/hooks/domain/useCompanyIntelligence.ts:44` |

Low cyclomatic complexity combined with 400–600 lines is the signature of a **god hook**. These functions are not tangled; they are bags of independent `useCallback`s and `useEffect`s that share one closure. The refactoring.guru remedy is *Extract Method / Extract Class*; in React that means extracting focused hooks. The repo already learned to do this pure-first (MEMORY: `god-class-split-pure-first`, `stateful-extract-class-over-fn`).

All of these sit under the relaxed override block in `eslint.config.js` (the `files: [...]` list that sets `max-lines-per-function: 650`, `complexity: 45`). Directory-wide exemptions like this do not shrink. The per-violation suppression file used elsewhere does shrink, through `lint:prune`.

The `register*Handlers` functions (e.g. `registerIntelligenceHandlers`, 589 lines, CC 1, `src/electron/handlers/migrated/intelligenceHandlers.ts:13`) are long only because they list `factory.register({...})` calls one after another. That is a table, not a method, and splitting it buys little. The duplication *inside* each entry is the real smell (§Duplicate Code).

**Large Class.** `max-lines` keeps files under 500 code lines, but these classes sit at the ceiling and carry many responsibilities:

| Lines | Methods | Ctor deps | Class |
| --- | --- | --- | --- |
| 723 | 39 | 7 | `AppleContactsSyncService`: `src/plugins/apple-contacts/services/AppleContactsSyncService.ts:72` |
| 660 | 26 | — | `InitializationManager`: `src/main/initialization/InitializationManager.ts:53` |
| 654 | 45 | 11 | `IntelligenceServiceFacade`: `src/services/kg/IntelligenceServiceFacade.ts:85` |
| 652 | 41 | 1 | `MainDatabaseService`: `src/main/db/MainDatabaseService.ts:37` |
| 652 | 30 | 5 | `DuplicationIntelligenceService`: `src/services/kg/intelligence/DuplicationIntelligenceService.ts:39` |

The class lengths are larger than the 500-line file cap because `max-lines` skips comments and blank lines, while the scan counts physical lines.

`AppleContactsSyncService` is also where CLAUDE.md's "plugin constructs a core service" smell lives (`new ConsentService(...)`).

**Long Parameter List.** Under control. Only 7 functions exceed `max-params` 5. Four of them are DI constructors (`IntelligenceServiceFacade` 11, `EntityServiceFacade` 8, `AppleContactsSyncService` 7, `AIWorkflowService` 6). The two `CareerHistoryBackfillService` methods at 6 parameters (`src/services/kg/intelligence/linkedin/CareerHistoryBackfillService.ts:305`, `:385`) are true *Introduce Parameter Object* candidates.

**Boolean flag parameters** (a Long Parameter List variant): there are 180 of them. The strongest case is `fetchContactRelations(contactIds, includeEmails, includePhones, includeCompany, includeMeetingIds)`, with four booleans in a row, at `src/services/kg/contacts/ContactHydrationService.ts:314`. Every call site reads as `(ids, true, false, true, false)`.

**Primitive Obsession.** There are no branded ID types anywhere in `src/`: no `__brand`, no `unique symbol`. Entity, relation and integration IDs are all plain `string`, so passing `fromId` where `toId` belongs type-checks. Together with ~2,230 `any` sites, the type system does far less than TS strict suggests. The heaviest files:

- `src/core/composition/legacyBridge.ts` (36)
- `src/types/serviceManager.ts` (34)
- `src/renderer/src/components/ContactIntelligence/types/contactIntelligenceTypes.ts` (30)
- `src/renderer/src/services/unifiedData/ContactRelationshipsTransformer.ts` (28)
- `src/types/ipc.ts` (26)

The `any` count is a regex over source text (`: any`, `as any`, `<any>`, `any[]`), so treat it as an order of magnitude.

**Data Clumps.** These parameter triples travel together through 6–12 functions each, a sign of a missing type:

- `(fromEntityId, toEntityId, maxDepth)`: 12 functions, preload → hooks → services (`src/main/preload/search.ts`, `src/renderer/src/hooks/domain/useConnectionPath.ts`)
- `(entityId, depth, relationTypes)`: 6 functions (`src/repositories/helpers/RelationQueryHelper.ts`, `RelationGraphRepository`, `RelationRepositoryFacade`)
- `(db, entityService, relationshipService, searchService)`: 9 constructors. This is a de-facto `CoreServices` bundle that the composition root could pass as one port.

### Object-orientation abusers

**Switch Statements.** There are 110 `switch` statements, 41 of them on a type-code (`type`, `status`, `kind`, `entity_type`, `mode`). Most are benign. TS discriminated unions with an exhaustive `switch` are idiomatic and compiler-checked, which removes refactoring.guru's main objection. The ones worth turning into a `Record<Kind, …>` lookup or a strategy registry are the *open* sets that grow with every new entity kind, where *Replace Conditional with Polymorphism* buys the Open/Closed principle:

- `switch(type)` in `src/services/kg/validation/EntityValidationService.ts:38` (8 cases)
- `switch(entityType)` in `src/services/kg/intelligence/InsightsService.ts:603` (9 cases)
- `switch(entityType)` in `src/utils/entityTextUtils.ts:90` (7 cases)
- `switch(type)` in `src/renderer/src/components/RelationshipGraph/entityIcons.ts:19` (8 cases)

Adding a new entity kind (ADR-0050, hidden kinds) means editing all of these. That is *Shotgun Surgery*, below.

**Refused Bequest / inheritance.** 157 of 435 classes use `extends`. 55 extend `BaseService`, and there are three base families: `BaseService`, `BaseServiceDB`, `DatabaseService`/`DatabaseServiceBase`. MEMORY already records the cost (`abstract-base-stub-tax`). This review did not sample further; it is a candidate for a focused follow-up rather than a finding.

### Change preventers

**Shotgun Surgery.** Two recurring patterns:

- **New entity kind**: the type-code switches above, plus `contracts/`, Zod schemas and transformers. ADR-0050's single hidden-kinds list is the right direction and could be extended to a per-kind descriptor.
- **New IPC channel**: handler + security allowlist + preload + contract snapshot + typed client (architecture.md AD rule). This is accepted and checked by `validate:ipc`, so it is not a defect, but it is the largest fan-out in the codebase.

**Divergent Change.** `IntelligenceServiceFacade` (45 methods) and `InitializationManager` (26 methods, 660 lines) change for unrelated reasons: AI provider, enrichment, LinkedIn, suggestions in one case; every subsystem's boot order in the other.

### Dispensables

**Dead code (verified).**

- **Four orphaned hook copies** under `src/renderer/src/hooks/`: `useAnalytics.ts`, `useAsync.ts`, `useDeleteConfirmation.ts`, `useSettingsSearch.ts`. Each has a newer twin in `hooks/app/` or `hooks/ui/`, and `hooks/index.ts` re-exports only the twins. A grep of `src/` and `tests/` finds no import of the root copies. Their bodies are near-identical to the twins, so they also inflate the duplication count. Note: the fifth root/subfolder pair, `useUnifiedData.ts`, **is** imported and must stay.
- **`src/renderer/src/components/ContactDetail/index.ts`**: 13 commented-out `export` lines, held as "Phase 3/5/7" placeholders. Eleven Labs' rule applies directly: git keeps the history.

**Dead exports (unverified, noisy).** The scan found 2,142 of 7,303 named exports whose name is never imported or re-exported anywhere in `src/`. That number is an overestimate: it includes migration `up`/`down` (loaded dynamically), public types, and names imported only by tests. The clusters still worth a real tool (knip or ts-prune) and a human look:

- `src/contracts/dedup/duplicate-detection.contract.ts` and `merge-operations.contract.ts`: 27 unreferenced schemas each
- `src/types/bulkImport.ts` (25)
- `src/types/graph.ts` (22)
- `src/utils/test-utils.tsx` (13 helpers that no test imports by name)

**Duplicate Code.** There are 58 groups of byte-identical bodies (after whitespace and comment normalization) across different files, about 1,050 duplicated lines. Excluding migrations, which must be self-contained (MEMORY `migrations-must-be-self-contained-native-esm`), the ones that matter:

| What | Copies |
| --- | --- |
| `rowToEntity(row: any): Entity` | 3 identical: `src/services/kg/search/FullTextSearchService.ts:337`, `src/services/kg/search/duplicateSearch/scoring.ts:159`, `src/services/kg/search/helpers/RowTransformers.ts:13`. The comment in `scoring.ts:156` says it is "kept distinct", but its body matches the other two. MEMORY `entity-row-transformers-differ` warns that *some* variants really differ, so collapse only the identical ones. |
| Levenshtein distance | `src/renderer/src/components/ContactIntelligence/utils/contactIntelligenceUtils.ts:295`, `src/utils/companyExtraction.ts:243`, `src/services/kg/search/helpers/StringSimilarityHelper.ts:22` |
| `batchCheckRelationExists` | `src/services/kg/relationship/RelationshipHelperService.ts:598` (private) and `src/services/kg/relationship/RelationshipQueryService.ts:344` (39 lines each) |
| `rowToRelation` | `src/services/kg/relationship/helpers/RelationDatabaseHelper.ts:139`, `src/services/kg/search/helpers/RowTransformers.ts:36` |
| `isElectron` | `src/database/sqliteLoader.ts:17`, `src/utils/environmentDetection.ts:25` |
| `getRateLimitInfo` | same shape in `GmailConnector`, `LinkedInConnector`, `LinkedInDmaConnector`. A *Pull Up Method* into `BaseDataConnector` |
| Table-action handlers | same shape in `hooks/useCompaniesTableActions.ts`, `hooks/useContactTableActions.ts`, `ui/useTableActions.ts`. The generic `useTableActions` exists, but the two entity-specific hooks re-implement it |
| `SERVICE_UNAVAILABLE` guard | `if (!services.x) return { success:false, error:'… not available', code:'SERVICE_UNAVAILABLE' }` repeated **198 times in 49 handler files**. `IPCHandlerFactory.register` could take the required service and short-circuit, which deletes about 1,000 lines of boilerplate |

**Comments.** Comment lines make up about 20 % of backend files and 13 % of renderer files. The sampled comments are mostly *why* comments: MEMORY rule references, ADR pointers, trap warnings. That is the kind both sources endorse. One recurring *how/roadmap* pattern rots: plan-step labels such as "Architecture Correction Plan — Step 3" (`src/services/kg/EntityProjectionService.ts`) and "Phase N" placeholders. Commented-out code is rare (about 30 lines repo-wide, half in `ContactDetail/index.ts`).

### Couplers

**Middle Man.** Ten classes delegate at least 70 % of their methods straight to a collaborator:

- `RelationRepositoryFacade` (37/37)
- `RelationshipServiceFacade` (38/41)
- `EntityRepositoryFacade` (35/38)
- `IntelligenceServiceFacade` (35/45)
- `SearchServiceFacade` (26/29)
- `AISuggestionRepositoryFacade` (23/24)

These facades are the **sanctioned** boundary (architecture.md: "Facades … New behavior goes on a specialist, not a growing facade"), so refactoring.guru's *Remove Middle Man* does not apply as such. The actionable part is the rule's second half. `IntelligenceServiceFacade` holds 10 non-delegating methods and 11 dependencies, which means behavior has been accumulating on the facade.

**Message Chains.** None of concern. All 9 chains of depth 6 or more are fluent string `.replace()` pipelines (e.g. `src/shared/matching/normalize/Name.ts:362`) or builders.

**Feature Envy / Inappropriate Intimacy.** One AD-5 tension. `src/services/transformers/entityToContact.ts:93` (`transformEntityToContact`, CC 39, the second most complex function in the codebase) converts snake_case to camelCase inside the service layer, through `EntityProjectionService`. AD-5 says conversion belongs at the bridge. It also does a per-entity DB fetch when contacts are not pre-hydrated (`fetchRelatedEntities` for Email and Phone). This was centralised on purpose ("Architecture Correction Plan — Step 3"), so the right next step is an architecture decision, not a quick fix.

### Logic in the view (Eleven Labs §components)

Of renderer files that import `ipc/clients` or `ipc/operations`, 123 are hooks, as intended, and **55 are `.tsx` components**. 23 components `await` an IPC client inside a `useEffect`. Examples include the onboarding pages (`GmailOnboarding.tsx` also carries two `TODO(ipc-migration)` lint disables) and several settings panels. Moving each into a `useX` hook is the article's exact `useUsers` refactoring.

## Divergences from the sources (deliberate, keep)

- **Exceptions vs result objects.** Eleven Labs prefers exceptions to error codes. PersonalFLOW standardises on `ServiceResult` with typed `code`s across IPC (268 files) and still throws inside services (864 `throw new`, 36 custom `Error` subclasses). This is a sound fit for an IPC boundary, where exceptions do not serialize. Keep it. MEMORY already covers its traps (`catch-after-serviceresult-is-dead`, `service-result-not-discriminated`).
- **Facades as Middle Men.** Covered above. They are the stable seam for handlers and plugins.
- **Exhaustive `switch` over closed unions.** Compiler-checked. Refactoring.guru's polymorphism remedy targets open sets only.
- **Self-contained migrations.** Duplicated `safeTableRecreate` and `normalizeValue` inside migrations is required for replayability. Do not deduplicate.

## Ranked backlog

The ranking weighs leverage against risk. Effort: S = under half a day, M = 1–3 days, L = a sprint or more.

| # | Item | Smell / principle | Effort | Why this rank |
| --- | --- | --- | --- | --- |
| 1 | **Replace the directory-wide relaxed ESLint override with per-violation suppressions.** Generate the current violations into the suppression file, restore the normal limits (150 lines / complexity 15) for those globs, and let `lint:prune` ratchet them down. | Long Method, Boy-Scout | S | One config change turns a permanent exemption into a burn-down; it caps every god hook immediately |
| 2 | **Turn on `no-explicit-any` as `error` with a suppression baseline** (same mechanism). Start with `legacyBridge.ts` and `types/serviceManager.ts`. | Primitive Obsession, typing | S (gate) + L (burn-down) | Stops new `any` today at no cost to existing code |
| 3 | **Delete the 4 orphaned root hooks and the commented exports in `ContactDetail/index.ts`.** | Dead Code | S | Verified zero importers; pure deletion |
| 4 | **Add a `requires` service option to `IPCHandlerFactory.register`** and remove the 198 hand-written `SERVICE_UNAVAILABLE` guards. | Duplicate Code | M | About 1,000 lines gone; keeps handlers "thin" as AD rule demands; mechanical once the option exists |
| 5 | **Collapse identical pure helpers**: the identical `rowToEntity` copies, `rowToRelation`, Levenshtein into `src/shared/matching`, `isElectron`, `batchCheckRelationExists`, connector `getRateLimitInfo` pulled up to `BaseDataConnector`. | Duplicate Code | S–M | Low risk (identical bodies); respect `entity-row-transformers-differ` |
| 6 | **Split the top god hooks/components** (`useDuplicateDetection`, `useExpandCollapseGraph`, `useAppleSync`, `useCompanyIntelligence`, `SigmaCanvasInner`, `GmailOnboarding`) into focused hooks, pure helpers first. | Long Method, Large Class, SRP | M each | Becomes mandatory once #1 lands; do one per PR |
| 7 | **Move IPC calls out of the 55 components into hooks**, starting with the 23 that fetch in `useEffect` and the two `TODO(ipc-migration)` disables. | Logic in view, Feature Envy | M | Directly the article's `useUsers` example; improves testability |
| 8 | **Shrink `IntelligenceServiceFacade`**: move its 10 behavior methods to specialists and pass core services as one port to cut the 11-dependency constructor. Apply the same to `AppleContactsSyncService` and inject `ConsentService` instead of constructing it. | Large Class, Divergent Change, DIP | M–L | Enforces architecture.md's own facade rule |
| 9 | **Introduce branded ID types** (`EntityId`, `RelationId`) at the repository boundary, and parameter objects for the `(fromEntityId, toEntityId, maxDepth)` / `(entityId, depth, relationTypes)` clumps and for the 4-boolean `fetchContactRelations`. | Primitive Obsession, Data Clumps | M | Prevents a whole class of swapped-argument bugs; can be adopted one module at a time |
| 10 | **Decide on AD-5 for `transformEntityToContact`**: keep projection in services (and amend AD-5) or move it to the bridge; split its CC 39 either way. | Feature Envy, Long Method | M (needs ADR) | Architectural question, not a quick fix |
| 11 | **Per-kind descriptor for open type-code switches** (validation, insights, text, icons). | Switch Statements, Shotgun Surgery, OCP | M | Pays off at the next new entity kind |
| 12 | **Run knip (or ts-prune) once** to turn the 2,142 by-name "unreferenced exports" into a verified list; start with `src/contracts/dedup/*`. | Dead Code, YAGNI | S to run, M to act | The heuristic count is too noisy to act on directly |
| 13 | Promote `@typescript-eslint/no-unused-vars` from `warn` to `error`. | Dead Code | S | Warnings never block, so they accumulate |

## Reproducing

The scan scripts are not committed; they lived in the session scratchpad. They can be rebuilt from the method line above (TypeScript compiler API plus a Node aggregation script). The numbers depend on the following heuristics:

- **Function length:** physical lines, so it is larger than ESLint's figure, which skips comments and blank lines.
- **Cyclomatic complexity:** counts `&&`, `||` and `??`.
- **Duplication:** md5 of the function body after whitespace and comment normalization. Functions shorter than 8 lines are ignored.
- **Unreferenced exports:** matched by name only.

If any of these metrics should be tracked over time, adding the scanner to `scripts/` with a baseline is a small follow-up.
