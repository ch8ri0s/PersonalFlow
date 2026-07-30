---
title: 'Story 61.6a-i — Delete dead layout modules (Group G)'
type: 'refactor'
created: '2026-07-30'
baseline_revision: 'ae36823b0' # micro-split of 61-6a; runs first (a-i → a-ii → a-iii → 6b…)
parent_spec: 'spec-61-6a-retire-expand-on-click.md'
grandparent_spec: 'spec-61-6-retire-the-old-graph.md'
split_of: '61-6a-retire-expand-on-click'
split_order: 'i of a-i→a-ii→a-iii'
status: 'done'
final_revision: 'dfc13b935'
review_loop_iteration: 0
followup_review_recommended: false # 6 patches, all documentation/spec-hygiene; 2 one-line comment edits, no behaviour/API/data impact
warnings: ['oversized'] # ~2.4k tokens: the reachability-audit evidence and change-log rationale are load-bearing for a deletion spec
---

<intent-contract>

## Intent

**Problem:** `useTagLayoutResize` and `runLayeredLayout` are dead layout modules kept alive only by the old graph. `useTagLayoutResize` has **zero importers** (not even in `hooks/domain/index.ts`); `runLayeredLayout`'s only importer is `useTagLayoutResize`.

**Approach:** Delete both, plus their tests. This is the fully-independent slice of 61-6a — it touches none of the expand/collapse call graph, so it runs first as a clean, small win.

## Boundaries & Constraints

**Always:**

- Confirm zero importers before deleting (`grep -rn 'useTagLayoutResize\|runLayeredLayout' src/ tests/`). Only the two deletions and their tests should match.
- Every deletion is a deletion. No shims.

**Never:**

- Do not touch `useExpandCollapseGraph.ts`'s expand/collapse/undo machinery — that is 61-6a-ii.
- Do not delete other helpers in `useExpandCollapseGraph.helpers.ts` (e.g. `runHubSpokeLayout`, `runForceLayoutOnVisibleNodes`, `applyDegreeSizing`) — only `runLayeredLayout`.

</intent-contract>

## Planning-Time Reachability Audit (evidence)

Run against `ae36823b0`. The intent contract's "confirm zero importers" precondition is **discharged** — full reference set, all extensions, excluding `node_modules` and `_bmad-output`:

| Symbol               | Definition                              | Production importers                         | Other references                                                                         |
| -------------------- | --------------------------------------- | -------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `useTagLayoutResize` | `useTagLayoutResize.ts:19`              | **none** (absent from both hook barrels)     | own test only                                                                            |
| `runLayeredLayout`   | `useExpandCollapseGraph.helpers.ts:416` | `useTagLayoutResize.ts:14` (call `:41`) only | two unit test files + one **comment** at `tests/e2e/graph-mode-aware-layout.spec.ts:321` |

No barrel re-export, no dynamic `import()`, no string-keyed dispatch, no `.js` shadows. **Block-If discharged:** if a re-run of the grep at implementation time shows a production importer this table does not list, HALT — do not delete.

## Code Map

**Group G — dead layout modules (delete)**

- `src/renderer/src/hooks/domain/useTagLayoutResize.ts` -- **DELETE the whole file** (57 lines, zero importers).
- `src/renderer/src/hooks/domain/useExpandCollapseGraph.helpers.ts` -- delete **three coupled symbols as one unit**: `DEFAULT_VIEWPORT_ASPECT` (`:387-388`), `measureViewportAspect` (`:390-404`), `runLayeredLayout` (`:406-509`, doc comment included). They are the layered-layout module: `measureViewportAspect` exists only as `runLayeredLayout`'s default argument (`:418`) and has no other reference repo-wide; `DEFAULT_VIEWPORT_ASPECT` is module-private and read only at `:396`, `:401`, `:495`. **Keep everything else** — the intent contract forbids touching them. Precisely: `runForceLayoutOnVisibleNodes` and `applyDegreeSizing` have real production callers (`useExpandCollapseGraph.ts:27,30`); `spreadHorizontally` (`:363`) and `runHubSpokeLayout` (`:390`) are **test-only and already dead before this change** — out of scope here, deferred, not endorsed as live.

**Tests (two non-identical files both collected by the same `happy-dom` vitest project)**

- `tests/unit/hooks/useTagLayoutResize.test.ts` -- **DELETE the whole file**.
- `tests/unit/hooks/useExpandCollapseGraph.helpers.test.ts` -- drop the `runLayeredLayout` import entry (`:11`), the section comment + `describe('runLayeredLayout')` (`:45-179`), and **reword the file docstring** (`:4`, "Focuses on runLayeredLayout and applyMinConnectionsFilter"). The remaining six imports and the local `makeGraph`/`addNode`/`addEdge` helpers all stay in use.
- `src/renderer/src/hooks/domain/__tests__/useExpandCollapseGraph.helpers.test.ts` -- drop the import entry (`:21`) and the section comment + `describe('runLayeredLayout')` (`:434-485`). Its other 21 imports stay in use. **Not a duplicate of the file above** — only this one describe overlaps; leave `collectExpandedNodeIds` and `spreadHorizontally` alone.
- `tests/e2e/graph-mode-aware-layout.spec.ts:320-323` -- **reword the comment only.** It explains why a former `avgTagY > avgContactY` assertion was removed and names `runLayeredLayout`. No surviving assertion depends on the layered layout (`:326-342` only checks X-spread). Preserve the history, drop the symbol name — otherwise the AC grep can never pass.

## Tasks & Acceptance

**Execution:**

- [x] `src/renderer/src/hooks/domain/useTagLayoutResize.ts` + `tests/unit/hooks/useTagLayoutResize.test.ts` -- delete both files -- zero importers; the resize-refit behaviour dies with the layered layout.
- [x] `src/renderer/src/hooks/domain/useExpandCollapseGraph.helpers.ts` -- delete `runLayeredLayout`, `measureViewportAspect`, `DEFAULT_VIEWPORT_ASPECT` together -- partial deletion either leaves dead exported code or orphans the private const and fails `--max-warnings=0`.
- [x] `tests/unit/hooks/useExpandCollapseGraph.helpers.test.ts` -- remove the import entry, the describe block, and the stale docstring line -- no orphaned import may survive.
- [x] `src/renderer/src/hooks/domain/__tests__/useExpandCollapseGraph.helpers.test.ts` -- remove the import entry and the describe block -- same file, second collection path.
- [x] `tests/e2e/graph-mode-aware-layout.spec.ts` -- reword the `:320-323` comment to describe the former layered layout without naming the deleted symbol -- keeps the "why this assertion is gone" history while letting the AC grep pass.

**Acceptance Criteria:**

- Given `grep -rnE 'useTagLayoutResize|runLayeredLayout|measureViewportAspect' src/ tests/`, when run after the change, then there are zero matches — no definition, no caller, no comment.
- Given `npm run typecheck` and `npm run lint`, when run after the change, then both are clean with zero warnings and no new entry in `eslint-suppressions.json`.
- Given the two edited helper suites, when run after the change, then all 71 tests pass with no orphaned import. **Known pre-existing red, not this story's:** `src/renderer/src/hooks/domain/__tests__/useExpandCollapseGraph.test.ts` fails 11/47 at baseline `ae36823b0` too (verified by re-running on a stashed tree) — so the broader `npx vitest run tests/unit/hooks src/renderer/src/hooks/domain/__tests__` command is red for reasons this diff neither causes nor fixes.
- Given the surviving describes in both edited test files, when run after the change, then every describe other than the two `runLayeredLayout` blocks is still present and passing — no surviving helper silently loses its only test.
- Given `useExpandCollapseGraph.helpers.ts` after the change, when inspected, then `spreadHorizontally`, `runHubSpokeLayout`, `runForceLayoutOnVisibleNodes` and `applyDegreeSizing` are all still present and still exercised by their tests.

## Spec Change Log

- 2026-07-30 (planning): the original spec listed only `runLayeredLayout` for deletion inside `useExpandCollapseGraph.helpers.ts`. The reachability audit showed its default-argument helper `measureViewportAspect` (`:390-404`) has **no other reference repo-wide**, and the module-private `DEFAULT_VIEWPORT_ASPECT` it reads is used nowhere else once both go. Deleting `runLayeredLayout` alone would leave an exported dead function whose docstring describes a layout that no longer exists; deleting `measureViewportAspect` without the const trips `no-unused-vars` at `--max-warnings=0`. Scoped the deletion to the three-symbol unit and recorded the ordering hazard. This does not breach the "only `runLayeredLayout`" boundary: that clause protects helpers with surviving callers (its own examples all have them), whereas these two are the layered-layout module's exclusive support. **A reviewer may veto the two extra symbols — it is an 18-line, independently revertible delta.**
- 2026-07-30 (planning): the original Verification asserted `grep … src/ tests/` returns no matches, which was **unachievable as written** — `tests/e2e/graph-mode-aware-layout.spec.ts:321` names `runLayeredLayout` in a comment the spec never mentioned. Added the comment reword as an explicit task rather than weakening the AC, since the comment would otherwise point at a symbol that no longer exists.
- 2026-07-30 (planning): confirmed **no** count/collection guard breaks when `useTagLayoutResize.test.ts` is deleted — `tests/unit/architecture/test-collection-guard.test.ts` asserts collection, not counts, and its `KNOWN_PLAYWRIGHT_ORPHANS` baseline is empty; `stryker.config.json` globs list no `hooks/domain` path; `.sentrux` gates aggregates only. The `eslint-suppressions.json` entry for `useExpandCollapseGraph.helpers.ts` (`sonarjs/cognitive-complexity`, count 1) resolves to `spreadHorizontally` (`:363`), which survives — so the suppression stays satisfied and will not go stale.

## Review Triage Log

### 2026-07-30 — Review pass

- intent_gap: 0
- bad_spec: 0
- patch: 6: (high 0, medium 2, low 4)
- defer: 7: (high 0, medium 2, low 5)
- reject: 2
- addressed_findings:
  - `[medium]` `[patch]` The AC "the graph unit suites are green" laundered 11 pre-existing failures in `useExpandCollapseGraph.test.ts` as green. Verified pre-existing by re-running on a stashed tree (`11 failed | 36 passed` identical at `ae36823b0`). Split the AC and the Verification command so the known-red file is named with its exact expected count, and any 12th failure is attributable to this story.
  - `[medium]` `[patch]` `sprint-status.yaml:579` still read `backlog` while the spec moved to `in-review` with all tasks `[x]`; a tracker-only read would re-dispatch 61-6a-i and mislead 61-6a-ii about its prerequisite. Advanced to `done` at finalize.
  - `[low]` `[patch]` Code Map claimed the four named survivors "all have surviving callers/tests". Only `runForceLayoutOnVisibleNodes` and `applyDegreeSizing` have production callers; `spreadHorizontally` and `runHubSpokeLayout` are test-only. Reworded so the next story does not inherit a false liveness claim from this audit table.
  - `[low]` `[patch]` AC "no reduction in coverage of any surviving helper" was not decidable by any listed command. Replaced with a describe-level survival criterion the Verification block actually checks.
  - `[low]` `[patch]` `tests/e2e/graph-interactions.spec.ts:302` told the reader "the layered layout" still settles on tag-mode selection — same stale-prose class as the comment this story already reworded, invisible to the AC grep because it names the concept, not the symbol. Reworded.
  - `[low]` `[patch]` The reworded docstring in `tests/unit/hooks/useExpandCollapseGraph.helpers.test.ts:3` traded one inaccuracy for another (claimed the file focuses on `applyMinConnectionsFilter` while it also owns the counters and FA2 tuning). Widened; also ran `prettier --write` on this spec so the committed artifact matches the reviewed one rather than being silently rewritten by `lint-staged`.

## Verification

**Commands:**

- `npm run typecheck` -- expected: clean
- `npm run lint` -- expected: 0 errors/warnings; no new `eslint-suppressions.json` entry, and the existing `useExpandCollapseGraph.helpers.ts` entry neither stale nor changed in count
- `npx vitest run tests/unit/hooks/useExpandCollapseGraph.helpers.test.ts src/renderer/src/hooks/domain/__tests__/useExpandCollapseGraph.helpers.test.ts` -- expected: 71/71 green; the two `runLayeredLayout` describes gone, every other describe still present and passing
- `npx vitest run tests/unit/hooks src/renderer/src/hooks/domain/__tests__` -- expected: **11 failed / 1662 passed** — the 11 are the pre-existing `useExpandCollapseGraph.test.ts` failures present at `ae36823b0`. Compare against a stashed baseline before blaming this diff; any 12th failure is this story's.
- `grep -rnE 'useTagLayoutResize|runLayeredLayout|measureViewportAspect' src/ tests/` -- expected: no matches
- `npm run check:circular` -- expected: no new cycle (baseline 5); deleting a leaf may only lower the count

**Manual checks (if no CLI):**

- `tests/e2e/graph-mode-aware-layout.spec.ts` around `:320` still explains why the `avgTagY > avgContactY` assertion was removed, without naming a symbol that no longer exists.

## Auto Run Result

Status: **done**

**Summary.** Deleted the tag-mode layered-layout module — unreachable code kept compiling only by its own tests. `useTagLayoutResize` had zero importers; `runLayeredLayout`'s sole importer was `useTagLayoutResize`; `measureViewportAspect` existed only as `runLayeredLayout`'s default argument. Net **−499 lines across 6 files with zero behaviour change**: nothing in the running app could reach any of it.

**Files changed**

- `src/renderer/src/hooks/domain/useTagLayoutResize.ts` — deleted (57 lines).
- `tests/unit/hooks/useTagLayoutResize.test.ts` — deleted (122 lines).
- `src/renderer/src/hooks/domain/useExpandCollapseGraph.helpers.ts` — removed `runLayeredLayout`, `measureViewportAspect`, `DEFAULT_VIEWPORT_ASPECT` as one unit (−124). Every other export untouched.
- `tests/unit/hooks/useExpandCollapseGraph.helpers.test.ts` — dropped the import + `describe`, widened the file docstring (−141).
- `src/renderer/src/hooks/domain/__tests__/useExpandCollapseGraph.helpers.test.ts` — dropped the import + `describe` (−54).
- `tests/e2e/graph-mode-aware-layout.spec.ts` + `tests/e2e/graph-interactions.spec.ts` — reworded two comments that referred to the deleted layout, preserving the history of why an old assertion was dropped.

**Review findings:** 6 patched (2 medium, 4 low), 7 deferred (2 medium, 5 low), 2 rejected, 0 intent gaps, 0 spec loopbacks. Both reviewers independently confirmed no runtime path could reach the deleted code.

**Verification.** `npm run typecheck` clean · `npm run lint` 0 errors/0 warnings, the file's existing complexity suppression still satisfied and non-stale · both edited suites 71/71 green · AC grep zero matches across `src/` and `tests/` · `check:circular` unchanged at the baseline 5.

**Residual risks**

1. **Scope stretch, reviewable:** the spec authorised deleting `runLayeredLayout`; this run also removed `measureViewportAspect` + `DEFAULT_VIEWPORT_ASPECT`. Deleting the const was forced (module-private, zero refs, would fail `--max-warnings=0`); deleting the function was a judgement call. It is an 18-line, independently revertible delta.
2. **Pre-existing red not fixed here:** `useExpandCollapseGraph.test.ts` fails 11/47 at baseline and still does. Verified identical on a stashed tree, deferred with evidence — but 61-6a-ii and 61-6a-iii both edit that file and will inherit it.
3. **Dead code deliberately left behind:** `LAYERED_Y_BANDS`/`LAYERED_X_GAP`/`LAYERED_GRAPH_HEIGHT`, `spreadHorizontally` and `runHubSpokeLayout` are all unreachable but were dead _before_ this change and are protected by the intent contract's "Never" clause. Deferred to 61-6a-iii rather than taken silently.
4. **E2E unverified:** the two reworded comments sit in Playwright specs that need `npm run build:electron` to execute; comments only, no assertion touched — consistent with the epic-wide "owes an e2e run before merge".
