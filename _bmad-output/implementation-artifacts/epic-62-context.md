# Epic 62 Context: Consent Asked, Enforced, and Withdrawable

<!-- Generated from planning artifacts. Regenerate with compile-epic-context if planning docs change. -->

## Goal

Before PersonalFLOW reads Gmail or Mac Contacts data, the user sees exactly what is and is not accessed; their answer is recorded honestly, binds the main process, and can be withdrawn at any time without dismantling the integration or re-authenticating to restore it. Existing connected users are grandfathered by a sealed one-shot backfill that never claims they clicked Allow. Scope is Gmail and Mac Contacts only — brownfield work inside the existing Electron app, not a new surface or migration.

## Stories

- Story 62.1: Grandfather existing integrations without claiming a click
- Story 62.2: See what an integration reads before connecting it
- Story 62.3: Gmail data access requires consent
- Story 62.4: Apple Contacts access requires consent
- Story 62.5: Withdraw consent without disconnecting
- Story 62.6: Understand why an integration stopped

## Requirements & Constraints

**Activation and disclosure.** Connect for `gmail` or `macContacts` checks `granted === true`, not mere record existence — absent and revoked records both route to the consent dialog. Allow writes `source: 'user_granted'` before connect; decline writes nothing and does not connect. Already-granted consent bypasses the dialog (grandfathered users therefore never see disclosure unless they open the integration detail themselves — a deliberate, accepted position).

**Main-process enforcement.** Gmail token acquisition and Apple read-direction operations consult consent gates on every call with no caching. Gates return `CONSENT_REQUIRED` when consent is missing or revoked, and `CONSENT_UNAVAILABLE` when the consent read fails — distinct codes so the UI never confuses a store error with a user decision. Explicit revocation (`granted: false` with `revoked_at`) refuses regardless of seal state. Revocation takes effect at the next token acquisition or operation, not mid-batch.

**Seal interlock.** Both gates route through one shared pure function over `(consent record, seal present)`. With the seal present, an absent consent record refuses; with the seal absent, an absent consent record allows — so a failed or unrun backfill never bricks a working integration. The seal (`privacy.consentBackfill.v1`) is written only after all backfill writes succeed.

**Backfill.** One-shot startup backfill runs after handler registration (not from `ConsentService.initializeService()`). Gmail backfills when connected; Mac Contacts when `lastImportAt` is set or `writeBackEnabled` is true (the latter is evidence of prior read use, not a write-direction grant). Records carry `source: 'grandfathered'`; audit action is `grandfather`, never `grant`. Writes are serialised per integration type; three consecutive startup failures surface in logs (62.1) and the diagnostics panel (62.6).

**Mac Contacts per-direction consent.** Write-back requires both `mac_contacts` read consent and `macContacts.writeBackEnabled`; read consent alone never confers write authority. Revoking read consent blocks write-back too; disabling write-back blocks only write-back.

**Revocation.** Interactive consent row offers Revoke when granted, Review-and-allow when absent or revoked. Revoking blocks operations immediately while leaving credentials in place; re-granting requires no re-authentication. Revoke confirmation states imported data is retained and stops refreshing — not deleted — with per-integration truthful deletion copy (Gmail has no provenance-scoped delete).

**Surfacing and disclosure.** The consent dialog presents both "what is accessed" and a "You can" control section naming the audit log. Connect success confirmation names the audit entry written (Gmail keys off `gmail:oauth:completed`, not OAuth invoke return). All seven enumerated `getValidAccessToken` call sites must distinguish consent codes from generic token failure. Connection status polling reports true connection state when consent is revoked; the Integrations card distinguishes connected-but-blocked from disconnected.

**Non-functional.** Dialog and backfill are the only writers of activation-consent grants (`integration_type`-keyed; feature-consent writers are out of scope). Audit must never attribute a user grant to a non-user action. All user-facing strings via `useTranslation()` with en/fr parity. Consent dialog carries `DialogDescription`; icon-only controls need `aria-label`; colour is not the sole state indicator. Diff coverage ≥80% on changed lines; `check:repo-coverage` passes; no new `check:components` violations.

## Technical Decisions

Consent is a KG `Consent` entity with JSON properties — adding `source` requires no SQL migration. `ServiceResult.code` already carries string codes; no result-type change needed. IPC payloads stay snake_case; renderer uses typed IPC clients in `src/renderer/src/ipc/clients.ts`. One new `kg:privacy` channel is required for the `decline` audit writer (existing grant/revoke channels absorb the `source` parameter as a schema change only). `PluginContext` gains a `consentService` field wired from a single host instance; gates import `ConsentService` as type-only and receive `Pick<ConsentService, 'getConsent'>` injected — mirroring `appleConsentGate`, never constructing core services inside plugins. Gmail gate lives under `src/plugins/gmail/`; shared interlock is defined in 62.3 and reused by Apple in 62.4. Unit tests mock the db handle (type-only `better-sqlite3` import); integration tests use the `node-db` vitest project. `IntegrationDataAccess.tsx` is restored from git history for manifest rendering inside the dialog.

## UX & Interaction Patterns

**ConsentDialog** anatomy: "PersonalFlow will:" (accessed data from manifest) plus "You can:" (revoke in Settings, view synced data in Audit Log, export or delete — deletion clause must be per-integration truthful). Plain language, bulleted lists, Cancel always available, audit log named explicitly.

**Integration Consent Flow** (five steps): user initiates → dialog explains access → OAuth/system permission → success confirmation with audit info → Settings shows connected status. Adaptive Consent Depth (persona-adaptive streamlined vs. detailed) is out of scope for this epic.

Consent-blocked operations show a message naming consent as the cause (never "not connected") with an affordance to the integration's consent row. `CONSENT_UNAVAILABLE` gets a separate "couldn't verify consent" message.

## Cross-Story Dependencies

Story order carries safety sequencing and is release-critical: **62.1 (backfill + seal) → 62.2 (activation dialog) → 62.3 (Gmail gate) → 62.4 (Apple gate) → 62.5 (revocation UI) → 62.6 (consent-state surfacing)**. Gates must follow backfill so the seal exists before strictness activates; revocation UI (62.5) must follow gates (62.3/62.4) because FR22 requires revoking to block operations; 62.6 must be last because it surfaces error codes the gates introduce — until it ships, refused operations report as broken connections. Story 62.3 defines the shared interlock that 62.4 routes through; 62.5 reuses 62.2's disclosure dialog for re-grant; 62.6 completes FR29's user-visible half deferred from 62.1.

**Outside this epic:** Calendar connectors are ungatable via `GmailService` (separate OAuth path). Apple engine upload path is ungated by `writeBackEnabled`. [#788](https://github.com/ch8ri0s/PersonalFlow/issues/788) (`deleteUserData` over-matches Consent rows) remains open.
