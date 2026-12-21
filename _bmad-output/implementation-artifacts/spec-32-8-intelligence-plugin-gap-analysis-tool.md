---
title: 'Story 32.8 — MCP `gap-analysis` tool (what the graph does not know)'
type: 'feature'
created: '2026-10-16'
status: 'done'
baseline_commit: '8dec6132b19eb9f4bcbe73da38c17561d6f3cf01'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-32-context.md'
  - '{project-root}/_bmad-output/planning-artifacts/epics/epic-49-profile-gap-analysis.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** AI agents on the MCP server cannot ask what PersonalFLOW does not know about a contact or the base. The `weekly-review` prompt invents its own "missing info" rule (no email, no company, no tags), so an agent and the app's "What to Fix" list (Story 49.5) disagree.

**Approach:** Add a read tool, `gap-analysis`, that delegates to Epic 49's `InsightsService`. With `contact_id` it returns `gapAnalysis`; without one it returns `gapRollup` counts and a page of `gapReview`. Both apply the 49.4 dismiss/snooze suppression. Point `weekly-review` at the tool. This closes 49.5 AC6 and 49.4 Task 6.6.

## Boundaries & Constraints

**Always:**

- Delegate every gap decision to `InsightsService` (`gapAnalysis`, `gapRollup`, `gapReview`). The tool only shapes the output; it holds no gap logic or SQL.
- Register `gap-analysis` whether or not an AI provider exists (Epic 49 Principle 6): put it in `MaintenancePlugin`, beside `crm-summary`, behind `gate.allows('read')`. Not in a future AI-gated intelligence plugin.
- Build `InsightsService` in `headlessInit.ts` from services the container already holds, as the optional `ServiceContainer.insightsService`. Wrap construction in try/catch: on failure, log to stderr, leave the field undefined, and keep the boot going. It must stay read-only on the AD-2 connection.
- Respond in snake_case. Never pass `staleness_days`, `include_dismissed` or `focus_entity_ids`; product surfaces use the shared window and suppression.
- Add the tool to `MCP_TOOL_CATEGORIES` (`read`) and regenerate the skill (`npm run mcp:skill:gen`).

**Never:**

- Never reproduce or return `crm-summary` `contacts_missing_info`; it is not a gap type (Principle 4). The epic's "crm-summary-level degradation" is dropped: a missing service gives a structured error, not partial figures.
- No write tool (dismiss/snooze from MCP), no `think`, no `intelligence.plugin.ts`, no change to `crm-summary`.
- Do not add `insightsService` to `MaintenancePlugin.requiredServices`; that would hide `crm-summary` and `find-duplicates` too.

## I/O & Edge-Case Matrix

| Scenario        | Input / State                                                                    | Expected Output / Behavior                                                                   | Error Handling                                           |
| --------------- | -------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| Per contact     | `{contact_id}`, live Contact                                                     | `{contact_id, gaps: GapSignal[]}` in `gapAnalysis` order, dismissed/snoozed gaps left out    | N/A                                                      |
| No gaps         | Contact with nothing open                                                        | `{contact_id, gaps: []}`                                                                     | N/A                                                      |
| Bad id          | unknown, soft-deleted or non-Contact id                                          | —                                                                                            | `errorResponse` naming the id; server keeps running      |
| Graph-wide      | `{}` or `{page, page_size}`                                                      | `{counts: {<gap_type>: {total, open}}, contacts, total_contacts, page, page_size, has_more}` | either service call failing → `errorResponse`            |
| Bad paging      | page or page_size < 1, non-integer, page > `GAP_REVIEW_MAX_PAGE`, page_size > 50 | —                                                                                            | rejected by the Zod schema                               |
| Service missing | `insightsService` undefined                                                      | —                                                                                            | `errorResponse`: gap analysis unavailable on this server |
| Read-only       | another process holds the writer lock                                            | same results                                                                                 | nothing written                                          |

**Graph-wide shape (fixed):**

- `contacts` is `GapReviewPage.items`, renamed. Each item is `{entity_id, display_name, last_interaction_at, gaps}`, and the signals inside `gaps` omit the repeated `entity_id`.
- `relation_provenance` is not returned.
- MCP `page_size` defaults to 25 and is capped at 50, for response size.
- `has_more` is computed from the `page`, `page_size` and `total_contacts` the service returns.
- **Known difference, stated in the tool description:** the list applies What to Fix's display rule. A contact whose only open gap is `missing_linkedin`, with no role and no typed company, is not listed, but it still counts in `counts.missing_linkedin` and still appears in a per-contact call.

</frozen-after-approval>

## Code Map

- `src/mcp/types.ts` -- `ServiceContainer`; add optional `insightsService` with a type-only import.
- `src/mcp/headlessInit.ts:toServiceContainer` -- construct `new InsightsService(db, entityService, searchService, relationshipService)` as `IntelligenceServiceFacade.ts:156` does, then `initialize()`. The review confirmed nothing in that chain writes, prepares statements or needs Electron. `searchService` is only used by `generateInsights`.
- `src/services/kg/intelligence/InsightsService.ts:86-138` -- `gapAnalysis`, `gapRollup`, `gapReview`; reuse as-is. `recordGapDisposition` (`:145`) is for test seeding only.
- `src/services/kg/IntelligenceService.types.ts:177-256` -- the `GapRollup` and `GapReviewPage` shapes.
- `src/shared/gapReviewLimits.ts` -- `GAP_REVIEW_MAX_PAGE`; the schema imports it.
- `src/mcp/plugins/maintenance/tools/findDuplicates.ts` -- read-tool pattern.
- `src/mcp/plugins/maintenance/maintenance.plugin.ts` -- register under read.
- `src/mcp/plugins/maintenance/prompts/weeklyReview.ts` -- step 4 has the ad-hoc rule.
- `src/mcp/audit.ts:75-102` -- `MCP_TOOL_CATEGORIES`, which `src/mcp/skill/collectSkillCatalog.ts` reads; `tests/unit/mcp/skill/skillSync.test.ts` is the drift gate.
- `tests/integration/mcp/mcp-read-tools.test.ts:69-110` -- seeding through `CoreServiceRegistry` on a file DB, then `headlessInit` with an in-memory client, plus writer-lock and row-count checks. Copy it. Do **not** use `tests/helpers/gapRollupTestDb.ts`: it is a hand-written schema on a raw DB.
- `tests/unit/mcp/headlessInit.test.ts:~230` -- the container-member assertions.
- The worktree is stacked on `feature/49-5-what-to-fix-review-surface` (#968).

## Tasks & Acceptance

**Execution:**

- [x] `src/mcp/types.ts`, `src/mcp/headlessInit.ts` -- add and construct `insightsService`, with try/catch. Unit-test both the constructed path and the failure path in `headlessInit.test.ts`.
- [x] `src/mcp/plugins/maintenance/tools/gapAnalysis.ts` (new) -- `registerGapAnalysis` per the matrix. Run `gapRollup` and `gapReview` in parallel. The description names the gap types, says the figures match the app's What to Fix list, and states the `missing_linkedin` difference.
- [x] `maintenance.plugin.ts`, `audit.ts` -- register it as a `read` tool.
- [x] `weeklyReview.ts` -- step 4: "Call `gap-analysis` with no contact for gap counts and the prioritized list (the app's What to Fix list)". Drop "no email, no company, no tags" and update the description.
- [x] `src/mcp/skill/SKILL.template.md` -- add one line on when to call `gap-analysis`, then run `npm run mcp:skill:gen`.
- [x] `tests/unit/mcp/plugins/maintenance/tools/gapAnalysis.test.ts` (new) -- every matrix row, with `InsightsService` mocked at its method boundary.
- [x] `tests/integration/mcp/mcp-gap-analysis.test.ts` (new) -- seed through `CoreServiceRegistry`. Dismiss `missing_phone` on one contact with `insightsService.recordGapDisposition` on the writer. Then serve through `headlessInit` while another process holds the writer lock. Assert:
  - seeded gap types come back;
  - the dismissal hides that gap per contact, and in `.open` but not `.total`;
  - `counts.orphan.total` equals `crm-summary` `orphan_contacts`;
  - row counts are unchanged.
- [x] Same file -- **49.5 AC6 / Task 4.2 parity, before the display rule.**
  - The fixture includes a contact whose only open gap is `missing_linkedin` and that has no role or company.
  - Collect the contacts with non-empty gaps from per-contact `gap-analysis` over every Contact.
  - Assert that set equals the ids across all graph-wide pages, plus exactly that `missing_linkedin`-only contact.
  - For each listed contact, assert its gap types equal its per-contact gaps minus the display rule.
- [x] `tests/unit/mcp/plugins/maintenance/{maintenance.plugin,prompts/weeklyReview}.test.ts` -- the tool is registered with read consent and absent without it; the prompt names `gap-analysis` and no longer says "no tags".
- [x] Docs and tracking:
  - Amend `epics/epic-32-mcp-server.md`: the frontmatter, the FR60i line and § 32.8 to Principles 4 and 6, the maintenance-plugin placement, the error-not-fallback rule, and "integration test" in place of "E2E". Remove "+ gap-analysis" from 32.7 Task 7.5.
  - Mark 49.5 AC6 and Tasks 4.x and 5.4 done; close 49.4 Task 6.6, covered by the new test.
  - Close the AC6 entry in `deferred-work.md`; AC13 stays open there.
  - In `sprint-status.yaml`, by hand: `32-8-…` → `done`, and `epic-49` → `done`.

**Acceptance Criteria:**

- Given a server with no AI provider and read consent on, when tools are listed, then `gap-analysis` is present; with read consent off, it is absent.
- Given a `missing_phone` the user dismissed in the app, when an agent calls `gap-analysis`, then that gap is not returned for the contact, and graph-wide `missing_phone.open` excludes it while `.total` counts it.
- Given the `weekly-review` prompt, when it is fetched, then its gap step calls `gap-analysis` and states no other definition of missing data.

## Implementation Notes

- Built by a fresh implementation agent from this spec. `npm run mcp:skill:gen` crashes on the base commit as well (tsx loads `electron` through `src/utils/electronLogger.ts`), so `SKILL.md` and `skillContent.ts` were regenerated by calling `renderSkill` and `renderContentModule` directly; `skillSync.test.ts` passes. Deferred.
- Beyond the task list: the Epic 49 file frontmatter is now `done`, and the Epic 32 and Epic 49 lines in `epics/index.md` are updated.
- `stale_interaction` is not seeded in the MCP integration fixture: contacts created through the services get `created_at` = now. The 49.x suites cover it.

## Spec Change Log

## Review Triage Log

Review pass 1 (2026-10-16): blind hunter (13 findings), edge-case hunter (7), verification gap (0).

| #   | Source      | Finding                                                                                                    | Verdict | Evidence / route                                                                                                                                                                           |
| --- | ----------- | ---------------------------------------------------------------------------------------------------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | edge+blind  | Rollup and review run as two passes with their own `Date.now()`, so counts and list can disagree mid-write | low     | Real but only when a snooze expires or the app writes between two synchronous passes milliseconds apart; the fix is a new combined `InsightsService` method (new surface). Rejected.       |
| 2   | edge+blind  | `contact_id` with `page`/`page_size` silently drops the paging args                                        | low     | Real at `gapAnalysis.ts` handler; a one-line rejection. Patch.                                                                                                                             |
| 3   | edge+blind  | A page past the end returns `contacts: []`, which reads as "nothing to fix"                                | medium  | Real: `{page: 99}` with 4 listed contacts gives `contacts: [], has_more: false`; an agent would report an all-clear. Patch.                                                                |
| 4   | edge+blind  | "90 days" is hard-coded in the tool description (and copied into SKILL.md)                                 | medium  | Real: `RECENCY_HALF_LIFE_DAYS` (`recencyConstants.ts:16`) can change with no failing test, and the agent then misstates the window. Patch: interpolate the constant.                       |
| 5   | edge        | `catch (error: any)` reads `.message` of a thrown null                                                     | low     | Same idiom as every other MCP tool (`findDuplicates.ts`); nothing in the handler throws a non-Error. Rejected.                                                                             |
| 6   | edge        | "Same figures as What to Fix" while MCP pages are 25, not 50                                               | false   | The description claims the same figures and list, not the same page numbers; paging size is a spec decision. Rejected.                                                                     |
| 7   | edge        | `Promise.all` gives no speedup over two synchronous passes                                                 | low     | True, but the two passes are ~0.9 s at 10K contacts against the 2 s budget (49.4 measured ~440 ms per pass). Rejected.                                                                     |
| 8   | blind       | `weekly-review` still defines missing data: step 2 orphans from `crm-summary`, step 5 "no notes yet"       | medium  | Real against the AC "states no other definition of missing data"; step 5 is a second missing-data rule. Patch: orphans from `gap-analysis`, step 5 reframed as a follow-up suggestion.     |
| 9   | blind       | Integration test lacks `stale_interaction`, snooze and `days_since`                                        | low     | Snooze and dismiss share one suppression path (`applyGapSuppression`); stale and `days_since` are covered by the 49.1/49.2/49.4 suites; the verification-gap layer found no gap. Rejected. |
| 10  | blind       | Skill frontmatter `description` does not mention gap analysis                                              | low     | Real; agents choosing skills by description miss it; one-line text edit. Patch.                                                                                                            |
| 11  | blind       | Tracker says done before #963/#967/#968 merge                                                              | false   | This PR is stacked on #968 and can only merge after the three below it; standing rule is the status flip inside the PR. Rejected.                                                          |
| 12  | blind       | Fallback error text "not a current contact" when success has no data                                       | false   | `gapAnalysis` returns `data: []` for a contact with no gaps (truthy), so the fallback only runs on a failed result, which always carries `error`. Rejected.                                |
| 13  | blind       | `InsightsService` wired in two places, with `as any`                                                       | low     | Real duplication of a 4-argument constructor; `headlessInit` already casts `db as any` for every service it builds. Rejected.                                                              |
| 14  | blind       | Graph-wide counts and list do not reconcile without an excluded count                                      | false   | The spec fixes this shape and requires the description to state the difference, which it does. Rejected.                                                                                   |
| 15  | blind       | Sprint key and spec file still say "intelligence-plugin"                                                   | low     | Tracker keys are stable identifiers; the epic now states the maintenance-plugin placement. Rejected.                                                                                       |
| 16  | blind       | "Wrote nothing" check counts only three tables                                                             | low     | The read-only connection is the real guard (any write throws); the row counts are a secondary check, as in `mcp-read-tools.test.ts`. Rejected.                                             |
| 17  | impl report | `npm run mcp:skill:gen` crashes on an `electron` import                                                    | medium  | Pre-existing on the base commit. Defer.                                                                                                                                                    |

## Verification

**Commands:**

- `npm run typecheck && npm run lint` -- expected: clean.
- `npx vitest run tests/unit/mcp tests/integration/mcp tests/integration/kg/gapRollupParity.test.ts tests/integration/kg/gapDisposition.test.ts` -- expected: all pass.
- `npm run check:sprint-status && npm run check:circular` -- expected: no new findings.
