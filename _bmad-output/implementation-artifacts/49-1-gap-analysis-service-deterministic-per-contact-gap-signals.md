# Story 49.1: GapAnalysisService — Deterministic Per-Contact Gap Signals

Status: review

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a developer,
I want `InsightsService.gapAnalysis(entityId)` to return a structured list of missing-data signals computed deterministically from the graph,
so that both the Electron UI (Story 49.3/49.5) and the MCP `gap-analysis` tool (Story 32.8) have one trustworthy, fast, on-device source of "what's missing."

**Epic:** 49 — Profile Gap Analysis ("Honest about absence" — surface what the graph does _not_ know).
**FRs covered:** FR-GA1, FR-GA2, FR-GA3 · **NFRs:** NFR-GA1 (<300ms), NFR-GA3 (additive), NFR-GA4 (snake_case), NFR-GA5 (on-device).
**Depends on:** None (reads existing entities/relations via the Intelligence facade's injected services).
**Scope:** Backend only. NO IPC channel, NO React UI, NO i18n — those are Stories 49.3/49.5. Do not build them here.

## Acceptance Criteria

1. **missing_email** — Given a contact with no email relation AND no email field, when `gapAnalysis(contact_id)` is called, then the result includes a `GapSignal` with `gap_type: 'missing_email'`, a `severity`, a human-readable `description`, and a `recommended_action`.

2. **missing_company_relation / incomplete_role** — Given a contact with a job title but no company link (`works_at` relation and no `company` property), a `missing_company_relation` gap is returned. Given a contact with neither company nor role, an `incomplete_role` gap is returned instead.

3. **stale_interaction** — Given a contact whose most recent interaction (Meeting/Call/Note per the canonical recency definition) is older than the staleness window (default 90 days), a `stale_interaction` gap is returned with the days-since value in the `description`. This reuses the SAME recency definition used elsewhere (see Dev Notes §4) — no divergent threshold or query.

4. **orphan** — Given a contact with zero relations of any kind, an `orphan` gap is returned.

5. **Full taxonomy + shape** — The service can emit any of: `missing_email`, `missing_phone`, `missing_company_relation`, `missing_linkedin`, `stale_interaction`, `orphan`, `incomplete_role`. Each `GapSignal` payload uses **snake_case** fields (`gap_type`, `recommended_action`) per NFR-GA4.

6. **Determinism (no AI)** — No LLM/AI provider is invoked during `gapAnalysis` (verified by a test spy / by the absence of any AI dependency on the code path). Computation is pure graph state: field presence, relation presence, timestamps.

7. **Correctness of presence checks** — A gap is emitted ONLY when the data is genuinely absent across BOTH storage locations (entity `properties` AND graph relations). See the decision table in Dev Notes §3. A contact whose email lives in `properties.emails[]` (but has no `has_email` relation) must NOT yield `missing_email`, and vice-versa.

8. **Performance & contract** — `gapAnalysis(entityId)` returns `ServiceResult<GapSignal[]>` and completes in under 300ms for a contact in a seeded 10K-entity graph (NFR-GA1). It is exposed on `InsightsService` and surfaced unchanged through `IntelligenceServiceFacade`.

## Tasks / Subtasks

- [x] **Task 1: Define the `GapSignal` type + `gap_type` enum** (AC: 1, 5, 6)
  - [x] 1.1 In `src/services/kg/IntelligenceService.types.ts`, add `export type GapType = 'missing_email' | 'missing_phone' | 'missing_company_relation' | 'missing_linkedin' | 'stale_interaction' | 'orphan' | 'incomplete_role';`
  - [x] 1.2 Add `export interface GapSignal { gap_type: GapType; severity: 'high' | 'medium' | 'low'; description: string; recommended_action: string; confidence: number; }` (snake_case per NFR-GA4; mirror the existing `InsightGeneration` style in the same file).
  - [x] 1.3 Add `gapAnalysis(entityId: string): Promise<ServiceResult<GapSignal[]>>;` to the `IntelligenceService` interface (the public-method contract block at the bottom of the same file).
- [x] **Task 2: Implement deterministic `gapAnalysis` on `InsightsService`** (AC: 1–7)
  - [x] 2.1 Add `async gapAnalysis(entity_id: string): Promise<ServiceResult<GapSignal[]>>` to `src/services/kg/intelligence/InsightsService.ts`, wrapped in `safeExecute({ service: this.serviceName, operation: 'gapAnalysis' })` like `generateInsights`.
  - [x] 2.2 Load the entity via `this.entityService.getEntity(entity_id)`; if absent, return `[]`. Guard to Contacts via `isContact(entity)` (import from `../entityType`) — non-contacts return `[]` for now (taxonomy is contact-centric).
  - [x] 2.3 Fetch direct relations + connected entities once via `this.searchService.getEntityNetwork(entity_id, 1)` (depth 1 — cheaper than the depth-2 call `generateInsights` uses, sufficient for all gap types). Parse `entity.properties` (it may be a JSON string — see §3).
  - [x] 2.4 Implement one deterministic rule per gap type using the decision table in §3. Each rule pushes a `GapSignal` with `confidence: 1.0` (deterministic) and a sensible default `severity` (§3 table).
  - [x] 2.5 Implement `stale_interaction` by reusing the canonical recency definition (§4): MAX(`created_at`) over connected entities reached by `participated_in`/`has_note` relations whose type is `Meeting`/`Call`/`Note`; compare against `STALE_INTERACTION_WINDOW_DAYS` (default 90) defined as a single exported constant.
- [x] **Task 3: Surface via the facade** (AC: 8)
  - [x] 3.1 Add a `gapAnalysis(entity_id)` delegate to `src/services/kg/IntelligenceServiceFacade.ts` that calls `this.insightsService.gapAnalysis(entity_id)` (mirror the `generateInsights` delegate). No signature changes to the constructor required.
- [x] **Task 4: Reuse the recency definition (no duplicate threshold)** (AC: 3)
  - [x] 4.1 Confirm the relation/entity predicate matches `EntityCacheService.recalculateActivityFields` (`src/services/kg/cache/EntityCacheService.ts` ~L217–248). Do not invent a different relation set. Document the single source in a code comment.
- [x] **Task 5: Tests** (AC: 1–8)
  - [x] 5.1 In `tests/unit/services/kg/intelligence/InsightsService.test.ts`, add a `describe('gapAnalysis')` block. Reuse the existing `mockEntityService` / `mockSearchService` / `createMockDatabase()` setup.
  - [x] 5.2 One positive + one negative test per gap type (negative = data present in EITHER properties OR relations ⇒ no gap; see AC7).
  - [x] 5.3 Determinism: assert `gapAnalysis` works with no AI provider present and that no AI/LLM method is called (InsightsService has no AI dependency — assert via the absence of any such mock and a spy on `searchService`/`entityService` only).
  - [x] 5.4 Perf assertion: seed/mocked ~10K-entity scenario; assert a single `gapAnalysis` call resolves in <300ms (unit-level timing guard over a large mocked network).
  - [x] 5.5 Ran `tsc --project tsconfig.main.json` (passes) and the affected unit tests (31/31 pass). ⚠️ Full `eslint .` and `typecheck:renderer` could NOT be executed in this container — pre-existing environment drift (`eslint-plugin-react@7.37.5` crashes under `eslint@10.5.0`; `tsconfig.renderer.json` `baseUrl` deprecation under `typescript@6.0.3`), both reproduce on files this story never touched. See Completion Notes.

## Dev Notes

> **The dev agent will have ONLY this file.** Everything needed to implement 49.1 correctly is below. Read §3 and §4 carefully — they are where this story goes wrong if skimmed.

### 1. Architecture compliance (non-negotiable)

- **KG-first, service-facade pattern.** `gapAnalysis` lives on the specialized `InsightsService` and is surfaced through `IntelligenceServiceFacade` (the only thing callers/handlers import). Follow the existing `generateInsights` shape exactly. [Source: CLAUDE.md#Service Layer; src/services/kg/IntelligenceServiceFacade.ts]
- **`ServiceResult<T>` envelope.** Return `Promise<ServiceResult<GapSignal[]>>` via `safeExecute(...)` — never throw across the service boundary. [Source: src/services/kg/intelligence/InsightsService.ts:44-84]
- **snake_case backend.** All `GapSignal` fields are snake_case (`gap_type`, `recommended_action`). The camelCase transform happens later at the IPC boundary in Story 49.3 — NOT here. [Source: CLAUDE.md#Naming Conventions; NFR-GA4]
- **Additive only (NFR-GA3).** New type + new method + new facade delegate. Do NOT change existing signatures, the facade constructor, or `generateInsights`. Zero breaking changes.
- **Local-first / privacy (NFR-GA5).** Deterministic graph reads only. No network, no AI provider, no cloud. This is the whole point of the epic ("honest uncertainty over hallucination").

### 2. Where the code goes (exact files)

| File | Change |
| --- | --- |
| `src/services/kg/IntelligenceService.types.ts` | ADD `GapType`, `GapSignal`, and `gapAnalysis(...)` to the `IntelligenceService` interface. Models after existing `InsightGeneration` (L72-80). |
| `src/services/kg/intelligence/InsightsService.ts` | ADD `gapAnalysis(entity_id)` + private per-gap rule helpers + the `STALE_INTERACTION_WINDOW_DAYS` constant. Reuse `isContact`/`isMeeting`/`isNote` from `../entityType`. |
| `src/services/kg/IntelligenceServiceFacade.ts` | ADD a one-line delegate next to `generateInsights` (L365-369). |
| `tests/unit/services/kg/intelligence/InsightsService.test.ts` | ADD `gapAnalysis` describe block (existing mocks already fit). |

`InsightsService` is constructed as `new InsightsService(db, entityService, searchService)` — so inside `gapAnalysis` you have `this.entityService` (`.getEntity`, `.queryEntities`), `this.searchService` (`.getEntityNetwork`), `this.db` (`IDatabaseAccess`), and `this.observationRepo`. **You do not need to inject `relationshipService`** — `getEntityNetwork(id, 1)` already returns `{ relations, connected_entities }`. If (and only if) you find you need a targeted relation count, `RelationshipServiceFacade.getRelationshipStats(entityId)` exists, but injecting it is a facade-constructor change (heavier; avoid unless necessary). [Source: src/services/kg/IntelligenceServiceFacade.ts:137-142; src/services/kg/RelationshipServiceFacade.ts:208,274,384]

### 3. ⚠️ CRITICAL: presence lives in TWO places — check BOTH (AC7)

This is the #1 way this story produces false positives. A contact's email/phone/company/LinkedIn can be stored as **entity `properties`** OR as **graph relations** (or both). The existing transformer proves this dual model. A gap is real ONLY if absent in BOTH. [Source: src/services/transformers/entityToContact.ts:103-163; src/mcp/plugins/maintenance/tools/crmSummary.ts:47-65]

> `entity.properties` may arrive as a JSON **string** (EntityService returns it serialized) — parse defensively before reading, exactly like the transformer does. [Source: src/services/transformers/entityToContact.ts:90-101]

Decision table (relation types from `RelationType`; property keys from the transformer):

| `gap_type` | Emit when ALL are true | Default severity |
| --- | --- | --- |
| `missing_email` | no `has_email` relation (→ `Email` entity) AND no `properties.emails[]` (non-empty) AND no `properties.email` | high |
| `missing_phone` | no `has_phone` relation (→ `Phone` entity) AND no `properties.phones[]` (non-empty) AND no `properties.phone` | low |
| `missing_company_relation` | HAS a role (`properties.job_title`/`current_position`/`title`) AND no `works_at` relation AND no `properties.company`/`company_id` | medium |
| `incomplete_role` | no role AND no company (neither relation nor property) | medium |
| `missing_linkedin` | no `has_social_profile` relation AND no `properties.linkedin`/`linkedin_url` | low |
| `stale_interaction` | most-recent interaction older than window (see §4); also emit if there has never been one | medium |
| `orphan` | `network.relations.length === 0` (zero relations of any kind) | high |

Notes:
- `missing_company_relation` vs `incomplete_role` are mutually exclusive — branch on "has a role?". Don't emit both.
- Relation predicates: inspect `network.relations` (each has `relation_type`, `from_entity_id`, `to_entity_id`). For `has_email`/`has_phone`/`has_social_profile`/`works_at`, the contact is `from_entity_id`. [Source: src/services/kg/RelationshipService.types.ts:12-39,41-62]
- Severity values above are sensible defaults that feed Story 49.5 prioritization; keep them consistent and centralized so 49.5 can rely on them.
- `confidence` is `1.0` for every deterministic signal (we KNOW the field/relation is absent). The field exists to keep `GapSignal` shape-compatible with downstream consumers and the existing `InsightGeneration` convention.

### 4. ⚠️ CRITICAL: reuse the canonical recency definition for `stale_interaction` (AC3)

Epic 11's "Neglected" indicator is **not yet implemented** (Epic 11 is `backlog`). The canonical "last interaction" recency that already exists is in the contact-list cache builder — reuse THAT definition, do not invent a new one (Task 1.4 / "no divergent definition"):

```
last_interaction = MAX(e.created_at)
  over entities e reached from the contact via relations r
  where r.relation_type IN ('participated_in','has_note')
    AND e.type IN ('Meeting','Call','Note')
    AND r.is_current = 1 AND e.is_current = 1
```
[Source: src/services/kg/cache/EntityCacheService.ts ~L217-248 `recalculateActivityFields`]

Implementation: derive `last_interaction` from the depth-1 `getEntityNetwork` result by taking `MAX(created_at)` over `connected_entities` reached by `participated_in`/`has_note` relations whose type is `Meeting`/`Call`/`Note` (use `isMeeting`/`isNote` guards; `Call` has no guard in `entityType.ts` — match the string `'Call'`). Define ONE exported constant `STALE_INTERACTION_WINDOW_DAYS = 90`; compute `days_since = floor((Date.now() - lastInteraction) / 86_400_000)` (mirror the existing day-diff math at `InsightsService.ts:385-388`). Put the days-since number in the `description` (AC3). There is **no pre-existing staleness constant** — yours is the first; export it so 49.2/49.5 and any future Epic 11 work reuse it.

### 5. Reuse existing primitives — do NOT reinvent (anti-disaster)

- `InsightsService.generateInsights` already fetches the network and inspects `has_email`/`works_at`/`has_phone`/`has_social_profile` relations and computes a day-diff. Mirror its structure; `gapAnalysis` is the **structured, deterministic** sibling of `generateInsights` (which emits free-form `InsightGeneration[]`). Do not duplicate the network-fetch plumbing — follow the same call. [Source: src/services/kg/intelligence/InsightsService.ts:89-267,378-404]
- `orphan` and "missing info" already have definitions in the MCP `crm-summary` tool (Story 32.4): orphan = Contact in no relation; missing-info = Contact missing BOTH email and phone. Story 49.2 (the graph-wide rollup) must reconcile counts with these — so keep your per-contact `orphan`/`missing_email`+`missing_phone` logic **consistent** with `getOrphanCount`/`getMissingInfoCount` to avoid a divergent second definition. [Source: src/mcp/plugins/maintenance/tools/crmSummary.ts:26-65]
- Type guards: `isContact`, `isMeeting`, `isNote` from `src/services/kg/entityType.ts` — use them instead of `entity.type === '...'` literals.

### 6. Downstream contract (do not break the consumers you're building for)

This method is the **single source of truth** for two future consumers. Keep the shape exactly as specified:
- **MCP Story 32.8 `gap-analysis` tool** delegates to `InsightsService.gapAnalysis(contact_id)` and returns gaps with `gap_type`, `severity`, `description`, `recommended_action` (snake_case). It also expects graceful behavior when the service isn't constructed headlessly — your method must not assume Electron-only globals. [Source: _bmad-output/planning-artifacts/epics/epic-32-mcp-server.md L426-466]
- **Story 49.2** adds `gapRollup()` (graph-wide). **Story 49.3** adds the IPC channel (`kg:intelligence:gap-analysis`) + camelCase transform + React panel. **Story 49.5** aggregates/prioritizes by severity. Design `GapSignal` so these slot in without reshaping it. [Source: _bmad-output/planning-artifacts/epics/epic-49-profile-gap-analysis.md]
- **i18n boundary (avoid the trap).** The main process has no `useTranslation` — do NOT attempt to localize here. Generate `description`/`recommended_action` as plain English: that is exactly what the MCP tool (32.8) serves to AI agents, and it doubles as a fallback. The **stable `gap_type` enum is the localization key** — Story 49.3 maps `gap_type` → i18n key (`en.json`/`fr.json`) to render localized text, and for `stale_interaction` reads the days-since number from the English `description`. So: keep `gap_type` values stable and exact (downstream keys off them), and keep the English strings clear. Do not add a `params` field or i18n keys to `GapSignal` in this story (stay within the epic's 5 fields; additive expansion is a later option if 49.3 needs it).

### 7. Testing standards

- Framework: **Vitest**. Unit tests under `tests/unit/services/kg/intelligence/`. Existing `InsightsService.test.ts` shows the canonical setup: `createMockDatabase()` from `tests/helpers/mockDatabase`, plus `mockEntityService.getEntity` and `mockSearchService.getEntityNetwork` (returns `{ entity, relations, connected_entities }`). [Source: tests/unit/services/kg/intelligence/InsightsService.test.ts:1-59]
- Test the network mock at **depth 1**: assert `getEntityNetwork` is called with `(entity_id, 1)`.
- AC7 negative cases are the high-value tests: e.g. a contact with `properties.emails: [{address}]` but NO `has_email` relation ⇒ assert NO `missing_email`. And a contact with a `has_email` relation but no `properties.email` ⇒ also NO `missing_email`.
- Determinism (AC6): there is no AI provider on this code path; assert the result is produced without one and that only `entityService`/`searchService` spies are touched.
- Perf (AC8): for a true 10K-graph timing assertion prefer an integration test (`tests/integration/kg/`) with a seeded DB; a unit timing guard over a large mocked `connected_entities` array is an acceptable fast proxy. Keep `getEntityNetwork` at depth 1 to stay within budget.

### Project Structure Notes

- New symbols only; no file moves, no migrations, no new dependencies. Aligns with the 7-service-facade + repository architecture. [Source: CLAUDE.md#Architecture]
- ESLint: facade constructor already carries `// eslint-disable-next-line max-params`; you are not adding params, so no new lint exceptions are needed. Keep any helper with >4 params on an options object (max-params rule). [Source: CLAUDE.md#Options Object Pattern]
- `'Call'` is a valid runtime entity type used by the recency SQL even though it is absent from `ENTITY_KINDS` in `entityType.ts` — handle it by string match; do not "fix" `entityType.ts` in this story (out of scope).

### Git Intelligence

- You are on branch `claude/zen-mccarthy-v2qr7b`. Epic 49 was authored in commit `4e01a98` ("docs(epics): add gbrain-derived epics 48/49 and extend Epic 32") — there is no prior 49.x implementation; this is the first story of the epic. No prior story learnings to inherit within Epic 49.
- Closest analogous implemented work to model your code/tests on: `InsightsService` (this same file), the MCP `crm-summary` tool (Story 32.4), and the `EntityCacheService` recency builder. All three are cited above.

### References

- [Source: _bmad-output/planning-artifacts/epics/epic-49-profile-gap-analysis.md#Story 49.1] — story definition, ACs, FR/NFR map, design principles.
- [Source: _bmad-output/planning-artifacts/epics/epic-32-mcp-server.md#Story 32.8] — downstream `gap-analysis` tool contract (single source of truth).
- [Source: src/services/kg/IntelligenceService.types.ts:72-139] — `InsightGeneration` shape + `IntelligenceService` interface to extend.
- [Source: src/services/kg/intelligence/InsightsService.ts] — host service; `generateInsights` (L44-84), gap-like analyzers (L89-404), day-diff math (L385-388), `safeExecute`/`ServiceResult` usage.
- [Source: src/services/kg/IntelligenceServiceFacade.ts:137-142,365-388] — construction + delegate pattern.
- [Source: src/services/kg/cache/EntityCacheService.ts] — canonical `last_interaction` recency definition (~L217-248).
- [Source: src/mcp/plugins/maintenance/tools/crmSummary.ts:26-65] — orphan / missing-info definitions to reconcile with.
- [Source: src/services/transformers/entityToContact.ts:90-222] — proof of dual storage (properties vs related entities) for email/phone/linkedin/title/company.
- [Source: src/services/kg/RelationshipService.types.ts:12-62] — `RelationType` union + `Relation` shape.
- [Source: src/services/kg/entityType.ts] — `isContact`/`isMeeting`/`isNote` guards; `ENTITY_KINDS`.
- [Source: tests/unit/services/kg/intelligence/InsightsService.test.ts] — unit-test setup/mocks to extend.
- [Source: CLAUDE.md] — naming conventions, service architecture, soft-delete, options-object/max-params, verify-before-done.

## Dev Agent Record

### Agent Model Used

Claude Code (Anthropic) — BMad `dev-story` workflow.

### Debug Log References

- `node_modules/.bin/vitest run tests/unit/services/kg/intelligence/InsightsService.test.ts` → **31 passed** (6 pre-existing + 25 new), 65ms.
- `npm run typecheck:main` (`tsc --project tsconfig.main.json --noEmit`) → **pass** (0 errors).
- `tsc --project tsconfig.main.json --noEmit --noUnusedLocals --noUnusedParameters` (lint proxy) → my files clean; only pre-existing `IntelligenceServiceFacade` constructor params (L77–85) flagged, unrelated to this story.

### Completion Notes List

Implemented `InsightsService.gapAnalysis(entity_id)` — a deterministic, AI-free per-contact gap detector — plus the `GapType`/`GapSignal` types, the `STALE_INTERACTION_WINDOW_DAYS` constant, and the `IntelligenceServiceFacade` delegate. All 8 ACs satisfied:

- **Dual-storage correctness (AC7):** each presence check (email/phone/linkedin/company) inspects BOTH entity `properties` (incl. JSON-string parse) AND graph relations; a gap is emitted only when absent in both. Verified by negative tests for properties-only and relation-only cases.
- **Canonical recency (AC3, Task 4):** `stale_interaction` reuses the exact predicate from `EntityCacheService.recalculateActivityFields` (relations `participated_in`/`has_note` → entities `Meeting`/`Call`/`Note`, `MAX(created_at)`), documented in a code comment; `STALE_INTERACTION_WINDOW_DAYS = 90` exported as the single source for 49.2/49.5. A test confirms non-interaction relations (e.g. `invited_to`) do not count.
- **Determinism (AC6):** `InsightsService` has no AI dependency on its constructor; `gapAnalysis` touches only `entityService`/`searchService`. `confidence` is `1.0` on every signal.
- **Performance (AC8):** depth-1 `getEntityNetwork`; a ~10K-entity mocked-network test asserts <300ms.
- **Mutual exclusivity:** `missing_company_relation` vs `incomplete_role` branch on "has a role?"; neither emits when a company is present.
- **Additive (NFR-GA3):** new type + method + delegate only; no existing signatures changed; nothing `implements IntelligenceService`, so extending the interface is safe.

⚠️ **Environment caveat (not a code issue):** the container had no `node_modules`; `npm ci` failed on stale-lockfile drift, so `npm install` resolved newer in-range majors. Consequently two project-wide commands could not be run to completion, both reproducible on files this story never touched:
1. `eslint .` crashes at plugin load — `eslint-plugin-react@7.37.5` calls `context.getFilename()` (removed in `eslint@10.5.0`); confirmed by crashing identically on the untouched `src/services/kg/entityType.ts`.
2. `typecheck:renderer` errors on `tsconfig.renderer.json` `baseUrl` deprecation under `typescript@6.0.3` (no renderer/tsconfig files changed by this story).

Mitigation used: `typecheck:main` (all story code) passes; a `tsc --noUnusedLocals` proxy confirms no unused vars/params in the changed files; full unit suite for the touched service passes 31/31. `package-lock.json` was restored to HEAD (no dependency churn committed). A reviewer on the CI-pinned toolchain should run `npm run lint` / `npm run typecheck` to confirm green.

### File List

- `src/services/kg/IntelligenceService.types.ts` (modified) — `GapType`, `GapSignal`, `gapAnalysis` on the `IntelligenceService` interface.
- `src/services/kg/intelligence/InsightsService.ts` (modified) — `STALE_INTERACTION_WINDOW_DAYS` + `MS_PER_DAY` constants, `gapAnalysis()` and private rule/recency helpers, `isNote` import.
- `src/services/kg/IntelligenceServiceFacade.ts` (modified) — `gapAnalysis` delegate + `GapSignal` type import.
- `tests/unit/services/kg/intelligence/InsightsService.test.ts` (modified) — `gapAnalysis (Epic 49)` describe block (25 tests).
- `_bmad-output/implementation-artifacts/sprint-status.yaml` (modified) — 49-1 status tracking.
- `_bmad-output/implementation-artifacts/49-1-gap-analysis-service-deterministic-per-contact-gap-signals.md` (modified) — task checkboxes, Dev Agent Record, status.

### Change Log

- 2026-06-15 — Implemented Story 49.1 (deterministic per-contact gap analysis). Added `GapType`/`GapSignal`, `InsightsService.gapAnalysis()` + facade delegate, `STALE_INTERACTION_WINDOW_DAYS`, and 25 unit tests. Status → review.
