---
title: Implementation readiness — sprint-planning gate 2026-12-07
checked: 2026-12-07
baseline: origin/dev 198ca814a (after PR #1139), plus PR #1141 (Epics 89–94, open)
gate_current: 'CONCERNS for the Contact-Focused Release: implementable once PR #1141 merges. All five 2026-12-05 blockers resolved. Concern 2 (PRD lagging the architecture) fixed in the same PR as this report.'
decision: 'Olivier: fix concern 2 first, then save the findings. Tracker not regenerated; the Epic 89–94 rows were hand-added in PR #1141.'
previous: reviews/implementation-readiness-report-2026-12-05.md
---

# Implementation readiness — sprint-planning gate 2026-12-07

**Question:** could a developer implement Epics 89–94 without inventing decisions nothing records?

**Verdict: CONCERNS.** The plan is implementable once PR #1141 merges. Nothing left is a blocker.

**Inputs read:**

- PRD: `prds/prd-PersonalFlow-2026-11-25/prd.md` (final; updated 2026-12-07 by this run, see concern 2).
- Architecture: `architecture.md` AD-29 to AD-32 (PRs #1135, #1136, #1137).
- UX: `ux-designs/ux-PersonalFlow-2026-11-26/EXPERIENCE.md` and `DESIGN.md` (draft, updated 2026-12-07, PR #1138) with `reconcile-prd-2026-12-05.md`.
- Epics: `epics/program-contact-focused-release.md` and `epic-89` to `epic-94` (51 stories), on the PR #1141 branch.

## The 2026-12-05 findings

| #   | 2026-12-05 finding                            | Now                                                                                    |
| --- | --------------------------------------------- | -------------------------------------------------------------------------------------- |
| 1   | No epics trace FR-L1 to FR-L30                | Resolved by PR #1141: Epics 89–94; every FR, NFR-CF and UX-DR is cited in a story body |
| 2   | Architecture contradicts the PRD on local AI  | Resolved on dev: AD-29 (Ollama only, Gemma retired), AD-30 to AD-32; Q3 and Q9 closed  |
| 3   | UX spines and PRD disagree                    | Resolved on dev: PRD #1131, UX #1133 and #1138                                         |
| 4   | FR-L ID collision with Epic 24                | Resolved by PR #1141: `FR-CF` row in the epics index namespacing table                 |
| 5   | Tracker does not reflect the PRD §8 overrides | Resolved by PR #1141: Epic 8, 69, 82, 84 and 85 rows hand-edited with reasons          |

## Concerns (by severity)

| #   | Severity | Concern                                                                                                                                                                                                                                                                                                               | Where                                                         | Fix with                                          |
| --- | -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- | ------------------------------------------------- |
| 1   | Medium   | **The stories exist only on the PR #1141 branch.** No story starts until it merges; the tracker rows are there too.                                                                                                                                                                                                   | PR #1141                                                      | Merge #1141                                       |
| 2   | Medium   | **PRD lagged the architecture and UX.** §10 listed Q3 and Q9 as open; FR-L18 had no `ollama_outdated` or below-memory-floor state and no model; SM-L4 read "to set with Q9"; FR-L25 was still a goal. **Fixed 2026-12-07** in the same PR as this report (PRD memlog entries 58–60).                                  | `prds/prd-PersonalFlow-2026-11-25/prd.md`                     | Done (`bmad-prd` update)                          |
| 3   | Low      | **Small UX decisions recorded nowhere.** Whether the upgrade dialog shows before or after the first screen loads (rest of OQ9); whether the install row's "ollama.com" is a link (OQ16). OQ1 privacy sentences and OQ17 mock strings are sample copy, fine behind i18n keys. DESIGN visual items 1, 2 and 4 are open. | `EXPERIENCE.md` Open Questions; `DESIGN.md` open visual items | `bmad-ux`, or decide while building 94.x and 91.x |
| 4   | Low      | **"89, 90 and 91 in parallel" has cross-epic links.** 91.5 needs 90.4; 91.9 and 92.4 need 90.7. Recorded in the stories; schedule 90.4 and 90.7 early.                                                                                                                                                                | `epic-91`, `epic-92`                                          | Ordering only                                     |

## What the PRD update changed (concern 2)

- **FR-L18:** two states added: Ollama older than the app needs, and a computer below the memory floor (8 GB on Apple Silicon, 16 GB on Intel Macs, Windows and other machines without a supported GPU), shown like a system too old for Ollama. Model named: `qwen3.5:4b-q4_K_M`, alternative `qwen3.5:9b-q4_K_M`, provisional until the evaluation.
- **FR-L19 and SM-L4:** the bar is set by the evaluation story (Epic 91), which also confirms the model and the minimum Ollama version.
- **FR-L24, FR-L25, FR-L33:** Claude Desktop and the ChatGPT desktop app are Supported with guided registration on macOS (Q3, 2026-12-07; ChatGPT on the Free plan). FR-L25 is no longer a goal; the release smoke test repeats the check. Claude Desktop's skills are a guided upload step. On Windows both are "Not verified", because AD-30's Windows paths are untested (the PRD said "Yes" for Claude Desktop on Windows; Story 92.1 already marks Windows entries Not verified).
- **§10 and §11:** Q3, Q9 and A-3 closed. The addendum points to AD-29, AD-30 and the two research files.

## Carried from 2026-12-05

- **Epic 60:** corrected 2026-12-08 (`sprint-change-proposal-2026-12-08.md`): deferred past the Contact-Focused Release with Epic 47; re-plan items recorded as held blocks in 60-1..60-5.
- **70.1 tmpdir fallback naming:** done 2026-12-08 (random `mkdtemp`-style name, PR #1143).
- **70.9** (Windows named pipe + DACL) still `backlog`. Epic 92 handles this: without 70.9, Windows entries are Not verified or manual.

## Tracking reconciliation

- **Not regenerated.** The generator must not run on this hand-maintained tracker. The six epics and 51 stories were hand-added in PR #1141.
- `sprint_plan.py validate` on the PR #1141 copy of `sprint-status.yaml`: valid, no problems.
- `npm run check:sprint-status`: not run locally (this worktree is behind dev); the PR's own Sprint-status consistency job covers it.
- Parallel-run check: the only open PR touching `sprint-status.yaml` is #1141, from this session.
