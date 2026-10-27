---
title: Sprint Change Proposal — MCP-first, the assistant is the front end (future-proof check)
date: 2026-10-27
workflow: future-proof check (guard mode, independent reviewer subagent) followed by a correct-course delta against the Assistant Front-End program
status: approved by Olivier 2026-10-27 — revised plan accepted, with Direct Write narrowed to additive kinds (D2)
baseline: dev @ 274e1ee01
binding:
  - _bmad-output/planning-artifacts/architecture.md (AD-21..AD-28; AD-23 amended here)
  - docs/architecture-decisions/ADR-013-external-agent-surface.md (Amendment 2026-10-03)
  - _bmad-output/planning-artifacts/prds/prd-PersonalFlow-2026-09-08/prd.md (FR-10 amended here)
  - _bmad-output/planning-artifacts/epics/program-assistant-front-end.md (Epics 69–73, 77–85)
---

# Sprint Change Proposal — MCP-first (2026-10-27)

## 1. Trigger

Olivier asked whether PersonalFLOW is future-proof if it leans on MCP, with Claude or another LLM as the front end. An independent reviewer applied the future-proof rubric. It assumes models roughly 10x better within a year (Sottiaux) and that general methods beat hand-built scaffolding (Sutton).

| Outlook   | 3 months | 6 months | 12 months |
| --------- | -------- | -------- | --------- |
| Score /10 | 7        | 6        | 6         |

The scores are a judgement, not a measurement.

**Verdict.** What survives a 10x model is the consented, deduplicated, provenance-stamped local ledger and its connectors: dedup/merge (`DeduplicationConfig.ts`, `MergeOperationsService.ts`), consent and audit, the encrypted store under nLPD, and data agents cannot get through an API (the LinkedIn extension, Apple Contacts, cross-source identity resolution). A 10x host model makes the in-app chat and AI layers redundant. The pivot is right, but it weakens if:

- the ledger only runs while a window is open;
- the in-app AI layers keep being maintained alongside the MCP path.

Most of the revised plan is **already decided** in the Assistant Front-End program. Section 2 lists what is already covered; section 3 lists only what changes.

## 2. Already covered — no change

| Revised-plan item                                                  | Where it is already decided                                                                                                                                                                                          |
| ------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Ledger runs without a window                                       | AR-5 / Story 70.x: with `mcp_enabled` on, closing the last window keeps the process alive in the tray. `start-personalflow` launches it to the tray on request.                                                      |
| Single writer; no side process opens the DB                        | AD-2, AD-21; the headless path retires in 70.8                                                                                                                                                                       |
| Proposal-first writes; console-only acceptance; merge never direct | AD-23, AD-24, FR-30 (narrowed 2026-10-03)                                                                                                                                                                            |
| Per-host grants, redaction, Summaries Only, Sensitive flag         | AD-22, AD-25, Epics 71–72                                                                                                                                                                                            |
| Write default `propose`                                            | AD-25. `CONSENT_DEFAULTS.write = true` in `src/mcp/consent.ts:39` is the **accepted** 2026-07-17 interim default, not a defect. `ToolCategory` is replaced in Cut 1 (77.6 / AD-25), so it is not changed separately. |
| Eval set per host and model                                        | Epic 81 (golden prompts), AR-31 / Epic 84 (pass^k per model and RAM tier)                                                                                                                                            |
| Local front end for sovereignty                                    | Epic 84 Zero-Cloud Profile (AD-27)                                                                                                                                                                                   |
| Connectors as history, not a live inbox                            | Epic 85 retires Gmail without losing its signals                                                                                                                                                                     |
| Task-level flows ("brief me", "find an intro path", "log this")    | FR-17 skills (Epic 81), composed by the host over the primitive tools                                                                                                                                                |

## 3. Decisions

### D1 — Freeze the in-app AI layers; retire them once the MCP path covers each use case

No new stories for the code that compensates for a weak, local, in-process model:

- `src/services/kg/chat/*` and `src/shared/chat/intentClassifier.ts`;
- `NLQueryService`, `NLQueryExecutor`, `nl-query-prompts.ts`;
- `src/services/kg/transformers/helpers/{jsonExtractor,validateAndRetry,truncationLimits}.ts`;
- the narrative layers of `InsightsService` and `RelationshipInferenceService`;
- the renderer AI chat panel (Epic 38).

Bug and security fixes only. Each piece is deleted once a FR-17 skill or a Cut 1 tool covers its use case and the Epic 81 golden prompt for that case passes. Gemma-1B text generation stays only behind a flag, for the Zero-Cloud Profile. Tracked as DW-287.

**Why:** a better model makes this code redundant instead of better, so every story added to it is maintenance with no upside.

### D2 — Direct Write is limited to additive kinds on an existing contact (narrows FR-10, AD-23, Story 79.2)

The reviewer proposed per-host auto-approval for additive writes. Olivier accepted it in this narrower form:

- **Eligible for `direct`:** `add-note` (kind `add_observation`) and `record-interaction` (interaction observation plus signal row), and only when the target is an existing contact inside `AgentReadScope`.
- **Never `direct`, under any grant:** `add-contact`, `update-contact`, `link-contacts`, the end branch of `remove-relation`, every `propose-only` tool, and merge. They stay proposals accepted in the Review Console.
- **Unchanged:** `direct` stays off by default, is granted per host and per tool, and requires session undo (79.1). Clearing a field or shrinking a list stays `propose`.

**Why:** FR-30 was narrowed on 2026-10-03 to close the propose-then-accept escalation. Auto-approving identity-changing kinds (new contacts, field updates, relations) would reopen it. Appending a dated, provenance-stamped observation to a contact that already exists cannot create, rename or connect a contact, and session undo removes it.

### D3 — The UI is the trust surface, not the front end

New renderer work goes to the Review Console, consent and per-host grants, Agent Activity and the graph/contact browser (Epics 71, 77, 79, 83, 86–88). New feature screens that duplicate something an assistant can do over MCP are out of scope unless the Review Console needs them.

### D4 — Task-level server tools only when evals show a skill over primitives falls short

The reviewer proposed server-side composites (`prepare-meeting`, `who-can-introduce-me-to`) that return evidence bundles. This is deferred, not adopted. FR-17 already ships these flows as skills the host composes over primitive tools, and that shape gets better with every model. A composite is added only when an Epic 81 golden prompt fails because of round-trips, context size or lost provenance, and the composite fixes that failure. Tracked as DW-288.

## 4. Edits applied with this proposal

- `architecture.md` AD-23: the D2 rule added to the `write` class.
- ADR-013 Amendment 2026-10-03 §3: a pointer note under the tool-class table.
- PRD FR-10 and the program's FR-10 summary: the D2 rule and a testable consequence.
- `epic-79-trusted-agent-direct-writes.md` Story 79.2: amendment note and AC.
- `sprint-status.yaml`: epic-79 comment.
- `deferred-work.md`: DW-287 (D1), DW-288 (D4).

No code changes. D1 and D3 are scope rules for sprint planning; D2 binds Story 79.2 when it is built.
