# Story 49.1: GapAnalysisService — Deterministic Per-Contact Gap Signals

Status: review

<!-- Implemented via PR #933: GapAnalysisService(db, entityService, relationshipService),
     reusing RECENCY_HALF_LIFE_DAYS (shared recencyConstants) for stale_interaction;
     GapSignal/GapType/GapAnalysisOptions added to IntelligenceService.types; delegated
     from InsightsService.gapAnalysis + IntelligenceServiceFacade. Tests in
     tests/unit/services/kg/intelligence/GapAnalysisService.test.ts. -->

## Story

As a developer building both the Electron contact profile and the headless MCP server,
I want `InsightsService.gapAnalysis(entityId)` to return a structured list of missing-data signals computed deterministically from the Knowledge Graph,
so that the UI (Stories 49.3–49.5) and the MCP `gap-analysis` tool (Epic 32, Story 32.8) share ONE trustworthy, fast, on-device source of "what's missing" — never two divergent implementations.

**Epic context:** Epic 49 ("Profile Gap Analysis — What the Graph Does Not Know") is the honest-uncertainty counterpart to PersonalFLOW's existing "what it knows" surfaces. Story 49.1 is the **foundation service**: a new deterministic rule engine plus a `GapSignal` value-object contract. Everything downstream consumes it — 49.2 rolls the per-contact signals up graph-wide, 49.3 renders them in a Profile Gaps panel, 49.4 lets the user dismiss/snooze them, 49.5 aggregates them into a "What to fix" review surface, and Epic 32's Story 32.8 exposes the same call over MCP.

**Audience:** Backend only. No renderer changes, no IPC channel, no DB writes in this story. The IPC surface lands in 49.3; dismiss/snooze persistence lands in 49.4.

**Deterministic-first (non-negotiable — NFR-GA1 / Design Principle 2):** Gaps are computed purely from graph state — field presence, relation presence, timestamps. NO LLM, NO AI provider, NO embedding lookup. This is what makes the call fast (<300ms), private, reproducible, and runnable inside the headless MCP process where no `AIProviderManager` may be wired. A unit-test spy MUST prove no AI provider method is invoked.

## Acceptance Criteria

1. **AC1 — `GapSignal` + `GapType` contract in `IntelligenceService.types.ts`.** Add `export type GapType = 'missing_email' | 'missing_phone' | 'missing_company_relation' | 'missing_linkedin' | 'stale_interaction' | 'orphan' | 'incomplete_role';` and `export interface GapSignal { entity_id: string; gap_type: GapType; severity: 'low' | 'medium' | 'high'; description: string; recommended_action: string; confidence: number; }`. All fields are snake_case per NFR-GA4 (this is the backend/DB-facing contract; the renderer transforms to camelCase at the IPC boundary in Story 49.3). A doc-block on `GapSignal` states: "Honest-absence contract (Epic 49). Names what the graph does NOT know for an entity. Computed deterministically — no LLM. Never carries an invented value; only points to where a value should exist."

2. **AC2 — `missing_email` gap.** When a contact has neither an `email` in `properties.emails[]` NOR any `has_email` relation, `gapAnalysis` returns a `GapSignal` with `gap_type: 'missing_email'`, a populated `severity`, human-readable `description`, and a `recommended_action` (e.g., "Add an email address"). Both storage representations MUST be checked (contacts carry emails as a `properties.emails` array AND, for some sources, as `has_email` relations — see Dev Notes "Dual email/phone representation"). Presence in either representation means NO gap.

3. **AC3 — `missing_phone` gap.** Same rule as AC2 but for phone: no `properties.phones[]` entry AND no `has_phone` relation → `gap_type: 'missing_phone'`.

4. **AC4 — `missing_company_relation` and `incomplete_role`.** A contact with a job title (`properties.job_title` / `properties.title` present and non-empty) but NO `works_at` relation to any Company → `missing_company_relation`. A contact with NEITHER a company relation NOR any role/title → `incomplete_role`. These two are mutually exclusive: a titled-but-unlinked contact emits `missing_company_relation`; a contact with no role signal at all emits `incomplete_role` (do NOT emit both).

5. **AC5 — `missing_linkedin` gap.** A contact with no `linkedin_url` in properties AND no social-profile relation/property indicating LinkedIn → `gap_type: 'missing_linkedin'`. (Note the existing `InsightsService.analyzeSocialProfiles` only flags LinkedIn absence when a company is present; the gap rule is unconditional but MAY carry a lower `severity` when no professional signal exists — see Dev Notes.)

6. **AC6 — `stale_interaction` gap reuses the ONE existing recency definition.** When the contact's most recent interaction/observation timestamp is older than the configured staleness window (default **90 days**), return `gap_type: 'stale_interaction'` and include the days-since value in `description`. The staleness threshold and decay MUST reuse the existing 90-day recency signal already defined in `src/services/kg/integrations/SuggestionScoringService.ts` (`HALF_LIFE_DAYS = 90`, `computeRecencyScore`) — do NOT introduce a second, divergent threshold constant. Epic 11's "Neglected" indicator, when it ships, will read the same helper (see Open Question 1).

7. **AC7 — `orphan` gap.** A contact with ZERO relations of any kind (no `works_at`, no `has_email`, no `has_phone`, no tag/company/meeting links) → `gap_type: 'orphan'`. This MUST reconcile with the MCP `crm-summary` orphan definition (`src/mcp/plugins/maintenance/tools/crmSummary.ts` → `getOrphanCount`: a Contact whose id appears in neither `from_entity_id` nor `to_entity_id` of any current relation). Story 49.2 formalizes the shared definition; 49.1 MUST match its semantics so per-contact and rollup counts never disagree.

8. **AC8 — Full taxonomy emitted from one evaluation.** A single `gapAnalysis(contact_id)` call can return any subset of the seven `gap_type`s for that contact. Rules are additive and independent except the AC4 mutual exclusion. Order the returned array by `severity` (high → low) so consumers can render/prioritize without re-sorting.

9. **AC9 — Deterministic (zero AI invocation).** `gapAnalysis` MUST NOT touch `AIProviderManager`, embeddings, or any LLM path. Proven by a test spy asserting no AI provider method is called. The service reads only `EntityServiceFacade.getEntity`, `RelationshipServiceFacade` (relations), and existing observation timestamps.

10. **AC10 — Performance bar (NFR-GA1).** `gapAnalysis(entityId)` returns in **under 300ms** for a contact living in a seeded 10,000-entity graph. Achieve this with targeted per-entity queries (entity fetch + its relations + its latest observation timestamp) — do NOT load the full network at depth 2 the way `generateInsights` does when it is not needed for a rule.

11. **AC11 — Non-contact and missing-entity safety.** Calling `gapAnalysis` on a non-Contact entity returns an empty `GapSignal[]` (gaps are contact-scoped in this epic). Calling it on a missing/soft-deleted entity returns an empty array via the standard `ServiceResult` success path — never throws.

12. **AC12 — Additive, no breaking changes (NFR-GA3).** New method on `InsightsService`, new delegate on `IntelligenceServiceFacade`, new types in `IntelligenceService.types.ts`. NO change to existing `generateInsights`, `storeInsight`, `getRequiredFieldsForEntity` signatures or behavior. NO DB migration. NO new dependency.

## Tasks / Subtasks

- [ ] **Task 1 — Define the `GapSignal` / `GapType` contract** (AC: 1, 12)
  - [ ] 1.1 In `src/services/kg/IntelligenceService.types.ts` (EUPL-1.2), add `GapType`, `GapSignal`, and `GapAnalysisOptions { staleness_days?: number }`. Place them next to `InsightGeneration` so the two intelligence value objects group together.
  - [ ] 1.2 Add the honest-absence doc-block (AC1) so any future contributor sees the "never invent a value" constraint at the type.
  - [ ] 1.3 Add `gapAnalysis(entityId: string, options?: GapAnalysisOptions): Promise<ServiceResult<GapSignal[]>>` to the `IntelligenceService` interface in the same file (keeps the facade contract honest).

- [ ] **Task 2 — Implement the deterministic rule engine** (AC: 2–8, 9, 10, 11)
  - [ ] 2.1 Create `src/services/kg/intelligence/GapAnalysisService.ts` (EUPL-1.2). Constructor takes `(db, entityService, relationshipService)` — same injection style as `InsightsService` (which currently takes `entityService`, `searchService`). Do NOT inject `AIProviderManager` — its absence is the compile-time guarantee of determinism.
  - [ ] 2.2 One private rule method per gap type (`checkMissingEmail`, `checkMissingPhone`, `checkCompanyRole`, `checkMissingLinkedin`, `checkStaleInteraction`, `checkOrphan`). Each returns `GapSignal | null`. `checkCompanyRole` returns at most one of `missing_company_relation` | `incomplete_role` (AC4).
  - [ ] 2.3 Fetch strategy for the perf bar (AC10): one `entityService.getEntity(entityId)` + one relations lookup for the entity + one "latest observation timestamp" read. Do NOT call `searchService.getEntityNetwork(id, 2)`. Prefer a single indexed query over `relations WHERE (from_entity_id = ? OR to_entity_id = ?) AND is_current = 1`.
  - [ ] 2.4 Reuse recency: import and call the existing `SuggestionScoringService` recency helper (or extract its `HALF_LIFE_DAYS`/`computeRecencyScore` into a shared `recency` util if a direct import creates an awkward dependency — see Dev Notes "Recency reuse"). Default `staleness_days = 90`.
  - [ ] 2.5 Severity mapping (deterministic table): `missing_email`/`orphan` → `high`; `missing_company_relation`/`stale_interaction`/`incomplete_role` → `medium`; `missing_phone`/`missing_linkedin` → `low`. Document the table in a code comment; 49.5 prioritization depends on it.
  - [ ] 2.6 Non-contact / missing-entity guard returns `[]` (AC11). Sort output by severity high→low (AC8).

- [ ] **Task 3 — Expose on `InsightsService` + facade** (AC: 12)
  - [ ] 3.1 In `src/services/kg/intelligence/InsightsService.ts`, construct a `GapAnalysisService` in the constructor (it already has `db` + `entityService`; add `relationshipService` injection or reuse `searchService`'s relation access — verify what `InsightsService` receives from the facade). Add `async gapAnalysis(entityId, options?)` that delegates and wraps in `safeExecute` with `{ service: this.serviceName, operation: 'gapAnalysis' }`.
  - [ ] 3.2 In `src/services/kg/IntelligenceServiceFacade.ts`, add `async gapAnalysis(entity_id, options?)` delegating to `this.insightsService.gapAnalysis(...)`. Mirror the existing `generateInsights` delegate exactly (same section, same JSDoc style).
  - [ ] 3.3 Do NOT log an audit event here (read-only analysis, no side effect). Audit entries belong to dismiss/snooze in Story 49.4.

- [ ] **Task 4 — Unit tests** (AC: all)
  - [ ] 4.1 `tests/unit/services/kg/intelligence/GapAnalysisService.test.ts` — positive + negative case per gap type: contact with no email → `missing_email`; contact with `properties.emails: ['a@b.com']` → NO `missing_email`; contact with a `has_email` relation but empty `properties.emails` → NO `missing_email` (dual-representation, AC2); titled-no-company → `missing_company_relation`; no-title-no-company → `incomplete_role` (and never both); last observation 120 days ago → `stale_interaction` with "120" in description; last observation 30 days ago → none; zero relations → `orphan`.
  - [ ] 4.2 Deterministic spy test (AC9): inject a mock/spy AI provider (or assert `GapAnalysisService` has no reference to one) and assert zero AI calls across a full evaluation.
  - [ ] 4.3 Recency-reuse test: assert the 90-day boundary matches `SuggestionScoringService` (a 91-day-old interaction is stale, an 89-day-old one is not) so a future threshold drift breaks this test.
  - [ ] 4.4 Perf assertion (AC10): seed a 10K-entity graph (reuse the existing perf-seed helper if one exists — search `tests/` for a 10K seeder before writing a new one) and assert `gapAnalysis` for one contact resolves < 300ms.
  - [ ] 4.5 Facade delegation test: `IntelligenceServiceFacade.gapAnalysis` forwards to `InsightsService.gapAnalysis` and returns its `ServiceResult`.
  - [ ] 4.6 Non-contact returns `[]`; missing entity returns `ServiceResult` success with `[]` (AC11).

## Dev Notes

### Existing code to reuse — do NOT reinvent

- **`InsightsService` already computes gap-like insights** (`analyzePhoneNumbers` → "No phone number on file", `analyzeSocialProfiles` → "without LinkedIn profile", `generateDataCompletenessInsight` → missing required fields, `generateOutdatedInfoInsight` → 365-day staleness). Read `src/services/kg/intelligence/InsightsService.ts` in full before writing rules. **Difference:** those produce free-text `InsightGeneration` heuristics for the enhancement panel; `GapSignal` is a _typed, enumerable_ contract meant to be counted (49.2), rendered as a to-do (49.3), dismissed (49.4), and prioritized (49.5). Do NOT fold gap logic into `generateInsights` — keep the deterministic `GapAnalysisService` separate and headless-safe. You MAY factor a shared field-presence helper if it avoids duplication, but the two outputs stay distinct.
- **Recency reuse (AC6):** `src/services/kg/integrations/SuggestionScoringService.ts` defines `HALF_LIFE_DAYS = 90` and `computeRecencyScore(lastSeenAt)`. This is the canonical deterministic recency signal in the codebase today. `generateOutdatedInfoInsight` uses a _different_ 365-day threshold for a _different_ purpose (entity metadata staleness, not interaction staleness) — do NOT reuse that one for `stale_interaction`. Interaction recency = last observation/meeting timestamp vs. 90-day window.
- **Orphan reconciliation (AC7):** `src/mcp/plugins/maintenance/tools/crmSummary.ts` → `getOrphanCount` is the existing orphan SQL: a `Contact` (is_current=1) whose id is in neither `from_entity_id` nor `to_entity_id` of any `is_current=1` relation. Match this exactly. Story 49.2 extracts a shared definition so the two never drift; 49.1 must be pre-aligned.
- **Required-fields helper:** `InsightsService.getRequiredFieldsForEntity('Contact')` returns `['first_name', 'last_name', 'email']`. Useful context for `incomplete_role`, but note it does not cover company/role — the gap taxonomy is richer than required-fields.

### Dual email/phone representation (critical correctness trap)

Contacts store contact methods in **two** places in this codebase:

1. **Properties arrays** — `properties.emails: string[]`, `properties.phones: string[]` (this is what `crmSummary.getMissingInfoCount` reads via `json_extract(properties, '$.emails')`).
2. **Relations** — `has_email` / `has_phone` relations to `Email`/`Phone` entities (this is what `InsightsService.analyzeEmailAddresses` / `analyzePhoneNumbers` read from the network).

A gap rule that checks only ONE representation will produce false-positive `missing_email` gaps for contacts whose email lives in the other form. **Check both.** This is the single most likely correctness bug in this story — pin it with the AC2 dual-representation test (4.1).

### Naming conventions

- `GapSignal` fields are **snake_case** (`gap_type`, `recommended_action`) because this is the backend/DB-facing contract that flows through IPC; the renderer transforms to camelCase at the boundary in Story 49.3 (per project `naming-conventions` rule and NFR-GA4). This mirrors how `InsightGeneration` uses `entity_id`, `insight_type`.
- File/class names are PascalCase: `GapAnalysisService.ts` matches `InsightsService.ts`, `DuplicationIntelligenceService.ts` in the same `intelligence/` folder.
- License header: `// SPDX-License-Identifier: EUPL-1.2` — every file under `src/services/kg/` carries it.

### Headless-safety (why determinism matters beyond speed)

The MCP `ServiceContainer` (`src/mcp/types.ts`) wires `entityService`, `relationshipService`, `searchService`, `db` — but **no `IntelligenceServiceFacade` and no `AIProviderManager`**. Story 32.8's `gap-analysis` MCP tool will construct `GapAnalysisService` directly from those container services. So `GapAnalysisService`'s constructor MUST depend only on services present in `ServiceContainer` (entity + relationship + db). Do not reach for anything AI-shaped — it would make the service unconstructible in the MCP process. (Story 32.8 itself is Epic 32 scope; this story only guarantees the service is constructible there.)

### Architecture decisions

- **Separate service vs. method on `InsightsService`:** implement the rules in a standalone `GapAnalysisService` (single-responsibility, headless-constructible, independently testable) and have `InsightsService.gapAnalysis` + the facade delegate to it. Rationale: `InsightsService` already carries 15+ methods and a `searchService` dependency (network at depth 2) that the perf bar wants to avoid; a lean rule engine keeps the hot path tight.
- **Return `ServiceResult<GapSignal[]>`** (not raw array) to match every other facade method and the `ServiceResult` discipline (`safeExecute`). Note the known `ServiceResult.data optional after success check` gotcha (MEMORY) — consumers must guard `result.data` even after `result.success`.

### What this story does NOT do

- ❌ No IPC channel, no preload change, no renderer component — that is Story 49.3.
- ❌ No graph-wide rollup / counts — that is Story 49.2.
- ❌ No dismiss/snooze, no observation writes, no reading of prior dismissals — that is Story 49.4.
- ❌ No MCP tool registration — Story 32.8 (Epic 32) consumes this service later.
- ❌ No DB migration, no new npm dependency.

### Project Structure Notes

Files to CREATE:

- `src/services/kg/intelligence/GapAnalysisService.ts`
- `tests/unit/services/kg/intelligence/GapAnalysisService.test.ts`

Files to UPDATE:

- `src/services/kg/IntelligenceService.types.ts` — add `GapType`, `GapSignal`, `GapAnalysisOptions`, and the `gapAnalysis` method on the `IntelligenceService` interface.
- `src/services/kg/intelligence/InsightsService.ts` — construct `GapAnalysisService`, add `gapAnalysis` delegate.
- `src/services/kg/IntelligenceServiceFacade.ts` — add `gapAnalysis` delegate mirroring `generateInsights`.
- `src/services/kg/intelligence/index.ts` — export `GapAnalysisService` if the barrel exports the other specialized services (verify).

NO file moved, renamed, or split.

### References

- Epic file: `_bmad-output/planning-artifacts/epics/epic-49-profile-gap-analysis.md` § "Story 49.1" + "Design Principles" + FR-GA1/GA2/GA3.
- Existing insight heuristics (reuse patterns, keep separate): `src/services/kg/intelligence/InsightsService.ts`.
- Canonical recency signal (AC6): `src/services/kg/integrations/SuggestionScoringService.ts` (`HALF_LIFE_DAYS`, `computeRecencyScore`).
- Orphan definition to reconcile (AC7): `src/mcp/plugins/maintenance/tools/crmSummary.ts` → `getOrphanCount`.
- Facade delegation pattern: `src/services/kg/IntelligenceServiceFacade.ts` → `generateInsights` / `storeInsight`.
- Intelligence value-object precedent: `src/services/kg/IntelligenceService.types.ts` → `InsightGeneration`.
- MCP service container (headless constraint): `src/mcp/types.ts` → `ServiceContainer`.
- Naming: `CLAUDE.md` → "Naming Conventions" (snake_case backend, camelCase frontend) + `docs/04-specification/patterns/naming-conventions.md`.
- MEMORY → "ServiceResult.data optional after success check", "Alias facade types, don't duplicate them".

## Open Questions for Architect (resolve before merging the story PR)

1. **Epic 11 "Neglected" is not yet implemented.** No relationship-strength / "Neglected" service exists in `src/services` today (grep found none). The epic says `stale_interaction` reuses "the same recency signal Epic 11 uses." The pragmatic resolution used here: treat `SuggestionScoringService`'s 90-day recency as the canonical shared signal and have Epic 11 adopt it when it lands. Confirm this is acceptable, or point at the intended Epic 11 helper if it exists elsewhere.
2. **"Latest interaction timestamp" source of truth.** Is interaction recency best read from the newest `observations.observed_at` for the contact, from linked `Meeting` entities' `start_time`, or both? `SuggestionScoringService` takes a `last_seen_at` string from the caller. Confirm which timestamp `checkStaleInteraction` should use so it matches whatever Epic 11 / the "Neglected" UI will show.
3. **`missing_linkedin` severity when no professional signal.** Should a purely personal contact (no company, no title) still get a `missing_linkedin` gap, or is it suppressed to avoid nagging? AC5 emits it unconditionally at `low`; the alternative is to skip it when `incomplete_role` already fired. Pick one.

## Dev Agent Record

### Agent Model Used

(populate when implementing)

### Debug Log References

### Completion Notes List

### File List
