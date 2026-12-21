# ADR-0053: Record timeline is a merged read model with per-source keyset paging

**Status:** Accepted
**Date:** 2026-10-18
**PR:** #986

## Context

Story 11-3 (replica M4) adds a per-record activity timeline on the contact page. The timeline has to show five kinds of event together: `contact_interactions` rows, Meetings linked by `participated_in`, Notes linked by `has_note`, `field_update` observations (the ADR-0048 shape, Proposed when this was written and Accepted on 2026-10-19) and `merge_history` rows. The architecture rules out a new table for M4. The sources also store timestamps in different formats: `…Z` ISO, `+02:00` offsets, `YYYY-MM-DD HH:MM:SS` and date-only values. Strings in these formats do not sort correctly as text. Meetings also come in two property shapes, depending on whether calendar sync or the KG `EntityService` wrote them.

## Decision

- **No new storage.** The timeline is computed at read time. `RecordTimelineRepository` (`src/repositories/`) is read-only and has one method per source. Each query filters by the record id on an existing index, converts its timestamp to epoch milliseconds with `julianday`, drops rows whose timestamp cannot be parsed, and returns at most `limit` rows.
- **One total order:** `(occurred_ms DESC, kind ASC, id ASC)`. The kind names are alphabetical, so `kind ASC` is plain string order.
- **Keyset pagination with an opaque cursor.** The cursor holds the last event's key. `RecordTimelineService` (`src/services/kg/records/`) turns it into a bound for each source: `lt` when that source's kind sorts before the cursor's kind, `lte` when it sorts after, and `tie` (compare by id) when it is the same kind. It asks each source for `limit + 1` rows, merges them in memory, and sets `next_cursor` only when more rows remain. A cursor that cannot be decoded returns `INVALID_CURSOR`.
- **Reads that tolerate bad data.** Every JSON read goes through `CASE WHEN json_valid(x) THEN json_extract(x, …) END`. `json_extract` raises on malformed JSON, and SQLite does not guarantee that `AND` short-circuits. Meeting keys are read with `COALESCE` across both writer shapes (`startAt`/`start_time`, `externalId`/`external_id`). Payload fields that are missing or the wrong type become `null`.
- **Cross-source dedup.** A calendar interaction whose `source_ref` matches a participated Meeting's external id is dropped, so that event appears once, as the meeting.
- **Privacy.** Reads of `contact_interactions` select only `id`, `source`, `interaction_type` and `occurred_at`, never content columns.
- **IPC:** a new `kg:timeline:` namespace with exactly one channel, `kg:timeline:get`. It validates input with Zod (`entity_id`, optional `kinds`, `before_cursor`, `limit` from 1 to 100 with a default of 25), keeps the handler thin, and returns `SERVICE_UNAVAILABLE` when the service is not wired.

## Consequences

- Adding a timeline source means adding a repository method that follows the same rules (index-backed, `julianday` time, keyset bound) and a kind name in alphabetical position. An `EXPLAIN QUERY PLAN` integration test checks that every source uses an index.
- `in_list` and Task events are deferred until their relation type and entity kind exist.
- The composite `(entity_id, observation_type, observed_at)` index for `field_update` reads is not added here. Under ADR-0048 it ships with the first writer. If ADR-0048's payload shape changes, only `parseFieldUpdate` changes.
- Read cost grows with the number of sources: each page runs up to five queries of `limit + 1` rows. That is fine for a single record, but the design does not fit a global feed.
- The renderer client deep-camelCases response keys (AD-5), so nested object values in `field_update` payloads show camelCased keys.

## Alternatives considered

- **A materialised `timeline_events` table** kept up to date by every writer. Rejected because M4 rules out new tables, and it would need write hooks in five unrelated write paths.
- **A SQL `UNION ALL` with `ORDER BY`/`LIMIT`.** Not chosen. The per-source queries already keep each source on its own index, and merging in the service keeps payload parsing and cursor logic in TypeScript, where unit tests can pin them.
- **Offset pagination.** Rejected because events written between page loads would make pages skip or repeat rows. Keyset bounds keep pages disjoint.
