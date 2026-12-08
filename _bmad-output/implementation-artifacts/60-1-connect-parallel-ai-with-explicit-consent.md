# Story 60.1: Connect Parallel.ai with Explicit Consent

Status: backlog

> **Held 2026-12-08: re-plan before use.** Epic 60 is deferred past the Contact-Focused Release (`planning-artifacts/sprint-change-proposal-2026-12-08.md`). Do not start this story from the text below. Corrections verified against code on 2026-12-08:
>
> - **AC2 / AC3.** Strict boundary (ADR-0040): no `src/services` or `src/repositories` import, type-only included. Host types and the consent gate come from `src/plugins/core`. Add `tests/unit/plugins/parallel/parallel-boundary.test.ts` modelled on `outlook-boundary.test.ts`. `'enrichment'` reaches the plugin through `core/types.ts` as a type-only re-export (the types-purity test applies).
> - **AC5.** Replace `ConsentService.hasConsent('parallel')` and the `IntegrationType` addition with `createActivationConsentGate('parallel', { consentService, settingsService }, 'Parallel.ai')` from `src/plugins/core/activationConsent.ts`, consulted on start, on connect and on every key use. It fails closed (`CONSENT_UNAVAILABLE`).
> - **AC6.** `parallel:connect` never calls `grantConsent`. `tests/unit/architecture/consent-single-writer.test.ts` allows activation grants only through the sanctioned writers (privacyHandlers, backfill, `useConsent`, `IntegrationConsentRow`). Connect checks the gate, then validates the key.
> - **Task 1.3.** `src/renderer/src/utils/consentGate.ts` is deleted. The renderer path is the Epic 62 disclosure gate and `IntegrationConsentRow`; replace the task with "add Parallel disclosure copy and consent row".
> - **Task 1.5.** The channel allowlist derives from `src/shared/ipcChannelAllowlist.ts`; add `parallel:` there once.
> - **Open Question 3.** Decided by ADR-0040's direction: expose the allowlist `verifyRequest` seam on `PluginContext` or `plugins/core`, not through a service import.
> - **Naming.** `IPluginContext` is now `PluginContext` (ADR-011); the channel prefix is flat `parallel:`, not `kg:parallel:`.
> - **New dependency.** Epic 62 Stories 62.2 (disclosure gate) and 62.5 (withdraw row), both done.

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a privacy-conscious PersonalFLOW user,
I want to connect my own Parallel.ai API key through an explicit, fully-disclosed consent flow,
so that web-research capability exists only when I have deliberately enabled it and I understand exactly what will be shared before anything is shared.

**Epic context:** Epic 60 ("Parallel Connector Plugin & On-Demand Contact Research") is PersonalFLOW's **first integration that transmits contact PII to a third-party cloud API** (Parallel.ai). Story 60.1 is the **enabling foundation**: it ships the Parallel connector plugin shell (BYOK API-key auth, consent gate, audit, network-allowlist entry) following the shipped Epic 34 plugin-core precedent (Gmail plugin). Nothing in this story sends contact data anywhere — it only stands up the connection, consent, and disclosure surface. The actual research call is Story 60.3; the cost ledger + spend cap is Story 60.2.

**Audience:** Backend (main-process plugin + IPC handlers + consent/allowlist wiring) + a Settings renderer section. No research payload is built in this story.

**Non-negotiable guardrails (inherited by the whole epic, established here):**

- **BYOK only.** The user supplies their own Parallel API key. No managed-key/proxy/resale model — that would require a server and contradict FR65 (no account required). Do NOT design toward a proxy.
- **Disabled by default, consent-gated.** No network call to Parallel can occur while the integration is disconnected or consent is not granted (FR-PE2, NFR-PE2).
- **Key confinement.** The API key is stored ONLY in the OS credential store, never in SQLite, logs, exports, or error objects, and never crosses the IPC boundary to the renderer (NFR-PE3, NFR-PE11).
- **Vendor isolation.** All Parallel HTTP lives behind a thin plugin-internal client interface so a future provider swap (designated candidate: Exa) never touches core services (NFR-PE6).

## Acceptance Criteria

1. **AC1 — `ParallelPlugin` registers via the plugin core.** A new `src/plugins/parallel/index.ts` exports `class ParallelPlugin implements Plugin` with `readonly name = 'parallel'` and the three lifecycle methods `onLoad(context: PluginContext): Promise<void>`, `onUnload(): Promise<void>`, `healthCheck(): Promise<{ ok: boolean; message?: string }>`. It is registered on `PluginRegistry` in `src/electron/initialization/integration-services.ts` (alongside `new GmailPlugin()` etc. at the existing `pluginRegistry.register(...)` / `loadAll(...)` site). It is **enabled by default** per `PluginRegistry.loadAll` semantics (only `settings.get('enabled') === false/'false'/'0'` disables) — but disabled-by-default _behavior_ is enforced by the consent+connection gate (AC5), NOT by the plugin-enabled flag. (Terminology note: the epic text says "IConnectorPlugin" — the actual exported interface is `Plugin` in `src/plugins/core/types.ts:45-50`.)

2. **AC2 — Plugin boundary is respected (NFR-PE6).** All core-service access goes through the injected `PluginContext` (`src/plugins/core/types.ts:165-200`). The plugin MUST NOT import from `src/services/**` or `src/repositories/**` as values, and MUST NOT import `src/utils/keychain` (use `context.secureStorage`). `import type` from services is allowed. `npm run lint` passes with the existing plugin boundary block (`eslint.config.js:357-413`).

3. **AC3 — `ParallelConnector` declares `IDataConnector` metadata with the new `'enrichment'` sourceType.** A new `src/plugins/parallel/ParallelConnector.ts` implements `IDataConnector` (`src/services/kg/integrations/connectors/types.ts:216-270`) and is registered via `context.connectorRegistry.register(connector)` in `onLoad` (mirroring `GmailPlugin`). Its `ConnectorMetadata` declares `sourceType: 'enrichment'` and `authMethod: 'api_key'`. `'enrichment'` is added to the `ConnectorSourceType` union (`src/services/kg/integrations/connectors/types.ts:13-14`) as an additive extension, and mirrored in the renderer's inline copy at `src/renderer/src/hooks/app/useConnectors.ts:16-17`. (`'api_key'` already exists in `AuthMethod`, line 19.)

4. **AC4 — API key stored only in the OS credential store via `context.secureStorage` (FR-PE1, NFR-PE3, NFR-PE11).** A new `src/plugins/parallel/services/ParallelApiKeyStore.ts` mirrors `GmailOAuthTokenStore` — a service-name constant `export const PARALLEL_KEYCHAIN_SERVICE = 'personalflow-parallel-apikey';` and `store/get/delete` methods delegating to the injected `SecureStorage.setPassword/getPassword/deletePassword`. The key is never written to SQLite, `logger.*`, exports, or error objects. A contract test asserts the key value never appears in any `logger` call argument or serialized error (NFR-PE11).

5. **AC5 — Consent + connection gate blocks all egress while disconnected (FR-PE2, NFR-PE2).**
   - **Given** a fresh install where Parallel was never enabled, **when** any Parallel code path is reached, **then** no `fetch` to a Parallel host can execute: the connect/research entry points check (a) an API key exists in `ParallelApiKeyStore` AND (b) `context.auditLogService`-backed consent is granted before any outbound call.
   - Consent is extended into the existing `ConsentService`: add `'parallel'` to the `IntegrationType` union (`src/services/kg/privacy/ConsentService.ts:21-27`) and a `DEFAULT_SCOPES.parallel` entry (`:48-55`, e.g. `['contact_research']`). The renderer `IntegrationType` + `INTEGRATION_LABELS` (`src/renderer/src/hooks/useConsent.ts`, `src/renderer/src/utils/consentGate.ts:83`) are reconciled to include `'parallel'`.
   - `api.parallel.ai` (verify exact host during impl) is added to `ALLOWED_DOMAINS` in `src/services/kg/privacy/NetworkAllowlistService.ts` with `category: 'integration'`, `requires_consent: true`, and a `purpose_key`. Any Parallel HTTP call passes its URL through `NetworkAllowlistService.verifyRequest(url)` before sending (egress guard, Story 6-11).

6. **AC6 — Connect flow validates the key against Parallel, on success stores + records consent (FR-PE1, FR-PE5).**
   - **Given** the user enters an API key and clicks Connect, **when** the key validates via a minimal Parallel API call (through the vendor-isolated client), **then** the key is stored in the credential store, consent is granted via `ConsentService.grantConsent('parallel', ['contact_research'])`, and a `consent_change` audit entry is written automatically by `ConsentService`'s existing `createAuditEntry` → `AuditLogService.logEvent('consent_change', …)` coupling (`ConsentService.ts:354-375`).
   - **And** an invalid key produces a user-readable error (`NFR-PE5`) with **no** state change: no key stored, no consent granted, no audit "connected" entry.

7. **AC7 — Disconnect removes key, revokes consent, halts egress, and audits (FR-PE4).** **Given** a connected integration, **when** the user disconnects, **then** `ParallelApiKeyStore.delete(...)` removes the key, `ConsentService.revokeConsent('parallel')` revokes consent (writing a `consent_change` audit entry), the connector is unregistered from `context.connectorRegistry`, and all outbound Parallel calls are gated off. (Remote Monitor-watch deletion is Story 47.3 and is explicitly out of scope here — leave a `// Monitor watch teardown: Story 47.3` seam.)

8. **AC8 — Vendor-isolated HTTP client (NFR-PE6).** A new `src/plugins/parallel/services/ParallelHttpClient.ts` is the ONLY file that references Parallel hostnames/endpoints. It exposes a narrow interface (`interface ParallelResearchClient { validateKey(apiKey: string): Promise<{ ok: boolean; error?: string }>; /* research(): Story 60.3 */ }`). It uses global `fetch` in the main process (matching `gmailApiClient.ts`), passes the key via the appropriate auth header, and routes every request URL through `NetworkAllowlistService.verifyRequest`. No core service imports the Parallel host string.

9. **AC9 — All Parallel HTTP originates in main-process plugin code; key never crosses IPC (NFR-PE11).** IPC handlers live in `src/plugins/parallel/handlers/parallelHandlers.ts`, registered via `context.ipcFactory.register(...)` and torn down in `onUnload` (mirroring `registerGmailHandlers`). Channels use the flat plugin prefix `parallel:` (matching `gmail:*`, NOT `kg:parallel:*` — the epic's `kg:parallel:*` phrasing predates the shipped convention). The renderer sends the key ONLY to `parallel:connect` for one-time validation+storage; `parallel:getStatus` returns `{ connected, hasKey, consented, reason? }` — never the key, never a masked key that reconstructs it.

10. **AC10 — Offline degradation + a11y + i18n (NFR-PE4, NFR-PE7).** **Given** the device is offline (checked via `NetworkStatusService.isOnline()`), **when** the user views the Parallel settings section, **then** connect affordances are visibly disabled with connectivity messaging. All strings use `useTranslation()` keys; the disclosure dialog meets the accessibility checklist (`DialogDescription` present even if `sr-only`, `aria-label` on icon-only buttons, keyboard-navigable).

11. **AC11 — Plain-language disclosure BEFORE enabling (FR-PE3).** **Given** the Parallel section renders while disconnected, **then** it shows status "Not connected" and a plain-language disclosure stating exactly which fields _can_ be transmitted (**name, company, job title, and a stored public profile URL when present — nothing else**), for what purpose (on-demand cited web research), and the per-request cost model (BYOK — the user pays Parallel directly). The disclosure text is shown before the API-key entry is actionable.

## Tasks / Subtasks

- [ ] **Task 1 — Additive union + allowlist + consent extensions** (AC: 3, 5)
  - [ ] 1.1 Add `'enrichment'` to `ConnectorSourceType` (`src/services/kg/integrations/connectors/types.ts:13-14`) and mirror in `src/renderer/src/hooks/app/useConnectors.ts:16-17`.
  - [ ] 1.2 Add `'parallel'` to `ConsentService` `IntegrationType` (`src/services/kg/privacy/ConsentService.ts:21-27`) + `DEFAULT_SCOPES.parallel = ['contact_research']` (`:48-55`). Verify `grantConsent/revokeConsent/hasConsent` accept it with no code change (they are generic over the union).
  - [ ] 1.3 Reconcile renderer consent surfaces: add `'parallel'` to `src/renderer/src/hooks/useConsent.ts` `IntegrationType` and `INTEGRATION_LABELS` in `src/renderer/src/utils/consentGate.ts:83` (backend currently has 6 members, renderer only 3 — this closes that divergence for Parallel).
  - [ ] 1.4 Add the Parallel host to `ALLOWED_DOMAINS` in `src/services/kg/privacy/NetworkAllowlistService.ts` (`{ domain, purpose, purpose_key, category: 'integration', requires_consent: true }`). Verify exact host (`api.parallel.ai`) against Parallel docs at impl time.
  - [ ] 1.5 Add the `parallel:` transmit channels to `auditSensitiveChannels` in `src/electron/handlers/securityConfig.ts:97-126` and confirm the channel whitelist covers `parallel:*` (a `connector:*` pattern already exists at ~line 61 — add `parallel:` explicitly).

- [ ] **Task 2 — Vendor-isolated client + key store** (AC: 4, 8)
  - [ ] 2.1 Create `src/plugins/parallel/services/ParallelHttpClient.ts` with the `ParallelResearchClient` interface and a `validateKey()` implementation (minimal authenticated GET/POST). It is the ONLY file naming Parallel endpoints. Route every URL through `NetworkAllowlistService.verifyRequest` (obtain via context — expose a `verifyRequest` seam; if not directly on context, call through a thin passthrough the plugin owns, never a direct `src/services` import).
  - [ ] 2.2 Create `src/plugins/parallel/services/ParallelApiKeyStore.ts` (const `PARALLEL_KEYCHAIN_SERVICE = 'personalflow-parallel-apikey'`; `store/get/delete` via injected `SecureStorage`). Mirror `src/plugins/linkedin/services/LinkedInApiHelpers.ts:88-103` (api_key precedent) and `GmailOAuthTokenStore`.
  - [ ] 2.3 Ensure no `logger.*` call or thrown error ever includes the key. Follow the `'[REDACTED]'` convention already used in `src/utils/keychain.ts`. (There is no shared bearer-token redactor — do not rely on one.)

- [ ] **Task 3 — `ParallelPlugin` shell + connector** (AC: 1, 3, 6, 7)
  - [ ] 3.1 Create `src/plugins/parallel/ParallelConnector.ts` implementing `IDataConnector` with metadata `{ name: 'parallel', displayName: 'Parallel.ai', sourceType: 'enrichment', authMethod: 'api_key', requiredCredentials: ['api_key'], capabilities: { hasRateLimits: true, supportsRealTimeSync: false, … } }`. `authenticate` validates+stores the key; `testConnection` calls `validateKey`; `disconnect` deletes the key. `fetchData`/`extractContacts` may be minimal/no-op in this story (research path is 60.3).
  - [ ] 3.2 Create `src/plugins/parallel/index.ts` (`class ParallelPlugin implements Plugin`). `onLoad`: construct `ParallelHttpClient`, `ParallelApiKeyStore` (from `context.secureStorage`), register connector via `context.connectorRegistry.register`, register IPC handlers via `registerParallelHandlers(context.ipcFactory, services)` accumulating channel names into `this.registeredChannels`. On any failure call a `rollbackLoad(context)` that unregisters channels + connector and nulls fields (mirror `GmailPlugin.rollbackLoad`). `onUnload`: unregister all channels, `context.connectorRegistry.unregister('parallel')`, null fields. `healthCheck`: `{ ok: true }` when initialized; "not connected" is NOT an error (mirror Gmail).
  - [ ] 3.3 Register `new ParallelPlugin()` in `src/electron/initialization/integration-services.ts` at the existing `pluginRegistry.register(...)` block (`~lines 117-148`); `buildElectronContext` already supplies every service the plugin needs.

- [ ] **Task 4 — IPC handlers** (AC: 6, 7, 9)
  - [ ] 4.1 Create `src/plugins/parallel/handlers/parallelHandlers.ts` → `registerParallelHandlers(factory, services): string[]` (mirror `registerGmailHandlers`, `src/plugins/gmail/handlers/gmailHandlers.ts:51`). Channels: `parallel:getStatus`, `parallel:connect` (params `{ api_key }`, validates+stores+grants consent), `parallel:disconnect`. Each `factory.register({ channel, schema, rateLimit, handler })` returns a `ServiceResult`.
  - [ ] 4.2 Add Zod schemas under `schemas.parallel.*` in `src/electron/validation/schemas` (snake_case payload keys; `api_key: z.string().min(1)`).
  - [ ] 4.3 `parallel:getStatus` returns `{ connected, has_key, consented, reason? }` (snake_case; IPC auto-transforms to camelCase for the renderer). NEVER return the key.
  - [ ] 4.4 A new `parallel:*` channel turns TWO tests red (per project rule): the IPC contract-integrity snapshot (`vitest -u`, verify the diff is ONLY your channels) and the handler registration-count test. Fix both in the same PR.

- [ ] **Task 5 — Settings renderer section** (AC: 10, 11)
  - [ ] 5.1 Create `src/renderer/src/components/settings/panels/ParallelIntegrationSection.tsx` (or extend `IntegrationsPanel.tsx`) rendering: status badge, plain-language disclosure (AC11), API-key `Input` (masked, never echoed back from main), Connect/Disconnect buttons, offline-disabled state via `NetworkStatusService`/connectivity hook.
  - [ ] 5.2 Add i18n keys under `settings.integrations.parallel.*` to `en.json` and `fr.json`, and to `tests/setup/i18n-setup.ts`.
  - [ ] 5.3 Disclosure dialog uses `DialogDescription` (may be `sr-only`), icon-only buttons get `aria-label`, full keyboard nav.

- [ ] **Task 6 — Tests** (AC: 1–11)
  - [ ] 6.1 Unit: `ParallelApiKeyStore` store/get/delete round-trip against a mocked `SecureStorage`; assert the service-name constant.
  - [ ] 6.2 **Contract test (NFR-PE11):** stringify every `logger` mock call arg + every thrown error across connect/validate/disconnect; assert the key value never appears. Assert the key is never returned by `parallel:getStatus`.
  - [ ] 6.3 Unit: `ParallelHttpClient.validateKey` success + failure; assert `verifyRequest` is called with a Parallel URL and that a non-allowlisted URL is refused.
  - [ ] 6.4 Unit: `ParallelPlugin` lifecycle — `onLoad` registers connector + channels; `onLoad` failure triggers `rollbackLoad` (no leaked channels); `onUnload` unregisters everything.
  - [ ] 6.5 Unit: consent gate — connect grants `'parallel'` consent + writes `consent_change` audit; disconnect revokes + audits; invalid key leaves zero state.
  - [ ] 6.6 Component: Parallel settings section renders disclosure, disables connect when offline, masks key, uses i18n keys.
  - [ ] 6.7 Migration/union tests: adding `'enrichment'` to `ConnectorSourceType` and `'parallel'` to `IntegrationType` compiles and existing consent tests still pass.

## Dev Notes

### Why this story is the foundation

60.1 is the enabling shell — like Story 34.2 (Gmail plugin extraction) it introduces a plugin that later stories build on, but is itself regression-free and transmits nothing. Get the isolation, key confinement, and consent gate right here and 60.2–60.5 are downstream wiring. The single most important property: **the only way to reach a Parallel host is through `ParallelHttpClient`, which is gated by (key present) + (consent granted) + (`verifyRequest` allowlist).** Three independent locks, established here.

### Existing infrastructure to REUSE (do not reinvent)

| Need                                                    | Reuse                                                                                                                                                                         | Source                                                                                              |
| ------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| Plugin lifecycle + context                              | `Plugin`, `PluginContext` (injects entityService, connectorRegistry, ipcFactory, secureStorage, auditLogService, activityRegistryService, suggestionRepository, electron, db) | `src/plugins/core/types.ts:45-50, 165-200`                                                          |
| Registration + full context wiring                      | `pluginRegistry.register(new ParallelPlugin())` + `buildElectronContext`                                                                                                      | `src/electron/initialization/integration-services.ts:117-148, 168-268`                              |
| Precedent plugin (onLoad/rollback/onUnload/healthCheck) | `GmailPlugin`                                                                                                                                                                 | `src/plugins/gmail/index.ts:34-251`                                                                 |
| api_key credential storage                              | `secureStorage.setPassword` pattern                                                                                                                                           | `src/plugins/linkedin/services/LinkedInApiHelpers.ts:88-103`; `GmailOAuthTokenStore`                |
| Connector metadata + `IDataConnector`                   | union + interface                                                                                                                                                             | `src/services/kg/integrations/connectors/types.ts:13-19, 216-270`                                   |
| Per-integration consent + auto-audit                    | `ConsentService.grantConsent/revokeConsent/hasConsent` (auto `consent_change` audit)                                                                                          | `src/services/kg/privacy/ConsentService.ts:74,142,319,354-375`                                      |
| Audit log append                                        | `AuditLogService.logEvent(eventType, description, { integration, processed_locally, metadata_json })`                                                                         | `src/services/kg/privacy/AuditLogService.ts:88-96`                                                  |
| Network egress guard                                    | `NetworkAllowlistService.verifyRequest(url)` + `ALLOWED_DOMAINS`                                                                                                              | `src/services/kg/privacy/NetworkAllowlistService.ts`                                                |
| IPC handler factory                                     | `ipcHandlerFactory.register({channel, schema, rateLimit, handler})`                                                                                                           | `src/electron/handlers/ipcHandlerFactory.ts:78`                                                     |
| Handler registration precedent                          | `registerGmailHandlers(...)` returns channel list                                                                                                                             | `src/plugins/gmail/handlers/gmailHandlers.ts:51-563`                                                |
| Online/offline detection                                | `NetworkStatusService.isOnline()` / `onStatusChange`                                                                                                                          | `src/services/NetworkStatusService.ts`                                                              |
| Settings-UI + consent-toggle patterns                   | Cloud-AI provider panel; `ConsentToggle`                                                                                                                                      | Story 29.4 `AIProvidersPanel.tsx`; `src/renderer/src/components/settings/privacy/ConsentToggle.tsx` |

### Architecture decisions

- **Consent lives in `ConsentService`, NOT in a settings key.** Consent is a `Consent` KG entity; do NOT check `kg:settings:*` for a `parallel.consented` flag. Mirror the AI-cloud precedent (Story 29.2 extended `IntegrationType` with `'ai_cloud_anthropic'` the same way).
- **Two-lock egress, both required.** `hasConsent('parallel')` (intent/consent) AND `verifyRequest(url)` (domain allowlist) are separate mechanisms today and are NOT wired together anywhere — this story wires BOTH into `ParallelHttpClient` so neither alone can leak. This is the pattern the whole epic depends on.
- **Channel prefix is `parallel:`, not `kg:parallel:`.** The epic ACs say `kg:parallel:*` but the shipped plugin convention is flat (`gmail:*`, `activity:*`). Use `parallel:`. Add it to `ALLOWED_CHANNEL_PREFIXES`/whitelist as Gmail did.
- **No `ConnectorResult` type.** The plugin-core doc mentions it but connectors return `ServiceResult<T>`. Use `ServiceResult`.

### What this story does NOT do (PR-review clarity)

- No research payload construction, no `fetch` of contact data — Story 60.3 (payload chokepoint + Task API call).
- No cost ledger / spend cap — Story 60.2.
- No suggestions / KG writes — Story 60.4.
- No Activity Center card — Story 60.5.
- No Monitor watches / remote watch teardown — Epic 47 (leave the Story 47.3 seam only).

### Project Structure Notes

Files to CREATE:

- `src/plugins/parallel/index.ts`
- `src/plugins/parallel/ParallelConnector.ts`
- `src/plugins/parallel/services/ParallelHttpClient.ts`
- `src/plugins/parallel/services/ParallelApiKeyStore.ts`
- `src/plugins/parallel/handlers/parallelHandlers.ts`
- `src/renderer/src/components/settings/panels/ParallelIntegrationSection.tsx`
- Tests under `tests/unit/plugins/parallel/**` and `tests/unit/components/settings/**`

Files to UPDATE:

- `src/services/kg/integrations/connectors/types.ts` — `'enrichment'` on `ConnectorSourceType`
- `src/renderer/src/hooks/app/useConnectors.ts` — mirror `'enrichment'`
- `src/services/kg/privacy/ConsentService.ts` — `'parallel'` + `DEFAULT_SCOPES`
- `src/renderer/src/hooks/useConsent.ts`, `src/renderer/src/utils/consentGate.ts` — renderer `'parallel'` + label
- `src/services/kg/privacy/NetworkAllowlistService.ts` — Parallel host in `ALLOWED_DOMAINS`
- `src/electron/handlers/securityConfig.ts` — `parallel:` in `auditSensitiveChannels` + whitelist
- `src/electron/initialization/integration-services.ts` — register `ParallelPlugin`
- `src/electron/validation/schemas.ts` — `schemas.parallel.*`
- `src/renderer/src/i18n/locales/en.json` + `fr.json`, `tests/setup/i18n-setup.ts`
- IPC contract snapshot + handler count test (regenerate/adjust)

### References

- Epic: `_bmad-output/planning-artifacts/epics/epic-60-parallel-contact-research.md` § "Story 60.1" + "Design Principles & Guards" + FR-PE1..PE5, NFR-PE1..PE11
- Plugin core contract: `src/plugins/core/types.ts` (`Plugin` 45-50, `PluginContext` 165-200, `SecureStorage` 78-86, `PluginStatus` 30-35)
- Registration/wiring: `src/electron/initialization/integration-services.ts:117-148, 168-268`
- Precedent plugin: `src/plugins/gmail/index.ts`; api_key store precedent: `src/plugins/linkedin/services/LinkedInApiHelpers.ts:88-103`
- Connector types: `src/services/kg/integrations/connectors/types.ts:13-19, 216-270`
- Consent: `src/services/kg/privacy/ConsentService.ts` (Story 6.4); AI-cloud extension precedent: Story 29.2 `_bmad-output/implementation-artifacts/29-2-privacy-middleware-and-audit-logging.md`
- Audit: `src/services/kg/privacy/AuditLogService.ts:20-26, 88-96`
- Egress guard: `src/services/kg/privacy/NetworkAllowlistService.ts` (Story 6-11)
- ESLint boundary: `eslint.config.js:357-413`
- Settings-UI precedent: `_bmad-output/implementation-artifacts/29-4-cloud-ai-provider-settings-ui.md`
- CLAUDE.md → "Plugin System"; project-context.md → "Electron / IPC Rules", "Critical Don't-Miss Rules"

## Open Questions for Architect (resolve before merging the story PR)

1. **Exact Parallel auth + validation endpoint.** Confirm the Parallel.ai authentication header and the cheapest key-validation call (a models/whoami-style GET vs a 1-token Task) at implementation time, and the exact API host to allowlist.
2. **New `AuditEventType` for outbound research.** This story only emits `consent_change`. Story 60.3 needs a write-ahead outbound-call event type (there is no `*_intent`/`*_complete` distinction today). Decide now whether to add a single `'external_research'` member to `AuditEventType` (`AuditLogService.ts:20-26`) with an `intent|completion` phase in `metadata_json`, or two members. Recommend one member + phase — align 60.1's plumbing with it.
3. **`verifyRequest` access from a plugin.** `NetworkAllowlistService` is a core service; plugins can't import it directly. Confirm whether to expose a `verifyRequest` passthrough on `PluginContext` (cleanest, benefits future connectors) or inject it into the plugin's client. Both are defensible; pick one before 60.3 relies on it.

## Dev Agent Record

### Agent Model Used

(populate when implementing)

### Debug Log References

### Completion Notes List

### File List
