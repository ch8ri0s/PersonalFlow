---
epicNumber: 48
title: 'Two-Tier Relation Wiring (Structural vs Inference)'
status: 'draft'
dependencies:
  - 1 # Core Contact & Company Management — entities/relations CRUD the structural tier writes to
  - 11 # Relationship Intelligence — the inference tier (RelationshipInferenceService, confidence_threshold 0.6)
relatedEpics:
  - 9 # Mac Contacts Sync — import source routed through the structural tier
  - 10 # CSV Import/Export — import source routed through the structural tier
  - 12 # LinkedIn Enrichment — import source routed through the structural tier
  - 40 # Universal Audit Log — tier/source provenance aligns with the audit log
  - 45 # Semantic Embedding Substrate — EntityEventEmitter is the trigger for structural wiring on entity create/update
sourceFile: 'authored 2026-06-14 from gbrain company-brain analysis (self-wiring graph without LLM calls)'
authoredAt: '2026-06-14'
---

## Epic 48: Two-Tier Relation Wiring (Structural vs Inference)

Relation creation is split into two explicit tiers. The **structural tier** wires typed relations deterministically from structured source fields — no LLM, confidence `1.0`, instant — so a LinkedIn or CSV import that already _knows_ `works_at` never pays for inference. The **inference tier** (`RelationshipInferenceService`, confidence threshold `0.6`) runs only for relations that structural signals cannot establish, and never overwrites a structural relation. Every relation records which tier produced it and from what source, making provenance auditable.

This is the gbrain "self-wiring knowledge graph that extracts entity references and creates typed edges without LLM calls" lesson applied to PersonalFLOW: spend AI budget only on genuinely ambiguous edges, and make imports faster and cheaper.

**FRs covered:** FR-RT1 through FR-RT7 (defined inline below)
**NFRs covered:** NFR-RT1 (structural wiring adds no network/ML latency to import), NFR-RT2 (additive — no breaking change to `RelationshipServiceFacade` public API), NFR-RT3 (snake_case backend / camelCase frontend on the tier/provenance payload), NFR-RT4 (provenance recorded as immutable observations), NFR-RT5 (graceful degradation — structural relations are created even when the inference provider is unavailable)
**Hard dependencies:** Epic 1 (entities/relations substrate), Epic 11 (inference tier)
**Related epics:** Epic 45 (EntityEventEmitter trigger), Epic 40 (audit log), Epics 9/10/12 (import sources)

### FR Coverage Map (Epic 48)

```
FR-RT1: Story 48.1 — Structural wiring rules create typed relations deterministically from source fields (no LLM, confidence 1.0)
FR-RT2: Story 48.1 — Relation-tier registry maps source-field patterns → relation types
FR-RT3: Story 48.2 — Imports (LinkedIn, Apple Contacts, CSV, Gmail) route through the structural tier first
FR-RT4: Story 48.3 — Inference tier runs only for relations not already established structurally
FR-RT5: Story 48.3 — Inference never overwrites or downgrades a structural relation
FR-RT6: Story 48.4 — Each relation records its tier (structural | inferred) and source as immutable provenance
FR-RT7: Story 48.5 — Backfill tags existing relations with a tier and exposes a structural-vs-inferred breakdown
```

### Design Principles

1. **Deterministic first, AI last.** If a relation can be derived from structured data, it is — with full confidence and zero inference cost. Inference is the fallback for ambiguity, not the default path.
2. **Structural is authoritative.** A `1.0`-confidence structural relation is never overwritten, downgraded, or duplicated by the inference tier. Inference fills gaps; it does not relitigate facts.
3. **Provenance is mandatory.** Every relation knows its tier and its source. "Where did this edge come from?" is always answerable from the graph.
4. **Additive, event-driven.** Structural wiring subscribes to entity lifecycle events (Epic 45 `EntityEventEmitter`) where available, falling back to explicit calls from import services. No existing facade signature changes.
5. **Graceful under failure.** If the AI provider is down, imports still produce a fully wired structural graph; only inferred edges are deferred.

---

### Story 48.1: Relation-Tier Registry & Structural Wiring Service

As a developer maintaining the Knowledge Graph,
I want a deterministic service that creates typed relations from structured source fields without any LLM call,
So that certain relationships are wired instantly at full confidence and the AI budget is reserved for genuinely ambiguous edges.

**FRs covered:** FR-RT1, FR-RT2
**Depends on:** None (uses existing `RelationshipServiceFacade` + relation type enum in `RelationshipService.types.ts`)

**Acceptance Criteria:**

**Given** a contact entity is created with a populated `company` field and `email` field
**When** the `StructuralRelationService` processes it
**Then** a `works_at` relation is created between the contact and the company entity (the company entity is created or matched first)
**And** a `has_email` relation is created for the email
**And** each relation is persisted with `confidence: 1.0` and `tier: 'structural'`
**And** no call is made to `RelationshipInferenceService` or any AI provider (verified by a spy asserting zero AI invocations)

**Given** a relation-tier registry mapping source-field patterns to relation types
**When** the service evaluates a structured payload
**Then** it produces relations only for fields with an unambiguous mapping (e.g., `company → works_at`, `email → has_email`, `phone → has_phone`, `linkedin_url → has_social_profile`)
**And** fields with no deterministic mapping are left for the inference tier (no structural relation emitted)

**Given** the target company entity for a `works_at` relation does not yet exist
**When** structural wiring runs
**Then** the company entity is created (or matched to an existing one by normalized name) before the relation is created
**And** the relation references the resolved company entity id

**Given** a structural relation already exists between the two entities with the same type
**When** structural wiring runs again (e.g., re-import)
**Then** the existing relation is reused (idempotent) — no duplicate relation is created

**Given** `npm run typecheck` and `npm run lint` are run after this story
**When** the build completes
**Then** both pass with zero errors and zero warnings
**And** the new `tier` field follows snake_case in the backend payload (NFR-RT3)

**Tasks:**

- [ ] 1.1: Define the relation-tier registry — `src/services/kg/relations/structuralRelationRules.ts` mapping source-field keys → `RelationType` (reuse the enum from `RelationshipService.types.ts`)
- [ ] 1.2: Create `StructuralRelationService` — deterministic wiring (company resolution, idempotent create) calling `RelationshipServiceFacade`; record `tier: 'structural'`, `confidence: 1.0`
- [ ] 1.3: Add `tier` to the relation payload/transformer (snake_case `tier` backend / camelCase `tier` frontend) without breaking existing relation consumers (NFR-RT2)
- [ ] 1.4: Unit tests — assert relations created, confidence/tier values, idempotency, and zero AI-provider invocations (spy)
- [ ] 1.5: Integration test — create contact with company+email → assert `works_at` + `has_email` structural relations exist with `tier: 'structural'`

---

### Story 48.2: Route Imports Through the Structural Tier First

As a user importing contacts,
I want imported contacts to have their obvious relationships wired immediately from the import data,
So that my graph is connected the instant an import finishes, without waiting on AI inference.

**FRs covered:** FR-RT3
**Depends on:** Story 48.1

**Acceptance Criteria:**

**Given** a LinkedIn import provides a contact with `company`, `job_title`, and `email`
**When** the import pipeline runs
**Then** `StructuralRelationService` is invoked before any inference step
**And** `works_at` and `has_email` relations exist with `tier: 'structural'` when the import completes
**And** the import completes without blocking on AI inference (NFR-RT1)

**Given** an entity-created event is emitted on the `EntityEventEmitter` (Epic 45) for an imported contact
**When** the structural-wiring handler is subscribed
**Then** the handler runs post-commit and wires structural relations
**And** if Epic 45's event bus is not present, import services call `StructuralRelationService` explicitly (documented fallback)

**Given** a CSV import with a `Company` column mapped to the company field
**When** the import runs
**Then** each row with a company value produces a `works_at` structural relation
**And** rows without a company produce no `works_at` relation (left to inference)

**Given** an Apple Contacts / Gmail import provides emails and phone numbers
**When** the import runs
**Then** `has_email` and `has_phone` structural relations are created at confidence `1.0`

**Tasks:**

- [ ] 2.1: Subscribe a structural-wiring handler to `EntityEventEmitter` `'created'`/`'updated'` events (Epic 45); add explicit-call fallback in import services
- [ ] 2.2: Wire LinkedIn, Apple Contacts, CSV (`bulkImportHandlers`), and Gmail import paths to the structural tier
- [ ] 2.3: Ensure structural wiring runs before inference scheduling in each import pipeline
- [ ] 2.4: Integration tests per import source — assert structural relations present and AI inference not on the import critical path
- [ ] 2.5: Performance assertion — structural wiring of a 1,000-row import adds no per-row network/ML latency (NFR-RT1)

---

### Story 48.3: Gate the Inference Tier on Structural Coverage

As a developer,
I want the inference tier to run only for relations the structural tier could not establish, and never to overwrite a structural relation,
So that the AI infers only what is genuinely ambiguous and authoritative facts are protected.

**FRs covered:** FR-RT4, FR-RT5
**Depends on:** Stories 48.1, 48.2

**Acceptance Criteria:**

**Given** a contact already has a `works_at` structural relation to Acme
**When** `RelationshipInferenceService` runs over that contact
**Then** it does not emit or apply an inferred `works_at` relation for Acme
**And** the existing structural relation is unchanged (confidence stays `1.0`, tier stays `'structural'`)

**Given** a contact has structured email/company data but an ambiguous reporting line
**When** the inference tier runs
**Then** it may infer `reports_to` / `manages` (relations with no deterministic source mapping)
**And** inferred relations are persisted with `tier: 'inferred'` and the model-provided `confidence`
**And** only relations meeting the existing `confidence_threshold` (0.6) are persisted (unchanged from Epic 11)

**Given** the inference tier proposes a relation type that already exists structurally between the same two entities
**When** the persistence step runs
**Then** the structural relation wins — the inferred one is discarded (logged, not applied)

**Given** the AI provider is unavailable when an import runs
**When** the inference tier is scheduled
**Then** structural relations are already persisted and the import is considered successful
**And** inference is deferred/skipped with a single warn log — no error surfaced to the user (NFR-RT5)

**Tasks:**

- [ ] 3.1: Add a "structural coverage" check the inference tier consults before proposing/persisting a relation
- [ ] 3.2: Add a guard in the relation-persistence path: an inferred relation never overwrites/downgrades a structural relation of the same `(from, to, type)`
- [ ] 3.3: Ensure inference scheduling is decoupled from import success (already-async per Epic 11/45)
- [ ] 3.4: Unit tests — structural-covered types are skipped; uncovered types still inferred; overwrite guard holds
- [ ] 3.5: Degradation test — provider down → structural relations present, inference skipped, import succeeds

---

### Story 48.4: Relation Tier & Source Provenance

As a user,
I want to see whether a relationship came from an import or was inferred by AI,
So that I can trust authoritative edges and review uncertain ones.

**FRs covered:** FR-RT6
**Depends on:** Stories 48.1, 48.3

**Acceptance Criteria:**

**Given** a structural relation is created
**When** it is persisted
**Then** an immutable observation records `tier: 'structural'` and the source (e.g., `"linkedin-import"`, `"csv-import"`, `"manual"`) (NFR-RT4)
**And** where Epic 40 (Universal Audit Log) is present, a corresponding audit entry is written

**Given** an inferred relation is created
**When** it is persisted
**Then** an observation records `tier: 'inferred'`, the model-provided `confidence`, and the `evidence` string from `InferredRelation`

**Given** I view a contact's relationships in the Electron UI
**When** the relationship list renders
**Then** structural relations show a "from import" / verified affordance and inferred relations show an "AI-inferred" affordance with their confidence
**And** all labels use translation keys (i18n) and the indicators are not color-only (a11y — NFR-RT3 a11y parity)

**Given** I hover or expand an inferred relation
**When** the detail shows
**Then** I see the evidence and confidence so I can confirm or remove it

**Tasks:**

- [ ] 4.1: Record tier/source provenance as an observation on relation create (both tiers)
- [ ] 4.2: Emit an audit-log entry when Epic 40 is available (feature-detected, no hard dependency)
- [ ] 4.3: Surface tier indicators in the contact relationship list (i18n keys, non-color-only, aria labels)
- [ ] 4.4: Inferred-relation detail shows evidence + confidence with confirm/remove actions
- [ ] 4.5: Component + unit tests for indicators, i18n keys, and aria labels

---

### Story 48.5: Backfill & Structural-vs-Inferred Visibility

As a user with an existing contact base,
I want my existing relationships labelled by tier and a summary of how many are structural vs inferred,
So that the new provenance applies retroactively and I can gauge graph trustworthiness.

**FRs covered:** FR-RT7
**Depends on:** Stories 48.1, 48.4

**Acceptance Criteria:**

**Given** relations created before this epic shipped (no `tier` recorded)
**When** the backfill runs at app start (idempotent, throttled)
**Then** relations whose `(from, to, type)` matches a deterministic structural rule and source are tagged `tier: 'structural'`
**And** all remaining relations are tagged `tier: 'inferred'` or `tier: 'unknown'` where source cannot be determined
**And** the backfill is idempotent across restarts and never blocks app launch

**Given** the backfill has completed
**When** I open the relationships summary (or `crm-summary` consumers)
**Then** I can see counts of structural vs inferred relations
**And** the breakdown is available to the gap-analysis surface (Epic 49) and the MCP `gap-analysis` tool (Story 32.8)

**Given** a backfill error on a specific relation
**When** processing continues
**Then** the failed relation is left untagged (not retried in a storm) and logged; other relations are unaffected

**Tasks:**

- [ ] 5.1: Implement an idempotent, throttled `RelationTierBackfillService` run at app start
- [ ] 5.2: Add a structural-vs-inferred count to relationship summary/aggregate queries
- [ ] 5.3: Expose the breakdown to Epic 49 consumers
- [ ] 5.4: Tests — idempotency across restarts, error isolation, correct tier assignment for known patterns
- [ ] 5.5: Verify `npm run typecheck`, `npm run lint`, `npm run test:unit` all pass

---
