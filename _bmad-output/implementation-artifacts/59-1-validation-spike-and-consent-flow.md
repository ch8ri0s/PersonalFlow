# Story 59.1: Validation Spike + Consent Flow

Status: partially-complete — AC1/Task 1 (live spike) BLOCKED pending human execution; ACs 2-8/Tasks 2-6 implemented and reviewed

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a Swiss/EEA user,
I want to grant PersonalFLOW consented access to my own LinkedIn data through LinkedIn's official Member Data Portability API,
so that my connections stay fresh through a compliant channel — with my consent tracked, geo-gated, time-boxed to ≤1 year, and revocable at any time.

**Epic context:** Epic 59 — "LinkedIn DMA Connector (EEA/CH)" — delivers a compliant LinkedIn freshness pipeline: yearly consent (59.1), connection snapshots pulled via LinkedIn's official Member Data Portability (MDP) API into `linkedin_api` source records (59.2), diffed locally into job-change review events (59.3), on a configurable cadence with a consent lifecycle (59.4). Story 59.1 is the **gate + consent foundation**: a time-boxed validation spike that MUST pass before any downstream story is built, plus the OAuth consent flow that requests the DMA scope, records consent with an expiry, geo-gates the feature, and wires disconnect to revoke tokens and offer source-record deletion. FR-AR49.

**Audience:** Backend + a thin Settings-panel surface. The heavy renderer work (re-consent guided flow, diagnostics) can reuse the existing LinkedIn/connector settings surface — no new page.

**Why a spike gates the epic (Epic 47 precedent):** LinkedIn's "Member Data Portability API (3rd Party)" is a distinct product from the existing LinkedIn OAuth integration (`r_liteprofile`/`r_emailaddress`/`w_member_social`). No personal CRM is known to use it. **Access, quotas, field coverage, and approval friction are unverified.** Building 59.2–59.4 on an unconfirmed API is the top risk. The spike de-risks the whole epic for ~1–2 days before real code lands.

**Consent boundary (non-negotiable, NFR-AR1):** This is an **opt-in cloud connection** and must be labeled as such. In default `local` mode no contact data leaves the machine; the DMA path is the explicit exception the user turns on. Consent is stored with a grant date and an expiry ≤1 year; disconnect revokes tokens (keychain deletion) and offers to delete the `linkedin_api` source records this connection wrote.

## Acceptance Criteria

1. **AC1 — Validation spike completes and is documented BEFORE downstream code (Epic 47 precedent — gate).** A time-boxed spike (target ≤2 days) confirms **self-serve access** to LinkedIn's "Member Data Portability API (3rd Party)" product and lands a findings doc at `docs/05-implementation/2026-07-06-linkedin-dma-spike-findings.md`. The doc MUST record, from a real working token against `memberSnapshotData`: (a) how the `r_dma_portability_3rd_party` scope is granted and whether app-review/approval is required or truly self-serve; (b) the working `LinkedIn-Version` header value and any `X-RestLi-Protocol-Version` requirement; (c) the actual `domain=CONNECTIONS` response shape and **field coverage** — which of {full name, current company, current position/title, profile URL, connected-since} are present vs. absent; (d) quota/rate-limit behavior (per-day cap, page size, throttling signals) observed empirically; (e) consent lifetime returned by LinkedIn and how expiry is signaled. **No 59.2–59.4 implementation is merged before this doc is reviewed** (mirrors the Epic 45 / Story 52.1 design-gate discipline). If the spike shows the API is NOT self-serve or CONNECTIONS lacks company/position, the doc records that and the epic is re-scoped — this AC is satisfied by an honest finding either way.

2. **AC2 — DMA scope requested via a dedicated consent flow.** When a geo-eligible user connects the DMA connector from Settings, OAuth requests `r_dma_portability_3rd_party` (the DMA scope), NOT the legacy `w_member_social`/`r_liteprofile` set. The scope list is sourced from a DMA-specific OAuth config path — do NOT overload the existing `getOAuthConfig()` scope array in `LinkedInService.ts:331` (that serves the extension/tab integration). PKCE (S256) and RFC 8252 no-`client_secret` are preserved, mirroring the existing flow.

3. **AC3 — Consent recorded with grant date + expiry (≤1 year).** On successful DMA connect, a `Consent` entity is written with `consent_type: 'linkedin_dma'` (distinct from the existing `'linkedin_integration'`), `granted_scopes: ['r_dma_portability_3rd_party']`, `granted_at`, `expires_at` (min of LinkedIn's returned consent lifetime and `granted_at + 365 days`), `revocable: true`, `purpose` describing the DMA data-portability use. This is the single source of truth 59.4 reads for expiry/re-consent decisions. Reuse the `createConsentEntity()` pattern (`LinkedInService.ts:464`) — extend it, do not fork a parallel consent store.

4. **AC4 — Expiry surfaced ahead of time with a guided re-consent flow.** The Settings/connector surface shows the DMA connection's consent expiry and, when expiry is approaching (threshold surfaced from 59.4's cadence config; default within 30 days), presents a guided re-consent action that re-runs the OAuth flow and refreshes `expires_at`. An **expired** consent is shown as expired (not "connected"), and the re-consent action is the remedy. In this story the surface may be minimal (status line + button); 59.4 owns the scheduler-driven prompt timing.

5. **AC5 — Geo-gating (EEA/CH) with an honest explanation elsewhere.** The DMA connect action is offered only to EEA/Switzerland users; everywhere else the feature is visibly present but disabled with an honest explanation ("Available in the EEA and Switzerland because it relies on EU data-portability rights"). The gate is enforced in the main process (not only hidden in the UI) so a non-eligible caller cannot start the DMA OAuth flow. The eligibility signal (locale/region, timezone, or explicit user attestation) is decided in AC1's spike doc and implemented here; default to a conservative signal that can be overridden by explicit user attestation. The feature is clearly labeled as an **opt-in cloud connection** (NFR-AR1).

6. **AC6 — Disconnect revokes tokens and offers source-record deletion.** Disconnecting the DMA connector: (a) deletes the DMA OAuth tokens from the keychain, (b) flips the DMA connector state to `disconnected` honestly, (c) marks the `Consent` entity `granted: false` with `revoked_at` (reuse `revokeConsent()` pattern, `LinkedInService.ts:475`), and (d) **offers** (does not silently perform) deletion of the `linkedin_api` source records this connection wrote (via `ContactSourceRecordRepository.deleteByEntity`/a connector-scoped delete from Story 52.1). Declining deletion keeps the source records but stops all pulls. The existing extension-based LinkedIn integration is untouched by DMA disconnect (separate tokens, separate connector identity).

7. **AC7 — DMA tokens stored separately from the extension tokens.** DMA OAuth tokens use a keychain account distinct from the extension flow's `personalflow-linkedin-oauth` (e.g. `personalflow-linkedin-dma-oauth`) so revoking one never affects the other. Mirror `storeTokensInKeychain()` / `getValidAccessToken()` (`LinkedInApiHelpers.ts:83,118`) via a DMA-scoped keychain service name.

8. **AC8 — No snapshot pulls, no diff, no scheduler in this story.** 59.1 ends at "connected, consent recorded, geo-gated, revocable." The first `memberSnapshotData` fetch is Story 59.2; the diff is 59.3; the scheduler is 59.4. The only network call 59.1 makes beyond OAuth is whatever the spike requires and (optionally) a single validation ping to confirm the token works against `memberSnapshotData` — not a full paginated pull.

## Tasks / Subtasks

- [ ] **Task 1 — Validation spike (AC: 1)** — GATE before any 59.x implementation
  - [ ] 1.1 Register/confirm access to the "Member Data Portability API (3rd Party)" product against the project's LinkedIn app; capture the approval path (self-serve vs. review) with screenshots/notes.
  - [ ] 1.2 Complete a manual OAuth grant of `r_dma_portability_3rd_party` and call `GET /rest/memberSnapshotData?q=criteria&domain=CONNECTIONS` with candidate `LinkedIn-Version` values until one returns 2xx; record the working header(s).
  - [ ] 1.3 Record response field coverage for CONNECTIONS (name, company, position, profile URL, connected-since), quota/page-size behavior, and consent lifetime.
  - [ ] 1.4 Write `docs/05-implementation/2026-07-06-linkedin-dma-spike-findings.md` and get it reviewed. Record a go/re-scope decision. Do not start Task 2+ implementation deliverables gated on the API until reviewed (consent-flow scaffolding that does not depend on unconfirmed fields may proceed in parallel at the dev's discretion).

- [ ] **Task 2 — DMA OAuth config + scope (AC: 2, 7)**
  - [ ] 2.1 Add a DMA-specific OAuth config source (new method or a `variant: 'dma'` branch) so `scopes: ['r_dma_portability_3rd_party']` never mixes with the extension scopes at `LinkedInService.ts:341`. Reuse PKCE (`generateCodeVerifier`/`generateCodeChallenge`) and `buildAuthUrl`.
  - [ ] 2.2 Add DMA-scoped keychain helpers (service name `personalflow-linkedin-dma-oauth`), mirroring `storeTokensInKeychain`/`getTokensFromKeychain`/`getValidAccessToken` in `LinkedInApiHelpers.ts` — do not reuse the extension account key.
  - [ ] 2.3 Persist a DMA `Integration` entity (`integration_type: 'linkedin_dma'`) so status/tokens are addressable independently of the extension integration.

- [ ] **Task 3 — Consent entity with expiry (AC: 3, 4)**
  - [ ] 3.1 Extend the consent write so DMA connect creates a `Consent` with `consent_type: 'linkedin_dma'`, `expires_at`, and `granted_scopes: ['r_dma_portability_3rd_party']` (build on `createConsentEntity`, `LinkedInService.ts:464`).
  - [ ] 3.2 Add a read helper `getDmaConsent()` returning `{ granted, granted_at, expires_at }` for the connector status + 59.4 scheduler to consume. Compute `expires_at = min(linkedInLifetime, granted_at + 365d)`.
  - [ ] 3.3 Surface consent status + expiry on the connector/settings status line; add a re-consent action that re-runs OAuth and refreshes `expires_at`.

- [ ] **Task 4 — Geo-gating (AC: 5)**
  - [ ] 4.1 Implement an eligibility check in the main process (per the spike's chosen signal) — returns eligible/ineligible with the reason. Gate the DMA connect entry point on it so an ineligible renderer cannot initiate the flow even by invoking the channel directly.
  - [ ] 4.2 Renderer: show the DMA option to all users but disable it for ineligible users with the honest explanation string (i18n key), and label the eligible action as an opt-in cloud connection.

- [ ] **Task 5 — DMA connector identity + disconnect (AC: 6, 7, 8)**
  - [ ] 5.1 Represent the DMA connection as its own connector identity (a distinct `ConnectorMetadata.name`, e.g. `'linkedin_dma'`) so it reports state independently of the extension `LinkedInConnector`. Reuse `BaseDataConnector`; do not extend the extension connector's `fetchData` for snapshots (that arrives in 59.2).
  - [ ] 5.2 Implement disconnect: delete DMA keychain tokens, flip DMA connector state to `disconnected`, mark consent revoked (`revokeConsent` pattern), and offer connector-scoped source-record deletion via the Story 52.1 repository. Deletion is user-confirmed, never automatic.
  - [ ] 5.3 Optional single validation ping to `memberSnapshotData` to confirm the token — no pagination, no writes.

- [ ] **Task 6 — Tests (AC: 2–8)**
  - [ ] 6.1 Unit: DMA OAuth config yields ONLY `r_dma_portability_3rd_party` and never mutates the extension scope array.
  - [ ] 6.2 Unit: consent write sets `consent_type: 'linkedin_dma'` and `expires_at = min(lifetime, granted_at+365d)`; expiry-approaching predicate fires at the default threshold; expired consent reports expired, not connected.
  - [ ] 6.3 Unit: geo-gate blocks an ineligible caller in the main process (red) and allows an eligible one (green).
  - [ ] 6.4 Unit: disconnect deletes DMA keychain tokens, marks consent revoked, and leaves the extension `personalflow-linkedin-oauth` account and extension connector untouched; source-record deletion is invoked only on user confirmation.
  - [ ] 6.5 No live-network test — the API surface is exercised in the spike (Task 1) and stubbed in unit tests. Native-module-free per Testing Rules (mock keychain/`SecureStorage` and the db handle).

## Dev Notes

### The spike is a real gate, not a formality

Story 52.1 gated implementation on a reviewed design doc; Epic 47 gated its cloud path on a validation spike. 59.1 does both: **do not build 59.2's paginated pull, 59.3's diff, or 59.4's scheduler on an unconfirmed API.** The single highest-value output of this story is the findings doc — it converts "we assume LinkedIn's DMA API returns company + position for CONNECTIONS" into a verified fact (or an honest re-scope). If CONNECTIONS turns out not to carry current-company/position, the entire job-change mechanic (59.3) changes shape — better to learn that in the spike than in 59.3's review.

### DMA is a SEPARATE integration from the existing LinkedIn plugin — do not entangle them

The existing `src/plugins/linkedin/` integration is the browser-extension/embedded-tab capture path (scopes `r_liteprofile`, `r_emailaddress`, `w_member_social`; keychain `personalflow-linkedin-oauth`; connector name `linkedin`). The DMA connector is a **second, independent** OAuth identity living alongside it:

- Different scope (`r_dma_portability_3rd_party`), different keychain account (`personalflow-linkedin-dma-oauth`), different `Integration` entity (`integration_type: 'linkedin_dma'`), different `Consent` (`consent_type: 'linkedin_dma'`), different connector name (`'linkedin_dma'`).
- **Why separate:** a user in the EEA might use both the extension capture AND the DMA pull; revoking one must never revoke the other. The source records they write are also distinct — extension writes `connector: 'linkedin'`, DMA writes `connector: 'linkedin_api'` (Story 59.2, per FR-AR50 "a distinct source from extension captures").

### Files to READ before writing (current state)

- `src/plugins/linkedin/services/LinkedInService.ts` — the OAuth flow you mirror. Key sites: `getOAuthConfig()` (`:331`, the extension scope array — **do not overload**), `startOAuthFlow()` (`:62`), `exchangeCodeForTokens()` (`:413`, PKCE), `createConsentEntity()` (`:464`), `revokeConsent()` (`:475`), `disconnect()` (`:302`), `createIntegrationEntity()` (`:347`).
- `src/plugins/linkedin/services/LinkedInApiHelpers.ts` — `storeTokensInKeychain()` (`:83`), `getTokensFromKeychain()`, `getValidAccessToken()` (`:118`), `buildLinkedInAuthHeaders()`. Mirror these with a DMA keychain account.
- `src/plugins/linkedin/LinkedInConnector.ts` — `BaseDataConnector` subclass + `ConnectorMetadata` shape (`:27`). The DMA connector is a sibling of this.
- `src/plugins/linkedin/index.ts` — plugin lifecycle (`onLoad`/`onUnload`, `connectorRegistry.register`). If the DMA connector registers here, mirror the existing `_connector` field/unregister symmetry.
- `src/services/kg/integrations/connectors/types.ts` — `AuthState` (`:91`), `ConnectorMetadata`, `SyncOptions`. The DMA connector reuses these.
- `src/plugins/gmail/services/oauth/GmailOAuthService.ts` — a second, cleaner OAuth-with-token-store precedent if the LinkedIn one is too entangled to mirror directly.

### Do NOT touch

- The extension capture path: `getOAuthConfig()` scopes, `personalflow-linkedin-oauth` keychain account, the `linkedin` connector, `routeLinkedinApi`, `linkedinTabHandlers`. 59.1 is additive.
- `computeProfileDiff`/`applyProfileDiff` (`src/electron/services/linkedinTabDiff.ts`) — that machinery is consumed by 59.3, not modified here.

### Geo-gating — decide the signal in the spike

No geo-gating infra exists today (grep found only `calendar-core/types.ts` mentions). Candidate signals: `Intl.DateTimeFormat().resolvedOptions().timeZone` (Europe/\* + Zurich), OS locale/region, or an explicit "I am in the EEA/Switzerland" attestation checkbox. The compliant-but-simple default is **explicit user attestation** (the DMA right is the user's; they assert eligibility) combined with a soft locale hint. Record the decision in AC1's doc. Enforce in the main process so hiding the button in the renderer is not the only gate.

### Naming conventions

Backend snake_case for DB/entity property fields (`consent_type`, `granted_at`, `expires_at`, `integration_type`); camelCase for TS methods/params. The `Consent`/`Integration` entities already use snake_case properties (see `createConsentEntity`). Renderer strings are i18n keys — no hardcoded copy for the opt-in label, the geo-gate explanation, or the re-consent action.

### Testing strategy

Pure unit tests, native-module-free (mock `SecureStorage`/keychain and the entity service). No live LinkedIn calls in CI — the live surface is the spike's job (Task 1). Pin the privacy/consent invariants: DMA disconnect never touches the extension account; consent expiry is `min(lifetime, +365d)`; the geo-gate fires in the main process.

### What this story does NOT do

- ❌ No `memberSnapshotData` pagination, no source-record writes (Story 59.2).
- ❌ No snapshot-to-snapshot diff, no job-change events (Story 59.3).
- ❌ No scheduler/cadence, no automatic re-consent prompting on a timer (Story 59.4).
- ❌ No change to the extension LinkedIn integration or its tokens/scopes/connector.
- ❌ No new dedup/matcher behavior (Story 52.3 owns the matcher; DMA source records flow through it in 59.2).

### Project Structure Notes

Files to CREATE:

- `docs/05-implementation/2026-07-06-linkedin-dma-spike-findings.md` (the gate deliverable)
- A DMA connector + OAuth surface inside `src/plugins/linkedin/` (commercial license header `LicenseRef-PersonalFLOW-Commercial`, mirroring `index.ts`) — e.g. `src/plugins/linkedin/dma/LinkedInDmaConnector.ts`, `src/plugins/linkedin/dma/LinkedInDmaOAuth.ts`. Keep DMA code in its own subfolder so "all Epic 59 changes" is a trivial PR diff.
- Tests mirroring the above under `tests/`.

Files to UPDATE:

- `src/plugins/linkedin/index.ts` — register the DMA connector (mirror `_connector` field + `onUnload` symmetry).
- Settings/connector renderer surface — add the geo-gated, labeled opt-in entry + consent-status line (reuse the existing connector settings component; add i18n keys).
- `src/plugins/linkedin/services/LinkedInService.ts` — only to extend the consent helper for the DMA `consent_type` (or add a sibling helper); do NOT alter the extension scope array.

NO file from the extension capture path is moved, renamed, or has its behavior changed.

### References

- Epic: `_bmad-output/planning-artifacts/epics/epic-59-linkedin-dma-connector.md` § "Epic 59 … Story 59.1: Validation Spike + Consent Flow" (lines ~989–1003); FR-AR49 (line ~87); Epic-59 header (line ~279); NFR-AR1 (line ~123).
- PRD: `_bmad-output/planning-artifacts/prds/prd-PersonalFlow-2026-01-28/prd.md` → FR76 (EEA/CH DMA connector, ≤1yr consent, geo-gated, audit-logged) (line ~833).
- Foundation dependency: `_bmad-output/implementation-artifacts/52-1-raw-source-record-layer.md` — `ContactSourceRecordRepository`, `contact_source_records`, connector union (extend for `linkedin_api`), and connector-scoped `deleteByEntity` used by AC6.
- Architecture review: `docs/05-implementation/2026-07-02-architecture-review-unknown-unknowns.md` → UU-1 (core LinkedIn feature needs an out-of-band data channel in default mode — DMA is exactly that consented channel), NFR-AR1 (opt-in cloud paths clearly labeled).
- Project context: `_bmad-output/project-context.md` → "no contact data leaves the machine without explicit consent (DMA/Parallel-style cloud paths stay opt-in and clearly labeled)"; snake_case backend/camelCase renderer; new `kg:*` channel turns TWO tests red (contract snapshot + registration count) — fix in the same PR.
- OAuth precedents: `src/plugins/linkedin/services/LinkedInService.ts`, `src/plugins/linkedin/services/LinkedInApiHelpers.ts`, `src/plugins/gmail/services/oauth/GmailOAuthService.ts`.
- MEMORY.md → "gmail.metadata scope forbids q + bodies" (scope-restriction discipline), "Plugin onLoad must rollback partial init", "Plugin migration nulls legacyBridge → dead guards" (mirror nullable-field/unregister symmetry).

## Open Questions for Architect (resolve during/after the spike, before 59.2)

1. **Self-serve reality.** Is "Member Data Portability API (3rd Party)" truly self-serve for a single developer app, or does it require LinkedIn partner/app review? If review is required, does that change the epic's ship timeline? (AC1 records the answer.)
2. **CONNECTIONS field coverage.** Does `domain=CONNECTIONS` actually return current company AND position/title (the diff signal for 59.3), or only name + profile URL? If only identity, 59.3's job-change mechanic must be re-scoped. (AC1 records the answer.)
3. **`LinkedIn-Version` + protocol headers.** Which `LinkedIn-Version` value works, and is `X-RestLi-Protocol-Version: 2.0.0` required? These are hard-coded constants 59.2 depends on. (AC1 records the answer.)
4. **Geo-gate signal.** Explicit user attestation vs. timezone/locale inference vs. both — which is the compliant-and-simple default, and where is it enforced? (AC5 + spike doc.)
5. **Consent lifetime source.** Does LinkedIn return an explicit consent-expiry, or must we always assume 365 days from grant? (AC3 `expires_at` computation.)

## Dev Agent Record

### Agent Model Used

Orchestrated by Claude (fable, orchestrator role) with implementation subagents on Sonnet 5 (backend + renderer, parallel) and an adversarial review pass on Opus.

### Debug Log References

N/A — no debug-log-worthy issues; typecheck/lint/tests were clean on first full verification pass after the two parallel implementation subagents landed.

### Completion Notes List

- **AC1 / Task 1 is BLOCKED, not completed.** No LinkedIn developer credentials exist in this environment and a live OAuth consent grant is an inherently human action. `docs/05-implementation/2026-07-06-linkedin-dma-spike-findings.md` was written honestly as "BLOCKED — pending human execution" with every empirical field (working `LinkedIn-Version` header, CONNECTIONS field coverage, quota/rate-limit behavior, consent lifetime, self-serve-vs-review) marked `_pending_` — no fabricated go/no-go verdict. A human must: register the "Member Data Portability API (3rd Party)" product, complete a live OAuth grant, call `memberSnapshotData` once, and fill in the Findings table. Stories 59.2–59.4 remain gated on that doc per Epic 47/52.1 discipline.
- **ACs 2–8 (Tasks 2–6) implemented** as consent-flow scaffolding that does not depend on unconfirmed API facts, per the story's own Dev Notes allowance. New module: `src/plugins/linkedin/dma/` — `dmaConstants.ts`, `dmaConsent.ts`, `dmaKeychain.ts`, `dmaGeoGate.ts`, `LinkedInDmaService.ts`, `LinkedInDmaConnector.ts`, `dmaHandlers.ts`.
- **Geo-gate (AC5) decision, implemented per Dev Notes' recommended default:** explicit user attestation (checkbox "I am in the EEA or Switzerland", persisted via settings key `linkedin_dma_geo_attestation`) is the sole enforcement signal, checked in `LinkedInDmaService.startDmaOAuthFlow()` — i.e. in the **main process**, before any DMA Integration entity is created or browser opened, so a direct IPC invocation bypassing the disabled renderer button is still blocked. A soft timezone hint (`Intl.DateTimeFormat().resolvedOptions().timeZone` starting with `Europe/`) is surfaced in the renderer as a pre-fill/hint only and never auto-attests. Documented as provisional in the findings doc, to be confirmed once the real spike runs.
- **Consent expiry (AC3):** `expires_at = min(reportedLifetime, granted_at + 365d)`; since LinkedIn's real lifetime is unconfirmed, the reported-lifetime input is currently always `undefined` so the computation resolves to `granted_at + 365d`. A `TODO(59.1-spike)` comment in `dmaConsent.ts` marks where the real lifetime plugs in once the spike records it.
- **No validation ping (AC8):** omitted entirely rather than exercised against a fake token — see findings doc rationale (a hardcoded, unverified `LinkedIn-Version` header would otherwise masquerade as a tested constant). No `memberSnapshotData` call exists anywhere in the new code; `LinkedInDmaConnector.fetchData()` returns an honest not-implemented result pointing at Story 59.2.
- **Extension capture path verified untouched** via `git diff` against the do-not-touch list: `LinkedInService.ts`, `LinkedInApiHelpers.ts`, `LinkedInConnector.ts`, `server/linkedinApiServer.ts`, `linkedinTabHandlers.ts`, `linkedinTabDiff.ts`, and all preload files show zero changes. DMA uses a fully separate scope (`r_dma_portability_3rd_party` only, built as a fresh array per call), keychain account (`personalflow-linkedin-dma-oauth`), `Integration`/`Consent` markers (`linkedin_dma`), connector name (`linkedin_dma`), and source-record connector (`linkedin_api`, added additively to `SourceConnector`).
- **Disconnect (AC6):** deletes DMA-only keychain tokens, flips the DMA connector to disconnected, revokes the `linkedin_dma` Consent (never the extension's `linkedin_integration` consent), and only calls `ContactSourceRecordRepository.deleteBySourceConnector('linkedin_api')` when the caller explicitly passes `delete_source_records: true` — never by default. Verified with negative-assertion tests.
- **Independent adversarial review (Opus)** found zero CRITICAL/MAJOR issues; verdict SHIP. It flagged one MINOR gap (no direct test of `handleDmaCallback`, the OAuth-callback→consent-write path) which was closed with `tests/unit/plugins/linkedin/dma/dmaCallback.test.ts` (5 tests: success path incl. PKCE/no-client_secret assertions and DMA-only keychain write, no profile/email fetch, invalid-state rejection, missing-code_verifier rejection, failed-token-exchange rejection).
- Verified before completion: `npm run typecheck` (clean), `npm run lint --max-warnings=0` (clean), targeted vitest run of all new/affected files — 124 tests passing, 0 failing. `git diff --stat` confirmed the do-not-touch scope.

### File List

**Created:**

- `docs/05-implementation/2026-07-06-linkedin-dma-spike-findings.md`
- `src/plugins/linkedin/dma/dmaConstants.ts`
- `src/plugins/linkedin/dma/dmaConsent.ts`
- `src/plugins/linkedin/dma/dmaKeychain.ts`
- `src/plugins/linkedin/dma/dmaGeoGate.ts`
- `src/plugins/linkedin/dma/LinkedInDmaService.ts`
- `src/plugins/linkedin/dma/LinkedInDmaConnector.ts`
- `src/plugins/linkedin/dma/dmaHandlers.ts`
- `src/renderer/src/components/settings/panels/LinkedInDmaCard.tsx`
- `src/renderer/src/hooks/app/useLinkedInDmaStatus.ts`
- `tests/unit/plugins/linkedin/dma/dmaConfig.test.ts`
- `tests/unit/plugins/linkedin/dma/dmaConsent.test.ts`
- `tests/unit/plugins/linkedin/dma/dmaGeoGate.test.ts`
- `tests/unit/plugins/linkedin/dma/dmaDisconnect.test.ts`
- `tests/unit/plugins/linkedin/dma/dmaHandlers.test.ts`
- `tests/unit/plugins/linkedin/dma/dmaCallback.test.ts`
- `tests/unit/components/settings/panels/LinkedInDmaCard.test.tsx`

**Updated:**

- `src/electron/validation/integrationSchemas.ts` (added `linkedInDma*` Zod schemas)
- `src/electron/validation/schemas.ts` (wired `schemas.linkedIn.dma*`)
- `src/plugins/linkedin/index.ts` (constructs/registers `LinkedInDmaService` + `LinkedInDmaConnector`, mirrors existing `_connector` field/unregister symmetry)
- `src/types/merge-source.ts` (added `'linkedin_api'` to `SourceConnector` + `VALID_SOURCE_CONNECTORS`, additive only)
- `src/renderer/src/components/settings/panels/IntegrationsPanel.tsx` (mounts `LinkedInDmaCard`)
- `src/renderer/src/i18n/locales/en.json`, `src/renderer/src/i18n/locales/fr.json` (`settings.linkedinDma.*`, 18 keys each, real French translations)
- `tests/unit/plugins/linkedin/index.test.ts` (connector-registration count 1→2, DMA unregister assertion)
- `tests/unit/components/settings/IntegrationsPanel.test.tsx` (narrowed a role query that collided with the new card's Connect button)

**Explicitly untouched (verified via `git diff`):** `src/plugins/linkedin/services/LinkedInService.ts`, `src/plugins/linkedin/services/LinkedInApiHelpers.ts`, `src/plugins/linkedin/LinkedInConnector.ts`, `src/plugins/linkedin/server/linkedinApiServer.ts`, `src/electron/handlers/migrated/linkedinTabHandlers.ts`, `src/electron/services/linkedinTabDiff.ts`, `src/main/preload.ts`, `src/main/preload/**`.
