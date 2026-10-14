---
title: 'Keep the consent disclosure stable from Connect to OAuth completion'
type: 'bugfix'
created: '2026-10-09'
status: 'done'
route: 'dispatch'
review_loop_iteration: 0
baseline_commit: 'f41f55a076bfa5de327e09ab61138293ce5a00cd'
context: []
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** In the running app, the Gmail consent disclosure could vanish before Allow, and the integration detail dialog lost its controls. Cause: `SettingsPage` swaps its whole subtree for a spinner whenever `useSettings` reloads, and a reload re-fires on every `t` identity change. Commit `6dfd99232` stopped the i18n loop that triggered it, but a real language change still remounts the panel and drops its dialog state. Around that lifecycle (Epic 62 retro findings 1, 7c, 7d, 8; items 19 and 24):

- a replaced pending dialog strands its service;
- an OAuth completion that arrives before its pending marker loses the "consent recorded" confirmation;
- Allow can be enabled from stale or empty manifest readiness.

**Approach:**

- Keep the settings subtree mounted after the first load, and stop reloading on `t` changes.
- Fix each disclosure-lifecycle gap at its owner: replacement cleanup in the connect gate; an early-completion buffer keyed by OAuth attempt id; per-open, non-empty manifest readiness.
- Pin the running-app path with an Electron fresh-DB regression.

## Boundaries & Constraints

**Always:**

- A Connect for a consent-gated service still reads consent fresh and never reaches a connect channel without a grant.
- Completion confirmations stay correlated by exact OAuth attempt id; a reauth or grandfathered reconnect must never toast "consent recorded".
- i18n keys only; `DialogDescription` kept.
- No new `check:components` violations. `useConsentGatedConnect`'s body has about 8 lines of headroom, so move logic into `consentGatedConnectRunner.ts`.

**Never:**

- Main-process or IPC contract changes. Consent-gate policy changes.
- `useConsent` / `useIntegrationStatus` sequencing work (deferred).
- Recording a decline for a dialog the user never answered.
- Polling or timers to paper over races.
- Switching the shared `node_modules` native ABI to run e2e.

## I/O & Edge-Case Matrix

| Scenario                          | Input / State                                                               | Expected Output / Behavior                                               | Error Handling                                         |
| --------------------------------- | --------------------------------------------------------------------------- | ------------------------------------------------------------------------ | ------------------------------------------------------ |
| Settings reload after first load  | `loadSettings` re-runs; language changes                                    | Tabs, Integrations panel and any open dialog stay mounted                | Load error shows the existing message; no spinner swap |
| Fresh DB, immediate Gmail Connect | No consent, status still initializing                                       | Disclosure opens with manifest; Allow usable; stays open until answered  | `gmail:startOAuth` never called before Allow           |
| Pending dialog replaced           | `requestConnect(B)` while A's dialog is pending                             | B's dialog shows; A can be connected again; A's late grant can't close B | No decline recorded for A                              |
| OAuth completes before marker     | `*:oauth:completed` for attempt X lands before `markPendingConsentGrant(X)` | "Consent recorded" fires exactly once when the marker is installed       | Completions for other attempts never toast             |
| Dialog reopened                   | Row dialog closed then reopened                                             | Allow disabled until this open's manifest is ready                       | N/A                                                    |
| Empty manifest lists              | `accessedData` or `notAccessedData` is `[]`                                 | Treated as malformed; Allow stays disabled                               | Existing manifest error state                          |

</frozen-after-approval>

## Code Map

- `src/renderer/src/pages/settings/index.tsx:58-60` -- `if (isLoading) return <SettingsLoading/>` unmounts everything. Only show it before the first load completes.
- `src/renderer/src/hooks/app/useSettings.ts:172-196,343-345` -- `loadSettings` depends on `t`/`showMessage`, and the mount effect re-runs on their identity. Load once on mount, and read `t` through a ref.
- `src/renderer/src/hooks/privacy/useConsentGatedConnect.ts:125-146` -- `requestConnect` overwrites `pending` without releasing the displaced `connectInFlightRef` entry or bumping `decisionIdRef`. `handleAllow`'s stale-decision guard already relies on `decisionIdRef`.
- `src/renderer/src/hooks/privacy/pendingConsentGrant.ts` -- attempt-keyed markers (10 min TTL). `consumePendingOAuthConsentGrant` misses when the completion is first.
- `consentGatedConnectRunner.ts:65-80` -- `runGrantedConnect` installs the marker after `target.action` resolves. In Settings that action also awaits status reloads (`useIntegrationStatus.ts:288`, `IntegrationsPanel.tsx:95-97`).
- `useConsentRecordedToast.ts` -- consumes by attempt id. Shared by Gmail (`hooks/app/useGmailOAuthCompleted.ts`) and Outlook (`useOutlookOAuthCompleted.ts`).
- `src/renderer/src/components/settings/privacy/IntegrationConsentDialog.tsx:99-110` -- `manifestReadyFor` survives close. `IntegrationConsentRow.tsx:374` keeps the dialog mounted and toggles `open`; `IntegrationDataAccess.tsx:204-208` never reports `false` on unmount.
- `src/renderer/src/hooks/privacy/useIntegrationManifest.ts:51-54,151` -- `.every()` passes `[]`. Every real manifest in `src/services/kg/privacy/IntegrationManifest.ts` has both lists non-empty.
- `tests/e2e/settings/settings-integrations-panel.spec.ts` -- fresh-DB `@regression` spec that never clicks Connect. Mock and count `gmail:startOAuth` via `ipcMain.removeHandler/handle` after `kg.isServicesReady()` (pattern: `settings-integrations-calendar.spec.ts:17-42`); consent-click helper: `tests/e2e/workflows/onboarding-gmail-happy-path.spec.ts:37-48`. CI `e2e-shards` runs it on every PR.
- Unit tests (happy-dom; mock `ipc/clients` with `vi.hoisted`; deferred promises + `act`; `resetPendingConsentGrants()`): `tests/unit/hooks/{useSettings.test.ts,useGmailOAuthCompleted.test.ts,useOutlookOAuthCompleted.test.ts}`, `tests/unit/hooks/privacy/{useConsentGatedConnect,useIntegrationManifest}.test.tsx`, `tests/unit/components/settings/privacy/IntegrationConsentDialog.test.tsx`.

## Tasks & Acceptance

**Execution:**

- [x] `pages/settings/index.tsx`, `hooks/app/useSettings.ts` -- spinner only before the first load; load once on mount, with `t` read via a ref -- panel and dialogs survive reloads and language changes.
- [x] `useConsentGatedConnect.ts`, `consentGatedConnectRunner.ts` -- on replacement, release the displaced service's in-flight marker and invalidate its decision -- no stranded service; a late grant can't close the new dialog.
- [x] `pendingConsentGrant.ts`, `consentGatedConnectRunner.ts` -- buffer unmatched completions per attempt id (same TTL); installing a marker for an already-completed attempt confirms once -- an early completion is not lost.
- [x] `IntegrationConsentDialog.tsx`, `useIntegrationManifest.ts` -- reset readiness on close, keyed to the current open; reject empty lists -- Allow only on fresh, non-empty disclosure.
- [x] Unit tests in the Code Map, plus a new `tests/unit/pages/settings/SettingsPage.test.tsx` -- at least one test per I/O Matrix row, using deferred promises for orderings; the page test proves an open consent dialog survives a reload and a language change.
- [x] `tests/e2e/settings/settings-integrations-panel.spec.ts` -- fresh-DB case: immediate Gmail Connect → disclosure and manifest visible → Allow enabled → still open after 3 s → Cancel → closed; `gmail:startOAuth` call count 0.

**Acceptance Criteria:**

- Given the Settings page has loaded, when settings reload or the language changes, then the Integrations panel is not unmounted and an open consent or detail dialog keeps its state.
- Given each I/O Matrix interleaving pinned by a unit test, when its fix is reverted, then that test fails.

## Implementation Notes

- **Spinner gate lives in the page.** `useSettingsLogic` is baselined at 161 lines in `.component-size-baseline.json`, so the page computes first-load completion itself (`useFirstLoadComplete`, render-phase state adjustment) rather than threading a new `hasLoaded` field through `useSettingsLogic`. `useSettings.isLoading` keeps its meaning (true during any load).
- **Gate bookkeeping moved to the runner.** `decisionIdRef` / `allowInFlightRef` / `connectInFlightRef` became one `ConnectGateState` object (`createConnectGateState`, `replacePendingConnect`, `releasePendingConnect`, `claimAllowDecision`, `isAllowInFlight`). The hook body went from 92 to 88 measured lines. The Allow-in-flight guard is now scoped to the decision id, so a displaced dialog's in-flight grant neither locks the replacing dialog (`isGranting` is reset on replacement) nor closes it. A failed grant whose decision is still current clears `allowInFlight`, so Allow can be retried and Cancel still works. A successful Allow clears `gate.pending`, so a later replacement never releases a granted connect that is still running. Each of these has a test that fails when the line is deleted.
- **Early completion.** `consumePendingOAuthConsentGrant` remembers a miss only when no marker exists for that attempt id (a marker for a different type is left alone). `markPendingConsentGrant` now returns `true` when the attempt already completed. It still installs the marker, so the runner confirms through the same attempt-keyed `confirmConsentRecorded(type, id)` path, which consumes the marker exactly once.
- **Dialog readiness.** `useOpenScopedManifestReadiness` assigns each open an id and clears readiness in render on every open/close transition. Review dropped three redundant guards: a stale-report guard, `key={openId}` on `IntegrationDataAccess`, and `key: serviceId` on the gate's dialog element. Radix unmounts `DialogContent` on close, and readiness already matches on `integrationType`; the suite stays green without them. `IntegrationDataAccess` itself is unchanged. Because the shared guard now rejects empty lists, `IntegrationDetailDialog`'s `length > 0` checks were dead, so both of its manifest sections render unconditionally inside the existing manifest branch.
- **Revert checks.** Each new unit test was run against the `HEAD` version of its fix's file and failed: useSettings (3 loads vs 1), page (spinner during reload), gate replacement (3 tests), early-completion buffer (gate + Gmail + Outlook tests), dialog reopen (Allow rendered enabled for one frame), and empty manifest lists (2 tests).
- **E2E ran locally** without an ABI switch, because the shared `node_modules` natives were already on the Electron ABI (`arm64--146`). Steps: `npx electron-vite build` into the worktree's git-ignored `dist-electron`, then `npx playwright test --project=electron` on the three specs: 9/9 passed. The new e2e pins the running-app path. It includes a positive control: after Cancel, a second Connect followed by Allow drives the stubbed `gmail:startOAuth` counter to 1, which proves the stub is the live handler. It was not shown to fail on the current baseline, since `6dfd99232` already removed the spurious `t` changes that triggered the reload.

## Spec Change Log

## Review Triage Log

Pass 1 (2026-10-09): blind-hunter (B), edge-case-hunter (E), verification-gap (VG).

| #   | Finding                                                                                                                                                                            | Verdict     | Evidence                                                                                                                                                                                                                                                                                                  | Route      |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- |
| VG1 | After a failed grant, the `gate.allowInFlight = null` unlock is conditional and untested; deleting it traps the user in the modal (Allow, Cancel and Escape all no-op)             | medium      | Pre-verified. B1 reproduced it: deleting the line kept all 85 gate and dialog tests green. The old code cleared it unconditionally.                                                                                                                                                                       | patch (G1) |
| B1  | Same as VG1                                                                                                                                                                        | medium      | Same root cause and mutation evidence.                                                                                                                                                                                                                                                                    | patch (G1) |
| VG2 | `gate.pending = null` after a successful Allow is untested; without it a later unconsented Connect releases a running granted connect's guard, and a second `startOAuth` can start | medium      | Pre-verified by reading all 30 gate cases; no test holds a granted connect open across another dialog.                                                                                                                                                                                                    | patch (G2) |
| E4  | e2e `startOAuth === 0` has no positive control, so a stub that never took effect passes vacuously                                                                                  | medium      | `settings-integrations-panel.spec.ts`: only the Cancel path runs, and nothing proves the counter can reach 1.                                                                                                                                                                                             | patch (G3) |
| B9  | e2e can't fail on the current code and has no positive control                                                                                                                     | medium      | Positive-control half: same as E4. Revert half: see E5.                                                                                                                                                                                                                                                   | patch (G3) |
| B2  | Three guards can be deleted with tests green: `key={manifest.openId}`, the stale-report guard in `useOpenScopedManifestReadiness`, and `key: pending.serviceId`                    | low         | Real. Radix unmounts `DialogContent` on close and readiness already matches on `integrationType`, so the stale guard is unreachable and both keys are redundant. The fix is a direct deletion.                                                                                                            | patch (G4) |
| B14 | The stricter shared guard leaves `manifest.accessedData.length > 0` / `notAccessedData.length > 0` always true in `IntegrationDetailDialog.tsx:329,351`                            | low         | Verified. The guard now rejects empty lists before render. The fix is a direct deletion.                                                                                                                                                                                                                  | patch (G5) |
| B8  | `consoleMonitor`/`logCapture` requested only by `afterEach` are created after the test body, so the new block's console/log checks see nothing                                     | maybe-false | The same `afterEach` pattern is in 48 e2e specs, including this file's existing block, so it isn't caused by this change. I didn't check Playwright's lazy hook-fixture timing myself. To settle: a probe spec that `console.error`s in the test body and checks `afterEach` catches it. If true, medium. | defer (D1) |
| B3  | `loadGmailStatus` (`useIntegrationStatus.ts:181`, deps `[toast, t]`) re-keys `loadAllStatuses`, so a language change re-runs every status load and may re-toast "session expired"  | low         | Verified: deps `[toast, t]`, and `useSettingsLogic.ts:357-359` re-runs on identity. Pre-existing, and it unmounts nothing (no loading flag).                                                                                                                                                              | defer (D2) |
| B5  | The matrix says a load error "shows the existing message", but `saveMessage` is rendered nowhere                                                                                   | low         | Verified: only `useSettingsLogic.ts:272` types it, and no component reads it. Pre-existing; the old spinner swap didn't show it either.                                                                                                                                                                   | defer (D3) |
| E1  | A click on the displaced dialog before the replacement render commits closes B and strands it                                                                                      | low         | Displacing a dialog that is already visible needs a second `requestConnect` while a modal is open, which no UI path issues (a modal blocks clicks; a second click during the read makes A stale before it shows). It also needs sub-frame timing. The fix adds a guard. Rejected.                         | reject     |
| B6  | Same as E1 for `handleAllow`/`handleCancel` closures                                                                                                                               | low         | Same unreachability; the fix adds a guard. Rejected.                                                                                                                                                                                                                                                      | reject     |
| E2  | A displaced dialog's late grant is saved with no connect or notice; the next Connect skips disclosure                                                                              | low         | The user did click Allow, so recording the grant is truthful and later skipping disclosure is correct. Replacing a visible dialog is unreachable (E1). Rejected.                                                                                                                                          | reject     |
| B7  | Same as E2                                                                                                                                                                         | low         | Same as E2. Rejected.                                                                                                                                                                                                                                                                                     | reject     |
| E3  | The shared guard fails the whole `useIntegrationManifests` list when one manifest has an empty list                                                                                | low         | Unreachable: `tests/unit/services/kg/IntegrationManifest.test.ts` requires non-empty lists, and all five manifests comply. A per-item filter adds complexity. Rejected.                                                                                                                                   | reject     |
| E5  | Reverting the remount fix leaves the e2e green (it never triggers a reload or language change)                                                                                     | low         | True, but the unit page and `useSettings` tests pin the remount (revert-checked). The e2e can't reach the language switch behind a modal without new test hooks. Rejected.                                                                                                                                | reject     |
| B4  | No test for the detail dialog surviving a reload                                                                                                                                   | low         | `SettingsPage.test.tsx` proves the tabs subtree never remounts (`dialogMounts` stays 1). Panel-local detail-dialog state lives in that subtree. A dedicated test needs full `IntegrationsPanel` scaffolding. Rejected.                                                                                    | reject     |
| B10 | `waitForServicesReady` copied into a fourth spec                                                                                                                                   | low         | Developer-only; extracting a shared helper refactors four specs. Rejected.                                                                                                                                                                                                                                | reject     |
| B11 | New deferred-work entry lacks DW fields and `status`                                                                                                                               | false       | It uses the workflow-mandated `source_spec/summary/evidence` format, like the preceding tail entries; DW migration is `bmad-loop-sweep --migrate`'s job. The `loadAllStatuses` half is D2.                                                                                                                | reject     |
| B12 | Type-only `consumePendingConsentGrant` is still exported with no production caller, contradicting the new doc                                                                      | low         | Verified: only two test files call it. Pre-existing export; removing it means rewriting test probes. Rejected.                                                                                                                                                                                            | reject     |
| B13 | `consumePendingOAuthConsentGrant` records an early completion on every miss, whoever calls it                                                                                      | false       | In production the only miss callers are the `*:oauth:completed` subscribers via `useConsentRecordedToast`; the gate calls it only after `markPendingConsentGrant` returned true (a hit). Test probes are reset between cases.                                                                             | reject     |

## Design Notes

**Replacement:** a replaced dialog was never answered, so there's no decline audit; its service is released.

**Early completion:** buffered entries match only their exact attempt id; never infer a grant from the integration type. A buffered reauth has no marker, so it expires silently. A sketch of the shape:

```ts
// consume miss → remember; mark → report an already-completed attempt
consumePendingOAuthConsentGrant(type, id); // false + buffer {id → type}
markPendingConsentGrant(type, id); // true if buffered → caller confirms once
```

**Root cause:** of the retro's three hypotheses, remount through `SettingsLoading` is confirmed (`6dfd99232` reproduced 4/4 dialog e2e failures on dev). Radix closing itself is ruled out: `onOpenChange(false)` fires only on Escape or a pointer-down outside.

## Verification

**Commands:**

- `npx vitest run tests/unit/hooks tests/unit/components/settings tests/unit/pages` -- expected: all pass
- `npm run typecheck && npm run lint && npm run check:components` -- expected: clean, no new size violations
- `npx playwright test --project=electron tests/e2e/settings/settings-integrations-panel.spec.ts tests/e2e/settings/settings-integrations-calendar.spec.ts tests/e2e/settings/settings-integrations-apple-contacts.spec.ts` -- expected: pass. Run it only through a per-worktree Electron-ABI overlay (never switch the shared tree); otherwise CI `e2e-shards` is the check.
