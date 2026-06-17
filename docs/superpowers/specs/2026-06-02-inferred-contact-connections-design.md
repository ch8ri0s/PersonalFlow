# Inferred Inter-Contact Connections — Design Spec

**Date:** 2026-06-02
**Status:** Approved design + contract-check gate closed (2026-06-02); pending implementation plan
**Author:** Brainstormed with Claude (superpowers:brainstorming)
**Feature flag:** `experimental.inferredConnections`

---

## 1. Problem & Goal

When a user opens a contact, PersonalFLOW's graph today shows only **explicit** relations
(rows in the `relations` table). It does not surface the connections that are *latent* in
data the app already holds — that two contacts share an employer, or have repeatedly sat in
the same meetings.

**Goal:** On contact load, identify and surface likely **inter-contact connections** derived
from two signals:

1. **Historical work relationship** — both contacts worked at the same company, ideally with
   overlapping tenure.
2. **Shared event attendance** — both contacts attended the same calendar meetings.

These inferred connections render directly in the contact's Sigma graph, visually distinct
from confirmed relations, and are individually **promotable** (to a real relation) or
**dismissable**. The whole feature is **local-first and privacy-responsible**: derived links
are ephemeral, evidence-backed, never auto-asserted, and never leave the device.

### Primary outcome (decided)

**Render + promote.** Inferred edges appear live in the contact graph *and* each can be
confirmed (one-click promotion to a confirmed relation) or dismissed.

---

## 2. Data Readiness (grounding)

Established by codebase exploration; informs every decision below.

| Capability | Status | Location |
|---|---|---|
| `RelationshipInferenceService` (colleague/email/phone inference, `{confidence, evidence}`) | **Exists**, not wired to graph | `src/services/kg/intelligence/RelationshipInferenceService.ts` |
| `AISuggestion` store (pending → approve/dismiss) | **Exists**, not wired to graph | `src/repositories/.../AISuggestionRepositoryFacade.ts` |
| Calendar attendance: `Meeting` entities + `participated_in` relations (Contact → Meeting) | **Exists** | `src/plugins/calendar-core/` (`meetingEntity.ts`, `attendeeLinker.ts`) |
| Attendee detail: `email`, `isOrganizer`, `responseStatus`, series `recurrenceId` | **Captured** | `src/plugins/calendar-core/types.ts` |
| Employment as `works_at` relations (current + former) | **Exists**; start/end dates often absent (only when LinkedIn/manual supplied) | `src/repositories/relation/RelationCRUDRepository.ts` |
| Sigma edge `strength`/`confidence` fields + dashed-overlay + `edgeReducer` styling hooks | **Exists**, unused | `src/renderer/src/components/RelationshipGraph/SigmaGraphCanvas.tsx`, `types/graph.ts` |
| `FilterOptions.minStrength` confidence control | **Exists** | `types/graph.ts` |
| Email co-recipient lists | **NOT captured** (Gmail stores only aggregate `from_count`/`to_count`) | — out of scope |

**Implication:** co-attendance is the strongest signal (data is fully present); shared
employment is partial (employer identity is reliable, tenure dates are sparse); email
co-recipient inference is not feasible without new data capture and is excluded.

---

## 3. Inference & Scoring Model

Each inferred connection is a candidate edge between the focal contact and another contact,
carrying a **continuous confidence in [0, 1]**, a **signal type**, and a human-readable
**evidence** string.

### 3.1 Signal 1 — Shared employment

Two contacts both have a `works_at` relation (current or former) to the **same `Company`
entity**.

- **Tenure overlap present** (both sides have start/end dates that intersect):
  confidence = `0.70 + 0.25 × min(overlapYears / 3, 1)`, capped at `0.95`
  (0→3 years of overlap maps `0.70`→`0.95`). *Default; config-tunable.*
  Evidence: *"Both at Acme, overlapping 2019–2022."*
- **Dates missing** on either side: fallback confidence `0.45`. *Default; config-tunable.*
  Evidence: *"Both list Acme (timing unknown)."*
- **Both currently there** (`is_current`): `+0.05` boost, capped at `0.95`. *Default; config-tunable.*

### 3.2 Signal 2 — Shared event attendance

Two contacts both have `participated_in` the same `Meeting` entities. Per shared meeting,
contribution =

```
contribution = size_factor × recency_factor × role_factor × series_factor
```

- **size_factor** — decays with attendee count. **Hard cap**: meetings with attendee count
  above the configured threshold (default **10**) contribute **zero**. A 3-person meeting ≫ a
  30-person one. This is the primary false-positive killer (webinars, all-hands).
- **recency_factor** — exponential decay with a **12-month half-life** (default; config-tunable).
- **role_factor** — if one side is the meeting **organizer** (`isOrganizer`), the tie is
  stronger: **×1.5** vs **×1.0** for two passive attendees (default; config-tunable).
- **series_factor** — meetings that are part of a **recurring series** (`recurrenceId`
  present) signal a sustained relationship (**×1.2**, default; config-tunable). Recurring occurrences *also*
  accumulate naturally through the noisy-OR frequency term (below), so a weekly 1:1 saturates
  toward strong quickly — while a recurring all-hands is still killed by the size cap.
- **Guard**: attendees with `responseStatus: 'declined'` are **excluded** — they did not
  attend, so they must not count.

Aggregate across all shared meetings via **noisy-OR**:

```
score_attendance = 1 − Π(1 − contribution_i)
```

so multiple meetings accumulate but saturate at ≤ 1.
Evidence: *"Co-attended 3 meetings, most recently 'Q3 Planning' (Mar 2026)."*

### 3.3 Combining signals

If two contacts share **both** employment and meetings, combine via noisy-OR
(`1 − (1 − score_work)(1 − score_attendance)`) — the signals are mutually reinforcing.
The edge keeps the **dominant** signal type, the combined score, and **merged** evidence.

### 3.4 Threshold / slider

A default confidence **floor of `0.35`** (config-tunable) hides the weakest links. The graph's confidence slider
(`FilterOptions.minStrength`) moves the floor from 0 → 1, letting the user control how
speculative the graph becomes.

---

## 4. Architecture & Data Flow

**Strategy: live-on-open.** Inferred edges are computed each time the contact opens, scoped to
that contact's neighborhood. They are **ephemeral** — only the user's dismiss/promote
decisions persist. Per-contact compute is cheap (a 2-hop query), and this gives the cleanest
privacy story (no stored assertions about people the user never acted on), zero staleness, and
no background job.

### 4.1 Backend

Extend `RelationshipInferenceService` with:

```ts
inferContactConnections(
  contactId: string,
  options?: { sizeCap?: number; floor?: number; halfLifeMonths?: number }
): Promise<ServiceResult<InferredConnection[]>>
```

`InferredConnection` reuses the existing `InferredRelation` shape plus `evidence` and a
per-signal breakdown (`{ work?: {...}, attendance?: {...} }`) for transparency.

It runs two contact-scoped SQL queries:

- **Co-attendance**:
  `contact → participated_in → Meeting` (filter `attendee_count ≤ sizeCap`, exclude declined)
  `→ participated_in ← other contacts`, aggregated with size/recency/role/series factors.
- **Shared employment**:
  `contact → works_at → Company → works_at ← other contacts`, computing tenure overlap.

Then merge → noisy-OR combine → filter by floor → filter out dismissed (see §4.3).

### 4.2 IPC

- New factory-registered channel **`kg:relation:inferConnections`** (snake_case payload,
  `ServiceResult` envelope, rate-limited).
- New **typed client method** in `src/renderer/src/ipc/clients.ts` (+ operations type).
  **Mandatory** — the renderer's `no-restricted-syntax` rule bans raw `window.kg.*`; all
  renderer access goes through the typed client.

### 4.3 What persists (the only stored state)

- **Dismissals** → an `AISuggestion` row with `status: 'dismissed'`, keyed by
  `(from_entity_id, to_entity_id, signal_type)`. Checked at compute time so dismissed links
  never reappear.
- **Promotions** → a real `relation` row: `colleague_of` (work signal) or `met_at`
  (attendance signal — chosen over `knows` because it precisely denotes meeting at an
  event), with `source: 'inferred'` and `confidence` + `evidence` + signal provenance in
  `properties`. On next open it is simply a normal confirmed edge.
- **Promote/dismiss are audited** — each decision writes an audit-log event (see §11 F1).

### 4.4 Renderer

The contact-load graph hook (`KnowledgeGraphView` / `useGraphSeed`) fetches inferred
connections **in parallel** with explicit relations and merges them into `GraphData.edges`,
tagged `is_inferred: true` + `signalType` + `confidence` + `evidence`. Optional in-session
memoization per contact, invalidated on `kg:change`.

---

## 5. Rendering & Promote/Dismiss UX

- **Visual distinction** — inferred edges render **dashed**, with **opacity scaled to
  confidence** (reusing the dashed-edge overlay + `edgeReducer`). Confirmed edges stay solid.
  A new **"Inferred"** legend entry toggles the class on/off.
- **Confidence slider** — wire `FilterOptions.minStrength` to gate inferred edges
  (default floor 0.35).
- **Per-edge actions** via the existing `EntityContextMenu` (right-click on an inferred
  edge/node):
  - **Confirm connection** → promotes to a real `relation`; edge becomes solid immediately.
  - **Dismiss** → writes the dismissed-suggestion record; edge disappears, won't return.
  - **Why?** → shows the evidence string (also on hover tooltip).
- **Accessibility** — all inferred-edge actions (Confirm / Dismiss / Why?) are
  keyboard-operable; the confidence slider exposes an accessible name + value; the
  "Why?" evidence is screen-reader accessible, not tooltip-only (see §11 F2).
- **Empty/low-signal state** — if nothing clears the floor, no inferred edges appear; the
  graph looks exactly as today (no empty-panel noise).

---

## 6. Privacy Guardrails

The "responsible inference" layer — the heart of the privacy-first posture:

- **Meeting-size hard cap** (default 10, configurable in Settings) — primary false-positive
  killer.
- **Declined-attendee exclusion** — only people who actually attended count.
- **Evidence-first** — every inferred edge carries a human-readable reason; nothing is
  asserted opaquely.
- **Never auto-promote** — derived links are always provisional until the user confirms.
- **Ephemeral by default** — no persistent "Alice knows Bob" assertions are stored unless the
  user explicitly promotes them.
- **All-local, no new capture** — reuses existing local SQLite/queries; zero new egress. We
  deliberately do **not** add email co-recipient capture.

---

## 7. Rollout

Behind the `experimental.inferredConnections` feature flag, mirroring the existing
`experimental.sigmaGraph` guarded-rollout pattern (settings-gated, POC-style). Off by default.

---

## 8. Testing Strategy

- **Scoring unit tests** — tenure-overlap math; noisy-OR aggregation; size/recency/role/series
  factors; declined exclusion; floor behavior; combined-signal merge.
- **SQL integration tests** — seeded meetings + companies → assert correct
  co-attendance/co-employment sets; **large-meeting exclusion guard** (a 200-person event
  yields zero edges); tenure-overlap vs no-dates fallback.
- **Round-trip tests** — dismiss → suppressed on recompute; promote → becomes a real
  `relation` and renders solid; promoted edge no longer appears as inferred.
- **Renderer tests** — edge-merge tags `is_inferred`; slider gates correctly; context-menu
  actions fire the correct IPC; empty-state renders no inferred edges.
- **IPC contract** — new channel registered in preload allowlist + channelRegistry +
  securityConfig (the three mirrors); typed client round-trips snake_case ↔ camelCase.
- **No-go acceptance** (see §11) — audit event on confirm/dismiss (F1); axe-core pass
  on inferred-edge controls + slider (F2); log-scanner finds no PII in inference paths
  (F3); performance gate on `inferContactConnections` (F4); contract-diff proving
  flag-off parity (F5).

---

## 9. Out of Scope (YAGNI)

- **Email co-recipient inference** — requires storing per-email recipient lists (new capture);
  excluded.
- **Global "show-all" network view for inferred edges** — live O(n²) is too slow there. This
  is the documented **Hybrid upgrade path**: incrementally maintain co-occurrence counts in the
  (currently unused) `observations` table during calendar sync, and compute final scores live
  from those aggregates. The scoring formula is unchanged; only the co-occurrence data source
  swaps. Additive, not a rewrite.
- **ML / embedding-based link prediction** — the deterministic signals are explainable;
  embedding-based prediction would undercut the evidence-first principle.

---

## 10. Key Decisions Log

| # | Decision | Choice |
|---|---|---|
| 1 | Core outcome | Render inferred edges live **and** allow per-edge promote/dismiss |
| 2 | "Historical work relationship" definition | Same employer **with tenure overlap**; fallback to same-employer-ever (lower confidence) when dates missing |
| 3 | Strength expression | **Continuous confidence + slider** (renderer fields already exist) |
| 4 | Materialization | **Live on contact open** (ephemeral); Hybrid aggregates documented as upgrade path |
| 5 | Co-attendance refinements | Recurring meetings boost; organizer ties stronger; declined excluded |
| 6 | Persistence | Dismiss = `AISuggestion(status='dismissed')`; Promote = real `relation(source='inferred')` |
| 7 | Rollout | `experimental.inferredConnections` feature flag, off by default |
| 8 | Scoring constants | Pinned exact defaults (tenure 0.70–0.95, fallback 0.45, current +0.05, recency 12mo half-life, organizer ×1.5, recurring ×1.2, floor 0.35); all config-tunable |
| 9 | Promoted attendance relation type | `met_at` (chosen over `knows`) |
| 10 | No-go acceptance facts | Added audit (F1), a11y (F2), no-PII-logs (F3), performance budget (F4), back-compat (F5) — see §11 |

## 11. No-Go Acceptance Facts (contract-check gate closures)

Added after the 2026-06-02 contract-check audit to close the six universal no-go
categories. Each is a verifiable acceptance fact for beat 3.

- **F1 — Audit trail.** Confirming or dismissing an inferred connection writes an
  `AuditLogService` event (`relationship_inference_decision`: action `confirm`|`dismiss`,
  from/to entity id, signal type, timestamp). `→ fact: gherkin + manual review gate`
- **F2 — Accessibility.** All inferred-edge actions (Confirm / Dismiss / Why?) are
  keyboard-operable; the confidence slider exposes an accessible name + current value; the
  "Why?" evidence is screen-reader accessible (not tooltip-only — note: `aria-label` on a
  non-interactive element requires `tabIndex`). `→ fact: axe-core check`
- **F3 — No PII in logs.** The inference and promotion code paths emit no PII (contact
  names, emails, company names, meeting titles) to logs; evidence strings are constructed
  for the UI layer only. `→ fact: log scanner test`
- **F4 — Performance budget.** `inferContactConnections` completes with p95 < **150 ms**
  for a focal contact with ≤200 meetings and ≤500 distinct co-attendees (local SQLite,
  warm cache). `→ fact: performance gate`
- **F5 — Backward compatibility.** With `experimental.inferredConnections` **off**, the
  contact-load graph IPC payload and the `GraphData` shape are byte-identical to the
  pre-feature output. `→ fact: contract diff check`
