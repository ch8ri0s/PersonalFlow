---
title: 'Apple Contacts ungated surfaces: gate connector auth + startup reconnect, remove dead ConflictDetectionService/syncToApple, consent-aware status cache (DW-162, DW-163)'
type: 'bugfix'
created: '2026-10-06'
status: 'done'
baseline_revision: '85caf04e958e5f4635c446869e64a32ba4d6ff2f'
review_loop_iteration: 0
followup_review_recommended: false
context: []
warnings: ['multiple-goals', 'oversized']
deferred:
  - summary: >-
      AppleContactsPlugin.enableChangeWatchIfPermitted starts the engine change-history watch (authorize + watchChanges) on every onLoad gated only on TCC permission, never on mac_contacts consent.
    evidence: |-
      index.ts:487-507 calls this._engineBridge.enable() (AppleChangeHistoryBridge.ts:238-242: authorize + watchChanges) after getPermissionStatus() === 'authorized'; no checkMacContactsConsent(). Pre-existing (not touched by this change); downstream engine runs are already gated, the watch subprocess itself is not. Sibling dev-only surface: macContacts:viewContacts (macContactHandlers.ts:99-106) calls bridge.list() ungated behind NODE_ENV=development. Not among DW-162's three named surfaces.
    location: >-
      src/plugins/apple-contacts/index.ts:487
    severity: medium
  - summary: >-
      macContacts:requestPermission IPC reaches StatusOperations.requestPermission -> bridge.enable() with no mac_contacts consent gate; only connector:authenticate is gated.
    evidence: |-
      macContactHandlers.ts:142-151 -> AppleContactsSyncService.requestPermission -> StatusOperations.ts:285-286 bridge.enable(). Pre-existing; deliberately left ungated because renderer callers (useAppleSync.ts:229 Grant Access, integrationStatusChannels.ts:140) would need CONSENT_REQUIRED surfacing (62.6) and a product decision on whether the panel's Grant Access must route through useConsentGatedConnect first.
    location: >-
      src/plugins/apple-contacts/handlers/macContactHandlers.ts:142
    severity: medium
---

<intent-contract>

## Intent

**Problem:** Some Apple Contacts surfaces still reach the real address book without the Story 62.4 `mac_contacts` consent gate. `connector:authenticate` calls `requestPermission`, which runs `bridge.enable()`. The startup auto-reconnect `enableBridgeWithRetry` runs `bridge.enable()` before any gate is checked. `ConflictDetectionService` has no live caller, but it can still read and write through the bridge. `syncToApple` has no callers, and despite its name it performs no Apple write. Separately, `getStatus` can replay a cached `sampleNames`/`contactCount` preview that was captured before consent was withdrawn.

**Approach:** Check `checkMacContactsConsent()` at call time on the connector authentication path and on the startup reconnect. Refusals keep the codes `CONSENT_REQUIRED` and `CONSENT_UNAVAILABLE`. Delete `ConflictDetectionService` and the `syncToApple` pair after a full caller sweep. Before `getStatus` returns a cached snapshot that holds address-book data, it re-checks consent. If consent is refused, it drops the cache and rebuilds the snapshot without the preview.

## Boundaries & Constraints

**Always:** The gate is checked in the main process at call time and is never memoised. Every refusal goes through the existing `consentRefusal(decision)` in `AppleContactsWriteBack.ts`, which keeps one refusal identity. A refused startup reconnect is non-fatal and logged, and initialization still completes. Every reference to a deleted symbol is removed in the same change: the plugin getter, the handler service map, `SERVICE_DISPLAY_NAMES`, the legacy `ServiceManager` slot, test mocks, and the eslint suppression entry.

**Never:** Do not gate `AppleContactsSyncService.requestPermission` or the `macContacts:requestPermission` IPC channel. That channel is the renderer's explicit TCC Grant-Access flow (`useAppleSync.ts:229`, `integrationStatusChannels.ts:140`), which the intent does not cover. Do not change `appleConsentGate.ts`, `consentInterlock.ts`, `validate`, `isAuthenticated` or `testConnection`. Make no renderer or i18n changes. Leave `formatConversion.convertToAppleContact` and `contactMethodSync.getContactMethods` exported. Do not edit the deferred-work ledger.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Auth allowed | consent granted | existing flow (getStatus → requestPermission) unchanged | none |
| Auth refused | revoked / sealed+absent | `{success:false, error: PRIVACY_CONSENT_REVOKED_ERROR, code:'CONSENT_REQUIRED'}`; neither `getStatus` nor `requestPermission` called | no throw |
| Auth unreadable | consent store fails | `code:'CONSENT_UNAVAILABLE'` + unavailable message; no bridge call | no throw |
| Startup reconnect allowed | flag set, consent granted | `bridge.enable()` called | existing retry |
| Startup reconnect refused | flag set, consent revoked or unreadable | `bridge.enable()` NOT called; `initialize()` resolves; status still paints `connected` | `logger.info`/`warn` with decision |
| Cache after revoke | preview cached while granted, then revoked | next `getStatus` has no `sampleNames`/`contactCount`, `connected` unchanged, no extra `bridge.list()` | cache dropped |
| Cache still granted | preview cached, consent granted | cached snapshot returned; `bridge.list()` not called again | none |

</intent-contract>

## Code Map

- `src/plugins/apple-contacts/connector/AppleContactsConnector.ts:93-133` -- `authenticate`: add the gate at the top, before `getStatus`/`requestPermission`. Import `consentRefusal` from `../services/AppleContactsWriteBack`.
- `src/electron/handlers/migrated/connectorHandlers.ts:134-150` -- passes the connector result through verbatim, so `code` survives. No edit.
- `src/plugins/apple-contacts/services/AppleContactsSyncService.ts` -- `enableBridgeWithRetry` `:173-205` (gate before the loop; return when refused). `getStatus` cache hit `:283-285`. `syncToApple` `:391-405` (delete). `importSyncDeps.getContactMethods` `:561-565` and `contactMethodSyncDeps` getter `:529-535` plus the `contactMethodSync` import `:59` become dead, so delete them. `checkMacContactsConsent` `:626` is reused.
- `src/plugins/apple-contacts/services/AppleContactsImportSync.ts:437-489` -- delete `syncToApple`. Delete the `getContactMethods` field from `ImportSyncDeps` (`:45-47`). Remove the `formatConversion` import if nothing else uses it.
- `src/plugins/apple-contacts/services/ConflictDetectionService.ts` -- delete the file. Its only callers are the composition sites below plus two unit tests.
- `src/plugins/apple-contacts/index.ts:19,55,94-96,147-150,304,368,531` -- remove the import, the field, the getter, the construction, the two null-outs and the adapter entry.
- `src/plugins/apple-contacts/handlers/handler-services.types.ts:20,28-29` and `macContactHandlers.ts:19` -- remove the field and the display name.
- `src/types/serviceManager.ts:71`, `src/core/composition/legacyBridge.ts:79` -- remove the dead null slot.
- `eslint-suppressions.json:139-143` -- remove the deleted file's entry.
- Tests: delete `tests/unit/services/ConflictDetectionService{,.audit}.test.ts`. Update `legacyBridge.test.ts` (`:48-49,118,257-259,395`), `ElectronAdapter.test.ts:33`, `AppleContactsPlugin.test.ts:63-64,257,452`, `macContactHandlers{,.writeback}.test.ts:34-39`, `AppleContactsImportSync.baseline.test.ts:165-215`, and `AppleContactsSyncService.consentGate.test.ts:322-353` (drop the `syncToApple` assertions only).
- `tests/unit/plugins/apple-contacts/services/AppleContactsSyncService.getStatus.consent.test.ts` -- this harness already mocks `bridge.enable`/`list` and the seal. Extend it with startup-reconnect and cache-revoke cases (make consent mutable).
- `tests/unit/services/integrations/AppleContactsSyncService.autoconnect.test.ts` -- its settings mock returns `data: connected` for EVERY key, so the seal reads `true`. With `neverGrantedConsent`, the new startup gate refuses and "should auto-enable" breaks. Switch the auto-enable cases to `grantedMacContactsConsent` (from `tests/helpers/consent-stub.ts`). Do not weaken the gate.
- `tests/unit/connectors/AppleContactsConnector.test.ts:155-233` -- add `checkMacContactsConsent` to the mock (default `'allow'`) and add refusal cases.
- Read-only evidence: `MacContactsBridge.getStatus()`/`list()` work without `enable()` (`MacContactsBridge.ts:278-300,368-372`). Skipping the startup enable therefore does not break a later re-grant in the same session.

## Tasks & Acceptance

**Execution:**
- `src/plugins/apple-contacts/connector/AppleContactsConnector.ts` -- gate `authenticate` -- closes the `connector:authenticate` → `bridge.enable` path.
- `src/plugins/apple-contacts/services/AppleContactsSyncService.ts` -- gate `enableBridgeWithRetry`, re-check consent on a cache hit with preview data, delete `syncToApple` and the dead deps/getter/import -- startup gate, revoke replay, DW-163.
- `src/plugins/apple-contacts/services/AppleContactsImportSync.ts` -- delete `syncToApple`, the `getContactMethods` dep and the orphaned import -- DW-163.
- `src/plugins/apple-contacts/services/ConflictDetectionService.ts` + `index.ts` + `handler-services.types.ts` + `macContactHandlers.ts` + `serviceManager.ts` + `legacyBridge.ts` + `eslint-suppressions.json` -- delete the service and every reference to it -- DW-162 (removal preferred).
- Tests listed in the Code Map -- delete or update the dead-symbol tests, and add the matrix cases to the connector and getStatus-consent suites.

**Acceptance Criteria:**
- Given the deletions, when `grep -rn "ConflictDetectionService\|conflictDetectionService\|syncToApple" src tests` runs, then it reports no live code references. Prose in the historical migration comment may remain.
- Given any refusal row in the matrix, when the test runs, then the mocked `bridge.enable` / `requestPermission` spy has zero calls.

## Design Notes

Cache re-check: on a hit, re-check only when `cachedStatus.contactCount !== undefined || cachedStatus.sampleNames !== undefined`. Those fields are the only address-book-derived data. A snapshot without a preview needs no gate, and skipping the check avoids two extra reads on most polls. If the decision is anything other than `'allow'`, set `cachedStatus = null` and fall through to `buildStatus`. `buildStatus` already omits the preview behind `mayReadAddressBook`.

No revoke event reaches plugins: `PluginContext` exposes only `consentService`. That is why the cache fix checks at call time, the same as every other Apple gate.

## Verification

**Commands:**
- `npm run typecheck` -- expected: exit 0
- `npm run lint` -- expected: exit 0 (no stale suppression for the deleted file)
- `npx vitest run tests/unit/connectors/AppleContactsConnector.test.ts tests/unit/plugins/apple-contacts tests/unit/services/integrations/AppleContactsSyncService.autoconnect.test.ts tests/unit/core/composition tests/unit/handlers/macContactHandlers.test.ts tests/unit/handlers/macContactHandlers.writeback.test.ts` -- expected: all pass
- `npm run check:circular` -- expected: no new cycle

## Auto Run Result

Status: done

**Summary:** Closed DW-162 and DW-163. `connector:authenticate`'s Apple path and the startup auto-reconnect now consult the `mac_contacts` consent gate at call time (refusals keep `CONSENT_REQUIRED` / `CONSENT_UNAVAILABLE`; the startup refusal is non-fatal and logged). The dead `ConflictDetectionService` (bridge read+write, no live caller) and the dead `syncToApple` pair were deleted after a full caller sweep. `getStatus` re-checks consent before replaying a cached snapshot that holds an address-book preview, so `sampleNames`/`contactCount` captured before withdrawal cannot be replayed.

**Files changed:**
- `src/plugins/apple-contacts/connector/AppleContactsConnector.ts` — consent gate at the top of `authenticate`.
- `src/plugins/apple-contacts/services/AppleContactsSyncService.ts` — gated `enableBridgeWithRetry`; consent-aware cache hit; removed `syncToApple`, dead deps/getter/import.
- `src/plugins/apple-contacts/services/AppleContactsImportSync.ts` — removed `syncToApple`, `getContactMethods` dep, orphaned import.
- `src/plugins/apple-contacts/services/ConflictDetectionService.ts` — deleted.
- `src/plugins/apple-contacts/index.ts`, `handlers/handler-services.types.ts`, `handlers/macContactHandlers.ts`, `src/types/serviceManager.ts`, `src/core/composition/legacyBridge.ts`, `eslint-suppressions.json` — removed every ConflictDetectionService reference.
- Tests: deleted the two ConflictDetectionService suites; updated legacyBridge, ElectronAdapter, plugin, handler, baseline and consentGate suites; added connector refusal, startup-gate and cache-revoke cases.

**Review:** 22 findings — 4 patched (1 medium, 3 low), 2 deferred root causes (7 medium rows: ungated change-history watch enable; ungated `macContacts:requestPermission`), 16 rejected (8 false, 5 low, plus duplicates) with reasons in the triage log.

**Follow-up review recommended:** false — first pass patched 0 high and 1 medium.

**Verification:** `npm run typecheck` exit 0; `npm run lint` exit 0; `npm run check:circular` no cycles; spec vitest set 35 files / 534 tests passed after patches. Implementer additionally confirmed 5 new tests fail with the startup and cache gates disabled.

**Residual risks:** the deferred change-watch and `macContacts:requestPermission` surfaces still reach the bridge without consent; after a same-session revoke→re-grant the status preview stays hidden until a cache invalidation; `convertToAppleContact` and `contactMethodSync.getContactMethods` remain exported with no production caller.
