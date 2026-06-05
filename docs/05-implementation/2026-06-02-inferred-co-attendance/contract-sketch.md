# Contract sketch — Inferred Co-Attendance Connections (slice 1)

> Lightweight contract draft for beat 2. This is an **in-process Electron IPC**
> boundary (no HTTP), so §4 is expressed as `ServiceResult` outcomes + error
> codes rather than HTTP status codes. Promote to Zod schemas at the handler
> seam once the squad has consent on this sketch.
>
> **Tribe:** PersonalFlow · **Slice:** 2026-06-02-inferred-co-attendance · **Owner:** Olivier · **Date:** 2026-06-02 · **Revised:** 2026-06-03 (beat-2 blockers resolved)
> **Frame:** [`./frame.md`](./frame.md) · **Design:** [`../../superpowers/specs/2026-06-02-inferred-contact-connections-design.md`](../../superpowers/specs/2026-06-02-inferred-contact-connections-design.md)

---

## 1. Boundary

Renderer graph layer (typed IPC client in `src/renderer/src/ipc/clients.ts`) ↔ main-process
`RelationshipInferenceService` + `RelationshipServiceFacade` + `AuditLogService`, via the IPC
handler factory. Three operations: **read** inferred connections, **promote** one to a real
relation, **dismiss** one.

## 2. Direction

Renderer → main, synchronous `ipcRenderer.invoke` (request/response) for all three. No event
channels in this slice. Wire format is **snake_case**; the renderer client transforms to/from
**camelCase** (transformer layer only).

## 3. The shape

All payloads validated by Zod at the handler seam, both directions. Wire = snake_case.

### Read — `kg:relation:inferConnections`

```ts
// request
type InferConnectionsRequest = {
  contact_id: string;
  size_cap?: number;          // default 10  (meetings with more attendees contribute 0)
  floor?: number;             // default 0.35 (drop connections below this confidence)
  half_life_months?: number;  // default 12  (recency decay)
};

// response: ServiceResult<InferredConnection[]>
type InferredConnection = {
  from_entity_id: string;     // canonical-ordered pair (see §5 / open Q)
  to_entity_id: string;
  signal_type: 'co_attendance';   // slice 1 is single-signal
  confidence: number;             // [0,1]
  evidence: string;               // human-readable, e.g. "Co-attended 3 meetings, most recently 'Q3 Planning' (Mar 2026)"
  breakdown: {
    co_attendance: {
      shared_meeting_count: number;
      most_recent_meeting: { title: string; at: string }; // ISO-8601 UTC
      organizer_link: boolean;   // true if one side organized a shared meeting
      recurring_link: boolean;   // true if a shared meeting is part of a recurring series
    };
  };
};
```

> `evidence`/`breakdown` carry meeting titles — allowed in the **UI payload** (the renderer
> displays them). The privacy no-go forbids titles/names in **logs**, not in this response.

> **Inference rules (resolved beat 2):** the `size_cap` filter counts **total invited
> attendees** (`Meeting.properties` / `CalendarAttendee[]`), not just matched Contacts;
> per-meeting `size_factor = 1 / (n − 1)` for invited count `n`, and `0` when `n > size_cap`.
> Pairs that already have **any explicit relation** (either direction) are **excluded** from
> results — confirmed/known links never reappear as inferred.

### Promote — `kg:relation:promoteInferred`

```ts
// request
type PromoteInferredRequest = {
  from_entity_id: string;
  to_entity_id: string;
  signal_type: 'co_attendance';
  confidence: number;
  evidence: string;
};
// response: ServiceResult<{ relation_id: string; already_existed: boolean }>
```

Creates a real `relation` of type **`met_at`** with `source: 'inferred'` and
`{ confidence, evidence, signal_type }` in `properties`; writes an audit record (§6).

### Dismiss — `kg:relation:dismissInferred`

```ts
// request
type DismissInferredRequest = {
  from_entity_id: string;
  to_entity_id: string;
  signal_type: 'co_attendance';
};
// response: ServiceResult<{ suppressed: true }>
```

Writes an `AISuggestion` row `status: 'dismissed'` keyed by the canonical
`(from_entity_id, to_entity_id, signal_type)`; writes an audit record (§6). Filtered out on
the next `inferConnections` call.

## 4. Outcomes (ServiceResult, not HTTP)

| `ServiceResult`            | Meaning                                                | Applies to                 |
| -------------------------- | ------------------------------------------------------ | -------------------------- |
| `{ ok:true, data }`        | Success                                                | all three                  |
| `INVALID_INPUT`            | Zod validation failed (bad id / out-of-range option)   | all three                  |
| `NOT_FOUND`                | `contact_id` is not a current Contact entity           | inferConnections / promote |
| `RATE_LIMIT`               | Factory rate limit exceeded                            | all three                  |
| `SERVICE_UNAVAILABLE`      | Inference/relationship/audit service not wired         | all three                  |

## 5. Idempotency

- **`inferConnections`** — pure read; naturally idempotent; no writes.
- **`promoteInferred`** — idempotent on the canonical pair + `met_at`: if the relation already
  exists, return its id with `already_existed: true` (no duplicate, no second audit record).
- **`dismissInferred`** — idempotent on `(canonical pair, signal_type)`: re-dismiss is a no-op
  (single suppression row).

> **Canonical pair rule (confirmed):** order the two entity ids
> lexicographically — `from_entity_id = min(a,b)`, `to_entity_id = max(a,b)` — so co-attendance
> (undirected) yields one stable pair for both suppression keys and `met_at` relations.

## 6. Audit

Every state-changing operation writes an `AuditLogService` event _(no PII in the event — ids,
type, timestamp only)_:

- `relationship_inference.confirmed` — on promote (action, from/to id, signal_type, confidence, timestamp)
- `relationship_inference.dismissed` — on dismiss (action, from/to id, signal_type, timestamp)
- `inferConnections` is a read → **no** audit record.

## 7. Performance budget

- **`inferConnections`** — p95 < **150 ms** for a focal contact with ≤200 meetings / ≤500
  distinct co-attendees (local SQLite, warm cache). Fetched in parallel with the base graph;
  must not regress the base contact-load read SLO (p95 < 50 ms on the 50k-entity fixture).
- **`promoteInferred` / `dismissInferred`** — p95 < **200 ms** (KG write SLO).
- Measured at the main-process handler boundary, server-side timer; Vitest gate on the fixture.

## 8. Backward compatibility

- New channels + new `GraphData` edge fields (`is_inferred`, `signal_type`, `confidence`,
  `evidence`) are **additive**.
- With `experimental.inferredConnections` **off**: these channels are not registered and the
  contact-load payload + `GraphData` shape are byte-identical to pre-feature (contract-diff gate).
- Renaming/removing a field or changing a shape → version bump + renderer Zod update in the
  **same commit**; the handler factory rejects shape drift at boot.

## 9. Open questions for beat 2

_Resolved in this revision (2026-06-03):_

- **Meeting-size source** → **total invited attendees** (`Meeting.properties` / `CalendarAttendee[]`), not matched-only. _(§3 inference rules)_
- **`size_factor` curve** → `1 / (n − 1)` for invited count `n`; `0` when `n > size_cap`. _(§3 inference rules)_
- **Pair canonicalization** → lexicographic min/max — now a **fact** in §5.
- **Already-related exclusion** → any explicit relation on the canonical pair (either direction) excludes it from inference; the `ALREADY_RELATED` error is **removed** in favour of upstream exclusion + idempotent `already_existed`. _(§3 inference rules, §4, §5)_
- **Audit event schema** → the two events specified in §6 (`relationship_inference.confirmed|dismissed`; ids/signal/confidence/timestamp; no PII).

_Remaining (non-blocking):_

- **Channel granularity** — keep dedicated `promoteInferred`/`dismissInferred` (recommended, to keep audit + provenance writes atomic server-side) vs reuse `kg:relation:create` + a thin dismiss channel.

---

> _Promote the three request/response shapes to Zod schemas at the handler seam once consented.
> This sketch stays as the Markdown companion next to the slice's `frame.md`._
