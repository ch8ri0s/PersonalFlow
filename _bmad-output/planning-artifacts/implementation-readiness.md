---
title: Implementation readiness — sprint-planning gate 2026-10-14
checked: 2026-10-14
baseline: origin/dev ef9cd936a (after PR #944, Epic 86)
gate_current: 'CONCERNS — nothing blocks the sprint; the next stories of Epics 49, 54, 60 and 87 need story edits before they start'
decision: 'Olivier: proceed and record the findings; leave the story amendments to the owning sessions or bmad-correct-course'
previous: reviews/implementation-readiness-report-2026-10-05-app-shell.md
---

# Implementation readiness — sprint-planning gate 2026-10-14

**Question:** could a developer implement the next stories without inventing decisions nothing records?

**Verdict: CONCERNS** (`bmad-sprint-planning`). Two read-only reviewers checked the next stories against `origin/dev` at `ef9cd936a`. One covered Epics 87/88 against Epic 86 as built. The other covered 49-2, 54-2 and 60-1 against what their predecessors shipped. Their main code claims were spot-checked: `crmSummary.ts` column, `getNavRoute('/')`, `AppShell.tsx` rail frame, the local 54-2 branches. Neither reviewer could use CodeGraph, because this worktree has no index, so the evidence comes from grep and git. Neither reviewer ran tests.

Scope: the in-progress epics (49, 54, 60, 62) and the next program epics (87, 88). The backlog programs (Assistant Front-End 69–85, Evidence Ledger 74–76) were not re-checked; nothing about them changed since 2026-10-13.

## Findings by epic

### Epic 49 — CONCERNS (49-2 needs story edits)

| Sev   | Story       | Finding                                                                                                                                                                                                                                                                                                                                                                                                                       | Fix                                                                                                                   |
| ----- | ----------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| block | 49-2        | AC4/AC7 lift crm-summary's SQL verbatim and require byte-for-byte output. That SQL filters on `e.entity_type`, but the column is `type` (`create-kg-core-tables.ts:11`). The try/catch returns 0, so crm-summary always reports 0, and its test mocks `prepare`. This cannot coexist with AC3's "match `gapAnalysis` 1:1".                                                                                                    | Beads **PersonalFlow-tk8**. Amend 49-2: fix the column, relax AC7 to "same output shape", require a real-SQLite test. |
| major | 49-1 → 49-2 | Open question 2 (the interaction-recency source) was answered in code and never approved. `GapAnalysisService.ts:132-147` takes `MAX(created_at)` over Meeting/Call/Note, while the live source is `entities.last_interaction_at` (migration `20260713050000`, read by `EngagementSuggestionService`). Email and MCP interactions are ignored, and a meeting's `created_at` is its sync time. 49-2 copies whatever 49-1 uses. | Decide the source in the 49-1 code review before 49-2 starts.                                                         |
| major | 49-2        | Contract drift. It imports `SuggestionScoringService.HALF_LIFE_DAYS`, which is now private; the export is `RECENCY_HALF_LIFE_DAYS` (`recencyConstants.ts:16`). Its predicates are narrower than the shipped ones (`GapAnalysisService.ts:151-271`). Types and method names match.                                                                                                                                             | Amend 49-2.                                                                                                           |
| major | 49-2/49-4   | Forward dependencies. AC5 feature-detects Epic 48, which is backlog and has an undefined probe. 49-4's dismissal filter inside `GapAnalysisService` leaves open whether the rollup counts gaps before or after dismissal.                                                                                                                                                                                                     | Make AC5 a documented no-op and decide the dismissal semantics now.                                                   |
| minor | 49-4/49-5   | Both call the method `gapAnalysis`; on `GapAnalysisService` it is `analyze`.                                                                                                                                                                                                                                                                                                                                                  | Amend.                                                                                                                |

49-1 itself is **review**, not done. PR #933 merged with no recorded review. Its claude-review, Preflight and E2E checks were red, and tests, coverage and mutation were skipped. The story's tasks are unchecked and its Dev Agent Record is empty. Next: `bmad-code-review` on 49-1.

### Epic 54 — FAIL as written; do not start 54-2 from the story

- **Blocker, duplicate work.** 54-2 is already built on two unpushed local branches (73 files, about +8.6k lines each). `feature/54-2-per-folder-delta-sync` (`7cec2c74f`) is in worktree `54-2-delta-sync`. `feature/54-2-outlook-delta-sync` (`1c03dc9f3`) is the same commit rebased, in worktree `tiny-eagle`, which also holds uncommitted edits. Its spec (`done`) settles the open decisions: source `outlook:<uid>`, one `sync_cursors` row per account, a run capability on PluginContext, triggers deferred. **Land that branch**; don't re-implement from the story on dev.
- **Blocker: the story on dev is stale.**
  - Task 2's plugin-owned `outlook_delta_tokens` table is the option ADR-0039 rejected; the core has `sync_cursors` and `SyncCursorStore`.
  - The story uses `source='outlook'`, but spec 012 requires `outlook:<accountId>`.
  - Task 5.1 calls a `SyncEngine` import "allowed", and `outlook-boundary.test.ts:187` lists exactly that import as a violation.
  - Beads ni6, 567, icx, d67 and 4rq are still open.
- **Major.**
  - The AC8 app-focus trigger has no host hook.
  - "Delete synced data" has no AC or task.
  - PR #926's A10/A11 were routed to 54.2 and are not in the story.
  - DW-4 and DW-5 are cited on the 54-1 row but don't exist in `deferred-work.md`.

### Epic 60 — status corrected; 60-1 must be re-planned

There is no Parallel code on dev, so `epic-60` moves in-progress → **backlog** (approved by Olivier). **Blocker: 60-1 predates Epic 62.**

- Granting consent from `parallel:connect` fails `consent-single-writer.test.ts:167`.
- Task 1.3 edits the deleted `consentGate.ts`.
- ADR-0040 wants the strict Outlook-style boundary with `createActivationConsentGate`.
- Open questions 2 (the audit event type) and 3 (no egress-allowlist seam on PluginContext) remain.

Fix: `bmad-correct-course` before any Epic 60 story starts.

### Epic 62 — retro remainder ready

Retro items 19, 20, 22, 23 and 25 are done (PRs #924, #928, #929, all on dev). Item 21 was verified done this run: `7c168666a` and `f77d15bff`, `check:components` is clean, and `AppSettingsService.ts` has about 423 code lines against a limit of 500. Item 24's second half is now unblocked, because the three PRs it waited on have merged. That half is `useConsent` latest-request sequencing plus one consent+seal snapshot (`deferred-work.md`, source_spec `spec-62-retro-19-24-…`). Items 26 and 27 belong to Olivier. The epic stays in-progress until item 24 closes (the retro verdict was REJECTED).

### Epics 87/88 — CONCERNS (87.3 needs two amendments)

Epic 86 delivered every surface that 87 and 88 build on. All 22 Epic-86 follow-ups were triaged; two fall inside Epic 87's scope with no criterion that owns them.

- **M1 · 87.3.** The rail frame/boundary split that 86.7 deferred has no owner. `AppShell.tsx:73` wraps `<RailBoundary/>` in `shell-rail-frame`, and `RailBoundary` hard-codes `w-16`/`w-64` (56/224px at the 14px root). 86.7's criterion "frame, brand mark and footer stay" on a rail error is still unmet. Amend 87.3: the frame receives `RailBoundary` inside `<nav>`, and the placeholder and fallback use `--shell-rail-width`.
- **M2 · 87.3.** "Dashboard is also current on `/`" conflicts with "`aria-current` comes from `activeNavRoute`", because `getNavRoute('/')` returns null (`routeMetadata.ts:49-52`). Amend 87.3 to map `/` to `/dashboard`, and test that exactly one item is current.
- **Minors.**
  - **87.10 / 87.3:** the `useNavigate` ban on `components/sidebar/` already exists from 86.9.
  - **87.3:** the stated reason for removing `sidebar.aboutPersonalCRM` is stale; the key is already an orphan.
  - **87.5:** the tippy WikiLink layer follow-up, plus `Select`, belong in its detach tests.
  - **87.8 / 87.11:** the graph capture-phase Escape handler `preventDefault`s before a tooltip can close. This needs an AD-107 decision through `bmad-correct-course`.
  - **87.8:** it creates `utils/platform.ts` (the file doesn't exist yet), and ⌘B should reuse `matchShellShortcut`, which ignores auto-repeat.
  - **87.12 vs 87.9:** `AiChatSidebar` always returns focus to the top-bar toggle, and the AD-115 return target is undefined below 1400px.
  - **87.1:** the colour check must ignore HTML entities (`ShellContent.tsx:60`, `StageIndicators.tsx`).
- **Broken input paths.**
  - The `epics-app-shell-nav-rail.md` frontmatter and line 32 cite `planning-artifacts/prd.md`. That file is now `prds/prd-PersonalFlow-2026-01-28/prd.md` (`d5780ee70`).
  - `DESIGN.md:9` and `EXPERIENCE.md:9` cite the old `ux-design-specification.md` path.
- **Epic-86 follow-ups in 87/88 scope:** #1 dead `onCollapse` (87.3 + 87.10), #3 tippy layers (87.5), #10 Dashboard on `/` (87.3), #18 tooltip Escape (87.8/87.11).
  - #13 was already fixed by 86.9, but the ledger was never updated.
  - #6 is out of scope: error boundaries for the top bar, panels and overlays. It deserves a correct-course item, because 87.9 and 88.3 add more unguarded chrome.

### Cross-artifact conflicts

- `epics/index.md` (Coverage, Numbering Notes) still calls 31 and 33 "intentional gaps". `sprint-status.yaml` has tracked both since 2026-10-14 (registered by the consistency check, all stories done) and has no epic files for them, just like 17, 18 and 30.
- The `epics/index.md` Epic List statuses date from 2026-10-08. For example, 64 and 65 still read _in progress_ but are done in the tracker.
- Epics 7, 29 and 32 are `done` with stories still backlog or ready-for-dev; each row explains why. 32-8 (MCP gap-analysis tool) depended on 49-1 and can now be planned.

## Tracking reconciliation (this run, hand edits; generator not run for real)

- **Generator:** the dry-run is still unusable (149 dropped orphans, 105 renamed duplicates). Its only real gap was the missing `epic-64..67-retrospective` rows, now added as `optional`. `validate` reports only the deliberate `epic-68: superseded`.
- **49-1:** in-progress → review, matching the story file. Its `scripts/sprint-status-exceptions.json` entry was removed, since PR #933 has landed.
- **epic-60:** in-progress → backlog.
- **Retro item 21:** open → done, with evidence on the row.
- **33-2:** annotated as merged to dev in #942.
- **Not changed:** 54-2 stays ready-for-dev on dev. Its review state lives on the unlanded branches and arrives with them.
- **Checks:** `check:sprint-status` passes with 0 unexplained and 0 stale exceptions.

## Next

1. `bmad-code-review` on 49-1, settling the recency source. Then amend 49-2 and fix PersonalFlow-tk8.
2. Land the 54-2 branch (coordinate with worktree `tiny-eagle`).
3. Epic 62 retro item 24, second half (dev loop).
4. ~~Amend 87.3 (M1, M2) and the program's input paths before `bmad-build` starts Epic 87.~~ Done 2026-10-14: M1, M2, the dead `onCollapse` (#1) and the two stale reasons are in 87.3 (87.10's `useNavigate` clause aligned); the PRD and UX spec paths are fixed in the epics file, `DESIGN.md` and `EXPERIENCE.md`. The other 87.x minors stay with their stories.
5. `bmad-correct-course` for 60-1 against Epic 62 and ADR-0040, when Epic 60 is re-prioritized.
