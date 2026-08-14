# Consent on Activation — Design

**Date:** 2026-08-13
**Status:** Approved, ready for implementation planning
**Scope:** Gmail and Mac Contacts

## Problem

Per-integration consent has a store, an audit trail, and an IPC surface
(`ConsentService`, `Consent` entities, `kg:privacy:*`), but no moment at which a
user is actually asked. The former Privacy-tab "Consent Management" sub-menu was
the only writer of `granted: true` for `gmail` and `mac_contacts`, and it was
removed as redundant with the Integrations tab. Two consequences:

- Nothing in the UI can grant or revoke consent for these integrations.
- `appleConsentGate` reads a store nothing writes. It fails open on absence, so
  it enforces nothing for any user who has not explicitly revoked.

Meanwhile Gmail has no consent gate at all: `GmailService.getValidAccessToken()`
hands out a token to any caller, and every remote Gmail and Calendar fetch runs
off that token.

The product already contains two working consent-at-activation implementations
to model this on:

- **LinkedIn extension capture** — a disclosure dialog gates an explicit opt-in,
  and the main process refuses capture routes with `403 consent_required` until
  granted.
- **AI cloud providers** — a `CloudConsentDialog` gates cloud mode, and
  `LLMProviderRegistry` withholds credentials without consent.

The AI cloud case is also a cautionary tale. Its dialog writes the settings key
`ai.cloudConsented` while its gate reads `ConsentService` entities
(`ai_cloud_anthropic` and siblings) that nothing ever writes. The two halves
never meet. This is latent rather than live only because
`CLOUD_AI_PROVIDERS_ENABLED = false`. The governing constraint for this design
follows directly: **the dialog must write the same store the gate reads.**

## Decisions

| Decision | Choice |
|---|---|
| Enforcement depth | Real gate, enforced in the main process |
| Enforcement placement | Gate the access token, not each caller |
| Existing users | Backfill a consent record, marked `grandfathered` |
| Scope | Gmail and Mac Contacts only |
| Revocation | In the integration's detail dialog; blocks operations, keeps the connection |

Explicitly out of scope: LinkedIn (already gated, at a finer granularity, in the
main process — rewriting it risks breaking something that works), Google
Calendar (no `IntegrationType`, no manifest, would need a full set of accurate
en/fr disclosure strings), and the AI cloud consents (dormant behind a disabled
feature flag).

## Architecture

One store — `Consent` entities via `ConsentService` — written in exactly one
place per outcome and read by the gate. Three units, each independently
testable.

| Unit | Purpose | Depends on |
|---|---|---|
| `IntegrationConsentDialog` (renderer) | Render the manifest disclosure, return allow or decline. Pure presentation, performs no IPC. | `useIntegrationManifest`, `IntegrationDataAccess` |
| `useIntegrationConsent` (renderer hook) | Read consent, grant, revoke. Owns the IPC calls and fails closed on read error. | `privacyClient` |
| Per-integration consent gates (main) — one for Gmail, one for Apple | Decide allow or refuse at call time, never cached. | `ConsentService.getConsent`, shared seal-interlock policy |

Gmail's gate and Apple's gate stay separate implementations of one policy. They
guard genuinely different mechanics — a network token versus local system
access — and forcing them through a shared abstraction would buy nothing. What
they *do* share is the seal-interlock decision function described below, which
is a pure predicate over `(consent record, seal present)` and belongs in one
place precisely because getting it wrong in one gate is invisible from the
other.

### Disclosure content

`IntegrationManifest.ts` already defines `accessed_data` and `not_accessed_data`
per integration as i18n keys, served to the renderer by `useIntegrationManifest`
and already translated in en and fr. No new disclosure copy is required for
either in-scope integration.

`IntegrationDataAccess.tsx` is restored from git history. It already renders
that manifest with expand/collapse and error states. It was deleted only
because its host — the Privacy-tab consent card — was in the wrong place. It
now becomes the body of the consent dialog.

## Activation flow

`IntegrationsPanel.handleConnect` is the interception point. It already wraps
`actions.onConnect` and already performs post-connect branching for Mac
Contacts, so the shape fits without restructuring.

```
Connect clicked (gmail | macContacts)
  └─ hasConsent?
      ├─ yes → actions.onConnect(id)              [unchanged path]
      └─ no  → IntegrationConsentDialog
                 ├─ Decline → return; never connected, no Consent entity written
                 └─ Allow   → grantConsent(type, source: 'user_granted')
                              └─ then actions.onConnect(id)
```

The grant is written **before** the connect call. An OAuth flow the user
abandons therefore leaves an honest record: they consented, they simply did not
finish authorising. The reverse ordering would allow a completed OAuth run to
proceed ungated if the grant write failed.

## Enforcement

Independent of the activation flow, and effective regardless of which handler or
background job initiates the work.

```
GmailService.getValidAccessToken(integration_id)
  └─ gmail consent gate → refuse?          [seal interlock applies]
       └─ yes → ServiceResult{ success: false, code: 'CONSENT_REQUIRED' }

Apple sync / import / write-back
  └─ appleConsentGate → refuse?            [seal interlock applies]
```

`ServiceResult` already carries an optional `code?: number | string`, so
`CONSENT_REQUIRED` needs no change to the result type.

`GmailService.getValidAccessToken` is the sole funnel for every remote Gmail and
Calendar call — `gmailDataHandlers`, `GmailScanAdapter`, `GmailScanService`,
`GmailHeaderEnvelopeStream`, and the plugin's `index.ts` all route through it,
and every `fetch` in `gmailApiClient.ts` consumes the token it returns. Gating
there covers every call that exists today and every one added later: a future
Gmail feature cannot forget the gate, because it cannot obtain a token without
passing it.

### Plugin boundary for the Gmail gate

The gate lives under `src/plugins/gmail/`, so ADR-011 applies: plugins reach core
services through `IPluginContext` rather than constructing them.

`appleConsentGate` is the right template here, contrary to how it first reads.
It imports `ConsentService` as a **type only** and receives the instance as a
narrowed parameter — `Pick<ConsentService, 'getConsent'>` — so it carries no
runtime coupling to the core service at all. ESLint permits this on two
independent counts: the `**/src/services/**` restriction sets
`allowTypeImports: true`, and the rule's configuration deliberately exempts
relative paths, with the written rationale that connector plugins need shared
utilities such as `CompanyExtractionService` and the scanning infrastructure.
The boundary targets absolute barrel imports, not file-level relative ones.

The friction point sits one level up, in the wiring rather than the gate.
`AppleContactsSyncService` value-imports `ConsentService` and calls
`new ConsentService(db, entityService)`, constructing a core service inside a
plugin. That is what the Gmail work must not copy.

Stated as a rule: the gate function depends on a narrowed **type** and takes its
dependency injected; the plugin's composition point resolves `ConsentService`
from `IPluginContext`; neither constructs a core service directly.

The two rejected placements, recorded so the choice is not relitigated:

- **Per-entrypoint checks** (mirroring `appleConsentGate` literally) form a
  checklist across seven-plus call sites. Checklists rot; this is the pattern
  that produced the gap being filled.
- **Declarative middleware in the handler factory** covers only IPC-initiated
  work. Background sync, the scan scheduler, and `GmailHeaderEnvelopeStream`
  never pass through IPC, so the gate would look complete while missing exactly
  the paths that run unattended.

## Backfill

A one-shot, sealed backfill runs at startup from
`src/electron/initialization/integration-services.ts`. It deliberately does not
run from `ConsentService.initializeService()`, because that service is
constructed in three separate places — `ElectronAdapter`, `privacyHandlers`, and
`AppleContactsSyncService` — and would run the backfill up to three times.

```
seal = settings['privacy.consentBackfill.v1']
if seal is true → skip entirely
else:
  gmail:        Integration entity status === 'connected'      → write consent
  mac_contacts: settings['macContacts.lastImportAt'] present
                or macContacts.writeBackEnabled === true       → write consent
  each write guarded by "no Consent entity exists for this type yet"
  set seal = true
```

Provenance requires two small extensions to `ConsentService`:

- `grantConsent` accepts `source: 'user_granted' | 'grandfathered'` and persists
  it as a property on the `Consent` entity.
- The audit action union widens from `'grant' | 'revoke'` to include
  `'grandfather'` and `'decline'`.

The audit log must never claim a user clicked Allow when they did not.

## The seal interlock

This applies to **both** gates, not only Apple's.

For Apple, tightening `appleConsentGate` from fail-open to strict directly
contradicts the warning written into that file today: treating an absent record
as a revocation "would brick sync for every pre-Story-6-4 install." For Gmail
the gate is new, which makes the same exposure easy to miss — a strict Gmail
gate shipped without the interlock would refuse tokens to every already-
connected user the moment the backfill failed to write their record.

The backfill is what makes strictness safe in both cases. Strictness is
therefore **conditional on the seal**, never unconditional:

```
seal present → absent record = REFUSE   (backfill ran; absence is meaningful)
seal absent  → absent record = ALLOW    (backfill has not run or failed)
```

In both gates an *explicit* revocation (`granted === false` with a stamped
`revoked_at`) refuses regardless of the seal. The interlock softens only the
treatment of absence, never of a recorded "no".

This is one pure decision function over `(consent record, seal present)`, shared
by both gates and unit-tested on both branches. Duplicating the logic per gate
is the failure mode being designed against: an interlock that is correct in the
Apple gate and forgotten in the Gmail gate looks correct in every test that
exercises them separately.

Without this interlock, a backfill that throws on a slow first launch turns into
silently dead Gmail and Apple sync, with no signal to the user beyond nothing
happening.

## Revocation

`IntegrationDetailDialog` today shows a read-only `consent.grantedAt` row. That
row becomes an interactive consent row carrying Revoke, or Review-and-allow when
consent is absent or revoked.

Revoking blocks operations immediately but leaves credentials in place, so
re-granting costs one click rather than a full OAuth round trip. This matches
how both existing gates already behave: `appleConsentGate` and the LinkedIn
capture gate each block without dismantling the connection.

The consent row is extracted into its own `IntegrationConsentRow` file rather
than grown inside `IntegrationDetailDialog`, which is already large and subject
to the `check:components` size gate.

## Error handling

| Case | Behaviour |
|---|---|
| Grant write fails | Do not proceed to connect; surface the error. Never activate on an unrecorded consent. |
| Consent read fails at the gate | Refuse, with a distinct code `CONSENT_UNAVAILABLE` rather than `CONSENT_REQUIRED`, so the UI reports "couldn't verify consent" instead of "you declined". |
| User declines | Write no `Consent` entity — absence already refuses under a strict gate — but record a `decline` audit entry, so "we asked, they said no" is in the log. |
| Revoked mid-scan | The gate is call-time and uncached, so the next token fetch refuses. The in-flight batch completes; there is no mid-batch abort. |
| Gmail status polling | Unaffected. `gmailHandlers` deliberately avoids `getValidAccessToken` on status polls, so a revoked integration still reports its true connection state. |

## Testing

Unit:

- `IntegrationConsentDialog` renders manifest accessed / not-accessed content
  and returns allow and decline.
- `useIntegrationConsent` grants, revokes, and fails closed when the read errors.
- The shared seal-interlock decision function: absent + sealed refuses, absent +
  unsealed allows, and an explicit revocation refuses on both branches.
- Both gates route through that function — asserted per gate, so an interlock
  correct in one and forgotten in the other cannot pass.
- Backfill idempotency — running twice yields exactly one record per integration
  — and `grandfathered` provenance on backfilled records.
- `IntegrationDataAccess` gets its own test. It never had one; it was covered
  only transitively through the deleted `ConsentToggle.test.tsx`, and it is now
  load-bearing for a consent decision.

Integration (`node-db` project, real SQLite):

- Grant, then `getValidAccessToken` succeeds.
- Revoke, then `getValidAccessToken` returns `CONSENT_REQUIRED`.

Guard:

- No path other than the consent dialog and the backfill ever writes
  `granted: true`, so the single-writer property is mutation-proof rather than
  merely true on the day it was written.

Gates: diff coverage ≥80% on changed lines; `check:components`;
`check:repo-coverage`. `npm run test:integration` is run locally, since PR CI
runs integration tests observe-only.

## Risks

- **Backfill correctness drives enforcement correctness.** A missed integration
  in the backfill becomes a blocked integration once the seal is set. The seal
  must be written only after all writes succeed, never alongside a partial run.
- **Gmail's connected flag can be stale.** `gmailHandlers` notes the Integration
  entity can report `connected` while the keychain has no tokens. Such a user is
  grandfathered into consent for an integration that is not truly connected;
  harmless, since consent alone grants no access, but it means backfill counts
  are not a reliable measure of active integrations.
- **`CONSENT_REQUIRED` is a new failure reason** for callers that currently read
  any token failure as "not connected". Each caller needs auditing so the UI
  does not mislabel a consent refusal as a broken connection.
