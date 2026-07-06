# Story 58.2: Trust Map + Root Sweep

Status: ready-for-dev

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a maintainer,
I want CLAUDE.md to tell agents what to trust and the repo root to stop shedding debris,
so that every AI session starts from truth.

**Epic context:** Epic 58 ("Repo Truth — Context Hygiene") is the maintainer epic sequenced FIRST in the program (ADR-E3: agent-context safety before feature work). It has two stories. **Story 58.1 (already specced) removed/quarantined the lying artifacts** — deleted `knowledge-graph-schema.sql`, deleted `src/prompts/*.yaml` + `PromptLoader`, and stamped the three 2025-11 debt docs HISTORICAL. **This story (58.2) is the second half:** give CLAUDE.md a source-of-truth map so agents know which files to trust, replace rot-prone counts with directory pointers, and sweep the multi-megabyte root debris that every `ls`/glob of the repo root pays context for. 58.2 depends on 58.1 having landed because its trust map ASSERTS 58.1's outcome ("the root `knowledge-graph-schema.sql` is DEAD/removed; `src/prompts/*.yaml` is DEAD/removed").

**Audience:** Repo maintenance + agent context engineering. No runtime code, no renderer, no IPC. Two surfaces only: **(1) CLAUDE.md** (the agent's standing instructions) and **(2) the repo root** (delete/relocate debris + extend `.gitignore`).

**Hard gate (identical to 58.1):** _nothing deleted was live._ `npm run typecheck && npm run lint` must stay green after the sweep. Anything referenced by build/test/marketing is relocated (and its references updated), never silently deleted.

## Acceptance Criteria

Sourced from Epic 58 → Story 58.2 (`_bmad-output/planning-artifacts/epics.md`), FR-AR42, and the origin analysis §4.4 in `docs/05-implementation/2026-07-02-architecture-review-unknown-unknowns.md`.

1. **AC1 — CLAUDE.md gains a source-of-truth ("trust") map.** A new top-level section (recommended placement: immediately under "## Critical Rules", before "## Architecture") titled e.g. `## Source-of-Truth Map (trust in this order)` contains at minimum these five pointers, verbatim-equivalent to the origin doc §4.4 and `project-context.md`:
   - **Schema** → `src/database/migrations/` is canonical (enumerate, don't trust counts). The root `knowledge-graph-schema.sql` is DEAD/removed — never read it.
   - **Live LLM prompts** → inline strings in `src/services/kg/transformers/extraction/*`, `src/services/kg/intelligence/linkedin/LinkedInProfileLLMExtractor.ts`, `src/electron/ai-worker/index.ts`. `src/prompts/*.yaml` + `PromptLoader` are DEAD/removed.
   - **Dedup thresholds** → `src/services/kg/workflows/deduplication/config/DeduplicationConfig.ts` is canonical (auto 0.93 / review 0.65); other values are legacy defaults.
   - **Merge semantics** → `src/services/kg/workflows/merge/MergeOperationsService.ts` decides stored VALUES; `src/services/kg/workflows/deduplication/merge/GoldenRecordBuilder.ts` only writes provenance rows — they can disagree.
   - **Root `*_ANALYSIS.md`** → HISTORICAL (2025-11); do not cite as current.

2. **AC2 — Rot-prone counts in CLAUDE.md replaced with directory pointers.** Every hard count that has already rotted is replaced with an "enumerate the directory" pointer, not a corrected number (correct numbers rot again). At minimum fix:
   - "7 service facades + factory-pattern IPC handlers (**43 files**)" and "`/src/electron/handlers/migrated/` **35 files** + contact/ (8 files)" → pointer form: "handlers live in `src/electron/handlers/migrated/` — enumerate, don't trust a count."
   - "**32 migration files**" (and the "42+" divergence) → "migrations live in `src/database/migrations/` — enumerate."
   - "**3 core tables**" phrasing → keep the conceptual "entities / relations / observations are the core" but stop implying only 3 tables exist (34+ satellite tables exist).
   - The stale stack line "Electron **41** + React 19 + TypeScript **5.9**" → point to `package.json` as the version truth (live: Electron ^42, TS ^6) rather than hardcoding numbers that drift.

3. **AC3 — Multi-megabyte + one-off root debris deleted.** The following git-tracked root files are deleted (`git rm`):
   - `lint-unused-vars.json` (~3.5 MB lint output — pure debris)
   - `emergency-patch.js` (~2.4 KB one-off script)
   - `eslint.config.mjs` (~8.4 KB — **orphaned duplicate**; the live config is `eslint.config.js`, which `package.json`'s `"lint": "eslint ."` resolves — verify `.mjs` has zero references before deleting)
   - the four one-off root test scripts: `test-embedding-integration.js`, `test-embedding-storage.js`, `test-simple-bug.js`, `test-sql-bug.js`
   - the `test-results/` directory of committed screenshot PNGs (`after-reload.png`, `after-submit.png`, `before-modal.png`, `final-contacts-list.png`, `form-filled.png`, `modal-opened.png`) — stray test output, not a baseline.

4. **AC4 — Stray root images resolved (delete OR relocate-and-update-refs).** The ~19 loose root PNGs are resolved:
   - **Storybook dev screenshots** (`storybook-01-brand-overview.png`, `storybook-02-color-palette.png`, `storybook-03-gradients*.png` ×4, `storybook-05-buttons*.png` ×2, `storybook-06-form-fields*.png` ×2, `storybook-brand-overview*.png` ×3) and `command-palette-screenshot.png` → **deleted** (transient dev captures with no referencing doc), unless a reviewer identifies one as a needed asset.
   - **Marketing teasers** referenced by `announcement_copy.md` (`personalflow_teaser.png`, `personalflow_teaser_hires.png`, `personalflow_teaser_linkedin.png`, `personalflow_teaser_producthunt.png`, `personalflow_teaser_reddit.png`) → **relocated under `assets/`** (genuinely used), and the three referencing lines in `announcement_copy.md` are updated to the new path in the SAME change. A relocated-but-not-updated reference is a defect.
   - Which images were deleted vs relocated is recorded in Completion Notes.

5. **AC5 — `.gitignore` extended to prevent recurrence.** New patterns are added (grouped, commented) so this debris cannot silently return: at minimum `lint-unused-vars.json` (and a general lint-output pattern), `/test-results/`, and a guard against one-off root scripts / stray root screenshots per the team's convention. Patterns are scoped so they do NOT accidentally ignore legitimate tracked assets (`assets/`, `src/**/assets/`, `tests/e2e/visual-baselines/`, `tests/e2e/screenshots/` stay tracked). Verify with `git status` and `git check-ignore -v <path>` that no currently-tracked-and-wanted file becomes ignored.

6. **AC6 — Trust map is internally consistent with the code it points at.** Every path named in the AC1 trust map is verified to exist at story-implementation time (the dedup config, merge service, and golden-record builder paths are confirmed present). If any has moved since this story was written, the trust map uses the CURRENT path — the map's whole value is that it does not lie.

7. **AC7 — Build stays green (nothing live deleted).** `npm run typecheck` and `npm run lint` (`--max-warnings=0`) both pass after all deletions, relocations, and `.gitignore` changes. This is the epic's explicit exit gate ("`npm run typecheck && npm run lint` still pass — nothing deleted was live").

8. **AC8 — No dangling references to swept files.** After the sweep, grep confirms nothing in `src/`, `tests/`, `scripts/`, `package.json`, config files, or committed docs references a deleted path (`lint-unused-vars.json`, `emergency-patch.js`, `eslint.config.mjs`, the four `test-*.js`, `test-results/`, deleted images). Marketing references to relocated teasers point at the NEW `assets/` path. Document the grep in Completion Notes.

## Tasks / Subtasks

- [ ] **Task 1 — Prove deadness of every sweep target (BEFORE deleting)** (AC: 3, 4, 5, 8)
  - [ ] 1.1 `grep -rn "eslint.config.mjs" --include="*.json" --include="*.js" --include="*.ts" --include="*.yml" --include="*.yaml" . | grep -v node_modules` → expect zero. Confirm `package.json` `"lint": "eslint ."` picks up `eslint.config.js` (the 18.2 KB file), not the `.mjs`.
  - [ ] 1.2 `grep -rn "emergency-patch\|test-embedding-integration\|test-embedding-storage\|test-simple-bug\|test-sql-bug" . | grep -v node_modules | grep -v _bmad-output` → expect zero live references (no npm script, no import).
  - [ ] 1.3 `grep -rn "lint-unused-vars\|test-results/" package.json .github/ scripts/ *.config.* 2>/dev/null` → confirm nothing in CI/scripts writes to or reads these as a contract.
  - [ ] 1.4 `grep -rn "personalflow_teaser\|command-palette-screenshot\|storybook-0" --include="*.md" --include="*.ts" --include="*.tsx" --include="*.json" . | grep -v node_modules | grep -v _bmad-output` → the ONLY expected hits are the three `personalflow_teaser_*` lines in `announcement_copy.md`. Any other referenced image must be kept/relocated, not deleted.
  - [ ] 1.5 Record findings; anything with a live reference goes to the relocate path, not delete.

- [ ] **Task 2 — Add the source-of-truth map to CLAUDE.md** (AC: 1, 6)
  - [ ] 2.1 Verify the five target paths still exist: `src/database/migrations/`, the three extraction/LLM/ai-worker prompt locations, `src/services/kg/workflows/deduplication/config/DeduplicationConfig.ts`, `src/services/kg/workflows/merge/MergeOperationsService.ts`, `src/services/kg/workflows/deduplication/merge/GoldenRecordBuilder.ts`. Use the current path if any moved.
  - [ ] 2.2 Insert the `## Source-of-Truth Map (trust in this order)` section under "## Critical Rules" (before "## Architecture"). Use the five bullets from AC1.
  - [ ] 2.3 Keep it pointer-shaped and count-free so it does not become the next rotting artifact.

- [ ] **Task 3 — De-rot the counts in CLAUDE.md** (AC: 2)
  - [ ] 3.1 Product Overview line: replace "7 service facades + factory-pattern IPC handlers (43 files) + repository pattern" count with a pointer.
  - [ ] 3.2 "### IPC Handlers" block: replace "35 files + contact/ (8 files)" with "enumerate `src/electron/handlers/migrated/`".
  - [ ] 3.3 "### Database" block: replace "32 migration files" with "enumerate `src/database/migrations/`".
  - [ ] 3.4 Stack line: replace hardcoded "Electron 41 … TypeScript 5.9" with a pointer to `package.json` as version truth (optionally note current majors are Electron 42 / TS 6, but frame `package.json` as canonical).
  - [ ] 3.5 Leave the conceptual "entities / relations / observations" framing but drop the implication that only 3 tables exist.

- [ ] **Task 4 — Sweep the heavy + one-off debris** (AC: 3, 7)
  - [ ] 4.1 `git rm lint-unused-vars.json emergency-patch.js`
  - [ ] 4.2 `git rm eslint.config.mjs` (only after Task 1.1 confirmed it is the orphaned duplicate).
  - [ ] 4.3 `git rm test-embedding-integration.js test-embedding-storage.js test-simple-bug.js test-sql-bug.js`
  - [ ] 4.4 `git rm -r test-results/`

- [ ] **Task 5 — Resolve stray root images** (AC: 4, 8)
  - [ ] 5.1 `git rm` the storybook dev screenshots + `command-palette-screenshot.png` (unless a reviewer flags one as needed).
  - [ ] 5.2 `git mv personalflow_teaser*.png assets/` (relocate the five marketing teasers) — pick the exact subdir per existing `assets/` convention.
  - [ ] 5.3 Update the three teaser references in `announcement_copy.md` to the new `assets/…` path.
  - [ ] 5.4 Record delete-vs-relocate decisions in Completion Notes.

- [ ] **Task 6 — Extend `.gitignore`** (AC: 5)
  - [ ] 6.1 Add a commented group, e.g.:
    ```
    # Lint/analysis output dumps (never commit)
    /lint-unused-vars.json
    *.lint.json
    # Ad-hoc test output screenshots
    /test-results/
    ```
    plus a guard for the recurrence class the team agrees on (one-off root `test-*.js` scripts / stray root screenshots).
  - [ ] 6.2 Scope patterns so tracked assets stay tracked: run `git check-ignore -v assets/personalflow_teaser.png tests/e2e/visual-baselines/... tests/e2e/screenshots/...` and confirm they are NOT ignored.
  - [ ] 6.3 `git status` — confirm no wanted tracked file is now flagged deleted-because-ignored.

- [ ] **Task 7 — Verify (final gate)** (AC: 6, 7, 8)
  - [ ] 7.1 `npm run typecheck` — green.
  - [ ] 7.2 `npm run lint` — green (`--max-warnings=0`). (Confirms deleting `eslint.config.mjs` did not break linting — `eslint.config.js` is the live config.)
  - [ ] 7.3 Re-run Task 1 greps — deleted paths return zero hits; relocated teasers resolve to `assets/`.
  - [ ] 7.4 `git status` sanity: only intended deletions/moves/edits staged.
  - [ ] 7.5 Populate Completion Notes: files deleted vs relocated, `.gitignore` patterns added, grep results, any image kept-because-referenced.

## Dev Notes

### Previous Story Intelligence (Story 58.1)

58.2 is the second and final story of Epic 58; 58.1 is its direct predecessor and this story builds on 58.1's outcome. Carry these forward:

- **58.1 removed the artifacts this story's trust map describes as gone.** 58.1 deleted `knowledge-graph-schema.sql`, deleted `src/utils/promptLoader.ts` + `src/prompts/*.yaml` (and the second dead loader in `src/config/ai.config.ts`), and stamped `TECHNICAL_DEBT_ANALYSIS.md` / `TEST_DEBT_ANALYSIS.md` / `PERFORMANCE_ANALYSIS.md` with `> HISTORICAL (2025-11) — do not cite as current`. **The AC1 trust map must reflect that reality** — say those artifacts are removed, not merely "don't read them." If 58.1's chosen path was _regenerate_ the schema instead of delete, adjust the trust-map wording to "the regenerated `knowledge-graph-schema.sql` is machine-generated from migrations — migrations remain canonical." Check 58.1's Completion Notes for which path was taken.
- **Proven-dead-before-delete discipline (reuse it).** 58.1's core method was: run a repo-wide reference grep, and only delete when the grep is clean; if a live importer appears, STOP and keep. Apply the same discipline to every file in this story's sweep (Task 1) — especially `eslint.config.mjs` (must confirm it's the orphan, not the live config) and the marketing teasers (must confirm they're referenced only by `announcement_copy.md`).
- **Same exit gate.** 58.1 proved "nothing live was deleted" via `typecheck + lint` staying green. 58.2 uses the identical gate; deleting `eslint.config.mjs` makes the `lint` pass especially load-bearing here.
- **Same subtractive shape.** No new runtime code, no new tests, no IPC. The deliverable is a cleaner root + a truthful CLAUDE.md.
- **The trust map should encode 58.1's decisions so they survive.** The whole point of Epic 58 is that agents read CLAUDE.md; recording "schema → migrations; prompts → inline; these root docs → historical" in the trust map is what makes 58.1's cleanup durable rather than a one-off.

### Why the trust map is the single highest-leverage change

Per the origin doc §4.4: _"Add a trust map to CLAUDE.md — the single highest-leverage prompting change for development."_ This repo's dev loop is agent-heavy; CLAUDE.md is loaded into essentially every session. A five-line "trust in this order" block prevents the entire class of "agent read the dead artifact and wrote confidently wrong code" failures that motivated Epic 58. `_bmad-output/project-context.md` already contains a mature version of this map (its "Source-of-Truth Map" section, lines 36–43) — mine it for exact wording; CLAUDE.md and project-context should agree.

### Root-sweep inventory (git-tracked, verified present)

| Path                                 | Size    | Disposition              | Note                                                                        |
| ------------------------------------ | ------- | ------------------------ | --------------------------------------------------------------------------- |
| `lint-unused-vars.json`              | ~3.5 MB | delete                   | lint output dump; every root glob pays for it                               |
| `emergency-patch.js`                 | ~2.4 KB | delete                   | one-off script, no importer/script                                          |
| `eslint.config.mjs`                  | ~8.4 KB | delete                   | **orphan**; live config is `eslint.config.js` (18.2 KB), used by `eslint .` |
| `test-embedding-integration.js`      | ~2.5 KB | delete                   | one-off root test script                                                    |
| `test-embedding-storage.js`          | ~5.4 KB | delete                   | one-off root test script                                                    |
| `test-simple-bug.js`                 | ~1.8 KB | delete                   | one-off root test script                                                    |
| `test-sql-bug.js`                    | ~7.9 KB | delete                   | one-off root test script                                                    |
| `test-results/*.png` (6 files)       | —       | delete                   | committed test output, not a baseline                                       |
| `storybook-*.png` (13 files)         | —       | delete                   | dev screenshots, no referencing doc                                         |
| `command-palette-screenshot.png`     | ~58 KB  | delete                   | dev capture, no referencing doc                                             |
| `personalflow_teaser*.png` (5 files) | —       | **relocate → `assets/`** | referenced by `announcement_copy.md` (update refs)                          |

**Do NOT touch** the legitimately-tracked image sets: `assets/icon*.png`, `assets/personalFlow.png`, `src/renderer/src/assets/*.png`, `src/stories/assets/*.png`, `extensions/linkedin/icons/*.png`, `tests/e2e/visual-baselines/**`, `tests/e2e/screenshots/**`. These are build assets / Storybook fixtures / visual-regression baselines — deleting or ignoring them breaks builds or tests.

### `.gitignore` guardrails

Current `.gitignore` already ignores `.test-results.json`, `coverage/`, `reports/mutation/`, `debug-*.png`, and `*_REPORT.md`/`*_REVIEW.md`/`*_SUMMARY.md`. It does NOT ignore `lint-unused-vars.json` or the `test-results/` directory (note: distinct from the already-ignored `tests/e2e-results/`). Add narrowly-scoped patterns; verify with `git check-ignore -v` that no wanted tracked asset is caught. Root-anchor patterns (`/lint-unused-vars.json`, `/test-results/`) to avoid ignoring same-named files deeper in the tree.

### What NOT to do (regression guardrails)

- ❌ Do NOT delete `eslint.config.js` — that is the LIVE config. Only the `.mjs` duplicate goes.
- ❌ Do NOT delete the marketing teasers — relocate them and fix `announcement_copy.md`.
- ❌ Do NOT delete any `assets/`, `src/**/assets/`, `tests/e2e/visual-baselines/`, or `tests/e2e/screenshots/` image.
- ❌ Do NOT put corrected COUNTS back into CLAUDE.md — use directory pointers (counts rot; that's the whole lesson).
- ❌ Do NOT add runtime code, tests, or IPC. Subtractive + documentation only.
- ❌ Do NOT broaden `.gitignore` so aggressively that a wanted tracked file becomes ignored.

### Testing strategy

No new tests. The regression net is `typecheck + lint + git status` (AC7) plus the clean-reference grep (AC8). The `lint` gate specifically proves the `eslint.config.mjs` deletion was safe. If the reviewer wants automated recurrence prevention beyond `.gitignore`, that is a CI concern for a separate change, not this story.

### Naming / convention reminders

- CLAUDE.md edits are prose — keep the existing heading style and blockquote (`>`) conventions already used in the file.
- Match `assets/` subdirectory naming to whatever convention already exists there when relocating teasers (check `git ls-files assets/`).
- Product name stays **PersonalFLOW** (capital FLOW) in any user-facing prose touched.

### Project Structure Notes

Files to UPDATE:

- `CLAUDE.md` — add source-of-truth map (AC1); replace rot-prone counts with pointers (AC2).
- `announcement_copy.md` — update 3 teaser image references to relocated `assets/` path (AC4).
- `.gitignore` — add recurrence-prevention patterns (AC5).

Files to DELETE:

- `lint-unused-vars.json`, `emergency-patch.js`, `eslint.config.mjs`
- `test-embedding-integration.js`, `test-embedding-storage.js`, `test-simple-bug.js`, `test-sql-bug.js`
- `test-results/` (directory of committed PNGs)
- `storybook-*.png` (13), `command-palette-screenshot.png`

Files to RELOCATE (git mv, keep tracked):

- `personalflow_teaser.png`, `personalflow_teaser_hires.png`, `personalflow_teaser_linkedin.png`, `personalflow_teaser_producthunt.png`, `personalflow_teaser_reddit.png` → `assets/`

Files that MUST NOT change:

- `eslint.config.js` (live) · `assets/**` existing icons · `src/**/assets/**` · `tests/e2e/visual-baselines/**` · `tests/e2e/screenshots/**` · all `src/` runtime code.

### References

- Epic file: `_bmad-output/planning-artifacts/epics.md` § "Epic 58: Repo Truth — Context Hygiene" → "Story 58.2: Trust Map + Root Sweep" (FR-AR42).
- Origin analysis: `docs/05-implementation/2026-07-02-architecture-review-unknown-unknowns.md` → §4.4 "Prompting your development (CLAUDE.md and agent context)" (trust-map template, stale-precision list, root-debris list).
- Canonical trust-map wording to mirror: `_bmad-output/project-context.md` → "Source-of-Truth Map" (lines 36–43) and "Technology Stack & Versions" version-drift note (line 32).
- Predecessor story: `_bmad-output/implementation-artifacts/58-1-remove-the-artifacts-that-lie.md` (its Completion Notes record the schema delete-vs-regenerate and prompt delete-vs-wire decisions the trust map must reflect).
- Target file (agent standing instructions): `CLAUDE.md` (repo root).
- Live ESLint config (keep): `eslint.config.js`; orphan (delete): `eslint.config.mjs`; lint invocation: `package.json` → `"lint": "eslint ."`.
- Marketing image consumer: `announcement_copy.md` (references `personalflow_teaser_*` — lines ~80/84/85).
- Trust-map path targets: `src/database/migrations/`, `src/services/kg/transformers/extraction/*`, `src/services/kg/intelligence/linkedin/LinkedInProfileLLMExtractor.ts`, `src/electron/ai-worker/index.ts`, `src/services/kg/workflows/deduplication/config/DeduplicationConfig.ts`, `src/services/kg/workflows/merge/MergeOperationsService.ts`, `src/services/kg/workflows/deduplication/merge/GoldenRecordBuilder.ts`.
- `.gitignore` (repo root) — extend, verify with `git check-ignore -v`.

## Open Questions for Architect (resolve before merging the story PR)

1. **Teaser relocation target.** Confirm `assets/` (vs `assets/marketing/` or `docs/assets/`) as the home for the five marketing teasers, and confirm updating `announcement_copy.md` in the same PR is acceptable.
2. **Storybook screenshots — delete all?** Default is delete (no referencing doc found). Confirm none are a needed design reference before removal; if any is, relocate under `assets/` or `docs/` instead.
3. **`.gitignore` recurrence-guard scope.** How aggressive should the guard against one-off root `test-*.js` scripts be? A blanket `/test-*.js` ignore could surprise a future legitimately-tracked root test — recommend ignoring the specific known offenders + a documented convention rather than a broad glob. Confirm.

## Dev Agent Record

### Agent Model Used

(populate when implementing)

### Debug Log References

### Completion Notes List

### File List
