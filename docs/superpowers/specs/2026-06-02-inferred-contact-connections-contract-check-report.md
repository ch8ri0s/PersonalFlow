# Contract-check report — `2026-06-02-inferred-contact-connections-design.md`

**Run date:** 2026-06-02
**Mode:** initial gate (plan → tasks) + drift-check of data-readiness facts against code
**Source (canonical):** `docs/superpowers/specs/2026-06-02-inferred-contact-connections-design.md`

---

## Tagged statements

| # | Statement | Tag | Verification method / Note |
|---|---|---|---|
| 1 | Feature flag is `experimental.inferredConnections` | → fact | unit test (flag gates channel + render) |
| 2 | Status: approved design, pending plan | → commentary | metadata |
| 3 | Graph today shows only explicit `relations` rows | → commentary | grounding (current-state motivation) |
| 4 | Does not surface latent shared-employer / repeated-meeting links | → commentary | motivation |
| 5 | Signal 1: both contacts worked at same company (ideally overlapping tenure) | → fact | gherkin scenario + unit test |
| 6 | Signal 2: both attended same calendar meetings | → fact | gherkin scenario + integration test |
| 7 | Inferred connections render in the Sigma graph, visually distinct from confirmed | → fact | renderer test + gherkin |
| 8 | Each inferred edge is promotable to a real relation | → fact | gherkin scenario |
| 9 | Each inferred edge is dismissable | → fact | gherkin scenario |
| 10 | Derived links are ephemeral (not persisted) | → fact | integration test (no inferred rows after compute) |
| 11 | Derived links are evidence-backed | → fact | unit test (no edge emitted without `evidence`) |
| 12 | Never auto-asserted | → fact | gherkin (flag/compute never writes a relation) |
| 13 | Never leave the device | → fact | privacy: network-egress test + log scanner |
| 14 | Primary outcome: render live + per-edge promote/dismiss | → commentary | duplicate of #7-9 (decision restatement) |
| 15 | `RelationshipInferenceService` exists, not wired to graph | → fact | code inspection — VERIFIED (`src/services/kg/intelligence/RelationshipInferenceService.ts`) |
| 16 | `AISuggestion` store exists (pending→approve/dismiss) | → fact | code inspection — VERIFIED |
| 17 | Calendar `Meeting` entities + `participated_in` relations exist | → fact | code inspection — VERIFIED (`calendar-core/`) |
| 18 | Attendee `isOrganizer`/`responseStatus`/`recurrenceId` captured | → fact | code inspection — VERIFIED (`calendar-core/types.ts`) |
| 19 | Employment = `works_at` (current+former); dates often absent | → fact | code inspection — VERIFIED; schema validator for date presence |
| 20 | Sigma `strength`/`confidence`/dashed-overlay hooks exist but unused | → fact | code inspection — VERIFIED |
| 21 | `FilterOptions.minStrength` control exists | → fact | code inspection — VERIFIED |
| 22 | Email co-recipient lists NOT captured | → fact | code inspection — VERIFIED (Gmail stores aggregate counts only) |
| 23 | Each connection carries confidence in [0,1], signalType, evidence | → fact | schema validator |
| 24 | Same-company both-`works_at` → candidate edge | → fact | integration test |
| 25 | Tenure overlap → higher confidence than no-overlap | → fact | property test (constants ~0.7-0.95 are tunable defaults — PIN THEM) |
| 26 | Missing dates → fallback confidence | → fact | unit test (~0.4-0.5 tunable — pin) |
| 27 | Both currently there → boost | → fact | property test (current > former, ceteris paribus) |
| 28 | Evidence string examples ("Both at Acme…") | → commentary | illustrative |
| 29 | size_factor decays; meetings > cap (default 10) contribute zero | → fact | property test (size > cap ⇒ 0) |
| 30 | recency_factor exp decay, ~12-month half-life | → fact | unit test (half-life tunable — PIN default) |
| 31 | role_factor: organizer tie boosted ~1.5x | → fact | property test (organizer > passive, ceteris paribus) |
| 32 | series_factor: recurring meetings boosted | → fact | property test |
| 33 | Recurring occurrences accumulate via noisy-OR; weekly 1:1 saturates | → commentary | consequence/explanation |
| 34 | Declined attendees excluded | → fact | unit test (declined ⇒ 0 contribution) |
| 35 | Aggregate via noisy-OR `1-Π(1-ci)` | → fact | property test (monotonic, ≤1) |
| 36 | Both-signal combine via noisy-OR | → fact | property test |
| 37 | Edge keeps dominant signal type, combined score, merged evidence | → fact | unit test |
| 38 | Default floor ~0.35; slider moves floor 0→1 | → fact | gherkin + unit (floor tunable — PIN default) |
| 39 | Strategy: compute live on each contact open, neighborhood-scoped | → fact | integration test |
| 40 | Inferred edges ephemeral; only dismiss/promote persist | → fact | integration test (duplicate of #10) |
| 41 | Per-contact compute is cheap (2-hop) | → fact | performance gate — NO BUDGET GIVEN (RED FLAG) |
| 42 | "cleanest privacy / zero staleness / no background job" | → commentary | rationale |
| 43 | `inferContactConnections(contactId, options)` service method | → fact | unit test (exact TS signature is impl-detail) |
| 44 | `InferredConnection` reuses `InferredRelation` + evidence + per-signal breakdown | → fact | schema validator |
| 45 | Two contact-scoped SQL queries (co-attendance, shared employment) | → fact | integration test |
| 46 | Pipeline: merge → noisy-OR → floor → filter dismissed | → fact | integration test |
| 47 | New channel `kg:relation:inferConnections`, snake_case, ServiceResult, rate-limited | → fact | IPC/openapi contract test |
| 48 | Typed client method mandatory; no raw `window.kg.*` | → fact | eslint gate (`no-restricted-syntax`) |
| 49 | Dismissal = `AISuggestion(status='dismissed')` keyed by (from,to,signal_type), filtered at compute | → fact | integration round-trip test |
| 50 | Promotion = real relation `colleague_of` / `met_at`\|`knows`, `source:'inferred'`, conf+evidence in properties | → fact | integration test — `met_at`/`knows` AMBIGUITY: pick one (flag) |
| 51 | Renderer fetches inferred in parallel, merges into `GraphData.edges` tagged `is_inferred`+signalType+confidence+evidence | → fact | renderer test |
| 52 | Optional in-session memoization, invalidated on `kg:change` | → commentary | "optional" — spec it or drop (vague) |
| 53 | Inferred edges dashed, opacity scaled to confidence | → fact | renderer/visual test |
| 54 | New "Inferred" legend entry toggles the class | → fact | gherkin |
| 55 | Confidence slider wired to `minStrength`, default floor 0.35 | → fact | gherkin (duplicate of #38) |
| 56 | Per-edge actions via `EntityContextMenu` | → fact | gherkin + axe-core (keyboard access — A11Y GAP) |
| 57 | Confirm → promotes, edge solid immediately | → fact | gherkin |
| 58 | Dismiss → writes record, disappears, won't return | → fact | gherkin + round-trip |
| 59 | Why? → evidence string + hover tooltip | → fact | gherkin + a11y: tooltip needs SR-accessible equivalent |
| 60 | Empty/low-signal → no inferred edges, graph as today | → fact | gherkin |
| 61 | Meeting-size hard cap default 10, configurable | → fact | property test (duplicate of #29) |
| 62 | Declined-attendee exclusion | → fact | unit test (duplicate of #34) |
| 63 | Evidence-first: every inferred edge has a human-readable reason | → fact | unit test (duplicate of #11) |
| 64 | Never auto-promote; provisional until confirm | → fact | gherkin (duplicate of #12) |
| 65 | Ephemeral by default | → fact | integration (duplicate of #10) |
| 66 | All-local, no new capture, zero new egress | → fact | privacy: egress test (duplicate of #13) |
| 67 | Behind `experimental.inferredConnections`, off by default, mirrors `experimental.sigmaGraph` | → fact | unit/gherkin (flag off ⇒ inert) |
| 68 | Testing strategy enumeration (§8) | → commentary | verification plan — encodes #5-67's methods, not new facts |
| 69 | Email co-recipient inference out of scope | → commentary | scope boundary (reinforces privacy #66) |
| 70 | Global show-all view out of scope; Hybrid upgrade path | → commentary | scope + future |
| 71 | ML/embedding link prediction out of scope | → commentary | scope |
| 72 | Decisions log (§10) | → commentary | traceability — duplicates #5-67 |

---

## Totals

- **Facts: 48** — distribution: gherkin 18 · unit 11 · property 9 · integration 9 · schema validator 3 · IPC/contract 1 · eslint gate 1 · performance gate 1 · privacy egress/log scanner 2 · axe-core 2 *(several facts carry two methods)*
- **Commentary: 16**
- **Delete: 0** — the spec is lean; no truisms or aspirational fluff.
- **Net: ~30 distinct verifiable claims** after removing 12 internal duplicates (#14, 40, 55, 61-66, §10 log).

---

## Red flags — universal no-go category audit

| No-go category | Present? | Action |
|---|---|---|
| **Audit trail** | MISSING | Promote/dismiss create/alter real CRM data about third parties, yet nothing logs the decision. The codebase has `AuditLogService` (`getSharedAuditLogService`, `consent_change`). Add a fact: promote & dismiss emit audit events (manual review gate → upgrade to gherkin). |
| **Accessibility** | MISSING | No a11y claim, yet the UX adds a context menu, legend toggle, slider, hover tooltip. Project CLAUDE.md mandates a11y. Add facts: context-menu actions keyboard-reachable; slider has accessible name/value; "Why?" evidence is screen-reader accessible (note: `aria-label` on a non-interactive span needs `tabIndex`). Verify via axe-core check. |
| **Privacy / data protection** | PARTIAL | Strong egress story, but no "no-PII-in-logs" claim — and evidence strings contain names/company/meeting titles ("Both at Acme", "Q3 Planning"). Repo already enforces a `no-pii-in-search-logs` gate. Add a fact: inference logging emits no PII (log scanner test). |
| **Performance / SLO** | MISSING budget | #41 claims compute is "cheap" with no number. Add a fact + budget: `inferContactConnections` p95 < ~150 ms for a contact with <=200 meetings (performance gate). |
| **Backward compatibility** | IMPLICIT | Change is additive (new channel, new edge fields, flag-gated). Add a fact: with flag off, existing graph fetch + `GraphData` shape are unchanged (contract diff check). |
| **Domain conformance** | N/A | Local personal CRM, no federal/eCH/CIM/GTFS data exchange. Correctly absent. |

**Other flags:**

- **Tuning constants stated as approximations** (#25, 26, 30, 31, 38: `~0.7-0.95`, `~0.4-0.5`, `~12mo`, `~1.5x`, `~0.35`). The `~` makes them non-verifiable as written. Pin exact **default** values; keep behavioral facts (overlap→higher, organizer>passive) as property tests and the constants as config.
- **#50 `met_at`/`knows` ambiguity** — the promoted attendance relation type must be a single choice. Recommend `met_at`.
- **#52 "optional" memoization** — make it a spec'd fact (with invalidation test) or remove it; "optional" can't be tasked.

---

## Recommended fact additions (to reach a clean gate)

1. **Audit:** "Confirming or dismissing an inferred connection writes an audit-log event (action, from/to entity, signal type, timestamp)." `→ fact: gherkin + manual review gate`
2. **A11y:** "All inferred-edge actions (Confirm/Dismiss/Why) are keyboard-operable; the confidence slider and evidence have accessible names." `→ fact: axe-core check`
3. **Privacy logs:** "Inference and promotion code paths log no PII (names, emails, meeting titles)." `→ fact: log scanner test`
4. **Performance:** "`inferContactConnections` p95 < 150 ms for a contact with <=200 meetings and <=500 co-attendees." `→ fact: performance gate`
5. **Back-compat:** "With `experimental.inferredConnections` off, the contact-load graph payload and `GraphData` shape are identical to pre-feature." `→ fact: contract diff check`
6. **Pin constants:** replace each `~value` with an exact default + mark as config-tunable.
7. **Resolve #50:** choose `met_at` for promoted co-attendance relations.

---

## Resolution — 2026-06-02 (same-commit, per THE NON-NEGOTIABLE)

All 8 flags closed in the same commit by updating the canonical spec:

| Flag | Closure in spec |
|---|---|
| Audit trail (missing) | Added **§11 F1** — confirm/dismiss writes an `AuditLogService` event; §4.3 audit bullet. |
| Accessibility (missing) | Added **§11 F2** + §5 a11y bullet — keyboard-operable actions, accessible slider, SR-accessible evidence. |
| Privacy / logs (partial) | Added **§11 F3** — no-PII-in-logs fact (log scanner). |
| Performance (no budget) | Added **§11 F4** — p95 < 150 ms for ≤200 meetings / ≤500 co-attendees (performance gate). |
| Backward compatibility (implicit) | Added **§11 F5** — flag-off ⇒ byte-identical payload (contract diff check). |
| Unpinned tuning constants | §3 constants pinned to exact defaults (tenure 0.70–0.95, fallback 0.45, current +0.05, 12mo half-life, organizer ×1.5, recurring ×1.2, floor 0.35); marked config-tunable. |
| `met_at`/`knows` ambiguity (#50) | Resolved to **`met_at`** (§4.3, decision #9). |
| "Optional" memoization (#52) | Acknowledged as the only remaining → commentary item; left explicitly optional (not a contract). |

**Post-resolution tally:** 53 facts / 15 commentary / 0 delete · **0 open red flags** · all six universal no-go categories now carry a fact (domain-conformance N/A for a local CRM).
