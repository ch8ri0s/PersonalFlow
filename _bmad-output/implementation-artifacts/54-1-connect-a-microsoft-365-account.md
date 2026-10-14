# Story 54.1: Connect a Microsoft 365 Account

Status: done

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

> **Shipped (2026-10-06/07) as specified by [`spec-54-1-connect-a-microsoft-365-account.md`](spec-54-1-connect-a-microsoft-365-account.md), which wins where this file disagrees** — PRs #918, #921, #922, plus the bmad-review follow-up of 2026-10-09 (branch `fix/54-1-review-findings`). Owner decisions of 2026-10-06 superseded these planned items:
>
> - **AC1/AC4, Task 4.1:** strict plugin boundary — zero `src/services`/`src/repositories` imports (type-only included); `OutlookConnector` implements `IDataConnector` from `src/plugins/core` re-exports, no `BaseDataConnector`, every capability `false` until 54.2, `sourceType: 'crm'`.
> - **AC5(b), Task 5.3:** "delete synced Outlook data" deferred to Story 54.2 (its first writer); Disconnect deletes the keychain grant only.
> - **Task 3.1:** oauth-core `OAuthTokenStore`/`OAuthTokenProvider` reused instead of a new `OutlookOAuthTokenStore`.
> - **Task 4.2:** channels are `outlook:startOAuth`, `outlook:getStatus`, `outlook:disconnect` + the `outlook:oauth:completed` event — no `completeOAuth` channel, no typed IPC client (the `integrationStatusChannels.ts` convention).
> - **Task 6.5:** the no-EWS guard lives in `outlook-boundary.test.ts` and covers all of `src/`.
> - **Added:** Outlook joins Epic-62 activation consent end to end; the card is hidden while `MICROSOFT_CLIENT_ID` is unset (DW-4 tracks CI injection).

## Story

As a user with contacts in Outlook,
I want to connect my Microsoft account with clearly-scoped consent,
so that PersonalFLOW can read my Outlook contacts.

**Epic context:** Epic 54 ("Outlook Contacts Sync") adds a Microsoft 365 contacts connector that runs on the **shared sync engine built in Epic 53** (`src/services/kg/sync/`). Story 54.1 is the **connection foundation**: a brand-new `src/plugins/outlook` plugin, a Microsoft-identity-platform OAuth flow (PKCE loopback, mirroring the Gmail/LinkedIn RFC-8252 pattern), secure token storage, an `Integration` entity, and registration in the existing connectors settings panel. **No syncing happens in this story** — delta sync is Story 54.2, resync/photos is 54.3, write-back is 54.4. This story stops at "account connected, tokens stored, connector visible and disconnectable."

**Audience:** Backend (Electron main — new plugin + OAuth service) **and** a thin renderer touch (the connector appears in the existing `IntegrationsPanel`; most of the UI is data-driven and already exists). No new engine code, no new sync-status tables.

**First-of-its-kind flag (read this):** PersonalFLOW has **no existing Microsoft Graph / MSAL / Azure code anywhere** — verified across `src/` and `package.json`. The calendar plugin is Google-only. This story is the **first Microsoft identity integration**. Do NOT assume a Graph client or MSAL is available; do NOT add `@azure/msal-node` or `@microsoft/microsoft-graph-client` unless the Open Questions resolve in favor of it — the Gmail connector uses a **raw `fetch` HTTP client** (`gmailApiClient.ts`) and hand-rolled PKCE helpers, and the privacy/dependency posture (project-context NFR-AR1, minimal deps) favors mirroring that over pulling MSAL. The Microsoft identity platform supports PKCE public clients natively (no `client_secret` for native/desktop apps — a key difference from Google Desktop OAuth, which forces a client_secret).

**Scope boundary (non-negotiable, NFR-AR9):** Graph only. The **only** Microsoft endpoints this plugin ever touches are `https://login.microsoftonline.com/*` (identity) and `https://graph.microsoft.com/*` (data). **NO EWS, NO Outlook REST (`outlook.office.com/api`), NO `outlook.office365.com`** anywhere — EWS blocking begins 2026-10-01. An architecture test asserts this (AC7).

**Scope boundary (v1 read-only, FR-AR47):** The requested scope is `Contacts.Read` — **read-only**. `Contacts.ReadWrite` is requested ONLY at write-back enable-time in Story 54.4, and is default-off. Do not request write scope here.

## Acceptance Criteria

1. **AC1 — New `src/plugins/outlook` plugin respecting the plugin boundary (ADR-011).** Create an `OutlookPlugin` class in `src/plugins/outlook/index.ts` implementing the `Plugin` interface from `src/plugins/core/types.ts` (`name = 'outlook'`, `onLoad`, `onUnload`, `healthCheck`). It accesses core services **exclusively via `PluginContext`** — NO relative or absolute imports from `src/services/…` or `src/repositories/…` (ESLint blocks absolute-path imports; relative `../services/…` imports are ALSO forbidden by convention even though lint allows them — project-context). Verified by an **architecture test** (AC7). All Outlook plugin files carry the commercial license header `// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial` (mirroring Gmail/LinkedIn/Apple plugins).

2. **AC2 — OAuth with PKCE against the Microsoft identity platform, `Contacts.Read` scope.** Connecting from Settings runs an authorization-code-with-PKCE (S256) flow (RFC-8252) using the **system browser** (`ctx.electron.openExternalUrl`) and a **loopback redirect** (`ctx.oauth.startLoopbackServer({ port: 0, host: '127.0.0.1' })` + `ctx.oauth.registerCallback(state, …)`). Authorize endpoint `https://login.microsoftonline.com/{tenant}/oauth2/v2.0/authorize`, token endpoint `.../oauth2/v2.0/token`. Requested scopes: exactly `Contacts.Read offline_access openid profile User.Read` — read-only per FR-AR47 (`offline_access` for the refresh token, `User.Read` for the account display email in the connector card). **No `client_secret`** (Microsoft native/public client + PKCE — unlike Gmail's Google-Desktop client_secret requirement).

3. **AC3 — Tokens stored via the existing secure token-store pattern; NEVER in the entity.** Access + refresh tokens are persisted through `ctx.secureStorage` (OS keychain: `getPassword`/`setPassword`/`deletePassword`), in an `OutlookOAuthTokenStore` mirroring `GmailOAuthTokenStore`. The `Integration` entity stores **metadata only** (`provider: 'outlook'`, `status`, `user_email`, `user_id`, `authorized_at`, `scopes`, `tenant`) — **no tokens, no client_secret**, matching the Gmail pattern exactly. Token refresh uses the stored `refresh_token` with single-flight dedup (mirror `GmailOAuthService.getValidAccessToken`'s `refreshPromise` map).

4. **AC4 — Connector registers in the existing connectors settings panel with i18n + a11y (NFR-AR6).** An `OutlookConnector extends BaseDataConnector` with `ConnectorMetadata` (`name: 'outlook'`, `displayName: 'Outlook'`, `sourceType: 'email'` or a new `'contacts'` type if the union allows, `authMethod: 'oauth2'`, `capabilities.supportsIncrementalSync: true`) is registered via `ctx.connectorRegistry.register(connector)` in `onLoad`. It surfaces in `IntegrationsPanel` through the existing `useConnectors` discovery — Connect/Disconnect buttons, status, and account email render with **no hardcoded strings** (all via `useTranslation()` keys added to `en.json` + `fr.json`) and meet the dialog/button a11y checklist (icon-only buttons `aria-label`, `DialogDescription` on any new dialog).

5. **AC5 — Disconnect revokes local tokens and offers deletion of synced source records.** Disconnecting: (a) best-effort revokes/clears local tokens (`OutlookOAuthTokenStore.delete` via `ctx.secureStorage.deletePassword`) — note Microsoft has **no token-revocation endpoint equivalent to Google's**; local deletion is the operative step, plus flipping the `Integration` status to `'disconnected'` with `disconnected_at`; (b) surfaces the existing "delete synced data?" affordance so the user can remove Outlook **source records** (the raw-layer records land in Story 54.2 — in 54.1 this is wired to remove zero-or-N records idempotently; if none exist yet it is a no-op that does not error). Mirror `GmailOAuthService.disconnect` + the IntegrationsPanel reset-imports confirmation dialog.

6. **AC6 — Cancelled or failed OAuth leaves NO partial connector state.** If the user closes the browser, denies consent, the loopback times out, or token exchange fails: **no tokens are stored, no half-registered connector remains, the loopback server is stopped, and any `Integration` entity created for the attempt is left in `'pending'`/`'error'` (never `'connected'`)** — never a state the UI reads as connected. Follow the `GmailPlugin.rollbackLoad` + `GmailOAuthService.startOAuthFlow` cleanup discipline (`stopLoopbackServer()` in the catch; `unregisterCallback(state)`). Plugin `onLoad` that partially registers then throws must roll back all `registeredChannels` and the connector registration (mirror `GmailPlugin.rollbackLoad`).

7. **AC7 — No EWS / Outlook-REST anywhere; boundary + no-EWS proven by tests (NFR-AR9, ADR-011).** Two guard tests: (a) an **architecture/boundary test** asserting `src/plugins/outlook/**` contains no imports from `src/services/` or `src/repositories/` (extend the existing plugin-boundary architecture test if one exists — search `tests/**` for the ADR-011 boundary test the epic references); (b) a **no-EWS test** asserting the Outlook source tree contains no reference to `outlook.office.com/api`, `outlook.office365.com`, `EWS`, or `Exchange.asmx`, and every outbound base URL is `login.microsoftonline.com` or `graph.microsoft.com`.

8. **AC8 — Health check + status are keychain-aware (no stale "connected").** `healthCheck()` returns `{ ok: true }` with a connected/not-connected message derived from **both** the `Integration.status` flag AND whether a usable token blob still exists in the keychain — if the entity says `'connected'` but the keychain blob is gone (OS keychain reset / external revoke), reconcile the entity to `'disconnected'` so the UI prompts reconnect. This is a known, previously-shipped bug class for Gmail (`reconcileMissingCredentials` + MEMORY.md "gmail:getStatus keychain-aware"). Implement the same reconciliation for Outlook from day one.

9. **AC9 — OAuth app credentials sourced the same way Gmail's are.** The Microsoft **application (client) id** and **tenant** are read via the existing `ctx.secureConfig.getOAuthCredential('outlook', …)` / `SecureConfigService` path (or the same Vite `define`-injected env pattern Gmail uses — verify which). Fail fast with a clear, actionable error (like `GmailOAuthService`'s empty-`client_id` guard) if the client id is unset, telling the developer exactly which env var / config to set. Do NOT hardcode a client id in source.

10. **AC10 — No sync, no engine wiring, no delta in this story.** Story 54.1 does NOT call `contactFolders/delta`, does NOT construct a `SyncEngine`, does NOT persist any `deltaLink`, does NOT write source records. It stops at a connected account with valid, refreshable tokens and a visible connector. The Graph contacts client, folder enumeration, and engine wiring are Story 54.2.

## Tasks / Subtasks

- [ ] **Task 1 — Scaffold the Outlook plugin** (AC: 1, 6)
  - [ ] 1.1 Create `src/plugins/outlook/index.ts` with `OutlookPlugin implements Plugin` (commercial license header). Mirror `src/plugins/gmail/index.ts` structure: nullable private fields (`_oauthService`, `_connector`, `context`), `registeredChannels: string[]`, `onLoad`/`onUnload`/`healthCheck`, and a private `rollbackLoad(ctx)` that unregisters channels + the connector and nulls all fields.
  - [ ] 1.2 In `onLoad`: build the OAuth service, register the connector on `ctx.connectorRegistry`, register IPC handlers via `ctx.ipcFactory` (Task 4), accumulating channel names into `registeredChannels`. Wrap in try/catch → `rollbackLoad` + rethrow (mirror Gmail).
  - [ ] 1.3 Register `OutlookPlugin` in `src/electron/initialization/integration-services.ts` — where `new GmailPlugin()`, `new LinkedInPlugin()`, `new AppleContactsPlugin()`, `new CalendarPlugin()` are registered and `pluginRegistry.loadAll((pluginName) => <full PluginContext>)` composes the context. Add `pluginRegistry.register(new OutlookPlugin())` alongside; the enable/disable gate is `settings.get('enabled')` per `PluginRegistry.loadAll` (default enabled).

- [ ] **Task 2 — Microsoft OAuth service (PKCE, loopback)** (AC: 2, 3, 6, 9)
  - [ ] 2.1 Create `src/plugins/outlook/services/oauth/OutlookOAuthService.ts` mirroring `GmailOAuthService`. Methods: `startOAuthFlow()`, `handleCallback(code, state)`, `refreshTokens(integrationId)`, `getValidAccessToken(integrationId)` (single-flight `refreshPromise` map), `isAuthenticated(integrationId)`, `hasStoredCredentials(integrationId)`, `disconnect(integrationId)`, `reconcileMissingCredentials(integrationId)`.
  - [ ] 2.2 Create `src/plugins/outlook/services/oauth/outlookOAuthHelpers.ts` — pure helpers: `generateCodeVerifier`, `generateCodeChallenge` (S256), `generateSecureToken` (reuse the exact crypto approach from `gmailOAuthHelpers.ts` — copy, do not import across the plugin boundary), `buildOutlookAuthUrl(config, state, codeChallenge)`, `exchangeCodeForTokens(code, config, codeVerifier)`, `performOutlookTokenRefresh(refreshToken, config)`, `getOutlookUserInfo(accessToken)` (calls `GET https://graph.microsoft.com/v1.0/me` → `userPrincipalName`/`mail`, `id`, `displayName`), `buildOutlookOAuthConfig(creds)`. **No client_secret** in the token request bodies (public client + PKCE).
  - [ ] 2.3 Endpoints: authorize `https://login.microsoftonline.com/{tenant}/oauth2/v2.0/authorize`, token `https://login.microsoftonline.com/{tenant}/oauth2/v2.0/token`. Default `tenant = 'common'` (personal + work/school accounts); make it configurable via `secureConfig`. Scope string: `Contacts.Read offline_access openid profile User.Read`.
  - [ ] 2.4 Reuse `ctx.oauth` (the host `OAuthAccess` capability) for loopback + callback registration — do NOT import `src/electron/oauth/OAuthRedirectHandler` directly (boundary). Reuse the state-store pattern (`GmailOAuthStateStore`) for the in-flight `{ code_verifier, integration_id, expires_at }` — create `OutlookOAuthStateStore.ts` mirroring it (Setting-entity-backed, 10-min TTL).
  - [ ] 2.5 Fail-fast config guard (AC9): if the resolved application client id is empty, throw a clear error naming the env/config key to set (copy the shape of `GmailOAuthService`'s guard).

- [ ] **Task 3 — Token store + Integration entity** (AC: 3, 5, 8)
  - [ ] 3.1 Create `src/plugins/outlook/services/oauth/OutlookOAuthTokenStore.ts` mirroring `GmailOAuthTokenStore` — `store(integration_id, tokens)`, `get(integration_id)`, `delete(integration_id)` over `ctx.secureStorage`. Keychain service constant `OUTLOOK_OAUTH_KEYCHAIN_SERVICE = 'personalflow-outlook-oauth'` (Gmail uses `'personalflow-gmail-oauth'`). `secureStorage` is Electron **safeStorage** under the hood (`src/utils/keychain.ts`), not keytar — same `getPassword`/`setPassword`/`deletePassword` shape. Tokens = `{ access_token, refresh_token, expires_at, scope }` serialized as JSON.
  - [ ] 3.2 Integration-entity provisioning helpers (`outlookOAuthEntities.ts`): `resolveIntegrationEntity` (reuse existing `type:'Integration', properties.provider:'outlook'` or create), `createConsentEntity`, `revokeConsent` — mirror `gmailOAuthEntities.ts`. Entity holds metadata only; `status` transitions `pending → connected` (on successful callback) / `disconnected` / `error`.
  - [ ] 3.3 `reconcileMissingCredentials` flips a stale `'connected'` entity to `'disconnected'` when the keychain blob is absent (AC8).

- [ ] **Task 4 — Connector + IPC handlers** (AC: 4, 5)
  - [ ] 4.1 Create `src/plugins/outlook/OutlookConnector.ts extends BaseDataConnector` with `ConnectorMetadata` (see AC4). `authenticate()` delegates to `OutlookOAuthService.startOAuthFlow`; `isAuthenticated()`, `disconnect()` delegate too. `fetchData`/`extractContacts`/`extractInteractions` can be minimal/no-op stubs in 54.1 (contact fetching is 54.2) — but do NOT leave a misleading "supported" capability that returns fake data; return `[]`/empty results with a `TODO(Story 54.2)` comment (avoid the zombie-feature anti-pattern — MEMORY.md).
  - [ ] 4.2 Create `src/plugins/outlook/handlers/outlookHandlers.ts` exporting `registerOutlookHandlers(factory, services): string[]` (returns the registered channel names, mirroring `registerGmailHandlers`). **Channel naming: bare `outlook:*`, NOT `kg:outlook:*`** — connector plugins use the per-plugin colon convention (`gmail:*`, `linkedin:*`); only core KG channels use `kg:*` and the generic registry uses `connector:*`. Minimum channels for 54.1: `outlook:startOAuth`, `outlook:completeOAuth`, `outlook:disconnect`, `outlook:getStatus` (keychain-aware, AC8) — mirror Gmail's `gmail:startOAuth`/`gmail:completeOAuth`/`gmail:disconnect`/`gmail:getStatus`. Snake_case payloads; typed IPC client added under `src/renderer/src/ipc/clients/`.
  - [ ] 4.3 Register the handlers through `ctx.ipcFactory` in `onLoad`, accumulating the returned channel names into `registeredChannels` for `onUnload`/`rollbackLoad` cleanup (exactly as Gmail does). Update the handler registration-count test and any IPC contract-integrity snapshot in the same PR (a new channel set turns those tests red — verify the snapshot diff is ONLY your new `outlook:*` channels).

- [ ] **Task 5 — Renderer surfacing** (AC: 4)
  - [ ] 5.1 Add the Outlook connector to the static service list in `src/renderer/src/pages/settings/useSettingsLogic.ts` (where `id: 'gmail'`, `id: 'linkedin'`, `id: 'macContacts'` are defined) with an `icon` and i18n label keys. Add a branch/`data-testid` in `src/renderer/src/components/settings/panels/IntegrationCard.tsx` (which switches on `id`) for `'outlook'`. `IntegrationsPanel.tsx` renders the card via `services.map`; `useConnectors` (`connector:list`/`connector:stats`) also surfaces it from `ConnectorMetadata`.
  - [ ] 5.2 Add i18n keys for `outlook` connect/disconnect/status/account-email to `src/renderer/src/i18n/locales/en.json` + `fr.json` (both — the grep showed `graph.microsoft` strings already exist in the locale files; check whether Outlook keys are partially present and extend, don't duplicate).
  - [ ] 5.3 Wire Connect/Disconnect to the `kg:outlook:*` typed IPC client. Disconnect reuses the existing reset/delete-synced-data confirmation dialog (AC5).

- [ ] **Task 6 — Tests** (AC: 1–9)
  - [ ] 6.1 `tests/unit/plugins/outlook/OutlookOAuthService.test.ts` — PKCE challenge generation, auth-URL contains `Contacts.Read`+`offline_access`+PKCE params and NO `client_secret`, token exchange, single-flight refresh dedup, `reconcileMissingCredentials` flips stale connected→disconnected, disconnect deletes keychain blob.
  - [ ] 6.2 `tests/unit/plugins/outlook/OutlookPlugin.lifecycle.test.ts` — `onLoad` registers connector + channels; a mid-load throw rolls back (no leaked channels/connector); `onUnload` cleans up; `healthCheck` keychain-aware.
  - [ ] 6.3 `tests/unit/plugins/outlook/OutlookConnector.test.ts` — metadata shape, authenticate delegates, disconnect delegates.
  - [ ] 6.4 `tests/unit/plugins/outlook/outlook-boundary.test.ts` (AC7a) — no `src/services`/`src/repositories` imports under `src/plugins/outlook/**`. Prefer extending the existing ADR-011 plugin-boundary architecture test.
  - [ ] 6.5 `tests/unit/plugins/outlook/outlook-no-ews.test.ts` (AC7b) — assert the source tree references only `login.microsoftonline.com` / `graph.microsoft.com`, never EWS / Outlook-REST hosts.
  - [ ] 6.6 Native-module-free (project-context): mock `ctx.secureStorage`, `ctx.oauth`, `fetch`. No real keychain, no real network.

### Review Findings

Code review 2026-10-08 (bmad-code-review, `full` mode, governed by `spec-54-1-connect-a-microsoft-365-account.md`). Diff: `4807d0c1c..f41f55a07` (origin/dev), limited to the files of the seven 54.1 commits: #918 (0e540262e, 0d94da3f4, df2aa7af1, 170aa3bcd, 234b73d2b) and the follow-ups #921 (60a2db548) and #922 (56e3e1648). 66 files, +6,797 / −178. Layers: Blind Hunter, Edge Case Hunter, Verification Gap, Acceptance Auditor; none failed. 39 raw findings, grouped into 32 entries (7 same-root-cause duplicates merged): 1 decision-needed (resolved to patch 2026-10-09), 7 patch, 3 defer, 22 rejected.

All 7 patches were applied 2026-10-09 on branch `fix/outlook-54-1-review-followups`. Verification: typecheck, full lint (including the complexity pass) and `check:circular` all pass. Prettier is clean. Running `npx vitest run tests/unit/{oauth,plugins,architecture,shared,hooks}` plus the new App test passes 227 files (3543 tests). The two remaining Gmail suites that touch the changed code pass 49 tests. Each new guard test was mutation-checked: it goes red when the fix is reverted (Gmail busy-catch, host default timeout, App mount, value re-export). Line references are against `f41f55a07`.

- [x] [Review][Patch] (medium) Cross-plugin loopback kill: Gmail's busy path stops Outlook's server, and Outlook then stops Gmail's [src/plugins/gmail/services/oauth/GmailOAuthService.ts:268] — **Resolved 2026-10-09 (Olivier): option (a)**, so Gmail's catch stops only a server it started. Originally decision-needed: `GmailOAuthService.startOAuthFlow`'s `catch` calls `stopLoopbackServer()` unconditionally (`src/plugins/gmail/services/oauth/GmailOAuthService.ts:268`), including when `startLoopbackServer` threw "Loopback server already running" because Outlook holds the slot. Clicking Gmail Connect during an Outlook sign-in therefore kills Outlook's server. Outlook's `holdsLoopback()` (`src/plugins/outlook/services/oauth/OutlookOAuthService.ts:518`) still returns true for up to 5 min (its attempt is live and `loopbackStartedAt` is recent). Gmail's retry then starts a fresh server, and the next Outlook Connect takes the busy→retry branch, abandons its attempt, and stops Gmail's live server. This breaks the `OAuthAccess.stopLoopbackServer` contract ("only call this from a flow that itself started the server"), and it is the exact risk the spec named as unverified (`followup_review_recommended`). Options: (a) track a `startedLoopback` flag in Gmail's catch, as Outlook does — a two-line Gmail edit, but the 54.1 spec's Never-list forbids editing Gmail files; (b) make the host hand out an ownership handle (or expose the current redirect URI on `OAuthAccess`) and stop only by handle — closes it for every plugin, but adds host API surface; (c) accept and defer. Sources: blind-hunter + edge-case-hunter (two findings, one of them a claim check on 0e540262e).
- [x] [Review][Patch] (medium) Outlook hard-codes two host loopback internals with nothing binding them to the host — `LOOPBACK_BUSY_MESSAGE` and `HOST_LOOPBACK_TIMEOUT_MS` duplicate `OAuthRedirectHandler`'s busy text and 300000 ms default (`src/electron/oauth/OAuthRedirectHandler.ts:144,148`). Every Outlook test fakes the host with the same literals, so a host change silently breaks busy detection or the ownership window. Move both into one `src/shared/` constant imported by both sides, and add a fake-timer host test for the default auto-stop. (If the decision above picks option (b), only the busy-message half remains.) [src/plugins/outlook/services/oauth/OutlookOAuthService.ts:86]
- [x] [Review][Patch] (medium) Nothing verifies that the app root mounts the Outlook completion bridge — removing `useOutlookOAuthCompleted()` from `App.tsx` leaves every test green, because the hook tests call it in isolation. AC2 (card refresh on any route, success toast, consent confirmation) depends on it. App.tsx is 49 lines, so a happy-dom render test with mocked routes that emits `outlook:oauth:completed` is cheap, and it can cover the Gmail twin too. Closes the App-mount half of DW-3. [src/renderer/src/App.tsx:29]
- [x] [Review][Patch] (low) `.env.example` registration instructions produce a redirect mismatch — the real redirect is `http://127.0.0.1:<port>/callback`. Entra ignores the port for loopback URIs but matches the path, so the URI to register is `http://127.0.0.1/callback`, and a `127.0.0.1` http URI can only be added through the app manifest (`replyUrlsWithType`), not the portal form. Following "a http://127.0.0.1 loopback redirect" yields AADSTS50011. 54.2 live testing will hit this first. [.env.example:15]
- [x] [Review][Patch] (low) `types-purity` misses value re-exports — the guard filters `import` lines only, so a non-type `export { X } from '../../services/...'` in `core/types.ts` passes. `outlook-boundary.test.ts` trusts all of `src/plugins/core/**`, so that line would carry a runtime services import into the strict-boundary plugin undetected. Extend the filter to `export … from` lines that are not `export type`. [tests/unit/plugins/core/types-purity.test.ts:20]
- [x] [Review][Patch] (low) ADR-0040 (strict plugin boundary via `src/plugins/core` re-exports + generic consent gate) was never committed — "Status: Accepted, PR #918", written 2026-10-06, but it sits untracked in the main checkout and is absent from dev. Commit it (and mention the #921/#922 reconnect semantics). [docs/05-implementation/adr/0040-strict-plugin-boundary-via-plugins-core-reexports-and-generic-consent-gate.md]
- [x] [Review][Patch] (low) Entity module header still describes the pre-#921 lifecycle — it says a flow start sets `pending` and a failure sets `error`, but since 60a2db548 a `connected` entity stays `connected` through a reconnect start and a failed reconnect. 54.2 will build on this module. Update the header. Note: the spec's I/O matrix ("User denies → `error`", "Exchange or `/me` fails → `error`") and its status-lifecycle rule carry the same drift, and no Spec Change Log entry records #921/#922 — amending the spec is the owner's call. [src/plugins/outlook/services/oauth/outlookOAuthEntities.ts:9]
- [x] [Review][Defer] (medium) Plugin registration and the `MICROSOFT_CLIENT_ID` build define are unverified [src/electron/initialization/integration-services.ts:135] — deferred: already tracked as DW-3 (needs an `initializeIntegrationServices` harness; same gap for every plugin and for the `GOOGLE_*` defines). Re-confirmed by the Verification Gap layer.
- [x] [Review][Defer] (low) The consent manifest's "accessed" list is narrower than what `Contacts.Read` exposes [src/services/kg/privacy/IntegrationManifest.ts:159] — deferred: correct for 54.1 (nothing is read yet). Graph contacts also carry addresses, birthday, `personalNotes`, `spouseName`, `children` and IM addresses, so 54.2 must either `$select` only the disclosed fields (pinned by a test) or widen the manifest in the same change.
- [x] [Review][Defer] (low) This story file is stale beyond its Status line [_bmad-output/implementation-artifacts/54-1-connect-a-microsoft-365-account.md:45] — deferred: every Task checkbox is unchecked and the Dev Agent Record / File List are empty; the implementation record lives in `spec-54-1-…md` (Auto Run Result). Fill the record or point it at the spec when 54.2 picks this up.

#### Rejected

- `false` — `getOutlookIntegration` can adopt a calendar-granted `Integration{provider:'outlook'}` row (blind-hunter): no code outside the Outlook plugin creates such a row (no Microsoft calendar connect flow exists). The ledger already records the future-wiring constraint (spec-dw-2 entry after DW-3).
- `false` — Outlook unreachable in shipped builds / `MICROSOFT_TENANT` only half-applied (blind-hunter): the hidden card without a client id is spec-mandated ("Packaged builds do not inject it today"), and the `common` tenant lives in the dormant calendar profile, which the spec forbids editing.
- `false` — Revoke-consent dialog shows Gmail wording for Outlook (blind-hunter): `revokeConfirmExportOrDeleteGmail` reads "You can export or delete that data at any time from Contacts → Export…", which is provider-neutral. The spec checked this.
- `false` — DW-2 edits calendar code and adds `Calendars.Read` against the 54.1 Never-list (acceptance-auditor): those edits are governed by the separate, owner-approved `spec-dw-2-…md`, and `Calendars.Read` already existed in `src/` (`MICROSOFT_OAUTH_PROFILE`) before this change.
- `false` — The src-wide `Contacts.ReadWrite`/`Calendars.Read` ban has no guard (acceptance-auditor): spec task (d) deliberately scopes the literal check to the Outlook tree. A src-wide check would fail on pre-existing `MICROSOFT_OAUTH_PROFILE`, which the spec forbids editing.
- `false` — The "client id unset" matrix row only holds when consent is granted (acceptance-auditor): the spec requires the consent gate as `startOAuthFlow`'s first step, so `CONSENT_REQUIRED` winning is the specified order. The card is hidden when unconfigured anyway.
- `low` — Disconnect can be undone by a callback already exchanging its code (blind-hunter + edge-case-hunter ×2, incl. a claim check on 56e3e1648): `handleCallback` forgets its state on entry, so `disconnect()` cannot cancel a callback mid exchange/`/me`. Not reachable from the UI: Connect appears only on a non-connected card and the detail dialog has no reconnect, so Disconnect is never on screen during a callback. The window is seconds, and the fix adds cancellation state. 56e3e1648's claim holds for the pre-callback window only.
- `low` — Unsealed store + absent Outlook consent → allow (blind-hunter + acceptance-auditor): reachable only by direct IPC (`connector:authenticate`, whose `useConnectors` consumer no component uses, or `outlook:startOAuth`), because the renderer requires `hasConsent` first. Carried rejection from run 2; the fix adds a per-type strict-mode parameter.
- `low` — `disconnect`/reconcile write to any entity id (blind-hunter + edge-case-hunter): only `connector:disconnect` forwards a caller-supplied id, it has no UI consumer, and the same-trust renderer can already update entities directly. The fix adds a guard.
- `low` — Gmail's consent gate not migrated onto the generic gate (blind-hunter): the spec's Design Notes put it out of scope and its Never-list forbids editing Gmail. The predicate itself is shared; the harm is wrapper drift, and the fix is a refactor.
- `low` — Failure/reconnect `reason` and a failure event never reach the card (blind-hunter): carried from runs 1–2 (Gmail parity). The browser shows the host's failure page, and the fix needs a new event and state.
- `low` — No stale-response guard on `loadOutlookStatus` (blind-hunter): carried from runs 1–2. Needs an older local `getStatus` to resolve after a newer one; the fix adds ref machinery.
- `low` — The DW-2 scope invariant is only a comment (blind-hunter): it trips only if the Outlook flow requests `Calendars.Read`, which v1 forbids and 54.4 does not plan.
- `low` — Entity records requested scopes, not granted ones (blind-hunter): Microsoft consent is all-or-nothing per request, and nothing in 54.1 uses the grant. 54.2 handles a 403 at first read.
- `low` — Copy-paste Outlook completion store/bridge, plus the `isAsyncOAuthService` alias (blind-hunter): the spec asked for the Gmail twin, and the alias was ruled harmless in run 2. Generalizing is a refactor.
- `low` — `requireOAuthAttemptId` message lost its capital and is untranslated (blind-hunter): reachable only if `startOAuth` returns success without a state (a main-process contract bug), and the string was English before.
- `low` — A failed keychain read flips a connected account to disconnected (edge-case-hunter): `KeychainService.getPassword` returns null on any error, so a failed read looks "absent". But the store is safeStorage-backed and memory-cached after the first load, so a transient failure is rare. Carried rejection; the fix adds a tri-state.
- `low` — No timeout on the `/token` exchange (edge-case-hunter): pre-existing oauth-core behaviour shared with Gmail; carried.
- `low` — Connected but now unconfigured → card hidden, cannot disconnect (edge-case-hunter): needs a build that injects the client id followed by one that drops it (developer-only).
- `low` — Refresh uses the env tenant instead of the entity's (edge-case-hunter): nothing refreshes in 54.1; carried from run 1.
- `low` — `onUnload` stops at the first throwing `unregister` (edge-case-hunter): needs `ipcFactory.unregister` to throw; refs are still reset by the `finally`.
- `low` — The spec's `deferred:` list is stale after DW-2 landed (acceptance-auditor): the fix edits the spec under review.

## Dev Notes

### Why mirror Gmail, not invent

The Gmail plugin already solved every hard problem this story faces: PKCE loopback OAuth, keychain token storage separate from the entity, single-flight refresh, stale-credential reconciliation, plugin lifecycle with rollback, connector registration, and settings-panel surfacing. Story 54.1 is **"Gmail OAuth, retargeted at Microsoft identity + Graph."** Copy the structure file-for-file; the deltas are: (a) Microsoft endpoints, (b) `Contacts.Read` scope, (c) **no client_secret** (public PKCE client), (d) Graph `/me` for user info, (e) no server-side token revocation endpoint (local delete only).

### The Microsoft-vs-Google OAuth deltas (get these right)

- **Public client, no secret.** Microsoft native apps use PKCE public clients — the token request has NO `client_secret`. Gmail's flow carries a `client_secret` because Google Desktop OAuth mandates it. Do NOT copy the client_secret handling from Gmail; drop it.
- **Tenant in the path.** `{tenant}` = `common` (personal MS + work/school), `consumers` (personal only), `organizations` (work/school only), or a specific tenant GUID. Default `common`; make it config-driven.
- **No revoke endpoint.** Google has `https://oauth2.googleapis.com/revoke`. Microsoft does not offer an equivalent per-token revoke for this flow — disconnect = delete local tokens + flip entity status. Document this in a code comment so no one hunts for a revoke call.
- **User info via Graph.** `GET https://graph.microsoft.com/v1.0/me` → `mail` (may be null for some accounts; fall back to `userPrincipalName`), `id`, `displayName`. This is the account email shown in the connector card.
- **Loopback works.** Microsoft supports `http://127.0.0.1:PORT` loopback redirects for public clients — reuse `ctx.oauth.startLoopbackServer` exactly as Gmail does. (Custom-scheme redirect is the alternative; loopback matches existing infra, prefer it.)

### Reuse map (copy the pattern, respect the boundary)

- **Copy (don't import across plugins):** `src/plugins/gmail/services/oauth/*` — `GmailOAuthService.ts`, `gmailOAuthHelpers.ts`, `GmailOAuthTokenStore.ts`, `GmailOAuthStateStore.ts`, `gmailOAuthEntities.ts`, `gmailOAuthTypes.ts`. These are the templates. Create Outlook siblings; do not `import` Gmail files into Outlook (both are separate commercial plugins; cross-plugin imports are wrong).
- **Reuse via context (allowed):** `ctx.oauth` (loopback + callback), `ctx.secureStorage` (keychain), `ctx.secureConfig` (client id/tenant), `ctx.electron.openExternalUrl` (system browser), `ctx.connectorRegistry`, `ctx.ipcFactory`, `ctx.entityService`/`ctx.settingsService` (Integration entity).
- **Extend (shared, EUPL):** `BaseDataConnector` (`src/services/kg/integrations/connectors/BaseDataConnector.ts`) + `ConnectorMetadata`/`ConnectorRegistry` types (`.../connectors/types.ts`, `ConnectorRegistry.ts`). These are the connector contract; the Outlook plugin extends the class (type-only + the base via context is how Gmail does it — GmailConnector imports `BaseDataConnector` directly; note Gmail's connector file imports from `src/services/…` — that import is the connector-base exception. Confirm whether the boundary test whitelists `BaseDataConnector`; if not, the connector base must come through context. **Check GmailConnector's imports and match exactly** — it imports `BaseDataConnector` and connector `types` directly, so the boundary rule evidently permits the connector base. Mirror that.)
- **Do NOT touch:** any `src/services/kg/sync/` engine file (that's 54.2+ wiring, and never modified per ADR-E2), any Gmail/LinkedIn/Apple plugin file, the calendar plugin.

### Where OAuth app credentials come from

Gmail reads `GOOGLE_CLIENT_ID`/`GOOGLE_CLIENT_SECRET` via Vite `define` at build time (`buildGmailOAuthConfig`) AND `SecureConfigService.getOAuthCredential`. For Outlook, add a `MICROSOFT_CLIENT_ID` (application/client id) and optional `MICROSOFT_TENANT` following the same mechanism — verify whether the runtime path is env-via-Vite-define or `secureConfig` and match Gmail. **Vite `define` injects `''` for an unset env var** (MEMORY.md) — hence the fail-fast empty-id guard (AC9). No client_secret env is needed (public client).

### Naming conventions (project-context)

- Backend/SQL/IPC payloads + Zod fields: **snake_case** (`user_email`, `integration_id`, `refresh_token`, `authorized_at`, `tenant`).
- TS class methods / value-object fields: **camelCase**.
- IPC auto-transforms snake↔camel (`createIPCClient`); renderer methods are camelCase.
- Files: PascalCase for classes (`OutlookOAuthService.ts`, `OutlookConnector.ts`), camelCase for pure-function modules (`outlookOAuthHelpers.ts`).
- Product name **PersonalFLOW** (capital FLOW) in any user-facing string.

### Testing strategy

- Pure unit tests, native-module-free: mock `ctx.secureStorage`, `ctx.oauth`, and global `fetch`. No real keychain, no real Microsoft network calls.
- The **two guard tests (AC7)** are the load-bearing ones for the epic's headline constraints (no-EWS, plugin boundary). Pin them; a reviewer should see them and immediately trust the boundary.
- Follow the Gmail OAuth test suite as a template for what to assert (auth-URL params, PKCE, refresh dedup, reconciliation).
- No `--coverage` on any blocking renderer suite (project-context).

### What this story does NOT do (PR-review clarity)

- ❌ No `contactFolders`/`contacts/delta` calls, no folder enumeration — Story 54.2.
- ❌ No `SyncEngine` construction, no `SyncConnector` implementation, no `deltaLink` persistence — Story 54.2.
- ❌ No raw source-record writes, no KG contact creation — Story 54.2.
- ❌ No photos, no resync path, no `410` handling — Story 54.3.
- ❌ No `Contacts.ReadWrite`, no write-back — Story 54.4.
- ❌ No new sync-status table (that's Epic 53's `sync_status`, already shipped).
- ❌ No `@azure/msal-node` / `@microsoft/microsoft-graph-client` dependency unless Open Q1 says otherwise.

### Project Structure Notes

Files to CREATE (all commercial license header):

- `src/plugins/outlook/index.ts` — `OutlookPlugin`
- `src/plugins/outlook/OutlookConnector.ts`
- `src/plugins/outlook/services/oauth/OutlookOAuthService.ts`
- `src/plugins/outlook/services/oauth/outlookOAuthHelpers.ts`
- `src/plugins/outlook/services/oauth/OutlookOAuthTokenStore.ts`
- `src/plugins/outlook/services/oauth/OutlookOAuthStateStore.ts`
- `src/plugins/outlook/services/oauth/outlookOAuthEntities.ts`
- `src/plugins/outlook/services/oauth/outlookOAuthTypes.ts`
- `src/plugins/outlook/handlers/outlookHandlers.ts` (+ `handler-services.types.ts` if the factory needs a services adapter, mirroring Gmail)
- Tests under `tests/unit/plugins/outlook/` (Task 6)

Files to UPDATE:

- `src/electron/initialization/integration-services.ts` — register `new OutlookPlugin()` and (already composes the full `PluginContext` for `loadAll`).
- `src/renderer/src/ipc/clients/` — add the `outlook:*` typed client (clients live in this dir, not a single `clients.ts`).
- `src/renderer/src/pages/settings/useSettingsLogic.ts` — add the `outlook` service entry; `src/renderer/src/components/settings/panels/IntegrationCard.tsx` — add the `'outlook'` branch/`data-testid`.
- `src/renderer/src/i18n/locales/en.json` + `fr.json` — Outlook i18n keys (some `Microsoft`/`Outlook` strings already exist in the locale files — check and extend, don't duplicate).
- The handler registration-count test + any IPC contract-integrity snapshot (a new `outlook:*` channel set turns those red).

NO file moved/renamed/split. NO engine file touched.

### References

- Epic source: `_bmad-output/planning-artifacts/epics/epic-54-outlook-contacts-sync.md` § "Story 54.1: Connect a Microsoft 365 Account" (lines 708–722); Epic 54 header (704–706); FR-AR47 (68), NFR-AR1 (123), NFR-AR6 (128), NFR-AR9 (131), ADR-011 (149).
- Outlook/Graph research (authoritative): `docs/05-implementation/2026-07-02-reference-implementations-contact-sync.md` §2 "Outlook: Microsoft Graph delta query" (lines 99–107) — scope, EWS deadline, endpoints; §5 target architecture (148–168).
- OAuth pattern to mirror: `src/plugins/gmail/services/oauth/GmailOAuthService.ts` (PKCE loopback, refresh single-flight, `reconcileMissingCredentials`, disconnect), `gmailOAuthHelpers.ts` (PKCE crypto, auth-URL, token exchange), `GmailOAuthTokenStore.ts`, `GmailOAuthStateStore.ts`, `gmailOAuthEntities.ts`.
- Plugin lifecycle to mirror: `src/plugins/gmail/index.ts` (`onLoad`/`onUnload`/`rollbackLoad`, `registeredChannels`, connector registration).
- Plugin registration + context composition: `src/electron/initialization/integration-services.ts` (registers Gmail/LinkedIn/Apple/Calendar plugins; composes the full `PluginContext` for `loadAll`).
- Plugin contract + host capabilities: `src/plugins/core/types.ts` (`Plugin`, `PluginContext` [note: named `PluginContext`, not `IPluginContext`], `SecureStorage`, `OAuthAccess`, `SecureConfigAccess`, `ConnectorRegistry`). `EmailHeaderEnvelope.sourcePlugin` already includes `'outlook'`.
- IPC factory + channel pattern: `src/electron/handlers/ipcHandlerFactory.ts` (`register`/`unregister`); `src/plugins/gmail/handlers/gmailHandlers.ts` (`registerGmailHandlers` returning channel names; `gmail:*` naming).
- Connector base: `src/plugins/gmail/GmailConnector.ts`; `src/services/kg/integrations/connectors/BaseDataConnector.ts` + `types.ts`; generic registry channels `connector:*` (`connectorHandlers.ts`).
- Keychain: `src/utils/keychain.ts` (`KeychainService` over Electron **safeStorage**; the `SecureStorage` singleton injected as `ctx.secureStorage`).
- OAuth integration table (metadata): `src/database/migrations/20251005000000-add-oauth-tokens-table.ts` (`integrations` table: `provider`, `user_email`, `status`) — note Gmail's OAuth flow uses an `Integration` **entity** via `entityService`; align with whichever the reused helpers use.
- Settings UI: `src/renderer/src/pages/settings/useSettingsLogic.ts` (static service list), `src/renderer/src/components/settings/panels/IntegrationsPanel.tsx`, `IntegrationCard.tsx`, `IntegrationDetailDialog.tsx`; `src/renderer/src/hooks/app/useConnectors.ts`; typed IPC clients under `src/renderer/src/ipc/clients/`.
- Secure config: `src/services/kg/SecureConfigService.ts`, `src/services/kg/PlatformSecureStorage.ts`, `src/utils/keychain.ts`.
- Keychain-aware status precedent: MEMORY.md "gmail:getStatus keychain-aware" / recent commit `47e80c40`; `GmailOAuthService.reconcileMissingCredentials`/`hasStoredCredentials`.
- Project rules: `_bmad-output/project-context.md` (plugin boundary via IPluginContext, snake_case IPC + Zod, new `kg:*` channel = two red tests, Vite `define` injects `''` for unset env, no hardcoded strings, native-module-free tests).

## Open Questions for Architect (resolve before merging the story PR)

> **Resolved (owner, 2026-10-06):** (1) raw `fetch` + oauth-core, no MSAL; (2) neither — strict boundary, connector types via `src/plugins/core` type-only re-exports; (3) `sourceType: 'crm'` as shipped; (4) tenant `common`, overridable via `MICROSOFT_TENANT`.

1. **MSAL vs. raw fetch for OAuth.** The story recommends hand-rolled PKCE (`fetch`) mirroring Gmail — zero new deps, full control, matches the `gmailApiClient` posture. The alternative is `@azure/msal-node` (handles PKCE, token cache, tenant discovery). Recommendation: **raw fetch** (consistency + dependency minimalism), but if the team prefers MSAL's battle-tested token handling, the token-store shape (AC3) still holds. Decide before Task 2.
2. **Where does `OutlookConnector` import `BaseDataConnector` from — direct or via context?** `GmailConnector` imports `BaseDataConnector` and connector `types` directly from `src/services/…`, which appears to be a sanctioned exception to the plugin boundary. Confirm the boundary/architecture test (AC7a) whitelists the connector base so the Outlook connector can do the same, OR route it through context. (Recommended: match Gmail exactly.)
3. **`sourceType` for a contacts connector.** `ConnectorMetadata.sourceType` union is `'email' | 'social' | 'crm' | 'file' | 'calendar' | 'messaging'` — no `'contacts'`. Use `'email'` (Outlook is a mail+contacts source, like Gmail) or widen the union to add `'contacts'`? (Recommended: `'email'` to avoid touching shared types; revisit if it misleads the UI grouping.)
4. **Tenant default + personal-account support.** `common` supports both personal Microsoft accounts and work/school. Confirm the product wants both (some orgs disable personal-account contact access). (Recommended: `common`, config-overridable.)

## Dev Agent Record

### Agent Model Used

bmad-build (build-auto run 2, 2026-10-06); review follow-up by Claude Opus 5.5 via bmad-review, 2026-10-09.

### Debug Log References

- Spec run log, review triage and Auto Run Result: `spec-54-1-connect-a-microsoft-365-account.md`.
- bmad-review 2026-10-09 (adversarial + edge-case-hunter + verification-gap over #918/#921/#922): 29 findings → 20 actions; 11 confirmed, 3 plausible, 4 out of scope (A9/A12 → DW-4/DW-5; A10/A11 → Story 54.2), 2 refuted.

### Completion Notes List

- 2026-10-09 bmad-review follow-up, PR #926 (rebased onto #925, which carries the Gmail half of the loopback fix, the shared `src/shared/oauthLoopback.ts` constants and the `.env.example` wording). TDD, each test proven to fail without its fix: in-flight callback cancelled by Disconnect/dispose (A1); Outlook-side loopback ownership tracked by `OutlookLoopbackSlot` (A2); monotonic clock for the ownership window and attempt TTL (A4); a failed KG lookup is an error, never "no integration" (A5); a connected account stays reachable in an unconfigured build (A6); a drift test pins the .env.example redirect path (A8); shell-quote back to an override only (A13); `prompt=select_account` (A15); order-independent consent-grant confirmation (A16); stricter host scan in the boundary test (A17); mutation-killing Disconnect/cleanup tests (A19, A20).

### File List

See the spec's Code Map for the shipped set; the 2026-10-09 follow-up touched `src/plugins/outlook/services/oauth/*` (incl. new `OutlookLoopbackSlot.ts`), `src/plugins/outlook/handlers/outlookHandlers.ts`, `src/renderer/src/hooks/privacy/*`, `src/renderer/src/pages/settings/integrationServices.ts`, `src/renderer/src/components/settings/{types.ts,panels/IntegrationDetailDialog.tsx}`, `package.json`, `package-lock.json`, and their tests.
