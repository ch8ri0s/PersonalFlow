# Story 48.2: Route Imports Through the Structural Tier First

Status: ready-for-dev

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a user importing contacts,
I want imported contacts to have their obvious relationships wired immediately from the import data,
so that my graph is connected the instant an import finishes, without waiting on AI inference.

**Epic context:** Story 48.1 built `StructuralRelationService` (deterministic, no-LLM, `confidence: 1.0`, `tier: 'structural'`) and the `STRUCTURAL_RELATION_RULES` registry, but nothing calls it yet. Story 48.2 wires every import source into it: LinkedIn, Apple Contacts, CSV (bulk import), and Gmail. Structural wiring runs **before** any inference scheduling so imports finish connected without blocking on AI (NFR-RT1). Where Epic 45's `EntityEventEmitter` fires post-commit, a subscribed handler does the wiring; where it is not available on the import path, import services call `StructuralRelationService` explicitly (documented fallback).

**Audience:** Backend only. Import connectors + one event subscriber. No renderer changes.

**FRs covered:** FR-RT3 (imports route through the structural tier first).
**Depends on:** Story 48.1.

## Acceptance Criteria

1. **AC1 — LinkedIn import wires `works_at` + `has_email` structurally, non-blocking.** Given a LinkedIn import provides a contact with `company`, `job_title`, and `email`, when the import pipeline runs, then `StructuralRelationService` is invoked before any inference step, `works_at` and `has_email` relations exist with `tier: 'structural'` when the import completes, and the import completes without blocking on AI inference (NFR-RT1). `job_title` is stored on the `works_at` relation's properties (role), not as its own relation.

2. **AC2 — Event-driven wiring with explicit fallback.** Given an entity-created event is emitted on `EntityEventEmitter` (Epic 45) for an imported contact, when the structural-wiring handler is subscribed via `EntityServiceFacade.onEntityEvent('created' | 'updated', …)`, then the handler runs post-commit and wires structural relations. And if an import path does not flow through the event bus, that import service calls `StructuralRelationService.wireStructuralRelations(...)` explicitly (documented fallback — no double-wiring).

3. **AC3 — CSV import: company column → `works_at`.** Given a CSV import with a `Company` column mapped to the company field, when the import runs, then each row with a company value produces a `works_at` structural relation, and rows without a company produce no `works_at` relation (left to inference).

4. **AC4 — Apple Contacts / Gmail: emails + phones structural.** Given an Apple Contacts or Gmail import provides emails and phone numbers, when the import runs, then `has_email` and `has_phone` structural relations are created at `confidence: 1.0` with `tier: 'structural'`.

5. **AC5 — Correct `source` provenance per connector.** Each structurally created relation records the originating connector as its `source` (existing `relations.source` column): `'linkedin-import'`, `'apple-contacts'`, `'csv-import'`, `'gmail-import'`. This is the value Story 48.4 renders and Story 48.5 keys backfill on.

6. **AC6 — No duplicates on re-import.** Given a contact is imported twice (re-sync), when structural wiring runs the second time, then no duplicate structural relations are created (relies on Story 48.1 `relationExists` idempotency; verify per connector).

7. **AC7 — Performance: no per-row AI/network latency.** Given a 1,000-row import, when structural wiring runs, then it adds no per-row network or ML call — assert wiring for the batch issues zero AI-provider invocations and uses batched existence checks (NFR-RT1).

8. **AC8 — Build + tests gate.** `npm run typecheck` (0 errors), `npm run lint` (0 warnings), and the new per-connector integration tests pass.

## Tasks / Subtasks

- [ ] **Task 1 — Structural-wiring event subscriber** (AC: 2)
  - [ ] 1.1 Create `src/services/kg/relations/StructuralWiringSubscriber.ts` — subscribes to `EntityServiceFacade.onEntityEvent('created', handler)` and `('updated', handler)`. Handler reads the `EntityEventPayload.entity`, extracts its structured fields (`company`/`email`/`phone`/`linkedin_url` from the entity's `properties`), and calls `StructuralRelationService.wireStructuralRelations({ entityId, fields, source, userId })`.
  - [ ] 1.2 Derive `source` from `EntityEventPayload.metadata` (import services set a `source`/`importSource` on the metadata when they create entities — verify the metadata shape at the emit sites `EntityServiceFacade` lines ~159/~260). If metadata has no source, default to `'manual'`.
  - [ ] 1.3 Handler MUST be isolated and non-throwing (the emitter already isolates handlers, but a thrown handler still logs): wrap in try/catch, one warn on failure, never reject in a way that affects other subscribers (Epic 45 handler-isolation contract).
  - [ ] 1.4 Register the subscriber in the composition root next to the Epic 45 embedding listeners (`src/electron/initialization/intelligence-services.ts` builds the embedding pipeline + listeners — mirror that wiring site).
  - [ ] 1.5 **Guard against double-wiring:** if a connector both emits an entity-created event AND calls `wireStructuralRelations` explicitly, the second call is a no-op via Story 48.1 idempotency — but document which connectors rely on the event vs. the explicit call so there is exactly ONE intended path per connector (see Task 2).

- [ ] **Task 2 — Wire each import source** (AC: 1, 3, 4, 5)
  - [ ] 2.1 **LinkedIn** (`src/plugins/linkedin/`): after a contact is persisted from a captured profile, ensure the structured `company`/`job_title`/`email`/`linkedin_url` fields reach the structural tier (via event metadata `source: 'linkedin-import'` OR explicit call). `job_title` → `works_at` relation `properties.role`.
  - [ ] 2.2 **Apple Contacts** (`src/plugins/apple-contacts/services/`): `AppleContactsCompanyHandler.ts` already wires company; `AppleContactsContactMethodSync.ts` wires emails/phones. Route these through `StructuralRelationService` (or tag their created entities' event metadata `source: 'apple-contacts'`) so the resulting relations carry `tier: 'structural'`. Do NOT create a second parallel relation — if the handler already calls `linkContactToCompany`/`addEmailToContact`, either (a) pass `tier`/`source` through those helper calls, or (b) replace the direct helper call with a `wireStructuralRelations` call. Pick ONE per handler and document it (see Open Questions).
  - [ ] 2.3 **CSV / bulk import** (`src/services/kg/workflows/bulkImport/BulkImportEngine.ts`, handler `src/electron/handlers/migrated/bulkImportHandlers.ts`): after each row's Contact entity is created, call `wireStructuralRelations` (or rely on the event subscriber if bulk-created entities emit `'created'`). Map the CSV `Company` column value into the `company` field the registry expects. Rows without a company value emit no `works_at` (AC3).
  - [ ] 2.4 **Gmail** (`src/plugins/gmail/`): where Gmail import materializes contacts with emails/phones, route to the structural tier with `source: 'gmail-import'`. NOTE: Gmail's header/scan path (Epic 46) is a separate concern — this story only covers the contact-materialization path that produces `has_email`/`has_phone`. Do NOT touch `GmailScanService` / suggestion pipeline.
  - [ ] 2.5 Confirm each connector passes the correct `source` string (AC5) and that `works_at` company resolution reuses the Story 48.1 path (no per-connector company matching).

- [ ] **Task 3 — Structural-before-inference ordering** (AC: 1, 2)
  - [ ] 3.1 In each import pipeline, ensure structural wiring is on the synchronous import-completion path and inference scheduling is deferred/async (Epic 11/45 already schedule inference asynchronously — verify it is NOT awaited before the import reports success).
  - [ ] 3.2 Document the ordering in each connector: entity persisted → structural wiring (sync, post-commit) → import reports complete → inference scheduled (async, later). Inference gating on structural coverage lands in Story 48.3; this story only guarantees ordering.

- [ ] **Task 4 — Integration tests per import source** (AC: 1, 3, 4, 6)
  - [ ] 4.1 `tests/integration/imports/linkedin-structural-wiring.integration.test.ts` — import a profile with company+title+email → assert `works_at` (with `role`) + `has_email`, both `tier: 'structural'`, `source: 'linkedin-import'`; assert inference not on the critical path (import resolves before any inference spy fires).
  - [ ] 4.2 `tests/integration/imports/apple-contacts-structural-wiring.integration.test.ts` — import with emails+phones → `has_email` + `has_phone` structural; company present → `works_at`.
  - [ ] 4.3 `tests/integration/imports/csv-structural-wiring.integration.test.ts` — CSV with `Company` column → `works_at` on rows with a company, none on rows without (AC3); re-import same CSV → no duplicates (AC6).
  - [ ] 4.4 `tests/integration/imports/gmail-structural-wiring.integration.test.ts` — materialized contact with email/phone → structural relations, `source: 'gmail-import'`; assert `GmailScanService` untouched.
  - [ ] 4.5 Follow `personalflow-testing` for import-harness mock setup (SQLite, IPC, plugin context). Reset native modules before unit tests per MEMORY ("reset native modules before unit tests") if the harness touches them.

- [ ] **Task 5 — Performance assertion** (AC: 7)
  - [ ] 5.1 `tests/integration/imports/structural-wiring-performance.integration.test.ts` — import 1,000 rows; assert: zero AI-provider invocations during wiring (spy), existence checks are batched (assert `batchCheckRelationExists` call count is O(rows/​batch), not O(rows)), and total wiring makes no network call. This is a correctness-of-approach assertion, not a wall-clock benchmark (avoid flaky timing gates — MEMORY: "never gate coverage behind zero-wait isVisible() skip"; here, assert call counts, not milliseconds).

- [ ] **Task 6 — Verify** (AC: 8)
  - [ ] 6.1 `npm run typecheck` → 0 errors. `npm run lint` → 0 warnings. Run the new integration suites → green.

## Dev Notes

### Previous Story Intelligence (Story 48.1)

Story 48.1 delivered — build ON these, do not re-create:

- **`StructuralRelationService`** at `src/services/kg/relations/StructuralRelationService.ts` with `wireStructuralRelations({ entityId, fields, source, userId }): Promise<ServiceResult<StructuralWiringResult>>`. It is deterministic, idempotent (batched `relationExists`), no-LLM, sets `confidence: 1.0` + `tier: 'structural'`, and resolves/creates the Company entity internally. **This is the ONLY entry point import connectors should use.** Do NOT call `RelationshipServiceFacade.createRelation` directly from connectors for structural edges — that bypasses tier tagging and idempotency.
- **`STRUCTURAL_RELATION_RULES`** (`src/services/kg/relations/structuralRelationRules.ts`): `company→works_at, email→has_email, phone→has_phone, linkedin_url→has_social_profile`. The `fields` object you pass must use THESE keys — map connector-specific field names (e.g. CSV `Company`, LinkedIn `companyName`) onto them.
- **`RelationTier` type + optional `tier` on `CreateRelationOptions`/`Relation`** in `RelationshipService.types.ts`; `tier` persists into `properties` JSON (no `tier` column) and hydrates on read. So a connector never sets `tier` itself — the service does.
- **Idempotency is already handled** inside the service. Re-import safety (AC6) is a property to _verify per connector_, not re-implement.
- **Zero-AI spy pattern** established in `StructuralRelationService.test.ts` (Task 4.2 of 48.1). Reuse the same spy doubles for the per-connector inference-not-on-critical-path assertions.

Open question carried from 48.1 still relevant: whether `has_social_profile` needs a dedicated value entity — resolve before wiring LinkedIn's `linkedin_url` (Task 2.1).

### Import connector map (verified paths)

- **LinkedIn:** `src/plugins/linkedin/` (Chrome-extension capture → local HTTP server `src/electron/linkedinApiServer.ts` → contact create). Structured fields come from the captured profile payload.
- **Apple Contacts:** `src/plugins/apple-contacts/services/` — `AppleContactsCompanyHandler.ts` (company/works_at), `AppleContactsContactMethodSync.ts` (email/phone), `MacContactsChangeService.ts` (change stream).
- **CSV / bulk import:** `src/services/kg/workflows/bulkImport/BulkImportEngine.ts` (+ `BulkImportValidation.ts`, `BulkImportTypes.ts`), handler `src/electron/handlers/migrated/bulkImportHandlers.ts`, service `src/services/kg/workflows/BulkImportService.ts`.
- **Gmail:** `src/plugins/gmail/` — contact-materialization path only. Header/scan/suggestion path (`GmailScanService`, `ContactSuggestionPipeline`) is OUT OF SCOPE (that is Epic 46's surface).

### Event bus vs. explicit call — decision rule

Epic 45's `EntityEventEmitter` fires `'created'`/`'updated'` post-commit from `EntityServiceFacade` (lines ~159/~260, `void emitAsync`, isolated handlers). Two wiring strategies:

1. **Event-driven (preferred where the connector creates entities through `EntityServiceFacade`):** the `StructuralWiringSubscriber` picks up every created contact automatically; the connector only needs to set `metadata.source` on the create call. This is the least-invasive path and covers CSV/bulk and any connector that goes through the standard entity-create.
2. **Explicit call (fallback for connectors that bypass the standard emit, or that already hand-wire relations):** call `wireStructuralRelations` directly.

**Critical:** do NOT enable both for the same connector, or you get two wiring attempts (the second is a no-op via idempotency, but it is wasteful and confusing). Document one path per connector in the connector's code comment and in the story File List. If Apple's handlers already call `linkContactToCompany`/`addEmailToContact` directly (they do — see grep in 48.1 research), decide per handler whether to (a) route through the subscriber and remove the direct helper call, or (b) keep the direct call and thread `tier`/`source` through it. Prefer (a) for consistency, but (b) is acceptable if removing the direct call risks a regression — flag which you chose.

### Anti-patterns to avoid (MEMORY-derived)

- **`invokeKg` direct call bypasses preload renames** — not relevant here (backend), but the analogue: connectors must not bypass `StructuralRelationService` and hit `createRelation`, or tier/source/idempotency are lost.
- **"Already-resolved contacts skip email resolution"** — mirror the guard: re-imported contacts must still be checked for missing structural relations, not skipped wholesale. Idempotency handles duplicates; do not add a "contact already imported → skip wiring entirely" short-circuit.
- **Performance test must assert call counts, not wall-clock** (avoid flaky timing gates).
- **Reset native modules before unit tests** if the import harness pulls in native SQLite/Apple bridges.

### What this story does NOT do

- ❌ No inference gating or overwrite guard — Story 48.3 (this story only guarantees structural-runs-before-inference-is-scheduled).
- ❌ No provenance observation / audit / UI — Story 48.4.
- ❌ No backfill of pre-existing relations — Story 48.5.
- ❌ No changes to `GmailScanService`, `ContactSuggestionPipeline`, or the Epic 46 header path.
- ❌ No new IPC channels; connectors use their existing channels.

### Project Structure Notes

Files to CREATE:

- `src/services/kg/relations/StructuralWiringSubscriber.ts`
- `tests/integration/imports/linkedin-structural-wiring.integration.test.ts`
- `tests/integration/imports/apple-contacts-structural-wiring.integration.test.ts`
- `tests/integration/imports/csv-structural-wiring.integration.test.ts`
- `tests/integration/imports/gmail-structural-wiring.integration.test.ts`
- `tests/integration/imports/structural-wiring-performance.integration.test.ts`

Files to UPDATE (verify exact wiring points before editing):

- `src/electron/initialization/intelligence-services.ts` — register `StructuralWiringSubscriber`.
- `src/plugins/linkedin/*` — set import `source`/route to structural tier.
- `src/plugins/apple-contacts/services/AppleContactsCompanyHandler.ts`, `AppleContactsContactMethodSync.ts` — route to structural tier (one path per handler).
- `src/services/kg/workflows/bulkImport/BulkImportEngine.ts` (and/or `BulkImportService.ts`) — call `wireStructuralRelations` / set source metadata.
- `src/plugins/gmail/*` — contact-materialization path only.

### References

- Epic file: `_bmad-output/planning-artifacts/epics/epic-48-two-tier-relation-wiring.md` § "Story 48.2"
- Previous story: `_bmad-output/implementation-artifacts/48-1-relation-tier-registry-and-structural-wiring-service.md`
- Structural service entry point: `src/services/kg/relations/StructuralRelationService.ts` (48.1)
- Event bus: `src/services/kg/events/EntityEventEmitter.ts`; `EntityServiceFacade.onEntityEvent` (`src/services/kg/EntityServiceFacade.ts` line 84; emits at ~159/~260)
- Epic 45 listener wiring precedent: `src/electron/initialization/intelligence-services.ts` (embedding pipeline + listeners + backfill, ~line 194–255)
- Connectors: `src/plugins/linkedin/`, `src/plugins/apple-contacts/services/`, `src/plugins/gmail/`, `src/services/kg/workflows/bulkImport/BulkImportEngine.ts`
- Testing skill: `.claude/skills/personalflow-testing`
- CLAUDE.md → "Plugin System" (plugins access core services only via `IPluginContext`), "LinkedIn Chrome Extension"

## Open Questions for Architect (resolve before merging the story PR)

1. **Apple/LinkedIn: subscriber vs. explicit call.** These connectors already create relations directly (`linkContactToCompany`, `addEmailToContact`). Preferred is routing through the event subscriber and removing the direct calls, but that is a larger diff with regression risk. Confirm: route-through-subscriber (cleaner) or thread-tier-through-existing-helpers (safer)? Decide per connector.
2. **Do bulk-created entities emit `'created'`?** If `BulkImportEngine` creates entities through a batch path that bypasses `EntityServiceFacade.emitAsync`, the event subscriber won't fire and CSV MUST use the explicit call. Verify the bulk create path emits events before relying on the subscriber for CSV.
3. **Gmail contact-materialization boundary.** Confirm which Gmail path materializes contacts-with-emails outside the scan/suggestion pipeline. If Gmail contacts are ONLY created via suggestion approval (Epic 46), then `source: 'gmail-import'` wiring belongs at the approval commit, not a separate import path — clarify the intended Gmail entry point.

## Dev Agent Record

### Agent Model Used

(populate when implementing)

### Debug Log References

### Completion Notes List

Ultimate context engine analysis completed - comprehensive developer guide created.

### File List
