# Story 54.1: Connect a Microsoft 365 Account

Status: review

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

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

1. **MSAL vs. raw fetch for OAuth.** The story recommends hand-rolled PKCE (`fetch`) mirroring Gmail — zero new deps, full control, matches the `gmailApiClient` posture. The alternative is `@azure/msal-node` (handles PKCE, token cache, tenant discovery). Recommendation: **raw fetch** (consistency + dependency minimalism), but if the team prefers MSAL's battle-tested token handling, the token-store shape (AC3) still holds. Decide before Task 2.
2. **Where does `OutlookConnector` import `BaseDataConnector` from — direct or via context?** `GmailConnector` imports `BaseDataConnector` and connector `types` directly from `src/services/…`, which appears to be a sanctioned exception to the plugin boundary. Confirm the boundary/architecture test (AC7a) whitelists the connector base so the Outlook connector can do the same, OR route it through context. (Recommended: match Gmail exactly.)
3. **`sourceType` for a contacts connector.** `ConnectorMetadata.sourceType` union is `'email' | 'social' | 'crm' | 'file' | 'calendar' | 'messaging'` — no `'contacts'`. Use `'email'` (Outlook is a mail+contacts source, like Gmail) or widen the union to add `'contacts'`? (Recommended: `'email'` to avoid touching shared types; revisit if it misleads the UI grouping.)
4. **Tenant default + personal-account support.** `common` supports both personal Microsoft accounts and work/school. Confirm the product wants both (some orgs disable personal-account contact access). (Recommended: `common`, config-overridable.)

## Dev Agent Record

### Agent Model Used

(populate when implementing)

### Debug Log References

### Completion Notes List

### File List
