# Frame — Inferred Co-Attendance Connections (slice 1)

> One slice. One Frame doc. Max one page.
> Written at the start of beat 1. Not edited mid-slice — if reality diverges, re-Frame the next slice.

**Tribe:** PersonalFlow _(Personal CRM / Local-first Desktop)_

> Source design: [`docs/superpowers/specs/2026-06-02-inferred-contact-connections-design.md`](../../superpowers/specs/2026-06-02-inferred-contact-connections-design.md) (contract-checked, 0 open red flags). This slice is **co-attendance only**; the shared-employment signal and the full slider are later slices.

---

## 1. Outcome

When a **PersonalFLOW user** opens a contact, they see dashed **co-attendance** edges to other contacts they've shared meetings with, and can **confirm** or **dismiss** each one.

## 2. Appetite

**3 engineer-days.** Re-Frame trigger: day 4 morning. If we blow it, we re-scope (e.g. drop promote/dismiss to a follow-up) — we do not push.

## 3. No-gos

_Each names the check that enforces it. No check, no no-go._

- **Accessibility** — context-menu actions (Confirm / Dismiss / Why?) keyboard-operable, "Inferred" legend toggle reachable, evidence screen-reader accessible (not tooltip-only), all new strings via `useTranslation()`. **Check:** axe-core scan (0 serious/critical) in component + e2e; manual keyboard-only pass on the contact-open journey; `no-hardcoded-strings` lint. _(= design §11 F2)_
- **Privacy / data protection** — evidence strings (contact names, meeting titles) never reach logs; inference is pure-local with no new egress. **Check:** log-scanner test (email/phone/name/meeting-title regex) over inference + promotion paths; network-egress test asserts zero outbound HTTP during a contact-open inference. _(= design §11 F3)_
- **Audit trail** — Confirm/Dismiss are recorded and attributable; a promoted relation follows the immutable-observation + `is_current` pattern; no hard-delete. **Check:** Gherkin "Then an audit record is written with action confirm|dismiss and source user" on the promote/dismiss scenarios; integration test asserts no in-place observation update and no `DELETE FROM entities|relations`. _(= design §11 F1)_
- **Domain conformance** — new `kg:relation:inferConnections` validates a Zod schema in both directions; `ServiceResult<T>` shape; snake_case↔camelCase only in the transformer; repo/service/plugin boundaries intact; promoted relation type is registry-valid (`met_at`). **Check:** Zod validation at the IPC handler (both directions); transformer round-trip unit test; `no-restricted-imports` guard; relation-type registry snapshot test.
- **Performance / SLO** — `inferContactConnections` p95 < **150 ms** for a focal contact with ≤200 meetings / ≤500 distinct co-attendees; the base contact-load read SLO (p95 < 50 ms on the 50k-entity fixture) is **not** regressed (inference fetched in parallel, non-blocking). **Check:** Vitest performance gate with the 50k-entity fixture; CI fails on >20% regression vs main. _(= design §11 F4)_
- **Backward compatibility** — additive only: a new IPC channel + new `GraphData` edge fields, all flag-gated; with the flag **off**, the contact-load payload and `GraphData` shape are byte-identical to pre-feature. **Check:** contract-diff in CI vs the previous tag proving flag-off parity; IPC handler factory rejects shape drift at boot. _(= design §11 F5)_
- **Portability** _(local-first slice-specific)_ — promoted (real) relations remain exportable; ephemeral inferred edges are never persisted, so there is nothing extra to export. **Check:** existing export/import e2e still round-trips a promoted inferred relation with semantic equality.

## 4. Out of scope

- **Shared-employment signal** — slice 2 (this slice is co-attendance only).
- **Confidence slider / `minStrength` gating UI** — slice 1 uses the fixed default floor `0.35`; the interactive slider is deferred.
- **Combined-signal noisy-OR merge** — only one signal exists in slice 1; nothing to combine yet.
- **Global "show-all" network-view inferred edges + the Hybrid co-occurrence aggregates** — documented upgrade path; not this slice.
- **Email co-recipient signal & ML/embedding link prediction** — excluded by design (no new capture; evidence-first).

## 5. Open questions

_To resolve in beat 2 (Contract). Parked, not answered now._

- **Meeting-size source for the ≤10 cap** — total invited attendees (`Meeting.properties` / `CalendarAttendee[]`) or only matched Contact participants? (Matched-only could undercount a large meeting and slip it past the cap.)
- **Exact `size_factor` decay curve** — e.g. `1/(n−1)` vs linear falloff to the cap.
- **Pair canonicalization** — co-attendance is undirected; the dismissal-suppression key `(from, to, signal_type)` and the promoted `met_at` relation need a canonical ordering (or symmetric handling).
- **Already-related exclusion** — the inference query must skip pairs that already have an explicit relation (incl. a previously-promoted one) so confirmed links don't re-appear as inferred. Confirm the exclusion predicate.
- **Audit event schema** — reuse `AuditLogService` with a new `relationship_inference_decision` type (action, from/to, signal, timestamp)? Confirm the shape.

---

## Squad

- **Slice owner:** Olivier
- **Contract pair (beat 2):** Olivier + CodeRabbit (async review)
- **Reviewer:** CodeRabbit (async, before beat 3)
- **Date framed:** 2026-06-02

---

> _Exit Frame when:_ outcome agreed, appetite agreed, every no-go has a named check, out-of-scope listed, pair named. → Beat 2 (Contract).
