# ADR-0052: Relationship strength is a derived satellite refreshed by a domain scheduler

**Status:** Accepted
**Date:** 2026-10-18
**PR:** #985

## Context

Story 11.2 adds an explainable 0-100 relationship strength score per contact, using the M12 formula in `replica/attio/architecture.md` (recency, frequency, channel mix, co-attendance). The UI has to say why a contact has its score ("last met 3 days ago, 14 interactions this year") and the contacts table has to sort by it. The score has to:

- disappear with the contact (GDPR erase);
- stay current when new interactions arrive, without a generic job table (AD-19);
- never hold the single SQLite writer for a whole pass (in the spirit of AD-14);
- run locally only, with no network calls (AC-018).

New interactions are written through `ContactInteractionRepository`. That repository is constructed in several places: `RepositoryManager`, the handlers and the calendar plugin. A scheduler therefore cannot be injected into every instance.

## Decision

- **Storage:** a new `relationship_scores` satellite table with one row per contact. `contact_id` is the PK, with an FK to `entities(id)` and `ON DELETE CASCADE`. The row stores every formula component (`recency`, `frequency`, `mix`, `coattend`, `days_since_last`, `interactions_12m`, `has_email_12m`, `has_calendar_12m`, `meeting_count`), plus `score`, `band`, `formula_version` and `computed_at`. The score does not go in entity properties or in a denormalised `entities` column. `idx_relationship_scores_score` backs the sort. The repository is `RelationshipScoreRepository`.
- **Computation:** a pure function, `relationshipStrengthScoring.ts`, reuses the `coAttendanceScoring` primitives (`sizeFactor`, `recencyFactor`, `meetingSize`) and combines them with the inference service's noisy-OR. It adds no new decay constants. `RelationshipScoreService` reads the 12-month window from `contact_interactions` and writes the satellite. It writes no observations.
- **Refresh:** `RelationshipScoreScheduler` is a domain scheduler started in the phase-init layer (`relationship-score-wiring.ts`). It runs a nightly full pass at 03:00 local time, and a catch-up pass 10 minutes after boot when the last pass is more than 24 h old. Full passes run in keyset batches of 500 with a yield between batches. It also recomputes a single contact 30 s (debounced) after a new interaction for that contact.
- **Insert signal:** `src/repositories/contactInteractionEvents.ts` is a module-level listener set. Every `ContactInteractionRepository` instance emits to it, and only when the INSERT really created a row (`info.changes > 0`). Each listener runs in its own try/catch, so a failing listener never fails the write. The event fires **before** any enclosing transaction commits. The 30 s debounce makes that safe, because the recompute runs long after the commit.
- **IPC:** a new `kg:strength:*` namespace with three channels. `get` and `recompute` take `contact_id`. `list` is a batch read of up to 5000 ids for the table column. All three use Zod schemas and return `SERVICE_UNAVAILABLE` when the service is missing. They go through the existing generic `window.kg.invoke` bridge, so no new preload module was needed.
- **Sort:** `EntityQueryBuilder` accepts `order_by: 'strength'`. It orders by a correlated subquery on the satellite PK rather than a JOIN, so unscored contacts sort last instead of dropping out, and no WHERE or COUNT path has to know about the satellite. The sort is always strongest first, whatever direction is requested.

## Consequences

- A change to the formula must bump `formula_version`, so that stale rows can be found and recomputed.
- `relationship_scores` is one more table that `resetTestState` wipes and that the table-coverage guard checks.
- The module-level event port is a second change-signal mechanism beside the injected after-commit port in ADR-0051. Unlike that port, it fires before commit, which is acceptable here only because of the debounce. A future subscriber that acts on the event without a delay would see uncommitted, possibly rolled-back, interactions. Such a subscriber should move to the ADR-0051 port.
- Scores are only as fresh as the last nightly pass or debounced recompute. The UI shows stored values and never recomputes on read.
- Deferred: a "needs attention" filter, tunable weights and score history.

## Alternatives considered

- **Score in entity properties or an `entities` column:** rejected. The score is derived data that is recomputed wholesale, and the components needed for explanations would clutter the entity.
- **Generic job table or queue:** rejected by AD-19, which prefers domain schedulers.
- **Injecting the scheduler into each `ContactInteractionRepository`:** not practical, because the repository is constructed in several independent places.
- **JOIN for the strength sort:** rejected, because an inner join drops unscored contacts and a join would have to be taught to the WHERE and COUNT paths.
- **A dedicated preload module for `kg:strength`:** unnecessary, because the `kg:` prefix is already allowlisted on the generic bridge.
