---
title: 'Sprint Change Proposal: Epic 60 (Parallel contact research)'
date: '2026-12-08'
author: 'bmad-correct-course (Claude), approved proposal by proposal by Olivier'
mode: incremental
status: 'approved 2026-12-08 (Olivier); edits applied'
scope: moderate
trigger: 'Epic 60 re-plan carried in four readiness reports (2026-10-14 to 2026-12-07)'
---

# Sprint Change Proposal: Epic 60 (Parallel contact research)

## 1. Issue summary

Epic 60 (Parallel Connector Plugin and On-Demand Contact Research) was authored on 2026-06-10 and its five story files on 2026-07-06. The tracker row was reset from `in-progress` to `backlog` on 2026-10-14 because no Parallel code exists on dev. Four readiness reports since then carry the same item: run `bmad-correct-course` before any story starts.

Two things changed after the stories were written:

1. **The foundations moved.** Epic 62 (activation consent, done 2026-10-15), ADR-0040 (strict plugin boundary, 2026-10-06), and the Epic 74–77 suggestion and evidence model make Stories 60-1 to 60-5 wrong in specific, checkable ways (section 2).
2. **The product direction moved.** The Contact-Focused Release (Epics 89–94, PRD `prd-PersonalFlow-2026-11-25`) is local-first. FR-L21: the app "offers no cloud AI". FR-L9 and AD-31: no visible entry point to a hidden capability. Epic 84 (Zero-Cloud Profile) was deferred on 2026-12-07. The release PRD, program file, UX spine and readiness reports never mention Parallel, FR-PE or Epic 60 except the reminder to correct course.

Epic 60 would ship PersonalFLOW's first integration that sends contact PII (name, company, job title, public profile URL) to a third-party cloud API.

## 2. Impact analysis

### Epic impact

| Epic                                   | Impact                                                                                 |
| -------------------------------------- | -------------------------------------------------------------------------------------- |
| 60 Parallel research                   | Deferred past the Contact-Focused Release. Stories held; re-plan items recorded below. |
| 47 VIP job-change monitoring           | Hard-depends on 60-1 and 60-2. Deferred with Epic 60.                                  |
| 62 Consent on activation (done)        | Source of the corrections to 60-1. No change to Epic 62.                               |
| 74–77 Evidence ledger, agent proposals | 60-4's suggestion type and provenance model must be re-based on them at re-plan.       |
| 86 App shell (done)                    | Hosts the Activity Center; 60-5 must be re-checked against it.                         |
| 89–94 Contact-Focused Release          | Unchanged. Confirms the deferral; Parallel is not in its scope.                        |

### Verified drift in the stories (checked against code on 2026-12-08)

| Story         | Stale statement                                                                                                | Reality                                                                                                                                                                        |
| ------------- | -------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 60-1 AC2/AC3  | Loose boundary: type imports from services; `'enrichment'` added to `ConnectorSourceType` in `src/services/**` | ADR-0040: no `src/services` or `src/repositories` import, type-only included; host types and consent gate come from `src/plugins/core`; a per-plugin boundary test is required |
| 60-1 AC5      | `ConsentService.hasConsent('parallel')`, `'parallel'` added to `IntegrationType`                               | `createActivationConsentGate` in `src/plugins/core/activationConsent.ts`, consulted on start, connect and every key use, fails closed                                          |
| 60-1 AC6      | `parallel:connect` calls `grantConsent`                                                                        | `tests/unit/architecture/consent-single-writer.test.ts` allows activation grants only via the sanctioned writers, so this fails                                                |
| 60-1 Task 1.3 | Edit `src/renderer/src/utils/consentGate.ts`                                                                   | File deleted                                                                                                                                                                   |
| 60-1 Task 1.5 | Add channels to `securityConfig.ts`                                                                            | Allowlist derives from `src/shared/ipcChannelAllowlist.ts`                                                                                                                     |
| All           | `IPluginContext`, `kg:parallel:*`                                                                              | `PluginContext` (ADR-011); flat `parallel:` prefix                                                                                                                             |
| 60-2          | Two-lock egress with `hasConsent`                                                                              | Activation gate + cap + allowlist; migration number from the directory (latest 20261127000000)                                                                                 |
| 60-3          | `AuditLogService.ts:20-26`                                                                                     | `AuditEventType` now at `:31-37`; no `external_research` yet                                                                                                                   |
| 60-4          | New migration recreating `ai_suggestions` to add `web_research`                                                | CHECK already rebuilt by `20261125000000` (Story 77.6) with an FK-safe pattern; approval needs a `SuggestionKind` applier or it throws                                         |
| 60-4          | Provenance observation, old inbox                                                                              | Evidence ledger (74–76, backlog) and `useSuggestionsInbox` (77.1)                                                                                                              |
| 60-5          | `WorkflowType` at `:10-21`; Epic 15 Activity Center                                                            | Now `:10-22`; Epic 86 rebuilt the shell                                                                                                                                        |

### Artifact conflicts

- **PRD (Contact-Focused Release):** no conflict, because it does not include Parallel. A cloud research connector would need a new FR, a UX spine and a new AD (plugin PII egress). That is the cost of the alternative not chosen.
- **Architecture:** no change. ADR-0038 and ADR-0040 already cover the corrected approach.
- **UX:** none for Parallel exists.

### Technical impact

None today. No Parallel code exists on dev (no `src/plugins/parallel`, no `parallel` integration type, no branch), so there is nothing to roll back.

## 3. Recommended approach

**Deferral with preserved re-plan (direct adjustment of the backlog; MVP review outcome).**

- Defer Epics 60 and 47 past the Contact-Focused Release. Nothing is deleted.
- Record the verified corrections in held blocks on the story files so the re-plan starts from facts.
- Do not rewrite the stories now: any rewrite would be done against a design (Epic 74–77 model, Epic 86 shell) that may change again before the epics reopen.
- Effort: documentation only, about one hour. Risk: low. Timeline impact on the Contact-Focused Release: none.

**Alternative not chosen:** keep Epic 60 in the release. It needs a PRD amendment, a UX spine, a new AD and a full re-plan of all five stories, and it weakens the release's "no cloud" message.

## 4. Detailed change proposals (all approved)

1. **Strategy (Proposal 1).** Tracker rows `epic-60` and `epic-47` annotated DEFERRED 2026-12-08; `epics/index.md` statuses; frontmatter of both epic files; held banner on 60-1 to 60-5.
2. **Story 60-1 (Proposal 2).** Held block with the corrections to AC2, AC3, AC5, AC6, Tasks 1.3 and 1.5, Open Question 3 and the `PluginContext` rename. New dependency on Epic 62 stories 62.2 and 62.5 (done). Status `ready-for-dev` to `backlog`.
3. **Stories 60-2 to 60-5 (Proposal 3).** Held blocks as in the table above. Status to `backlog`.
4. **Epic 60 file (Proposal 4).** Frontmatter (status `deferred`, `deferredAt`, dependencies 62 and 54, related epics 62, 74–77, 86, 89); new principle 5 "Consent and boundary"; FR-PE2 wording `parallel:*`; NFR-PE6 rewritten for ADR-0040; re-base notes on FR-PE9, FR-PE10, FR-PE11.
5. **Epic 47, tracker header, readiness report (Proposal 5).** Epic 47 deferred; tracker note in the existing style; readiness report "Carried" items updated (Epic 60 corrected; 70.1 tmpdir naming done, PR #1143).

## 5. Implementation handoff

**Scope: moderate** (backlog reorganisation, no code).

| Recipient               | Responsibility                                                                                                                                   |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Developer agent         | Apply the edits in section 4 (files and tracker rows). Run `python3 sprint_plan.py validate` and `npm run check:sprint-status` on the result.    |
| Olivier (product owner) | Decide when to re-open Epic 60. At that point run `bmad-create-epics-and-stories` or a fresh `bmad-correct-course` against the then-current PRD. |

**Success criteria**

- The tracker, `epics/index.md`, the epic files and the story files agree: Epics 60 and 47 `deferred`/`backlog`, Stories 60-1 to 60-5 `backlog`.
- `check:sprint-status` passes.
- No story among 60-1 to 60-5 can be picked as `ready-for-dev` until it is re-planned.
- The readiness report no longer carries the Epic 60 correct-course item.

**Open questions for the re-plan (not decided here)**

- Is a cloud research connector wanted after the Contact-Focused Release, or should the capability be delivered as an MCP tool the user's own assistant calls?
- Does the Exa swap candidate (design principle 2) become the primary vendor?
- Provenance: observation or evidence-ledger entry (Epics 74–76)?
