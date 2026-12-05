---
title: Implementation readiness — sprint-planning gate 2026-12-05
checked: 2026-12-05
baseline: origin/dev cf5880e4c (after PR #1120)
gate_current: 'FAIL for the Contact-Focused Release (no epics trace FR-L1..FR-L30; architecture contradicts FR-L17/FR-L21; UX spines and PRD disagree). In-flight Assistant Front-End epics (70, 71, 72, 77) unaffected.'
decision: 'Olivier: save the findings. Tracker not regenerated or edited.'
previous: reviews/implementation-readiness-report-2026-11-25.md
---

# Implementation readiness — sprint-planning gate 2026-12-05

**Question:** could a developer implement the next stories without inventing decisions nothing records?

**Verdict: FAIL for the Contact-Focused Release** (`bmad-sprint-planning`, run "with the latest update on prd and spec").

**Inputs read as "the latest PRD and spec":**

- PRD: `prds/prd-PersonalFlow-2026-11-25/prd.md` (final, updated 2026-11-26, `FR-L1`–`FR-L30`) with its `addendum.md`.
- Spec: the UX spines `ux-designs/ux-PersonalFlow-2026-11-26/EXPERIENCE.md` and `DESIGN.md` (draft, updated 2026-11-27) with `review-prd-consistency.md`. No `bmad-spec` output dated after the PRD exists.

**Scope of the verdict.** The FAIL applies to the new release only. The in-flight Assistant Front-End epics (70, 71, 72, 77) stay on the roadmap (PRD §6.2), and 77.3 and 77.4 merged this week. Nothing about them changed in this run.

## Findings (by severity)

| #   | Severity    | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | Where                                                                                         | Fix with                                                                   |
| --- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| 1   | **Blocker** | **No epics or stories trace `FR-L1`–`FR-L30`.** Onboarding rework, vCard import, hiding sources, the upgrade path (FR-L28), phone/email lookup, the graph standing alone, Ollama as default, guided setup, and the assistant connection have no epic, story or spec. A search of `_bmad-output`, `specs`, `docs` and `.scratch` for `FR-L7`–`FR-L30`, "Contact-Focused" and the PRD path finds only the PRD and UX folders.                                                                                                                                                                                                     | `epics/`                                                                                      | `bmad-create-epics-and-stories`                                            |
| 2   | **Blocker** | **Architecture contradicts the PRD on local AI.** `architecture.md:502` records "Local generation model: `onnx-community/gemma-3-1b-it-ONNX` … AI provider modes: local default, Ollama fallback". FR-L17 makes Ollama the default; FR-L21 drops the bundled generation model (unreachable, deleted on upgrade). PRD §10 says Q3 (ChatGPT desktop verification) and Q9 (recommended model, memory floor, SM-L4 threshold) must close before architecture closes; both are open.                                                                                                                                                 | `architecture.md:502`; PRD §10                                                                | Close Q3/Q9, then `bmad-architecture` amendment naming the AD it overrides |
| 3   | **High**    | **UX spines and PRD disagree on the flow.** The product owner's decisions of 2026-11-27 changed what the PRD states, and the PRD was not updated. `review-prd-consistency.md`: 0 critical, 4 high, 8 medium, 11 low. High: F1 the copyable setup FR-L24 relies on has no screen; F2 the spines say skills have no FR, but the AFE PRD owns them (FR-16–FR-19) and FR-L23 constrains them; F3 self-registration in every assistant is assumed, verified only for ChatGPT (FR-L25); F4 the completion step no longer offers "connect an assistant" / "set up local AI" (FR-L6, UJ-L1). Epics written now would inherit the drift. | `ux-PersonalFlow-2026-11-26/review-prd-consistency.md`                                        | `bmad-prd` update (absorb the 2026-11-27 decisions) or `bmad-ux`           |
| 4   | Medium      | **Requirement-ID collision.** Epic 24 (licensing) already uses `FR-L1`–`FR-L6` and `NFR-L1`–`NFR-L2`. The new PRD reuses `FR-L1`–`FR-L30`. The epics index has a namespacing table for this; give the Contact-Focused track its own prefix there (e.g. `FR-CF`) before epics cite it.                                                                                                                                                                                                                                                                                                                                           | `epics/epic-24-premium-feature-licensing.md:13`; `epics/index.md` (FR Namespacing Convention) | `bmad-create-epics-and-stories` (index table)                              |
| 5   | Low         | **PRD §8 overrides are not reflected in the tracker.** Epic 8 (`done`) is superseded by FR-L1–FR-L6, so the onboarding rework is new work, not a reopen. Epic 82 is reshaped by FR-L22, FR-L24, FR-L25 (its row still says "Cut 2; run bmad-ux before dev"). Of Epic 85 only the hiding intent applies (its row still gates on Epics 70, 77, 78 per FR-36, which PRD §8 overrides). Matters once the new epics are authored.                                                                                                                                                                                                    | `implementation-artifacts/sprint-status.yaml` (`epic-8`, `epic-82`, `epic-85`)                | Hand edit when the new epics are registered                                |

**Suggested order:** 3 → 2 → 4 → 1 → 5. Reconcile PRD and UX first, then close Q3/Q9 and amend the architecture, then write the epics against a stable, prefixed requirement set, then register them in the tracker.

## Carried from 2026-11-25

- **Epic 60:** run `bmad-correct-course` before any story starts (predates Epic 62's consent model). Row still `backlog`.
- **70.1 tmpdir fallback naming** (predictable `pf-ledger-<hash>` on a shared `/tmp`; fails closed): owner decision still open in `deferred-work.md`.
- **70.9** (Windows named pipe + DACL) is still `backlog`: ship before Alpha Wave 1 on Windows, or amend AD-21 to scope Alpha Wave 1 to macOS and Linux.

## Tracking reconciliation

- **Not regenerated, not edited.** FAIL stops before tracking, and the generator must never run for real on this hand-maintained tracker (planning `README.md`).
- `sprint_plan.py validate`: valid, no problems.
- `npm run check:sprint-status`: 0 unexplained, 0 stale exceptions, 38 explained.
- Parallel-run check: no sibling worktree has uncommitted changes to this file or `sprint-status.yaml`. (`gh pr list` failed on TLS, so open PRs were not checked.)
