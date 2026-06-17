# ADR-0001: Inferred connections are ephemeral; only user decisions persist

**Status:** Accepted
**Date:** 2026-06-05
**PR:** #494

## Context

PersonalFLOW can infer likely contact↔contact connections from shared meeting
attendance (co-attendance). The question was where these inferences live. The KG
stores everything as entities/relations/observations, so the obvious move would
be to materialize inferred edges as relations. But an inference is a derived,
volatile signal: the moment calendar data changes the inference changes, a
persisted inferred relation would drift from its source, pollute exports, and
blur the line between user-asserted facts and machine guesses. Privacy/local-first
also demands the signal never leave the device and never be logged with PII.

## Decision

Inferred connections are **computed live and never persisted**. The new
`RelationshipInferenceService` (`src/services/kg/relationship/`) scores a focal
contact's co-attendees on demand (pure scoring split into `coAttendanceScoring`)
and returns ephemeral edges. Only the user's *decisions* are durable:

- **Promote** → writes a real `met_at` relation (newly registered in the
  relation-type registry: TS union + Zod enum).
- **Dismiss** → writes a *suppressed* `AISuggestion` so the pair is excluded from
  future inference.

Three additive IPC channels under the existing `kg:relation:` prefix
(`inferConnections` / `promoteInferred` / `dismissInferred`) expose the service;
the renderer carries inferred edges as an **additive optional** `inferred` field
on `GraphEdgeData`. The whole feature is gated by
`experimental.inferredConnections`: with the flag off, no inferred edges are
produced and `GraphData` is byte-identical to pre-feature. Promote/dismiss emit
append-only audit events (`relationship_inference.confirmed|dismissed`) carrying
ids/signal/confidence only — no titles or names.

## Consequences

- Exports and the relation graph stay clean: only `met_at` (a user-confirmed
  fact) is ever stored; ephemeral guesses cannot leak into portability output.
- Backward compatibility is structural, not behavioral — the flag-off path
  short-circuits before any inferred edge exists, so the additive `GraphData`
  field is provably inert.
- Re-inference on every open means scoring must stay cheap (2-hop scoped read,
  p95 budget < 150 ms); there is no cache to invalidate but also no precompute.
- Future signals (shared employment, email co-recipient, ML link prediction)
  plug into the same ephemeral-score → promote/dismiss contract rather than
  inventing new persistence.

## Alternatives considered

- **Persist inferred edges as relations** (e.g. a `maybe_met` relation): rejected
  — derived data drifts from its source, contaminates exports, and erodes the
  user-asserted-vs-inferred distinction the KG depends on.
- **Cache scored inferences in a side table**: rejected for slice 1 — adds
  invalidation complexity for a read that fits the latency budget live; can be
  revisited if the 2-hop read proves too slow at scale.
