---
title: 'Story 90.5: Search results first, AI beside them'
type: 'feature'
created: '2026-12-10'
status: 'done'
baseline_commit: '7370406050f114194da33856a5697bd598667d66'
route: 'dispatch'
review_loop_iteration: 0
story_key: '90-5-search-results-first-ai-beside-them'
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-90-context.md'
  - '{project-root}/_bmad-output/implementation-artifacts/spec-90-3-find-a-contact-by-name-or-email-with-no-model.md'
final_revision: '797afaab8b8d567ce9be7ab15e2f392e99878c97'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** The command palette renders the plain-language (NL) section above the deterministic results (DW-1050), so an arriving interpretation pushes them down. Both the NL and the semantic groups use the heading "Similar matches". The palette's "No results" state and its input spinner wait on the semantic and NL calls. And with local AI not ready, a question still shows "Processing…" and the spinner until the backend answers `noProvider` (FR-L15, NFR-CF8). DW-1061 notes that the zero-hit semantic fallback uses the embeddings model.

**Approach:** Deterministic groups render first (no-results/create rows, contacts, companies). The AI groups follow: semantic matches, then the NL interpretation under its own heading, with ids already listed removed. "No results" and the input spinner depend on deterministic search only. The AD-29 status read (`useLocalAIStatus`, Epic 91 is on dev) suppresses the NL progress line while the status is known and not `ready`.

## Boundaries & Constraints

**Always:**

- Order in `Command.List`: no-results section → contacts → companies → semantic group → NL section (progress, `noProvider` notice, error sentence, or interpretation group).
- NL interpretation heading: a new key `commandPalette.aiInterpretation` (en + fr), distinct from `commandPalette.semanticMatches`.
- NL results whose id already appears in the contact, company or semantic results are dropped (cmdk item values are entity ids).
- `hasNoResults` = not command mode, trimmed input, zero deterministic results, deterministic search not in flight. Semantic results arriving are added beside "No results"; they never hide it or the create rows.
- The input spinner shows only while deterministic search is in flight.
- Status known and not `ready` → no "Processing…" line. The `nlQuery` IPC is still sent: 91.5's pre-route answers phone/email lookups in every state, and a multi-word question like "whose email is anna@example.com?" is answered only there. Status `null` → today's behavior.
- The 91.5 `noProvider` status sentence + setup link stays (a named state, allowed by NFR-CF8), now below the results.
- DW-1061: the semantic fallback stays. FR-L21 (program line 114) keeps built-in semantic search working without Ollama, saying it is not ready until its model is present (91.3). It now never delays, hides or replaces deterministic results and never shows a spinner.

**Never:**

- Change `useContactTextSearch`, `ContactLookupService`, `NLQueryService`, any IPC channel/schema, the semantic handler, or `LocalAIStatusNotice`.
- Gate the `nlQuery` IPC call in the renderer on the status.
- Toasts or error styling for AI states. Touching chat/assistant (92.7) or extraction (91.7) code.

## I/O & Edge-Case Matrix

| Scenario                    | Input / State                                     | Expected                                                                  |
| --------------------------- | ------------------------------------------------- | ------------------------------------------------------------------------- |
| Hits + question, AI ready   | "who is zoe?", deterministic hit, NL answers      | contacts first, NL group under "AI interpretation" after, no duplicate id |
| NL arrives late             | deterministic hits shown, NL resolves             | no deterministic item removed or moved below the NL group                 |
| No model, question          | status `not_running`, deterministic hits          | hits, no spinner, no "Processing…", status sentence below                 |
| No model, lookup question   | "whose email is anna@example.com?", `not_running` | NL pre-route result listed, no spinner                                    |
| Zero hits, semantic pending | 0 deterministic results, semantic in flight       | "No results" + create rows at once, no spinner                            |
| Zero hits, semantic arrives | semantic returns matches                          | "No results" + create rows stay, "Similar matches" group added            |

</frozen-after-approval>

## Code Map

- `src/renderer/src/components/CommandPalette/useCommandPaletteLogic.ts` -- remove `isSemanticSearching`; `isSearching` = deterministic; `hasNoResults` without semantic/NL; read `useLocalAIStatus()`; expose gated `isNlQuerying`; dedupe `nlResults`.
- `src/renderer/src/components/CommandPalette/CommandPalette.tsx` -- move `<NLQuerySection>` after `<SearchResultsSection>`; render results section also when `hasNoResults` (semantic beside).
- `src/renderer/src/components/CommandPalette/CommandPaletteItems.tsx` -- `NLQuerySection` group heading → `commandPalette.aiInterpretation`.
- `src/renderer/src/hooks/ai/useLocalAIStatus.ts` -- reuse as is (`status: LocalAIStatus | null`).
- `src/renderer/src/i18n/locales/{en,fr}.json` -- `commandPalette.aiInterpretation`.
- Tests: `tests/unit/components/CommandPalette/CommandPalette.test.tsx` (mock `useLocalAIStatus`), `src/renderer/src/components/CommandPalette/__tests__/{useCommandPaletteLogic.test.ts,NLQuerySection.test.tsx}`, `CommandPaletteFocus.test.tsx` if it breaks.
- `_bmad-output/implementation-artifacts/deferred-work.md` -- mark DW-1050 (ordering) and DW-1061 resolved; the DW-1050 setup-link repoint to the guide (91.9 in backlog) becomes DW-1100, linked to DW-1010.

## Tasks & Acceptance

**Execution:**

- [x] `useCommandPaletteLogic.ts` -- the state changes above.
- [x] `CommandPalette.tsx` + `CommandPaletteItems.tsx` -- order + heading.
- [x] i18n en/fr.
- [x] Tests for every matrix row, plus: the 90.3 "deterministic hits never call semantic or nlQuery" test still passes.
- [x] Ledger: DW-1050, DW-1061 resolved with the PR; DW-1100 opened.

**Acceptance Criteria:**

- Given a query deterministic search answers, when the NL interpretation arrives, then it is in its own group after the deterministic results and none of them is removed.
- Given no model (status not `ready`), when a question-like query is typed, then deterministic results show with no AI error styling, toast, spinner or "Processing…" line.

## Implementation Notes

- Checkpoint 1: this build runs as an unattended subagent; the launching brief (Story 90.5 with DW-1050 and DW-1061 in scope) is the approval.
- Implemented directly from the spec (small renderer-only change; no separate implementation subagent).
- `isSemanticSearching` is gone: nothing reads it once "No results" and the spinner follow deterministic search only.
- The interpretation heading is `commandPalette.aiInterpretation` ("Interpreted by local AI" / "Interprété par l'IA locale"); `tests/setup/i18n-setup.ts` carries it too.
- Red check: against the base sources, 5 of the 6 new tests fail; the pre-route lookup test passes on both (it guards against gating the `nlQuery` call).
- Ledger: DW-1050 (ordering) and DW-1061 marked done; the guide repoint half of DW-1050 is DW-1100.
- Review pass 1 changed the heading copy to "Answers to your question" / "Réponses à votre question" (the pre-route answers run no model), and the no-results copy to "No exact matches for" / "Aucune correspondance exacte pour". DW-1101 records the Enter-selection change.

## Spec Change Log

## Review Triage Log

Pass 1 (2026-12-10): blind-hunter, edge-case-hunter, verification-gap.

| #   | Finding                                                                                                          | Verdict | Evidence / route                                                                                                                                       |
| --- | ---------------------------------------------------------------------------------------------------------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | With local AI not ready, the previous question's NL rows stay listed while the next one is pending (blind, edge) | medium  | The NL effect never cleared `nlResults`; the hidden "Processing…" line used to cover them. Patched: cleared when the call starts, with a test.         |
| 2   | Pre-route answers (no model) sit under "Interpreted by local AI" (blind)                                         | low     | Real: 91.5's pre-route runs no model. Patched: neutral heading "Answers to your question" / "Réponses à votre question" (key unchanged).               |
| 3   | "No results for X" now shows beside similar matches (blind)                                                      | low     | Patched copy: "No exact matches for X" / "Aucune correspondance exacte pour X".                                                                        |
| 4   | Enter selects "Create contact" instead of the first similar match (blind)                                        | low     | Real, non-destructive (opens a pre-filled modal). Keeping the create rows is frozen intent (FR-L15). Deferred as DW-1101.                              |
| 5   | Matrix says "AI interpretation", code ships another label (blind)                                                | false   | The matrix names the group; the key is `commandPalette.aiInterpretation` as specified. The fix would edit this spec.                                   |
| 6   | Hook tests promised in the Code Map are missing; "NL arrives late" not pinned (blind)                            | low     | The palette tests drive the hook end to end; "late" is pinned by test 1 (row still listed, once, above the group). The missing branches are rows 9–10. |
| 7   | All non-`ready` states gated alike, incl. `other_model_available` (blind)                                        | false   | 91.5's backend gate returns `NL_QUERY_NO_PROVIDER` without calling the port for every non-`ready` state, so no slow LLM call runs.                     |
| 8   | Nothing shows while a question is pending with AI not ready (blind)                                              | low     | Rejected: the backend gate answers at once; the deterministic results are on screen.                                                                   |
| 9   | Ledger rows say PR #TBD; DW-1100 omits the chat link location (blind)                                            | low     | PR number filled at landing. DW-1100 location patched. Spec Code Map wording: rejected (spec edit).                                                    |
| 10  | "Processing…" for status `ready` / `null` not pinned (verification-gap)                                          | low     | Patched: two tests.                                                                                                                                    |
| 11  | NL dedupe against semantic matches not pinned (verification-gap)                                                 | low     | Patched: a test.                                                                                                                                       |
| 12  | Semantic rows arriving after NL move ids out of the NL group (edge)                                              | low     | Rejected: semantic starts ~100 ms after a zero-hit search, NL after a 500 ms debounce; the fix adds ordering state.                                    |
| 13  | Every NL row already listed leaves an empty NL section (edge)                                                    | low     | Rejected: the rows are listed above; nothing is lost.                                                                                                  |

## Verification

**Commands:**

- `npm run typecheck && npm run lint` -- clean
- `npx vitest run tests/unit/components/CommandPalette src/renderer/src/components/CommandPalette` -- pass
