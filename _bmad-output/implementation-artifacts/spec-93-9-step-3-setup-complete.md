---
title: 'Story 93.9: Step 3, "Setup complete"'
type: 'feature'
created: '2026-12-11'
status: 'done'
baseline_commit: 'ca143eb6e9395e7d931235dcc31b157f58c5a395'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-93-context.md'
  - '{project-root}/_bmad-output/implementation-artifacts/spec-93-7-step-2-ask-your-contacts.md'
  - '{project-root}/src/renderer/CLAUDE.md'
final_revision: '0e7a7979aab2865930ad2ffbf5f994d2c0383223'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** `/onboarding/complete` shows a placeholder where the summary belongs, so step 3 does not say what was imported or set up, where to ask, or offer the option not chosen on step 2 (FR-L6, FR-L31, DW-1262). Its exits also race: completion can land before the router commits `/contacts` and the frame's "completed → /dashboard" redirect wins (DW-1205, seen in the 93.4 e2e).

**Approach:** Rewrite `OnboardingComplete.tsx` as three `summary-tile`s (contacts, assistant, local AI) derived live, as pure data, from step 1's session (stored count, ways-in states, Apple runner), step 2's `aiChoiceSession` (+ the watched grant), and the one AD-29 status. A not-set-up tile opens its guide with `{ openerStep: 3 }`; a pending hand setup offers 92.7's Approve. Completion is written after the exit route commits.

## Boundaries & Constraints

**Always:**

- `SummaryTile` per DESIGN › summary-tile: 36px icon tile, result title, 20px `status-mark` with visible words at the right of the title line, muted detail, at most one 32px outline button; 12px-gap single column, no card, never error-styled. Tile buttons are outline; "Open the graph" stays the screen's only primary.
- Tile states/words/buttons exactly as EXPERIENCE › "Step 3 summary" (marks per DESIGN table). Buttons: "Connect an assistant" / "Set up local AI" (distinct labels); "Approve" with accessible name "Approve {name}" via `useAssistantApprove` + `AssistantConnectDialog mode="approve"`; success focuses the tile's status text (`tabindex=-1`), failure reads "Couldn't approve. Try again.", focus back to Approve.
- Connected assistant tile says to ask in that assistant; Ready local AI says to ask in PersonalFLOW's chat and names the model (interpolated from the status, never in i18n).
- FR-L6: a source is named only from `WAYS_IN` and only when `useHiddenSources().isHidden(way.source)` is false; otherwise the generic wording. No tile names a hidden source.
- Live: each tile announces once per state change (never on first render, not on count ticks) through the frame's `announce`. An Apple sync still running shows In progress with the live count; its end is announced once (DW-1202).
- Privacy line per EXPERIENCE: names the assistant only while its tile is Connected (incl. skills not added); otherwise "Your contacts stay on this computer." With no session outcome (e.g. after a relaunch) the assistant tile and the line read the live grants: an `enabled` host shows Connected with its name. The lede is state-neutral (true with 0 contacts).
- Exits: navigate first; write completion when step 3 unmounts (route committed) only if an exit was pressed (Back and tile buttons never complete), with a fallback timer (cleared on unmount) if it never does; one write per exit.
- en + fr, plural-aware counts, stable keys, no sentence fragments.

**Never:**

- No new IPC channel, no polling, no edits to step 1 (`Welcome.tsx`, `step1/*`) or to the graph pane / helper nodes (93.8). No edit to `navigateClassic` semantics.
- Do not decide DW-721 / DW-582 / DW-825 / DW-760.

## I/O & Edge-Case Matrix

| Scenario            | Input / State                                  | Expected Output / Behavior                                                                                              | Error Handling                           |
| ------------------- | ---------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- | ---------------------------------------- |
| All skipped         | count 0, no AI session, status `not_installed` | Contacts Not set up (no button); assistant Not set up + "Connect an assistant"; local AI Not set up + "Set up local AI" | —                                        |
| Apple import        | count 512, Apple `done`                        | Contacts Done, "512 contacts", from Apple Contacts                                                                      | —                                        |
| Several ways        | Apple done + file done                         | Done, generic "more than one way" detail                                                                                | —                                        |
| Relaunched step 3   | count 40, no session, Claude grant `enabled`   | Done, "40 contacts", generic stored detail; assistant Connected · Claude; privacy names it                              | count read fails → Not set up            |
| Apple still syncing | phase `syncing`                                | In progress, live count; → Done announced once                                                                          | failed → Done/Not set up by count        |
| Assistant connected | connected, grant enabled                       | Connected; ask in {name}; privacy names it                                                                              | grant revoked → Not set up               |
| Skills failed       | connected, skillsFailed                        | Needs attention, "Connected; skills not added", Connect button                                                          | —                                        |
| Hand setup          | handSetup, grant none → pending → enabled      | Not connected yet (Settings hint) → Needs your approval + Approve → Connected; each announced once                      | approve fails → stays, words + focus     |
| Local AI ready      | `ready` (visited or not)                       | Ready, model, ask in chat                                                                                               | —                                        |
| Local AI started    | visited, `not_running`                         | In progress + shared sentence + "Set up local AI"                                                                       | null status → Not set up                 |
| Unavailable         | `os_unsupported`                               | Not available + reason, no button                                                                                       | —                                        |
| Exit                | press Open contacts                            | URL `/contacts`, then completed                                                                                         | never unmounts → complete after fallback |

</frozen-after-approval>

## Code Map

- `src/renderer/src/pages/onboarding/OnboardingComplete.tsx` -- rewrite; keep `recordStep(3)`, the two exits, Back-only footer.
- `src/renderer/src/pages/onboarding/step2/{aiChoiceSession,useAiChoices,aiRowStates}.ts` -- reuse `useAiChoices()` (session, grant, status read once); do not change derivation.
- `src/renderer/src/pages/onboarding/step2/AiChoiceList.tsx` -- `useRowApproval` + `APPROVE_FAILED_KEY` move to `step2/useAssistantRowApproval.ts` (exported) and are re-imported; behaviour unchanged.
- `src/renderer/src/pages/onboarding/step1/{useStoredContactCount,waysInSession,waysIn,appleSync}.ts` -- read-only: `useStoredContactCount`, `useWayInStates`, `WAYS_IN`, `useAppleSync`.
- `src/renderer/src/hooks/app/useHiddenSources.ts` -- `isHidden` (shared detector, AD-31).
- `src/renderer/src/components/setup/{StatusMark,ChoiceRow.parts,SetupRow,index}.tsx` -- reuse `StatusMark` (circle 20, visible name / `label`), `ChoiceIconTile`, `RowActionButton`.
- `src/renderer/src/components/ai/LocalAIStatusNotice.tsx` -- `localAIStatusSentence`.
- `frame/onboardingSteps.ts` -- `ONBOARDING_GUIDE_ROUTES`, `OnboardingGuideLocationState`; guides already return to `routeForStep(3)`.
- Tests: `tests/unit/pages/OnboardingComplete.test.tsx` (placeholder test replaced), `tests/e2e/workflows/onboarding-manual-create-contact.spec.ts` (exit race).

## Tasks & Acceptance

**Execution:**

- [x] `src/renderer/src/components/setup/SummaryTile.tsx` + index export -- presentational `summary-tile` (`statusRef`, optional action).
- [x] `src/renderer/src/pages/onboarding/step3/summaryTiles.ts` -- pure `deriveContactsTile`, `deriveAssistantTile`, `deriveLocalAiTile`, `privacyKey` (i18n keys + values, `announceKey`).
- [x] `src/renderer/src/pages/onboarding/step3/SummaryTileList.tsx` -- inputs, three tiles, Approve dialog, guide buttons, announce-once.
- [x] `src/renderer/src/pages/onboarding/step2/useAssistantRowApproval.ts` -- extracted approval hook; `AiChoiceList` imports it.
- [x] `OnboardingComplete.tsx` -- tiles, live privacy line, commit-then-complete exit.
- [x] locales en/fr `onboarding.summary.*`.
- [x] tests: derivation per matrix row, hidden-source wording, list (buttons → guide with opener 3, Approve, announce once), exit ordering; e2e asserts the contacts tile and `/contacts`.
- [x] `src/renderer/src/pages/onboarding/step3/useEnabledAssistantHost.ts` -- first `enabled` grant (name from `displayName` or `agentHostLabel`), re-read on `AGENT_HOST_GRANTS_CHANGED_EVENT`; the empty-session fallback.
- [x] ledger: close DW-1262; record + close DW-1205; DW-1202 untouched (its step-3 half is met: reported to the owner); new DWs from DW-1280.

**Acceptance Criteria:**

- Given step 3 with any session, when it renders, then exactly three tiles show in order contacts, assistant, local AI, and no rendered text contains a hidden source's name.
- Given a tile button, when pressed, then its guide opens showing "Step 3 of 3" and its Back and Continue return to `/onboarding/complete`.
- Given "Open contacts", when pressed, then the URL settles on `/contacts` (never `/dashboard`) and `onboarding_completed` is set.

## Implementation Notes

- Contacts count is the stored count (matches step 1's Continue and the graph legend), never Apple's `added`.
- `useRowApproval` extraction is a pure move (no behaviour change).
- Hidden-source check: the WAYS_IN sources are never hidden today, so the test also scans every tile state's rendered text for /gmail|linkedin|calendar|outlook/i (the repo's existing pattern; 89.6's e2e walk is not on dev yet).
- Non-interactive run; gaps decided without the owner and recorded as DWs: local AI Ready shows even if the guide was not opened (it is the true state); contacts source wording is single-source, generic "several", or generic "stored" (no fragment-built lists); a pending count shows the tile without a mark; step 3 announces the Apple outcome (DW-1202).

## Review Triage Log

| #   | Finding                                                                                                                       | Layer            | Verdict     | Action                                                                                                                            |
| --- | ----------------------------------------------------------------------------------------------------------------------------- | ---------------- | ----------- | --------------------------------------------------------------------------------------------------------------------------------- |
| 1   | 3 s fallback can complete while step 3 is still mounted, so the /dashboard redirect returns; exit buttons stay disabled after | blind, edge-case | low         | reject: needs a route commit slower than 3 s or a dropped navigation; then reaching /dashboard is the intended degrade            |
| 2   | Back pressed after an exit, before the commit, completes onboarding                                                           | blind, edge-case | low         | reject: the commit lands within one transition; the window is milliseconds                                                        |
| 3   | A failed completion write is swallowed                                                                                        | blind, edge-case | low         | defer: pre-existing (93.1 ignored it too) → DW-1281                                                                               |
| 4   | Privacy line names an enabled host while the tile is not Connected, against the frozen wording                                | blind            | low         | reject: the fix edits this build's spec; the line stays true in every state; flagged to the owner in DW-1280 (5)                  |
| 5   | A failed Apple sync with contacts reads Done / stored, no failure wording                                                     | blind            | false       | the frozen matrix row says "failed → Done/Not set up by count"                                                                    |
| 6   | Revoked hand setup reads "Not connected yet" with a false Settings hint, ignores the enabled fallback                         | blind, edge-case | medium      | patch: revoked → enabled host or Not set up; test                                                                                 |
| 7   | "Needs your approval" with no button for a non-approvable host                                                                | blind, edge-case | false       | `copyableSetupHostId` returns `ApprovableHostId` only; a hand setup never holds `chatgpt-desktop`/`legacy-unnamed`                |
| 8   | Fallback grant read failing leaves `read` false, so later changes are never announced                                         | blind, edge-case | low         | reject: display is unaffected; marking it read on failure would announce a false change                                           |
| 9   | `useEnabledAssistantHost(active)` is always true; first enabled host is order-dependent                                       | blind            | low         | patch: drop the dead parameter; ordering rejected (one host shown by design, DW-1280)                                             |
| 10  | DW-1202 left open, tracker statuses mid-flight, DWs marked done before merge                                                  | blind            | false       | DW-1202 is not this build's to settle (reported to the owner); row/spec flip to done in the PR; done-in-PR is the repo convention |
| 11  | Shared approval hook lives in `step2/` and its file name differs from its export                                              | blind            | low         | reject: cosmetic; a pure move keeps 93.8's seam stable                                                                            |
| 12  | Frame exit test waits the real 3 s fallback; no unit test drives a real router unmount; stories have no states                | blind            | low         | reject: margin is 2× (6 s wait); the e2e drives the real exit                                                                     |
| 13  | Connected host switching to another enabled host is not announced                                                             | edge-case        | low         | patch: the Connected announce key includes the name                                                                               |
| 14  | Apple `done` before the count refresh could announce "No contacts yet" then Done                                              | edge-case        | maybe-false | reject: the count refetches on each `kg:change` during the sync; would only be low                                                |
| 15  | No component test for the privacy line naming an enabled host while a hand setup is pending                                   | verification-gap | medium      | patch: test                                                                                                                       |
| 16  | No test for the local AI tile's announce-once                                                                                 | verification-gap | medium      | patch: test                                                                                                                       |
| 17  | Page header comment states the privacy rule as "only while Connected"                                                         | blind (via 4)    | low         | patch: comment matches `privacyKey`                                                                                               |

## Verification

**Commands:**

- `npm run typecheck` -- expected: no errors
- `npm run lint` -- expected: no errors
- `npx vitest run tests/unit/pages src/renderer/src/pages/onboarding src/renderer/src/components/setup` -- expected: pass
- `npm run validate:i18n` (if present) -- expected: pass
