---
title: 'Story 93.7: Step 2, "Ask your contacts"'
type: 'feature'
created: '2026-12-11'
status: 'done'
baseline_commit: 'd129855f31c40c2483f5740ca053ba20b86bd347'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-93-context.md'
  - '{project-root}/_bmad-output/implementation-artifacts/spec-93-3-step-1-offers-only-the-supported-ways-in.md'
  - '{project-root}/src/renderer/CLAUDE.md'
final_revision: 'ca143eb6e9395e7d931235dcc31b157f58c5a395'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** `/onboarding/ai` shows 93.1's placeholder links, and both guide mount points (`/onboarding/local-ai`, `/onboarding/assistant`) still render `OnboardingGuidePlaceholder`: no story owned mounting the 91.9 / 92.4 guides in the frame, so step 2 offers dead options and no row can show what a guide reached.

**Approach:** Step 2 becomes a `ChoiceList` of two equal `choice-row`s (assistant, then Ollama). Each row derives its state live from the one AD-29 status (`useLocalAIStatus`) and the assistant's grant (`useHostGrantState`), plus a step-2 session store that the onboarding guides write (what was picked and reached). Both guides mount inside the frame for real: the local AI guide body, and the assistant connect flow split out of the Settings hook into a body that the onboarding pane hosts.

## Boundaries & Constraints

**Always:**

- Assistant row first. Its privacy note (`notePlacement="start"`) precedes the primary control in DOM order and describes it, never names it: contacts stay on this computer unless an assistant reads them; what it reads goes to that assistant's provider (OQ1 sample copy, en + fr).
- Ollama `os_unsupported` / `below_memory_floor` → `unavailable` on first render (no visit needed), note = the shared `localAiStatus.sentence.<state>` (UX-DR48). A `null`/failed status read renders idle, never unavailable.
- Rows show a result status only after their guide was opened this renderer session (session store, reset on relaunch like 93.3). Ollama visited: `ready` → Done, words `localAiStatus.modelInUse` (model interpolated from the status); any other state → activatable row with the In progress mark and the shared one-sentence status. Assistant visited: connected → Done "Connected · {name}" (skills failed → Needs attention "Connected; skills not added"); copyable setup shown → live grant: `none`/`revoked` → Not connected yet, `pending` → Needs your approval + Approve, `enabled` → Connected.
- Approve reuses `useAssistantApprove` + `AssistantConnectDialog mode="approve"`; accessible name "Approve {name}"; after a confirmed approval focus goes to the row's status line. The change to Needs your approval is announced once through the frame's `announce`.
- Activating either row (any activatable state) opens its guide with `{ openerStep: 2 }`; the other row stays pickable.
- Footer: Skip while no row shows a result status; Continue (same button, DW-583) once one does. The unavailable row does **not** count (it is not an outcome). Skip renders immediately (no pending hold). Nothing reads online state for gating (owner ruling 3).
- Onboarding guides: `OnboardingPane` (step = opener, h1 = guide title) + guide body + guide footer (`result`: local AI `ready` / assistant connected → `success`; assistant registration failure → `failed`; else `none`). The assistant guide's "Set up local AI" link goes to `/onboarding/local-ai` with the same opener state.
- Settings behaviour of both guides is unchanged.

**Never:**

- No new IPC channel, no polling in step 2 (the 3 s recheck stays inside the guide body), no edits to step 1 (`Welcome.tsx`, `step1/*`, 93.4's area) or to 92.10's MCP-side messages.
- No step-3 tiles (93.9) and no graph helper nodes (93.8).
- Do not decide DW-721 / DW-582 / DW-825 / DW-760.

## I/O & Edge-Case Matrix

| Scenario                        | Input / State                              | Expected Output / Behavior                                        | Error Handling         |
| ------------------------------- | ------------------------------------------ | ----------------------------------------------------------------- | ---------------------- |
| Fresh step 2                    | no session, status `not_installed`         | two idle rows, privacy note first, Skip                           | —                      |
| Old OS                          | status `os_unsupported`                    | Ollama unavailable + reason note; Skip stays                      | —                      |
| Status read fails               | `useLocalAIStatus` → null                  | Ollama idle                                                       | logged in hook         |
| Back from local AI, ready       | visited, `ready` model `qwen3.5:9b-q4_K_M` | Done with "Local AI is ready, using qwen3.5:9b-q4_K_M."; Continue | —                      |
| Back from local AI, not running | visited, `not_running`                     | In progress mark + sentence, row activatable; Continue            | —                      |
| Back from assistant, connected  | outcome connected, skills ok               | Done "Connected · Claude Desktop"; Continue                       | —                      |
| Skills failed                   | outcome connected, skills failed           | Needs attention "Connected; skills not added"                     | —                      |
| Hand setup, then connects       | copyable shown; grant none → pending       | Not connected yet → Needs your approval + Approve, one announce   | —                      |
| Approve confirmed               | pending → enabled                          | Connected; focus on status line                                   | failed → stays pending |
| Registration failed             | outcome failed                             | assistant row idle; guide footer "Continue without AI"            | —                      |

</frozen-after-approval>

## Code Map

- `src/renderer/src/pages/onboarding/AskYourContacts.tsx` -- step 2 page; replace placeholder, feed `hasStatus`.
- `src/renderer/src/pages/onboarding/OnboardingGuidePlaceholder.tsx` -- delete; routes use the real guides.
- `src/renderer/src/layout/onboardingRoutes.tsx` -- guide routes.
- `src/renderer/src/pages/onboarding/frame/{OnboardingPane,OnboardingFooter,onboardingFrameContext,onboardingSteps}.ts(x)` -- reuse (`ONBOARDING_HEADING_ID`, `guideOpenerStep`, `announce`); no edits expected.
- `src/renderer/src/components/setup/ChoiceRow.tsx` -- `ChoiceList`/`ChoiceRow` (states incl. `notConnectedYet`, `needsYourApproval`, `unavailable`; `status.mark` override; `action.accessibleName`; `primaryRef`).
- `src/renderer/src/components/ai/localAIGuide/LocalAIGuideBody.tsx` -- mount as-is with frame `announce`, `labelledBy`, fallback ref to the h1.
- `src/renderer/src/hooks/ai/useLocalAIStatus.ts`, `components/ai/LocalAIStatusNotice.tsx` (`localAIStatusSentence`) -- status + sentence.
- `src/renderer/src/components/settings/panels/useAssistantGuideView.tsx` -- `ConnectGuide` moves out to `components/assistant/AssistantConnectGuide.tsx`; Settings imports it back.
- `src/renderer/src/components/assistant/AssistantGuide.tsx` -- add `embedded` (no h2/lede/Back footer, no focus-on-mount).
- `src/renderer/src/components/assistant/{useHostGrantState,useAssistantApprove,AssistantConnectDialog,copyableSetupContent}.ts(x)` -- grant watch, approve, `copyableSetupHostId`.
- Tests: `tests/unit/pages/OnboardingRouting.test.tsx` mocks the placeholder; `tests/unit/components/assistant/AssistantGuide.test.tsx`.

## Tasks & Acceptance

**Execution:**

- [x] `src/renderer/src/pages/onboarding/step2/aiChoiceSession.ts` -- module store (`localAi: {visited}`, `assistant: null | {kind:'connected'|'failed'|'handSetup', hostId, name, skillsFailed}`), `useAiChoiceSession()`, reset; the 93.8/93.9 seam.
- [x] `src/renderer/src/pages/onboarding/step2/aiRowStates.ts` -- pure derivation of both rows' `{state,status,note}` + `hasStatus`.
- [x] `src/renderer/src/pages/onboarding/step2/AiChoiceList.tsx` -- two rows, Approve dialog, announce once, focus after approve.
- [x] `src/renderer/src/components/assistant/AssistantConnectGuide.tsx` + `AssistantGuide.tsx` `embedded` + Settings re-import -- `onOutcome` callback for the session.
- [x] `src/renderer/src/pages/onboarding/OnboardingLocalAiGuide.tsx`, `OnboardingAssistantGuide.tsx` -- frame-hosted guides writing the session; routes updated; placeholder deleted.
- [x] locales en/fr `onboarding.ai.*` (privacy, rows, connected, skillsNotAdded, notConnectedYet, needsApproval, approve, approveLabel, announce).
- [x] tests: unit per matrix row (derivation + list), footer unavailable-does-not-count, onboarding guides (result mapping, Back to opener), routing test update, Settings guide tests still green; e2e step-2 smoke if an onboarding e2e exists.

**Acceptance Criteria:**

- Given `/onboarding/ai`, when it renders, then the list has two rows labelled by the h1 and the first focusable control's description includes the privacy sentence.
- Given the Settings assistant and local AI guides, when used as before, then their 92.4–92.7 / 91.9 tests pass unchanged (FR-L31's Settings half).

## Implementation Notes

- Non-interactive run: open questions resolved without the owner and recorded here and as DW entries: guide mounting taken in 93.7 (nobody owned it); unavailable row does not count as a status; `revoked` reads Not connected yet; the guides' own live regions stay inside the onboarding guides (DW, like DW-1170); step-3 half of FR-L31 deferred to 93.9 (DW).

## Spec Change Log

## Review Triage Log

| #   | Finding                                                                                                     | Layer                       | Verdict | Action                                                                                                                      |
| --- | ----------------------------------------------------------------------------------------------------------- | --------------------------- | ------- | --------------------------------------------------------------------------------------------------------------------------- |
| 1   | A `failed` outcome replaces a pending hand setup, hiding Approve                                            | blind                       | medium  | patch: `failed` never replaces an outcome; test                                                                             |
| 2   | Connected never checked against the live grant (revoke elsewhere keeps Continue)                            | blind, edge-case            | medium  | patch: watch the connected host's grant; `none`/`revoked` → idle                                                            |
| 3   | Step 2 forgets outcomes after a relaunch                                                                    | blind                       | false   | by design: UX-DR35 session reset, same as step 1                                                                            |
| 4   | Approve failure focuses the status line, no error text or announcement; null-grant reset clears the failure | blind, edge-case            | medium  | patch: failure words + announce + focus Approve; reset only on non-null non-pending                                         |
| 5   | Unchecked `as ApprovableHostId` cast                                                                        | blind                       | low     | patch: type guard                                                                                                           |
| 6   | `titleId` only required by comment when embedded                                                            | blind, edge-case            | low     | patch: discriminated union                                                                                                  |
| 7   | `chatgpt-desktop` check duplicated in `entryFlags`                                                          | blind                       | low     | reject: two one-line checks, no caller diverges today                                                                       |
| 8   | Status line focusable with no visible focus                                                                 | blind                       | medium  | patch: focus-visible ring when `statusRef`                                                                                  |
| 9   | Heading ref resolved via `getElementById`                                                                   | blind                       | low     | reject: the pane owns the h1 and its id is a constant; the getter is resolved only at focus-fallback time                   |
| 10  | e2e early `return` silently skips the local AI half                                                         | blind                       | low     | patch: `test.skip` with reason, heading focus asserted                                                                      |
| 11  | Missing tests: Settings non-embedded regions, Try again announce, e2e Approve                               | blind                       | low     | reject: Settings 92.4–92.7 tests pass unchanged; e2e Approve needs a live MCP host call                                     |
| 12  | 5 s `waitFor` in the frame test                                                                             | blind                       | low     | patch: the frame test preloads the lazy route modules in `beforeAll` (cold import exceeded the per-test timeout under load) |
| 13  | `exhaustive-deps` disable in `AssistantGuide`                                                               | blind                       | low     | patch: `useRef(embedded)`                                                                                                   |
| 14  | Failed-connect test does not check the assertive region                                                     | verification-gap            | medium  | patch: assert assertive text, frame announce not called                                                                     |
| 15  | Hand setup `enabled` → primary Continue only tested as a pure function                                      | verification-gap            | low     | patch: component test                                                                                                       |
| 16  | No test closes the Approve dialog when the grant flips elsewhere                                            | verification-gap            | low     | patch: test                                                                                                                 |
| 17  | Grant state and announce memory carry over a host change                                                    | verification-gap, edge-case | medium  | patch: `useHostGrantState` resets on host change; announce memory reset                                                     |

## Verification

**Commands:**

- `npm run typecheck` -- expected: no errors
- `npm run lint` -- expected: no errors
- `npx vitest run tests/unit/pages tests/unit/components/assistant src/renderer/src/pages/onboarding` -- expected: pass
- `npm run validate:i18n` (if present) -- expected: pass
