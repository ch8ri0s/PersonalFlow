# Weight comparison — native pipeline vs BMAD engine (same slice)

> Measured on **Story 40.4** (Observation Storage Growth Guard), taken end-to-end
> through the **native Facts-First pipeline (zero BMAD)**. Answers the question:
> _"is BMAD light enough to mandate for fast projects?"_

## What the native pipeline produced (actual, measured)

| Artifact | Lines | Note |
| --- | --- | --- |
| `frame.md` | 45 | Beat 1 — outcome · appetite · no-gos (with checks) |
| `contract.md` | 92 | Beat 2 — Gherkin + shape + contract-check gate + drift note |
| `storageStats.ts` | 94 | Production (pure compute + DB read) |
| `systemHandlers.ts` | +21 | Channel registration |
| `preload.ts` / `system.ts` | +5 | Renderer exposure |
| `storageStats.test.ts` | 117 | Beat 3 facts (red → green) |
| `systemHandlers.test.ts` | +70 | Handler-level facts |
| snapshot | +1 | `+ "kg:system:storageStats"` only |
| **Total diff** | **497 insertions / 10 files** | one PR |

**Lean spec footprint:** 137 lines (frame + contract), hand-written.
**BMAD install required:** none.
**Sprint bookkeeping touched:** none.

## What the BMAD engine would have added for the *same* slice

Estimated from this repo's measured BMAD facts (53 skills · 11 agents · 20 step/workflow files · real story docs 245–427 lines):

| Dimension | Native (this slice) | BMAD engine (same slice) |
| --- | --- | --- |
| Spec doc | 137 lines, hand-written | **245–427-line generated story doc** (then must be human-reviewed) |
| State tracking | the PR + CI themselves | `sprint-status.yaml`: backlog → ready-for-dev → in-progress → review |
| Skill activations | 0 (plain Claude Code) | ≥ 3 (`create-story`, `dev-story`, `code-review`), **each** running `resolve_customization.py` (3-file TOML merge) + config load + persistent-facts + greet + prepend/append + step-file JIT loading with **halt-for-human checkpoints** |
| Review | 1 lean self-review pass | `code-review` = 3 parallel adversarial sub-agents |
| Per-epic extras | none | retrospective workflow |
| Install footprint carried | none | `_bmad/` + `_bmad-output/` trees, 53 skills, 11 agents |

## The gates were identical either way

Both paths ran the **same safety**: contract-check gate · red-tests-first ·
typecheck + lint · self-review · drift reconciliation (same-commit) · PR with a
green-facts DoD. BMAD did **not** add any gate the native path lacked — for a
slice this size it added **ceremony, not safety**.

## Conclusion

For a fast / small slice, BMAD's overhead (a ~330-line generated story doc,
sprint-status churn, 3× step-file activations with halt checkpoints, a 3-agent
review) is pure tax — none of it changed the shipped code or the green facts.

**→ Don't mandate BMAD. Keep the discipline (the gates) in a standalone plugin
and make BMAD a *swappable engine*** that heavy/long-lived projects opt into.
This slice is the existence proof that the gated, PR-ready result is achievable
with `engine = native` and zero BMAD.
