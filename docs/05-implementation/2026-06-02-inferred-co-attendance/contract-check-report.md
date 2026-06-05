# Contract-check report — `contract-sketch.md` (inferred co-attendance, slice 1)

**Run date:** 2026-06-02
**Mode:** beat-2 gate on the IPC contract sketch
**Source (canonical):** `docs/05-implementation/2026-06-02-inferred-co-attendance/contract-sketch.md`

---

## Tagged statements

| # | Statement | Tag | Verification method / Note |
|---|---|---|---|
| 1 | Boundary: renderer typed IPC client ↔ main `RelationshipInferenceService` + `RelationshipServiceFacade` + `AuditLogService` | → commentary | architecture grounding |
| 2 | Three operations: inferConnections (read), promoteInferred, dismissInferred | → fact | ipc contract test (3 channels registered) |
| 3 | Renderer → main, synchronous `invoke` for all three | → fact | ipc contract test |
| 4 | Wire snake_case; renderer transforms to camelCase in transformer layer only | → fact | transformer round-trip unit + `no-restricted-imports` |
| 5 | All payloads Zod-validated at handler seam, both directions | → fact | schema validator |
| 6 | `InferConnectionsRequest` = contact_id + size_cap(10)/floor(0.35)/half_life_months(12) defaults | → fact | schema validator + unit test (defaults) |
| 7 | Response is `ServiceResult<InferredConnection[]>` | → fact | schema validator |
| 8 | `InferredConnection` = from/to, signal_type `co_attendance`, confidence [0,1], evidence, breakdown{…} | → fact | schema validator |
| 9 | evidence/breakdown carry meeting titles — allowed in UI payload, not logs | → fact | log scanner test |
| 10 | `promoteInferred` → `{ relation_id, already_existed }` | → fact | schema validator |
| 11 | promote creates `met_at`, source `inferred`, {confidence,evidence,signal_type} in properties, + audit | → fact | integration test + gherkin (audit) |
| 12 | `dismissInferred` → `{ suppressed: true }` | → fact | schema validator |
| 13 | dismiss writes `AISuggestion(status='dismissed')` keyed by canonical (from,to,signal), + audit, filtered next call | → fact | integration round-trip + gherkin |
| 14 | Outcomes: ok / INVALID_INPUT / NOT_FOUND / ALREADY_RELATED / RATE_LIMIT / SERVICE_UNAVAILABLE | → fact | ipc contract test + unit per error path |
| 15 | inferConnections is pure read, idempotent, no writes | → fact | integration test (no rows written) |
| 16 | promoteInferred idempotent on canonical pair + met_at → returns existing, `already_existed:true`, no dup, no 2nd audit | → fact | property test + integration — DEPENDS ON #18 (unconfirmed) |
| 17 | dismissInferred idempotent on (canonical pair, signal) → no-op, single row | → fact | property test — DEPENDS ON #18 |
| 18 | Canonical pair rule: lexicographic min/max ordering (proposed, confirm beat 2) | → commentary | LOAD-BEARING — must become a fact; #16/#17/#13 depend on it |
| 19 | `relationship_inference.confirmed` on promote (action, ids, signal, confidence, ts) | → fact | gherkin (audit assertion) |
| 20 | `relationship_inference.dismissed` on dismiss | → fact | gherkin |
| 21 | Audit events contain no PII (ids/type/timestamp only) | → fact | log scanner + schema validator |
| 22 | inferConnections (read) writes no audit record | → fact | integration test |
| 23 | inferConnections p95 < 150 ms (≤200 meetings / ≤500 co-attendees) | → fact | performance gate |
| 24 | Base contact-load read SLO (p95 < 50 ms, 50k fixture) not regressed | → fact | performance gate |
| 25 | promote/dismiss p95 < 200 ms | → fact | performance gate |
| 26 | Measured at main-process handler boundary, Vitest gate | → commentary | measurement method (supports #23–25) |
| 27 | New channels + new `GraphData` edge fields are additive | → fact | contract diff check |
| 28 | Flag off → channels unregistered, payload + `GraphData` byte-identical to pre-feature | → fact | contract diff check |
| 29 | Breaking change → version bump + renderer Zod same commit; factory rejects shape drift at boot | → fact | contract diff + boot test |
| 30 | Open Q: meeting-size source for the cap (total invited vs matched) | → commentary | BLOCKING open question |
| 31 | Open Q: exact size_factor decay curve | → commentary | blocking open question (gates #23 testability) |
| 32 | Open Q: confirm pair canonicalization | → commentary | BLOCKING — unblocks #16/#17/#18 |
| 33 | Open Q: already-related exclusion predicate | → commentary | BLOCKING — interacts with #14 ALREADY_RELATED |
| 34 | Open Q: audit event schema confirm | → commentary | open question (low risk) |
| 35 | Open Q: channel granularity (dedicated vs reuse) | → commentary | open question (recommendation given) |

---

## Totals

- **Facts: 26** — distribution: schema validator 7 · integration 5 · gherkin 4 · performance gate 3 · contract diff 3 · property 3 · ipc contract 3 · log scanner 2 · transformer/unit 2 *(several carry two methods)*
- **Commentary: 9** (1 grounding, 1 measurement method, 1 load-bearing proposed rule, 6 open questions)
- **Delete: 0**
- **Net: 26 verifiable claims**, of which **4 are gated by unresolved open questions**.

---

## Red flags

1. **Internal contradiction — `ALREADY_RELATED` (#14) vs `already_existed:true` (#11/#16).** §4 lists `ALREADY_RELATED` as an *error* outcome for promote; §5 says an existing relation returns *success* with `already_existed:true`. A pair cannot be both. Resolve: either `already_existed` is the success path (drop `ALREADY_RELATED`), or `ALREADY_RELATED` guards a *different-type* pre-existing relation (ties to exclusion Q #33). Pick one before code.
2. **Idempotency facts rest on an unconfirmed rule.** #16/#17/#13 key on the canonical pair (#18), still "proposed." Promote #18 to a fact (resolve #32) or those three are not testable as written.
3. **`size_factor` curve undefined (#31)** — performance fact #23 and the scoring behaviour can't be fully encoded until the formula is pinned.
4. **6 open questions in a contract draft** — fine for a *sketch*, but 3 are blocking (#30 meeting-size source, #32 pair rule, #33 exclusion predicate) and must close before beat 3.

## Universal no-go audit (for an IPC-contract doc)

| Category | In this contract? | Note |
|---|---|---|
| Audit trail | YES (#19–22) | |
| Privacy | YES (#9, #21) | no-PII-in-logs |
| Domain conformance | YES (#4, #5, #14, #11) | Zod + ServiceResult + met_at registry-valid |
| Performance | YES (#23–25) | |
| Backward compatibility | YES (#27–29) | |
| Accessibility | INTENTIONALLY ABSENT | a11y is a UI concern, not an IPC-boundary concern — lives in `frame.md` no-go #1 / design §11 F2, not here. Correctly scoped out. |

---

## Required closures before beat 3 (code)

1. **Resolve the `ALREADY_RELATED` vs `already_existed` contradiction** (red flag 1) — single semantics for promoting a pair that already has a relation.
2. **Confirm the canonical pair rule** (#18/#32) → promote to a fact; unblocks idempotency #16/#17/#13.
3. **Pin the meeting-size source** (#30) and the **size_factor curve** (#31).
4. **Define the already-related exclusion predicate** (#33) — which relation types disqualify re-inference.
5. (Low risk) confirm audit event schema (#34) and channel granularity (#35).

---

## Resolution — 2026-06-03 (same-commit, per THE NON-NEGOTIABLE)

All 4 red flags closed by revising `contract-sketch.md`:

| Flag | Closure |
|---|---|
| ALREADY_RELATED vs already_existed contradiction | `ALREADY_RELATED` outcome **removed** (§4). Already-related pairs are excluded upstream at inference time; a read→promote race resolves idempotently via `already_existed:true`. |
| Idempotency depends on unconfirmed pair rule (#18/#32) | Canonical pair rule **promoted to a fact** — lexicographic min/max (§5). #16/#17/#13 now testable. |
| size_factor curve undefined (#31) | Pinned: `size_factor = 1/(n−1)` for invited count `n`, `0` when `n > size_cap` (§3 inference rules). |
| 3 blocking open questions (#30/#32/#33) | #30 meeting-size = **total invited attendees**; #32 pair rule confirmed; #33 exclusion = any explicit relation on the canonical pair (either direction). All in §3/§5. |

**Post-resolution tally:** ~30 facts / ~4 commentary / **0 open red flags**. One remaining **non-blocking** open question: channel granularity (#35, recommendation given). Contract is ready for beat 3.
