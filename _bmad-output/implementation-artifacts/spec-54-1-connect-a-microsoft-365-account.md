---
title: 'Story 54.1 — Connect a Microsoft 365 account (Outlook plugin, OAuth PKCE, activation consent, connection only)'
type: 'feature'
created: '2026-10-06'
status: 'done'
baseline_revision: '4807d0c1c9def5a4c42cdf3b0e05b321beb7ce34'
review_loop_iteration: 0
followup_review_recommended: true
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-54-context.md'
warnings: ['oversized']
deferred:
  - summary: >-
      With MICROSOFT_CLIENT_ID set (now also injected into packaged builds via the main define), the dormant MicrosoftCalendarConnector lists the connected Outlook Integration as a calendar account, and its sync fails.
    evidence: |-
      src/plugins/calendar/index.ts:327-356 registers MicrosoftCalendarConnector whenever getOAuthCredential('microsoft','client_id') is set. CalendarAccountResolver queries Integration{provider:'outlook', status:'connected'}. Tokens are read from personalflow-microsoft-oauth, which Outlook never writes (it uses personalflow-outlook-oauth with Contacts.Read only), so each calendar sync fails with "No OAuth credentials found. Reconnect the account." There is no entity mutation (calendar passes no onCredentialsMissing). The intent forbids touching the calendar plugin, and v1 forbids Calendars.Read.
    location: >-
      src/plugins/calendar/index.ts:327
    severity: medium
  - summary: >-
      The composition root and app-root wiring are unpinned: no test asserts that initializeIntegrationServices registers OutlookPlugin, that buildElectronContext bridges stopLoopbackServer, or that App.tsx mounts useOutlookOAuthCompleted.
    evidence: |-
      Removing pluginRegistry.register(new OutlookPlugin()) (integration-services.ts) or the useOutlookOAuthCompleted() mount in App.tsx leaves every unit test green. The ipc-contract-integrity snapshot is a static source scan, and ElectronAdapter.test.ts mocks integration-services wholesale. The same gap exists for every plugin (Gmail's mount included), and there is no composition-root or App render harness to extend. Closing it needs a small initializeIntegrationServices harness, or an e2e check that connects through the Outlook card.
    location: >-
      src/electron/initialization/integration-services.ts:135
    severity: medium
---

<intent-contract>

## Intent

**Problem:** PersonalFLOW can't connect a Microsoft 365 / Outlook account, so Epic 54's contacts sync (54.2–54.4) has no authenticated account to sync from. Source of truth:

- the epic ACs for Story 54.1 (`_bmad-output/planning-artifacts/epics/epic-54-outlook-contacts-sync.md:35-49`);
- the story file `_bmad-output/implementation-artifacts/54-1-connect-a-microsoft-365-account.md`;
- the owner's decisions of 2026-10-06 (Spec Change Log). Where the story file conflicts, this spec wins.

**Approach:** Add a new `src/plugins/outlook` plugin. It runs an RFC-8252 authorization-code + PKCE (S256) loopback flow against the Microsoft identity platform as a public client (no secret), with the read-only scopes `Contacts.Read offline_access openid profile User.Read`. Tokens go to the keychain via `ctx.secureStorage`, and a metadata-only `Integration{provider:'outlook'}` entity records the connection.

Outlook joins Epic-62 consent-on-activation exactly like Gmail: no Outlook data access without a granted `outlook` activation consent. It shows up in Settings → Integrations, with Connect behind a consent prompt, plus Disconnect, status and Refresh, but only when Microsoft OAuth is configured. There is no sync.

## Boundaries & Constraints

**Always:**

- **Strict plugin boundary (owner decision 1).** No file under `src/plugins/outlook/**` imports anything from `src/services/**` or `src/repositories/**`. That includes relative and type-only imports. The allowed import targets are:
  - the plugin's own files;
  - `src/plugins/core/**` and `src/plugins/oauth-core/**`;
  - `src/utils/logger` and `src/utils/ServiceResultBuilder`;
  - `src/shared/**`;
  - `zod`.

  No `electron` import, no `OAuthRedirectHandler`/`windowManager`, and no other plugin. Service-backed types and helpers reach the plugin only through `src/plugins/core`.

- Hosts: only `login.microsoftonline.com` (authorize/token, `/{tenant}/oauth2/v2.0/...`) and `graph.microsoft.com` (`GET /v1.0/me` → `mail ?? userPrincipalName`, `id`, `displayName`). Scope string is exactly `Contacts.Read offline_access openid profile User.Read`; the auth URL carries `code_challenge_method=S256` and `response_mode=query`. No `client_secret` anywhere.
- **Activation consent (owner decision 3).** `'outlook'` is a consent-gated integration type end to end:
  - Main-process gate: `outlook:startOAuth` and every Graph token acquisition refuse with `CONSENT_REQUIRED` / `CONSENT_UNAVAILABLE` unless `classifyConsentAccess` (the single shared predicate, never copied) allows it. Refusal happens before any entity write, loopback or browser.
  - Renderer: Connect opens the existing consent dialog first. Granting goes through the existing single writer, and the confirmation is deferred until `outlook:oauth:completed`, as Gmail's is. The detail dialog shows the consent row and the Outlook manifest. A revoked consent renders the card `consentBlocked`.
  - Disconnect leaves the activation consent untouched (Gmail parity).
- Every new `src/plugins/outlook/**` file starts with `// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial`.
- The `Integration` entity holds metadata only: `provider:'outlook'`, `integration_type:'outlook'`, `status`, `user_email`, `user_id`, `user_name`, `authorized_at`, `disconnected_at`, `scopes`, `tenant`. Status goes `pending → connected` only after the callback succeeds; on failure it is `pending` or `error`.
- Keychain service `personalflow-outlook-oauth`, keyed by integration id, via oauth-core `OAuthTokenStore`.
- When the Microsoft client id is unset, no Outlook card is shown in Settings and no Outlook connector is registered in `ConnectorRegistry`. Packaged builds do not inject it today.
- Snake_case IPC payloads. Every user-facing string goes through `useTranslation()` in both en and fr. Product name is PersonalFLOW.
- `check:components` stays green and `.component-size-baseline.json` is not raised. ESLint `max-params` is 5.

**Never:**

- No `contactFolders` / delta calls, no `SyncEngine`/`SyncConnector`, no `deltaLink`, no source-record writes. Do not add `'outlook'` to `SourceConnector`.
- No "delete synced Outlook data" control (owner decision 2: deferred to 54.2 with its first writer).
- No `Contacts.ReadWrite`, no `Calendars.Read`, and no EWS / Outlook-REST host (`outlook.office.com/api`, `outlook.office365.com`, `Exchange.asmx`) anywhere in `src/`.
- No MSAL or Graph SDK dependency.
- Do not edit any `src/services/kg/sync/**` file, any gmail/linkedin/apple-contacts/calendar plugin file, or `MICROSOFT_OAUTH_PROFILE` / `MICROSOFT_OAUTH_KEYCHAIN_SERVICE`.
- No object literal outside `ConsentService.ts` that carries both `integration_type` and `granted` (single-writer guard). No `Consent` entity written by the plugin.
- No consent backfill/grandfather entry for Outlook.

## I/O & Edge-Case Matrix

| Scenario                               | Input / State                                                          | Expected Output / Behavior                                                                                                                                                                                                                                                                                                                                                                                                 | Error Handling         |
| -------------------------------------- | ---------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------- |
| Connect, happy path                    | Client id set; consent granted; user consents at Microsoft             | `outlook:startOAuth` → `{success:true, data:{auth_url, state, integration_id}}` once the browser opens. The callback exchanges the code with the PKCE verifier and no secret, stores the tokens, fetches `/me`, sets the entity to `connected` with `user_email`, and emits `outlook:oauth:completed {integration_id, email, oauth_state}`. The card then shows "connected as {email}" and the consent confirmation fires. | —                      |
| Consent missing / revoked / unreadable | Activation consent absent with seal present, or revoked, or read fails | `outlook:startOAuth` → `{success:false, code:'CONSENT_REQUIRED'\|'CONSENT_UNAVAILABLE', error}`. No entity write, no loopback, no browser. `getValidAccessToken` → `{success:false, code, error}` with no refresh call.                                                                                                                                                                                                    | Refusal                |
| Connect click, no consent yet          | Renderer, `hasConsent('outlook')` false                                | The consent dialog with the Outlook manifest opens. Allow writes the consent, then runs `outlook:startOAuth`. Cancel writes a decline and starts no OAuth.                                                                                                                                                                                                                                                                 | —                      |
| Client id unset                        | `getOAuthCredential('microsoft','client_id')` empty                    | `outlook:getStatus` → `configured:false`, and Settings shows no Outlook card. The connector is not registered. `outlook:startOAuth` → `{success:false, error}` naming `MICROSOFT_CLIENT_ID`.                                                                                                                                                                                                                               | Fail fast              |
| User denies                            | Callback `error=access_denied` / no code                               | No tokens. Entity → `error`. Callback unregistered and loopback stopped.                                                                                                                                                                                                                                                                                                                                                   | Logged                 |
| No callback ever                       | Browser closed                                                         | Entity stays `pending`. The callback is unregistered at the 10-min attempt TTL.                                                                                                                                                                                                                                                                                                                                            | —                      |
| Retry after closed tab                 | Own earlier Outlook attempt still holds the loopback                   | Abandon that attempt, stop the server it started, start a fresh flow. Succeeds.                                                                                                                                                                                                                                                                                                                                            | —                      |
| Loopback busy (other flow)             | Another plugin's flow holds the server                                 | `{success:false, error:"Another sign-in is already in progress. Finish it in your browser, or wait a few minutes and try again."}`. Nothing stored. The other flow's server is NOT stopped.                                                                                                                                                                                                                                | Error returned         |
| Exchange or `/me` fails                | Non-2xx                                                                | No tokens kept (any stored ones are deleted). Entity → `error`. No completion event.                                                                                                                                                                                                                                                                                                                                       | Logged                 |
| Browser open fails                     | `openExternalUrl` throws                                               | `{success:false, error}`. Callback unregistered, our loopback stopped, entity not connected.                                                                                                                                                                                                                                                                                                                               | Error returned         |
| Keychain blob gone                     | Entity `connected`, no blob                                            | `outlook:getStatus` → `{connected:false, reason:'Reconnect required'}`, and the entity is reconciled to `disconnected`. `healthCheck` does the same.                                                                                                                                                                                                                                                                       | Reconcile never throws |
| Concurrent refresh                     | 2 callers, expired token                                               | One `/token` request (single-flight)                                                                                                                                                                                                                                                                                                                                                                                       | —                      |
| Refresh button                         | Connected card → Refresh                                               | Re-reads `outlook:getStatus`. No failure toast.                                                                                                                                                                                                                                                                                                                                                                            | —                      |
| Disconnect                             | Connected                                                              | Keychain blob deleted. Entity → `disconnected` + `disconnected_at`. No network revoke, with a comment explaining why. Activation consent untouched. Running it twice is safe.                                                                                                                                                                                                                                              | Idempotent             |
| Plugin load fails partway              | A registration throws                                                  | Every registered channel and the connector are unregistered, refs nulled, error rethrown.                                                                                                                                                                                                                                                                                                                                  | Rollback               |
| Plugin unload mid-flow                 | An attempt is in flight                                                | Its callbacks are unregistered and the loopback server it started is stopped.                                                                                                                                                                                                                                                                                                                                              | —                      |

</intent-contract>

## Code Map

- [spec-54-1-attempt-1.patch](spec-54-1-attempt-1.patch) — **starting point.** Run-1 implementation of everything except the amendments below. It passed typecheck, lint, the size, circular and i18n gates, and 3391 tests. It applies cleanly to the baseline. `git apply` it first, then amend. The Review Triage Log lists its known defects.
- `src/plugins/gmail/services/gmailConsentGate.ts` — the gate to mirror: seal read, `getConsent`, `classifyConsentAccess`, re-read when unsealed, any throw → `CONSENT_UNAVAILABLE`. Do NOT edit it.
- `src/services/kg/privacy/consentInterlock.ts:107` — pure, zero imports: `classifyConsentAccess`, `CONSENT_BACKFILL_SEAL_KEY`, `CONSENT_REQUIRED_CODE`, `CONSENT_UNAVAILABLE_CODE`, `ConsentInterlockRecord`. The FR10 single-predicate rule is at `apple-contacts/services/appleConsentGate.ts:5-9`.
- `src/plugins/core/` — `types.ts` must stay type-only (`tests/unit/plugins/core/types-purity.test.ts`). Connector types are added there as `import type` + `export type` from `connectors/types`, and also listed in `index.ts`. The runtime gate goes in a new `src/plugins/core/activationConsent.ts`, exported from `core/index.ts`. `core/` is ESLint-exempt.
- `src/services/kg/integrations/connectors/types.ts:221-275` — `IDataConnector`: `metadata`, `validate`, `authenticate`, `isAuthenticated`, `testConnection`, `fetchData`, `extractContacts`, `extractInteractions`, optional `getRateLimitInfo`, `disconnect`. `ConnectorRegistry.register` takes this interface (`ConnectorRegistry.ts:45`). `BaseDataConnector.ts:34,172` shows what `validate` / `testConnection` did.
- Consent registries to extend with `'outlook'`:
  - `src/services/kg/privacy/ConsentService.ts:22` (`IntegrationType`) and `:165` (`DEFAULT_SCOPES`, `['read_contacts']`)
  - `src/electron/validation/featureSchemas.ts:80` (`integrationTypeSchema`)
  - `src/services/kg/privacy/IntegrationManifest.ts:193` (an `OUTLOOK_MANIFEST` entry shaped like gmail's at `:45-80`)
  - `src/renderer/src/hooks/useConsent.ts:13`
  - `src/renderer/src/utils/integrationServiceMapping.ts:13,24` (mapping + `CONSENT_GATED_SERVICE_IDS`)
- Gmail-only renderer special cases that must include outlook:
  - `consentGatedConnectRunner.ts:69` (deferred confirmation via `markPendingConsentGrant`)
  - `useConsentRecordedToast.ts:31`
  - `IntegrationConsentDialog.tsx:43` (Outlook gets `youCanExport`, because it has no delete path)

  `IntegrationConsentRow.tsx:265` needs nothing: the non-mac copy `revokeConfirmExportOrDeleteGmail` is provider-neutral.

- `src/renderer/src/hooks/app/useGmailOAuthCompleted.ts` + `gmailOAuthCompletionStore.ts` (mounted at `App.tsx:27`) — the twin to create for Outlook at app root. It dedups by `oauth_state`, ignores payloads with no `integration_id`/`email`, toasts, calls `confirmConsentRecorded('outlook', oauth_state)`, and publishes to a store that the Outlook status slice subscribes to. This replaces the Settings-only subscription from run 1.
- `src/renderer/src/hooks/app/useIntegrationStatus.ts:41-62,371-420` — `applyConsentBlocked`. Outlook status is wrapped the same way, still inside the size baseline.
- `src/renderer/src/hooks/app/integrationStatusChannels.ts:150-164` — `invokeRefreshChannel`. Add `outlook` → `outlook:getStatus`, as macContacts does.
- `src/renderer/src/pages/settings/useSettingsLogic.ts:279` — the conditional-push precedent (macContacts, darwin only). Push the outlook card only when `outlookStatus?.configured === true`.
- `src/shared/ipcChannelAllowlist.ts` — a pure leaf importable from main, plugins and renderer. Export `OUTLOOK_OAUTH_COMPLETED_EVENT` here and reference it from `IPC_EVENT_CHANNELS`, the plugin and the renderer.
- Tests that pin counts or sets and will need updating:
  - `tests/unit/services/kg/IntegrationManifest.test.ts:19,177` (4→5)
  - `tests/unit/services/kg/ConsentService.test.ts:383` (6→7)
  - `tests/unit/architecture/consent-single-writer.test.ts` (must stay green unchanged)
  - `tests/unit/handlers/privacyHandlers.test.ts:259`
  - `tests/unit/hooks/privacy/useConsentGatedConnect.test.tsx:230,247`
  - `tests/unit/components/settings/panels/IntegrationDetailDialog.test.tsx:443`
  - `tests/unit/electron/handlers/securityConfig.test.ts:217-226`
  - `tests/unit/shared/ipcChannelAllowlist.test.ts`
  - Templates: `tests/unit/plugins/gmail/services/gmailConsentGate.test.ts`, `tests/unit/hooks/useGmailOAuthCompleted.test.ts`, `tests/unit/components/settings/IntegrationsPanel.test.tsx`
- Read-only evidence: `.github/workflows/optimized-unified-ci-cd.yml:727` injects only `GOOGLE_CLIENT_ID` (hence the hidden card). `src/plugins/calendar/index.ts:327-356` shows the Calendar plugin resolving `Integration{provider:'outlook'}` (deferred interplay).

## Tasks & Acceptance

**Execution:**

- `_bmad-output/implementation-artifacts/spec-54-1-attempt-1.patch` -- `git apply` it, then confirm typecheck passes -- reuse the verified run-1 work.
- `src/plugins/core/types.ts`, `src/plugins/core/index.ts` -- type-only re-exports of `IDataConnector`, `ConnectorMetadata`, `ConnectorConfig`, `ValidationResult`, `AuthState`, `SyncOptions`, `SyncResult`, `ContactData`, `InteractionData`, `HealthCheckResult` -- strict boundary.
- `src/plugins/core/activationConsent.ts` (new, EUPL header like the rest of core) -- `createActivationConsentGate(integrationType, {consentService: Pick<PluginContext['consentService'],'getConsent'>, settingsService: <seal reader>}) → () => Promise<{code, error} | null>`, plus re-exports of the interlock codes. Same algorithm as the Gmail gate, built on the shared `classifyConsentAccess`. Error strings name "Outlook" via a display-name parameter -- single predicate, boundary-clean.
- `src/plugins/outlook/OutlookConnector.ts` -- implements `IDataConnector` directly (core types, no base class). `validate` → valid when `client_id` is non-empty. `testConnection` → `isAuthenticated` + timing. Capabilities are all `false` until 54.2. `sourceType:'crm'` (contacts source, as Apple uses). Keep the honest `fetchData` failure and the `[]` extractors -- epic AC "no relative imports into src/services".
- `src/plugins/outlook/services/oauth/OutlookOAuthService.ts` -- take the consent gate as a dep. Gate `startOAuthFlow` (as its first step, before any side effect) and `getValidAccessToken`; propagate `code`. Retry after closed tab: if the loopback is busy and this service holds live attempts, abandon them, `stopLoopbackServer()`, retry once. New busy message. `dispose()` stops the loopback when it held live attempts. Tighten `TENANT_PATTERN` to `/^[A-Za-z0-9](?:[A-Za-z0-9.-]*[A-Za-z0-9])?$/` (in helpers) -- matrix rows.
- `src/plugins/outlook/handlers/outlookHandlers.ts`, `index.ts` -- `outlook:startOAuth` returns `{success:false, code, error}` on refusal. `outlook:getStatus` adds `configured` (client id present) to every branch. `onLoad` builds the gate from `ctx.consentService`/`ctx.settingsService` and registers the connector only when configured. `onUnload` wraps cleanup in `try/finally` and uses the shared event constant.
- `src/shared/ipcChannelAllowlist.ts` -- export `OUTLOOK_OAUTH_COMPLETED_EVENT` and use it in `IPC_EVENT_CHANNELS`.
- `src/services/kg/privacy/ConsentService.ts`, `IntegrationManifest.ts`, `src/electron/validation/featureSchemas.ts` -- add `outlook` to the type, scopes, manifest and schema. Manifest: read-only. Accessed: contact names, email addresses, phone numbers, company and job title, plus the account email via `/me`. Not accessed: email messages, calendar, files, any write to contacts.
- `src/renderer/src/hooks/useConsent.ts`, `src/renderer/src/utils/integrationServiceMapping.ts`, `src/renderer/src/hooks/privacy/consentGatedConnectRunner.ts`, `src/renderer/src/hooks/privacy/useConsentRecordedToast.ts`, `src/renderer/src/components/settings/privacy/IntegrationConsentDialog.tsx` -- add the outlook entries and async-OAuth handling (a shared set, not a second `=== 'gmail'`).
- `src/renderer/src/hooks/app/useOutlookOAuthCompleted.ts` + `outlookOAuthCompletionStore.ts` (new) and `App.tsx` -- the app-root completion bridge. `useOutlookIntegrationStatus` subscribes to the store instead of the raw event and maps `configured`.
- `src/renderer/src/hooks/app/useIntegrationStatus.ts`, `integrationStatusChannels.ts`, `src/renderer/src/pages/settings/useSettingsLogic.ts` -- `applyConsentBlocked` for outlook, the refresh branch, the conditional card push, and a distinct lucide icon (e.g. `BookUser`; check that the export exists). Keep the baselines.
- `src/renderer/src/i18n/locales/en.json`, `fr.json` -- `settings["manifest.outlook.*"]` flat keys mirroring gmail's set, plus run 1's card keys.
- `tests/unit/plugins/outlook/outlook-boundary.test.ts` -- (a) every import specifier, relative ones resolved, is inside the Always allow-list, and nothing resolves into `src/services`/`src/repositories`; negative controls include a relative `../../services/...` import and an `import type` one. (b) No EWS/Outlook-REST host string anywhere under `src/**`. (c) Every `https://` host literal in the outlook tree is `login.microsoftonline.com` or `graph.microsoft.com`. (d) No `client_secret` or `Contacts.ReadWrite` in the outlook tree.
- Tests (new or updated):
  - `tests/unit/plugins/core/activationConsent.test.ts` (every interlock branch, seal re-read, throw → unavailable)
  - outlook service, handler and plugin tests for every new matrix row, plus the failed-connected-write test asserting `updateEntity(…, {status:'error'})`
  - the renderer tests listed in the Code Map, plus `useOutlookOAuthCompleted.test.ts`
  - an `IntegrationsPanel` render test: the outlook card is present when `configured`, absent when not, and Connect opens the consent dialog
  - `securityConfig.test.ts` asserts the two outlook audit channels
  - `ipcChannelAllowlist.test.ts` asserts `isIpcEventChannelAllowed(OUTLOOK_OAUTH_COMPLETED_EVENT)`
- `_bmad-output/implementation-artifacts/54-1-connect-a-microsoft-365-account.md`, `sprint-status.yaml` -- set story `Status: review` and sprint key `54-1-connect-a-microsoft-365-account: review` -- tracking.

**Acceptance Criteria:**

- Given `MICROSOFT_CLIENT_ID` is set and no Outlook consent exists, when the user clicks Connect on the Outlook card, then the consent dialog lists what Outlook can and cannot read, and only Allow starts the Microsoft sign-in in the system browser.
- Given consent was granted and sign-in completes, when the loopback callback lands, then the card shows "connected as {email}" without a manual refresh (on any route), the consent confirmation toast fires once, and the `Integration` entity contains no token field.
- Given a connected account, when the user revokes consent in the detail dialog, then the card shows the consent-blocked state and a later `outlook:startOAuth` returns `CONSENT_REQUIRED` without opening a browser.
- Given `MICROSOFT_CLIENT_ID` is unset, when Settings → Integrations opens, then no Outlook card is shown and `connector:list` has no `outlook` entry.
- Given the source tree, when `outlook-boundary.test.ts` runs, then it fails on any `src/services`/`src/repositories` import from the outlook plugin (type-only included), on any EWS/Outlook-REST host anywhere in `src/`, and on any client secret.
- Given the new IPC family, when the contract-integrity, mirrors, allowlist and consent-single-writer tests run, then they pass, and the snapshot diff is only `outlook:*`.

## Spec Change Log

### 2026-10-06 — Intent gap resolved by the owner (run 1 → run 2)

- **Triggering findings:** the review pass (run 1) found two intent gaps.
  - The intent-contract allowed a relative `BaseDataConnector` import, which contradicts the epic AC "no relative imports into `src/services`".
  - The contract excluded delete-synced-data; whether that exclusion was right needed a decision.

  It also flagged one recommended question (Epic-62 consent participation).

- **Owner decisions (Olivier, 2026-10-06):**
  1. Strict boundary: zero `src/services`/`src/repositories` imports in the plugin.
  2. Delete-synced-data is deferred to 54.2.
  3. Yes: Outlook joins Epic-62 consent-on-activation in 54.1.
- **Amended:**
  - The intent-contract: the Always import allow-list, the consent bullet, the hidden-when-unconfigured bullet, the Never consent/backfill bullets, and the EWS scope widened to `src/`.
  - The I/O matrix: consent rows, retry-after-closed-tab, unconfigured, refresh and unload rows; a new busy message.
  - Code Map, Tasks, ACs, Design Notes. The run-1 "no Consent / no Epic-62" decision is reversed.
- **Known-bad states avoided:**
  - a broken Outlook card in every packaged build;
  - a Refresh that always fails;
  - a 5-min self-lockout after a closed tab;
  - Settings-only completion handling;
  - an unpinned event, audit and allowlist contract;
  - boundary erosion.
- **KEEP (worked well in run 1; preserve through re-derivation):**
  - oauth-core reuse (`OAuthTokenStore`, `OAuthTokenProvider` single-flight with `onCredentialsMissing`);
  - the in-memory state store with the 10-min TTL and the abandon timer;
  - loopback-first ordering, so a busy slot records nothing;
  - the `startedLoopback` flag;
  - throwing from the failed loopback callback after `releaseLoopback`, so the host serves its failure page;
  - toast suppression via `isAsyncOAuthService`;
  - `invokeDisconnectChannel` extraction and the `createIntegrationServices` options object, both of which kept the size baselines;
  - `$select` + 15 s timeout on `/me`;
  - the four-field keychain blob;
  - negative controls in the boundary test;
  - one test per matrix row.

## Review Triage Log

### 2026-10-06 — Review pass

Attempted change saved at [spec-54-1-attempt-1.patch](spec-54-1-attempt-1.patch). It was reviewed against baseline `4807d0c1c9def5a4c42cdf3b0e05b321beb7ce34`, then reverted. `git apply` restores it, and the patch was checked to apply cleanly to HEAD.

- verdicts: 44 findings — high 1, medium 12, low 21, false 8, maybe-false 2
- findings:
  - **Blind Hunter (16)**
    - `[low]` `[reject]` The `outlook:oauth:completed` listener only runs while the Settings page is mounted (Gmail uses an app-root bridge). Missing the event only drops a toast: the status reloads when Settings is reopened, and the user is normally still on Settings when they return from the browser. The fix would need a new app-root bridge.
    - `[medium]` `[bad_spec]` Refresh on a connected Outlook card calls `outlook:refresh`, which has no handler. `invokeRefreshChannel` falls through to `${id}:refresh` (`integrationStatusChannels.ts:213`). The spec's Code Map never covered refresh routing.
    - `[maybe-false]` `[defer]` Outlook goes through no Epic-62 activation consent and has no data-access manifest. The story's ACs do not require it, and Calendar isn't gated either. To settle it: a product decision on whether Epic-62 consent applies before 54.2 first reads contacts. If yes, this is medium (unverified).
    - `[false]` `[reject]` "Reconnecting demotes a working connection and orphans its tokens." The UI cannot reach this: `IntegrationCard` only shows Connect when not connected, and Disconnect and the reconcile path both remove the blob. An abandoned attempt leaves `pending`, which still renders the Connect button.
    - `[low]` `[reject]` Refresh re-reads the tenant from env instead of the entity. That only matters if the env tenant changes between builds (developer-only), and the fix needs a per-integration provider.
    - `[medium]` `[bad_spec]` The user locks themselves out. After closing the browser tab, a retry hits the attempt's own loopback server (up to the host's 5-min auto-stop) and gets "Finish or cancel it", but no cancel exists. The "Loopback busy" matrix row assumed the busy server always belongs to another flow.
    - `[low]` `[reject]` The `reason` field ("Reconnect required") never reaches the card. The card still shows Connect; this is rare (keychain loss) and cosmetic.
    - `[low]` `[reject]` `loadOutlookStatus` has no stale-response guard. That needs a disconnect racing an in-flight load; unlikely, and the fix adds ref machinery.
    - `[low]` `[reject]` Plugin unload doesn't stop an in-flight Outlook loopback server. Unload happens at quit or disable, where the process exits; rare.
    - `[low]` `[reject]` One Integration entity is reused across different Microsoft accounts. No account-scoped data exists in 54.1; recorded as a residual risk for 54.2.
    - `[low]` `[reject]` Connector metadata claims `supportsIncrementalSync`/`hasRateLimits`. These are the spec-mandated values, and no UI surface reads them (`useConnectors` isn't used by the panel).
    - `[low]` `[bad_spec]` The test "failed connected write" passes because of a mock quirk: the mock swallows the `markError` write. The re-derivation must assert that `updateEntity` is called with `{status:'error'}`.
    - `[low]` `[bad_spec]` The event name is defined in three places (plugin, renderer hook, allowlist) with nothing tying them together. It should be one shared constant (with VG2).
    - `[low]` `[bad_spec]` The Outlook card reuses Gmail's `Mail` icon, which users see every day. Direct fix: a distinct lucide icon.
    - `[false]` `[reject]` "Status reads write to the KG." This is reconcile-on-read, as AC8 / the keychain-aware status pattern intends (Gmail does the same).
    - `[medium]` `[defer]` The `integration-services.ts` wiring (register, `stopLoopbackServer` bridge, key cast) is untested. Grouped with VG4.
  - **Edge Case Hunter (11)**
    - `[medium]` `[defer]` `CalendarAccountResolver` treats the Outlook contacts grant as a Microsoft calendar account. The intent forbids touching the calendar plugin (story "Do NOT touch").
    - `[false]` `[reject]` Reconnect demotes a connected entity to pending. The UI can't reach it (see the matching BH row).
    - `[false]` `[reject]` A denied reconnect keeps the old blob. A blob only exists while connected, and Connect isn't offered then.
    - `[low]` `[reject]` A transient keychain throw makes reconcile flip the account. `KeychainService.getPassword` swallows errors and returns null (`src/utils/keychain.ts`), so a throw is rare, and the fix adds branches.
    - `[medium]` `[bad_spec]` Lockout from the attempt's own stale loopback server. Same root cause as the BH lockout row.
    - `[low]` `[reject]` Unload leaves the loopback server running. Same as the BH unload row; rare.
    - `[low]` `[reject]` `onUnload` has no `finally` around `releaseRegistrations`. That needs `ipcFactory.unregister` to throw; unlikely.
    - `[medium]` `[bad_spec]` Refresh hits the unregistered `outlook:refresh`. Same root cause as the BH refresh row.
    - `[low]` `[reject]` Token exchange has no timeout. This is pre-existing oauth-core behaviour shared with Gmail, and a stalled Microsoft `/token` is rare.
    - `[low]` `[bad_spec]` `TENANT_PATTERN` accepts `.`/`..`, which the URL normalizes away. Direct fix: require an alphanumeric first and last character.
    - `[low]` `[reject]` Reconnect `reason` dropped in the renderer. Same as the BH reason row.
  - **Verification Gap (5)**
    - `[medium]` `[bad_spec]` Refresh routing was not adopted for Outlook. Pre-verified by the reviewer: grep finds no `outlook:refresh` handler, and the routing table lacks an outlook row.
    - `[low]` `[bad_spec]` Nothing pins `outlook:oauth:completed` on the preload event allowlist. Pre-verified: both ends are mocked. Grouped with the BH event-name row.
    - `[low]` `[bad_spec]` Nothing pins the Outlook `auditSensitiveChannels` entries. Pre-verified: `securityConfig.test.ts` has no outlook assertion. Direct fix: two `toContain` lines.
    - `[medium]` `[defer]` No boot-registration test for `OutlookPlugin`. Pre-verified. No plugin has one today, so closing it needs an `initializeIntegrationServices` harness (a pre-existing gap).
    - `[medium]` `[bad_spec]` A connected Outlook Refresh always shows `failedToRefresh`. Same root cause as VG1.
  - **Intent Alignment (12)**
    - `[low]` `[bad_spec]` No render-level test of the Outlook card or panel, although the ACs are about the UI. The re-derivation needs one `IntegrationsPanel` render test for the outlook service.
    - `[medium]` `[defer]` The composition root is untested. Grouped with VG4.
    - `[medium]` `[intent_gap]` The epic AC for 54.1 says the plugin is verified to have "no relative imports into `src/services`" (`epics-50-59-architecture-remediation.md:764`), and story AC1 says the same. The `<intent-contract>` Always allow-list permits `BaseDataConnector`/`types` instead, and `OutlookConnector.ts` imports them relatively. It is achievable: `connectorRegistry.register` takes the `IDataConnector` interface (`ConnectorRegistry.ts:45`), so a PluginContext-derived type can be implemented without importing services. The story's Open Q2 recommends mirroring Gmail, so this needs a human decision.
    - `[low]` `[bad_spec]` The no-EWS scan covers only `src/plugins/outlook/**`, while the intent says "anywhere". `src/**` has no such references today (grep), so widening the scan root is a direct fix.
    - `[medium]` `[intent_gap]` The epic AC says "disconnect … offers deletion of synced source records", and story AC5(b) asks for it to be wired idempotently (no-op until 54.2). The `<intent-contract>` Never-list excludes it, and the diff has no such affordance. Needs a human decision: ship a no-op affordance now, or defer it to 54.2.
    - `[maybe-false]` `[defer]` "Clearly-scoped consent" has no in-app consent screen; a readiness report flags Outlook consent screens as a UX gap. Grouped with the BH consent row.
    - `[false]` `[reject]` "Scopes exceed minimal `Contacts.Read`." Story AC2 explicitly mandates `Contacts.Read offline_access openid profile User.Read`.
    - `[false]` `[reject]` "A failed attempt leaves a `pending`/`error` entity." Story AC6 explicitly allows `pending`/`error` (never `connected`); half-registration is covered by the load rollback.
    - `[high]` `[bad_spec]` The Outlook card shows even when `MICROSOFT_CLIENT_ID` is unset, and Connect then shows a developer instruction ("Create .env.local…"). Release CI injects only `GOOGLE_CLIENT_ID` (`.github/workflows/optimized-unified-ci-cd.yml:727`), so every packaged build would show a broken integration. The next run must hide the card when unconfigured (e.g. `configured:false` from `outlook:getStatus`), as Calendar does.
    - `[false]` `[reject]` "Story-file items replaced" (token store, state store, typed client, completeOAuth). No observable difference; these are the spec's documented equivalents.
    - `[false]` `[reject]` "Mac Contacts disconnect moved to `invokeDisconnectChannel`." Same behaviour, and the caller keeps the `integrationDisconnectionFailed` fallback.
    - `[low]` `[bad_spec]` Tracking artefacts (story file `Status:`, `sprint-status.yaml` 54-1) were not updated. The next run should flip both when it lands.

### 2026-10-06 — Review pass (run 2)

Reviewed the run-2 diff against baseline `4807d0c1c9def5a4c42cdf3b0e05b321beb7ce34`. No intent_gap or bad_spec entries, so patch and defer were processed normally; the patches went back to the run-2 implementer.

- verdicts: 43 findings — high 0, medium 12, low 23, false 8, maybe-false 0
- findings:
  - **Blind Hunter (13)**
    - `[medium]` `[patch]` Loopback ownership is inferred from the 10-min attempt TTL, but the host auto-stops its server after 5 min (`OAuthRedirectHandler.ts` default `timeout = 300000`). So a retry, or `dispose()`, 5–10 min later can stop another flow's server. Patched: the server counts as ours only within the host window since this service started it, and a test covers the 6-min case.
    - `[false]` `[reject]` carried — Reconnect demotes a connected entity. The UI can't reach it: Connect only appears when not connected.
    - `[low]` `[reject]` carried — A transient keychain throw flips the account to disconnected. `KeychainService.getPassword` swallows errors and returns null, so a throw is rare.
    - `[low]` `[reject]` An unsealed store lets an absent Outlook consent through, via the gate's compatibility branch. That only happens while the startup backfill keeps failing; the renderer gate still requires `hasConsent`, and Gmail behaves the same. The fix would add a per-type parameter.
    - `[low]` `[patch]` `handleCallback` exchanges the code and calls `/me` without consulting the consent gate. Patched: the callback gates first; a refusal marks `error` and stores nothing.
    - `[false]` `[reject]` "Disconnect doesn't cancel an in-flight sign-in." Unreachable: Disconnect is only shown on a connected card, and Connect only on a disconnected one.
    - `[low]` `[reject]` A failed sign-in sends no renderer event, and the pending consent marker lingers. That matches Gmail. The card state is still correct, the browser shows the host's failure page, and the marker is keyed by attempt and harmless. Fixing it needs a new event.
    - `[low]` `[reject]` carried — The status loader drops `reason` and has no stale-response guard.
    - `[low]` `[reject]` The gate wrapper is duplicated between core and Gmail. Removing the duplicate means editing a Gmail plugin file, which the intent forbids, and the predicate itself is shared.
    - `[low]` `[reject]` `stopLoopbackServer` is a host-wide kill switch with no ownership enforcement. Outlook is its only caller, and its one misuse is patched above. A handle-based API would be new public surface.
    - `[low]` `[reject]` English main-process error strings appear in toasts. This is the existing error-toast pattern for every integration, Gmail included. The two developer-facing strings can't be reached from the UI: the card is hidden when unconfigured, and Connect is consent-gated first. Mapping codes to i18n is cross-cutting work.
    - `[false]` `[reject]` "`isAsyncOAuthService` adds nothing." It is the service-id entry point over the integration-type set; the two vocabularies coincide only for async types, so there is no bad outcome.
    - `[low]` `[patch]` Missing tests for the 5–10 min window and for consent revoked before the callback. Covered by the two patches above. The other cited gaps are carried rejects or `false`.
  - **Edge Case Hunter (15)**
    - `[medium]` `[patch]` A retry can stop Gmail's server in the 5–10 min window. Same root cause as the first BH row.
    - `[medium]` `[patch]` `dispose()` can stop another flow's server in the same window. Same root cause.
    - `[medium]` `[patch]` The state TTL is longer than the host loopback timeout. Same root cause.
    - `[false]` `[reject]` "Browser-open failure leaves a previously connected account pending." A connected account can't start Connect from the UI. On first connect, `pending` renders the Connect button, as the matrix says.
    - `[false]` `[reject]` carried — Reconnect while connected, then abandon.
    - `[false]` `[reject]` "Disconnect during an in-flight attempt." Unreachable, as in the BH row.
    - `[low]` `[patch]` Consent revoked between start and callback. Same as the BH callback-gate row.
    - `[low]` `[reject]` carried — No timeout on the token exchange (oauth-core, shared with Gmail).
    - `[low]` `[reject]` carried — Transient keychain throw in `getStatus`.
    - `[low]` `[reject]` carried — Transient keychain throw in `healthCheck`.
    - `[low]` `[reject]` A refresh that returns `OAUTH_REAUTH_REQUIRED` leaves the entity connected. Nothing in 54.1 refreshes (no sync; status uses the offline `isAuthenticated`). Recorded as a residual risk for 54.2.
    - `[low]` `[reject]` Unsealed + absent is allowed. Same as the BH unsealed row.
    - `[low]` `[reject]` (claim) The intent says "no access without consent" but the unsealed branch allows. Same as above.
    - `[low]` `[patch]` (claim) `handleCallback` is not gated. Same as the BH callback-gate row.
    - `[medium]` `[patch]` (claim) The ownership premise fails in the 5–10 min window. Same as the first BH row.
  - **Verification Gap (5)**
    - `[medium]` `[patch]` The `'outlook'` privacy Zod enum is never run through validation. Pre-verified: handler tests call raw handlers. Patched: `safeParse` checks over all six privacy schemas.
    - `[low]` `[patch]` The Mac Contacts consent-blocked stamping was rewritten with no hook-level test. Pre-verified. Patched: a macContacts twin of the outlook consentBlocked test.
    - `[medium]` `[defer]` The app-root mount of `useOutlookOAuthCompleted` is unpinned. Pre-verified; no App render harness exists, and Gmail's mount is equally unpinned.
    - `[medium]` `[defer]` carried — `OutlookPlugin` host registration is unverified. No composition-root harness exists for any plugin.
    - `[medium]` `[patch]` Other — TTL vs host timeout. Same root cause as the first BH row.
  - **Intent Alignment (10)**
    - `[false]` `[reject]` "R1 boundary via core." The intent explicitly says service-backed types and helpers reach the plugin "only through `src/plugins/core`".
    - `[low]` `[patch]` The diff added the literal `Contacts.ReadWrite` in an `IntegrationManifest.ts` comment, against the Never-list's "anywhere in `src/`". Patched: comment reworded. The pre-existing `Calendars.Read` in `MICROSOFT_OAUTH_PROFILE` is untouched because the intent forbids editing it.
    - `[low]` `[patch]` R3: callback not gated. Same as the BH callback-gate row.
    - `[low]` `[reject]` R4: the consent gate runs before the client-id check. That combined state is only reachable by direct IPC, since the card is hidden when unconfigured.
    - `[medium]` `[patch]` R5: ownership inference. Same root cause as the first BH row.
    - `[low]` `[reject]` R6: keychain throw (carried), and later status reads say "OAuth disconnected" after the reconcile, which is the correct post-reconcile state.
    - `[low]` `[reject]` R7: wrapper duplication. Same as the BH duplication row.
    - `[medium]` `[defer]` R8: the `MICROSOFT_CLIENT_ID` define also activates the dormant Microsoft calendar connector, now in packaged builds too. This is the known calendar interplay; the intent forbids touching the calendar plugin.
    - `[medium]` `[defer]` Tests stop at unit level: no e2e linking Connect, the main gate, the loopback and the completion event. Grouped with the composition-root/App-mount gap.
    - `[false]` `[reject]` "Shared renderer rework (disconnect routing, consent-blocked helper, async set) is beyond scope." Not forbidden, all suites are green, and the one unpinned regression risk (Mac stamping) is patched.

## Design Notes

**Inherited from run 1, still valid:**

1. oauth-core is reused, not copied.
2. In-memory state store.
3. No typed IPC client (follow the `integrationStatusChannels.ts` convention).
4. Credentials come via `ctx.secureConfig.getOAuthCredential('microsoft', 'client_id' | 'tenant')`.

**Strict boundary mechanics:**

- Connector types come from `src/plugins/core` re-exports (type-only, which the purity guard allows).
- The consent predicate is reached through `src/plugins/core/activationConsent.ts`. This is core's first runtime import from `src/services`. It is acceptable because core is the sanctioned bridge (ESLint-exempt) and the interlock module is pure with zero imports.
- Do not move `consentInterlock.ts`.
- Gmail and Apple keep their own gates. Migrating them onto the generic gate is out of scope.

**Consent semantics (Gmail parity):**

- With the seal present, an absent `outlook` record means refused. New installs have no grandfather.
- Disconnect revokes no consent.
- 62.5 withdraw-without-disconnect works through the generic `IntegrationConsentRow` once outlook is in `CONSENT_GATED_SERVICE_IDS`.

**Calendar interplay (known, accepted, deferred):**

- With `MICROSOFT_CLIENT_ID` set, the dormant `MicrosoftCalendarConnector` lists a connected `Integration{provider:'outlook'}` as a calendar account.
- It reads `personalflow-microsoft-oauth`, which Outlook never writes, so that calendar sync fails with "No OAuth credentials found". There is no entity mutation.
- Record this in `deferred` during review. Do not touch the calendar plugin.

**Loopback ownership:** stop the server only when this service started it (the `startedLoopback` flag), or when its own live attempt holds it (retry and dispose).

## Verification

**Commands:**

- `npm run typecheck` -- expected: 0 errors
- `npm run lint` -- expected: exit 0
- `npx vitest run tests/unit/plugins tests/unit/architecture tests/unit/hooks tests/unit/shared tests/unit/electron tests/unit/handlers tests/unit/components/settings tests/unit/services/kg/SecureConfigService.test.ts tests/unit/services/kg/IntegrationManifest.test.ts tests/unit/services/kg/ConsentService.test.ts` -- expected: all pass
- `npm run check:components && npm run check:circular` -- expected: pass, baseline file unchanged
- `npm run validate:i18n` -- expected: pass

## Auto Run Result

### Run 2 — done

**Summary:** Story 54.1 is implemented as specified after the owner resolved the run-1 intent gap (strict boundary; delete-synced-data deferred to 54.2; Outlook joins Epic-62 activation consent). The work:

- A new `src/plugins/outlook` plugin with zero `src/services`/`src/repositories` imports. It runs a PKCE public-client loopback OAuth with `Contacts.Read offline_access openid profile User.Read`, keeps tokens in the keychain (`personalflow-outlook-oauth`), and stores a metadata-only `Integration{provider:'outlook'}` entity.
- `outlook:startOAuth` / `getStatus` / `disconnect` channels and an `outlook:oauth:completed` event.
- The main-process consent gate on start, the callback and every token acquisition, via the new generic `src/plugins/core/activationConsent.ts` over the shared `classifyConsentAccess`.
- Full renderer consent participation: consent dialog, deferred confirmation, consent row, manifest, consentBlocked card.
- An app-root completion bridge. The Outlook card is hidden when Microsoft OAuth is unconfigured, and Refresh is routed. Story file and sprint-status set to `review`.

**Files changed:**

- **Outlook plugin (new):**
  - `src/plugins/outlook/**`: plugin, `IDataConnector` connector, handlers, OAuth service, state store, entities, helpers, types.
- **Plugin core:**
  - `src/plugins/core/activationConsent.ts` (new): generic activation-consent gate.
  - `src/plugins/core/types.ts`, `index.ts`: type-only connector re-exports; `OAuthAccess.stopLoopbackServer`.
- **Main process and build:**
  - `src/electron/initialization/integration-services.ts`: registers `OutlookPlugin`; `stopLoopbackServer` bridge.
  - `src/services/kg/privacy/ConsentService.ts`, `IntegrationManifest.ts`, `src/electron/validation/featureSchemas.ts`: `outlook` integration type, scopes, manifest, Zod enum.
  - `src/services/kg/SecureConfigService.ts`: `tenant` key.
  - `electron.vite.config.js`, `.env.example`, `.env.schema`: `MICROSOFT_CLIENT_ID` / `MICROSOFT_TENANT`.
  - `src/shared/ipcChannelAllowlist.ts`: `outlook:` prefix and the shared `OUTLOOK_OAUTH_COMPLETED_EVENT` constant.
  - `src/electron/handlers/securityConfig.ts`: audit channels.
- **Renderer:**
  - `useConsent.ts`, `integrationServiceMapping.ts`, `consentGatedConnectRunner.ts`, `useConsentRecordedToast.ts`, `IntegrationConsentDialog.tsx`: outlook consent participation and the shared async-OAuth set.
  - `useOutlookOAuthCompleted.ts`, `outlookOAuthCompletionStore.ts` (new), `App.tsx`: app-root completion bridge.
  - `useOutlookIntegrationStatus.ts` (new), `useIntegrationStatus.ts`, `integrationStatusChannels.ts`: status, connect/refresh/disconnect routing, consentBlocked stamping.
  - `integrationServices.ts` (new), `useSettingsLogic.ts`, `components/settings/types.ts`: card list, conditional outlook card, `BookUser` icon, `configured` field.
  - `en.json` / `fr.json`: card and `manifest.outlook.*` keys.
- **Tests:**
  - New: 7 outlook plugin test files plus `activationConsent.test.ts` and `useOutlookOAuthCompleted.test.ts`.
  - Updated: consent, manifest, privacy-handler, IntegrationsPanel, detail dialog, hook, allowlist, securityConfig and SecureConfig tests, plus the IPC snapshot.
- **Tracking:** `54-1-connect-a-microsoft-365-account.md`, `sprint-status.yaml`: `review`.

**Review findings (run-2 pass, 43 findings):**

- **Patched (5 entries):**
  - medium: loopback ownership is held only within the host's 5-min window since this service started the server.
  - medium: `safeParse` coverage of the `'outlook'` privacy schemas.
  - low: consent gate at callback time.
  - low: Mac Contacts consentBlocked hook test.
  - low: removed the banned `Contacts.ReadWrite` literal.
- **Deferred (2):** the calendar-connector interplay, and the unpinned composition-root/App-root wiring (see `deferred:`).
- **Rejected:** low and false findings, each with its reason in the Review Triage Log (run 2). They include:
  - unsealed-store compatibility allow (Gmail parity);
  - transient keychain throw (`getPassword` returns null);
  - no failure event (Gmail parity);
  - gate-wrapper duplication (fix would edit a Gmail file, which the intent forbids);
  - English main-process error strings (existing cross-integration pattern);
  - refresh-token revocation (no 54.1 caller);
  - UI-unreachable reconnect/disconnect races.

**Follow-up review recommended:** true. Two medium entries were patched (patched counts: high 0, medium 2, low 3). Named unverified risk: the loopback-ownership patch adds time-window logic (`HOST_LOOPBACK_TIMEOUT_MS` vs the 10-min attempt TTL) that is proven only by its own unit tests, and the full vitest set was not re-run after the patches (owner instruction).

**Verification:**

- Before the patches: typecheck, lint, `check:components` (baseline unchanged), `check:circular` and `validate:i18n` all passed, and the spec's vitest set passed (383 files, 6642 tests). The matrix audit found all 16 I/O rows covered by tests that ran and passed.
- After the patches: typecheck, lint, `check:components` (baseline unchanged), `check:circular` and `validate:i18n` passed again. The implementer ran the edited suites (outlook plugin tests, IntegrationManifest, privacyHandlers, useIntegrationStatus: 346 tests) and they passed. The full spec vitest set was NOT re-run after the patches; the owner chose to skip it.

**Artifact note:** `spec-54-1-attempt-1.patch`, which the run-1 entries reference, was applied in full as run 2's starting point (Code Map, first task) and then removed. Its content is part of the run-2 commit.

**Residual risks:**

- The real Microsoft OAuth round-trip has never been exercised (needs a registered `MICROSOFT_CLIENT_ID`).
- One Outlook Integration entity is reused across different Microsoft accounts, which matters once 54.2 keys data on it.
- A refresh that returns `OAUTH_REAUTH_REQUIRED` does not reconcile the entity (54.2 will be the first caller).
- Main-process error strings in toasts are English.
- The two deferred items above.

### Run 1 — blocked (intent gap)

Status: blocked
Blocking condition: intent gap

**Summary:** Story 54.1 was planned, implemented (36 files, about 4k lines), and passed every verification gate: typecheck, lint, `check:components` with the baseline unchanged, `check:circular`, `validate:i18n`, and the spec's vitest set (196 files, 3391 tests). Every I/O-matrix row was covered by a test that ran. Review then found that this spec's own `<intent-contract>` departs from two explicit epic/story acceptance criteria. A build run may not edit that contract, so the code was reverted and saved as [spec-54-1-attempt-1.patch](spec-54-1-attempt-1.patch). The patch applies cleanly to `4807d0c1c`.

**Unanswered questions (human decision needed):**

1. **Plugin boundary.** The epic AC says "verified by an architecture test, no relative imports into `src/services`". Should `OutlookConnector` meet that literally, by implementing the `IDataConnector` shape through a `PluginContext`-derived type with zero `src/services` imports (shown to be possible: `ConnectorRegistry.register(connector: IDataConnector)`)? Or keep Gmail's relative `BaseDataConnector` import, as the story's Open Q2 recommends and the root CLAUDE.md tolerates?
2. **Delete synced data on disconnect.** The epic AC and story AC5(b) want Disconnect to offer deleting synced source records, wired now as an idempotent no-op until 54.2 writes any. Ship that no-op affordance in 54.1 (needs an `outlook` delete path for `contact_source_records`), or defer it to 54.2 with its first writer?
3. **(Recommended for the same re-plan, not blocking on its own) Activation consent.** Should Outlook join the Epic-62 consent-on-activation registries before 54.2 first reads contacts?

**Must-fix carried into the next run, whatever the answers:**

- Hide the Outlook card when `MICROSOFT_CLIENT_ID` is unconfigured. Release CI does not inject it, so every packaged build would show a broken connector with a developer instruction.
- Route Refresh for `outlook`. Today it calls `outlook:refresh`, which has no handler.
- Self-lockout after a closed browser tab: release Outlook's own stale loopback attempt, and drop the "cancel" wording.
- Single shared constant for `outlook:oauth:completed`, plus an allowlist test.
- Assertions for the audit entries.
- Tighten the tenant pattern.
- Widen the no-EWS scan to `src/**`.
- A distinct card icon.
- A render-level card test.
- Assert the `markError` write in the failed-connected-write test.
- Flip the story file and `sprint-status.yaml` status when the work lands.

**Deferred candidates (not written to `deferred:` because the intent gap made lower triage entries moot):**

- Calendar resolver picks up the Outlook Integration (medium).
- No boot/composition-root test for any plugin (medium).
- Epic-62 consent participation (medium, unverified).

**Files changed by the attempt (now reverted; all in the patch):**

- New plugin `src/plugins/outlook/**` (plugin, connector, handlers, OAuth service, state store, entities, helpers, types).
- `OAuthAccess.stopLoopbackServer` in `src/plugins/core/types.ts`, wired in `integration-services.ts`, which also registers the plugin.
- `SecureConfigService` `tenant` key.
- Vite `define` and `.env.example`/`.env.schema` entries.
- IPC allowlist prefix/event, audit channels, contract snapshot.
- Renderer: `integrationStatusChannels.ts` (status/connect/disconnect helpers), `useIntegrationStatus.ts`, new `useOutlookIntegrationStatus.ts`, `useSettingsLogic.ts` (options-object services plus outlook entry), en/fr i18n.
- 7 new test files under `tests/unit/plugins/outlook/` plus updated hook and SecureConfig tests.

**Residual risks noted for the next run:**

- The Outlook Integration entity is reused across different Microsoft accounts (matters once 54.2 keys data on it).
- The real Microsoft OAuth round-trip was never exercised; it needs a registered app id.
- Three unrelated full-suite failures were seen locally (`ChatMessageRepository`, `OfflineQueue*`) because the shared `better-sqlite3` ABI is built for a different Node version.

**Follow-up review recommended:** false. There was no patch pass; the next run re-plans from the answers above.
