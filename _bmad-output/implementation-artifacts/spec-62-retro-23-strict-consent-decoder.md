---
title: 'Fail closed on malformed consent and seal payloads through one strict decoder'
type: 'bugfix'
created: '2026-10-09'
status: 'done'
route: 'dispatch'
review_loop_iteration: 1
baseline_commit: 'b296b0a9966e1ed4c646f2de8eb753e1f3215298'
context: []
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Apple's `readConsentSeal` and the renderer's seal loader treat any successful non-`true` seal payload as "unsealed", which opens the compatibility allow branch. `ConsentService` maps a non-boolean stored `granted` to `false`, so on an unsealed store a corrupt row allows and on a sealed one it reads as "declined". `getAllConsents` silently drops an integration it cannot read. In every case the right reading is "unreadable" (Epic 62 retro finding 6, action item 23).

**Approach:** Put two pure decoders in `consentInterlock.ts`: a three-state seal decoder (the shipped Gmail rule) and a consent-record decoder that rejects a non-boolean `granted`. Route every seal and consent reader through them. The bulk list never drops or fails on one bad integration; it returns that integration flagged `unreadable`, so only that integration reads as `CONSENT_UNAVAILABLE`.

**Decisions (Olivier, 2026-10-09, review loopback 1):** Use a per-integration `unreadable` marker, not whole-list failure. A whole-list failure made Settings show every healthy integration as "Not granted" and hid its Revoke control. On an unreadable row, the Settings consent row offers BOTH Review-and-allow and Revoke; either action rewrites and heals the row.

## Boundaries & Constraints

**Always:** Seal: `success:true` + `true` → sealed; `success:true` + `null`/`false` → unsealed; anything else → unavailable. Malformed data never allows and never reads as declined (FR25). Healthy integrations render exactly as before and match their own gate. `classifyConsentAccess` and its four branches are unchanged. Gmail and Outlook gate messages are unchanged. `consentInterlock.ts` stays pure with zero imports. Every new user-facing string goes through i18n (en + fr).

**Never:** Do not change `writeGrant`'s grandfather branch. It must keep tolerating a corrupt row, or one bad row blocks the backfill seal for every integration. Do not touch the item-24 (sibling session) concerns: seal re-check in Apple, request sequencing in `useConsent`/`loadConsentSeal`, `useConsentGatedConnect`, `hasConsent`. Do not dedupe the Gmail gate onto `createActivationConsentGate` (retro finding 12, deferred). No migration; no repair of stored rows except through a user grant or revoke.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
| --- | --- | --- | --- |
| Seal malformed (Apple) | `{success:true, data:'true' / 1 / undefined / {}}` | `readConsentSeal` throws `ConsentSealUnreadableError`; gate → `CONSENT_UNAVAILABLE` | Fail closed |
| Seal malformed (renderer) | same payloads via `settingsClient.get` | `readFailed` → card `consentBlockReason: CONSENT_UNAVAILABLE` | Fail closed |
| Seal clean | `null` / `false` / `true` | unsealed / unsealed / sealed (unchanged) | N/A |
| Stored `granted` malformed | Consent row `granted: 'true' / 1 / null / absent`, or no `properties` | `getConsent` → `success:false`; Gmail, Apple, Outlook gates → `CONSENT_UNAVAILABLE` | Error names the integration and the defect |
| Gate fed a malformed record | `getConsent` → `{success:true, data:{}}` or `granted` non-boolean | `CONSENT_UNAVAILABLE` (Gmail, Outlook, Apple) | Fail closed |
| One integration unreadable (bulk) | `getAllConsents`; one `getConsent` fails (malformed row or failed query) | `success:true`, all 7 integrations returned; that one is `{granted:false, revoked_at:null, unreadable:true}`, the rest are unchanged | Logged warning naming the integration |
| Unreadable row, status card | renderer row `unreadable: true` | only that card shows `CONSENT_UNAVAILABLE`; other cards are unaffected | Fail closed |
| Unreadable row, Settings | `IntegrationConsentRow` for that integration | "Could not verify" badge and status, with both Revoke and Review-and-allow; other rows are unchanged | Translated text only |
| Repair | user grant or revoke on an unreadable row | `getConsent` readable again (granted, or revoked with a stamp) | N/A |
| Grandfather over corrupt row | backfill, existing row `granted: 'x'` | Unchanged: returns success; seal still written | N/A |
| Healthy store | boolean `granted` | Unchanged everywhere | N/A |

</frozen-after-approval>

## Code Map

- `.scratch/retro23-attempt1.diff` (git-ignored) -- reverted attempt 1 (`git apply` it to start). KEEP everything except the `getAllConsents` whole-list throw and its two tests (`ConsentService.test.ts` "fails the WHOLE list…" and `privacyHandlers.test.ts` "fails getConsents closed…"). Those become the per-row marker below.
- `src/services/kg/privacy/consentInterlock.ts` -- `decodeConsentSeal(result)` → `'sealed'|'unsealed'|'unavailable'`; `decodeConsentRecord(data)` → record or `null` (not an object, or `granted` not boolean). Gmail (`gmailConsentGate.ts`), `src/plugins/core/activationConsent.ts`, Apple (`appleConsentGate.ts` `readConsentSeal` / `evaluateMacContactsConsent`), `consent-backfill.ts` `isSealed`, and the renderer's `useIntegrationStatus.ts` `loadConsentSeal` (keep that diff to a few lines; item 24 reworks the callback) all decode through them. These are all in attempt 1.
- `src/services/kg/privacy/ConsentService.ts` -- `getConsent` (`:460-486`) throws when `decodeConsentRecord(existing.properties)` is null. The message must name the integration and say "not an object or granted is not a boolean". `getAllConsents` (`:490-510`) pushes an unreadable placeholder on a failed read (`integration_type`, `granted:false`, `scopes:[]`, `granted_at:null`, `revoked_at:null`, `source:'user_granted'`, `unreadable:true`) and logs a warning; it never drops a row and never fails the list. Add optional `unreadable?: boolean` to `IntegrationConsent` (`:173-181`). `writeGrant`/`writeRevoke` (`:252-380`) already overwrite `granted` with a boolean, so a user grant or revoke heals the row.
- `src/electron/handlers/migrated/privacyHandlers.ts:124-135` -- `kg:privacy:getConsents` returns `ServiceResult<unknown>` with no response schema, so the new field passes through; `privacyClient` camelCases payloads.
- `src/renderer/src/hooks/useConsent.ts:22-29` -- add `unreadable?: boolean` to the renderer `IntegrationConsent`. Leave the fetch logic alone (item 24).
- `src/renderer/src/utils/consentBlocked.ts` -- `consent?.unreadable === true` → `CONSENT_UNAVAILABLE`; a present row whose `granted` is not boolean is also unavailable (attempt 1).
- `src/renderer/src/components/settings/privacy/IntegrationConsentRow.tsx` (386 lines; the component function is under the 100-line function gate and not baselined) -- add `ConsentUiState` `'unavailable'` in `deriveState` (row `unreadable`, or non-boolean `granted`), `statusLabel`, `badgeLabelFor` (ShieldOff), and `ConsentActionButton`, which renders BOTH Revoke and Review-and-allow for it. Put the logic in these helpers, not the component body.
- `src/renderer/src/i18n/locales/en.json:1709-1728`, `fr.json` (same `integrationConsent` block) -- add `stateUnavailable` ("Could not verify") and `unavailable` (a status line saying consent could not be read and that allowing or revoking again repairs it).
- `_bmad-output/implementation-artifacts/deferred-work.md:643` -- the "bulk consent reads … partial success" bullet is resolved by the marker. Annotate it `RESOLVED by spec-62-retro-23-strict-consent-decoder.md`; do not delete it.
- Tests: attempt 1's suites, plus the cases under Tasks. `tests/unit/components/settings/privacy/IntegrationConsentRow.test.tsx` mocks `useConsent` through `fullHookReturn(...)` (`:130`). `tests/helpers/consent-stub.ts` `neverGrantedConsent` must return the synthesised absent record, not `data: undefined` (attempt 1 already does this).

## Tasks & Acceptance

**Execution:**

- [x] Apply `.scratch/retro23-attempt1.diff`, then drop its whole-list `getAllConsents` throw and the two whole-list tests.
- [x] `src/services/kg/privacy/ConsentService.ts` -- per-row `unreadable` placeholder in `getAllConsents`; `unreadable?` on `IntegrationConsent`; corrected `getConsent` error text.
- [x] `src/plugins/apple-contacts/services/appleConsentGate.ts` -- delete the dead `ConsentRecordLike` export (and the import only it used).
- [x] `src/renderer/src/hooks/useConsent.ts`, `src/renderer/src/utils/consentBlocked.ts` -- `unreadable` field and mapping to `CONSENT_UNAVAILABLE`.
- [x] `src/renderer/src/components/settings/privacy/IntegrationConsentRow.tsx`, `en.json`, `fr.json` -- `'unavailable'` state with both actions and the two new keys.
- [x] `deferred-work.md:643` -- annotate as resolved.
- [x] Tests:
  - `ConsentService.test.ts`: `getAllConsents` returns all rows, with the bad one flagged `unreadable`, for both a malformed row and a failed query.
  - `privacyHandlers.test.ts`: `getConsents` succeeds and carries the flag.
  - `useIntegrationStatus.test.ts`: only the unreadable card is unavailable; a healthy granted card is unchanged.
  - `consentBlocked.test.ts`: covers the `unreadable` mapping.
  - `IntegrationConsentRow.test.tsx`: an unreadable row shows the unavailable badge and both buttons, and a healthy sibling row still shows Granted with Revoke.
  - `gmailConsentGate.test.ts`: two-step seal read, unsealed first then a malformed re-check (`'true'` or `{success:false}`), gives `CONSENT_UNAVAILABLE`.
  - Repair: a stateful-fake or real-SQLite (`tests/integration/privacy`, `node-db`) test showing that grant and revoke over a corrupt row each make `getConsent` readable.

**Acceptance Criteria:**

- Given a sealed or unsealed store, when one Consent row has a non-boolean `granted`, then that integration's gate reports `CONSENT_UNAVAILABLE` and its card and Settings row read "could not verify". Every other integration's card, Settings row and controls are unchanged.
- Given a corrupt Consent row, when the startup backfill runs, then it still completes and writes the seal.
- Given an unreadable Settings row, when the user allows or revokes, then the next read returns a readable granted or revoked record.

## Implementation Notes

- Attempt 1 (reverted in review loopback 1). Its decoders, gate changes, strict `getConsent`, backfill `isSealed`, renderer seal and record handling, and tests passed 20 files and 476 tests, with typecheck clean. It changed three fixtures that modelled "absent" as `getConsent → data: undefined`, which the real service never returns: two Apple gate tests and `consent-stub.ts` `neverGrantedConsent`. Only its whole-list `getAllConsents` failure is superseded.
- Attempt 2 (2026-10-09). Attempt 1 was applied cleanly; then its whole-list throw and its two tests were removed.
  - **ConsentService:** a module helper `unreadableConsent()` builds the placeholder. `getAllConsents` logs a warning naming the integration and the underlying error, then `continue`s. The `getConsent` message is now "…unreadable: not an object or granted is not a boolean".
  - **Settings row:** `deriveState` now takes the whole row; `ConsentActionButton` renders both buttons for `'unavailable'`. The component body changed only at the `deriveState(consent)` call.
  - **Cleanup:** the dead `ConsentRecordLike` export and the import only it used are deleted. Ledger line 643 is annotated as resolved.
  - **New real-SQLite test:** `tests/integration/privacy/consent-unreadable-repair.test.ts` corrupts `granted` with raw SQL (string, number, removed). A user grant or revoke each heal the row and clear the list flag; the grandfather path does not.
- Verification (orchestrator re-run): the spec unit command passes 22 files and 547 tests; `--project node-db tests/integration/privacy` passes 3 files and 21 tests (no ABI switch); `typecheck`, `lint` and `check:components` are clean. Implementer mutation check: removing the `unreadable` mapping from `consentBlocked` and `deriveState` fails 5 tests.
- Review pass 2 patches (2026-10-09), applied by the same implementer:
  - **Copy:** reworded `integrationConsent.unavailable` and `integrations.consentUnavailableMessage` (en + fr) so neither claims a repair or tells the user to wait.
  - **Badge:** the `'unavailable'` badge uses `ShieldAlert` (via `badgeIconFor`).
  - **Shared helpers:** one `isUnreadableConsentRow` predicate in `consentBlocked.ts` serves both the card and the Settings row. One `absentConsent(type)` helper in `ConsentService` replaces the three hand-copied literals.
  - **Docs:** corrected the doc comments, naming the readers that honour `unreadable` and the backfill's deliberate self-heal.
  - **Test:** renamed the row's action test.
  - **Ledger:** pass-2 defers B1 (malformed-JSON row breaks every Consent query) and E1 (whole-list failure renders as "Not granted") are appended to `deferred-work.md`.
- Final verification (orchestrator):
  - The spec unit command, plus `IntegrationCard.consentBlocked` and `locale-parity`, passes 24 files and 560 tests.
  - `--project node-db tests/integration/privacy` passes 3 files and 21 tests.
  - `typecheck`, `lint` and `check:components` are clean.

## Spec Change Log

- Loopback 1 (intent_gap, 2026-10-09).
  - **Trigger:** VG1/B2/E2 (high) and B1/E1. One corrupt row failed the whole consent list. Settings then showed every integration as "Not granted" and hid Revoke, and every card read unavailable while healthy gates kept allowing.
  - **Amendment:** Olivier chose a per-integration `unreadable` marker with both Settings actions; this is recorded in the frozen block. The Approach, the bulk matrix row and two new matrix rows (Settings, Repair) were amended. The Code Map and Tasks were regenerated.
  - **Known-bad state avoided:** the whole-list failure.
  - **KEEP:** attempt 1's decoders and their placement, the gate rewrites, strict `getConsent`, the lenient grandfather branch, backfill `isSealed`, the renderer seal and record decode, and all attempt-1 tests other than the two whole-list tests.
  - Carried patches folded into Tasks: B3, B7, B8, B10, B11.

## Review Triage Log

Pass 1 (2026-10-09): blind-hunter (B), edge-case-hunter (E), verification-gap (VG).

| # | Finding | Verdict | Evidence | Route |
| --- | --- | --- | --- | --- |
| VG1 / B2 / E2 | One corrupt row fails the whole consent list. `IntegrationConsentRow` then shows every integration as "Not granted" with "Review and allow" and hides Revoke, so the user cannot withdraw consent for healthy integrations that are still syncing. | high | `useConsent` sets `consents=[]` on error (`useConsent.ts:64`); `deriveState(undefined, undefined)` → `'absent'` (`IntegrationConsentRow.tsx:53-59,259`); Revoke renders only for `'granted'` (`:210`). No row test feeds a load error. | intent_gap (frozen matrix row "One integration unreadable") |
| B1 / E1 | The same whole-list failure flags EVERY status card `CONSENT_UNAVAILABLE`, while each healthy integration's main-process gate keeps allowing, so the renderer and main process disagree. | medium | `readFailed: consentReadError !== null` applies to all cards (`useIntegrationStatus.ts:404`); gates call `getConsent` per integration. Same root cause as VG1. Ledger `deferred-work.md:643` already names the per-integration problem. | intent_gap (grouped with VG1) |
| B7 | Gmail's malformed re-check branch is untested; deleting `if (latestSeal === 'unavailable')` would fail open with every test green. | medium | The gmailConsentGate seal-failure `it.each` fails the FIRST read, so the re-check is never reached; only re-check → sealed is pinned. `activationConsent.test.ts` covers the same branch. | patch (carried into re-derivation) |
| B3 | No test proves that a user grant or revoke heals a corrupt row. | low | `writeGrant`'s update path writes boolean `granted` via `updateEntity` (merge), so healing works, but nothing pins it. The fix is test-only. | patch (carried) |
| B11 | `getConsent`'s error says "granted is not a boolean" for a row with no `properties` object. | low | `decodeConsentRecord(undefined)` → null hits the same throw; the new "no properties" test exercises it. Direct message correction. | patch (carried) |
| B8 / E3 | `ConsentRecordLike` is a dead export. | low | Its only use was the removed cast; grep finds no consumer. Direct deletion. | patch (carried) |
| B10 | `deferred-work.md:643` (bulk consent reads hide a failed integration) is affected but not updated. | low | Depends on the intent-gap resolution; annotate the ledger when the chosen design resolves it. | patch (carried) |
| B4 / E4 | `hasConsent` collapses an unreadable row to "not granted". | low | The frozen Never excludes `hasConsent` (item-24 scope). The outcome is fail-closed: the disclosure dialog, which is the repair path, and no AI-cloud consent. | reject (intent excludes) |
| B5 | Types do not force callers through the decoder (`granted?` stays optional). | low | No current caller bypasses it; a branded type adds surface for a hypothetical caller. | reject |
| B6 | The seal read `decodeConsentSeal(await getSetting(KEY))` is inlined at five sites; Gmail and the activation gate are near-duplicates. | low | The gate duplication pre-exists (retro finding 12, deferred), and each site pairs the key and decoder on one line. | reject |
| B9 | No write-side guard on the seal key in `kg:settings:update`. | low | Pre-existing settings surface. This change makes a bad write fail CLOSED (unavailable) instead of open. | reject |
| E5 | The AC3 fixture changes hide that a `null`/`undefined` consent payload flipped from absence-allows to unavailable. | false | The real `getConsent` never returns success with `null`/`undefined` data (it synthesises a record). Gmail already mapped `null` data to unavailable before this change. The deviation is recorded in Implementation Notes. | reject |

Loopback 1: the intent gap was routed to the human. Code was reverted; attempt 1 is saved at `.scratch/retro23-attempt1.diff` (git-ignored) for reuse.

Pass 2 (2026-10-09, attempt 2): blind-hunter (B), edge-case-hunter (E), verification-gap (VG). VG found no verification gaps.

| # | Finding | Verdict | Evidence | Route |
| --- | --- | --- | --- | --- |
| VG-o1 / B2 | The `unreadable` copy promises "Allowing or revoking it again repairs it", but the flag also covers a transient query failure, where nothing is corrupt. | low | `getAllConsents` flags any failed `getConsent`, including "db locked" (pinned at `ConsentService.test.ts:544`); `en.json:1718`. Per-row flagging of failed queries is the frozen matrix's choice; only the copy overclaims. Direct copy correction. | patch |
| B3 | The card copy ("access is paused until the store is available again") contradicts the row's allow-or-revoke advice, and waiting never fixes a corrupt row. | low | `IntegrationCard.tsx:169` renders `integrations.consentUnavailableMessage` (`en.json:1274`, `fr.json:967`) for every `CONSENT_UNAVAILABLE`, which now includes a corrupt row. Direct copy correction. | patch |
| B4 | The unavailable badge reuses ShieldOff and `outline`, exactly like Revoked / Not granted, so it reads as a decision (FR25). | low | `IntegrationConsentRow.tsx:358`; the test pins `shield-off` (`IntegrationConsentRow.test.tsx:281`). `ShieldAlert` is already used in the renderer. Direct icon swap. | patch |
| B7 | The renderer defines "unreadable row" twice (`deriveState` hand-rolled; `deriveConsentBlockReason` via `decodeConsentRecord`), so the card and the Settings row can drift. | low | `IntegrationConsentRow.tsx:59-63` vs `consentBlocked.ts:32-38`. One exported predicate, two call sites. | patch |
| B8 | The synthesised absent record is hand-copied three times in `ConsentService` (`getConsent`, `writeRevoke`, `unreadableConsent`). | low | `ConsentService.ts:223,374,503`; if the synthesised shape changes, the copies drift. One `absentConsent(type)` helper. Test-fixture mirrors are left as they are. | patch |
| B9 / B6-doc | Doc comments overclaim: "every reader maps the marker", and `decodeConsentSeal` lists the backfill among readers for which malformed "must never read as unsealed", while `isSealed` deliberately re-runs on unavailable. | low | `hasConsent` / `useConsent().hasConsent` read the placeholder as not granted (item-24 scope); `consent-backfill.ts:138` maps unavailable → re-run, so the seal self-heals. Direct doc correction. | patch |
| B11b | The test "repairs an unreadable row through either action" only asserts that revoke and grant were called. | low | `IntegrationConsentRow.test.tsx:321`; the hook mock is static. The real-SQLite repair test pins the heal. Rename. | patch |
| B1 | One Consent row with malformed JSON makes `json_extract` raise, so every Consent query fails, all 7 integrations read unreadable, grant and revoke fail, and the backfill never seals. | medium (unverified reachability) | Pre-existing (`EntityQueryBuilder` `json_extract`; SQLite JSON functions raise). This change improves it from dropped to flagged. Reachable only by hand edit or corruption. | defer |
| E1 | `IntegrationConsentRow` renders a whole-list failure (`useConsent` error, e.g. IPC or service unavailable) as "Not granted" and hides Revoke. | medium | `deriveState(undefined)` → `'absent'` while `loadError` is set. Pre-existing; this change removed the per-row path into it (`getAllConsents` no longer fails on one row). | defer |
| E2 / E5 | Revoke on an unavailable row whose underlying record is absent (transient failure) is a no-op, so an unsealed store keeps allowing on absence. | low | `writeRevoke` returns a synthesised record and writes nothing when `!existing` (pre-existing). This needs a transient failure, an absent record AND an unsealed store; after refresh the row honestly reads "Not granted". The fix changes `writeRevoke` semantics for every caller. | reject |
| E3 | The spinner shows on Revoke while a grant from Review-and-allow is in flight. | low | The review dialog is modal and shows its own `isGranting`; cosmetic. | reject |
| E4 | Apple has no seal re-check before an unsealed allow. | low | Excluded by the frozen Never (item-24 scope). | reject (intent excludes) |
| E6 | `hasConsent` collapses an unreadable row to "not granted". | low | carried — pass-1 row B4/E4; the code still reads as described. | reject (carried) |
| B5 | Cancelling Review-and-allow on an unavailable row writes a `decline` audit entry. | low | `recordDecline` is audit-only and truthful (the user dismissed the disclosure); same as cancelling on a revoked row today. | reject |
| B6 | The backfill re-grandfathers on a malformed seal, which can re-grant an integration whose Consent row was deleted while it stayed connected. | low | Behaviour is identical to before (`data === true` check). The alternative strands every gate at unavailable forever. It needs a malformed seal plus a deleted row (#788, a declared limitation). | reject |
| B10 | A persistent corrupt row logs on every gate call and has no Diagnostics signal. | low | `safeExecute` logs each failure. De-duplicating needs session state; the Diagnostics signal is a feature. | reject |
| B11a | Tests hard-code 7 integrations and their order. | low | Matches the existing `privacyHandlers.test.ts:125` `toHaveLength(7)` style. | reject |

## Design Notes

**Why a per-row marker:** the bulk list is the only payload the renderer reads, so it must be able to say "this one integration is unreadable" without hiding the others. Dropping the row reads as declined or unblocked. Failing the list makes every healthy integration look unknown and removes the Settings Revoke control. Both are wrong; the marker matches what each integration's own gate decides.

**Why the grandfather branch stays lenient:** a strict decode there would throw inside the backfill. The run would then never seal, leaving the absence-allows branch open for every other integration. That is a wider fail-open than the corrupt row itself, which is already gated by the strict `getConsent`.

## Verification

**Commands:**

- `npx vitest run tests/unit/services/kg/privacy tests/unit/plugins/apple-contacts/services tests/unit/plugins/gmail/services/gmailConsentGate.test.ts tests/unit/plugins/core/activationConsent.test.ts tests/unit/utils/consentBlocked.test.ts tests/unit/hooks/useIntegrationStatus.test.ts tests/unit/services/kg/ConsentService.test.ts tests/unit/handlers/privacyHandlers.test.ts tests/unit/electron/initialization/consent-backfill.test.ts tests/unit/components/settings/privacy/IntegrationConsentRow.test.tsx tests/unit/components/settings/panels/IntegrationDetailDialog.test.tsx` -- expected: all pass
- `npx vitest run --project node-db tests/integration/privacy` -- expected: all pass. Never switch the shared tree's native ABI; if ABI-blocked, report it and leave it to CI.
- `npm run typecheck && npm run lint && npm run check:components` -- expected: clean
