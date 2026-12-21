# ADR-0038: Integration consent gates share one pure interlock with seal-gated absence and a distinct unavailable code

**Status:** Accepted
**Date:** 2026-09-13
**PR:** #879

## Context

Epic 62 adds consent on activation for the Gmail and Mac Contacts integrations. Before this change the two paths did not match. Gmail had no consent gate on token acquisition or `startOAuth`. The Apple Contacts gate (`appleConsentGate`, Story 6-4) refused only on an explicit, persisted revocation. It treated both an absent record and an unreadable store as "allow", because refusing on absence would have bricked sync for every install that predated the `Consent` entity.

Story 62.1 changed that constraint. A fire-and-forget startup backfill now grandfathers every legacy connected install and then writes a seal (`privacy.consentBackfill.v1`). With the seal set, a missing record really is missing. Without it, the app does not know yet. Adding a Gmail gate as a second, independent policy would have meant two copies of the same four-branch classification, and a fix to one could silently miss the other.

There was also a reporting gap. The renderer could not tell "you have not consented" apart from "we could not read your consent", so a storage failure could show up as a decision the user never made.

## Decision

- **One pure interlock in core.** `src/services/kg/privacy/consentInterlock.ts` exports `classifyConsentAccess(record, sealPresent)`. It has no I/O, no `ServiceResult` and no logging. Its rules:
  - `granted: true` with no `revoked_at` → allow.
  - Any `revoked_at` stamp → refuse on both seal branches. This includes the inconsistent `granted: true` + stamp shape, which fails closed.
  - Absent or unstamped → refuse when sealed, allow when unsealed.
  The module lives in core, not in either plugin, because both plugins use it. It also owns the seal and failure-count keys, so core and renderer code never import `src/electron/**`. `consent-backfill.ts` re-exports those keys for its existing importers.
- **Plugin gates are thin readers.** `gmailConsentGate` and `appleConsentGate` get `Pick<ConsentService, 'getConsent'>` and a structural settings reader injected (ADR-011; they build no core services). They read the consent record and the seal on **every call**, with no memoisation, and map read failures. Neither holds a copy of the policy.
- **Two stable uppercase refusal codes.** `CONSENT_REQUIRED` means missing or withdrawn. `CONSENT_UNAVAILABLE` means the consent store or the seal could not be read, and only a gate wrapper produces it, never the interlock. An unreadable input always fails closed, and it is never reported as the user's decision. The seal is read as three states from `result.success`, because `getSetting` never throws. `ConsentGatedError` carries the code through catches that would otherwise flatten it to a message. The renderer derives its block reason from the same interlock (`consentBlocked.ts`).
- **Apple is inverted onto the interlock.** An absent `mac_contacts` record now refuses once the seal is set. The old "absence never refuses" reasoning is kept in the gate's docblock as explicitly obsolete.
- **The race window is closed at the allow edge.** When the Gmail gate would allow only because the store is unsealed, it reads the seal again right before allowing. That way a backfill finishing at the same moment still applies to that token acquisition.

## Consequences

- A policy fix lands in every integration gate at once. A new integration consent gate reuses `classifyConsentAccess` and owns only its reads. It must not add a local classification.
- Callers and UI must handle two refusal codes. `CONSENT_REQUIRED_CODE` is intentionally separate from the LinkedIn extension's lowercase HTTP `consent_required` (ADR-0034), which is a different transport the shipped extension depends on. Neither may be renamed to match the other.
- An unreadable settings or consent store now blocks Gmail and Apple entrypoints for as long as the failure lasts. This fail-closed behaviour is accepted on purpose, and the Diagnostics panel surfaces repeated backfill failures.
- The backfill's own `isSealed` still treats "unreadable" as "unsealed", which is correct for an idempotent retry. Gates must not reuse it.
- Withdrawing consent no longer requires disconnecting. Stored tokens and queued write-backs stay put, and re-granting resumes them.

## Alternatives considered

- **A separate policy per plugin.** Rejected: the two gates would drift, and the Apple gate's pre-seal "absence allows forever" rule was already out of date.
- **Keep failing open on an unreadable store.** Rejected: it ungates every entrypoint for a whole session on a storage fault. The seal now covers the legacy-install risk that fail-open used to guard against.
- **Refuse on absence without a seal.** Rejected: the backfill runs after handler registration, so the first engine tick could refuse grandfathered installs before they were backfilled.
- **One refusal code for both "declined" and "unreadable".** Rejected: the UI would report a storage failure as the user's choice.
