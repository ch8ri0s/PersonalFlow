# Story 56.2: asOf(date) Employment Queries

Status: done

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Dev Agent Record

**Implemented 2026-07-13 (re-cut).** Originally built in the monolithic epic branch (PR #630); after Story 56.1 merged separately via PR #625, 56.2 was re-cut fresh off `dev` as its own per-story branch (`feature/56-2-asof-employment-queries`) and adapted to dev's merged 56.1 schema:

- Queries use dev's generated columns `works_at_start_date` / `works_at_end_date` (json*extract of `$.start_date`/`$.end_date`), NOT the epic branch's `employment*\*`/`COALESCE(valid_from)`— dev's ADR-015 declares`valid_from` dead.
- Carries the earlier Fable adversarial-review fixes: D1 (`is_current = 1` guard), D4 (end-of-day start padding + year/month-only end at its own granularity), P2 (renderer `requestSeq` stale-response guard), P4 (defensive JSON parse).
- Surface: `RelationshipServiceFacade.employerAsOf` / `contactsAtCompany`; IPC `kg:relation:employerAsOf` / `kg:relation:contactsAtCompany`; `useEmployerAsOf` + `EmploymentAsOfLookup` in the career timeline.
- Verified: typecheck (main+renderer) + full-repo lint clean; integration test (12) against the real migration chain + handler/component/contract tests all green.

## Story

As a networker,
I want to ask "where did Jane work in 2024" or "who did I know at Google in 2023",
so that my graph answers questions about the past, not just the present.

**Epic context:** Epic 56 "Queryable Career History". Story 56.1 dropped the dead temporal columns and gave `works_at` `start_date`/`end_date` an **indexed** representation (real or generated columns + a partial range index). Story 56.2 is the **query API + IPC + UI-consumption** layer on top of that index: two point-in-time queries on `RelationshipServiceFacade`, exposed over IPC, and wired into the contact-detail career timeline. Story 56.3 will backfill years of history so these queries have data reaching back before the first capture.

**Audience:** Backend (service + repository + IPC) with a thin renderer touch (career timeline consumes the new query). The heavy lifting is the SQL and the index-usage proof.

**Hard dependency:** Story 56.1 MUST be merged first — this story's `EXPLAIN QUERY PLAN` gate (AC2 below, NFR-AR5) is impossible without the index 56.1 creates. If 56.1's ADR chose generated columns, 56.2's SQL predicates read those columns; if it chose real columns, likewise; if it chose a JSON-expression index, 56.2's SQL must use the exact `json_extract(...)` expression to hit the index. **Read 56.1's ADR and its migration before writing any SQL** — the canonical read shape is whatever 56.1 blessed.

## Acceptance Criteria

1. **AC1 — `asOf(date)` query API on the facade.** `RelationshipServiceFacade` exposes point-in-time employment queries covering both directions the epic names: (a) **employer-of-contact-as-of** — given a contact + date, the `works_at` relation(s) active on that date (start_date ≤ date AND (end_date IS NULL OR end_date ≥ date)); (b) **contacts-at-company-during-period** — given a company + date (or date range), the contacts whose active `works_at` overlapped it. Method shape follows the existing facade convention (e.g. `async employerAsOf(contactId, date, userId?)` / `async contactsAtCompany(companyId, date, userId?)` or a single `asOf(...)` with a discriminated options object — match the facade's existing style). (FR-AR40)

2. **AC2 — Index-backed, no JSON full-scan.** `EXPLAIN QUERY PLAN` for each query shows the 56.1 range index in use (SEARCH ... USING INDEX), NOT `SCAN relations` with a per-row `json_extract`. A test pins the plan. (NFR-AR5)

3. **AC3 — Correct across LinkedIn-diff job rotations (rotated fixture).** A test fixture where a contact rotates employers over time — e.g. CompanyA (2020-01 → 2022-06), CompanyB (2022-06 → present) via the Story 44.3 / `linkedinTabDiff` "rotate current employment" path — returns the RIGHT employer for a date in each window, the boundary dates, and a date before the first job (empty). The rotation must be produced the way the app actually produces it (close previous + create new), not hand-seeded, so the query is validated against real write shapes. (FR-AR40)

4. **AC4 — Exposed over IPC with the contract snapshot updated.** The queries are reachable from the renderer via new `kg:*` channel(s) (e.g. `kg:relation:employerAsOf`, `kg:relation:contactsAtCompany`). The handler is thin (delegates to the facade), registered in the migrated-handlers factory, added to preload with snake→camel transform, AND the contract-integrity snapshot + handler-count test are updated in the SAME PR. (NFR-AR6, NFR-AR7)

5. **AC5 — Consumed by the contact-detail career timeline.** The contact-detail career timeline (`EmploymentHistoryCard`, Stories 1.8/1.9) gains a point-in-time affordance backed by the new query — at minimum, the timeline can render "as of <date>" employment truthfully from `asOf` rather than only the full `contact:getDetail` employment array. Scope the UI minimally: a date-driven read that proves the query round-trips to the renderer. Full "time-scrubber" UX is out of scope unless trivial. i18n keys for any new label; a11y checklist for any new control (UX-DR6, NFR-AR6).

6. **AC6 — Empty/degenerate inputs are honest.** A date before any employment → empty result (not error). A contact with no `works_at` → empty. A `works_at` with a null `start_date` (legacy rows pre-56.1 backfill) is handled per the ADR's documented rule (treat null start as "unbounded past" OR exclude — match 56.1's decision; document the choice in a code comment).

7. **AC7 — Naming + result shape.** Backend returns `snake_case`; the IPC/preload boundary transforms to `camelCase` for the renderer (MEMORY: "preload must transform snake→camel"). The result reuses the existing employment/relation result types where possible rather than inventing a parallel shape.

8. **AC8 — Quality gates.** `npm run typecheck && npm run lint` (0 warnings); unit + integration tests for both query directions incl. the rotated fixture and the EXPLAIN plan; contract snapshot + handler-count test green. (NFR-AR7)

## Tasks / Subtasks

- [ ] **Task 1 — Read 56.1's output, fix the canonical read shape** (AC: 1, 2, 6)
  - [ ] 1.1 Read `docs/adr/ADR-000X-employment-temporality*` and the 56.1 migration. Determine: real columns, generated columns, or JSON-expression index? What is the exact predicate that hits the index (from 56.1 Task 6.2's EXPLAIN test)?
  - [ ] 1.2 Determine the null-`start_date` rule 56.1 documented (AC6). Mirror it exactly.

- [ ] **Task 2 — Query implementation in the relationship service** (AC: 1, 2, 6, 7)
  - [ ] 2.1 Add the point-in-time SQL to the relationship query layer (`src/services/kg/relationship/RelationshipQueryService.ts` or a new sibling — follow where `queryRelations`/`getEntityRelations` live; the facade at `src/services/kg/RelationshipServiceFacade.ts` delegates to sub-services). Use the 56.1 index predicate verbatim so the planner hits it.
  - [ ] 2.2 Employer-of-contact-as-of: `WHERE from_entity_id=? AND relation_type='works_at' AND deleted_at IS NULL AND start_date <= :date AND (end_date IS NULL OR end_date >= :date)` (adjust column vs json_extract per 56.1).
  - [ ] 2.3 Contacts-at-company-during-period: same temporal predicate keyed on `to_entity_id=:companyId`, joined/selected to return the contact entities. Consider the `idx_relations_bidirectional` / `to_entity_id` indexes already present.
  - [ ] 2.4 Return `ServiceResult<...>` in the existing pattern; reuse relation/employment row transformers (`src/services/kg/relationship/helpers/EntityTransformer.ts`) — do NOT hand-map rows.
  - [ ] 2.5 Expose via `RelationshipServiceFacade` (AC1) delegating to the sub-service, matching the `endRelation`/`getEntityRelations` delegation style.

- [ ] **Task 3 — IPC + preload + contract** (AC: 4, 7)
  - [ ] 3.1 Add thin handler(s) in the relation handler file under `src/electron/handlers/migrated/` (find the existing `kg:relation:*` registrations; keep the handler a pass-through per MEMORY "Thin IPC handlers").
  - [ ] 3.2 Zod validation schema for `{ contactId|companyId, date }` in the validation schemas file.
  - [ ] 3.3 Preload: add to the `kg.relation` (or appropriate) surface with snake→camel transform; ensure exact channel-name pairing preload↔handler (MEMORY: "preload↔handler exact-name pairing drift").
  - [ ] 3.4 Update the contract-integrity snapshot AND the handler-count test in the same PR (MEMORY: "new kg:\* channels update BOTH"; NFR-AR7). A new prefix would need three synchronized mirrors — reuse the existing `kg:relation:` prefix to avoid that.

- [ ] **Task 4 — Renderer consumption in the career timeline** (AC: 5)
  - [ ] 4.1 Read `src/renderer/src/components/Employment/EmploymentHistoryCard.tsx` and how `ContactDetail` supplies its employment array (`contact:getDetail` → `contactDetailHandlers` transformer). Understand the existing timeline (1.9) before adding.
  - [ ] 4.2 Add an IPC hook/operation calling the new channel; render an "as of <date>" read minimally (per AC5 scope note). Stable React keys (`relationId`), i18n keys, a11y on any new control.
  - [ ] 4.3 Do NOT rebuild the timeline — extend it. Preserve 1.8/1.9 behavior (edit modal, overlap "Concurrent" badges, sorting, empty state).

- [ ] **Task 5 — Tests** (AC: 2, 3, 6, 8)
  - [ ] 5.1 `EXPLAIN QUERY PLAN` test per query direction (AC2). Assert index SEARCH, not SCAN.
  - [ ] 5.2 Rotated-fixture integration test (AC3): build the rotation via the real write path (`CompanyRelationManager.createWorksAtRelation` closing previous + creating new, or the `linkedinTabDiff` rotate path), then assert `employerAsOf` returns CompanyA mid-2021, CompanyB mid-2023, empty pre-2020, and correct behavior exactly on boundary dates.
  - [ ] 5.3 `contactsAtCompany` test: two contacts at the same company with overlapping/non-overlapping windows.
  - [ ] 5.4 Empty/degenerate + null-start_date tests (AC6).
  - [ ] 5.5 IPC round-trip test (handler → facade → result), and contract snapshot/handler-count green.
  - [ ] 5.6 `npm run typecheck && npm run lint`.

## Dev Notes

### Previous Story Intelligence (Story 56.1)

56.1 is the hard prerequisite. What it leaves you (verify against the merged ADR + migration — these are the expected outputs, not guarantees):

- **A canonical, indexed employment-date representation.** Either real `relations.start_date`/`end_date` columns, STORED generated columns derived from `properties` JSON, or (least likely) a JSON-expression index. **Your SQL predicate MUST match whatever 56.1 chose** — copy the exact predicate from 56.1's `EXPLAIN QUERY PLAN` test (56.1 Task 6.2) so you hit the same index.
- **A partial range index** scoped `WHERE relation_type='works_at' AND deleted_at IS NULL`. That partial predicate must appear in your query's WHERE for the planner to use the index — include `relation_type='works_at' AND deleted_at IS NULL` explicitly.
- **Dead columns gone:** entity `valid_from`/`valid_to` (and likely relation `valid_from`) dropped. Do NOT reference them.
- **Dual representation still present:** `properties.start_date`/`end_date`/`is_current` JSON keys were intentionally NOT deleted (56.1 AC8). If 56.1 made JSON canonical + columns derived, prefer reading the columns (indexed) but know the JSON is the source of truth for writes.
- **The null-`start_date` rule** 56.1 documented (legacy rows). Mirror it (AC6) — do not invent a different convention.
- **56.1 did NOT add any query API or IPC** — that is entirely this story. It also did not touch the renderer.

If 56.1's ADR resolved `relations.valid_from` by _starting to write_ a "valid since" value (rather than dropping it), consider whether `employerAsOf` should use `valid_from`/`valid_to` columns instead of `start_date`/`end_date`. The epic's language is "indexed relation temporality" — reconcile the two only if 56.1 unified them; otherwise employment dates (`start_date`/`end_date`) are the correct signal and the generic `valid_to` is soft-delete, not job-end.

### What to reuse — do NOT reinvent

| What                                            | Location                                                                                                                                     | Use for                                                  |
| ----------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| Facade delegation pattern                       | `src/services/kg/RelationshipServiceFacade.ts` (`endRelation`, `getEntityRelations`, `queryRelations`)                                       | Where/how to add `employerAsOf`/`contactsAtCompany`      |
| Query sub-service                               | `src/services/kg/relationship/RelationshipQueryService.ts`                                                                                   | Where the SQL lives                                      |
| Row→domain transformers                         | `src/services/kg/relationship/helpers/EntityTransformer.ts` (maps `valid_from`/`valid_to`), `RelationDatabaseHelper.rowToRelation`           | Do not hand-map result rows                              |
| Existing works_at indexes                       | `20251108000000-optimize-relationship-indexes.ts` (`idx_relations_employment_current`, `idx_relations_bidirectional`) + the 56.1 range index | Planner targets                                          |
| Employment write path (for the rotated fixture) | `src/services/kg/workflows/contactRelation/company/CompanyRelationManager.ts`                                                                | Build AC3 fixture the real way                           |
| LinkedIn rotate-current path                    | `src/electron/services/linkedinTabDiff.ts` (`applyRelationLevelChanges`, `readCurrentEmployment`)                                            | The actual job-rotation code AC3 must be correct against |
| Career timeline UI                              | `src/renderer/src/components/Employment/EmploymentHistoryCard.tsx` + `ContactDetail`                                                         | Extend, don't rebuild (1.8/1.9)                          |
| contact:getDetail employment transformer        | `src/electron/handlers/migrated/contact/contactDetailHandlers.ts`                                                                            | How employment reaches the renderer today                |

### Files to READ before touching

- 56.1's ADR + migration (canonical read shape — mandatory).
- `src/services/kg/RelationshipServiceFacade.ts` and `src/services/kg/relationship/RelationshipQueryService.ts` — insertion points.
- `src/electron/services/linkedinTabDiff.ts:186-330` — how a job rotation is actually applied (close current + rotate). AC3 fixtures must reflect this.
- `src/renderer/src/components/Employment/EmploymentHistoryCard.tsx` — the 1.9 timeline you extend.
- The existing `kg:relation:*` handler registrations + preload block — for exact channel pairing and the contract snapshot.

### Architecture decisions

- **Two methods vs one `asOf` with options:** match the facade's prevailing convention. The facade currently uses distinct named methods (`endRelation`, `getEntityNetwork`, …), so two named methods (`employerAsOf`, `contactsAtCompany`) read more naturally than one overloaded `asOf`. Flag in PR if the reviewer prefers a single entry point.
- **Reuse `kg:relation:` prefix** for the new channels. A brand-new prefix triggers "three synchronized mirrors" (MEMORY) and a bigger contract-snapshot churn for no benefit.
- **Overlap semantics:** a period query (`contactsAtCompany` over a range) uses interval-overlap (`start_a <= end_b AND start_b <= end_a`), the same logic Story 1.9's `doPeriodsOverlap` uses in the renderer — keep the SQL semantics consistent with that so UI and backend agree.

### Testing strategy

- The **rotated fixture** (AC3) is the story's headline test. Produce the rotation through `CompanyRelationManager`/`linkedinTabDiff`, not by inserting rows, so the query is proven against the write shapes the app really emits (MEMORY: "Test seeders split SQLite write vs canonical types" — use the real service writes).
- The **EXPLAIN plan** test (AC2) guards NFR-AR5. If it regresses to SCAN, the index predicate drifted from 56.1 — do not "fix" by widening; align the predicate.
- Integration tests use the native SQLite migration chain (do not `CREATE TABLE` in setup). Reset native modules appropriately if the suite mixes unit/integration (MEMORY: e2e/native-module reset rules).

### What this story does NOT do

- ❌ No schema change / no migration — 56.1 owns the columns + index. If you find you need a new index, that is a signal 56.1's index predicate and your query diverged — reconcile, don't add.
- ❌ No historical backfill — Story 56.3 fills the data these queries read.
- ❌ No full time-scrubber UX — minimal date-driven read only (AC5).
- ❌ No change to the generic relation `valid_to`/soft-delete lifecycle.

### Project Structure Notes

Files to CREATE:

- Query method(s) — extend `RelationshipQueryService.ts` (or a small new temporal-query helper alongside it).
- IPC handler additions (existing `kg:relation:*` handler file), Zod schema, preload additions.
- Renderer IPC operation/hook + minimal timeline affordance.
- Tests: EXPLAIN-plan, rotated-fixture integration, contacts-at-company, empty/degenerate, IPC round-trip.

Files to UPDATE:

- `src/services/kg/RelationshipServiceFacade.ts` (expose methods).
- `src/main/preload.ts` (or the relation preload module) + contract snapshot + handler-count test.
- `src/renderer/src/components/Employment/EmploymentHistoryCard.tsx` + `ContactDetail` wiring (minimal).
- i18n locale files for any new label.

### References

- Epic: `_bmad-output/planning-artifacts/epics/epic-56-queryable-career-history.md` § "Epic 56 → Story 56.2"; FR-AR40 ("asOf(date) employment query API"); NFR-AR5 (EXPLAIN QUERY PLAN index verification).
- Previous story (hard dep): `_bmad-output/implementation-artifacts/56-1-temporal-columns-decided-and-enforced.md` + its ADR + migration.
- Facade + query layer: `src/services/kg/RelationshipServiceFacade.ts`, `src/services/kg/relationship/RelationshipQueryService.ts`, `helpers/EntityTransformer.ts`.
- Job-rotation write path (AC3 truth): `src/electron/services/linkedinTabDiff.ts`, `src/services/kg/workflows/contactRelation/company/CompanyRelationManager.ts`.
- Career timeline (AC5): `_bmad-output/implementation-artifacts/1-9-view-career-history-timeline.md`, `src/renderer/src/components/Employment/EmploymentHistoryCard.tsx`.
- IPC conventions: MEMORY.md — "Thin IPC handlers", "preload must transform snake→camel", "preload↔handler exact-name pairing drift", "new prefix = three synchronized updates", "contract test scans plugin handler dirs", "new kg:\* channels update BOTH contract snapshot + handler-count test".

## Open Questions for Architect (resolve before merging the story PR)

1. **`start_date`/`end_date` columns vs `valid_from`/`valid_to`:** if 56.1 kept `relations.valid_from`/`valid_to` and started writing job-start/end there (unifying representations), should `employerAsOf` key off those instead of `start_date`/`end_date`? Depends entirely on 56.1's resolution.
2. **API surface:** two named methods (`employerAsOf` + `contactsAtCompany`) or one `asOf(options)`? Recommendation: two named methods to match facade style.
3. **AC5 UI depth:** is a minimal "as of <date>" read sufficient, or does the timeline need an interactive scrubber this sprint? Recommendation: minimal read now; scrubber is a follow-up.
4. **`contactsAtCompany` result type:** return contact entities, or lightweight `{contactId, title, start_date, end_date}` rows? Match whatever the career timeline / any MCP consumer (O-7) will want.

## Dev Agent Record

### Agent Model Used

(populate when implementing)

### Debug Log References

### Completion Notes List

### File List

### Review Findings — Epic 56 whole-epic pass (2026-07-14, Sonnet layers)

_Cross-story review of the merged epic (Blind Hunter + Edge-Case Hunter + Acceptance Auditor on Sonnet). Triple-corroborated HIGH; verified against code._

- [x] [Review][Patch] **HIGH — `asOf` drops jobs ended via the column-only lifecycle.** `EMPLOYMENT_ASOF_PREDICATE`'s `AND r.is_current = 1` (the D1 fix) over-excludes: a `works_at` ended via `endRelation` (LinkedIn job-change rotation `linkedinTabDiffRelationApply.ts:99`, Apple-Contacts sync) flips only the `is_current`/`valid_to` COLUMNS — JSON `end_date` stays null, so `works_at_end_date` is NULL and the row is excluded from EVERY asOf result, even for dates in its real tenure. Data-loss-from-query, live on dev (via merged 56.2). Fix: effective end = `COALESCE(works_at_end_date, valid_to)`, drop the unconditional `is_current=1`; + rotation regression test. [`RelationshipQueryService.ts:39`]
- [x] [Review][Patch] **HIGH — dedup reads miss ended stints (same root).** `loadExistingEmployment` + `applyEmploymentConflict` use `queryRelations` (defaults is_current=true) → ended stints invisible → re-apply / conflict-accept duplicates. Fix: include non-current works_at in both dedup reads. [`CareerHistoryBackfillService.ts`, `suggestionHandlers.ts`]
- [x] [Review][Patch] **MED — conflict-accept loses confidence.** `queueConflict` omits `confidence` from the payload but `applyEmploymentConflict` reads it. Add it. [`CareerHistoryBackfillService.queueConflict`]
- [x] [Review][Patch] **MED — `kg-api-domains.d.ts` types backfillCareerHistory as `Promise<ServiceResult>`** vs client's `ServiceResult<CareerBackfillResult>`. Align. [`kg-api-domains.d.ts`]
- [x] [Review][Patch] **MED — `isoDateSchema`/`endOfDay` accept bare `YYYY`/`YYYY-MM`** that skip end-of-day padding → silently wrong. Tighten to full date. [`relationSchemas.ts`]
- [x] [Review][Patch] **LOW — `no-dead-columns.test` comment says STORED; columns are VIRTUAL.** Fix comment.
- [x] [Review][Patch] **LOW — orphaned i18n key `linkedinTab.enrich.applied`** (superseded by `_one`/`_other` keys). Remove.
- [x] [Review][Patch] **LOW — ADR-015 never records the null-start_date rule** that 56.2/56.3 cite. Add it.
- [x] [Review][Dismiss] Eager company creation on conflict / non-transactional backfill / confidence=0.75 constant — all prior accepted decisions, re-flagged as documented trade-offs. No change.
- [x] [Review][Defer] `periodsOverlap` strict-`<` is a 3rd overlap definition vs AC2's inclusive — deliberate abut-semantics choice; align AC wording later.
- [x] [Review][Defer] Migration hardening (json_valid pre-CREATE-INDEX, DROP-COLUMN dependency guard, SQLite version guard), sequential 200-experience backfill, entity soft-delete inner JOIN drops rows — pre-existing/edge; migration already shipped. Track separately.
