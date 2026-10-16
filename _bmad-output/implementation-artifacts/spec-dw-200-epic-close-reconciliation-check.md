---
title: 'DW-200 — Epic-close reconciliation check (scripts/check-epic-close.cjs)'
type: 'feature'
created: '2026-10-16'
baseline_revision: '76f32a93adccddbb0bc354b1f7e61277f229222e'
status: 'done'
review_loop_iteration: 0
followup_review_recommended: false
context:
  - '{project-root}/scripts/check-sprint-status.cjs'
  - '{project-root}/tests/unit/config/sprint-status-check.test.ts'
warnings:
  - 'oversized' # ~2.7k tokens: the matrix carries the epic-file and revision rules the reviewers need
deferred:
  - summary: >-
      The retrospective workflow never runs check:epic-close itself; it is only documented in the root CLAUDE.md Commands line and the script header.
    evidence: |-
      A bmad-retrospective run follows its own step files and may never act on a CLAUDE.md line. The installer-safe hook is a team override, _bmad/custom/bmad-retrospective.toml (activation_steps_prepend or persistent_facts), the same surface _bmad/custom/bmad-create-epics-and-stories.toml already uses. The DW-200 decision asked only to document the check, and the fix edits agent workflow configuration, so it is deferred rather than patched.
    location: >-
      CLAUDE.md:91; _bmad/custom/bmad-retrospective.toml (does not exist)
    severity: low
  - summary: >-
      No workflow records final_revision, so check:epic-close reports missing-final-revision for every done story unless someone writes the landed SHA by hand.
    evidence: |-
      No file under .claude/skills/, _bmad/ or the installed bmad-loop tool (~/.local/share/uv/tools/bmad-loop) contains "final_revision". The 29 artifacts that carry it were written by hand or ad hoc (e.g. 1a36dcbac "docs(53-4): record final_revision commit hash in story frontmatter"). check:epic-close 86, the most recent close (2026-10-14), exits 1 with 10 problems, all missing-final-revision. The intent requires the check, so the check is right. The gap is upstream: a writer step that records the landed dev commit (a team override under _bmad/custom/ for the build/dev workflows, or the bmad-loop orchestrator at merge time). That is agent workflow configuration outside DW-200's intent, so it is deferred.
    location: >-
      scripts/check-epic-close.cjs:302 (collectRevisions); no final_revision writer in _bmad/custom/ or the bmad-loop orchestrator
    severity: medium
---

<intent-contract>

## Intent

**Problem:** At epic close, stories can be `done` in their spec while `sprint-status.yaml` still says `ready-for-dev`. This happened to 62.2, 62.4 and 62.5 (Epic 62 retro, finding 15 and item 27). `check:sprint-status` compares tracker rows against one primary file per story, and a story file hides its spec. It never looks at the epic row, the epic file, or whether the landed revision reached dev. That is still a manual check (DW-200, decision 2026-10-06).

**Approach:** Add `scripts/check-epic-close.cjs <epic>`, a read-only CLI. For one epic it reports every mismatch between story files, spec files, tracker story rows, the tracker epic row and the epic file's frontmatter status. It verifies that each done story's `final_revision` is an ancestor of dev, and exits 1 on any mismatch. It imports `check-sprint-status.cjs` parsing and exceptions instead of re-implementing them. Add `npm run check:epic-close`, and document running it before a retrospective.

## Boundaries & Constraints

**Always:**

- Reuse `check-sprint-status.cjs` exports for tracker parsing, status extraction and normalization (aliases, `spec-<key>.md` fallback, `*-REVIEW.md` skip), its `findProblems`, and `applyExceptions` against `scripts/sprint-status-exceptions.json`. Explained problems print but don't fail. Stale-exception reporting stays with `check:sprint-status`.
- Any refactor of `check-sprint-status.cjs` must preserve behavior: its existing tests and `node scripts/check-sprint-status.cjs` must still pass unchanged. It must stay dependency-free.
- The check is read-only. No `git fetch`, no file writes. Print the ref checked and its short SHA, so a stale `origin/dev` is visible.
- Exit codes: 0 means clean, 1 means a mismatch, 2 means a usage or setup error (bad argument, epic unknown to the tracker, unresolvable ref).

**Never:**

- Edit installer-managed BMAD skills (`.claude/skills/bmad-*`, `_bmad/**` step files), `sprint-status.yaml`, the deferred-work ledger or the exceptions file.
- Add the check to CI. It runs on demand.
- Accept epic-close-only problem kinds in `sprint-status-exceptions.json`, because `check:sprint-status` would flag them as stale.

## I/O & Edge-Case Matrix

| Scenario                                   | Input / State                                                                                                  | Expected Output / Behavior                                                                          | Error Handling          |
| ------------------------------------------ | -------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- | ----------------------- |
| Clean closed epic                          | All story rows `done`, files `done`, epic row `done`, epic file `done`, every `final_revision` ancestor of ref | ✅ line, exit 0                                                                                     | —                       |
| Spec skew hidden by story file (62.2 case) | `62-2-x.md` Status `ready-for-dev` = tracker, `spec-62-2-x.md` status `done`                                   | `[spec-status-mismatch]` naming spec file + both statuses; story counted as done for revision check | exit 1                  |
| Primary-file problems                      | story file vs tracker mismatch, missing file past backlog, untracked file, slug variant (epic-scoped)          | same kinds/wording as `check:sprint-status`; matching exception → listed as explained               | exit 1 unless explained |
| Epic not closed                            | every story row `done`, epic row `in-progress`                                                                 | `[epic-status-mismatch]` expected done                                                              | exit 1                  |
| Epic closed early                          | epic row `done`, some story row not `done`                                                                     | `[epic-status-mismatch]` naming open stories                                                        | exit 1                  |
| Epic file vs tracker                       | file `status` delivery value ≠ epic row; or file `draft`/`validated`/no status while epic row `done`           | `[epic-file-status-mismatch]`                                                                       | exit 1                  |
| Epic file absent                           | no `epics/epic-0*N-*.md` and no `--epic-file`                                                                  | warning line, comparison skipped                                                                    | not a failure           |
| Done story without revision                | no non-empty `final_revision` in its story or spec frontmatter (`''` counts as empty)                          | `[missing-final-revision]`                                                                          | exit 1                  |
| Revision not landed                        | `final_revision` resolves but is not an ancestor of ref (e.g. squash-merged branch commit)                     | `[revision-not-in-dev]` with hint to record the landed dev commit                                   | exit 1                  |
| Unknown revision                           | `final_revision` does not resolve to a commit locally                                                          | `[unknown-revision]`                                                                                | exit 1                  |
| Bad invocation                             | no epic / non-numeric / epic absent from tracker / ref unresolvable when needed                                | usage or error message on stderr                                                                    | exit 2                  |

</intent-contract>

## Code Map

- `scripts/check-sprint-status.cjs` -- reuse source. `parseDevelopmentStatus` (block parser, line numbers), `normalizeStatus` (+`ALIASES`), `extractStatus` (body `Status:` wins over frontmatter; frontmatter may follow a `#` title line, `lines[2] === '---'`), `yamlStatusValue` (no-regex line reader, Sonar S8786), `STORY_FILE`/`SPEC_FILE` patterns, `readStoryArtifacts` (story file wins, so the spec is dropped: the gap), `findProblems`, `applyExceptions`, `DEFAULT_DIR`/`DEFAULT_EXCEPTIONS` (not exported yet), `storyId`/`isStoryKey`.
- `tests/unit/config/sprint-status-check.test.ts` -- test idiom to mirror. CJS `createRequire`; real `node:fs` via `require`, because the global setup mocks ESM `fs`. Temp dirs come from `mkdtempSync(tmpdir())`. Runs in the vitest project that includes `tests/unit/config/**`.
- `scripts/sprint-status-exceptions.json` -- read only. 36 explained entries, including `status-mismatch` 59-1, `missing-story-file` for 32.x and 64.x.
- `_bmad-output/implementation-artifacts/sprint-status.yaml` -- tracker. Epic rows are `epic-N`. Story vocabulary is backlog/ready-for-dev/in-progress/review/done. `epic-62: in-progress`, although all six 62.x rows are `done`.
- `_bmad-output/planning-artifacts/epics/epic-NN-<slug>.md` -- epic files, zero-padded below 10 (`epic-01-…`). Frontmatter `status:` takes `validated`/`draft` (planning) or `done`/`in-progress`/`superseded`/`deferred`, with quotes and trailing `# comment`s. Epic 62 has no status. Epics 17, 18 and 30 have no file, and 86–88 live in `planning-artifacts/epics-app-shell-nav-rail.md`.
- `final_revision` -- the only landed-revision frontmatter key, in 26 files. Values may be full or short SHAs, quoted or not, `''`, or carry a trailing `# comment` (spec-61-6b). Against `origin/dev`, 8 are not ancestors (squash merges), `spec-62-2` is `''`, and `62-1` has no spec and its story file carries only `baseline_commit`.
- `package.json:89` -- `check:sprint-status` entry. Add `check:epic-close` beside it.
- `CLAUDE.md:91` -- "Non-obvious ones" commands line. The documentation goes here (auto-loaded for every agent, including retrospective runs). Installer-managed skills stay untouched.
- `scripts/check-startup-bundle.cjs:322` -- `parseArgs` idiom (`--flag value` / `--flag=value`, `{ error }` result).
- ESLint ignores `scripts/`, and diff coverage only measures `src/**`. Prettier still formats staged files.

## Tasks & Acceptance

**Execution:**

- `scripts/check-sprint-status.cjs` -- generalize `yamlStatusValue` into a `yamlFieldValue(line, key)` reader. Extract a frontmatter-range helper from `extractStatus`. Add an exported `readFrontmatterField(text, key)` (raw last value or null) and `listStoryArtifacts(dir)` (every story and spec file with `kind: 'story'|'spec'`, story files first). Rebuild `readStoryArtifacts` on top of it. Export these plus `DEFAULT_DIR`, `DEFAULT_EXCEPTIONS`, `storyId` and `isStoryKey` -- epic-close reuses the parser instead of copying it, with behavior unchanged.
- `scripts/check-epic-close.cjs` -- new CLI: `<epic>` (`62` or `epic-62`), `--ref <git-ref>` (default `origin/dev` if it resolves, else `dev`), `--epic-file <path>`. `runCheck({ epic, dir, epicsDir, epicFile, exceptions, git })` returns `{ problems, explained, warnings, exitCode, ... }`. The git adapter is injectable: `resolve(rev)`, `isAncestor(sha, refSha)`, built on `execFileSync('git', …)` with `GIT_DIR`/`GIT_WORK_TREE`/`GIT_INDEX_FILE` stripped. The header comment documents the problem kinds, exit codes, and "run before an epic retrospective". It implements the matrix.
- `tests/unit/config/epic-close-check.test.ts` -- unit tests for every matrix row, with fake git for pure rows plus one real temp-repo test of the git adapter (ancestor vs side-branch commit, short SHA, unknown SHA). Also covers CLI arg parsing and the new `check-sprint-status` exports (`readFrontmatterField` with a trailing comment and `''`, plus `listStoryArtifacts` returning both kinds).
- `package.json` -- add `"check:epic-close": "node scripts/check-epic-close.cjs"` after `check:sprint-status`.
- `CLAUDE.md` -- add `check:epic-close` to the non-obvious commands: `npm run check:epic-close -- <epic>` before an epic retrospective (statuses + landed revisions; on demand, not CI).

**Acceptance Criteria:**

- Given the repo as of this change, when `npm run check:epic-close -- 62` runs, then it exits 1 and reports at least: `epic-62` row `in-progress` vs all-done stories, the epic file's missing status, and `missing-final-revision` for 62-1 and 62-2. It reports no false mismatch for 62.3–62.6, whose revisions are ancestors of `origin/dev`.
- Given the change, when `node scripts/check-sprint-status.cjs` and the existing `sprint-status-check.test.ts` run, then both pass with identical results (0 unexplained, 0 stale, 36 explained).
- Given `npm run check:epic-close` with no argument or `abc`, when it runs, then it prints usage to stderr and exits 2.

## Spec Change Log

## Review Triage Log

### 2026-10-16 — Review pass

- verdicts: 32 findings — high 0, medium 3, low 22, false 7, maybe-false 0
- findings:
  - `[medium]` `[patch]` (blind) groupStories gave a fileless tracker key the files of an untracked key with the same N-M id, so `check:epic-close 65` reported `revision-not-in-dev:65-2` from `spec-65-2-app-intents-phase2.md`, though its exception says that spec is a different story. Patched: pairing dropped, so revisions come only from exact-key files and an untracked key is checked under its own key. Epic 65 now reports `missing-final-revision:65-2-implement-addcontactintent` and `revision-not-in-dev:65-2-app-intents-phase2`, and the test was updated.
  - `[low]` `[patch]` (blind) specProblems also compared the hidden spec with the tracker, so a stale tracker gave two problems, and the spec one could not be explained. Patched: the spec is compared only with the story file it hides behind, and a test covers an excepted status-mismatch with spec = story → exit 0.
  - `[low]` `[reject]` (blind) Done stories with no file at all (32-1..5, 64-x, 65-x) can never pass `missing-final-revision`. True, but it only affects closed historical epics built from plans. Future stories get spec files, and exempting them needs a new branch keyed on exceptions.
  - `[false]` `[reject]` (blind) Epics 7 and 32 fail `epic-status-mismatch` forever. The tracker header defines epic `done` as "All stories in epic completed". A done epic with backlog stories violates its own definition, so the report is accurate. The 7-4/7-5 exception covers the story file's `deferred` wording, not the epic close.
  - `[low]` `[reject]` (blind) `final_revision` is not checked against a SHA pattern, so `HEAD` or a ref name would pass. No workflow writes a revspec there: all 26 real values are SHAs or `''`. The fix adds a guard against an input nobody produces.
  - `[low]` `[patch]` (blind) With a stale origin/dev, a story merged after the last fetch gets advice that only says to record the landed commit. Patched: the `revision-not-in-dev` message now adds "or `git fetch` if <ref> predates the merge". The "explicit `--ref` unresolved but not needed" part is refuted: the output says `(unresolved, not needed)` and no result depended on it.
  - `[low]` `[reject]` (blind) readFrontmatterField reads the body when the frontmatter has no closing `---`. extractStatus already behaved this way before the refactor. It needs malformed frontmatter, which no artifact has, and the fix is an added guard.
  - `[low]` `[reject]` (blind) The epic-file lookup takes the first of several matches and does not skip `-REVIEW.md`. No epic directory holds such files (reviews live in `planning-artifacts/reviews/`), and several matches already print a warning.
  - `[low]` `[reject]` (blind) `superseded`/`deferred` epic files count as delivery claims against `backlog` rows (epics 12, 13, 37, 41, 43). For superseded the report is accurate: the tracker vocabulary allows `superseded`, as epic-68 shows. It only triggers when someone runs a close check on a never-started retired epic.
  - `[low]` `[patch]` (blind) Tests missed several branches: the several-epic-files warning, main's catch, the isAncestor rethrow, the explained line, and loading the default exceptions file. Patched together with the two verification-gap rows below: tests added for each, plus a real-git assertion that isAncestor throws on exit 128.
  - `[low]` `[reject]` (blind) Story and spec files are read two or three times per run. That costs well under 100 ms in an on-demand CLI. Sharing one listing would need a new export shape or would duplicate the dedup logic the intent says to reuse.
  - `[low]` `[defer]` (blind) Nothing makes bmad-retrospective run the check. The fix belongs in a team override (`_bmad/custom/bmad-retrospective.toml`), which is agent workflow configuration, so the item is deferred. It is recorded in frontmatter `deferred`.
  - `[low]` `[reject]` (edge) A revspec in `final_revision` passes the ancestry check. Same entry as the blind-hunter SHA-pattern row above: no producer writes revspecs, and the fix is an added guard.
  - `[low]` `[reject]` (edge) `final_revision: null` / `~` / `# TBD` is reported as `unknown-revision` instead of `missing-final-revision`. It still fails, only the kind differs, and no artifact uses these values.
  - `[low]` `[reject]` (edge) Epic-file `status: # TBD` is read as the delivery value `# tbd`. No epic file has a comment-only status, and the fix is a guard.
  - `[low]` `[reject]` (edge) CRLF files never match the `---` fence. `grep -l $'\r'` finds no CRLF file in implementation-artifacts or epics, and extractStatus already behaved this way before the change.
  - `[low]` `[reject]` (edge) readFrontmatterField with no closing fence. Same as the blind-hunter row above.
  - `[low]` `[reject]` (edge) A fileless done story whose missing-story-file is excepted still fails `missing-final-revision`. Same as the blind-hunter row above.
  - `[false]` `[reject]` (edge) A done epic with frozen backlog stories always fails. Same refutation as the blind-hunter row above: the tracker's own definition of `done`.
  - `[low]` `[reject]` (edge) An epic row that is `done` with zero story rows reconciles vacuously. The only zero-story epics in the tracker are epic-43 (backlog) and epic-68 (superseded), and catching this needs a new branch.
  - `[medium]` `[patch]` (edge) With several untracked variants, the file the slug-variant line names and the file the revision check reads could differ. Same root cause as the first row, and dropping the pairing fixes both.
  - `[low]` `[patch]` (edge) A relative `--epic-file` resolved against npm's cwd, the package root. Patched: it now resolves against `INIT_CWD || process.cwd()`. Verified by running from `_bmad-output/planning-artifacts/` with `--epic-file epics-app-shell-nav-rail.md` (exit 0).
  - `[low]` `[reject]` (edge) When no ref resolves, the problems already collected are dropped and only the ref error prints. That needs a clone with neither origin/dev nor dev. The user fixes the ref and reruns, and carrying the problems through would add output paths.
  - `[low]` `[patch]` (verification-gap) Epic scoping was not tested against epics whose number starts with the same digit. Patched: a `91-1-other` row and `spec-90-2-x.md` were added to the primary fixture and asserted absent. The `${n}` mutation now fails two tests.
  - `[medium]` `[patch]` (verification-gap) No test loaded the real exceptions file or printed the explained line. Patched: a runCheck test with no `exceptions` option, plus a main test that asserts the `~ [status-mismatch] … (explained: …)` line.
  - `[low]` `[patch]` (verification-gap) main's catch → exit 2 and the isAncestor rethrow were untested. Patched: main on a directory without sprint-status.yaml returns 2 with `check:epic-close:` on stderr, a fake git whose isAncestor throws also returns 2, and a real-git test checks the throw on exit 128.
  - `[low]` `[defer]` (intent) Documentation lives in CLAUDE.md, not in the retrospective workflow. Grouped with the blind-hunter bmad-retrospective row and deferred for the same reason.
  - `[false]` `[reject]` (intent) Tests use synthetic fixtures, not the real tracker. Synthetic fixtures are the established idiom (`sprint-status-check.test.ts`). The real tracker was exercised in verification (AC1 on epic 62, plus a sweep of all 87 epics), and the real exceptions file is now loaded by a test.
  - `[false]` `[reject]` (intent) Most closed epics fail on real data, which a "content landed" reading would call false positives. The intent says "exists in dev history", and the tracker note says "ancestors of dev". A squashed branch commit is not reachable from dev, so these reports are accurate.
  - `[false]` `[reject]` (intent) Explained mismatches don't fail, and a missing epic file is only a warning. The exceptions are the conventions of `check-sprint-status` that the intent says to reuse, and an absent epic file has no status that could mismatch.
  - `[false]` `[reject]` (intent) `yamlScalar` duplicates regex stripping. No generic scalar helper exists to reuse: normalizeStatus carries status-only semantics (aliases, lowercasing, dash split), and the reviewer named no concrete harm.
  - `[false]` `[reject]` (intent) The artifact-only receipt does not apply, and the spec is untracked but not ignored. That is correct, and it is not a defect: the receipt is not asserted, and the spec is committed with the change.

### 2026-10-16 — Review pass

- verdicts: 29 findings — high 0, medium 3, low 13, false 13, maybe-false 0
- findings:
  - `[medium]` `[defer]` (blind) No workflow writes `final_revision`, so the check fails nearly every closed epic. Confirmed: no file under `.claude/skills/`, `_bmad/` or the installed bmad-loop tool contains the key, and `check:epic-close 86` (closed 2026-10-14) exits 1 with 10 problems, all `missing-final-revision`. The intent requires the check, so the missing piece is an upstream writer step in agent workflow configuration. Recorded in frontmatter `deferred`.
  - `[false]` `[reject]` (blind) Ancestry-only "landed" does not fit squash merges, and the tool does not look up the landed commit. carried: same claim as the first pass's `(intent)` "content landed" row. The intent says "ancestor of dev" and gives a squashed branch commit as the example `revision-not-in-dev`, and the message already says to record the squash merge.
  - `[false]` `[reject]` (blind) The DW-190 scope (epic registry `index.md`, phantom story refs) is not implemented. DW-190 is still `status: open` in its own ledger entry, and its decision is to extend "the scripts/check-epic-close.cjs built for DW-200", which makes it follow-on work. The DW-200 intent names five records, and the registry is not one of them. Nothing is lost.
  - `[low]` `[defer]` (blind) DW-200 is closed while the retrospective still never runs the check. carried: the first pass deferred this (bmad-retrospective team override). It is already in frontmatter `deferred`, so it is not deferred again.
  - `[false]` `[reject]` (blind) The ledger says DW-200 is done while the spec says `in-review`. `in-review` is this follow-up pass's transient state, and finalization sets `done`. The ledger edit is uncommitted orchestrator bookkeeping that this build may not touch.
  - `[low]` `[reject]` (blind) The `pass --epic-file` hint leads multi-epic documents (`epics-app-shell-nav-rail.md`, epics 86–88) into an unsatisfiable rule. True if a user passes the shared doc for 86 and then for 87. But it affects one document, nobody is required to pass it (no flag means a warning only), and detecting multi-epic docs needs a new branch.
  - `[low]` `[reject]` (blind) The `epic-file-status-mismatch` "expected" value can be invalid (epic 12 `superseded` → expected `backlog`; epic 43 `deferred`). carried: the first pass's `superseded`/`deferred` delivery-claim row, rejected because it only triggers on never-started retired epics.
  - `[low]` `[reject]` (blind) There is no way to acknowledge an accepted epic-close problem (fileless 64.x/65.x, epic 7). carried: the first pass's rows on fileless done stories (`[low]` reject) and on done epics with frozen backlog (`[false]` reject). The intent forbids epic-close kinds in the exceptions file.
  - `[low]` `[reject]` (blind) A bare short SHA does not make a stale `origin/dev` visible. The intent prescribes exactly "the ref checked and its short SHA", which is implemented, and `revision-not-in-dev` already suggests `git fetch`. Adding a commit date needs a new git-adapter method for a staleness signal the user can already get.
  - `[low]` `[reject]` (blind) Git's stderr is dropped, and an ambiguous short SHA is reported as `unknown-revision`. Shares a root cause with the edge row on `createGit` error handling. `isAncestor` only receives SHAs `resolve` already accepted, so its exit 128 is practically unreachable. An ambiguous 7–9 character SHA still fails with "check the SHA". Telling git errors apart needs new guard branches.
  - `[medium]` `[patch]` (blind) The real-exceptions test proves nothing (the CLEAN fixture has no problems). Same defect as the verification-gap row below. Patched: the test now rebuilds the first `status-mismatch` entry of `scripts/sprint-status-exceptions.json` in a temp tracker, passes no `exceptions`, and asserts it is explained with the file's reason and exit 0. Mutating `exceptions || loadExceptions()` to `exceptions || []` now fails it.
  - `[low]` `[patch]` (blind) The relative `--epic-file` fix has no regression test (and `INIT_CWD` is read inside `runCheck`). Same defect as the verification-gap `INIT_CWD` row. Patched: a test stubs `INIT_CWD` with `vi.stubEnv` and passes a relative `epicFile`, and `afterEach` now runs `vi.unstubAllEnvs()`. Mutating the resolution to `path.resolve(epicFile)` now fails it. The stale-`INIT_CWD` part is rejected in the edge row below.
  - `[false]` `[reject]` (blind) The ✅ line names the ref even when it is `(unresolved, not needed)`, including a mistyped explicit `--ref`. carried: the first pass refuted the same claim. An unneeded ref means no done story records a revision, and any done story without one fails `missing-final-revision`, so ✅ with an unresolved ref only happens with zero done stories, where the sentence is vacuously true.
  - `[false]` `[reject]` (blind) `storyId` is exported for nothing. `check-sprint-status.cjs:221` uses it internally, and the spec's task lists it as an export. No consumer can diverge from it, and the reviewer named no harm.
  - `[false]` `[reject]` (blind) The CLI test finds the script through `process.cwd()`. That is the established idiom (`tests/unit/config/check-startup-bundle.test.ts:44`), and vitest runs from the repo root through the npm scripts.
  - `[low]` `[reject]` (edge) In `createGit.resolve`, a catch-all null misreports a missing git, a non-repo cwd or an ambiguous short SHA. Same root cause as the blind stderr row. The cwd is pinned to `REPO_ROOT`, git is always present for this repo's developers, and an ambiguous 7+ character SHA is improbable and still fails. The fix adds error-code branches.
  - `[low]` `[reject]` (edge) An inherited stale `INIT_CWD` misdirects a relative `--epic-file` on a plain `node` run. Reproducible only by exporting `INIT_CWD` by hand: this session's shell has it unset, and npm sets it correctly for `npm run`. The guard (`npm_lifecycle_event` check) adds a branch.
  - `[false]` `[reject]` (edge) A story whose story file and spec record different `final_revision`s is flagged although one is landed. The `revision-not-in-dev` line names the specific file whose SHA is not in dev, which is a stale record to fix, as the matrix's "Revision not landed" row prescribes. On real data no story records `final_revision` in both files: of the 13 keys with both files, each has one line.
  - `[false]` `[reject]` (edge) When every story row is done and the epic row and file are both `in-progress`, two problems appear for one lagging row. Both the epic row and the epic file must change to close the epic, so each line names a distinct record to fix. The intent's Approach covers "every mismatch between … tracker story rows … and the epic file's frontmatter status", and AC1 requires the epic-62 file finding.
  - `[medium]` `[patch]` (verification-gap) The test meant to cover loading the real exceptions file cannot see whether it was loaded. Pre-verified. Grouped with the blind real-exceptions row; same patch.
  - `[low]` `[patch]` (verification-gap) Relative `--epic-file` (`INIT_CWD`) handling has no test. Pre-verified. Grouped with the blind relative-`--epic-file` row; same patch.
  - `[low]` `[reject]` (verification-gap) The first pass's `[medium] [patch]` row says the real-exceptions gap was closed, which was not true. The fix would edit this build's spec. This pass's patch closes the gap, and this log records it.
  - `[false]` `[reject]` (intent) The ledger edit conflicts with "Never edit … the deferred-work ledger". The build commit `d7fe64e8ade2682cb6f63be041423dd5e9d02081` does not touch `deferred-work.md`. The working-tree ledger edit (DW-200 resolution, DW-275) is the orchestrator's bookkeeping, which this run was told not to modify.
  - `[false]` `[reject]` (intent) Epic-file output goes beyond the matrix (epic 62 "status (none), expected done" under an `in-progress` row) and double-reports. Same refutation as the edge epic-file row above.
  - `[false]` `[reject]` (intent) With spec = story = done and a lagging tracker, only an explainable `status-mismatch` is reported. That is `check:sprint-status`'s kind for exactly this divergence: it fails unless an exception explains it, so nothing is missed. The first pass deliberately compared the spec only with its story file.
  - `[false]` `[reject]` (intent) The epic-row rule reads tracker rows only, and story files never feed it. Every story-file vs row divergence is already reported (`status-mismatch`, `missing-story-file`, `untracked-story-file`, `spec-status-mismatch`), so a story-file vs epic-row divergence always surfaces through the row.
  - `[low]` `[reject]` (intent) Some epics can never pass (excepted fileless stories, descoped backlog, squash merges). carried: the first pass's fileless-story `[low]` reject, its frozen-backlog `[false]` reject and its "content landed" `[false]` reject.
  - `[low]` `[defer]` (intent) "Before a retrospective" is met only as `CLAUDE.md` text. carried: the first pass's `(intent)` defer, already in frontmatter `deferred`, not deferred again.
  - `[false]` `[reject]` (intent) Tests mostly sit below the CLI surface, and AC1 and the 62.2 skew are verified only manually or synthetically. carried: the first pass's synthetic-fixtures `[false]` reject. AC1 was re-run in this pass (epic 62: exit 1, the four AC1 findings).

## Design Notes

A story is "done" for the revision check if its tracker row **or any** of its files says `done`. That is exactly the 62.2 skew: the spec was done while the tracker lagged.

Epic-file rule: `draft`, `validated` or a missing status is a planning state. It is compatible with any tracker epic status except `done`, because closing the epic must close the file. Any other value is a delivery claim and must equal the tracker row. The epic-row rule covers done-ness only (all stories done ⇔ row `done`). Backlog vs in-progress is about starting an epic, not closing it, and the tracker deliberately keeps never-started Epics 19 and 20 at `backlog`.

Output mirrors `check:sprint-status`: `  ✗ [kind] detail` lines, a `ref: origin/dev @ <short-sha>` line, and a summary line, `epic-close 62: N problem(s), M explained.`

## Verification

**Commands:**

- `npx vitest run tests/unit/config/epic-close-check.test.ts tests/unit/config/sprint-status-check.test.ts` -- expected: all pass
- `node scripts/check-sprint-status.cjs` -- expected: exit 0, `0 unexplained, 0 stale exception(s), 36 explained.`
- `npm run check:epic-close -- 62; echo $?` -- expected: the Epic 62 findings from AC1, exit 1
- `npm run check:epic-close -- 53; echo $?` -- expected: runs without crashing and reports the real state (the 53-1 revision is not an ancestor)
- `npm run typecheck` -- expected: pass (the test file is TS)

## Auto Run Result

Status: done

**Summary:** This pass was a follow-up review of DW-200. The change itself is unchanged: `scripts/check-epic-close.cjs` (`npm run check:epic-close -- <epic>`) is a read-only, on-demand reconciliation for one epic. It compares story files, specs hidden behind story files, tracker story rows, the tracker epic row and the epic file's frontmatter `status`. It also verifies that every done story's `final_revision` is an ancestor of `origin/dev`, falling back to `dev`. Exit codes: 0 clean, 1 mismatch, 2 usage or setup error. It reuses `check-sprint-status.cjs` (tracker parsing, status extraction and aliases, `findProblems`, `applyExceptions` with `sprint-status-exceptions.json`). Running it before an epic retrospective is documented in the root `CLAUDE.md` and the script header. This pass changed only tests: two of the first pass's test patches turned out not to verify what they claimed, and both are now fixed.

**Files changed (whole change since `76f32a93adccddbb0bc354b1f7e61277f229222e`):**

- `scripts/check-epic-close.cjs`: the new CLI and `runCheck`, with an injectable git adapter (`resolve`, `isAncestor`). Unchanged in this pass.
- `scripts/check-sprint-status.cjs`: `yamlFieldValue`, a frontmatter-range helper, and new exports (`readFrontmatterField`, `listStoryArtifacts`, `describeProblem`, `storyId`, `isStoryKey`, `DEFAULT_DIR`, `DEFAULT_EXCEPTIONS`). Its output is unchanged. Not touched in this pass.
- `tests/unit/config/epic-close-check.test.ts`: 74 tests. This pass rewrote the real-exceptions test, added an `INIT_CWD` relative `--epic-file` test, and added `vi.unstubAllEnvs()` to `afterEach`.
- `package.json`: the `check:epic-close` script.
- `CLAUDE.md`: the Commands line says to run it before an epic retrospective, on demand, not in CI.

**Review findings (this pass):** 29 findings: high 0, medium 3, low 13, false 13, maybe-false 0.

Patches applied: two entries, one `medium` and one `low`, no `high`.

- `[medium]` The real-exceptions test ran the problem-free `CLEAN` fixture, so it passed even with `exceptions || []`. It now rebuilds the first `status-mismatch` exception from `scripts/sprint-status-exceptions.json` and asserts it is explained with the file's reason. That mutant now fails.
- `[low]` The relative `--epic-file` (`INIT_CWD`) resolution had no test. A test now stubs `INIT_CWD` with a relative path, and the `path.resolve(epicFile)` mutant now fails.

Deferred: one new item.

- `[medium]` No workflow (BMAD skills, `_bmad/custom/`, or the bmad-loop tool) records `final_revision`. So every done story fails `missing-final-revision` unless someone writes the SHA by hand. Epic 86, closed 2026-10-14, fails on all 10 stories for this reason alone. The fix is a writer step in agent workflow configuration, outside this intent.
- Two carried rows on the retrospective hook (DW-275) stayed deferred and were not added again.

Rejected, with reasons as recorded in the triage log:

- Ancestry vs. squash merges: carried false. The intent says "ancestor of dev".
- DW-190 registry scope: false. DW-190 stays open as its own follow-on.
- Ledger vs. spec state: false. The orchestrator's bookkeeping and this pass's transient `in-review`.
- `--epic-file` hint for multi-epic docs: low. One document, and the fix needs a new branch.
- Retired-state "expected" values: carried low.
- No acknowledgement path for epic-close kinds: carried. The intent forbids it.
- A short SHA not showing staleness: low. Implemented as the intent prescribes.
- `createGit` error handling (stderr, ambiguous SHA, missing git): low. Unlikely, and the fix needs guard branches.
- ✅ line with an unneeded ref: carried false. Vacuous only.
- `storyId` export: false. Used internally and listed in the spec, no harm.
- `process.cwd()` in the CLI test: false. The repo idiom.
- Stale inherited `INIT_CWD`: low. Needs a hand-exported variable, and the fix is a guard.
- Two different `final_revision`s per story: false. It flags a real stale record, and no real story has two.
- Epic row and epic file double report: false. They are two records to fix, and AC1 requires it.
- The first pass's inaccurate triage row: low. The fix would edit this spec, and the gap is now closed.
- Ledger edit vs. the "Never" rule: false. The build commit does not touch the ledger.
- Spec = story with a lagging tracker: false. Reported as `status-mismatch`.
- Epic-row rule reads tracker rows only: false. Story-file divergences surface through the row.
- Never-passing epics: carried low.
- Tests below the CLI surface: carried false.

**Follow-up review recommended:** false. This is a follow-up pass, and it patched no `high` entry. Patched counts by verdict: high 0, medium 1, low 1. Both patches touch tests only, and their mutants were checked by hand.

**Verification:**

- `npx vitest run tests/unit/config/epic-close-check.test.ts tests/unit/config/sprint-status-check.test.ts`: 106/106 pass (74 + 32).
- Mutation checks: `exceptions || []` fails the real-exceptions test, and `path.resolve(epicFile)` fails the `INIT_CWD` test. The script was restored, and `git diff` on it is empty.
- `node scripts/check-sprint-status.cjs`: exit 0, `0 unexplained, 0 stale exception(s), 36 explained.`
- `npm run check:epic-close -- 62`: exit 1, 4 problems: `epic-status-mismatch` (`in-progress`, all 6 done), the epic file has no status (expected done), and `missing-final-revision` for 62-1 and 62-2. Nothing is reported for 62.3–62.6.
- `npm run check:epic-close -- 53`: exit 1, 2 problems, no crash.
- With no argument or with `abc`: usage on stderr, exit 2.
- `npm run typecheck`: exit 0. `tsc -p tsconfig.test.json` reports no errors for the two test files.
- `npx prettier --check tests/unit/config/epic-close-check.test.ts`: clean.

**Residual risks:**

- Until a workflow records `final_revision` (the new deferred item), the check exits 1 for essentially every epic. Users may learn to read past `missing-final-revision`.
- Squash-merged revisions (8 today) and done epics with descoped backlog stories (7, 29, 32) cannot pass, and epic-close kinds cannot be excepted.
- The check trusts the local `origin/dev`. It prints the ref's short SHA but never fetches.

**Working tree:** this pass's changes are committed in the commit on top of `d7fe64e8ade2682cb6f63be041423dd5e9d02081`. The one uncommitted path is `_bmad-output/implementation-artifacts/deferred-work.md`, the orchestrator's edit made before dispatch (DW-200 resolution, DW-275). It was left byte-identical and unstaged on purpose: the pre-commit Prettier hook would rewrite the DW-275 entry (it adds a blank line after the heading), and this run must not modify ledger entries.
