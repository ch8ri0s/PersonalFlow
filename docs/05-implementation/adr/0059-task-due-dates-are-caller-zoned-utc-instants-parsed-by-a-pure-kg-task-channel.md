# ADR-0059: Task due dates are caller-zoned UTC instants, parsed by a pure `kg:task:` channel

**Status:** Accepted
**Date:** 2026-10-18
**PR:** #987
**Renumbered:** drafted as ADR-0049; given this number when committed, because ADR-0049 on dev is the audit choke point (PR #981).

## Context

The Tasks and reminders item (Attio recon M9, slices m9-1 to m9-4) needs natural-language due dates ("tomorrow 14:30", "fri", "in 3 days", ISO dates). The renderer needs a live preview while the user types, and later slices (scheduler, bucket queries) must agree on one way to store a due date. Two things make this hard: day arithmetic across DST transitions (N × 24h drifts by an hour), and the difference between "due on a date" and "due at a time", which affects how overdue, today and upcoming buckets are computed. The main process must not silently use its own clock or `process.env.TZ`, because tests and future multi-device sync need the result to be reproducible.

## Decision

- Task IPC lives under a new `kg:task:` channel namespace, registered through `IPCHandlerFactory` in `src/electron/handlers/migrated/taskHandlers.ts` with a narrow `TaskHandlerServices` interface. It starts empty, and m9-2 adds `TaskService` to it.
- Due-date parsing is a **pure function** in `src/services/kg/tasks/parseDue.ts`: `parseDue({ text, now, tz })`. The caller passes the current instant and IANA zone; the function never reads the clock or the process time zone, and it returns `null` instead of throwing.
- A due date is stored as `{ due_at: <UTC ms>, due_has_time: boolean }`. A due without a time is the UTC instant of **local midnight in the caller's zone**, with `due_has_time = false`. Consumers compare date-only dues by local date, not by instant.
- Day arithmetic works on the local calendar (via `Intl.DateTimeFormat`), never by adding N × 24h. There is no third-party date library.
- `kg:task:parseDue` has no service dependency and is called directly from the handler.

## Consequences

- The renderer can preview parses through the typed client (`taskOperations.ts`, with snake_case → camelCase conversion at the bridge) and get the same result the main process stores.
- m9-2 (`TaskService`, bucket queries) and m9-3 (`TaskReminderScheduler`) must use this `due_at` / `due_has_time` pair. Bucket boundaries ("start of today", "end of today") must be computed in the user's zone, and a date-only due must not be treated as overdue at 00:01 on its own day.
- A change of time zone after storage moves the wall-clock meaning of date-only dues. This is accepted for a single-user desktop app. m9-3 re-arms on time-zone change.
- The parser is English-only for now. Localized phrases will need a new parser entry point, not changes to the storage shape.

## Alternatives considered

- **Date-library parsing (chrono-node, date-fns-tz, Luxon):** rejected to avoid a broad new dependency for a small grammar, since `Intl` covers the zone math.
- **Storing date-only dues as `YYYY-MM-DD` strings:** rejected to keep a single numeric column that sorts and compares together with timed dues. The `due_has_time` flag carries the distinction.
- **Parsing with the main-process clock and zone:** rejected because it is not pure, cannot be property-tested across zones, and can disagree with the renderer's zone.
