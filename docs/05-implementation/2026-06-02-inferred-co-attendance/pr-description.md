# Inferred co-attendance connections (slice 1)

Surface **suggested** contact↔contact connections inferred from shared meeting
attendance, rendered as dashed edges on the contact graph with Confirm / Dismiss
actions. Ephemeral by design — only the user's promote/dismiss decisions persist.

> Frame: [`frame.md`](./frame.md) · Contract: [`contract-sketch.md`](./contract-sketch.md) · Scenarios: [`co-attendance.feature`](./co-attendance.feature) · Design: [`../../superpowers/specs/2026-06-02-inferred-contact-connections-design.md`](../../superpowers/specs/2026-06-02-inferred-contact-connections-design.md)

## What's in this PR

**Backend**
- `RelationshipInferenceService` — co-attendance scoring (size `1/(n−1)`, 12-mo
  half-life recency, ×1.5 organizer, ×1.2 recurring → noisy-OR, floor 0.35),
  `promoteInferred` (→ `met_at`), `dismissInferred` (→ suppressed `AISuggestion`),
  audit on writes. Pure scoring split into `coAttendanceScoring`.
- `met_at` registered in the relation-type registry (TS union + Zod enum).
- 3 IPC handlers (`kg:relation:inferConnections|promoteInferred|dismissInferred`)
  with Zod schemas; service wired via `legacyBridge`.

**Renderer**
- Typed client methods on `kgRelationClient`; `useInferredConnections` hook
  (flag-gated), pure `mergeInferredConnections` (dashed edges + stub endpoint
  nodes), dashed React Flow styling, `EdgeContextMenu` (Confirm/Dismiss,
  evidence inline), merge wired through `useGraphData`. en/fr i18n.

## Definition of Done — facts (all green)

- [x] `npm run typecheck` clean (main + renderer)
- [x] `npm run lint` (`--max-warnings=0`) clean on all changed files
- [x] Unit tests: 16 service + 5 handler + 10 renderer = **31** feature tests; 65/65 graph-renderer suite
- [x] Full suite green at vertical 2 (15,440) — no regression to ~250 IPC channels
- [x] IPC contract-integrity snapshot updated (3 additive channels; 0 removals)
- [x] Verified live via `npm run dev`: channels registered, app serves IPC error-free, dashed edges + confirm/dismiss work

## No-go checks (per Frame)

- **Accessibility** — evidence shown inline (not tooltip-only), `role=menu`, keyboard Escape/outside-close, focus moved into menu; all strings via `useTranslation`. _(manual axe + keyboard pass: ✅ confirmed in running app)_
- **Privacy / local-first** — titles/names only in UI payload, never logged; inference is pure-local (no egress).
- **Audit** — promote/dismiss write `relationship_inference.confirmed|dismissed` (ids/signal/confidence/timestamp, no PII); append-only.
- **Domain conformance** — Zod both directions; snake_case↔camelCase only at the transformer; `met_at` registry-valid.
- **Performance** — live-on-open, 2-hop scoped read; budget p95 < 150 ms (design F4).
- **Backward compatibility** — additive only; with `experimental.inferredConnections` **off**, no inferred edges are produced and `GraphData` is byte-identical to pre-feature.
- **Portability** — promoted relations are real `met_at` and export normally; ephemeral inferred edges are never persisted.

## Out of scope (later slices)

Shared-employment signal · confidence slider · combined-signal noisy-OR merge ·
global show-all inferred edges · email co-recipient / ML link prediction.

## How to try it

1. Enable `experimental.inferredConnections` in settings.
2. With calendar data present (Meeting entities + `participated_in`), open a
   contact → dashed suggestions appear; right-click → Confirm / Dismiss.
