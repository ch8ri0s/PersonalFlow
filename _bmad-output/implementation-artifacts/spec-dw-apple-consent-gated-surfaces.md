---
title: 'Apple consent-gated surfaces: gate requestPermission + viewContacts + change watch, consent-routed Grant Access, translated refusals (DW-204, DW-208, DW-209)'
type: 'bugfix'
created: '2026-10-15'
status: 'done'
baseline_revision: '85ab0a79814bc0cdc47a8dc0eaca9fa23f11aeb2'
review_loop_iteration: 0
followup_review_recommended: false
context: []
warnings: ['multiple-goals', 'oversized']
deferred:
  - summary: >-
      Once started, the Apple change-history watch keeps running for the rest of the session after mac_contacts consent is withdrawn.
    evidence: |-
      index.ts startChangeWatch gates only the START. After kg:privacy:revokeConsent, the helper's CNContactStoreDidChange observer stays alive. Every address-book edit pings, which triggers a gated engine run that refuses and logs. No contact data enters the KG, but a native observer on the address book outlives the consent. This is pre-existing: before this change the watch ran regardless of consent. AppleChangeHistoryBridge.disable() cannot be reused because it calls removeAllListeners('changed') and would strip the plugin's wake-up listener. A stop that keeps the listeners needs a new bridge method around the private 'unwatchChanges' RPC, plus a restart once consent returns.
    location: >-
      src/plugins/apple-contacts/index.ts:493
    severity: medium
  - summary: >-
      useAppleSync.retryFailed ignores the macContacts:retryFailedWriteBacks result, so a consent refusal (or 'Write-back is not enabled') shows the retry-success toast.
    evidence: |-
      useAppleSync.ts retryFailed awaits appleSyncClient.retryFailedWriteBacks(), then always runs loadWriteBackStatus() and toast.success(writeBack.retrySuccess). The handler (macContactHandlers.ts retryFailedWriteBacks) returns processWriteBackQueue(), which refuses with consentRefusal(decision) when mac_contacts consent is refused. This is pre-existing and was not among DW-204's listed sites. A fix must check result.success, route the failure through appleSyncErrorMessage with a writeBack.retryError fallback, and keep the hook function within its 448-line baseline.
    location: >-
      src/renderer/src/components/settings/panels/hooks/useAppleSync.ts:459
    severity: medium
  - summary: >-
      A mid-session grant of mac_contacts consent or TCC permission starts neither the live change-history watch nor the auto-sync scheduler until the next engine run or an app restart.
    evidence: |-
      The DW-208 retry runs only inside runEngineOnce, after a consented, non-aborted pass, as the intent prescribes. Engine runs come only from scheduler ticks, from watch pings (which never happen while the watch is off), and from the write-back tap. AppleContactsAutoSyncScheduler.start() refuses when TCC is not authorized at load, and Grant Access (macContacts:requestPermission) does not restart it. A first-time connect therefore stays poll-less and watch-less until restart. That scheduler half is pre-existing. When the scheduler is running, the watch starts on the next consented tick.
    location: >-
      src/plugins/apple-contacts/index.ts:469
    severity: low
---

<intent-contract>

## Intent

**Problem:** Three Apple Contacts surfaces still reach the native bridge without the Story 62.4 `mac_contacts` consent gate. The first is `macContacts:requestPermission`, which calls `bridge.enable()`. The second is the dev-only `macContacts:viewContacts`, which calls `bridge.list()`. The third is the plugin's change-history watch, which runs `authorize` + `watchChanges` on every `onLoad`. The panel's Grant Access button also skips the consent disclosure. Finally, `useAppleSync` shows the backend's English refusal text (which names `mac_contacts`) where it should show translated copy.

**Approach:** Gate both handlers in the main process at call time. They reuse `checkMacContactsConsent()` + `consentRefusal()`, so they return `CONSENT_REQUIRED` / `CONSENT_UNAVAILABLE`. The change watch starts only when consent allows it. Because plugins receive no consent events, a refused watch is retried after a consented engine run. Grant Access goes through `useConsentGatedConnect`, the same way the Integrations card does. The hook maps the refusal `code` to the existing i18n keys `settings.integrations.consentRequiredMessage` / `consentUnavailableMessage`, using helpers that live outside the size-capped hook.

## Boundaries & Constraints

**Always:** The gate is read in the main process at call time and never memoised. Every refusal is built by `consentRefusal(decision)` from `AppleContactsWriteBack.ts`, which is the single refusal identity. Consent is checked before any bridge-reaching call. In the watch path it is checked before `getPermissionStatus`. A refused or failed watch start never fails `onLoad` or an engine run, and stays retryable. Every non-consent failure in `useAppleSync` keeps its current text, `result.error || t(<fallback>)`. The `useAppleSync` function must not grow past its baseline of 460 code lines, and `useAppleSync.ts` must stay ≤ 500 code lines (`npm run check:components`). `AppleContactsSyncService.ts` must not be edited, because it is at 497/500 code lines.

**Never:** Do not edit the deferred-work ledger, `appleConsentGate.ts`, `consentInterlock.ts`, or `AppleContactsSyncService.ts`/`StatusOperations.ts`. Add no new i18n keys. Do not stop or `disable()` the watch on a refusal: `AppleChangeHistoryBridge.disable()` calls `removeAllListeners('changed')`, which would strip the plugin's wake-up listener. Leave `retryFailed`'s ignored result and the Integrations card's connect error path (`useIntegrationStatus.connectIntegration`) unchanged; both are out of scope. Do not regenerate the whole component-size baseline.

## I/O & Edge-Case Matrix

| Scenario                      | Input / State                                                                                                                                            | Expected Output / Behavior                                                                                                                            | Error Handling               |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------- |
| requestPermission allowed     | gate `allow`                                                                                                                                             | `appleSyncService.requestPermission()` called; result returned verbatim                                                                               | none                         |
| requestPermission refused     | gate `CONSENT_REQUIRED` / `CONSENT_UNAVAILABLE`                                                                                                          | `consentRefusal(decision)` returned (`success:false`, matching `error`, `code`); `requestPermission` NOT called                                       | no throw                     |
| viewContacts dev, refused     | `NODE_ENV=development`, gate refuses                                                                                                                     | refusal returned; `getMacContactsBridge`/`list` NOT called                                                                                            | no throw                     |
| viewContacts dev, allowed     | dev, `allow`                                                                                                                                             | `{success:true, data:{contacts,count}}` as today                                                                                                      | existing                     |
| viewContacts non-dev          | `NODE_ENV!=development`                                                                                                                                  | existing dev-only error; no consent read                                                                                                              | existing                     |
| Watch at onLoad, refused      | TCC authorized, gate refuses                                                                                                                             | `bridge.enable` and `getPermissionStatus` NOT called; info log carries `{ code }`; `onLoad` resolves                                                  | logged                       |
| Watch at onLoad, allowed      | `allow` + `authorized`                                                                                                                                   | `bridge.enable` called once                                                                                                                           | existing                     |
| Watch lazy retry              | refused at onLoad, later engine run allowed + `authorized`                                                                                               | that run enables the watch once; later runs never call `enable` again                                                                                 | none                         |
| Refused engine run            | gate refuses                                                                                                                                             | run returns `{success:false}` before any watch retry                                                                                                  | existing log                 |
| Grant Access, consent granted | `kg:privacy:hasConsent` → `true`                                                                                                                         | `macContacts:requestPermission` invoked, no dialog                                                                                                    | none                         |
| Grant Access, no consent      | `hasConsent` → `false`                                                                                                                                   | disclosure dialog; IPC not invoked. Allow → `grantConsent(mac_contacts)` then IPC; Cancel → `declineConsent`, no IPC                                  | per `useConsentGatedConnect` |
| Hook refusal                  | any of loadStatus / requestPermission / importContacts / syncAll / processQueue / retryQuarantined result with `code: CONSENT_REQUIRED` (`_UNAVAILABLE`) | `error` and any toast description = `t('settings.integrations.consentRequiredMessage')` (`consentUnavailableMessage`); raw `result.error` never shown | none                         |
| Hook non-consent failure      | no `code` / other code                                                                                                                                   | unchanged `result.error \|\| t(fallback)`                                                                                                             | none                         |

</intent-contract>

## Code Map

- `src/plugins/apple-contacts/handlers/macContactHandlers.ts:81-118` (viewContacts) and `:141-164` (requestPermission) -- add the gate. Pattern to mirror: `AppleContactsConnector.ts:98-104` (`checkMacContactsConsent()` → `consentRefusal(decision)`, imported from `../services/AppleContactsWriteBack`). The handler file is in the relaxed 600-line ESLint bucket (386 now).
- `src/plugins/apple-contacts/services/AppleContactsSyncService.ts:627` -- `checkMacContactsConsent()` is public. Reuse it; read-only.
- `src/plugins/apple-contacts/index.ts:487-507` -- `enableChangeWatchIfPermitted`. Callers: `onLoad` at `:236-238` and `runEngineOnce` at `:416-478` (its consent check is at `:431-437`; add the retry after the broadcast block `:447-456`, before the drain). Null-outs live in `rollbackLoad` `:292-306` and `onUnload` `:356-368`. 368/500 code lines.
- `src/plugins/apple-contacts/native/AppleChangeHistoryBridge.ts:238-267` -- `enable()` is not idempotent, and `disable()` strips listeners. Read-only evidence.
- `src/renderer/src/components/settings/panels/AppleContactsSyncPanel.tsx:19-54,109-114` -- call the hook unconditionally before the early returns. Grant Access `onClick` → `requestConnect('macContacts', requestPermission)`; render `{consentDialog}` in the main tree. Usage example: `IntegrationsPanel.tsx:39,144-145`.
- `src/renderer/src/hooks/privacy/useConsentGatedConnect.ts` -- `requestConnect(serviceId, action)` + `consentDialog`. Read-only.
- `src/renderer/src/components/settings/panels/hooks/useAppleSync.ts` -- refusal sites: `:108-110`, `:233-236`, `:316-318`, `:358-360`, `:444-451`, `:490-494`. Currently 496 code lines; the function is at baseline 460.
- `src/renderer/src/utils/consentBlocked.ts` -- sibling of the new helper. It already imports `CONSENT_*_CODE` from `../../../services/kg/privacy/consentInterlock`.
- `src/renderer/src/components/settings/panels/hooks/useAppleSync.types.ts:69` -- `TranslateFunction`. Siblings `useAppleSync.settings.ts`/`.types.ts` set the split-out pattern.
- `.component-size-baseline.json:95-100` -- the `useAppleSync` entry (460).
- i18n keys (en+fr, all present): `settings.integrations.consentRequiredMessage`, `.consentUnavailableMessage`, and `settings.integrations.macContacts.{statusError,permissionFailed,importFailed,writeBack.syncError,syncHealth.retryQuarantinedError}`.
- Tests:
  - `tests/unit/handlers/macContactHandlers.test.ts:23-46` -- the mock service lacks `checkMacContactsConsent`, so add it (default `'allow'`).
  - `tests/unit/plugins/apple-contacts/AppleContactsPlugin.test.ts` -- watch tests `:719-763` need `checkMacContactsConsent` on their `syncServiceImpl`. The engine-gate test `:603-636` asserts a call count of exactly 1 and filters `logger.info`, so `mockClear()` both spies after load.
  - `tests/unit/components/settings/panels/AppleContactsSyncPanel.test.tsx:78-124` -- the default `invoke` response makes `hasConsent` falsy. Mock `'kg:privacy:hasConsent'`, and mock the dialog the way `tests/unit/components/settings/IntegrationsPanel.test.tsx:63-81,1076-1150` does.
  - `tests/unit/components/settings/panels/hooks/useAppleSync.test.ts` -- hoist the `useToast` mock so toast calls are assertable, and add `retryQuarantined` to the client mock.

## Tasks & Acceptance

**Execution:**

- `src/plugins/apple-contacts/handlers/macContactHandlers.ts` -- add a file-local helper that returns `consentRefusal(decision)` or `null`. Call it in `requestPermission` after `assertService` and before the service call, and in `viewContacts` after the dev-mode check and before `getMacContactsBridge()`. -- DW-209 + DW-208's sibling surface.
- `src/plugins/apple-contacts/index.ts` -- put the consent check first in the watch start, de-duplicate concurrent starts, retry after a consented engine run, and reset on unload/rollback (see Design Notes). Update the JSDoc and the onLoad comment. -- DW-208.
- `src/renderer/src/utils/consentRefusalMessage.ts` (new) -- `consentRefusalMessage(code, t): string | null` maps the two codes to the two keys, using the imported `CONSENT_*_CODE` constants. -- DW-204, reusable.
- `src/renderer/src/components/settings/panels/hooks/useAppleSync.errors.ts` (new) -- `appleSyncErrorMessage(result, t, failure)`. `failure` is a string-literal union of the five fallback suffixes under `settings.integrations.macContacts.`. It returns `consentRefusalMessage(result.code, t) ?? (result.error || t(<full key>))`. -- keeps the frozen hook small.
- `src/renderer/src/components/settings/panels/hooks/useAppleSync.ts` -- replace the six `result.error || t(...)` expressions with `appleSyncErrorMessage(...)`. The toast description reuses the same `message`. -- DW-204.
- `src/renderer/src/components/settings/panels/AppleContactsSyncPanel.tsx` -- route Grant Access through `useConsentGatedConnect` and render its dialog. -- DW-209 decision.
- `.component-size-baseline.json` -- hand-tighten only the `useAppleSync` entry to the new measured size. -- the ratchet may only shrink.
- Tests -- update the files listed in the Code Map and add every matrix row. Also add `tests/unit/utils/consentRefusalMessage.test.ts` (both codes, unknown, `undefined`).

**Acceptance Criteria:**

- Given the change, when `npm run check:components` runs, then there are no violations, and the `useAppleSync` function measures ≤ 460 and equals its baseline entry.
- Given `useAppleSync.ts`, when it is grepped for `result.error ||` or `result.error,`, then no refusal site still uses the raw backend error directly.
- Given each new gate is disabled, when its test runs, then that test fails. This shows each gate is actually exercised.

## Spec Change Log

## Review Triage Log

### 2026-10-15 — Review pass

- verdicts: 32 findings — high 0, medium 5, low 25, false 2, maybe-false 0
- findings:
  - `[low]` `[reject]` Blind Hunter: `consentRequiredMessage` says "withdrawn" to users who never consented (sealed store, absent or declined record). — Rejected: the intent mandates these two existing keys. The path is uncommon (a sealed store with no consent while TCC is authorized). Telling absence apart from withdrawal needs a new key plus branching.
  - `[low]` `[defer]` Blind Hunter: no normal grant flow triggers the lazy watch retry, and it is skipped on abort or a throwing run. — Deferred (3rd `deferred` item). The intent prescribes "retried lazily after a consented engine run", and the poll remains the fallback. A scheduler that never starts after a mid-session TCC grant is pre-existing.
  - `[medium]` `[defer]` Blind Hunter: a started watch survives consent revocation. — Deferred (1st item). This is pre-existing (the watch always ran regardless of consent), and the intent covers start-gating only. A stop that keeps the listeners needs a new bridge API, because `disable()` strips `changed` listeners.
  - `[low]` `[reject]` Blind Hunter: a memoised `true` means a crashed helper's watch is never restored. — Rejected: helper crashes are rare. This is pre-existing (there was never a restart), and the fix needs a new `isWatching` surface on the bridge.
  - `[low]` `[reject]` Blind Hunter: an unload during an in-flight start can orphan a helper via `enable()` on a discarded bridge. — Rejected: the window is the length of one consent read plus one status RPC. An in-flight engine run's `getChanges` already has the same exposure (pre-existing). The fix adds generation guards.
  - `[low]` `[reject]` Blind Hunter: failed starts retry every run with no backoff, causing log spam and a double consent read. — Rejected: retries are bounded by the poll interval (5–30 min) and the tap, the logs are info-level, and the extra read is negligible. A backoff adds state.
  - `[low]` `[reject]` Blind Hunter: the gate boundary around `getPermissionStatus` is inconsistent, because the IPC `getPermissionStatus` and `scheduler.isAuthorized` are ungated. — Rejected: those are status-only reads, deliberately reachable under Story 62.4 FR7 and outside the intent's named surfaces. The watch path checks consent first, as specified.
  - `[low]` `[reject]` Blind Hunter: the Apple panel offers no in-panel way to recover consent after a refusal. — Rejected: this is a pre-existing panel UX gap, and Manage consent exists on the Integrations card. The fix adds new UI and routing.
  - `[low]` `[reject]` Blind Hunter: the welcome modal swallows import consent refusals. — Rejected: the modal follows a consented connect, so a refusal there needs a revoke race. Pre-existing; the fix adds modal error state.
  - `[low]` `[patch]` Blind Hunter: "a refused engine run returns before retrying the watch" cannot catch the retry moving above the gate. — Patched: after load the test clears `checkMacContactsConsent` and asserts it ran exactly once for the refused run.
  - `[low]` `[reject]` Blind Hunter: `IntegrationCard` keeps its own code→key ternary, duplicating the mapping. — Rejected: its input differs (`consentBlockReason`, not a result `code`), it uses a namespaced `tSettings`, and key drift is caught by `validate:i18n`. The fix touches an out-of-scope component.
  - `[low]` `[patch]` Blind Hunter: refusals from the handler gate are not logged. — Patched: `macContactsConsentRefusal` takes the channel and logs `"<channel> refused: mac_contacts consent refused"` with `{ code }` at info. The refusal tests assert the log.
  - `[low]` `[reject]` Edge Case Hunter: unload mid-start leaves an orphaned helper. — Same root cause as the Blind Hunter orphan finding; rejected for the same reason.
  - `[low]` `[reject]` Edge Case Hunter: a helper exit after a successful start never restarts the watch. — Same as the memoised-success finding; rejected.
  - `[medium]` `[defer]` Edge Case Hunter: the watch keeps observing after consent withdrawal. — Grouped with the revocation entry (1st `deferred` item).
  - `[low]` `[defer]` Edge Case Hunter: a mid-session consent grant with the poll off leaves the watch off until restart. — Grouped with the lazy-retry entry (3rd `deferred` item).
  - `[low]` `[reject]` Edge Case Hunter: persistent start failures repeat RPCs and can add up to 60 s before the drain. — Grouped with no-backoff; rejected. A hung helper would already fail the same run's `getChanges`, which throws before the retry.
  - `[low]` `[reject]` Edge Case Hunter: the Integrations card's `connectIntegration` toast shows the backend English for a refusal from the newly gated `requestPermission`. — Rejected: it is reachable only through an unreadable settings store or a revoke race after the card's own fresh `hasConsent` disclosure. The fix changes a cross-integration toast contract that `useIntegrationStatus.test.ts:700-721` pins (Outlook raw passthrough).
  - `[medium]` `[defer]` Edge Case Hunter: `retryFailed` ignores its result, so a consent refusal shows the success toast. — Deferred (2nd item). Pre-existing, and not among DW-204's listed sites.
  - `[low]` `[reject]` Edge Case Hunter: `consentRequiredMessage` asserts withdrawal for an absent or declined record. — Grouped with the copy finding; rejected.
  - `[low]` `[reject]` Edge Case Hunter: `scheduler.start` calls `getPermissionStatus` before consent, so "never asks TCC" holds only under mocks. — Grouped with the gate-boundary finding; rejected (status reads are deliberately reachable, and the test name scopes the watch path).
  - `[low]` `[defer]` Edge Case Hunter: the retry runs only after a non-aborted, non-throwing pass. — Grouped with the lazy-retry entry (3rd item).
  - `[low]` `[patch]` Verification Gap: no test covers the retry for a watch refused at onLoad because TCC was not granted, so a `return true` mutation in the TCC branch survives. — Patched: added "a consented engine run enables a watch TCC refused at onLoad, exactly once".
  - `[low]` `[reject]` Verification Gap (other): raw English is reachable on the Integrations card toast. — Grouped with the `connectIntegration` finding; rejected.
  - `[low]` `[reject]` Intent Alignment: after Allow, the "consent recorded" toast fires even if `requestPermission` then fails, unlike the card. — Rejected: the toast's claim is true (the grant was written before the action). Matching the card's failure semantics means changing the frozen hook's no-throw contract.
  - `[medium]` `[defer]` Intent Alignment (R3): the watch continues after withdrawal. — Grouped with the revocation entry (1st item).
  - `[low]` `[patch]` Intent Alignment: translated refusals are asserted only at hook level; no rendered-panel assertion exists. — Patched: added a panel test where `macContacts:requestPermission` returns `CONSENT_REQUIRED`. It asserts the en copy is rendered and the raw backend text is not.
  - `[low]` `[reject]` Intent Alignment (R2): the `useIntegrationStatus.connectIntegration` toast is left raw. — Grouped with the `connectIntegration` finding; rejected.
  - `[medium]` `[defer]` Intent Alignment (R2): `retryFailed` shows success on a refusal. — Grouped with the `retryFailed` entry (2nd item).
  - `[false]` `[reject]` Intent Alignment: ledger line 394 (`handleSyncIntervalChange`) is untouched. — False: `macContacts:setSyncInterval` only writes a setting and has no consent gate, so no consent code can reach that site.
  - `[low]` `[reject]` Intent Alignment: the "withdrawn" copy is inaccurate for never-granted users. — Grouped with the copy finding; rejected.
  - `[false]` `[reject]` Intent Alignment: an unrelated union-type reformat in `useAppleSync.ts`. — False: the repo's installed Prettier rewrites the unmodified baseline file identically (verified by piping `HEAD` through Prettier), and lint-staged would apply it on commit.

## Design Notes

Watch start, with in-flight dedup and success memoised (`enable()` is not idempotent):

```ts
private _changeWatchStart: Promise<boolean> | null = null;
private async enableChangeWatchIfPermitted(): Promise<void> {
  const start = (this._changeWatchStart ??= this.startChangeWatch());
  if (!(await start) && this._changeWatchStart === start) this._changeWatchStart = null;
}
// startChangeWatch(): darwin/seam guards → consent (log { code }, false) → TCC → enable() → true; catch → false
```

The gate goes in the handler rather than in the service. `AppleContactsSyncService.requestPermission` has exactly two callers: this handler and `AppleContactsConnector.authenticate`, which already gates. That means both live paths are covered without touching the service file, which has no line budget left. It also keeps both asserts at the IPC surface.

## Verification

**Commands:**

- `npm run typecheck` -- expected: exit 0
- `npm run lint` -- expected: exit 0
- `npm run check:components` -- expected: no violations
- `npm run check:circular` -- expected: no new cycle
- `npx vitest run tests/unit/handlers/macContactHandlers.test.ts tests/unit/handlers/macContactHandlers.writeback.test.ts tests/unit/plugins/apple-contacts tests/unit/components/settings/panels tests/unit/components/settings/IntegrationsPanel.test.tsx tests/unit/utils/consentRefusalMessage.test.ts tests/unit/utils/consentBlocked.test.ts` -- expected: all pass

## Auto Run Result

Status: done

**Summary:** This closes DW-204, DW-208 and DW-209.

- **Handler gates.** `macContacts:requestPermission` and the dev-only `macContacts:viewContacts` now consult the `mac_contacts` consent gate in the main process at call time. They refuse with the shared `consentRefusal` (`CONSENT_REQUIRED` / `CONSENT_UNAVAILABLE`) before any bridge call, and each refusal is logged with its channel and code.
- **Change-history watch.** The plugin starts the watch only when consent allows it; consent is read before TCC. Concurrent starts share one in-flight attempt, and a successful start is kept. A refused or failed start is retried after the next consented engine run, and unload or rollback resets the state.
- **Grant Access.** The panel's Grant Access goes through `useConsentGatedConnect`, so the disclosure dialog comes first, matching the Integrations card.
- **Translated refusals.** `useAppleSync` turns consent refusal codes into the existing `settings.integrations.consentRequiredMessage` / `consentUnavailableMessage` copy at all six sites. The mapping uses two new helpers. The hook function shrank from 460 to 448 code lines, and the baseline was tightened to match.

**Files changed:**

- `src/plugins/apple-contacts/handlers/macContactHandlers.ts` — consent-gate helper with logging; gates `requestPermission` and `viewContacts`.
- `src/plugins/apple-contacts/index.ts` — consent-first `startChangeWatch`, de-duplicated `enableChangeWatchIfPermitted`, lazy retry in `runEngineOnce`, reset on unload/rollback.
- `src/renderer/src/utils/consentRefusalMessage.ts` (new) — maps a consent refusal code to its translated copy, or `null`.
- `src/renderer/src/components/settings/panels/hooks/useAppleSync.errors.ts` (new) — `appleSyncErrorMessage`: consent copy, else `result.error`, else the typed fallback key.
- `src/renderer/src/components/settings/panels/hooks/useAppleSync.ts` — six refusal sites route through the helper (one union reformat is Prettier-mandated).
- `src/renderer/src/components/settings/panels/AppleContactsSyncPanel.tsx` — Grant Access goes through `useConsentGatedConnect`, and the panel renders its dialog.
- `.component-size-baseline.json` — `useAppleSync` entry tightened from 460 to 448.
- Tests: `macContactHandlers.test.ts`, `AppleContactsPlugin.test.ts`, `AppleContactsSyncPanel.test.tsx`, `useAppleSync.test.ts`, new `consentRefusalMessage.test.ts`.

**Review:** 32 findings: 5 medium, 25 low, 2 false.

- **Patched (4, all low):** a tighter refused-run test; a test for the retry after TCC was refused at onLoad; a test of the translated refusal at the rendered panel surface; refusal logging in the handler gate.
- **Deferred (3 entries in `deferred`):** the watch survives consent withdrawal (medium); `retryFailed` ignores its result (medium); a mid-session grant does not start the watch or scheduler without an engine run (low).
- **Rejected:** 20 low and 2 false. Each reason is in the Review Triage Log. The notable ones:
  - the "withdrawn" copy, which the intent mandates;
  - the raw toast on the Integrations card connect path, which needs an unreadable store or a race, and whose fix would change a pinned cross-integration contract;
  - the in-flight unload orphan, which has a tiny window and the same pre-existing exposure.

**Follow-up review recommended:** false. This was a first pass, and it patched 0 high and 0 medium entries (4 low).

**Verification (after patches):**

- `npm run typecheck`: exit 0.
- `npm run lint`: exit 0.
- `npm run check:components`: no violations. `useAppleSync` is at 448, equal to its baseline, and the file is 485 of 500 lines.
- `npm run check:circular`: no cycles.
- Spec vitest set: 47 files and 780 tests passed.
- Prettier check: clean.
- Matrix audit: all 13 I/O rows are covered by tests that ran and passed.

**Residual risks:**

- A started watch keeps observing the address book after withdrawal until restart. It is deferred, and engine runs stay gated.
- `retryFailed` shows success on a refusal (deferred).
- The Integrations card connect toast can still show backend English after an unreadable-store refusal.
- `consentRequiredMessage` says "withdrawn" even for users who never consented.
- After Allow in the Apple panel, the "consent recorded" toast fires even if the TCC request then fails.
