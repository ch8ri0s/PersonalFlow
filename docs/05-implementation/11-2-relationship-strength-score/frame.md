# Frame — Story 11.2: Explainable relationship strength score

> Facts-First slice · native pipeline (`--engine=native`) · Tribe: PersonalFLOW (Local-first Desktop)
> Source: `_bmad-output/planning-artifacts/epics/epic-11-relationship-intelligence.md` → Story 11.2
> Design: `replica/architecture.md` "Score formula (M12)" (branch `docs/attio-recon`). The architecture spine
> (`_bmad-output/planning-artifacts/architecture.md`, AD-1..AD-28) outranks it on conflict.
> Mode: non-interactive; `status: framed-with-gaps` (gaps below are decided, not blocking).

## Gaps surfaced (non-interactive mode)

> Gap: the epic AC says "Neglected" indicator and a "needs attention" filter; the design formula defines bands
> `strong/good/weak/cold/none` and the task brief says "filter-less sort". Decision: ship the bands (the UI renders
> `cold`/`none` with the "Neglected" wording via i18n) and a **sort only**. The "needs attention" filter is out of scope.
>
> Gap: `coAttendanceScoring` is pairwise (contact x contact). The formula needs a per-contact 0..1 value. Decision:
> reuse its `sizeFactor`/`recencyFactor`/`meetingSize` primitives and combine per-meeting contributions with the same
> noisy-OR the inference service uses; no new decay constants.
>
> Gap: design lists channels `kg:strength:get/recompute` only. The contacts column needs a batch read, so a third
> read-only channel `kg:strength:list` is added (same family, same prefix).
>
> Gap: `contact_interactions` has `source` gmail/calendar (+ MCP `recordInteraction`). "email" vs "calendar" for the
> `mix` term is taken from `interaction_type`: email = `'email'`, calendar = `'meeting'`.

## Outcome

A PersonalFLOW user opens a contact (or the contacts table) and sees a 0-100 relationship strength score with a
band, plus the reasons ("last met 3 days ago, 14 interactions this year"), kept fresh by a nightly pass and a
30 s debounced recompute after a new interaction, and can sort the table by strength.

## Appetite

**3 engineer-days.** Loop budget: `max_iterations: 40`, `wall_clock: 1 Bolt / 8h`, `on_breach: escalate`,
`max_tokens`: gap, set from pilot data. If it needs more than one migration, one scheduler and the three channels, re-frame.

## Tribe + No-gos (PersonalFLOW pack, each names its check)

| Category | Concrete check |
| --- | --- |
| Accessibility | Score chip and column convey band by text + icon, never color alone; `aria-label` on chip. _Check:_ component tests assert accessible name + visible text. |
| Privacy / local-first | Scoring reads local SQLite only; no network. _Check:_ no `fetch`/`http` import in the new service files (grep in contract test). |
| Audit trail | Scores are derived data, not user facts: no observations written. _Check:_ service test asserts `observations` row count unchanged after recompute. |
| Domain conformance | Formula exactly as `replica/architecture.md`; every component stored. _Check:_ pure-function example tests pin the formula; fast-check properties pin range and monotonicity. |
| Performance / SLO | Batch of 500 per tick, yields between ticks, never holds the writer for the whole pass. _Check:_ scheduler test asserts batch size and yield for 1200 contacts. |
| Backward compatibility | Additive: new table, new channels, new optional sort key. _Check:_ IPC contract-integrity snapshot only gains lines; existing `order_by` branches untouched. |
| Portability / GDPR | Erasing a contact erases its score. _Check:_ integration test deletes the entity and asserts the `relationship_scores` row is gone (FK cascade). |

## Out of scope

- A "needs attention" filter and saved-view integration (the brief asks sort only).
- Per-user tunable weights (the formula is versioned by `FORMULA_VERSION`; constants are not settings).
- Interaction ingestion changes, the timeline (11.3), the Activity tab (item 4b).
- Score history/trend and notifications.
- Company-level scores.

## Open questions / pair

- Attio does not document its levels; we use the design's own band thresholds.
- Owner: solo (Olivier merges). Contract reviewed against the story ACs and the formula block.

**Exit:** Outcome ✓ · Appetite ✓ (loop budget; tokens a noted gap) · No-gos ✓ (all with checks) · Out-of-scope ✓ · Pair ✓ · STATE.md seeded ✓ → ready for Contract.
