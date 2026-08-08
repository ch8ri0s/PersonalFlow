# ADR-0033: Analytics PII is stripped at the IPC choke point, not at call sites

**Status:** Accepted
**Date:** 2026-07-31
**PR:** #711

## Context

The telemetry consent notice (`TelemetryService.TELEMETRY_DATA_DESCRIPTION`) makes an absolute promise to the user: *"No personal contact data, names, emails, or relationship information is ever collected."* Enforcement of that promise was distributed across every renderer call site.

An audit found it broken in several places at once: `contact_field_edited` shipped `oldValue`/`newValue`, several events shipped raw search query text, `useContactEnhancement` shipped `contact_name`, and page views attached `document.title` and `document.referrer` (a contact detail view's title *is* a person's name).

The structural reason the leak recurred is that the renderer analytics hooks accept and spread an arbitrary `...metadata` object into event properties. Under that shape the set of keys reaching PostHog is open-ended and unknowable from any single file, so no amount of call-site review — or of adding a linter rule per offending key — can establish the guarantee. A reviewer can only ever prove the call sites that exist today are clean.

Every analytics event, however, does pass through exactly one place: the `analytics:*` IPC handlers in the main process, immediately before `PostHogService.capture()`.

## Decision

Enforce the no-PII guarantee once, in the main process, at the IPC boundary. `src/services/kg/privacy/analyticsPayloadSanitizer.ts` filters every payload before it reaches the PostHog transport, using a deny-by-default policy for free text:

- numbers, booleans and `null` always pass — counts, durations and flags cannot carry contact data;
- strings pass **only** when their key is in `SAFE_STRING_PROPERTY_KEYS`, an allowlist of structural vocabulary (`source`, `fieldName`, `action`, `direction`, `status`, …). Keys are normalized (lowercased, separators removed) so `fieldName`, `field_name` and `FIELD_NAME` cannot each be a separate hole;
- everything else — objects, arrays, `undefined`, and every non-allowlisted string — is dropped silently;
- `redactPagePath()` replaces UUID- and long-identifier-shaped route segments with `:id`, so a page view records *which screen* was opened and never *which record*.

Adding a key to the allowlist is explicitly a privacy decision, documented in the module header: the key must name a fixed vocabulary (a column name, a UI element id, an enum), never user content. A unit test asserts the allowlist contains no content-bearing key, so widening it deliberately is possible and widening it accidentally is not.

Call sites are still cleaned when they are obviously wrong (search now sends `searchLength`, not `query`), but that is defence in depth, not the guarantee.

## Consequences

- The consent promise becomes reviewable in one file instead of across the renderer. A privacy audit reads the allowlist and the policy, not every `track()` call.
- New analytics events are safe by construction. A developer who adds an event carrying a name or an email gets a silently reduced payload rather than a leak, and the failure mode of forgetting the rule is lost telemetry — not a broken promise.
- The cost is a deliberate one: an event whose legitimate string property is not on the allowlist arrives at PostHog with that property missing, and nothing warns at the call site. Diagnosing "my property isn't showing up" means checking `SAFE_STRING_PROPERTY_KEYS`. This asymmetry is intentional — failing closed on a privacy boundary is worth an occasional lost dimension.
- The same choke-point argument applies to any future outbound channel (crash reporting, error aggregation). Each needs its own sanitizer at its own single egress, or must route through this one; a new transport that does not pass a boundary of this kind reopens the problem.
- Related decisions in the same PR: Opik transmission is now gated on an explicit `privacy.opikEnabled` opt-in (a credential's presence no longer implies consent), `*.posthog.com` was added to the network allowlist the Privacy panel presents, and `privacy.crash_reporting_enabled` now defaults to `false`.
- Still open, and deliberately out of scope here: `verifyRequest()` is advisory — nothing enforces the network allowlist at the Electron `session`/`webRequest` layer, so it documents intent rather than blocking egress.

## Alternatives considered

**Sanitize in the renderer, at the analytics wrapper.** Rejected: the renderer is where the untrusted spread happens, and main-process code should not trust a renderer-side guarantee. Doing it in main also covers any future non-renderer producer.

**Blocklist known-bad keys (`oldValue`, `newValue`, `query`, `contact_name`).** Rejected: it can only ever encode the leaks already discovered. Deny-by-default inverts the burden — a new leak requires someone to deliberately add its key to the allowlist.

**Per-event typed schemas replacing the open `...metadata` parameter.** Stronger in principle, and compatible with this decision, but it is a large refactor of every analytics hook and it still leaves the guarantee distributed across schema definitions. The choke point delivers the guarantee immediately and remains valid if typed schemas are introduced later.

**Regex-based PII detection on values (email/phone shapes).** Rejected: a person's name matches no regex. Key-based allowlisting is the only filter that holds for names.
