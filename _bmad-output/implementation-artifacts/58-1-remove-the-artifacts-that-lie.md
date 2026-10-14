# Story 58.1: Remove the Artifacts That Lie

Status: done

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a maintainer whose implementation work is agent-driven,
I want no repo artifact describing a system that doesn't exist,
so that neither humans nor AI agents build on misinformation.

**Epic context:** Epic 58 ("Repo Truth — Context Hygiene") is a **maintainer epic sequenced FIRST** in the active program (execution order 58 → 50 ∥ 51 → 52 → 53 → 54, per ADR-E3). Its whole purpose is _agent-context safety_: this codebase's dev loop is agent-heavy, so every misleading artifact in the repo is a live hazard — an AI agent that reads a dead schema file or a dead prompt YAML writes confidently wrong code. Epic 58 has exactly two stories. **This story (58.1) removes/quarantines the lying artifacts.** Story 58.2 then adds the trust map to CLAUDE.md and sweeps the root debris. 58.1 must land first because 58.2's CLAUDE.md "source-of-truth map" points at the outcome of 58.1 (it says `knowledge-graph-schema.sql` is DEAD/removed and `src/prompts/*.yaml` is DEAD/removed).

**Audience:** Repo maintenance. This is a **deletion / documentation story** — it touches build-irrelevant dead code and root docs. There is **zero runtime behavior change** and zero renderer change. The single hard gate is: _nothing deleted was live_ — proven by `npm run typecheck && npm run lint` staying green and a grep sweep finding no remaining references.

**Non-negotiable safety principle:** Before deleting ANY artifact, prove it is dead with a repo-wide reference grep. The pre-analysis below already establishes deadness for every target (zero importers), but the dev agent MUST re-run the grep gate at implementation time because the tree may have moved since this story was written. If a grep unexpectedly finds a live importer, STOP and treat that artifact as live — do not delete it, document the finding in Completion Notes, and escalate.

## Acceptance Criteria

Sourced from Epic 58 → Story 58.1 (`_bmad-output/planning-artifacts/epics/epic-58-repo-truth-context-hygiene.md`), FR-AR41, and the origin analysis UU-8 / UU-9 / §4.4 in `docs/05-implementation/2026-07-02-architecture-review-unknown-unknowns.md`.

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
  - [x] 1.1 Run and record: `grep -rn "promptLoader\|PromptLoader" --include="*.ts" src/ tests/` — expect only `src/utils/promptLoader.ts` (definition) and false-positive substring hits on the unrelated `ai.config.ts` `loadPrompt` method. Confirm NO `import ... promptLoader`.
  - [x] 1.2 Run and record: `grep -rn "knowledge-graph-schema" --include="*.ts" --include="*.js" --include="*.json" src/ tests/ scripts/` — expect zero (mentions live only in `docs/` and `_bmad-output/`).
  - [x] 1.3 Run and record: `grep -rn "src/prompts\|company-analysis\|contact-deduplication\|gmail-contact-analysis\|public-profile-enhancement" --include="*.ts" src/ tests/` — confirm no runtime import of the YAML files (the `transformers/extraction` and `LinkedInProfileLLMExtractor` inline-prompt files may textually contain the substring "prompts/" — verify each hit is an inline string, not an import of `src/prompts/*.yaml`).
  - [x] 1.4 Run and record: `grep -rn "\.loadPrompt(\|prompts\.baseDir\|baseDir" src/config/ai.config.ts` and `grep -rn "\.loadPrompt(" --include="*.ts" src/` — confirm the `ai.config` `loadPrompt` method has zero external callers.
  - [x] 1.5 If any grep finds a live importer/caller, HALT for that artifact — keep it, note in Completion Notes. Otherwise proceed.

- [x] **Task 2 — Resolve the dead schema file** (AC: 1, 6, 7)
  - [x] 2.1 Default: `git rm knowledge-graph-schema.sql` (delete). Rationale to record: schema truth is `src/database/migrations/`; a hand-authored root snapshot can only drift and mislead.
  - [x] 2.2 (Only if a reviewer wants a reference snapshot) Instead of deleting, regenerate it from the live migrations and prepend a generation header marking it machine-generated + do-not-edit. Do NOT hand-edit the old contents into "correctness" — that reintroduces the same drift hazard.
  - [x] 2.3 Record the delete-vs-regenerate decision + rationale in Completion Notes.

- [x] **Task 3 — Delete the dead prompt library** (AC: 2, 5, 6, 7)
  - [x] 3.1 `git rm src/utils/promptLoader.ts`.
  - [x] 3.2 `git rm src/prompts/company-analysis.yaml src/prompts/contact-deduplication.yaml src/prompts/gmail-contact-analysis.yaml src/prompts/public-profile-enhancement.yaml` (then remove the now-empty `src/prompts/` directory).
  - [x] 3.3 Do NOT touch any file under `src/services/kg/transformers/extraction/`, `LinkedInProfileLLMExtractor.ts`, or `src/electron/ai-worker/index.ts` — those hold the LIVE prompts (AC5).

- [x] **Task 4 — Remove the second dead loader in ai.config.ts** (AC: 3, 7)
  - [x] 4.1 Open `src/config/ai.config.ts`. Remove the `loadPrompt(filename: string): string | null` method (~lines 333–355 in the current file).
  - [x] 4.2 Remove the `prompts: { baseDir: './prompts' }` runtime config value (~line 224) AND the `prompts: { baseDir: string }` field from the `AIConfig` interface (~lines 63–64). Follow the type through: if TypeScript reports the field is read elsewhere, that is a live consumer — STOP, restore, and document.
  - [x] 4.3 Re-run `npm run typecheck` immediately after this edit (ai.config.ts is imported by `serviceManager.ts`, `AIProviderManager.ts`, `EmbeddingQueue.ts` — the typecheck confirms the removed surface was unused by them).

- [x] **Task 5 — Stamp the three debt docs HISTORICAL** (AC: 4)
  - [x] 5.1 Prepend the AC4 banner blockquote to `TECHNICAL_DEBT_ANALYSIS.md` (immediately after its `# ...` title line if present, else at the very top).
  - [x] 5.2 Same for `TEST_DEBT_ANALYSIS.md`.
  - [x] 5.3 Same for `PERFORMANCE_ANALYSIS.md`.
  - [x] 5.4 Do NOT delete these files and do NOT rewrite their bodies — the banner is the entire change.

- [x] **Task 6 — Verify (final gate)** (AC: 6, 7, 8)
  - [x] 6.1 Re-run the Task 1 grep set — confirm the deleted artifacts now return ZERO hits outside `docs/`, `_bmad-output/`, and the three stamped debt docs.
  - [x] 6.2 `npm run typecheck` — green.
  - [x] 6.3 `npm run lint` — green (`--max-warnings=0`).
  - [x] 6.4 Run the affected test suites (AI/config/extraction unit tests) — green, unchanged.
  - [x] 6.5 Populate Completion Notes: decisions taken (AC1/AC2 paths), grep commands + results, any artifact kept-because-live.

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
- **`knowledge-graph-schema.sql`:** referenced only in `docs/05-implementation/2026-07-02-architecture-review-unknown-unknowns.md`, `_bmad-output/project-context.md`, and `_bmad-output/planning-artifacts/epics/program-architecture-remediation.md` — never in `src/`, `tests/`, or `scripts/`.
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

- Epic file: `_bmad-output/planning-artifacts/epics/epic-58-repo-truth-context-hygiene.md` § "Epic 58: Repo Truth — Context Hygiene" → "Story 58.1: Remove the Artifacts That Lie" (FR-AR41).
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

claude-opus-4-8[1m] (dev-story workflow)

### Debug Log References

Grep-deadness gate (Task 1), all clean before any deletion:

- `grep -rn "promptLoader\|PromptLoader" --include="*.ts" src/ tests/` → only the definition (`src/utils/promptLoader.ts` L38/L166); **zero imports**.
- `grep -rn "knowledge-graph-schema" --include="*.ts" --include="*.js" --include="*.json" src/ tests/ scripts/` → **zero**.
- `grep -rn "src/prompts\|company-analysis\|contact-deduplication\|gmail-contact-analysis\|public-profile-enhancement" --include="*.ts" src/ tests/` → **zero** runtime refs.
- `grep -rn "\.loadPrompt(" --include="*.ts" src/ tests/` → **zero** external callers; `AIConfig.prompts` consumed only inside the dead `loadPrompt` (self-reference at old L336).

Final gate (Task 6) — deleted artifacts return **ZERO** hits in `src/`/`tests/`/`scripts/`; `npm run typecheck` green (main + renderer); `npm run lint` green ("No issues found", `--max-warnings=0`); AI/config consumer suites green (`AIProviderManager.{fallback,cache,modeEnforcement}` + `aiProviderHandlers` = 40 passed / 0 failed).

### Completion Notes List

- **AC1 decision — schema: DELETE** (`git rm knowledge-graph-schema.sql`). Rationale: schema truth is `src/database/migrations/`; a hand-authored root snapshot can only drift and mislead. Not regenerated (no owner for a generator → same drift hazard).
- **AC2 decision — prompt library: DELETE** (`PromptLoader` + all four `src/prompts/*.yaml`, then removed the now-empty `src/prompts/` dir). Shipped prompts already live as inline strings; the YAML's temperatures/retries/thresholds were never applied at runtime, so deletion is behavior-neutral. Did NOT take the wire-to-live-services path (behavior-changing, gated by Epic 51's eval harness — out of scope for a hygiene story).
- **AC3 — second dead loader removed** from `src/config/ai.config.ts`: deleted the `loadPrompt()` method, the runtime `prompts: { baseDir, cache, reloadOnChange }` value, and the `AIConfig.prompts` interface field. **Bonus cleanup:** the fs imports (`readFileSync`, `existsSync` from `node:fs`; `join` from `node:path`) and the file-level `/* eslint-disable security/detect-non-literal-fs-filename */` directive were used ONLY by `loadPrompt` — removing the method orphaned them, so they were removed to keep lint green under `--max-warnings=0`. Typecheck confirmed the removed surface had no consumers in `serviceManager.ts` / `AIProviderManager.ts` / `EmbeddingQueue.ts`.
- **AC4 — three debt docs stamped HISTORICAL** with the verbatim AC4 banner as the first body line after each `# Title` (`TECHNICAL_DEBT_ANALYSIS.md`, `TEST_DEBT_ANALYSIS.md`, `PERFORMANCE_ANALYSIS.md`). Bodies otherwise untouched; docs retained (not deleted).
- **AC5 — live prompt surface untouched** (`transformers/extraction/*`, `LinkedInProfileLLMExtractor.ts`, `ai-worker/index.ts`) and `src/database/migrations/` untouched.
- **`js-yaml` NOT pruned** — grep shows live consumers remain (`src/services/kg/NoteFileService.ts`, `src/services/kg/chat/ChatNoteService.ts`), so `PromptLoader` was not its sole consumer. Dependency pruning left out of scope by design.
- **No artifact kept-because-live** — every grep gate was clean, so nothing was halted/retained.
- **Note on stale LSP diagnostic:** after removing the fs imports, the editor briefly flagged `process` as unknown at lines 389+ (pre-existing `process.env` usage). This was a stale incremental artifact — the authoritative `npm run typecheck` passed clean.

### File List

Deleted:

- `knowledge-graph-schema.sql`
- `src/utils/promptLoader.ts`
- `src/prompts/company-analysis.yaml`
- `src/prompts/contact-deduplication.yaml`
- `src/prompts/gmail-contact-analysis.yaml`
- `src/prompts/public-profile-enhancement.yaml`
- `src/prompts/` (now-empty directory)

Modified:

- `src/config/ai.config.ts` — removed `loadPrompt()`, `prompts` config value + `AIConfig.prompts` field, orphaned `node:fs`/`node:path` imports, and the orphaned fs eslint-disable directive.
- `TECHNICAL_DEBT_ANALYSIS.md` — prepended HISTORICAL banner.
- `TEST_DEBT_ANALYSIS.md` — prepended HISTORICAL banner.
- `PERFORMANCE_ANALYSIS.md` — prepended HISTORICAL banner.
- `_bmad-output/implementation-artifacts/58-1-remove-the-artifacts-that-lie.md` — Status, task checkboxes, Dev Agent Record.
- `_bmad-output/implementation-artifacts/sprint-status.yaml` — status transitions.

## Change Log

| Date       | Change                                                                                                                                                                                                           |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2026-07-06 | Story 58.1 implemented: removed dead schema file + dead prompt library + second dead loader; stamped 3 debt docs HISTORICAL. Zero runtime behavior change; typecheck/lint/affected-tests green. Status → review. |
