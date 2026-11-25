---
title: Implementation readiness — sprint-planning gate 2026-10-15
checked: 2026-10-15
baseline: origin/dev 6c62c99b5 (after PR #956)
gate_current: 'CONCERNS — nothing blocks the sprint; Epic 87 is ready to start; Epic 49 stories re-derived from the amended epic in this run'
decision: 'Olivier: proceed, record the gate, and re-derive the 49-2..49-5 story files from the amended epic'
previous: reviews/implementation-readiness-report-2026-10-14.md
---

# Implementation readiness — sprint-planning gate 2026-10-15

**Question:** could a developer implement the next stories without inventing decisions nothing records?

**Verdict: CONCERNS** (`bmad-sprint-planning`). This run re-checked the 2026-10-14 findings against the nine PRs merged since (#947–#956). Scope: the in-progress epics (49, 54, 62), Epic 60, and the next program epics (87, 88). The backlog programs (Assistant Front-End 69–85, Evidence Ledger 74–76) were not re-checked; nothing about them changed.

## Resolved since 2026-10-14

| Finding (2026-10-14)                                                                                                                    | Resolved by                                                                                                                                                                            |
| --------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 49-1 merged without a review; recency source undecided                                                                                  | PR #948 (`bmad-code-review`, 4 decisions by Olivier, 10 patches). 49-1 is `done`.                                                                                                      |
| 49-2 contract drift (`HALF_LIFE_DAYS`), forward dependency on Epic 48, dismissal semantics undecided, `gapAnalysis` vs `analyze` naming | PR #955 (Epic 49 review, `implementation-artifacts/epic-49-review-2026-10-15.md`). The epic now carries a "49.1 as shipped — decisions binding on 49.2–49.5" block and every decision. |
| Epic 62 retro item 24 (second half)                                                                                                     | PR #950. Retro items 19–25 are all done.                                                                                                                                               |
| 87.3 M1/M2 and the program's broken input paths                                                                                         | PR #952.                                                                                                                                                                               |

## Open findings

### Epic 49 — CONCERNS, addressed in this run

- **Major — the story files contradicted the amended epic.** `49-2`…`49-5` dated from 2026-07-06. 49-2 still imported `SuggestionScoringService.HALF_LIFE_DAYS`, required byte-for-byte `crm-summary` output and lifted the broken `e.entity_type` SQL. A developer starting from a story file would have rebuilt what #955 corrected. **Fixed in this run:** all four story files re-derived from the amended epic, with code references re-verified on `6c62c99b5`. The forks' code findings are listed under "Story re-derivation" below.
- **Major — `PersonalFlow-tk8`** (`crm-summary` queries `e.entity_type`; always reports 0) was still open, and since Beads was removed today it lived only in `beads-archive.md`. **Folded into 49-2 as Task 0** and marked migrated in the archive.

### Epic 54 — unchanged, do not start 54-2 from the story

54-2 is still built only on the two unpushed branches (`feature/54-2-per-folder-delta-sync` in worktree `54-2-delta-sync`, `feature/54-2-outlook-delta-sync` in `tiny-eagle`). Neither is an ancestor of dev. The story on dev is still stale (see the 2026-10-14 report), and the Beads issues it cites (ni6, 567, icx, d67, 4rq) are now archive-only; move them into the story or `deferred-work.md` when the branch lands. **Next:** land the branch.

### Epic 60 — unchanged

60-1 predates Epic 62. `bmad-correct-course` before any Epic 60 story starts.

### Epic 62 — a decision, not a gap

Only retro items 26 (release decisions for the Apple engine upload, `macContacts:getStatus`, Calendar, ConflictDetectionService, issue 788) and 27 (automate epic-close reconciliation) remain, both owned by Olivier. The epic stays `in-progress` because the retro verdict was REJECTED. Closing it means closing 26/27, or accepting them as open action items and re-rating the retro.

### Epics 87/88 — ready

87.3 is amended. The remaining 87.x minors stay with their stories (see the 2026-10-14 report). **Epic 87 can start with `bmad-build`.**

## Tracking reconciliation

- **Generator dry-run** (82 epic files, 407 stories): still unusable for this file — 149 dropped orphans, 101 renamed "new" entries. Its only status signal, `7-4`/`7-5` upgraded from disk, is the known frozen backlog (story files `Status: deferred`). Nothing written by the script; the planning README forbids regeneration.
- `validate`: only the deliberate `epic-68: superseded`. `check:sprint-status`: 0 unexplained, 0 stale exceptions.
- **No status changes.** The tracker already matched the code (49-1 done, retro item 24 done).
- The script's "next ready story" (`18-1`) is an orphan epic with no epic file and is ignored.

## Story re-derivation (this run)

Each story file was rewritten from the amended epic by its own fork, with code references re-checked on `6c62c99b5` (grep and Read; this worktree has no CodeGraph index). Each carries an "Amended 2026-10-15" line and keeps undecided points as Open Questions. The code contradicted the epic in these places:

**Defect in shipped code (49-1)**

- `getLatestInteraction` reads only the newest `contact_interactions` row; `GapAnalysisService` then discards it if it is beyond the future window. One far-future row therefore hides every older valid interaction, and the contact reads as never-contacted and stale. Recorded as 49-2 Open Question 3; it needs a fix to 49-1 (take the newest row within the horizon).

**49-2 — rollup**

- tk8 is wider than filed: `getTopTags` also queries `e.entity_type`, so three `crm-summary` metrics are broken, not two (top tags are always empty). Task 0 covers all three.
- `crmSummary.test.ts` "handles query failure gracefully" pins the return-0-on-error behaviour that hid tk8 (Open Question: should `crm-summary` keep returning 0 on error?).
- `hasMeaningfulValue` also counts finite numbers and recurses into nested objects; the epic's "Presence" bullet omits both. The parity test must cover them.
- Epic 48 is backlog and no relation carries a tier on dev, so `relation_provenance` is always omitted for now; the probe is an Open Question.

**49-3 — profile panel**

- **The epic's action table names edit controls that do not exist.** `ContactModal` cannot open scoped to a field (`initialStep` is deprecated and unused); emails and phones are read-only in the Information tab; there is no "employment editor with a company picker" (`EmploymentEditModal` edits dates and title only; `LinkCompanyDialog` is the only company picker). The story maps the company and orphan actions to `LinkCompanyDialog` and proposes a `focusField` prop. **Decided and amended 2026-10-15:** `focusField` on `ContactModal`, `LinkCompanyDialog` for company and orphan gaps, one page-level dialog; epic table updated.
- **`kg:change` does not fire for most fixes.** `relationHandlers.ts` never broadcasts it, and note creation broadcasts the note's id, not the contact's. The story adds an explicit refetch after every action taken from the panel.
- The channel is `kg:intelligence:gapAnalysis`, matching its camelCase siblings, and its strict `{ entity_id }` schema makes passing `staleness_days` impossible. The key conversion happens only in `intelligenceDirectClient`, because the intelligence preload passes payloads through untouched.
- The panel mounts in `ContactDetailTabs.tsx`, which is already past the prop limit; the story asks for one grouped `profileGapActions` prop.

**49-4 — dismiss and snooze**

- **The continuity rule cannot be met as written.** `analyze` is a pure read and the MCP handle can be read-only, so "the first recompute without the gap" cannot be recorded. The fork's `updated_at` proxy was then reviewed (`bmad-review`, adversarial and edge-case lenses) and rejected: embedding writes, dedupe-key rewrites, every relation write and the merge itself bump `entities.updated_at` with no user edit. **Decided by Olivier: option D**, per-type evidence (interactions for `stale_interaction`, matching relation writes for the rest, never `updated_at`), with a property added then cleared accepted as an undetectable miss. Dismissing `orphan` hides its grouped gaps. 49.4 owns the rollup's `open` SQL. Story and epic amended.
- **Merges do not transfer observations today.** `EntityMergeService` soft-deletes the loser, and its observations stay with it. Inheritance is new behaviour, and merge undo has to account for it; the fork recommends reading the losers' dispositions through `merge_history`.
- The `gap_disposition` exclusion must also cover both branches of `EntityQueryRepository.addObservationsFilter` and the two delete-impact counts in `EntityLifecycleService`.
- `ObservationRepository` has only `create()`; it needs a read method.
- If the proxy rule is taken, 49-2's `open` count must apply the same rule in SQL.

**49-5 — "What to Fix"**

- **Epic 55's "cockpit" is smaller than the epic assumes.** The reconnect-suggestions UI (`EngagementSuggestionsTab.tsx`) was deleted in `b6c583617`. Only the Dashboard staleness tile (which measures `last_verified_at`) and `/recheck-queue` remain.
- **No rail slot is free.** 87.3 / UX-DR118 fixes SMART LISTS at three items. The story recommends a tab on the Re-check Queue page plus a Dashboard deep-link (Open Question 1).
- **Epic 32 Story 32.8 conflicts with the amended Epic 49.** It registers `gap-analysis` in the AI-provider-gated intelligence plugin (Principle 6), and its rollup reuses `contacts_missing_info` (Principle 4). The MCP `ServiceContainer` has no `InsightsService`. 32.8 has no story file yet; **amend Epic 32 before it is written.**
- Base-wide ordering by open-gap count is feasible: take per-contact `(entity_id, gap_type)` rows from 49.2's predicates, subtract dispositions in bulk, cut the page, then call `gapAnalysis` only for those 50 contacts. This needs small additions to 49.2 and 49.4 (Open Question 2).
- Relationship strength does not exist anywhere in `src/`, and 11.2 is backlog.

**Net for Epic 49:** 49-2 can start now (its Open Questions are local). 49-3's action table is decided and the epic amended; 49-4's continuity rule is decided (option D), and its merge question (Open Question 2) remains. 49-5 waits on 49.2, 49.4 and the Epic 32 amendment.

## Addendum — after #958–#960 (same day, origin/dev `fe948f6fc`)

A second `bmad-sprint-planning` session ran in parallel from `6d3b7fc93` and reached the same verdict. Its edits were rebased onto this report after #958–#960 merged, and only the parts this report did not already cover were kept.

- **Epic 54:** 54-2 landed through #960 (`fe948f6fc`, head `e807af1a1`: the 2026-10-09 build commit rebased onto dev, plus a review follow-up). The tracker marks it done, and its spec carries the approved 54.3 spec. The "do not start 54-2 from the story" finding is closed. Three of the five archive-only Beads issues are still live: `spec-54-2-per-folder-delta-sync-into-the-engine.md` cites PersonalFlow-567 (source-prefix policy fallback) as not landed, and PersonalFlow-4rq and PersonalFlow-icx as residuals for 54.3. All five (ni6, 567, icx, d67, 4rq) are still `open` in `beads-archive.md` and absent from `deferred-work.md`.
- **Epic 49:** #958 fixed the 49-1 far-future interaction defect ("Defect in shipped code" above). 49-2 can start.
- **Epic 62: closed.** Olivier approved `epic-62` in-progress → done as a human override of the retro's machine verdict `rejected`. Everything behind that verdict is fixed on dev: audit atomicity #924, disclosure lifecycle #928, retro hardening #929, item 21 (`7c168666a`, `f77d15bff`), item 24 #950. Items 26 and 27 stay open as Olivier-owned action items.
- **Hygiene:**
  - `epics/index.md` listed Epics 31 (Graph Intelligence Layer) and 33 (Closed Alpha Release Readiness) as unused gaps, though both shipped in March 2026. They are now listed as done. Statuses were also refreshed for 49, 62, 64, 65 and 86.
  - `epic-64` and `epic-65` frontmatter changed from `in-progress` to `done`.
  - `deferred-work.md`: the 49-1 "AC10 performance test runs on mocks" entry is closed, because #955 (C16) added the 10,000-entity SQLite assertion.
  - The `e807af1a1` commit hook ran Prettier over the unformatted ledger and rewrote 7 bare `__tests__` paths to `**tests**` (the `location:` lines of DW-75, DW-87, DW-94, DW-95, DW-100 and DW-102, plus the DW-191 heading). They are restored in backticks, so the hook leaves them alone. The ledger is now Prettier-clean.
- **Checks on `fe948f6fc` plus these edits:** `validate` flags only `epic-68: superseded`; `check:sprint-status` is clean; there are no duplicate keys.

## Next

1. Epic 87 — `bmad-build` from 87.1.
2. ~~Fix the 49-1 far-future interaction defect~~ (#958), then `bmad-build` 49-2 (Task 0 fixes `crm-summary` first).
3. ~~Olivier decides the 49-4 continuity rule~~ (decided: option D); ~~amend the Epic 49 action table for 49-3~~ (done); amend Epic 32 Story 32.8 (Principles 4 and 6) before its story file is written.
4. ~~Land the 54-2 branch~~ (#960). Move PersonalFlow-567, -4rq and -icx (and check ni6 and d67 against what 54-2 built) out of `beads-archive.md` into `deferred-work.md` or the 54.3 story before 54.3 starts.
5. ~~Epic 62 — decide items 26/27 and whether to close the epic~~ (closed by Olivier; 26 and 27 stay open).
6. `bmad-correct-course` for Epic 60 when it is re-prioritized.

## Sprint-planning gate 2026-11-25 (origin/dev `eb50ad4d`)

**Verdict: CONCERNS → three fixed in this run, two carried.** Olivier chose to fix 1–3 and proceed.

### Since 2026-10-15

- Done: Epics 40, 49, 62, 80, 86, 87. Assistant Front-End Cut 1: 69.3, 70.1, 70.2, 70.4, 70.5, 70.6, 70.7, 71.2, 71.3, 72.1, 72.4, 72.5.
- Interim measures retired by their owning stories: 71.3 removed `INTERIM_EXTRA_GATES` and the `mcp_allow_*` settings, and checks the host grant on every call (closes the 70.1 "revoked host can re-hello" entry); 70.4 added the 32-call `AgentCallQueue` (closes the 70.1 queue entry).
- `program-mcp-setting-polish.md` is abandoned as a duplicate of 69.9/71.3/71.4 and correctly stays out of the tracker.

### Fixed in this run

1. **70.1's Windows half was untracked.** 70.1 is `done`, but its AD-21/AR-33 Windows criteria lived only in deferred-work. They are now Story **70.9** (`epic-70-agents-keep-working.md`, tracker `70-9`, backlog), with a pointer on 70.1 and on the deferred-work entry. Cut 1 releases as a whole, so 70.9 ships before Alpha Wave 1 on Windows, or AD-21 is amended to scope Alpha Wave 1 to macOS and Linux.
2. **69.9 was stuck in `review`.** Its spec said "until the recovery PR merges"; the recovered commit `527293ff` is an ancestor of dev. The tracker and spec are now `done`. `src/mcp/server.ts` in its code map was later removed by 70.5 (`12a597d7`), as planned.
3. **`epic-68: superseded` was outside the tracker vocabulary.** The row is removed, and the "duplicate of 67, number never reused" note moved to Epic 67's row. The skill's `validate` now passes, as does `scripts/check-sprint-status.cjs`.

### Carried

- **Epic 60:** run `bmad-correct-course` before any story starts (predates Epic 62's consent model).
- **70.1 tmpdir fallback naming** (predictable `pf-ledger-<hash>` on a shared `/tmp`; fails closed): owner decision open since 2026-10-28 (deferred-work).

### Tracking reconciliation

`sprint_plan.py generate --dry-run` over the 78 epic shards (Epic 68 excluded) plus `epics-app-shell-nav-rail.md` was **not written**: it would drop 150 rows and re-slug 98 keys in the hand-maintained tracker, and upgrade 7-4/7-5 against their documented exception. Matched by story id instead:

- 97 of 98 "new" keys and 96 of 140 "orphans" are slug renames of the same stories.
- The only id in the epics but not the tracker is 61-6, tracked as its slices 61-6a–f (all done).
- 44 tracker rows have no story in any epic file: 43 `done` (Epics 5, 6, 8, 9, 15–17, 23, 30, 31, 33, 38, 44 and the 61-6 slices) plus **18-1** (`ready-for-dev`, story file present, Epic 18 never sharded into `epics/`).

### Next

Cut 1, in program order (all parallel): **71.4, 71.6, 71.8, 71.9, 72.3**, then **77.6** → 77.1 → 77.2 ∥ 77.3 → 77.4 ∥ 77.5 ∥ 77.7 → 78.1 → 78.2 ∥ 78.3 → 79.1 → 79.2 → 70.8 → 69.11. **70.9** (Windows) can land any time before Alpha Wave 1 on Windows.

