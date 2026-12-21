---
title: 'Assistants are never pointed to a hidden source'
type: 'feature'
created: '2026-12-10'
status: 'done'
route: 'dispatch'
review_loop_iteration: 0
baseline_commit: '0d9afb27aa810ca986f7f602ea3bf2a8ef09d3e0'
story_key: '89-4-assistants-are-never-pointed-to-a-hidden-source'
context:
  - '{project-root}/src/services/kg/CLAUDE.md'
  - '{project-root}/tests/CLAUDE.md'
final_revision: '341d1c13ce75c91ceb9eef1d5df9334c0b1b2480'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** The assistant surface still names hidden sources (AD-31). The `record-interaction` schema advertises `source: gmail | calendar` and talks about "the Gmail message id" and "the in-app Gmail scan". The `triage-inbox` prompt says `source "gmail"`. The `propose-contact` `already_pending` result mentions "the in-app Gmail scan". `gap-analysis` reports and documents `missing_linkedin`. The App Intent `AddContactIntent` says "LinkedIn profile". Only SKILL.md has a weak check, and its `\b` regex cannot see `missing_linkedin`.

**Approach:** Every assistant-facing text is derived from, or checked against, `HIDDEN_SOURCES`. One shared matcher drives a CI test over the rendered catalog (every profile), SKILL.md and the Skill Pack, the rendered prompt messages, fixed tool results and the App Intents Swift strings. Gap analysis drops gap types tied to a hidden source on the agent read path only.

## Boundaries & Constraints

**Always:**

- Hidden terms come from `HIDDEN_SOURCES` through one matcher typed `Record<HiddenSource, RegExp>` (`satisfies`). Boundaries are non-alphanumeric, not `\b`, so `missing_linkedin` and `gmail_scan` match.
- **Decision (LinkedIn URL field):** the contact field `linkedin_url` and its wording "LinkedIn URL" / "LinkedIn profile URL" are contact data the epic keeps editable, not the hidden extension. The matcher exempts only those forms. Logged as DW-1080.
- **Decision (`record-interaction` source):** the advertised enum is `INTERACTION_SOURCES` minus hidden sources (today only `agent`). A `z.preprocess` maps any hidden string to `agent` before validation, so hosts holding a cached schema or the old prompt (AD-27: hosts never refresh) keep working (AC4). The vocabulary itself is kept, so un-hiding a source re-advertises it.
- **Decision (gap analysis):** the hidden gap types are derived from a typed map `{ missing_linkedin: 'linkedin' }` filtered by `isHiddenSource`. `AgentReadService` drops them from per-contact gaps and from the rollup `counts` keys. The review list excludes them inside `computeGapReview`, so `total_contacts` and paging stay exact. The catalog description lists only visible gap types.
- The assistant's own tools are untouched. `triage-inbox` still says "use your email tool".

**Never:**

- Change the in-app What to Fix list, the profile panel or IPC gap schemas (logged as DW-1081).
- Rename `linkedin_url` or any tool input key.
- Touch Story 92.7/92.8 files (`assistantHostTable`, `registerAssistant`, `codexTomlEntry`, `MCPSettingsSection*`, `settingsHandlers`) or Story 91.9's local AI setup.

## I/O & Edge-Case Matrix

| Scenario           | Input / State                                                            | Expected Output / Behavior                      | Error Handling |
| ------------------ | ------------------------------------------------------------------------ | ----------------------------------------------- | -------------- |
| Legacy host source | `record-interaction` `source:"gmail"` or `"calendar"` through the schema | parses, stored and echoed as `agent`            | N/A            |
| Visible source     | `source:"agent"` or omitted                                              | unchanged                                       | N/A            |
| Unknown source     | `source:"fax"`                                                           | schema rejects, `INVALID_INPUT` as today        | N/A            |
| Per-contact gaps   | contact without a LinkedIn profile or email                              | `missing_email` returned, no `missing_linkedin` | N/A            |
| Rollup             | any graph                                                                | `counts` has no `missing_linkedin` key          | N/A            |
| Review list        | contact with a role whose only open gap is `missing_linkedin`            | not listed, not in `total_contacts`             | N/A            |
| In-app review      | same contact through `InsightsService.gapReview` without the option      | still listed (unchanged)                        | N/A            |

</frozen-after-approval>

## Code Map

- `src/shared/hiddenSources.ts` -- `HIDDEN_SOURCES`, `isHiddenSource`. Reuse; no second list.
- `tests/unit/mcp/skill/skillPack.test.ts` ~L228 -- the existing `termFor` check (`\b`, misses `missing_linkedin`). Replace it with the shared matcher.
- `src/mcp/catalog/vocabularies.ts` -- `INTERACTION_SOURCES`. `src/mcp/catalog/entries.ts` `RECORD_INTERACTION` (~L204, descriptions name Gmail) and `GAP_ANALYSIS` (~L505, description lists `missing_linkedin` plus the "Like What to Fix…" sentence).
- `src/mcp/plugins/contacts/tools/recordInteraction.ts` -- 89.5 mapping. Keep it as defence; fix the header comment.
- `src/mcp/plugins/contacts/prompts/triageInbox.ts` L46 -- `source "gmail"`. Header comment too.
- `src/mcp/plugins/contacts/tools/proposeContact.ts` ~L658 -- `already_pending` message.
- `src/services/kg/intelligence/gapPrimitives.ts` -- `GAP_ORDER`. Add the gap-type→source map and the derived hidden list here: a leaf module that the catalog can import.
- `src/services/kg/intelligence/gapReview.ts` `listedGaps` / `computeGapReview`; `src/services/kg/intelligence/InsightsService.ts` `gapReview` (passes the options through); `src/services/kg/IntelligenceService.types.ts` `GapReviewOptions`.
- `src/services/kg/agentSurface/AgentReadService.ts` `gapAnalysis` / `gapRollup` / `gapReview` (~L313-345) -- the agent boundary where the filtering happens.
- `src/mcp/plugins/maintenance/tools/gapAnalysis.ts` -- unchanged. It already passes the data through.
- `src/macos/app-intents/Sources/AddContactIntent.swift` L13 and `src/macos/app-intents/MANUAL_TEST_CHECKLIST.md` L18. The broker `add_contact` only stores the URL (`extensionPayloadParsers.ts`); no hidden plugin runs.
- Generated, committed: `src/mcp/skill/SKILL.md` and `skillContent.ts` (`node --import tsx scripts/generate-mcp-skill.ts`), `src/mcp/proxy/catalogSnapshot.json` (`scripts/generate-mcp-proxy-snapshot.ts`), and `tests/unit/mcp/catalog/__snapshots__/catalogEntries.test.ts.snap` (`-u` on that file).
- Test helpers: `tests/unit/mcp/catalog/catalogTestServer.ts` (real tools/list), `collectSkillCatalog`'s plugin set (prompts), `ledgerCatalog` and `AGENT_PROFILES`. The real `node:fs` is reached through `createRequire`, because `fs` is mocked globally.

## Tasks & Acceptance

**Execution:**

- [x] `tests/helpers/hiddenSourceText.ts` -- `hiddenSourcesNamedIn(text)`: the shared matcher, keyed by `HiddenSource`.
- [x] `src/mcp/catalog/vocabularies.ts` + `entries.ts` -- advertised sources, preprocess and neutral descriptions; the gap-analysis description built from the visible gap types.
- [x] `triageInbox.ts`, `proposeContact.ts`, `recordInteraction.ts` -- the text fixes.
- [x] `gapPrimitives.ts`, `IntelligenceService.types.ts`, `gapReview.ts`, `InsightsService.ts`, `AgentReadService.ts` -- the agent-only exclusion.
- [x] `AddContactIntent.swift` + checklist -- neutral description.
- [x] Regenerate the four generated artefacts.
- [x] `tests/unit/mcp/hiddenSourceText.test.ts` -- the CI assertion covering the catalog (tools/list and `ledgerCatalog` per profile, committed snapshot), SKILL.md, the fresh render and the Skill Pack files, the prompt list and each rendered prompt, the Swift string literals, and the prose string literals in `src/mcp/**`. Add a negative test showing that the matcher catches `missing_linkedin`, `Gmail` and `Outlook` but not `linkedin_url`.
- [x] Unit tests: preprocess through the schema (matrix rows 1-3); `AgentReadService` gap filtering (rows 4-5); `computeGapReview` exclusion (rows 6-7); update the `skillPack`/`recordInteraction` tests.
- [x] `deferred-work.md` -- DW-1080 (LinkedIn URL field exemption), DW-1081 (in-app gap surfaces still show `missing_linkedin`).

**Acceptance Criteria:**

- Given the catalog, Skill and prompt renderers, when they render, then no text names Gmail, the LinkedIn extension, calendar or Outlook, and the CI test fails if one does.
- Given gap analysis on a contact without a LinkedIn profile, when an assistant calls it, then the missing profile is not reported.
- Given the App Intents strings, when they are built, then none names a hidden source.
- Given an assistant using its own mail with `triage-inbox`, when it records an interaction, then the call succeeds and counts as `agent`.

## Implementation Notes

- No human gate in this run (non-interactive build): the open choices are recorded as decisions in the frozen block.
- The workflow's epic-89 context failed its freshness rule (planning files are newer). AD-13, AD-26 and AD-31 were read directly from `architecture.md` instead of recompiling it.
- The `gap-analysis` description lives in `src/mcp/catalog/gapAnalysisText.ts` (built from `GAP_TYPE_DESCRIPTIONS` minus `HIDDEN_GAP_TYPES`), because `entries.ts` hit the 500-line limit. The What to Fix `missing_linkedin` list rule sentence was removed, not made conditional: the widened scan would flag it, and it would only render once LinkedIn is visible again.
- `record-interaction` reads only an exact hidden member of `INTERACTION_SOURCES` (`gmail`, `calendar`) as `agent`. Every other value, including `Gmail` and `outlook`, is left to the enum and rejected, as before.
- The prose-literal scan covers every non-test `.ts` under `src/mcp/**`: a literal is kept when it contains whitespace or starts with a capital letter.
- After review, the Skill and `weekly-review` no longer equate the assistant's list with the app's What to Fix list (contacts whose only gap is `missing_linkedin` differ).
- The App Intent text change was not compiled with Swift (string-only edit). The Swift strings are checked by the TS CI test.

## Spec Change Log

## Review Triage Log

| Finding                                                                                   | Verdict | Evidence / route                                                                                                                                            |
| ----------------------------------------------------------------------------------------- | ------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Review diff omits generated artefacts and tracking files (blind)                          | false   | Left out of the review diff on purpose; `skillSync` and `catalogSnapshot.parity` pin the generated files, and the DW/tracker rows ship in the PR. Rejected. |
| `InsightsService.gapReview` comment says "no spread" over a spread literal (blind)        | low     | Real contradiction; direct fix. patch                                                                                                                       |
| Matcher flags generic "calendar" wording, e.g. an assistant's own calendar (blind)        | false   | AC1 says literally that no text names calendar; host tools stay usable without PersonalFLOW text naming them. Rejected.                                     |
| Un-hide branches (`LINKEDIN_LIST_RULE`, advertised sources) untestable (blind)            | low     | Real, but the fix adds parameters to module constants and the branch is unreachable this release. Rejected.                                                 |
| Preprocess maps `linkedin`/`outlook` and padded or cased values to `agent` (blind + edge) | low     | Probe confirmed; direct fix: map only hidden members of `INTERACTION_SOURCES`. patch                                                                        |
| Prose scan limited to `src/mcp/plugins`, skips single tokens (blind + edge)               | low     | Real gap in the guard; direct widening. patch                                                                                                               |
| Swift extractor misses `"""` literals / block comments (blind + edge)                     | low     | No such literals exist; a tokenizer adds complexity. Rejected.                                                                                              |
| "PersonalFlow" branding on the edited intent line (blind)                                 | low     | Edited line; direct fix. patch                                                                                                                              |
| `source` description does not say it may be omitted (blind)                               | low     | Direct wording fix. patch                                                                                                                                   |
| Test-only re-export in `recordInteraction.ts` (blind)                                     | low     | Direct deletion. patch                                                                                                                                      |
| Two gap-filter shapes; description silent on partial counts (blind)                       | low     | Counts are per listed type, so the description stays true; the routing refactor adds surface. Rejected.                                                     |
| `listedGaps` doc says the rollup still reports the gap (edge)                             | low     | Untrue for the agent path; comment fix. patch                                                                                                               |
| Skill and `weekly-review` claim parity with What to Fix (edge + verification)             | low     | Contacts whose only gap is `missing_linkedin` differ; wording fix plus regenerated skill. patch                                                             |

## Verification

**Commands:**

- `npm run typecheck` -- no errors
- `npm run lint` -- no errors
- `npx vitest run tests/unit/mcp tests/unit/services/kg/agentSurface tests/unit/services/kg/intelligence` -- pass
