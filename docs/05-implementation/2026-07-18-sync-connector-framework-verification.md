# Sync Connector Framework — Verification & Outlook Readiness (2026-07-18)

Status: verified against `dev` @ `5dfaf74d0`. Companion to issue #575 and
[2026-07-02-reference-implementations-contact-sync.md](./2026-07-02-reference-implementations-contact-sync.md).

## 1. What the framework is (as implemented)

Two deliberately different sync shapes coexist:

| Domain | Shape | Core | Connectors |
| --- | --- | --- | --- |
| **Contacts** | Two-way, conflict-aware (vdirsyncer-style) | `src/services/kg/sync/` — `SyncEngine`, `syncDecisionTable`, `SyncStatusRepository`, `SyncConflictRepository`, `RepositoryConflictSink`, `contentHash` | `src/plugins/apple-contacts/sync/AppleSyncConnector.ts` (Epic 53). **Outlook slots in here.** |
| **Calendar** | One-way import (remote → KG Meeting entities) | `src/plugins/calendar-core/` — `CalendarSyncService`, `CalendarSyncCoordinator`, `ConnectorRegistry`, `SqliteCalendarSyncStateStore` | `src/plugins/calendar/connectors/` Google + Microsoft (`ICalendarConnector` seam) |

This split is correct: calendar events have no local edit surface, so the
two-way engine's conflict machinery would be dead weight there. Contact sync
is where both sides mutate.

### The contact-sync contract (`SyncConnector.types.ts`)

The engine imports **only interfaces** (`SyncConnector`, `LocalStore`,
`SyncStatusStore`, `ConflictSink`, `TransactionRunner`) — zero implementation
imports (ADR-E2), so it stays native-module-free and unit-testable with fakes.
A provider connector implements exactly:

```
listChanges(sinceToken?) → AsyncIterable<{kind, ident, remoteRef?, remoteVersion?, payload?}>
upload(ident, payload)   → {remoteRef, remoteVersion}
deleteRemote(ident)
getNewToken()            → string | undefined   // read after draining listChanges
isFullResync?()          → boolean              // provider-neutral resync signal
```

Engine-owned invariants a connector inherits for free (all verified working
in the 2026-07-18 audit, each with unit coverage under
`tests/unit/services/kg/sync/`):

- **Changed = version stamp differs AND normalized content hash differs**
  (`contentHash.ts` — volatile-key exclusion, phone/email normalization,
  deterministic ordering) → no ping-pong from cosmetic provider rewrites.
- **StorageEmpty rail**: a side that was non-empty in the base snapshot and
  suddenly lists zero items aborts the run writing nothing.
- **Tombstones held until acknowledged**; GC only when both sides absent.
- **Idempotent resync**: initial sync == resync from empty token; `410
  Gone`/`DropEverythingEvent`-class signals map to `isFullResync() → true`
  → guarded mark-and-sweep instead of "unchanged".
- **Token discipline**: `newToken` is persisted only after a fully successful
  run; failures leave the old cursor so deltas re-deliver.
- **Conflicts are data**: both-changed-divergent outcomes land in
  `sync_conflicts` (idempotent per `(source, ident)`), engine holds open
  idents from one-sided overwrites on later runs.
- **No wall clocks in sync decisions** (dedicated test file).
- **Echo suppression** (connector responsibility, proven for Apple):
  writes tagged `transactionAuthor: 'PersonalFLOW'`, fetches exclude it.

Provider contract fixtures (`tests/unit/services/kg/sync/fixtures/` +
`contract/`) already prove the engine against BOTH event shapes: Apple
change-history and **Microsoft Graph delta** (`FakeGraphDeltaConnector`,
`graph-delta.contract.test.ts`, `resync-first.contract.test.ts`). The Outlook
contract semantics are pre-verified before the first line of production
connector code.

## 2. Outlook contact connector — slot-in design (Epic 54 candidate)

Per #575 §3 and the Graph delta contract fixtures, the connector is thin:

1. **Source id**: `outlook:<contactFolderId>` (one `SyncConnector` per folder;
   compose like `composeAppleSyncEngine.ts` does per-container).
2. **Delta feed**: `GET /me/contactFolders/{id}/contacts/delta`; persist one
   `deltaLink` per folder in a token store analogous to
   `AppleSyncTokenStore`. `@removed` → `{kind:'deleted', ident}`; replays are
   safe because the engine upserts idempotently by `(source, ident)`.
3. **Resync**: `410 Gone` / `syncStateNotFound` → drain full enumeration,
   return `isFullResync() === true`. The engine handles the rest (verified by
   `resync-first.contract.test.ts`).
4. **Auth**: reuse `oauth-core` (`OAuthTokenProvider` + `OAuthTokenStore` +
   `MICROSOFT_OAUTH_PROFILE`) — already built and in production for the
   Microsoft calendar connector; same keychain blob, single-flight refresh.
5. **Local side**: reuse `AppleLocalStore`'s pattern over
   `contact_source_records` with `connector='outlook'` (the source-record
   layer is connector-generic; survivorship happens at read per
   2026-07-09-survivorship-at-read-design.md).
6. **Write-back**: `upload()` via `PATCH /me/contacts/{id}` with
   `If-Match: @odata.etag`; etag becomes `remoteVersion`.
7. **Throttling**: poll on interval + app-focus; ≤4 concurrent, budget 10k
   req/10min/mailbox (no webhooks without a public endpoint).

What does NOT need building: decision table, conflict storage/review,
resync rails, hashing, token discipline — all shared.

**Prerequisites** (tracked as issues, found in the 2026-07-18 audit): the
conflict-resolution ident→entity translation (fixed in the same PR as this
doc), production write-back wiring, and per-item poison quarantine are
engine-side gaps that would otherwise ship into Outlook too.

## 3. Apple Calendar — the missing provider

`CalendarProviderId` reserves `'caldav'` (`calendar-core/types.ts`), the
vocabulary maps it (`providerVocabulary.ts`), and `ConnectorRegistry` accepts
any `ICalendarConnector` — but **no CalDAV/iCloud/EventKit connector exists**.
"Apple calendar sync" is currently a declared-but-unimplemented provider.
Two candidate shapes when prioritized:

- **CalDAV (iCloud)**: app-specific password auth, REPORT sync-collection
  (RFC 6578) gives real delta semantics that map cleanly onto
  `CalendarConnectorCursor`; works for iCloud-hosted calendars only.
- **EventKit (local macOS)**: reads everything the user's Calendar.app
  already syncs (iCloud, Google, Exchange) via a native bridge — the same
  pattern as the Epic 53 `AppleChangeHistoryBridge`; macOS-only, needs
  Calendar permission.

EventKit covers more accounts with no credentials and matches the
local-first posture; CalDAV is platform-neutral. Decision deferred to a
product call — tracked as an issue.

## 4. Deferred findings backlog (not fixed in the hardening PR — file as issues)

Apple / engine:

1. **[P1] Write-back to Apple dead in production** — `WriteBackQueueService.enqueue`
   (WriteBackQueueService.ts:44) has zero production callers; `legacyBridge.ts:84`
   wires `writeBackQueueService: null`; nothing invokes `macContacts:syncContactToApple`;
   `FIELD_MAP` (AppleContactsWriteBack.ts:25-33) covers only 7 fields (no
   emails/phones/addresses). "Bidirectional" is one-way.
2. **[P2] Change-history bridge never enabled** — `index.ts:132-176` never calls
   `authorize()`/`watchChanges()`; live change notifications dead, poll-only.
3. **[P2] Conflict policy decorative** — `PolicyDrivenConflictSink` wired nowhere
   (`composeAppleSyncEngine.ts:255` uses plain `RepositoryConflictSink`); nothing
   reads `macContacts.conflictResolutionPolicy`. Tested-but-dead code.
4. **[P2] Poison item pins cursor forever** — token advances only when
   `failed === 0` (`SyncEngine.ts:225-227`); one permanently failing ident means
   the cursor and `lastSyncCompletedAt` never persist. Needs retry cap/quarantine.
5. **[P2] Shared-email natural-key guard can fuse distinct people** — a shared
   household email is "decisive" (`composeAppleSyncEngine.ts:133-141`); also the
   guard is O(N²) on initial import (full-table `getBySourceConnector('apple')`
   scan per new ident).
6. **[P2] KG-side edits can never surface engine conflicts** — the engine's local
   side (`contact_source_records` connector='apple') is written only by the engine
   itself, so `decideBothPresent` never reaches CONFLICT for user edits; divergence
   silently resolves remote-wins at the raw layer. Design work with (1).
7. **[P3] Legacy `apple_sync_state` readouts stale post-cutover** — the settings
   "Sync states" section and `getStatus().lastSync` read a table the engine no
   longer writes (`macContactHandlers.ts:229-242`).
8. **[P3] `macContacts:getConflicts` vs `resolveConflict` id-space mismatch** —
   getConflicts returns `sync_conflicts` rows while resolve* still resolves
   `apple_sync_state` ids; no renderer caller for either (dead channels), and
   `ConflictDetectionService.applyResolution` writes without `transactionAuthor`.

Calendar:

9. **[P2] Microsoft delta window frozen at first sync** — `buildInitialDeltaUrl`
   (MicrosoftCalendarConnector.ts:298-312) anchors -7d/+90d permanently; events
   past the window never sync until a provider 410.
10. **[P2] Disconnect is ephemeral** — `calendar:disconnect` only stops the
    scheduler; no persisted flag, no `calendar_sync_state`/entity cleanup; next
    launch reports connected again.
11. **[P2] 410 resync pass wasted** — `isFullResync` bubbles into totals but
    nothing schedules the follow-up pull or reconciles orphaned Meetings
    (documented deferral, CalendarSyncService.ts:20-25).
12. **[P3] Per-calendar selection unimplemented** — `calendar_account_calendars`
    (incl. `sync_enabled`) is a dead table; coordinator hard-codes primary-only.
13. **[P3] Attendee linker has no cross-event resolution cache** —
    O(events×attendees) `findByEmail`+`queryRelations` queries per pass.
14. **[Feature] Apple Calendar provider missing** — see §3.

Stale tracker state: **#568** is partially fixed by Story 55.4 (interaction
plumbing + UI exist; Gmail feed wired) but `contact_list_cache.last_interaction_date`
still derives from Meeting/Note `created_at` (sync time, not event time) and never
sees email interactions; the calendar half was dormant until this PR. **#575**'s
engine + Apple connector ACs are implemented (Epic 53); remaining scope is the
Outlook connector (§2) and items 1/4/6 above.

## 5. Verified end-to-end wiring (contact + calendar surfaces)

- IPC: `macContacts:*` (19 channels) and `calendar:*` (6 channels) registered
  via plugin `ipcFactory` with rollback on failed load; preload allowlist
  covers both prefixes; contract snapshot includes them.
- KG writes: `participated_in` in canonical Contact→Meeting direction;
  interaction rows dedup on `(contact_id, source, source_ref)`;
  `contact_list_cache` trigger direction regression-tested (#589).
- oauth-core: single-flight refresh shared Google grant (calendar v1 reuses
  the Gmail consent), Microsoft gated on configured credentials.
