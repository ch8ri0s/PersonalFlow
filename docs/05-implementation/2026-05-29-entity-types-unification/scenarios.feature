# Gherkin scenarios — Two Entity Types Unification
#
# Beat 2 (Contract) artifact. Each scenario lifts one verifiable claim
# from the Frame doc + contract sketch into executable form. Scenarios
# are grouped by outcome; specific developer-observable assertions are
# concrete (no placeholders like "a developer" or "valid data").
#
# Tribe: PersonalFlow · Slice: 2026-05-29-entity-types-unification ·
# Owner: Olivier · Baseline commit: 7733ed92
#
# Conventions specific to this slice (a type-system contract, not an
# HTTP API):
#   - User role is "Alex, a PersonalFlow backend engineer".
#   - "Run X" steps invoke the CLI tool named (tsc, vitest, eslint, grep).
#   - "The diff" refers to the slice's PR diff against `dev` at 7733ed92.
#   - Scenario Outlines collapse the 12 cast-site assertions into one
#     table; the §4 cast-disposition table in contract-sketch.md is the
#     authority for the Examples rows.

Feature: PersonalFlow Entity type is a single canonical shape
  As Alex, a PersonalFlow backend engineer,
  I want to import the `Entity` type from any service or repository
  So that I can pass entities across layers without writing
  `as unknown as Entity` casts and so the TS compiler enforces the
  Knowledge Graph storage shape end-to-end.

  Background:
    Given the slice branch is `feature/entity-types-unification`
    And the baseline commit on `dev` is `7733ed92`
    And the canonical Entity is declared at `src/types/kg/entity.types.ts:41`
    And the deleted Entity was declared at `src/repositories/interfaces/IEntityRepository.ts:21`

  # ── Happy path — single canonical definition ────────────────────────────
  Scenario: Exactly one `Entity` type symbol exists after the slice
    Given Alex has merged the slice
    When she runs `grep -rn "^export interface Entity\b" src/`
    Then the output contains exactly 1 line
    And that line is `src/types/kg/entity.types.ts:41:export interface Entity {`

  Scenario: `IEntityRepository.ts` keeps its 5 non-Entity exports
    Given Alex inspects `src/repositories/interfaces/IEntityRepository.ts` after the slice
    When she counts the top-level `export` declarations
    Then the file exports exactly: `EntityData`, `EntitySearchOptions`, `EntityCreateData`, `EntityUpdateData`, `IEntityRepository`
    And the file does not export a symbol named `Entity`

  # ── Happy path — 9 simple cast removals ─────────────────────────────────
  Scenario Outline: Each "Remove" cast disposition is applied to its site
    Given the file <file> existed at the baseline with an `<cast>` on line <line>
    When Alex inspects the file after the slice
    Then no `as Entity` or `as unknown as Entity` cast remains anywhere in that file
    And `npx tsc --noEmit` succeeds on the file

    Examples: Cast sites with disposition "Remove"
      | file                                                                                  | line | cast                                |
      | src/services/kg/EntityServiceFacade.ts                                                | 453  | as unknown as Entity[]              |
      | src/services/kg/embedding/EmbeddingMetrics.ts                                         | 40   | as unknown as Entity[]              |
      | src/services/kg/embedding/EmbeddingBackfillService.ts                                 | 117  | as unknown as Entity                |
      | src/services/kg/workflows/helpers/BulkImportDuplication.ts                            | 65   | as unknown as Entity                |
      | src/services/kg/search/SemanticSearchService.ts                                       | 229  | as unknown as Entity                |
      | src/services/kg/search/SemanticSearchService.ts                                       | 362  | as unknown as Entity \| null        |
      | src/services/kg/search/NetworkSearchService.ts                                        | 255  | as unknown as Entity                |
      | src/services/kg/search/NetworkSearchService.ts                                        | 362  | as unknown as Entity[]              |
      | src/services/kg/search/HybridSearchService.ts                                         | 128  | as unknown as Entity                |

  # ── Edge case — Cast #4 (BulkImportDuplication) needs deleted_at populated ─
  Scenario: Cast #4's synthesized Entity carries deleted_at after the slice
    Given the file `src/services/kg/workflows/helpers/BulkImportDuplication.ts` is updated for the slice
    When Alex inspects the object literal previously cast as `Entity` on line 65
    Then the literal includes the property `deleted_at: null`
    And `npx tsc --noEmit` succeeds without any cast on that line

  # ── Special — Cast #10: keep with inline justification ──────────────────
  Scenario: The one remaining `as Entity` cast carries a justification comment
    Given Alex inspects `src/services/kg/privacy/AuditLogService.ts` after the slice
    When she finds the `createResult.data as Entity` cast at line 117
    Then the preceding line is a comment matching the substring "non-null asserted after !success guard"
    And no other `as Entity` or `as unknown as Entity` cast exists in the file

  # ── Special — Cast #11: replace per OQ-B (locked b1) ────────────────────
  Scenario: ContactCreationWorkflow result widens to `Entity | null` (OQ-B b1)
    Given the file `src/services/kg/workflows/contactWorkflow/creation/ContactCreationWorkflow.ts` is updated for the slice
    When Alex inspects the `result.contact` field declaration
    Then the declared type is `Entity | null`
    And the initial value is `null`
    And no `{} as Entity` literal appears in the file
    And every reader of `result.contact` handles the `null` branch (no unchecked access)

  # ── Special — Cast #12: replace per OQ-C (locked c1) ────────────────────
  Scenario: DeduplicationService synthesized entity carries safe defaults (OQ-C c1)
    Given the file `src/services/kg/workflows/deduplication/DeduplicationService.ts` is updated for the slice
    When Alex inspects the object literal at line 401 that was previously cast as `Entity`
    Then the literal includes `confidence: 1.0`
    And the literal includes `is_current: 1`
    And the literal includes `deleted_at: null`
    And the literal does not use any `as Entity` or `as unknown as Entity` cast
    And `npx tsc --noEmit` accepts the literal as a valid `Entity` value

  # ── Invariant — net cast count ──────────────────────────────────────────
  Scenario: At most one justified `as Entity` cast remains in `src/`
    Given the slice is merged
    When Alex runs `grep -rn "as unknown as Entity\b\|as Entity\b" src/ | grep -v "EntityType\|EntityCreateData\|EntityUpdateData"`
    Then the output contains at most 1 line
    And that line is in `src/services/kg/privacy/AuditLogService.ts`

  # ── High-risk field divergence — `is_current` ───────────────────────────
  Scenario: Readers of `entity.is_current` accept the `number` (0|1) shape
    Given the canonical Entity declares `is_current: number`
    When Alex runs `npx tsc --noEmit` after the slice
    Then no reader of `entity.is_current` produces a type error
    And no reader of `entity.is_current` compares against the boolean literals `=== true` or `=== false`

  # ── High-risk field divergence — timestamps ─────────────────────────────
  Scenario: Readers of `created_at` / `updated_at` accept the `string?` shape
    Given the canonical Entity declares `created_at?: string` and `updated_at?: string`
    When Alex runs `npx tsc --noEmit` after the slice
    Then no reader invokes `Date` methods (`.getTime`, `.toISOString`, `.getFullYear`) on those fields
    And readers that need a `Date` instance construct one explicitly from the ISO string

  # ── High-risk field divergence — nullable name / properties ─────────────
  Scenario: Readers of `entity.name` and `entity.properties` handle the `null` branch
    Given the canonical Entity declares `name: string | null` and `properties: Record<string, any> | null`
    When Alex runs `npx tsc --noEmit` after the slice
    Then no reader invokes string or object methods on `name` or `properties` without first narrowing against `null`

  # ── No-go: privacy / shape lock ─────────────────────────────────────────
  Scenario: The canonical Entity field list is byte-identical before and after the slice
    Given the field list of `Entity` at the baseline commit `7733ed92` is captured
    When Alex captures the field list at the slice-merge commit
    Then the two field lists are byte-identical
    And no `EntityType` union variant was added, removed, or renamed

  # ── No-go: backward compatibility (IPC byte-equality on real channels) ──
  Scenario Outline: IPC responses are byte-identical pre- and post-slice
    Given a recorded response for IPC channel <channel> exists at baseline `7733ed92`
    When Alex re-records the response for the same input after the slice
    Then the two responses are byte-identical

    Examples: Affected IPC channels (real handlers verified 2026-05-29)
      | channel                          |
      | kg:entity:get                    |
      | kg:entity:getByType              |
      | kg:entity:getBatch               |
      | kg:search:hybrid                 |
      | kg:search:semantic               |
      | kg:search:findPath               |
      | kg:search:getConnectionDegrees   |

  # ── No-go: backward compatibility (runtime object shape) ────────────────
  Scenario: Repository runtime objects keep the same key set
    Given Alex records `Object.keys(entity)` from `entityRepository.findById(id)` at baseline
    When Alex records the same call after the slice
    Then the key sets are identical (no key added, removed, or reordered)

  # ── No-go: renderer typecheck firebreak (Frame no-go #9) ────────────────
  Scenario: The renderer typecheck error count is unchanged
    Given the baseline error count for `npx tsc --noEmit -p tsconfig.renderer.json` at `7733ed92` is 0
    When Alex runs the same command after the slice
    Then the error count is 0
    And no renderer file changed import sources for the `Entity` symbol

  # ── No-go: performance (tsc + vitest +5% budgets, Frame no-go #5) ───────
  Scenario: Typecheck and test-suite durations stay within the +5% budget
    Given baseline durations are captured after deleting `*.tsbuildinfo`
    When Alex runs `npx tsc --noEmit` and `npx vitest run` after the slice
    Then the tsc duration is at most 1.05× the baseline tsc duration
    And the vitest duration is at most 1.05× the baseline vitest duration

  # ── No-go: portability (Frame no-go #7) ─────────────────────────────────
  Scenario: No database migrations are added
    Given Alex runs `git diff --stat src/database/migrations/ origin/dev..HEAD`
    When the output is captured
    Then the output is empty

  # ── No-go: audit (manual review gate, fact #25) ─────────────────────────
  Scenario: Reviewer confirms no observations or log payload changes
    Given the PR is open for `personalflow-backend` review
    When the reviewer runs `git diff origin/dev..HEAD -- src/ | grep -E "observations|log\\.(info|debug|warn|error)"`
    Then no observations-write call site appears in the diff
    And no log payload field is added, removed, or renamed
    And the reviewer ticks the manual audit checkbox on the PR before approving

  # ── Readiness check — OQ-D (test fixtures) ──────────────────────────────
  Scenario: Test entity factory aligns with the canonical Entity
    Given the file `tests/helpers/entity-factory.ts` exists at baseline `7733ed92`
    When Alex inspects the factory's return type after the slice
    Then the return type is `Entity` from `src/types/kg/entity.types`
    And `npx tsc --noEmit` succeeds on every test file that uses the factory

  # ── Readiness check — OQ-E (PR #484 ripple) ─────────────────────────────
  Scenario: Cast count is unchanged on the embedding path after PR #484 landing
    Given the impl branch is created from `dev` (which includes PR #484)
    When Alex runs `grep -rn "as unknown as Entity\b\|as Entity\b" src/services/kg/embedding/ src/services/kg/EntityServiceFacade.ts`
    Then the output contains exactly 3 lines
    And the line locations match cast sites #1, #2, and #3 from `contract-sketch.md` §4

  # ── ESLint guard — prevent re-introduction of the deleted symbol ────────
  Scenario: ESLint blocks any re-import of `Entity` from `IEntityRepository`
    Given the slice adds a `no-restricted-imports` rule for `Entity` from `*/IEntityRepository`
    When Alex creates a fixture file that imports `Entity` from `../repositories/interfaces/IEntityRepository`
    And she runs `npx eslint --no-warn-ignored <fixture>`
    Then eslint exits non-zero
    And the error message mentions `no-restricted-imports`
