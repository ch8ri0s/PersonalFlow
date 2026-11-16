# ADR-0041: Plugins get contact sync as a host-composed, connector-bound `PluginContext.contactSync` capability

**Status:** Accepted
**Date:** 2026-10-15
**PR:** #960

## Context

Story 54.2 syncs a connected Microsoft 365 account's Outlook contacts into PersonalFLOW through the shared `SyncEngine`. Four constraints shaped the integration:

- **The engine is frozen (ADR-E2).** Nothing under `src/services/kg/sync/**` may change. Multi-account support had already arrived through `source` scoping and `sync_cursors` (ADR-0039).
- **The Outlook plugin has a strict boundary (ADR-0040).** It may import nothing from `src/services` or `src/repositories`, not even type-only. It therefore cannot construct `SyncEngine`, `SourceRecordLocalStore`, the conflict sink, `SyncCursorStore` or any repository itself. Apple Contacts composes its own engine inside the plugin (`composeAppleSyncEngine`), but that is the loose-boundary shape, and the repo flags a plugin constructing core services as the smell to avoid.
- **New contacts must be real contacts.** Emails, phones and the employer have to land as `has_email` / `has_phone` / `works_at` relations so they appear in the Contacts list. A raw-record-only import would not produce them. That means going through `ContactWorkflowService`.
- **Init order.** Plugins load in an earlier init phase than the contact workflow and `DuplicateDetectionService`, so neither exists when `PluginContext` is built.

## Decision

- **A new plugin capability, `PluginContext.contactSync: PluginContactSyncAccess | null`.** It has two methods:
  - `runSync({ source, makeConnector(cursor) })`;
  - `lastCompletedAt(source)`.

  The plugin supplies only a `SyncConnector` factory, which receives the persisted cursor (or `null`). The host owns everything else.
- **Host composition lives in core, not in the plugin.** `src/services/kg/integrations/contactSync/createContactSyncAccess.ts` builds a fresh engine per run. The pieces are:
  - the `SyncStatusRepository` base snapshot;
  - a `PolicyDrivenConflictSink` with an empty policy, so conflicts stay open for review;
  - a `SourceRecordLocalStore` scoped to the request's `source`;
  - cursor load and save through `SyncCursorStore`.

  The cursor is saved **only** when the engine returns a new one.
- **Each access is bound to one provenance connector.** `src/electron/initialization/contactSyncWiring.ts` maps plugin name → `SourceConnector` (`CONTACT_SYNC_CONNECTORS`, which today contains only `outlook → outlook`). Every other plugin gets `null`. A request whose `source` does not start with `<connector>:`, or is only the bare prefix, throws. A plugin can therefore only write its own connector's raw records.
- **The host owns side effects.**
  - **`kg:change`:** broadcast for `contact` **and** `company` when `applied > 0` or a conflict was auto-resolved. The `company` broadcast is needed because the contact workflow find-or-creates `works_at` companies.
  - **First-sync dedup:** after a source's first run that both saved a cursor and applied changes, `DuplicateDetectionService.runHistoricalSweep()` runs fire-and-forget under the shared `historical_sweep` dedup job slot. It steps aside if a sweep is already active, so it never aborts one the user started.
- **New idents become contacts through the contact workflow.** The creator resolves the workflow lazily on every call, because it is initialized after the plugins. The sweep runner arrives through `setContactSyncSweepRunner` from `ElectronAdapter`.
  - A run with no cursor yet (a first sync) skips the per-contact duplicate check, because the sweep covers those contacts. Later runs get the check.
  - An existing contact is reused only by its own remote id. Name and email matching is left to dedup.
- **The engine's connector contract crosses the boundary type-only.** `SyncConnector`, `ConnectorEvent`, `RawRecord` and `SyncRunSummary` are re-exported from `src/plugins/core/types.ts`, alongside the `IDataConnector` re-exports from ADR-0040.
- **The engine itself is unchanged.** `git diff origin/dev -- src/services/kg/sync` is empty.

## Consequences

- A new delta-stream contact plugin needs only three things: a `SourceConnector` value and its survivorship rank (Outlook ranks after Apple), an entry in `CONTACT_SYNC_CONNECTORS`, and a `SyncConnector` implementation. It never touches the engine, the repositories or the broadcast.
- `PluginContext` grows. Every construction site and test fake must supply `contactSync` (usually `null`). Because `plugins/core/types.ts` now depends type-only on `SyncConnector.types`, changing the engine's connector contract is now a plugin-contract change.
- Two compositions of the same engine now exist: Apple's in-plugin `composeAppleSyncEngine` and the host's `createContactSyncAccess`. Moving Apple onto the capability is follow-up work. Until then, a change to composition policy (cursor-save rule, broadcast rule, conflict sink) must land in both.
- Late-initialized dependencies are reached through a lazy getter (workflow) and a module-level setter (sweep runner). Until those are set, creation returns a typed failure and the sweep logs a skip. A sync triggered before boot completes degrades; it does not crash.
- The capability is sync-in only. Outlook's `upload` / `deleteRemote` throw `NotSupportedInReadOnlyMode`. Write-back (Story 54.4) will need the access to carry an outbound path.
- Deferred to `deferred-work.md`:
  - automatic sync triggers;
  - "delete synced data";
  - B6–B10: the first-sync sweep gate, later-run contacts that reach no review queue, the invisible background sweep, singular email/phone blocking keys, and PII in the create-failure log.

## Alternatives considered

- **Let the plugin compose the engine itself, the Apple shape.** Rejected. It is impossible under ADR-0040's strict boundary, and it would repeat the composition in every plugin.
- **Inject raw `IDatabaseAccess` / repositories into the plugin.** Rejected. It hands a plugin the whole database and breaks the boundary in spirit while keeping it in imports.
- **Extend the engine for per-folder or multi-account streams.** Rejected by ADR-E2. One source per account (`outlook:<Graph user id>`) carries its per-folder delta links inside one versioned cursor, so the engine stays untouched.
- **One source per folder.** Rejected by the owner in favour of one source per account. A folder move must not delete or duplicate a contact, which is why immutable ids are used.
- **Create contacts directly from raw records.** Rejected. Emails, phones and company would not become relations and would not show in the Contacts list.
