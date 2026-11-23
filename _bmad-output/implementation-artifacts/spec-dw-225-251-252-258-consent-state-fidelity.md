---
title: 'Settings show the real consent state of each integration (DW-225, DW-251, DW-252, DW-258)'
type: 'bugfix'
created: '2026-11-22'
status: 'done'
route: 'dispatch'
baseline_commit: 'df507953f134120590aa5d9692a8b898cf9502ea'
review_loop_iteration: 0
context:
  - '{project-root}/src/renderer/CLAUDE.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Settings → Integrations and the consent rows misreport consent:

- **DW-225.** A failed load of the whole consent list shows every integration as "Not granted", with Review-and-allow and no Revoke.
- **DW-251.** The consent snapshot starts out equal to a clean read and has no mount read, so a revoked integration looks unblocked until `loadAllStatuses` runs.
- **DW-252.** The snapshot is only refreshed by `loadAllStatuses`. A card refresh, an OAuth completion or a grant from the connect flow re-stamps the card from a stale snapshot.
- **DW-258.** A blocked card says "Access stopped because consent was withdrawn" even when consent was never given.

**Approach:** Make "not read yet" and "could not read" distinct from a clean read in both consent hooks. Refresh the snapshot on every in-app path that changes or re-checks consent. Choose the card message from whether consent was withdrawn or never given.

## Boundaries & Constraints

**Always:**

- Revoke stays reachable whenever consent cannot be verified.
- Every new user-facing string goes through `useTranslation()` with keys in both `en.json` and `fr.json`.
- The consent decision itself (`classifyConsentAccess`, `deriveConsentBlockReason`) is unchanged; only what the renderer displays and when it re-reads changes.
- A grant or revoke failure is not a load failure: it must not flip rows to "could not verify".

**Never:**

- No change to `GRAPH_CHANGE_SILENT_ENTITY_TYPES` and no new IPC broadcast channel. Consent writes made by another process (headless MCP) are out of scope; the next `loadAllStatuses` or card refresh picks them up.
- No change to main-process consent services, handlers or gates.
- No new consent reason code in `consentInterlock.ts`; the withdrawn/never-granted split is renderer-only.

## I/O & Edge-Case Matrix

| Scenario          | Input / State                                      | Expected Output / Behavior                                                                             | Error Handling                      |
| ----------------- | -------------------------------------------------- | ------------------------------------------------------------------------------------------------------ | ----------------------------------- |
| List load fails   | `useConsent` load errors, no rows                  | Every row shows "Could not verify" with Revoke and Review-and-allow                                    | N/A                                 |
| Write fails       | Grant/revoke rejects after a good load             | Rows keep their real state; existing error message shown                                               | existing                            |
| Before first read | Snapshot not loaded yet                            | Card shows no consent block banner and stamps nothing from the empty snapshot; the hook reads on mount | N/A                                 |
| Withdrawn         | Record has `revokedAt`                             | Card says consent was withdrawn (current copy)                                                         | N/A                                 |
| Never granted     | Sealed, no record or record without `revokedAt`    | Card says consent has not been given yet, with Manage consent                                          | N/A                                 |
| Unreadable        | Snapshot `readFailed`                              | Unchanged "could not be read" copy                                                                     | N/A                                 |
| Card refresh      | `reloadStatusFor` on gmail, macContacts or outlook | Snapshot refreshed, then the card re-stamped                                                           | snapshot read failure → unavailable |
| OAuth done        | Gmail or Outlook OAuth completion                  | Snapshot refreshed with the status reload                                                              | same                                |
| Connect grant     | `useConsentGatedConnect` grants then connects      | Snapshot refreshed after the grant                                                                     | same                                |

</frozen-after-approval>

## Code Map

- `src/renderer/src/hooks/useConsent.ts:81,108,127,148,169` -- `error` mixes load (`fetchConsents`) and write failures. Add a separate `loadError` (load path only) to the return; keep `error` as is.
- `src/renderer/src/components/settings/privacy/IntegrationConsentRow.tsx:53,66,233,283-299` -- `deriveState` already has `'unavailable'` (shows both buttons and `settings.integrationConsent.stateUnavailable`/`unavailable` copy). Route `loadError && !consent` to it.
- `src/renderer/src/hooks/app/useConsentStatusSnapshot.ts:49,71,77` -- add `loaded: boolean` to `ConsentStatusSnapshot` (false in `INITIAL_SNAPSHOT`, true on every committed refresh, success or `readFailed`). Add a mount effect calling `refresh` (latest-request guard already there).
- `src/renderer/src/hooks/app/useIntegrationStatus.ts:53,79,131,189,213,277,345,378-402` -- `applyConsentBlocked`: when `!snapshot.loaded`, leave `consentBlocked`/`consentBlockReason`/`consentWithdrawn` unstamped. Stamp a new `consentWithdrawn` (`isExplicitConsentRevocation(record)`) next to the reason. `reloadStatusFor` for gmail/macContacts/outlook awaits the snapshot refresh too. Both OAuth completion subscriptions (`gmailOAuthCompletionStore.ts`, `outlookOAuthCompletionStore.ts`) refresh it as well.
- `src/renderer/src/utils/consentBlocked.ts:47,64` -- reuse `isExplicitConsentRevocation`; do not change `deriveConsentBlockReason`.
- `src/renderer/src/components/settings/types.ts:8,33` -- add `consentWithdrawn?: boolean` to `IntegrationStatus`.
- `src/renderer/src/components/settings/panels/IntegrationCard.tsx:162-171` -- unavailable → `consentUnavailableMessage`; required + withdrawn → `consentRequiredMessage`; required + not withdrawn → new `integrations.consentNotGrantedMessage`.
- `src/renderer/src/i18n/locales/en.json:~1401`, `fr.json:~1094` -- `consentNotGrantedMessage`: en "Consent for this integration has not been given yet. Use Manage consent to allow it." / fr "Le consentement pour cette intégration n'a pas encore été donné. Utilisez Gérer le consentement pour l'autoriser."
- `src/renderer/src/hooks/privacy/useConsentGatedConnect.ts:162` -- after a successful grant, call an optional `onConsentGranted` callback. Wire it to the snapshot refresh where the hook is used for Integrations cards; find the call site via the hook's consumers.
- Tests to extend: `tests/unit/hooks/useConsent.test.tsx`, `useConsentStatusSnapshot.test.tsx`, `useIntegrationStatus.test.ts`, `tests/unit/hooks/privacy/useConsentGatedConnect.test.tsx`, `tests/unit/components/settings/privacy/IntegrationConsentRow.test.tsx`, `tests/unit/components/settings/panels/IntegrationCard.consentBlocked.test.tsx`.

## Tasks & Acceptance

**Execution:**

- [x] `useConsent.ts` -- add `loadError` -- separates load from write failures (DW-225).
- [x] `IntegrationConsentRow.tsx` -- list load failure → `'unavailable'` -- Revoke reachable (DW-225).
- [x] `useConsentStatusSnapshot.ts` -- `loaded` flag + mount read -- DW-251.
- [x] `types.ts` + `useIntegrationStatus.ts` -- no stamp before load, `consentWithdrawn`, refresh on card reload and OAuth completion -- DW-251/252/258.
- [x] `useConsentGatedConnect.ts` + consumer -- refresh after grant -- DW-252.
- [x] `IntegrationCard.tsx` + `en.json`/`fr.json` -- never-granted copy -- DW-258.
- [x] Unit tests covering every matrix row.

**Acceptance Criteria:**

- Given a revoked Gmail consent, when Settings opens, then the Gmail card shows the withdrawn block as soon as the first snapshot read commits, without waiting for any other status loader.
- Given the change, `npm run typecheck`, `npm run lint` and the listed tests pass.

## Implementation Notes

- `useIntegrationStatus` returns `refreshConsentStatus`; `IntegrationActions.onConsentGranted` (set by `useSettingsLogic`) reaches `useConsentGatedConnect` from `IntegrationsPanel` and, through `IntegrationDetailDialog`, from `AppleContactsSyncPanel`.
- Status loaders run through a module-level `runStatusLoader` switch; `CONSENT_STAMPED_SERVICES` (gmail, macContacts, outlook) decides when a card refresh re-reads the snapshot. OAuth completion reloads live in `useGmailOAuthCompletionReload` and `useOutlookIntegrationStatus(refreshConsentSnapshot)`.
- Settings mount reads the snapshot twice (mount read + `loadAllStatuses`); accepted, see triage row 9.

## Spec Change Log

## Review Triage Log

Layers: blind-hunter (10), edge-case-hunter (4), verification-gap (2 gaps + 1 other). Duplicates merged per root cause.

| #   | Finding (layers)                                                                                                                                 | Verdict | Route  | Evidence                                                                                                                                                                                                                                  |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------ | ------- | ------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Apple Contacts disclosure grant in the Settings detail dialog skips the snapshot refresh (BH, ECH x2, VG)                                        | medium  | patch  | `AppleContactsSyncPanel.tsx:59` calls `useConsentGatedConnect()` without `onConsentGranted`; it renders in `IntegrationDetailDialog` on the same page, so the macContacts card keeps a stale block. Callback threaded through the dialog. |
| 2   | Snapshot refresh and status load run in parallel while a comment and a test title claim snapshot-first (BH)                                      | low     | patch  | `reloadStatusFor` used `Promise.all`; the OAuth reloads used two `void` calls. The memoised stamp re-renders when the snapshot lands, so only a brief stale frame, but the claim was false. Now sequenced.                                |
| 3   | Gmail OAUTH_REAUTH_REQUIRED refresh path reloads status without the snapshot (ECH)                                                               | medium  | patch  | `handleGmailReauth` path in `useIntegrationStatus.ts` calls `loadGmailStatus` only. Now refreshes the snapshot first.                                                                                                                     |
| 4   | `loaders[serviceId]` object-literal lookup by free string and a bare `false` in `Promise.all` (BH)                                               | low     | patch  | Prototype keys resolve to `Object.prototype` functions (object-injection pattern). Replaced with a switch and a plain `if`.                                                                                                               |
| 5   | IntegrationsPanel → gate `onConsentGranted` hand-off untested (BH, VG)                                                                           | medium  | patch  | VG mutation: replacing it with `undefined` kept 2,564 tests green. Panel test added.                                                                                                                                                      |
| 6   | Never-granted row with a present record lacking `revokedAt` untested (BH)                                                                        | low     | patch  | Hook test covered only the absent record. Case added.                                                                                                                                                                                     |
| 7   | List-load failure shows "could not verify" plus the raw load error (BH)                                                                          | low     | patch  | `useConsent` sets both `error` and `loadError`; `displayError = error ?? hookError` showed both. Hook error hidden when `loadError` is set.                                                                                               |
| 8   | `loadError` not cleared when a re-read starts (ECH)                                                                                              | false   | reject | Intended: the row stays "could not verify" (Revoke reachable) until the re-read finishes instead of flashing "Not granted"; cleared on the next good read (tested).                                                                       |
| 9   | Snapshot read twice on Settings mount (BH)                                                                                                       | low     | reject | Mount read + `loadAllStatuses`; the latest-request guard keeps one result. One extra local IPC; removing either would reopen DW-251 or the `onConsentChange` refresh.                                                                     |
| 10  | Ledger not updated; DW-252's `kg:change` broadcast part would be lost (BH)                                                                       | medium  | defer  | Ledger closes happen at commit (step 5); the cross-process broadcast part is out of scope by the Never boundary and gets its own DW entry.                                                                                                |
| 11  | `types.ts` union reflowed (BH)                                                                                                                   | false   | reject | Prettier output on a touched file.                                                                                                                                                                                                        |
| 12  | Spec Implementation Notes empty and Code Map line numbers shifted (BH)                                                                           | low     | reject | Notes filled at commit; Code Map is planning-time reference, not a contract.                                                                                                                                                              |
| 13  | `consentRefusalMessage.ts` still says "withdrawn" for every CONSENT_REQUIRED on Apple sync, Gmail scan, OAuth and onboarding surfaces (VG other) | medium  | defer  | DW-258's wording problem outside the card; those sites lack the consent record, so the split needs record context there. DW entry.                                                                                                        |

## Verification

**Commands:**

- `npm run typecheck` -- expected: no errors
- `npm run lint` -- expected: no errors
- `npx vitest run tests/unit/hooks/useConsent.test.tsx tests/unit/hooks/useConsentStatusSnapshot.test.tsx tests/unit/hooks/useIntegrationStatus.test.ts tests/unit/hooks/privacy tests/unit/components/settings tests/unit/utils/consentBlocked.test.ts tests/unit/hooks/useSettingsLogic.test.ts` -- expected: all pass
