# ADR-0021: Multi-provider calendar architecture + shared oauth-core kit

**Status:** Accepted
**Date:** 2026-07-12
**PR:** #622

## Context

The calendar plugin's core (`calendar-core`: normalized events, tagged-union
sync cursors, `ICalendarConnector`) was already provider-agnostic, but
everything around it was hardwired to "the one Gmail account": four copy-pasted
`provider: 'gmail'` KG lookups lived in the plugin health check, the auto-sync
trigger, the IPC handlers, and the Google connector itself, and the connector
discovered its own account rather than being handed one. In parallel, the
calendar plugin carried a hand-rolled `buildTokenAdapter` for OAuth that
duplicated Gmail's token logic but lacked single-flight refresh — it could race
the keychain write against a concurrent Gmail scan, both consumers reading and
rewriting the same `personalflow-gmail-oauth` blob. Adding a second provider
(Outlook/Graph, CalDAV) under that structure meant multiplying the hardwiring
and the duplicated OAuth code.

## Decision

Invert the account wiring and share the OAuth primitives:

- **oauth-core kit** (`src/plugins/oauth-core/`) — provider-parameterized OAuth
  primitives: PKCE/CSRF, auth-URL/code-exchange/token-refresh HTTP, expiry math,
  a generic keychain `OAuthTokenStore`, and a **single-flight `OAuthTokenProvider`**.
  Canonical Google/Microsoft provider profiles live in `oauth-core/providers`.
  Gmail's oauth helpers/token-store now delegate via byte-identical re-export
  shims (every import path and test preserved). The calendar plugin drops
  `buildTokenAdapter` and reads tokens through the shared single-flight provider
  against the same keychain blob, eliminating the refresh race.
- **Connector registry + account resolver + sync coordinator** (`calendar-core`)
  — `ConnectorRegistry` maps `CalendarProviderId → ICalendarConnector`;
  `CalendarAccountResolver` lists connected KG `Integration` entities across
  registered providers (via `providerVocabulary`, the single
  `CalendarProviderId ↔ Integration-entity provider` map); `CalendarSyncCoordinator`
  dispatches per account to a per-provider `CalendarSyncService` (which stays
  single-connector, unchanged). Connectors honour the `accountId` they are
  handed; account discovery is external. IPC handlers and the auto-sync scheduler
  talk only to the coordinator — thin and provider-agnostic. The calendar status
  IPC contract (`connected` + `lastSyncAt`) is preserved, so no renderer change.
- A provider registers only when its OAuth creds are configured (Microsoft stays
  dormant absent creds — no inert capability).

## Consequences

- Adding a provider is: implement `ICalendarConnector`, register its
  entity-provider value in `providerVocabulary.ts`, and `register()` its
  connector — no change to the resolver, coordinator, or handlers. Microsoft
  (Graph `calendarView/delta`) landed this way as the proof.
- One OAuth implementation is shared across Gmail and calendar; single-flight
  refresh is now guaranteed for any consumer of a shared grant blob.
- `syncNow` syncs every connected account; the resolver only surfaces
  `status: 'connected'` entities, fixing the old bug where handlers reported
  "connected" for a `pending` entity the connector could not use.
- Constraints introduced: the `integrations` TABLE remains dead — accounts are
  KG `Integration` entities, and any FK to `integrations(id)` is inert (dropped
  from the calendar sync tables in this PR). Three provider vocabularies must be
  kept distinct via `providerVocabulary`.
- Follow-ups this enables but does not yet deliver: the Microsoft OAuth connect
  flow (app registration + consent) to mint Outlook tokens, per-calendar
  enable/disable UI, and a multi-account status array (all need renderer/UX work
  to be non-inert).

## Alternatives considered

- **Keep the per-plugin OAuth code and copy it for each provider** — rejected:
  it duplicated the token logic and had already produced a keychain-write race;
  a second provider would multiply both.
- **Give each connector its own account discovery** (the pre-PR shape) —
  rejected: it re-hardcoded `provider: 'gmail'` in every connector and coupled
  connectors to `EntityService`. Externalizing discovery to one resolver keeps
  connectors dependent only on the `getValidAccessToken` seam.
- **Keep the `integrations(id)` FK** — rejected: it never referenced a written
  table and would break sync-state upserts if `foreign_keys` enforcement were
  ever enabled.
