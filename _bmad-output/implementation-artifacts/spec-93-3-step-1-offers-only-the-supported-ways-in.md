---
title: 'Story 93.3: Step 1 offers only the supported ways in'
type: 'feature'
created: '2026-12-08'
status: 'done'
baseline_commit: '0a73fdee1ddd39f2788a879df48a0b7238238455'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-93-context.md'
  - '{project-root}/_bmad-output/implementation-artifacts/spec-93-1-the-onboarding-frame.md'
  - '{project-root}/src/renderer/CLAUDE.md'
final_revision: '94624bf0c8dcd2e6fdcd8e6bcd0cae70bc214b99'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Step 1 (`/welcome`) still shows 93.1's interim Gmail / LinkedIn / Manual path buttons. That names hidden sources, offers dead paths, and passes a fixed contact count of 0 to the footer, so Continue never appears.

**Approach:** Replace the interim buttons with a `ChoiceList` of equal `choice-row`s. The list comes from one pure way-in list (Apple Contacts, Import a file, Create a contact), filtered by `isMac()` and by `isHiddenSource()` from `src/shared/hiddenSources.ts`. Each row reads `{state, status}` from a module-level session store and activates through one activation map. Stories 93.4–93.6 fill in both seams. The footer gets a live stored-contact count that refetches on `kg:change`. `/onboarding/gmail` and `/onboarding/linkedin` redirect to step 1 while their source is hidden.

## Boundaries & Constraints

**Always:**

- macOS: three rows in the order Apple Contacts, Import a file, Create a contact. Windows/Linux: two rows. The Apple row is absent, not disabled. On non-mac platforms the import row's note is a one-line export pointer that names no app.
- Platform comes from `utils/platform.ts` `isMac()`. Hidden-source filtering uses `isHiddenSource(source)`. No source name is hard-coded in a condition.
- Footer: Skip while the stored count is 0. Once count > 0, a primary "Continue with {count} contacts". The forward control holds back (neither Skip nor Continue) until the first count read resolves, so no flash. A failed read shows Skip. Continue appearing never moves focus, and step 1 never navigates by itself.
- DW-583 fix: the footer's forward control is one `<button>` element that swaps label, variant and handler. A focused Skip that becomes Continue keeps focus on the same node.
- Session store: a row used in this renderer session keeps its state (e.g. Done with a count) across Back and route changes. A relaunch resets every row to idle (UX-DR35).
- Privacy line: "Your contacts stay on this computer." (en and fr; OQ1 sample copy).
- i18n under `onboarding.contacts.*` in en and fr. Stable keys are the way-in ids. `ChoiceList` is labelled by the step `h1` (an `id` on the h1 in `OnboardingPane`).

**Never:**

- No Apple consent or sync flow (93.4), no import dialog (93.5), no inline contact form (93.6), no graph drawing (93.2), and no edit to `OnboardingFrame.tsx`/`GraphPaneSlot` (93.2 owns them).
- No dead row. Interim activations until 93.4–93.6: Create → `/onboarding/manual` (existing form, outside the shell); Import → `/import-contacts` (existing page, mounts the shell); Apple → `/settings` (existing Mac Contacts connect, mounts the shell). Decision made without the owner; recorded as DW.
- Do not unregister the legacy routes: an unregistered path would fall through to `*` inside the shell. Do not delete the hidden Gmail/LinkedIn page code (AD-31: unreachable, not removed).

## I/O & Edge-Case Matrix

| Scenario              | Input / State                    | Expected Output / Behavior                          | Error Handling   |
| --------------------- | -------------------------------- | --------------------------------------------------- | ---------------- |
| Fresh install, macOS  | count 0, darwin                  | 3 idle rows, Skip                                   | —                |
| Windows               | count 0, win32                   | 2 rows, import note = export pointer, Skip          | —                |
| Contacts stored       | count 512                        | primary "Continue with 512 contacts", no focus move | —                |
| Count read fails      | IPC error                        | Skip                                                | logged, no throw |
| Skip focused, count>0 | focus on forward control         | same element now reads Continue, keeps focus        | —                |
| Back to step 1        | store has createContact Done (1) | that row Done, others idle                          | —                |
| Hidden route          | `/onboarding/gmail` while hidden | redirect to `/welcome` (or dashboard if completed)  | —                |

</frozen-after-approval>

## Code Map

- `src/shared/hiddenSources.ts` -- `isHiddenSource`; renderer imports it directly (pure module). The typed-IPC read is 89.2's.
- `src/plugins/apple-contacts/index.ts:55` -- plugin name `apple-contacts`, the Apple way's `source`.
- `src/renderer/src/components/setup/ChoiceRow.tsx` -- `ChoiceList`, `ChoiceRow` (`id`, `title`, `detail`, `icon`, `state`, `status`, `note`, `onActivate`). Reuse, don't fork.
- `src/renderer/src/pages/Welcome.tsx` -- step 1 page; swap content and pass the live count.
- `src/renderer/src/pages/onboarding/WelcomePathButtons.tsx` -- delete. Also delete the dead `onboarding.welcome.{gmail,linkedin,manual}Path` keys (sole user).
- `src/renderer/src/pages/onboarding/frame/OnboardingFooter.tsx` -- single forward button (DW-583); add `contactCount: number | null` (null = pending).
- `src/renderer/src/pages/onboarding/frame/OnboardingPane.tsx` -- add `headingId` on the h1.
- `src/renderer/src/layout/onboardingRoutes.tsx` -- gate legacy gmail/linkedin routes with `isHiddenSource`.
- `src/renderer/src/hooks/domain/useGraphChangeRefresh.ts` -- reuse for the `kg:change` refetch.
- `entityDirectClient.getByType({type:'Contact', lightweight:true, limit:1})` -> `data.total` (`limit:0` would become 5000).
- Tests: `tests/unit/pages/Welcome.test.tsx`, `pages/onboarding/frame/__tests__/{OnboardingFooter,OnboardingFrame}.test.tsx`, `tests/unit/pages/OnboardingRouting.test.tsx`; e2e `tests/e2e/workflows/onboarding-{welcome-screen,manual-path,manual-create-contact}.spec.ts` (move off `welcome-path-*`); delete `onboarding-gmail-{happy-path,error-paths}.spec.ts` (their path is unreachable).

## Tasks & Acceptance

**Execution:**

- [x] `src/renderer/src/pages/onboarding/step1/waysIn.ts` -- pure `WAYS_IN` list (`id`, `source`, `macOnly`), `visibleWaysIn({ mac })`.
- [x] `src/renderer/src/pages/onboarding/step1/waysInSession.ts` -- module store `getWayInState`/`setWayInState`/`resetWaysInSession` plus a `useWayInStates()` hook (`useSyncExternalStore`). This is the 93.4–93.6 seam.
- [x] `src/renderer/src/pages/onboarding/step1/useWayInActions.ts` -- the activation map (interim navigations). Each later story replaces one entry.
- [x] `src/renderer/src/pages/onboarding/step1/useStoredContactCount.ts` -- `number | null`, refetch on `kg:change`.
- [x] `src/renderer/src/pages/onboarding/step1/WaysInList.tsx` -- `ChoiceList` + `ChoiceRow`s.
- [x] footer, pane, Welcome, routes edits above; delete `WelcomePathButtons.tsx`.
- [x] locales en/fr + test i18n mock (`onboarding.contacts`).
- [x] tests: unit for every matrix row, a no-hidden-source-text assertion over step 1, route redirect, node-db check that a fresh DB counts 0 contacts; update e2e and stories.

**Acceptance Criteria:**

- Given `/welcome` on macOS, when it renders, then three equal choice rows show; on Windows two, with the export pointer note.
- Given any step-1 render, then no text matches an entry of `HIDDEN_SOURCES`.

## Implementation Notes

- Scope: single goal; spec ~1,700 tokens, kept whole (the user pre-approved the build; non-interactive run).
- Open questions resolved without asking (recorded for the final report): interim activations (above), the export-pointer copy names no app, a failed count read shows Skip.

## Spec Change Log

## Review Triage Log

| #   | Finding                                                                                                       | Layer                   | Verdict | Action                                                                                                     |
| --- | ------------------------------------------------------------------------------------------------------------- | ----------------------- | ------- | ---------------------------------------------------------------------------------------------------------- |
| 1   | Interim Create row → legacy manual page whose Continue jumps to step 3, skipping step 1's Continue and step 2 | blind                   | medium  | patch: manual page returns to step 1                                                                       |
| 2   | A first count read that never settles leaves step 1 with no forward control                                   | blind, edge-case        | low     | patch: 5 s timeout falls back to Skip                                                                      |
| 3   | No non-mocked test drives a non-zero count to "Continue with N" or asserts the getByType args                 | verification-gap        | medium  | patch: frame test with total 3                                                                             |
| 4   | Footer Skip copies SetupTextLink's class string                                                               | blind                   | low     | patch: shared `setupTextLinkClass`                                                                         |
| 5   | CI workflow comment cites the deleted gmail error-paths spec                                                  | edge-case               | low     | patch: reword                                                                                              |
| 6   | Interim activations never write the session store, so Done is unreachable until 93.4–93.6                     | blind                   | low     | patch: stated in DW-760                                                                                    |
| 7   | Graph empty card still routes to `/onboarding/linkedin`                                                       | verification-gap, blind | low     | defer: DW-762 (pre-existing)                                                                               |
| 8   | Integration count test bypasses the IPC handler                                                               | blind                   | low     | reject: #3 asserts the renderer call args; handler lightweight branch passes the result through unchanged  |
| 9   | Count refetches on company/tag changes; no test for count dropping to 0                                       | blind                   | low     | reject: one cheap COUNT per coalesced batch; the drop is the same single-button swap                       |
| 10  | Hidden-source test checks text only, substring match                                                          | blind                   | low     | reject: no attribute in step 1 carries a source name; whole-word match adds complexity for no current case |
| 11  | Deleted gmail e2e specs leave the hidden page untested; old retro doc cites one                               | blind                   | low     | reject: AD-31 hidden code is unreachable; specs recoverable from history; retro doc is historical          |
| 12  | DW-583 closed before merge; spec/tracker status mismatch; wip commit                                          | blind                   | false   | statuses move with the build workflow; the PR squash-merges                                                |
| 13  | Storybook: decorator writes store during render, leaks `window.electron`, duplicate heading ids on autodocs   | blind, edge-case        | low     | reject: storybook-only, no user impact                                                                     |

## Verification

**Commands:**

- `npm run typecheck` -- expected: no errors
- `npm run lint` -- expected: no errors
- `npx vitest run tests/unit/pages src/renderer/src/pages/onboarding` -- expected: pass
- `npx vitest run --project node-db tests/integration/onboarding-service-wiring.test.ts` -- expected: pass
