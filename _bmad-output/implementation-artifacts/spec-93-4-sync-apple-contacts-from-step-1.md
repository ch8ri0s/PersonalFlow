---
title: 'Story 93.4: Sync Apple Contacts from step 1'
type: 'feature'
created: '2026-12-11'
status: 'done'
baseline_commit: '3dc9a754fdd58bf8f3e79ba20b05147ef1858d16'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-93-context.md'
  - '{project-root}/_bmad-output/implementation-artifacts/spec-93-3-step-1-offers-only-the-supported-ways-in.md'
  - '{project-root}/src/renderer/CLAUDE.md'
final_revision: 'ecb2dc7c05c64f496d7dfa33be6ed4398f05f5a4'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Step 1's Apple Contacts row sends the user to `/settings` (93.3 interim, DW-760), and the empty contacts list / graph does the same (DW-1160). Nobody can sync from step 1, see it run, or tell a refused permission from an empty address book.

**Approach:** One module-level Apple sync runner (outlives step 1) plus one hook that turns its phase into `choice-row` props. Activation goes through the existing consent gate (`useConsentGatedConnect('macContacts')`), then permission is decided by the TCC status, then `macContacts:import` runs. Both step 1 and `NoContactsChoices` use the hook, so the row shows its states in place (EXPERIENCE › Apple Contacts, › Empty screens).

## Boundaries & Constraints

**Always:**

- Consent: `requestConnect('macContacts', action)`. Fresh read; the dialog shows when no explicit grant is stored (even if TCC already allows: credentials are not consent); decline records the audit decline and leaves the row as it was. A user who already granted consent skips the dialog.
- Permission decides every failure state, never the contact list: read `getPermissionStatus`; `notDetermined` → `requestPermission` (system prompt), then re-read. `denied` (or a still-`notDetermined` dismissal) → refused; `restricted` → restricted; import only when `authorized`. An import that fails with "not authorized" is refused too.
- Done count = `created` of the import result, so a re-run reports only new contacts. Done with zero is only an authorized status plus a successful import with `created === 0`.
- Running count while syncing = stored contact count (refetched on `kg:change`) minus the count read at sync start, floored at 0. No polling.
- The runner, not the component, owns the in-flight import; a second start while busy is ignored. Continue during a sync navigates; the result still lands in the store.
- Returning from the system prompt or from System Settings focuses the row's primary control; nothing starts, stops or restarts a sync.
- One announcement per outcome (polite): added count (+ "Continue is available." on step 1 when stored count > 0), zero, refused, restricted, failed. No backend English in copy: consent codes via `consentRefusalMessage`, otherwise a translated generic reason. en + fr, `_one`/`_other`.

**Never:** no new IPC channel; no change to the Apple plugin, consent service or handlers; no step-3 tile (93.9); no import dialog or contact form (93.5/93.6); no edit to `OnboardingFrame.tsx`.

## I/O & Edge-Case Matrix

| Scenario               | State                                        | Row                                                          |
| ---------------------- | -------------------------------------------- | ------------------------------------------------------------ |
| No consent, decline    | dialog → Cancel                              | unchanged, no IPC                                            |
| First sync             | consent ok, authorized, created 512          | In progress "n so far" → Done "512 contacts added"; announce |
| Zero                   | authorized, created 0                        | Done "no new contacts"; no Continue on an empty graph        |
| Refused                | denied / prompt refused                      | Failed + explanation + "Open System Settings"                |
| Restricted             | restricted                                   | Failed + restricted explanation, no action                   |
| Sync failed            | import `success:false` / throws / rate limit | Failed + generic reason + "Try again"; earlier contacts stay |
| Consent refused at IPC | `code` consent                               | Failed + consent message + "Try again"                       |
| Re-run after Done      | created 3                                    | Done "3 contacts added"                                      |
| Busy                   | activate while running                       | ignored                                                      |

</frozen-after-approval>

## Code Map

- `src/renderer/src/hooks/privacy/useConsentGatedConnect.ts` -- the consent choke point; returns `{requestConnect, consentDialog}`. Reuse as is.
- `src/renderer/src/ipc/clients.ts` `appleSyncClient` (`getPermissionStatus`, `requestPermission`, `import`) -- no transforms; params snake_case (`direction:'from_apple', auto_deduplicate:true`, as `useAppleSync.importContacts`).
- `src/renderer/src/utils/consentRefusalMessage.ts` -- consent code copy.
- `systemClient.openExternal({url:'x-apple.systempreferences:com.apple.preference.security?Privacy_Contacts'})` -- as `useAppleSync.openSystemSettings`.
- `src/renderer/src/pages/onboarding/step1/useStoredContactCount.ts` -- `readStoredContactCount` (baseline) and the hook (live count).
- `src/renderer/src/components/setup/ChoiceRow.tsx` -- `state`, `status.words`, `action`, `primaryRef`; In progress without `progress` renders an indeterminate `progress`.
- `src/renderer/src/components/setup/EmptyChoices.tsx` -- add optional `action` + `primaryRef` pass-through.
- `src/renderer/src/pages/onboarding/step1/{WaysInList.tsx,useWayInActions.ts}` -- Apple row from the hook; drop the Apple interim route.
- `src/renderer/src/pages/contacts/NoContactsChoices.tsx` -- Apple row from the hook; render the dialog; announce through `statusSlice.announce`.
- `src/renderer/src/pages/onboarding/frame/onboardingFrameContext.ts` -- `announce(text)` (polite only).
- Plugin facts (read, not changed): import commits per contact (each `createEntity` emits `kg:change`), so the graph and count fill live; `setActivityRegistryService` has no production caller, so no total exists for 25% announcements; DW-262's `onPermissionGranted` only arms the poll interval (no immediate concurrent full sync).

## Tasks & Acceptance

**Execution:**

- [x] `src/renderer/src/pages/onboarding/step1/appleSync.ts` -- module store (`phase`, `baseline`, `added`, `failure`, `outcomeId`, `promptReturnId`), `startAppleSync()`, `useAppleSync()`, `resetAppleSync()`.
- [x] `src/renderer/src/pages/onboarding/step1/useAppleContactsRow.ts` -- consent gate + row props + focus on return + outcome announcements.
- [x] `WaysInList.tsx`, `Welcome.tsx`, `useWayInActions.ts`, `EmptyChoices.tsx`, `NoContactsChoices.tsx` -- wire it.
- [x] en/fr locales (`onboarding.contacts.appleContacts.*`, `emptyChoices` reuse) + i18n mock if needed.
- [x] Tests: runner unit tests for every matrix row; hook/row happy-dom tests (decline, states, actions, focus on window focus, announce once); update `Welcome.test.tsx` and `NoContactsChoices.test.tsx`.
- [x] `deferred-work.md` -- close DW-1160; note Apple landed in DW-760; log deferrals (DW-1200+).

**Acceptance Criteria:**

- Given a sync in progress, when Continue is pressed, then step 2 opens and the store later reads Done with the count.
- Given step 1 shows Done, when the user goes Back and returns, then the row still shows Done (same renderer session).

## Implementation Notes

- Non-interactive run: open questions decided without the owner and logged as DW (assertive failure region, 25% progress, step-3 tile, empty-screen Done visibility).
- The empty contacts list unmounts when the first contact is stored, so its Done state is rarely seen; failure states are the useful part there.

- Found during step-03 audit and fixed: the renderer type claimed `getPermissionStatus` returns `data.permission`; the backend returns `{status, canRequest}` (no key transform), so every user would have landed in "refused". Type and runner fixed; backend pin deferred (DW-1204).
- `requestPermission` is also called when TCC is already `authorized` (no prompt shows): it saves the backend connection flag and starts the live watch/poll, as Settings' Grant Access does. Without it an onboarding sync on an already-authorized Mac would leave Apple "not connected" in Settings. Best-effort on that path.
- Status words carry the state name ("In progress: …", "Done: …", "Failed: …"): a `status.words` label replaces the mark's state name, and the ACs require the name.
- DW ids used: DW-1200..DW-1204. DW-1160 closed; DW-760 amended (Apple landed, import/create still interim).

## Spec Change Log

## Review Triage Log

| #   | Finding                                                                                                         | Layer                   | Verdict | Action                                                                                                                                                                                    |
| --- | --------------------------------------------------------------------------------------------------------------- | ----------------------- | ------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | `requestPermission` also called when authorized (deviates from the matrix wording)                              | blind                   | false   | deliberate: saves the connection flag Settings relies on; the watch it starts does not sync on start (`AppleChangeWatch.start` only enables the bridge); recorded in Implementation Notes |
| 2   | Extra authorized-path `requestPermission` failure fails the sync; notDetermined helper failure shown as refused | edge-case, blind        | medium  | patch                                                                                                                                                                                     |
| 3   | Running count includes writes from other sources during the sync                                                | blind                   | low     | reject: rare during onboarding; final Done uses `created`                                                                                                                                 |
| 4   | "Refused" detection matches backend English; permission shape unpinned by backend tests                         | blind, verification-gap | medium  | defer: DW-1204                                                                                                                                                                            |
| 5   | Announcement uses an identity translator to get the consent key                                                 | blind                   | low     | patch: `consentRefusalKey`                                                                                                                                                                |
| 6   | `canContinue` storedCount term is dead                                                                          | blind, verification-gap | low     | patch                                                                                                                                                                                     |
| 7   | `resetAppleSync` does not fence an in-flight run                                                                | blind, edge-case        | low     | patch: generation counter                                                                                                                                                                 |
| 8   | Two Apple rows mounted at once double dialogs/announcements                                                     | blind                   | false   | `NoContactsChoices` mounts only in the shell (`pages/contacts`, `NetworkGraphContainer`, `GraphModeCanvas`); onboarding renders outside the shell                                         |
| 9   | Spec omits the epic ACs it defers                                                                               | blind                   | false   | fix would edit this build's spec; deferrals are logged (DW-1200..1202)                                                                                                                    |
| 10  | Tracker/spec status mismatch; DW-1160 closed pre-merge                                                          | blind                   | false   | statuses move with the workflow; PR flips both to done                                                                                                                                    |
| 11  | Eager Welcome import in OnboardingFrame test hides lazy-chunk cost                                              | blind                   | low     | reject: lazy-loading the dialog adds complexity for a test-only timing                                                                                                                    |
| 12  | Apple hook runs off macOS in `NoContactsChoices`                                                                | blind, edge-case        | low     | reject: one COUNT per coalesced `kg:change` on the empty screen only; splitting adds a component                                                                                          |
| 13  | `requestPermission` failure paths untested                                                                      | blind                   | medium  | patch (with #2)                                                                                                                                                                           |
| 14  | `success:true` with `errors > 0` shown as plain Done                                                            | edge-case               | low     | reject: Done reports contacts added; per-record errors stay in Settings' sync health                                                                                                      |
| 15  | `openExternal` failure leaves the settings-return flag armed                                                    | edge-case               | low     | patch                                                                                                                                                                                     |
| 16  | No host test renders the consent dialog                                                                         | verification-gap        | medium  | patch                                                                                                                                                                                     |
| 17  | `EmptyChoices` `primaryRef` pass-through untested                                                               | verification-gap        | medium  | patch                                                                                                                                                                                     |
| 18  | `checking` / `syncing` words unasserted                                                                         | verification-gap        | low     | patch                                                                                                                                                                                     |

## Verification

**Commands:**

- `npm run typecheck`; `npm run lint`; `npm run check:components` -- no new violations
- `npx vitest run src/renderer/src/pages/onboarding tests/unit/pages tests/unit/components/setup` -- pass
