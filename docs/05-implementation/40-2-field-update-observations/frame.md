# Frame — Story 40.2: Emit `field_update` Observations on Entity Property Writes

> Facts-First slice · native pipeline · Tribe: PersonalFLOW (local-first desktop, universal six no-gos)
> Source: [spec][_bmad-output/planning-artifacts/epics/epic-40-universal-audit-log.md#Story 40.2], [spec][_bmad-output/implementation-artifacts/40-2-emit-observations-on-entity-property-writes.md]
> Amended by: ADR-0048 (`docs/05-implementation/adr/0048-field-update-observations-are-the-single-value-history.md`, branch `docs/attio-recon`, PR #975, status **Proposed**)
> Depends on: Story 40.1 (PR #979): the inventory, the harness and `NFR1 budget = 5 ms p95`. This branch merges #979 so the harness exists.
> Mode: non-interactive. Status: `framed-with-gaps`. Gap 1 is a decision for Olivier, which the PR surfaces; it does not block the build because the orchestrator directed the ADR shape.

## Gaps surfaced

> Gap 1 (decision owner: Olivier): ADR-0048 is **Proposed**, not Accepted. This slice ships its payload shape and index as directed. If the ADR changes before acceptance, the payload builder (`buildFieldUpdateObservation`) and the migration are the two places to amend.

> Gap 2 (story vs schema, fixed by ADR-0048): `observations` has no `source` column. `source` goes in `data`, alongside `list_id: null`.

> Gap 3 (index, fixed by ADR-0048): the index is `idx_observations_entity_type_observed` on `(entity_id, observation_type, observed_at DESC)`, replacing the story's `(entity_id, observed_at)`. The verifying query is the history reader's: `WHERE entity_id = ? AND observation_type = 'field_update' ORDER BY observed_at DESC`. Without the type equality the planner cannot use the composite for the sort.

> Gap 4 (scope of "entity"): the epic says "contact changes", while the choke point (`EntityUpdateService`) also writes Integration, Consent, Setting and UserSession entities, whose properties hold OAuth and session state. Copying those values into an append-only log would breach the privacy no-go. Decision: audit `Contact` and `Company` only; every other type writes nothing.

> Gap 5 (source attribution): today no caller passes a source. This slice adds an optional `source` to the update options (default `'system'`) and sets `'user'` at the two user-edit IPC entry points (`kg:entity:update`, `kg:workflow:updateContact`). Attribution for sync, import and merge callers (`sync:<connector>`, `import:<id>`, `merge:<id>`) is a follow-up.

> Gap 6 (derived keys): `properties.dedupe_keys` is a derived match index (inventory row N). It is excluded from the diff so key regeneration does not log noise.

## Outcome

When an operator edits a contact or company field, through the UI, a sync or a merge, one `field_update` row per changed field lands in `observations` in the same transaction. The row records the field, the old and new values and the source, so "what changed on this contact, when and from where" is a single query.

## Appetite

**2 engineer-days.** One helper, two call sites, one migration, plus tests. Loop budget: `max_iterations: 40`, `wall_clock: 1 Bolt / 8h`, `on_breach: escalate`; `max_tokens` gap.

## No-gos (each with its check)

| Category | Check |
| --- | --- |
| Audit trail | Same-transaction write; both failure orders roll back. Check: `EntityAuditWriter.test.ts` rollback tests against real SQLite. |
| Privacy | No internal-state values (OAuth, sessions) are copied into the log. Check: unit test that an `Integration` update writes zero observations. |
| Performance / SLO | p95 ≤ `NFR1_P95_BUDGET_MS` (5 ms) with audit on. Check: `entity-update-latency.perf.test.ts`, which now also asserts that one observation was written per call. |
| Backward compatibility | `updateEntity` signature unchanged for existing callers (`source` optional). Check: typecheck plus existing EntityUpdateService/facade tests green. |
| Domain conformance | Payload equals the ADR-0048 shape. Check: unit test deep-equals `data`. |
| Accessibility | No UI. Check: no `src/renderer/` diff. |

## Out of scope

- Reading history (`kg:history:field`, Story 74-10) and merge read-through (ADR-0048 point 5).
- Latency logging (40.3) and the storage guard (40.4).
- Custom-attribute `field_update` writes (Item 2 / ADR-0047 satellites; not touched).
- Source attribution for sync, import and merge callers (Gap 5).
- Auditing Email and Phone entities.

## Open questions / pair

- Gap 1 for Olivier at PR review. Owner: solo agent; reviewer: Olivier.

**Exit:** Outcome ✓ · Appetite ✓ · No-gos ✓ (all with checks) · Out-of-scope ✓ · Pair ✓ · STATE.md seeded ✓ → ready for beat 2.
