# Story 58.1: Remove the Artifacts That Lie

Status: review

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a maintainer whose implementation work is agent-driven,
I want no repo artifact describing a system that doesn't exist,
so that neither humans nor AI agents build on misinformation.

**Epic context:** Epic 58 ("Repo Truth — Context Hygiene") is a **maintainer epic sequenced FIRST** in the active program (execution order 58 → 50 ∥ 51 → 52 → 53 → 54, per ADR-E3). Its whole purpose is _agent-context safety_: this codebase's dev loop is agent-heavy, so every misleading artifact in the repo is a live hazard — an AI agent that reads a dead schema file or a dead prompt YAML writes confidently wrong code. Epic 58 has exactly two stories. **This story (58.1) removes/quarantines the lying artifacts.** Story 58.2 then adds the trust map to CLAUDE.md and sweeps the root debris. 58.1 must land first because 58.2's CLAUDE.md "source-of-truth map" points at the outcome of 58.1 (it says `knowledge-graph-schema.sql` is DEAD/removed and `src/prompts/*.yaml` is DEAD/removed).

**Audience:** Repo maintenance. This is a **deletion / documentation story** — it touches build-irrelevant dead code and root docs. There is **zero runtime behavior change** and zero renderer change. The single hard gate is: _nothing deleted was live_ — proven by `npm run typecheck && npm run lint` staying green and a grep sweep finding no remaining references.

**Non-negotiable safety principle:** Before deleting ANY artifact, prove it is dead with a repo-wide reference grep. The pre-analysis below already establishes deadness for every target (zero importers), but the dev agent MUST re-run the grep gate at implementation time because the tree may have moved since this story was written. If a grep unexpectedly finds a live importer, STOP and treat that artifact as live — do not delete it, document the finding in Completion Notes, and escalate.

## Acceptance Criteria

Sourced from Epic 58 → Story 58.1 (`_bmad-output/planning-artifacts/epics.md`), FR-AR41, and the origin analysis UU-8 / UU-9 / §4.4 in `docs/05-implementation/2026-07-02-architecture-review-unknown-unknowns.md`.

1. **AC1 — Dead root schema file resolved.** `knowledge-graph-schema.sql` at the repo root is **deleted** (default, recommended), OR regenerated from the live migrations with a machine-generated header (e.g. `-- GENERATED from src/database/migrations/ on <date> — DO NOT EDIT BY HAND`). The file today names the wrong relations table (`entity_relations` vs the live table), wrong columns (`metadata` vs `properties`), a lowercase-only `type` CHECK that contradicts the live capitalized entity types, and bridge tables (`contact_entities`, `company_entities`) that do not exist in the live schema. The chosen resolution (delete vs regenerate) is recorded in the story's Completion Notes with a one-line rationale. **Schema truth is `src/database/migrations/` (42+ files) — never a hand-authored root snapshot.**

2. **AC2 — Dead prompt library resolved.** The dead prompt library is resolved by the **delete** path (recommended) OR the **wire-to-live-services** path, with the decision documented in Completion Notes:
   - **Delete path (recommended):** remove `src/utils/promptLoader.ts` (the `PromptLoader` class — zero importers) and all four YAML files under `src/prompts/` (`company-analysis.yaml`, `contact-deduplication.yaml`, `gmail-contact-analysis.yaml`, `public-profile-enhancement.yaml`). The shipped prompts already live as inline strings (see AC5); the YAML's declared temperatures/retries/thresholds are never applied at runtime, so deletion changes no behavior.
   - **Wire path (only if a reviewer explicitly wants YAML-driven prompts):** import `PromptLoader` from the live extractors and replace the inline strings. This is a much larger, behavior-changing refactor and is **out of scope for a hygiene story** — flagged here only because the epic AC lists it as an alternative. Default to delete.

3. **AC3 — Second dead prompt loader also removed (bonus, same category).** `src/config/ai.config.ts` carries its OWN dead prompt path — a `loadPrompt(filename)` method (zero callers) reading from a `prompts.baseDir: './prompts'` config block. Because it points at the same `src/prompts/` directory this story deletes, remove the `loadPrompt()` method AND the `prompts` config sub-object from `AIConfig` in the same story so no dangling reference to the deleted directory survives. If removing the `prompts` config field cascades into type errors elsewhere, that reveals a live consumer — STOP, keep it, and document (this is the safety principle in action).

4. **AC4 — Three root debt docs stamped HISTORICAL.** Each of `TECHNICAL_DEBT_ANALYSIS.md`, `TEST_DEBT_ANALYSIS.md`, and `PERFORMANCE_ANALYSIS.md` (all repo root, all 2025-11 vintage) gains a **prominent banner as the very first line of the file body** (after any existing `# Title`, before all other content):

   ```
   > HISTORICAL (2025-11) — do not cite as current. The codebase has ~3×'d since; several claims here are now false (e.g. the LinkedIn/AI loop IS tested now).
   ```

   The docs are **stamped, not deleted** — they retain historical value; they must simply stop reading as current truth.

5. **AC5 — Live prompt locations left untouched.** The inline, shipped prompts MUST NOT be modified by this story. They live in: `src/services/kg/transformers/extraction/*` (`EntityExtractionService.ts`, `DuplicationAnalysisService.ts`, `SenderClassificationService.ts`), `src/services/kg/intelligence/linkedin/LinkedInProfileLLMExtractor.ts`, and `src/electron/ai-worker/index.ts`. This story removes the DEAD parallel prompt system; it does not touch the LIVE one.

6. **AC6 — Reference grep gate is clean.** After the deletions, a repo-wide grep (excluding `node_modules/`, `_bmad-output/`, `docs/`, and the git history) finds **zero remaining references** to any deleted artifact: no import of `promptLoader`/`PromptLoader`, no reference to `knowledge-graph-schema.sql`, no reference to the deleted YAML filenames, no reference to the removed `ai.config` `loadPrompt`/`prompts.baseDir`. The only surviving mentions of these names are allowed in: (a) the three stamped debt docs, (b) `docs/`, (c) `_bmad-output/` planning/implementation artifacts, and (d) CLAUDE.md's future trust map (Story 58.2). Document the exact grep commands run in Completion Notes.

7. **AC7 — Nothing live was deleted (build stays green).** `npm run typecheck` and `npm run lint` (ESLint `--max-warnings=0`) both pass after the changes. This is the mechanical proof that every deleted artifact was dead. If either fails, a live dependency was removed — revert that specific deletion and reassess.

8. **AC8 — No test references the deleted artifacts.** No test file imports `PromptLoader`, loads any `src/prompts/*.yaml`, or asserts against `knowledge-graph-schema.sql`. (Pre-analysis confirms none do — the security test `AIPromptBuilder.security.test.ts` referenced in the origin doc does NOT import the prompt library.) The unit/affected test suites that exercise the AI/extraction and config surfaces pass unchanged. No new tests are required for a pure-deletion story; existing suites are the regression net.

## Tasks / Subtasks

- [x] **Task 1 — Prove deadness (grep gate, BEFORE any deletion)** (AC: 6, 8)
  - [x] 1.1 Ran `grep -rn "promptLoader\|PromptLoader" --include="*.ts" src/ tests/` → only `src/utils/promptLoader.ts` definition (L38, L166). Import-only check (`import.*[pP]romptLoader`) → NO imports. Dead confirmed.
  - [x] 1.2 Ran `grep -rn "knowledge-graph-schema" --include="*.ts/.js/.json/.sql" src/ tests/ scripts/` → ZERO. (File itself already removed by prior commit 1f38cacc — see Task 2.)
  - [x] 1.3 Ran `grep -rn "src/prompts\|company-analysis\|contact-deduplication\|gmail-contact-analysis\|public-profile-enhancement" --include="*.ts" src/ tests/` → ZERO runtime imports of the YAML files.
  - [x] 1.4 Ran `grep -rn "\.loadPrompt(" --include="*.ts" src/` → ZERO callers. `ai.config.ts` L336 was the only `loadPrompt` body reference (self). Dead confirmed.
  - [x] 1.5 No live importer/caller found for any artifact — proceeded.

- [x] **Task 2 — Resolve the dead schema file** (AC: 1, 6, 7)
  - [x] 2.1 Decision: **DELETE**. Discovered `knowledge-graph-schema.sql` was already removed from the repo root by prior commit `1f38cacc chore(repo): delete dead root files...` (not tracked by git, absent on disk). AC1's default resolution (delete) is therefore already satisfied; no further action needed.
  - [x] 2.2 Regenerate path not taken.
  - [x] 2.3 Decision + rationale recorded in Completion Notes (schema truth = `src/database/migrations/`).

- [x] **Task 3 — Delete the dead prompt library** (AC: 2, 5, 6, 7)
  - [x] 3.1 `git rm src/utils/promptLoader.ts`.
  - [x] 3.2 `git rm` the four YAMLs under `src/prompts/`; the now-empty `src/prompts/` directory is gone.
  - [x] 3.3 No file under `transformers/extraction/`, `LinkedInProfileLLMExtractor.ts`, or `ai-worker/index.ts` touched (AC5 preserved).

- [x] **Task 4 — Remove the second dead loader in ai.config.ts** (AC: 3, 7)
  - [x] 4.1 Removed the `loadPrompt(filename): string | null` method + its doc comment.
  - [x] 4.2 Removed the `prompts: { baseDir, cache, reloadOnChange }` runtime config value AND the `prompts` field from the `AIConfig` interface. Also removed the now-unused `node:fs`/`node:path` imports (used only by `loadPrompt`) and the orphaned `eslint-disable security/detect-non-literal-fs-filename` directive. TypeScript reported NO consumer of the removed surface.
  - [x] 4.3 `npm run typecheck` green (both `tsconfig.main` + `tsconfig.renderer`, exit 0) — confirms `serviceManager.ts` / `AIProviderManager.ts` / `EmbeddingQueue.ts` did not use the removed surface.

- [x] **Task 5 — Stamp the three debt docs HISTORICAL** (AC: 4)
  - [x] 5.1 Prepended the AC4 banner blockquote to `TECHNICAL_DEBT_ANALYSIS.md` (after its title line).
  - [x] 5.2 Same for `TEST_DEBT_ANALYSIS.md`.
  - [x] 5.3 Same for `PERFORMANCE_ANALYSIS.md`.
  - [x] 5.4 Bodies untouched — banner is the only change to each.

- [x] **Task 6 — Verify (final gate)** (AC: 6, 7, 8)
  - [x] 6.1 Re-ran the grep set — ZERO hits for all deleted artifacts (`promptLoader`/`PromptLoader`, `knowledge-graph-schema`, deleted YAML names, `loadPrompt`/`prompts.baseDir`) across `src/ tests/ scripts/`.
  - [x] 6.2 `npm run typecheck` — green (exit 0).
  - [x] 6.3 `npm run lint` — green (`--max-warnings=0`, exit 0). Note: had to install the declared-but-missing `eslint-plugin-unicorn@^71` into the worktree first (pre-existing setup gap, unrelated to this diff).
  - [x] 6.4 Ran affected suites (EntityExtractionService ×2, aiProviderHandlers, config/) — 41 tests, all green, unchanged.
  - [x] 6.5 Completion Notes populated below.

## Dev Notes

### Why this story matters (and why it's small)

This is the highest-leverage, lowest-code story in the whole program. It ships **no feature and changes no runtime behavior** — but it removes three classes of artifact that actively poison every future AI-driven implementation session:

1. A root SQL schema file describing a database the app has **never run** (UU-8).
2. A YAML prompt library + loader with **zero importers** — the shipped prompts are inline strings elsewhere; editing the YAML changes nothing (UU-9).
3. Three 2025-11 "analysis" docs whose claims are now ~3× stale.

The origin document (`docs/05-implementation/2026-07-02-architecture-review-unknown-unknowns.md`, §4.4 + UU-8/UU-9) frames this precisely: _"Anyone — including every AI agent you spawn — who reads it to understand the model will be confidently wrong."_

### Deadness evidence (already gathered — re-verify at impl time)

- **`src/utils/promptLoader.ts` (`PromptLoader` class):** zero importers. `grep -rln "utils/promptLoader" src/ tests/` → empty. The only tree-wide substring matches on `loadPrompt` are the unrelated `ai.config.ts` method (its own separate loader) — NOT an import of this class.
- **`src/prompts/*.yaml` (4 files):** no runtime `import`/`readFile` targets them by path. Consumed only (would-be) via `PromptLoader.getPrompt(...)`, which nothing calls.
- **`src/config/ai.config.ts` → `loadPrompt()` + `prompts.baseDir`:** `loadPrompt` has zero callers; `baseDir` resolves to `'./prompts'` (cwd-relative, never a real path at runtime). A second dead loader for the same directory.
- **`knowledge-graph-schema.sql`:** referenced only in `docs/05-implementation/2026-07-02-architecture-review-unknown-unknowns.md`, `_bmad-output/project-context.md`, and `_bmad-output/planning-artifacts/epics.md` — never in `src/`, `tests/`, or `scripts/`.
- **Debt docs:** referenced as historical only; no code depends on them.

`_bmad-output/project-context.md` already treats these as resolved-by-Epic-58 (line 38: _"NEVER read root `knowledge-graph-schema.sql` … (Removed by Epic 58.)"_; line 39: _"`src/prompts/*.yaml` + `PromptLoader` are dead code (zero importers) — editing them changes nothing."_). This story executes that removal.

### The decisions this story must record (epic AC gives two paths each)

| Artifact                              | Recommended (default)                                   | Alternative (document if chosen)                                                  |
| ------------------------------------- | ------------------------------------------------------- | --------------------------------------------------------------------------------- |
| `knowledge-graph-schema.sql`          | **Delete**                                              | Regenerate from live migrations with a generation header                          |
| `src/prompts/*.yaml` + `PromptLoader` | **Delete**                                              | Wire loader into live extractors (large, behavior-changing — NOT a hygiene story) |
| 3 debt docs                           | **Stamp HISTORICAL banner** (only path — do not delete) | —                                                                                 |

Recording the decision in Completion Notes is itself an AC (AC1, AC2). The 58.2 trust map will state the outcome, so 58.1's choice is load-bearing for the next story.

### What NOT to do (regression guardrails)

- ❌ Do NOT modify any live inline prompt (`transformers/extraction/*`, `LinkedInProfileLLMExtractor.ts`, `ai-worker/index.ts`). Changing prompt text is a behavior change and would need Epic 51's eval harness — out of scope.
- ❌ Do NOT "fix" `knowledge-graph-schema.sql` into correctness. Delete or machine-regenerate only. A hand-corrected snapshot drifts again.
- ❌ Do NOT delete the debt docs. Stamp them.
- ❌ Do NOT touch `src/database/migrations/` — that is the schema truth and this story does not go near it.
- ❌ Do NOT add new tests, new IPC channels, or new runtime code. This is subtractive.

### Library/version context (informational)

- `PromptLoader` imports `js-yaml` (`import * as yaml from 'js-yaml'`). Deleting the class does NOT necessarily let you drop the `js-yaml` dependency — verify with `grep -rn "js-yaml" src/` before assuming; other modules may use it. **Do not remove the `js-yaml` package in this story** unless the grep proves `PromptLoader` was its sole consumer, and even then leave dependency pruning to a separate change to keep this story's blast radius trivial.
- Node target supports the tree as-is; no version work here.

### Naming / convention reminders

- Deleted files are backend TypeScript (`snake_case` SQL/DB, `camelCase` TS) — irrelevant here since nothing is authored, only removed.
- The HISTORICAL banner is Markdown blockquote syntax (`> …`) — match the exact wording in AC4 so a future grep for `HISTORICAL (2025-11)` finds all three consistently.

### Testing strategy

Pure-deletion story: the existing suites ARE the regression net. The proof of correctness is `typecheck + lint + affected suites green` (AC7) plus the clean grep gate (AC6). No new test files. If the reviewer wants a guard against re-introduction, that belongs in Story 58.2's `.gitignore`/CI hygiene, not here.

### Project Structure Notes

Files to DELETE (default path):

- `knowledge-graph-schema.sql` (repo root)
- `src/utils/promptLoader.ts`
- `src/prompts/company-analysis.yaml`
- `src/prompts/contact-deduplication.yaml`
- `src/prompts/gmail-contact-analysis.yaml`
- `src/prompts/public-profile-enhancement.yaml`
- (then remove empty `src/prompts/` directory)

Files to UPDATE:

- `src/config/ai.config.ts` — remove the dead `loadPrompt()` method + `prompts.baseDir` config value + `AIConfig.prompts` field (AC3).
- `TECHNICAL_DEBT_ANALYSIS.md` — prepend HISTORICAL banner.
- `TEST_DEBT_ANALYSIS.md` — prepend HISTORICAL banner.
- `PERFORMANCE_ANALYSIS.md` — prepend HISTORICAL banner.

Files that MUST NOT change (live prompt surface + schema truth):

- `src/services/kg/transformers/extraction/*` · `src/services/kg/intelligence/linkedin/LinkedInProfileLLMExtractor.ts` · `src/electron/ai-worker/index.ts` · `src/database/migrations/*`

### References

- Epic file: `_bmad-output/planning-artifacts/epics.md` § "Epic 58: Repo Truth — Context Hygiene" → "Story 58.1: Remove the Artifacts That Lie" (FR-AR41).
- Origin analysis: `docs/05-implementation/2026-07-02-architecture-review-unknown-unknowns.md` → UU-8 (dead schema file), UU-9 (dead prompt library), §4.4 "Prompting your development" (poisoned artifacts + stamping), §"Dead prompt library" / "Dead schema file" summary table.
- Project agent context (already assumes this removal): `_bmad-output/project-context.md` → "Source-of-Truth Map" lines 38–42.
- Dead schema file: `knowledge-graph-schema.sql` (repo root).
- Dead prompt loader class: `src/utils/promptLoader.ts`; dead YAML: `src/prompts/*.yaml`.
- Second dead loader: `src/config/ai.config.ts` (`loadPrompt()` ~L333, `prompts.baseDir` ~L224, `AIConfig.prompts` ~L63).
- Live prompts (do NOT touch): `src/services/kg/transformers/extraction/{EntityExtractionService,DuplicationAnalysisService,SenderClassificationService}.ts`, `src/services/kg/intelligence/linkedin/LinkedInProfileLLMExtractor.ts`, `src/electron/ai-worker/index.ts`.
- Schema truth: `src/database/migrations/` (42+ files).
- Debt docs to stamp: `TECHNICAL_DEBT_ANALYSIS.md`, `TEST_DEBT_ANALYSIS.md`, `PERFORMANCE_ANALYSIS.md` (repo root).
- Downstream dependent: Story 58.2 (`_bmad-output/implementation-artifacts/58-2-trust-map-and-root-sweep.md`) — its CLAUDE.md trust map asserts the outcome of this story.

## Open Questions for Architect (resolve before merging the story PR)

1. **Schema: delete vs regenerate?** Default is delete. If the team wants a browsable schema reference, choose regenerate-with-header — but then someone must own keeping the generator in sync (or it drifts again). Recommendation: delete; the migrations already are the schema.
2. **Prompt library: confirm delete over wire.** The epic AC allows "wired to live services" as an alternative, but that is a behavior-changing refactor gated by Epic 51's eval harness. Confirm delete is acceptable for a hygiene story (recommended).
3. **`js-yaml` pruning?** Out of scope here by design (see Library context). Flag if the reviewer wants dependency pruning folded in — recommend a separate change.

## Dev Agent Record

### Agent Model Used

claude-opus-4-8 (1M context) — BMAD dev-story workflow

### Debug Log References

- Grep gate (Task 1): all four sweeps returned zero live importers/callers — deadness confirmed before any deletion.
- `npm run typecheck`: green (main + renderer, exit 0). LSP flagged `process` in `ai.config.ts` after removing the `node:` imports, but that is a false positive from the editor's default-project resolution — `ai.config.ts` compiles ONLY under `tsconfig.main.json`, which sets `"types": ["node", "electron"]`, so `process` resolves; `tsconfig.renderer.json` does not include `src/config/`. Both CLI projects exit 0.
- `npm run lint`: initially failed with `Cannot find package 'eslint-plugin-unicorn'` — a pre-existing worktree setup gap (declared `^71.0.0` in this branch's package.json, never installed). Installed it into the worktree (`--no-save`), then lint passed clean.
- Affected tests: 41 passed (EntityExtractionService ×2, aiProviderHandlers, config/publicEmailProviders, config/dataSource).

### Completion Notes List

**Decisions recorded (AC1/AC2 required):**

- **AC1 — schema file: DELETE.** `knowledge-graph-schema.sql` was already deleted from the repo root by a prior cleanup commit (`1f38cacc chore(repo): delete dead root files...`); it is untracked and absent on disk. The default/recommended resolution (delete) is thus already in effect. Rationale: schema truth is `src/database/migrations/` (42+ files) — a hand-authored root snapshot can only drift and mislead. No regenerate path taken.
- **AC2 — prompt library: DELETE.** Removed `src/utils/promptLoader.ts` (`PromptLoader`, zero importers) and all four `src/prompts/*.yaml` files; the empty `src/prompts/` directory is gone. The shipped prompts are inline strings in the live extractors (AC5), so deletion changes zero runtime behavior. Wire-to-live-services path not taken (behavior-changing, out of scope for a hygiene story).
- **AC3 — second dead loader:** removed `ai.config.ts` `loadPrompt()` + the `prompts` config block + the `AIConfig.prompts` interface field. Also removed the now-unused `node:fs`/`node:path` imports and the orphaned `eslint-disable security/detect-non-literal-fs-filename` directive (both existed solely for `loadPrompt`'s fs read). No live consumer surfaced — typecheck stayed green.
- **AC4 — debt docs:** stamped the HISTORICAL (2025-11) banner as the first body line of `TECHNICAL_DEBT_ANALYSIS.md`, `TEST_DEBT_ANALYSIS.md`, `PERFORMANCE_ANALYSIS.md`. Bodies otherwise untouched.

**Grep commands run (deadness proof, AC6):**

- `grep -rn "promptLoader\|PromptLoader" --include="*.ts" src/ tests/` → only the definition file (now deleted); no imports.
- `grep -rn "knowledge-graph-schema" --include="*.ts/.js/.json/.sql" src/ tests/ scripts/` → ZERO.
- `grep -rn "src/prompts\|company-analysis\|contact-deduplication\|gmail-contact-analysis\|public-profile-enhancement" --include="*.ts" src/ tests/` → ZERO.
- `grep -rn "\.loadPrompt(\|prompts\.baseDir\|baseDir: './prompts'" --include="*.ts" src/ tests/` → ZERO (post-deletion re-gate).

**Artifacts kept because live:** none of the deletion targets were live. `js-yaml` retained (still consumed by `NoteFileService.ts` + `ChatNoteService.ts`); dependency pruning explicitly out of scope.

**Live surface untouched (AC5):** no changes to `src/services/kg/transformers/extraction/*`, `LinkedInProfileLLMExtractor.ts`, `src/electron/ai-worker/index.ts`, or `src/database/migrations/*`.

### File List

Deleted:

- `src/utils/promptLoader.ts`
- `src/prompts/company-analysis.yaml`
- `src/prompts/contact-deduplication.yaml`
- `src/prompts/gmail-contact-analysis.yaml`
- `src/prompts/public-profile-enhancement.yaml`
- (`src/prompts/` directory removed; `knowledge-graph-schema.sql` was already deleted by prior commit 1f38cacc)

Modified:

- `src/config/ai.config.ts` — removed dead `loadPrompt()` method, `prompts` config value, `AIConfig.prompts` interface field, unused `node:fs`/`node:path` imports, orphaned eslint-disable directive.
- `TECHNICAL_DEBT_ANALYSIS.md` — prepended HISTORICAL banner.
- `TEST_DEBT_ANALYSIS.md` — prepended HISTORICAL banner.
- `PERFORMANCE_ANALYSIS.md` — prepended HISTORICAL banner.

### Change Log

| Date       | Change                                                                                                       |
| ---------- | ------------------------------------------------------------------------------------------------------------ |
| 2026-07-06 | Story 58.1 implemented: deleted dead prompt library + second dead loader, stamped 3 debt docs HISTORICAL, confirmed dead schema file already removed. Zero runtime change; typecheck + lint + affected tests green. |
