# ADR-0061: Blocking keys are re-keyed post-commit on every write path via `ContactDedupPort.rekeyContacts`

**Status:** Accepted
**Date:** 2026-11-25
**PR:** #1100

## Context

After DW-282, only creates/edits through `ContactWorkflowFacade` kept `contact_blocking_keys` current. Merges, undo, Apple sync updates/tombstones and the headless MCP server left keys stale or skipped the duplicate check. `BlockingKeyRepository.getCandidates` has no `is_current` filter, so stale rows of merged-away contacts also crowd real candidates out of the per-contact fan-out cap. Apple-created ids drained before `setContactDedupChecker` ran (plugins load before the checker is set) were dropped.

## Decision

- `ContactDedupPort` (`src/plugins/core/types.ts`) gains `rekeyContacts(entityIds)`: re-key only, no duplicate check, per-id isolated, best-effort, never throws. The Apple plugin calls it for contacts it updates or tombstones (chunks of 200, yielding between chunks).
- `EntityMergeService` takes an optional stored-state `blockingKeyService` dependency and re-keys survivor, losers and restored contacts after a committed merge, field-selection merge or undo — never inside the transaction.
- A shared helper `deduplication/blocking/rekeyContacts.ts` recomputes from stored state, or removes the key row (`BlockingKeyService.removeForEntity`) when the id is no longer a current Contact.
- The Apple dedup port buffers ids (deduplicated, capped at 10,000) while the checker is null and flushes once when it is set.
- A group queued by the background check is announced with the Apple-shaped graph-change event; the headless MCP server wires the automatic check only on a writable database.

## Consequences

- Every contact write path outside the facade must re-key post-commit; new plugins mutating contacts should use `ContactDedupPort.rekeyContacts`.
- Re-key dependencies are optional, so composition roots must be pinned by wiring tests (added in this PR).
- The renderer does not yet refetch the Duplicates badge/queue on the event (tracked as DW-338).
- Key computation rules (DW-298/299/300) are deliberately unchanged and deferred.

## Alternatives considered

- Routing Apple-updated ids through `checkNewContacts`: rejected, it would run duplicate checks on existing contacts.
- Relying on the sweep's `processPair` to drop non-current candidates: rejected, it runs after the fan-out cap.
