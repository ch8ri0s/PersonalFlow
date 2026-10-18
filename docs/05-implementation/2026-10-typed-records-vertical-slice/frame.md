# Frame — typed records vertical slice (custom field → filter → saved view, Contacts)

> Framed non-interactively from `replica/architecture.md` § Build order step 1
> [spec][docs/attio-recon:replica/architecture.md#L371-L376], ADR-0047 and ADR-0048
> (both **Proposed** in PR #975). Gaps are marked `> Gap:`; none blocks the backend slice.

**Tribe:** none (personal / local-first desktop project). The universal six no-gos apply.

**Gaps (summary)**

1. > Gap: ADR-0047 and ADR-0048 are `Status: Proposed` (PR #975). The design says both "need acceptance before the slice" [spec][replica/architecture.md#L406]. Owner: Olivier. The slice is built against them and the PRs say so; merge waits on acceptance.
2. > Gap: `max_tokens` has no pilot number for this repo; set to the template default.
3. > Gap: the observations composite index `(entity_id, observation_type, observed_at DESC)` is listed in step 1's tables but is owned by roadmap item 3 (orchestrator instruction). This slice ships without it; the history reader uses the existing `idx_observations_entity`.

---

## 1. Outcome

A PersonalFLOW user creates a "Tier" select field on Contacts, sets it on a contact, sees that value's history, filters the contacts table on `Tier = A`, saves the filter as a named view, and finds the view again after restarting the app.

## 2. Appetite

3 engineer-days for the item, split into two slices: backend contract (2 days) and UI (1 day). Re-Frame trigger: the backend slice not green by the end of day 2.

### 2a. Loop budget

```yaml
loop_budget:
  engineer_days: 3
  max_tokens: 2_000_000 # Gap: template default, no pilot data for this repo
  max_iterations: 40
  wall_clock: '1 Bolt / 8h per slice'
  reframe_trigger: 'backend slice not green end of day 2'
  on_breach: escalate
```

## 3. No-gos

- **Accessibility** — enforced by: `DialogDescription` present in the create-attribute modal and `aria-label` on icon-only buttons, asserted in the UI slice's component tests (structural proxy for axe).
- **Privacy / data protection** — enforced by: no attribute values in log lines; the value service logs ids only (unit test asserts the logger is called without the value).
- **Audit trail** — enforced by: every value write that changes a value inserts one `field_update` observation in the same transaction; a no-op write inserts none; a failed observation insert rolls back the value (unit tests on `AttributeValueService`).
- **Domain conformance** — enforced by: the per-type codec rejects values that do not match the field type (text, number, select option of this attribute, `YYYY-MM-DD` date) with a `ValidationError` (codec unit tests).
- **Performance / SLO** — enforced by: the filter compiler emits one indexed `EXISTS` per attribute clause; budget test is deferred (see Out of scope) and the PR says so.
- **Backward compatibility** — enforced by: migrations are additive (new tables only); `down()` drops only the new tables (migration unit test runs up → down → up).
- **Fail-closed filtering** — enforced by: compiler unit tests that an unknown builtin, an unknown or archived attribute, an operator not valid for the field type, and depth > 3 each throw `ValidationError` and never drop the clause.

## 4. Out of scope

- Lists, list-scoped attributes UI, kanban, tasks, relationship scores (orchestrator scope; design build-order 2.2–2.8).
- Field types beyond text, number, select, date; required flag, archive UI, bulk set; Company attributes (design 2.1).
- The observations composite index (roadmap item 3 owns that migration).
- Merge **undo** of carried-over values, export of custom values, delete-impact counts, Agent Surface tools (ADR-0047 consequence list; each needs its own test and story).
- The 10k-contact p95 ≤ 150 ms filter budget test (ADR-0047) — deferred with the full filter builder (design 2.4).

## 5. Open questions (for beat 2)

- Which builtin columns are on the filter allowlist? Proposal: `name`, `created_at`, `updated_at`, `last_interaction_at` (real `entities` columns; no `json_extract`, which raises on malformed JSON).
- Does `kg:records:query` read `entities` or `contact_list_cache`? Proposal: `entities` (always current); the cache has trigger-maintained freshness gaps.
- `observed_at` format for `field_update`: ISO-8601 UTC string, like `ObservationRepository.create`.

---

## Squad

- **Slice owner:** Olivier Schaer
- **Contract pair (beat 2):** Claude (agent) + Olivier (async review on the PR)
- **Reviewer:** Olivier Schaer
- **Date framed:** 2026-10-18
