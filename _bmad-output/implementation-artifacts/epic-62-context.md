# Epic 62 Context: Consent Asked, Enforced, and Withdrawable

<!-- Generated from planning artifacts. Regenerate with compile-epic-context if planning docs change. -->

## Goal

Before PersonalFLOW reads Gmail or Mac Contacts data, the user sees exactly what is and is not accessed; their answer is recorded honestly, binds the main process, and can be withdrawn at any time without dismantling the integration or re-authenticating to restore it. Existing connected users are grandfathered by a sealed one-shot backfill that never claims they clicked Allow. Scope is Gmail and Mac Contacts only — brownfield work inside the existing Electron app.

## Stories

- Story 62.1: Grandfather existing integrations without claiming a click
- Story 62.2: See what an integration reads before connecting it
- Story 62.3: Gmail data access requires consent
- Story 62.4: Apple Contacts access requires consent
- Story 62.5: Withdraw consent without disconnecting
- Story 62.6: Understand why an integration stopped

## Requirements & Constraints

**Activation and disclosure.** Connect for `gmail` or `macContacts` checks `granted === true`, not mere record existence — absent and revoked both open the consent dialog. Allow writes `source: 'user_granted'` before connect; decline writes no Consent entity, does not connect, and records a `decline` audit entry. Already-granted consent bypasses the dialog (grandfathered users therefore never see disclosure unless they open integration detail — a deliberate, accepted position).

**Main-process enforcement.** Gates evaluate on every call with no caching. Refusals use `CONSENT_REQUIRED`; consent-read failures use `CONSENT_UNAVAILABLE` so the UI never confuses a store error with a user decision. Explicit revocation (`granted: false` with `revoked_at`) refuses regardless of seal state; inconsistent records (`granted: true` with `revoked_at`) fail closed as revoked. Newest stamped record wins when duplicates exist. Revocation takes effect at the next token acquisition or operation — not mid-batch. Gmail connection-status polling must still report true connection state when consent is revoked.

**Gmail gate surface.** Enforcement covers token acquisition (including internal `getMessages`/`getContacts` bypasses) and the main-process `gmail:startOAuth` handler — so ungated renderer Connect sites cannot leave users connected-but-blocked with no recovery. Calendar is out of scope: it uses a separate token path and is not gated here.

**Apple gate surface.** Five gated consultations: `syncFromApple` (import/`syncContacts`/`connector:sync` funnel), `syncToApple`, `syncContactToApple`, the write-back queue, and the engine run. The engine entrypoint cannot return a consent code (boolean-only result) and must log the code instead — surfacing must not expect a code from that path. Write-back queue requires both `mac_contacts` read consent and `macContacts.writeBackEnabled`; read consent alone must never confer write authority on the queue. Revoking read consent blocks write-back too; disabling write-back blocks only write-back. Granting read consent must not modify `writeBackEnabled` (enforced by static sweeps plus revoke-side behavioural assertion). **Known gaps (recorded, not fixed in 62.4):** engine `upload`/`deleteRemote` can still reach the real Contacts DB on read consent alone — do not "fix" by gating the whole engine pass (breaks FR33); plus four ungated surfaces: `macContacts:getStatus` (returns real contact preview, no dev fence), `ConflictDetectionService` (reads/writes Contacts), `connector:authenticate` → preview/`bridge.enable()`, and startup `enableBridgeWithRetry`. Product must accept or fund upload-side / surface gates separately.

**Direction coupling (FR32b).** Backfill treats `writeBackEnabled` alone as evidence of prior read use and can mint full `mac_contacts` read consent from that signal — the inverse of FR32's intended independence. Write-back revoke leaves no Consent entity / audit entry. Product decision, not an engineering fix inside this epic.

**Seal interlock.** Both gates share one pure function over `(consent record, seal present)`. Seal present + absent record → refuse; seal absent + absent record → allow (failed/unrun backfill must never brick a working integration). Seal (`privacy.consentBackfill.v1`) is written only after all backfill writes succeed.

**Backfill.** One-shot startup module after handler registration (not from `ConsentService.initializeService()`, which would run multiple times). Gmail when Integration status is connected; Mac Contacts when `lastImportAt` is set or `writeBackEnabled` is true. Records carry `source: 'grandfathered'`; audit action is `grandfather`, never `grant`. Writes serialised per integration type so dialog grant and backfill cannot race. Three consecutive startup failures: log with distinct marker (62.1) and expose in diagnostics (62.6); count persists across restarts and resets on success.

**Revocation UX.** Interactive consent row: Revoke when granted, Review-and-allow when absent/revoked (reuses the same disclosure dialog). Revoke blocks operations while leaving credentials; re-grant needs no re-auth. Confirmation states imported data is retained and stops refreshing — not deleted — with per-integration truthful deletion copy (Gmail has no provenance-scoped delete).

**Surfacing.** Dialog presents accessed/not-accessed from the manifest plus a "You can" section that names the audit log. Connect success confirmation names the audit entry (Gmail keys off `gmail:oauth:completed`, not OAuth invoke return). All seven enumerated `getValidAccessToken` call sites must distinguish consent codes from generic token failure. Integrations card distinguishes connected-but-blocked from disconnected.

**Non-functional.** Only the consent dialog and backfill may write activation-consent grants (`integration_type`-keyed; feature-consent writers are out of scope) — enforced by test. Audit must never attribute a user grant to a non-user action. i18n via `useTranslation()` with en/fr parity. `DialogDescription` required; icon-only controls need `aria-label`; colour is never the sole consent-state indicator. Diff coverage ≥80% on changed lines; `check:repo-coverage` passes; no new `check:components` violations. Consent row ships as its own file.

## Technical Decisions

Consent is a KG `Consent` entity with JSON properties — adding `source` needs no SQL migration. `ServiceResult.code` already accepts string codes. IPC payloads stay snake_case; renderer uses typed clients (`createIPCClient`), not raw `window.kg.invoke`. One new `kg:privacy` channel is required for the `decline` audit writer (existing grant/revoke channels absorb `source` as a schema change only). Plugins receive capabilities via `PluginContext` (AD-8 / ADR-011): add `consentService` on the host context; gates import `ConsentService` as type-only and take `Pick<ConsentService, 'getConsent'>` injected — never `new ConsentService(...)` inside plugins. Composition-root sweep for `new ConsentService(` covers all of `src/plugins/**`, not only gmail. Unwired consent/settings ports refuse with `CONSENT_UNAVAILABLE`. Gmail gate lives under `src/plugins/gmail/`; 62.3 defines the shared interlock that 62.4 routes Apple through. Unit tests stay native-module-free (type-only `better-sqlite3`); integration tests belong to `node-db`. Restore `IntegrationDataAccess.tsx` from git history for manifest rendering inside the dialog. New IPC channels must follow factory registration, Zod validation, allowlist, preload, and contract-integrity snapshot (AD-4). Integrations stay default-off, independently consented, revocable, and audit-logged (AD-10). PRD Integration Boundaries require explicit consent per direction for Mac Contacts write-back and clear revoke confirmation for already-imported data.

## UX & Interaction Patterns

**ConsentDialog:** "PersonalFLOW will:" (accessed data) and "You can:" (revoke in Settings, view synced data in Audit Log, export/delete — deletion clause per-integration truthful). Plain language, bulleted lists, Cancel always available, audit log named explicitly.

**Integration Consent Flow:** initiate → dialog explains access → OAuth/system permission → success confirmation with audit info → Settings shows connected status. Adaptive Consent Depth (persona-adaptive streamlined vs. detailed) is out of scope.

Consent-blocked operations name consent as the cause (never "not connected") with an affordance to the integration's consent row. `CONSENT_UNAVAILABLE` gets a distinct "couldn't verify consent" message.

## Cross-Story Dependencies

Preferred order: **62.1 (backfill + seal) → 62.2 (activation dialog) → 62.3 (Gmail gate + shared interlock) → 62.4 (Apple gate) → 62.5 (revocation UI) → 62.6 (consent-state surfacing)**. Gates must follow backfill so the seal exists before strictness; 62.6 must be last (it surfaces gate codes) and is a release prerequisite — until it ships, refusals look like broken connections. **62.5 is blocked only by 62.2 and 62.3**, not by 62.4 — Apple's explicit-revocation refusal already bound before 62.4; shipping 62.4 first is fine but must not be treated as a merge gate for 62.5. 62.5 reuses 62.2's disclosure for re-grant; 62.6 completes FR29's diagnostics half deferred from 62.1.

Ship as one epic (not ask-then-enforce): splitting would leave the seal's fail-open branch dead in the field, ship record-only consent if the second half slips, and leave a window with no revoke UI after `ConsentToggle` was removed.

**Outside this epic (do not claim closed):** Calendar ungatable via GmailService; Apple engine upload ungated by `writeBackEnabled`; four ungated Contacts surfaces above; backfill read-from-write-toggle inference; [#788](https://github.com/ch8ri0s/PersonalFlow/issues/788) (`deleteUserData` over-matches Consent rows) still open. [#787](https://github.com/ch8ri0s/PersonalFlow/issues/787) closed via 62.1. The Epic 62 foundation review closed the former `source: 'grandfathered'`-over-IPC gap by deriving `user_granted` provenance in main.
