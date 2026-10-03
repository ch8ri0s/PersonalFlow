---
stepsCompleted: [1, 2, 3, 4]
epicCount: 3
storyCount: 26
program: 'evidence-ledger'
epicNumberCeiling: 73 # verified 2026-10-02: epics/index.md (68), sprint-status.yaml (68), git log --grep=epic- (65), epics-ai-agent-cli.md (73 — Epics 69–73 authored 2026-09-25/30, not yet in index.md or sprint-status.yaml); 63 and 68 are retained gaps — first new epic is 74
inputDocuments:
  - _bmad-output/planning-artifacts/prd.md
  - _bmad-output/planning-artifacts/prds/prd-PersonalFlow-2026-09-08/prd.md
  - _bmad-output/planning-artifacts/architecture.md
  - _bmad-output/planning-artifacts/ux-design-specification.md
  - _bmad-output/planning-artifacts/epics-50-59-architecture-remediation.md
  - docs/05-implementation/2026-07-09-survivorship-at-read-design.md
  - docs/05-implementation/2026-07-07-source-record-layer-design.md
  - https://github.com/trycompai/crm (apps/agent/agent/lib/evidence.ts, lib/facts.ts, skills/evidence.md, skills/identity-matching.md, skills/data-boundaries.md — reviewed 2026-10-02)
uxContractNote: 'ux-designs/ux-PersonalFlow-2026-08-14 contains only WCAG audit artefacts (no DESIGN.md / EXPERIENCE.md spine); the legacy ux-design-specification.md is the UX contract for this run.'
---

# PersonalFlow - Epic Breakdown — Evidence Ledger program

## Overview

This document provides the complete epic and story breakdown for the **Evidence Ledger** program of PersonalFlow, decomposing the requirements from the product PRD, the Assistant Front-End PRD (2026-09-08), the UX Design specification, the Architecture spine, the shipped Epic 52 / 55 / 59 designs and the trycompai/crm reference into implementable stories.

**Program intent.** Replace every self-graded confidence number in the suggestion pipeline with _observed evidence_: a producer (LinkedIn capture, email metadata, Apple Contacts, CSV, DMA snapshot, an AI agent) reports what it saw from a closed vocabulary of evidence kinds; a deterministic ledger prices the evidence, bands the fact, and one write path decides whether the fact lands on the record, waits in the Suggestions Inbox, or is held because sources disagree. Three rules a prompt cannot enforce move into that write path: never overwrite a human-owned value, never re-offer a value the user dismissed, never write without a primary source. Reference: trycompai/crm `lib/evidence.ts` + `lib/facts.ts` (reviewed 2026-10-02).

**Baseline already shipped (do not re-plan).** Verified in code and `sprint-status.yaml` on 2026-10-02:

| Capability                                                                                                                                                                                                                                                                  | Where                                                                                         | Status  |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- | ------- |
| Raw source-record layer (`contact_source_records`, payload + provenance JSON, `observed_at`)                                                                                                                                                                                | Story 52.1, `docs/05-implementation/2026-07-07-source-record-layer-design.md`                 | done    |
| Aggregation rules (`keep_together` / `keep_separate`, merge as a reversible rule)                                                                                                                                                                                           | Story 52.2                                                                                    | done    |
| Explainable Fellegi-Sunter matcher, one dedup engine, one threshold source (auto-merge 0.93 / review 0.65 in `DeduplicationConfig.ts`)                                                                                                                                      | Stories 52.3–52.4                                                                             | done    |
| Per-field survivorship at read (`single` = pin > source priority `manual > apple > linkedin > gmail` > `observed_at` recency; `multi`; `manual`), `entity_field_provenance(entity_id, field, source, confidence, set_at)` written by the same decider, `contact_field_pins` | Story 52.5, `docs/05-implementation/2026-07-09-survivorship-at-read-design.md`                | done    |
| Merge-review panel with per-field match-weight reasons and star-picks → pins                                                                                                                                                                                                | Story 52.6                                                                                    | done    |
| Corpus migration + historical dedup sweep                                                                                                                                                                                                                                   | Story 52.7                                                                                    | done    |
| `ai_suggestions(suggestion_type, payload, confidence REAL, status, source_context, …)` + `ai_suggestion_audit`; approve / dismiss / defer / bulk / archiveStale; unified Review Inbox page (suggestions + sync conflicts)                                                   | `src/repositories/aiSuggestion/*`, `SuggestionApprovalServiceFacade`, `pages/Suggestions.tsx` | done    |
| Suggestion types `contact · company · relationship · email · phone · job_change`                                                                                                                                                                                            | `AISuggestion.types.ts`                                                                       | done    |
| Dismissed-email blocklist for contact suggestions                                                                                                                                                                                                                           | `SuggestionBlocklistService`                                                                  | done    |
| `last_verified_at` written only by real verification events; staleness sort / tile / re-check queue; reconnect suggestions; interaction timestamps                                                                                                                          | Stories 55.1–55.5                                                                             | done    |
| Job-change hint from email domain (deterministic, constant confidence 0.6) with permanent `(contact, sender_domain)` suppression on dismiss                                                                                                                                 | Story 55.6, `JobChangeHintService`, `job_change_hint_suppressions`                            | done    |
| LinkedIn DMA snapshot → local diff → `job_change` suggestions                                                                                                                                                                                                               | Stories 59.1–59.4                                                                             | review  |
| AI suggestions require explicit user confirmation before graph writes                                                                                                                                                                                                       | AD-10 rule, PRD FR34                                                                          | adopted |

**Where self-graded confidence lives today (the debt this program retires).** `EntityExtractionService` keeps `entity.confidence` from the model (threshold 0.7, fallback 0.8); `DuplicationAnalysisService` asks the LLM for `"confidence": 0.0-1.0` and the dedup pipeline consumes it in the 0.65–0.93 band; `LinkedInProfileLLMExtractor` / `CareerHistoryBackfillService` carry extraction confidence into relation provenance; `entity_field_provenance.confidence` and `ai_suggestions.confidence` store one opaque number per row with no record of what was observed.

## Requirements Inventory

Numbering is **program-scoped** (`FR-EL*`, `NFR-EL*`, `UX-DR-EL*`) to avoid collision with PRD FR1–FR80, FR81–FR90 minted by later epics, and the `FR-AG*` set of the AI Agent CLI program. Each item cites its source.

### Functional Requirements

**Inherited from the PRDs (anchors this program serves):**

- FR5 (PRD): Users can view AI-detected duplicate contacts and decide whether to merge, dismiss, or defer each suggestion.
- FR34 (PRD): All AI-generated suggestions require explicit user confirmation before being applied to the Knowledge Graph.
- FR38 (PRD): Users can view an audit log showing all data flow events including AI processing operations.
- FR48 (PRD): The system can detect changes in imported Mac Contacts (job changes, phone updates, company moves) and surface them to the user.
- FR59 (PRD, amended): LinkedIn profile enhancement operates through user-initiated capture in the user's own browser session plus local AI extraction.
- FR61 (PRD, Growth pull-forward): proactive staleness suggestions via the Freshness Cockpit.
- FR69 (PRD): The system displays confidence indicators alongside AI-generated suggestions where applicable.
- FR80 (PRD): DMA snapshots are diffed locally into job-change suggestions (never silent edits).
- FR-4 / FR-5 (Assistant PRD): an Assistant Host with propose rights submits contacts as Proposals into the Suggestions Inbox; a Proposal whose duplicate score reaches the review threshold is shown as "possible duplicate of X".
- FR-8 (Assistant PRD): Provenance (host, session, tool, origin: user request / pasted content / Host Connector) on every agent write, visible on the contact detail page.
- FR-25 (Assistant PRD): the dismissed blocklist survives Gmail retirement and is applied to agent Proposals.

**A. Evidence vocabulary and deterministic scoring (trycompai `evidence.ts`, `skills/evidence.md`)**

- FR-EL1: A fact proposal — one candidate value for one field of one entity — carries a list of **evidence entries**. Each entry names an evidence **kind** from a closed vocabulary, a human-readable `detail` written for the user ("their LinkedIn profile, captured 2 Oct, lists this address"), and an optional source reference (URL, source-record id, message id). No producer, human or model, may submit a numeric confidence with a fact.
- FR-EL2: The evidence vocabulary is a closed, versioned list in one config module. Each kind has a fixed weight, a `primary` flag (a source that identifies _this_ person, not merely one consistent with them) and a user-facing label. The initial vocabulary covers at least: `profile.email-match`, `linkedin.employer-and-name`, `linkedin.own-session-capture`, `email.thread-reply`, `email.signature-block`, `calendar.meeting-attendance`, `apple.card-field`, `csv.import-field`, `dma.snapshot-field`, `web.cited-claim`, `search.cites-profile`, `handle.name-form`, `employer-only`, `agent.user-request`, `agent.pasted-content`, `agent.host-connector`, `legacy.confidence`, and `contradiction`.
- FR-EL3: A pure, deterministic scorer combines evidence as noisy-OR (`1 − Π(1 − wᵢ)`), caps the result at a ceiling, and assigns a **band**: `VERIFIED` (score ≥ 0.85 **and** at least one primary kind), `PROBABLE` (≥ 0.55), `POSSIBLE` (≥ 0.30), or none. Two observations from the same page are one entry, not two.
- FR-EL4: A `contradiction` entry (two sources disagree on the same field) caps the score at 0.45 and marks the fact **held**: it is neither applied nor offered as a plain suggestion; the user sees both values and the rationale "Held: <detail>".
- FR-EL5: The scorer returns a one-sentence rationale assembled from the evidence labels ("Their own email signature says so and a cited web source states it") that the Inbox and the provenance badge display verbatim (FR69).

**B. The fact ledger and the single write path (trycompai `facts.ts`)**

- FR-EL6: An append-only **fact ledger** satellite table records every fact proposal: entity, field, value as the source said it, evidence JSON, score, band, status (`APPLIED · PROPOSED · HELD · DISMISSED · SUPERSEDED`), method, source reference, originating run or session id, `observed_at`, `decided_by`, `decided_at`, `superseded_at`. Rows are never updated except for status transitions (NFR-S9).
- FR-EL7: `entity_field_provenance` becomes a projection of the ledger's `APPLIED` row for each field, written by the same code path that applies the fact, so provenance can never name a different source or score than the value on the record (preserves Story 52.5 AC4).
- FR-EL8: One function — `recordFact` — is the only path by which a producer-sourced value reaches a contact field or the Inbox. It enforces, in order: empty value → not stored; no band → not stored, with the reason returned to the producer; a `DISMISSED` row with the same canonical value → refused ("a person already dismissed this exact value"); an `APPLIED` row with the same canonical value → no-op; a **human-owned** field (pinned, or whose current value came from the `manual` source) → refused unless the user edits it; `VERIFIED` → applied, superseding prior `APPLIED` / `PROPOSED` rows for that field; a blank field and band ≥ `PROBABLE` → eligible for auto-fill (FR-EL10); otherwise → `PROPOSED` for the user, refused if the same canonical value is already pending.
- FR-EL9: Values compare **canonically**: trimmed, whitespace-collapsed, lower-cased; `http(s)` URLs compare by host + path with `www.`, scheme, trailing slash and query dropped and `twitter.com` read as `x.com`. The stored value is always what the source said; only the comparison normalises.
- FR-EL10: **Blank-field fill.** A fact at `PROBABLE` or above whose field is blank (no human value, no earlier applied fact) may be applied without a review click, because approving a sourced value into an empty field is a click that can only say yes. This is gated by a per-user setting with three positions — `confirm everything` (AD-10 / FR34 default), `auto-fill blanks` (Networker persona), `manual review only` (Privacy-Conscious persona, UX spec §133) — and every auto-fill writes an audit entry and a reversible ledger row. A fact that would **replace** an existing value always waits for the user unless `VERIFIED`.
- FR-EL11: **Generic dismissal memory.** Dismissing a proposal records `(entity, field, canonical value)` as `DISMISSED` in the ledger; the write path never re-offers it, for every suggestion type. This generalises `job_change_hint_suppressions` (55.6) and the dismissed-email blocklist (`SuggestionBlocklistService`, Assistant PRD FR-25), which remain as compatibility readers until migrated.
- FR-EL12: Applying or accepting one proposal **settles** the other pending proposals for the same field (`SUPERSEDED`), so accepting one never reveals the next offer for the same blank.
- FR-EL13: A dispatch-tick sweep (`sweepBlankFacts`) applies every pending proposal whose field is still blank under the user's fill setting, scans a bounded number of rows per pass, and reports `applied`, `settled` and `unscanned` counts rather than claiming a clean sweep (AD-19 domain scheduler, no generic job table).
- FR-EL14: `lastEmployerChange(entityId)` and, generally, "what changed and when" for any field are ledger queries (`SUPERSEDED` → `APPLIED` pairs), feeding the career timeline and the Freshness Cockpit without a diff pass.

**C. Producers report evidence, not confidence**

- FR-EL15: The LinkedIn capture path (Chrome extension + embedded tab, FR59) emits `linkedin.own-session-capture` (primary — the user opened this profile themselves), `profile.email-match` when the profile lists an address already on the record, `linkedin.employer-and-name` when both match, and `employer-only` when only the employer matches. The LLM extractor's numeric confidence is no longer persisted anywhere.
- FR-EL16: Email-metadata producers (Epic 46 / 55.4 workflows and the retained header-scan paths) emit `email.thread-reply` (the contact replied from that address), `email.signature-block` (title / company from their own signature) and `calendar.meeting-attendance`. The job-change heuristic (55.6) and the DMA diff (59.3) emit their contradiction as a `contradiction` entry plus `dma.snapshot-field` / `email.signature-block` evidence instead of a constant confidence.
- FR-EL17: Apple Contacts, CSV import and DMA snapshot taps emit one `apple.card-field` / `csv.import-field` / `dma.snapshot-field` entry per field, carrying the source-record id as the source reference, so survivorship source priority (52.5) and evidence weighting agree on which source is stronger.
- FR-EL18: The dedup LLM verdict (`DuplicationAnalysisService`) is consumed as a **boolean plus matched / conflicting field lists** that become evidence entries with fixed weight on the pair decision; the model's `confidence` field is removed from the JSON contract. The Fellegi-Sunter score remains the primary signal; the auto-merge / review thresholds in `DeduplicationConfig.ts` are unchanged.
- FR-EL19: `EntityExtractionService` stops thresholding on model-reported confidence; an extracted entity is kept when its evidence (metadata fields actually present: sender address, display name, signature block, domain → company) bands at `POSSIBLE` or above.
- FR-EL20: Agent Proposals (Assistant PRD FR-4 / FR-8) arrive with `agent.user-request`, `agent.pasted-content` or `agent.host-connector` evidence carrying host, session and tool in `detail` and source reference. None of these kinds is primary, so an agent proposal can never band `VERIFIED` on its own; it is applied only through the user's decision or a later primary observation.
- FR-EL21: Each producer tells the ledger its **method** (a stable string such as `linkedin_capture_v2`, `email_signature_v1`) so a mis-weighted producer can be re-banded or rolled back as a set.

**D. Review surfaces (UX spec SuggestionsInbox, ProvenanceBadge)**

- FR-EL22: Inbox cards show the band as a labelled chip (never colour alone), the rationale sentence, and an evidence tooltip listing each entry's label, `detail` and source link; sorting "highest confidence first" (UX spec §133) becomes band then score.
- FR-EL23: A **held** fact renders as a two-value card ("LinkedIn says Head of Security at Acme · their 14 July signature says VP Security at Fernhill") with _keep current_, _use this_, _dismiss both_; resolving writes the chosen value as a user decision (`manual` source) and settles the rest.
- FR-EL24: The contact-detail `ProvenanceBadge` (UX spec P0) shows, for a producer-sourced field, the band, the rationale and the evidence list; for a user-entered or pinned field it shows "Manual entry · pinned", and for a field with a `PROPOSED` row waiting it shows a dot linking into the Inbox filtered to that contact and field.
- FR-EL25: Dismissing from any surface offers an optional reason (free text, ≤ 120 chars) stored on the `DISMISSED` row and shown if the same value is later observed again from a new source.

**E. Guardrails and migration**

- FR-EL26: A **record-content rule**: extraction and proposal validators drop special-category personal data (health, political opinion, religion, sexual orientation, ethnicity, trade-union membership) and anything outside business context (name, title, employer, tenure, seniority, public profile, public news) regardless of what a source volunteers; the audit log records that a drop happened and the producer, never the content (trycompai `skills/data-boundaries.md`; UX spec Privacy-Conscious persona).
- FR-EL27: Evidence `detail` text is written for the user and must not quote email bodies or pasted content; producers pass derived statements ("their signature on 14 July reads …"), and a validator rejects a `detail` longer than 240 characters or containing more than one line.
- FR-EL28: **Migration.** Existing `entity_field_provenance` rows become `APPLIED` ledger rows and pending `ai_suggestions` rows become `PROPOSED` ledger rows, each with a single `legacy.confidence` evidence entry whose weight maps from the stored number and which is **not primary**, so no backfilled fact can band `VERIFIED` and nothing already on a record is removed. `job_change_hint_suppressions` and the dismissed-email blocklist are copied into `DISMISSED` rows. The migration is idempotent and self-contained (AD-17).
- FR-EL29: A CI gate (AD-20) fails when any producer passes a numeric `confidence` into `recordFact`, into the ledger repository, or into `ai_suggestions.confidence` for a new suggestion, and when a model prompt contract requests a confidence field.
- FR-EL30: The ledger repository exposes **re-banding**: a maintenance command recomputes score and band for every non-terminal row from its stored evidence against the current weights, reports rows that would change status, and applies only with `--apply`; status transitions it causes are audited.

### NonFunctional Requirements

- NFR-EL1: Scoring and banding are pure functions of (evidence list, weights config): no network, no model, no clock, no database read. The same evidence always yields the same band (NFR-R3: AI model absence cannot block the ledger).
- NFR-EL2: Weights, floors, ceiling and contradiction cap live in one `as const` config module (`evidenceConfig.ts`), with units and rationale inline; no magic number appears at a call site.
- NFR-EL3: `recordFact` runs inside one `withTransaction` on the single writer (AD-2, NFR-D1): ledger row, supersessions, field update and provenance projection commit or roll back together.
- NFR-EL4: No LLM-authored number is persisted as a decision input anywhere in the suggestion, provenance or dedup pipelines after this program (NFR-EL4 is the invariant FR-EL29 gates).
- NFR-EL5: The blank-fill sweep is a domain scheduler (AD-19), bounded to 500 rows per pass, idempotent, and never runs inside sign-in or app start; it reports counts to the audit log (FR38).
- NFR-EL6: Ledger rows are append-only except for status transitions (NFR-S9); `value`, `evidence`, `score`, `band`, `observed_at` are immutable after insert, enforced by a trigger.
- NFR-EL7: Band chips and held-fact cards meet NFR-A5 (never colour alone) and NFR-A1–A4 (keyboard, screen reader, contrast, focus); all strings are i18n keys.
- NFR-EL8: `recordFact` completes in < 10 ms for a contact with up to 50 ledger rows per field at 50k entities; the sweep processes 2 000 proposals in < 2 s on the reference machine (PRD performance budget, NFR-SC1).
- NFR-EL9: Evidence `detail` and `sourceRef` never contain full email addresses in logs (PII-log substring rule); the ledger itself may hold them as record data.
- NFR-EL10: Every status transition writes an `ai_suggestion_audit`-equivalent entry naming actor (`user` / `sweep` / `migration` / producer method), so the Review Inbox and the audit viewer agree (FR38).
- NFR-EL11: Diff coverage ≥ 80 % on changed lines (ADR-014); the evidence scorer, canonical comparison and `recordFact` decision table are on the Stryker mutation allowlist.

### Additional Requirements

From the Architecture spine (`architecture.md`, re-distilled 2026-09-02) and the shipped Epic 52 / 55 designs:

- AD-1: the ledger is a migration-backed satellite table beside `entities`, `relations`, `observations`; no relational CRM schema beside the graph.
- AD-2 / AD-14: writes go through the single writer in main; the sweep and `recordFact` never run in the renderer, the MCP process (which may only _propose_), or the inference utility process.
- AD-4 / AD-5 / AD-6: new IPC channels (`suggestion:*` extensions for held facts, evidence detail, fill setting; `ledger:*` for history) are factory-registered, Zod-validated, snake_case behind the bridge, `ServiceResult` at the boundary.
- AD-7 / AD-8: `recordFact` and the ledger repository are composed at the root and injected into plugins via `PluginContext`; a plugin never constructs them.
- AD-10: default behaviour stays "confirm before graph write"; FR-EL10's auto-fill is an explicit, audited, per-user opt-in and does not change the default.
- AD-16: an applied or superseded fact broadcasts `kg:change` for the entity so open views refresh.
- AD-17: schema changes are migrations in `src/database/migrations/`; the backfill (FR-EL28) is self-contained native ESM and idempotent.
- AD-19: the blank-fill sweep is a domain scheduler, not a generic job table; the withdrawn `JobSchedulerService` must not return.
- AD-20: FR-EL29's gate joins the existing architecture CI gates.
- Story 52.5 contract: the survivorship engine remains the single value decider at read; the ledger's `APPLIED` row is one candidate among source records with its band as a tie-break input, and pins still short-circuit everything.
- Story 52.4 contract: dedup thresholds stay in `DeduplicationConfig.ts` (0.93 / 0.65); this program changes what feeds the pair score, not the thresholds.
- Story 55.1 contract: `last_verified_at` is written only by real verification events; a `VERIFIED` fact application with a primary kind of `linkedin.own-session-capture` or `profile.email-match` qualifies, a `PROBABLE` auto-fill does not.
- Epic 46 / 55.6 / 59.3 contracts: existing `job_change` suggestions keep their type and inbox card; they gain evidence and lose the constant confidence.
- Repository coverage gate: every new repository class needs a test (`check:repo-coverage`).

### UX Design Requirements

From `ux-design-specification.md` (legacy whole document; no DESIGN.md / EXPERIENCE.md spine exists for 2026-08-14):

- UX-DR-EL1: **SuggestionsInbox** (P2 component, §2187) sorts by band then score, shows a band chip with text label, and supports batch approve / dismiss within a band ("approve all PROBABLE blanks").
- UX-DR-EL2: **ProvenanceBadge** (P0, §2024) gains a band + rationale popover for producer-sourced fields and a "pending proposal" affordance that deep-links into the Inbox filtered to the field.
- UX-DR-EL3: **Held-fact card**: a new inbox card variant showing both values side by side with their evidence, three actions, and a keyboard path; the 200 ms slide-out / collapse on resolve (§560) applies.
- UX-DR-EL4: **Fill-mode setting** in Settings → AI with three radio options and persona-matched copy: "Confirm everything", "Fill empty fields automatically (you can undo any fill)", "Manual review only"; the first-run onboarding callout keeps "You decide what enters your graph" and names the current mode.
- UX-DR-EL5: **Evidence tooltip / popover**: each entry rendered as label + detail + source link, in the order primary → supporting → contradiction; detail text is the producer's user-facing sentence, never a key or a number.
- UX-DR-EL6: NFR-A5 — band is conveyed by label and icon, never colour alone; held facts use an icon distinct from "pending".
- UX-DR-EL7: Data-provenance on timeline items (§1304, §1609) shows the evidence kind label ("From LinkedIn capture", "From their signature") instead of the bare source name where a ledger row exists.
- UX-DR-EL8: Audit log viewer rows for auto-fills read "Filled <field> on <contact> from <kind label> (undo)", with undo reverting the ledger row to `PROPOSED` and clearing the field.

### FR Coverage Map

**Inherited anchors**

- FR5 (PRD): Epic 74 — dedup suggestions keep merge / dismiss / defer; band + rationale displayed on the card
- FR34 (PRD): Epic 74 (write path defaults to PROPOSED) · Epic 76 (default "confirm everything" preserved)
- FR38 (PRD): Epic 74 — every ledger transition audited · Epic 76 — auto-fill audit rows with undo
- FR48 (PRD): Epic 75 — Apple Contacts change detection emits `apple.card-field` evidence
- FR59 (PRD): Epic 75 — LinkedIn own-session capture as primary evidence
- FR61 (PRD): Epic 76 — proactive fill from pending proposals; Epic 74 — `lastEmployerChange` feeds the Freshness Cockpit
- FR69 (PRD): Epic 74 — band chip + rationale sentence on Inbox and ProvenanceBadge
- FR80 (PRD): Epic 75 — DMA diff emits `dma.snapshot-field` + `contradiction`, never a silent edit
- FR-4 / FR-5 (Assistant PRD): Epic 75 — ledger side only (75.7): agent values enter through `recordFact` with agent evidence kinds; the propose-rights entry point itself has no epic in any program (gap recorded in 75.7)
- FR-8 (Assistant PRD): Epic 75 — host / session / tool carried in evidence detail and source reference
- FR-25 (Assistant PRD): Epic 74 — dismissed-email blocklist migrated into generic dismissal memory

**Program FRs**

- FR-EL1: Epic 74 — evidence entries on every fact proposal, no numeric confidence accepted
- FR-EL2: Epic 74 — closed, versioned evidence vocabulary with weights and primary flags
- FR-EL3: Epic 74 — deterministic noisy-OR scorer and bands
- FR-EL4: Epic 74 — contradiction caps and holds the fact
- FR-EL5: Epic 74 — rationale sentence from evidence labels
- FR-EL6: Epic 74 — append-only fact ledger table
- FR-EL7: Epic 74 — `entity_field_provenance` projected from the APPLIED row
- FR-EL8: Epic 74 — `recordFact` decision table
- FR-EL9: Epic 74 — canonical value comparison
- FR-EL10: Epic 76 — blank-field fill under a per-user setting
- FR-EL11: Epic 74 — generic dismissal memory
- FR-EL12: Epic 74 — accepting one proposal settles the rest for the field
- FR-EL13: Epic 76 — bounded blank-fill sweep reporting counts
- FR-EL14: Epic 74 — field-change history as a ledger query
- FR-EL15: Epic 75 — LinkedIn capture emits evidence kinds
- FR-EL16: Epic 75 — email metadata, job-change hint and DMA diff emit evidence kinds
- FR-EL17: Epic 75 — Apple / CSV / DMA taps emit per-field source evidence
- FR-EL18: Epic 75 — dedup LLM verdict becomes evidence, confidence removed from the contract
- FR-EL19: Epic 75 — email entity extractor bands on evidence, not model confidence
- FR-EL20: Epic 75 — agent proposals carry non-primary agent evidence
- FR-EL21: Epic 74 — producer `method` string on every row
- FR-EL22: Epic 74 — Inbox band chip, rationale, evidence tooltip, band-then-score sort
- FR-EL23: Epic 74 — held-fact two-value card
- FR-EL24: Epic 74 — ProvenanceBadge popover and pending-proposal affordance
- FR-EL25: Epic 74 — optional dismissal reason, re-shown on re-observation
- FR-EL26: Epic 75 — special-category and non-business content dropped by validators
- FR-EL27: Epic 74 — evidence detail validator (length, single line, no quoted bodies)
- FR-EL28: Epic 74 — idempotent migration of provenance, suggestions, suppressions and blocklist
- FR-EL29: Epic 74 — CI gate against numeric confidence at the write path and in prompt contracts
- FR-EL30: Epic 74 — re-banding maintenance command

**NFR placement:** NFR-EL1–4, NFR-EL6, NFR-EL8–11 → Epic 74 · NFR-EL5 → Epic 76 · NFR-EL7 → Epic 74 (Inbox, badge, held card) and Epic 76 (setting).

**UX-DR placement:** UX-DR-EL1, 2, 3, 5, 6, 7 → Epic 74 · UX-DR-EL4, 8 → Epic 76.

## Epic List

### Epic 74: Every Suggested Fact Shows Its Evidence

Users see, on every producer-sourced value and every Inbox card, what was observed and how strong it is. A value they entered is never overwritten, a value they dismissed never comes back, and two sources disagreeing is shown as a held fact with both values instead of a guess. Existing provenance and pending suggestions migrate into the ledger without anything becoming verified by backfill. Standalone: ships the vocabulary, scorer, ledger, write path, migration, CI gate, Inbox and badge display, held-fact card and dismissal memory with no producer change required.
**FRs covered:** FR-EL1, FR-EL2, FR-EL3, FR-EL4, FR-EL5, FR-EL6, FR-EL7, FR-EL8, FR-EL9, FR-EL11, FR-EL12, FR-EL14, FR-EL21, FR-EL22, FR-EL23, FR-EL24, FR-EL25, FR-EL27, FR-EL28, FR-EL29, FR-EL30; inherited FR5, FR34, FR38, FR69, Assistant PRD FR-25.

### Epic 75: Sources Report What They Saw

Every producer stops inventing a number. LinkedIn capture, email metadata, Apple Contacts, CSV, DMA snapshots, agent proposals, the email entity extractor and the dedup LLM verdict emit evidence kinds through the one write path, so Inbox rationales name real observations and no model-graded confidence is persisted anywhere. Extraction drops special-category personal data before it reaches a record. Depends on Epic 74; one story per producer so each lands independently.
**FRs covered:** FR-EL15, FR-EL16, FR-EL17, FR-EL18, FR-EL19, FR-EL20, FR-EL26; inherited FR48, FR59, FR80, Assistant PRD FR-4, FR-5, FR-8.

### Epic 76: Fill Empty Fields for Me

Users who want the graph to grow without a click can opt in to automatic fill of empty fields at PROBABLE or above, with every fill audited and undoable. Privacy-oriented users can lock to manual review only. The default stays "confirm everything" so AD-10 is untouched. Depends on Epic 74; independent of Epic 75.
**FRs covered:** FR-EL10, FR-EL13; inherited FR61, FR34 (default preserved).

**Story-authoring notes (2026-10-03).** Four things the code and the requirements settled while the stories were written; each is carried by the story named.

- **The CI gate is a ratchet, not a wall (74.11, 75.10).** Every producer still passes a model number when Epic 74 ships, so a hard FR-EL29 gate would be red on day one. 74.11 lands it with a committed baseline of today's sites that may only shrink and fails closed on a missing or unparsable baseline; each Epic 75 story removes its own entries; 75.10 deletes the baseline.
- **FR-EL8 refuses a dismissed value, FR-EL25 shows the reason when it is seen again.** Both hold if the refusal leaves a trace: a refused re-observation appends its own `DISMISSED` row carrying the new evidence (74.5), which is what the badge history reads (74.9). Append-only is preserved.
- **Undo of an automatic fill must not be refilled by the next sweep (76.4).** UX-DR-EL8 returns the row to `PROPOSED`; under `auto-fill blanks` the sweep would apply it again within a tick. The undone row is marked `decided_by = user-undo` and both `recordFact` and the sweep skip it.
- **Three self-graded confidence sites are outside the inventory.** `SenderClassificationService` asks the model for `"confidence": <0..1>` and `ContactClassifier` gates suggestion creation on `confidence >= 0.5`; both sit on the email extraction path, so 75.6 owns them. `ChatEnhancedExtraction` asks the model for a 0–1 confidence; 75.9 converts it, so the gate ends with no exemptions. `CompanyDeduplicationService` (0.7 / 0.9) is **not** a site: its confidence is computed from name and domain similarity, with no model involved.

The component the UX spec calls `ProvenanceBadge` is `SourceProvenanceBadge.tsx` (`src/renderer/src/components/ContactIntelligence/components/`) in the code; stories use the code name.

## Epic 74: Every Suggested Fact Shows Its Evidence

Users see what was observed behind every producer-sourced value. A value they entered is never overwritten, a value they dismissed never returns, and disagreeing sources are shown side by side. Ships with no producer change: until Epic 75, producers reach the ledger through the `legacy.confidence` kind.

**Order is load-bearing:** 74.1–74.2 are pure modules; 74.3 creates the table; 74.4 is the write path every later story calls; 74.6 migrates before any UI reads the ledger; 74.7–74.10 are the surfaces.

### Story 74.1: Evidence is scored the same way every time

As a user reviewing suggestions,
I want the strength of a suggestion to come from what was observed, by fixed rules,
So that the same evidence never gets a different verdict on a different day.

**Acceptance Criteria:**

**Given** the evidence vocabulary
**When** it is defined
**Then** it lives in one `as const` module (`evidenceConfig.ts`) carrying a version, and for each kind a weight, a `primary` flag and an i18n label key; it contains at least the eighteen kinds named in FR-EL2; floors (0.85 / 0.55 / 0.30), ceiling and contradiction cap (0.45) are in the same module with units and rationale inline (NFR-EL2)

**Given** the initial weights (approved 2026-10-03)
**When** the module is written
**Then** it carries exactly these values, and a snapshot test fails on any change that does not bump the vocabulary version:

| Kind                           | Weight               | Primary |
| ------------------------------ | -------------------- | ------- |
| `profile.email-match`          | 0.75                 | yes     |
| `apple.card-field`             | 0.72                 | yes     |
| `linkedin.own-session-capture` | 0.70                 | yes     |
| `email.thread-reply`           | 0.65                 | yes     |
| `dma.snapshot-field`           | 0.65                 | yes     |
| `email.signature-block`        | 0.60                 | yes     |
| `csv.import-field`             | 0.58                 | no      |
| `linkedin.employer-and-name`   | 0.55                 | no      |
| `agent.user-request`           | 0.50                 | no      |
| `agent.host-connector`         | 0.45                 | no      |
| `web.cited-claim`              | 0.40                 | no      |
| `calendar.meeting-attendance`  | 0.35                 | no      |
| `agent.pasted-content`         | 0.35                 | no      |
| `search.cites-profile`         | 0.30                 | no      |
| `handle.name-form`             | 0.15                 | no      |
| `employer-only`                | 0.15                 | no      |
| `legacy.confidence`            | stored number × 0.8  | no      |
| `contradiction`                | none; caps and holds | no      |

**And** the ceiling is 0.97, and these worked examples are tests: LinkedIn capture alone → 0.70 `PROBABLE`; LinkedIn capture + employer-and-name → 0.865 `VERIFIED`; Apple card alone → 0.72 `PROBABLE`; agent user-request alone → 0.50 `POSSIBLE`; agent user-request + pasted content → 0.675 `PROBABLE`

**Given** a list of evidence entries
**When** the scorer runs
**Then** the score is `1 − Π(1 − wᵢ)` capped at the ceiling, and the band is `VERIFIED` only when the score is ≥ 0.85 **and** at least one entry is primary, else `PROBABLE` ≥ 0.55, `POSSIBLE` ≥ 0.30, else none
**And** a table test pins each boundary from both sides, and a ≥ 0.85 score with no primary kind bands `PROBABLE`

**Given** two entries with the same kind and the same source reference
**When** they are scored
**Then** they count once (FR-EL3)

**Given** a `contradiction` entry in the list
**When** it is scored
**Then** the score is capped at 0.45 and the result is flagged `held`, whatever the other evidence (FR-EL4)

**Given** any scored list
**When** the rationale is requested
**Then** one sentence is assembled from the entries' labels in the order primary → supporting → contradiction, and a held fact's rationale begins "Held:" (FR-EL5)

**Given** an evidence entry whose `detail` is longer than 240 characters, spans more than one line, or whose kind is not in the vocabulary
**When** it is validated
**Then** it is rejected with a reason naming the entry (FR-EL27, FR-EL1)
**And** the entry type has no numeric confidence field, so passing one is a type error

**Given** the scorer module
**When** its imports are inspected by test
**Then** it reaches no database, clock, network or model code (NFR-EL1), and it is on the Stryker allowlist (NFR-EL11)

_Covers: FR-EL1, FR-EL2, FR-EL3, FR-EL4, FR-EL5, FR-EL27; NFR-EL1, NFR-EL2, NFR-EL11 (scorer)._

### Story 74.2: The same value written two ways is recognised as one

As a user,
I want "Acme.com/" and "https://www.acme.com" treated as the same value,
So that I am not asked twice about something I already answered.

**Acceptance Criteria:**

**Given** two text values
**When** they are compared canonically
**Then** they are trimmed, whitespace-collapsed and lower-cased before comparison

**Given** two `http(s)` URLs
**When** they are compared
**Then** scheme, `www.`, trailing slash and query string are ignored, host and path are compared, and `twitter.com` equals `x.com`

**Given** a value that is not a parsable URL but starts with `http`
**When** it is compared
**Then** it falls back to the text rule and never throws

**Given** any value passed through the comparison
**When** it is later stored
**Then** the stored value is byte-identical to what the source supplied; the canonical form is returned separately and never written to a contact field (FR-EL9)

**Given** the comparison module
**When** CI runs
**Then** it is on the Stryker allowlist (NFR-EL11)

_Covers: FR-EL9; NFR-EL11 (canonical comparison)._

### Story 74.3: Every proposed fact is kept in a ledger

As a user,
I want every value a source proposed, and what became of it, kept on record,
So that I can always find out where a value came from and what else was offered.

**Acceptance Criteria:**

**Given** the database
**When** the migration runs
**Then** a `fact_ledger` satellite table exists with entity id, field, value, canonical value, evidence JSON, score, band, status (`APPLIED · PROPOSED · HELD · DISMISSED · SUPERSEDED`), method, source reference, run or session id, `observed_at`, `decided_by`, `decided_at`, `superseded_at` and a reason column (≤ 120 chars), indexed on (entity, field, status) and (entity, field, canonical value)
**And** the migration is self-contained native ESM, idempotent, and has a working `down()` (AD-1, AD-17)

**Given** an inserted row
**When** anything updates `value`, `evidence`, `score`, `band` or `observed_at`
**Then** a trigger aborts the statement; only status, `decided_by`, `decided_at`, `superseded_at` and reason may change (NFR-EL6, NFR-S9)
**And** a test attempts each forbidden update against a real SQLite database, not a mock

**Given** the ledger repository
**When** a row is inserted
**Then** `method` is required and non-empty (FR-EL21), evidence is validated through 74.1, and the canonical value comes from 74.2

**Given** `evidence` JSON read back from the table
**When** it is malformed
**Then** the read returns a typed error for that row and does not raise mid-query or drop the row silently

**Given** the repository class
**When** `check:repo-coverage` runs
**Then** it passes

_Covers: FR-EL6, FR-EL21; NFR-EL6. Creates only the ledger table._

### Story 74.4: A value I entered is never overwritten by a source

As a user who edits contacts by hand,
I want every source to go through one set of rules before it can touch a field,
So that my own entries stay mine and nothing lands on a record without a reason.

**Acceptance Criteria:**

**Given** a fact proposal
**When** `recordFact` receives it
**Then** it applies these rules in this order, and a table test has one case per row: empty value → not stored; no band → not stored, reason returned; same canonical value already `DISMISSED` → refused; same canonical value already `APPLIED` → no-op; field is human-owned (pinned in `contact_field_pins`, or current value from the `manual` source) → refused; `VERIFIED` → applied; otherwise → `PROPOSED`, refused if the same canonical value is already pending (FR-EL8)
**And** in this epic a blank field at `PROBABLE` is `PROPOSED` like any other — no fill setting exists yet, which is the AD-10 default (FR34)

**Given** a scored result flagged `held`
**When** it is recorded
**Then** the row is `HELD`, the field is not changed, and it is not listed as a plain proposal (FR-EL4)

**Given** a `VERIFIED` fact is applied
**When** the transaction commits
**Then** the field value, the `APPLIED` row, the `SUPERSEDED` transition of prior `APPLIED` / `PROPOSED` rows for that field, and the `entity_field_provenance` row are written together, and provenance names the same source and score as the ledger row (FR-EL7, FR-EL12)
**And** a failure injected at each of the four writes leaves none of them behind (NFR-EL3, one `withTransaction` on the single writer)

**Given** the survivorship engine (Story 52.5)
**When** a field is read after an apply
**Then** survivorship is still the value decider, the `APPLIED` row is one candidate with its band as a tie-break input, and a pin still wins; the existing 52.5 suite passes unchanged

**Given** a `VERIFIED` apply whose primary kind is `linkedin.own-session-capture` or `profile.email-match`
**When** it commits
**Then** `last_verified_at` is written; no other band or kind writes it (Story 55.1 contract)

**Given** any status transition
**When** it commits
**Then** an audit entry names the actor (`user`, `migration`, or the producer method) and `kg:change` is broadcast for the entity (NFR-EL10, AD-16)
**And** log lines carry no full email address from `detail` or the source reference (NFR-EL9)

**Given** `recordFact` and the ledger repository
**When** a plugin needs them
**Then** they are composed at the root and reach plugins through `PluginContext`; a static test finds no construction under `src/plugins/**` and no call from the renderer, the MCP process or the inference process (AD-2, AD-7, AD-8, AD-14)

**Given** a contact with 50 ledger rows per field in a 50k-entity database
**When** `recordFact` runs
**Then** it completes in under 10 ms in the benchmark suite (NFR-EL8); the decision table is on the Stryker allowlist (NFR-EL11)

_Covers: FR-EL7, FR-EL8, FR-EL12, FR34; NFR-EL3, NFR-EL8, NFR-EL9, NFR-EL10, NFR-EL11 (decision table)._

### Story 74.5: A value I dismissed never comes back

As a user,
I want a dismissal to be remembered for that exact value on that exact field,
So that the same wrong suggestion is not offered to me again by another source.

**Acceptance Criteria:**

**Given** a pending proposal of any suggestion type
**When** the user dismisses it from the Inbox
**Then** its ledger row becomes `DISMISSED` with `decided_by = user`, and `SuggestionApprovalServiceFacade` dismiss, bulk dismiss and `archiveStale` all reach the ledger through the same call (FR-EL11)

**Given** a dismiss action
**When** the user adds a reason
**Then** up to 120 characters of free text are stored on the row; the reason is optional and the action completes without it (FR-EL25)

**Given** a dismissed value
**When** any producer proposes the same canonical value for that field again
**Then** `recordFact` refuses it, changes nothing on the record or in the Inbox, and appends a `DISMISSED` row carrying the new evidence with `decided_by = dismissal-memory`, so the re-observation is visible in history without being re-offered

**Given** the existing `job_change_hint_suppressions` table and `SuggestionBlocklistService`
**When** a producer still consults them
**Then** they keep working as compatibility readers and their tests pass unchanged; new dismissals are written to the ledger only

**Given** a user approving one of several pending proposals for a field
**When** the approval commits
**Then** the others become `SUPERSEDED` and none of them appears as the next offer for that field (FR-EL12)

_Covers: FR-EL11, FR-EL12 (approval side), FR-EL25 (capture)._

### Story 74.6: What I already have carries over, and nothing becomes verified by backfill

As an existing user,
I want my current provenance, pending suggestions and past dismissals to move into the ledger,
So that upgrading loses nothing and promotes nothing.

**Acceptance Criteria:**

**Given** existing `entity_field_provenance` rows
**When** the backfill runs
**Then** each becomes an `APPLIED` ledger row with one `legacy.confidence` entry whose weight maps from the stored number, method `legacy_backfill_v1`, and no field value on any contact changes

**Given** pending `ai_suggestions` rows
**When** the backfill runs
**Then** each becomes a `PROPOSED` row the same way, and the Inbox shows the same set of cards before and after

**Given** `job_change_hint_suppressions` rows and dismissed-email blocklist entries
**When** the backfill runs
**Then** each is copied to a `DISMISSED` row for the matching (entity, field, canonical value) (Assistant PRD FR-25)

**Given** any backfilled row
**When** its band is read
**Then** it is never `VERIFIED` — `legacy.confidence` is not primary — asserted over the whole migrated fixture, including a stored confidence of 1.0

**Given** the backfill has run
**When** it runs again
**Then** no row is added or changed, guarded by a seal and a `NOT EXISTS` check rather than `ON CONFLICT` on nullable keys (FR-EL28, AD-17)

**Given** a provenance row whose stored confidence is null, or a suggestion payload with no single field
**When** it is migrated
**Then** it is carried with the lowest legacy weight, or skipped and counted, and the run reports migrated / skipped counts to the audit log with actor `migration`

_Covers: FR-EL28, Assistant PRD FR-25; NFR-EL10 (migration actor)._

### Story 74.7: See what was observed on every Inbox card

As a user reviewing the Suggestions Inbox,
I want each card to say how strong the suggestion is and what it rests on,
So that I can decide without opening the contact.

**Acceptance Criteria:**

**Given** the Inbox (`pages/Suggestions.tsx`)
**When** a card has a ledger row
**Then** it shows the band as a chip with text label and icon (never colour alone), and the rationale sentence from 74.1 verbatim (FR-EL22, FR69, UX-DR-EL6)

**Given** a band chip
**When** the user hovers, focuses or activates it
**Then** a popover lists each evidence entry as label, detail and source link, ordered primary → supporting → contradiction, reachable and dismissible by keyboard and announced to screen readers; no key, weight or number is shown (UX-DR-EL5, NFR-EL7)

**Given** the "highest confidence first" sort
**When** it is applied
**Then** cards order by band, then score, with a stable tie-break on id

**Given** several cards in one band
**When** the user chooses a batch action within that band
**Then** approve or dismiss applies to exactly the listed cards of that band, each through the ledger, and one failure does not abort the rest (UX-DR-EL1)

**Given** a duplicate-contact suggestion
**When** it renders
**Then** merge, dismiss and defer are unchanged and the card shows its band and rationale (FR5)

**Given** the evidence detail request
**When** the renderer asks for it
**Then** it goes through a factory-registered, Zod-validated `suggestion:*` channel returning `ServiceResult`, snake_case behind the bridge (AD-4, AD-5, AD-6)
**And** every new string is an en/fr i18n key

_Covers: FR-EL22, FR5, FR69; UX-DR-EL1, UX-DR-EL5, UX-DR-EL6; NFR-EL7._

### Story 74.8: Decide between two sources that disagree

As a user,
I want to see both values when two sources disagree about a field,
So that I choose, instead of the app guessing.

**Acceptance Criteria:**

**Given** a `HELD` fact
**When** the Inbox renders it
**Then** a two-value card shows the two disagreeing source values side by side, each with its evidence, and the field's current value above them when it has one, under the rationale "Held: …", with an icon distinct from pending (FR-EL23, UX-DR-EL3, UX-DR-EL6)

**Given** the held card
**When** the user chooses _keep current_, _use this_ or _dismiss both_
**Then** _keep current_ dismisses the proposed values and leaves the field as it is; _use this_ (offered on each source value) writes that value as a `manual`-source user decision and supersedes the rest; _dismiss both_ dismisses both proposed values and leaves the field as it is
**And** no action on this card ever clears a field — asserted by a test that the field value is unchanged after _keep current_ and after _dismiss both_ (decided 2026-10-03)
**And** each outcome is audited with actor `user`

**Given** a held fact on a field that is currently empty
**When** the card renders
**Then** _keep current_ reads "Leave empty" and behaves as _dismiss both_

**Given** a field resolved through _use this_
**When** a source later proposes a different value
**Then** it is refused as human-owned (74.4), which is the point of recording the choice as `manual`

**Given** the held card
**When** it is operated by keyboard alone
**Then** all three actions are reachable in order, focus moves to the next card on resolve, and the 200 ms slide-out respects `prefers-reduced-motion` (NFR-EL7)

**Given** the current value was deleted or changed between render and action
**When** the user acts
**Then** the action is refused with a refresh prompt rather than applied to a stale pair

_Covers: FR-EL4 (surface), FR-EL23; UX-DR-EL3, UX-DR-EL6; NFR-EL7._

### Story 74.9: See where a field's value came from on the contact page

As a user looking at a contact,
I want each field to tell me its source and whether something is waiting for my review,
So that I know what to trust and what needs a decision.

**Acceptance Criteria:**

**Given** a field whose value came from a producer
**When** `SourceProvenanceBadge` renders
**Then** its popover shows the band, the rationale and the evidence list using the 74.7 popover component (FR-EL24, UX-DR-EL2)

**Given** a field the user entered or pinned
**When** the badge renders
**Then** it reads "Manual entry" or "Manual entry · pinned" and shows no band

**Given** a field with a `PROPOSED` or `HELD` row waiting
**When** the badge renders
**Then** it shows a dot with a text alternative that opens the Inbox filtered to that contact and field

**Given** a field with a dismissed value that was observed again
**When** the popover is open
**Then** it shows "You dismissed <value> on <date>" with the stored reason and the kind label of the later observation (FR-EL25)

**Given** a timeline item backed by a ledger row
**When** it renders
**Then** it shows the evidence kind label ("From LinkedIn capture", "From their signature") instead of the bare source name; items without a ledger row are unchanged (UX-DR-EL7)

**Given** a contact with no ledger rows
**When** the page renders
**Then** badges fall back to today's behaviour and no request fails

_Covers: FR-EL24, FR-EL25 (display), FR69; UX-DR-EL2, UX-DR-EL7; NFR-EL7._

### Story 74.10: See what changed on a field, and when

As a user,
I want the history of a field — what it was, what replaced it, when and from where,
So that job moves and corrections are visible without comparing snapshots.

**Acceptance Criteria:**

**Given** a field with `SUPERSEDED` → `APPLIED` pairs
**When** its history is queried
**Then** the ledger returns the ordered changes with old value, new value, date, kind label and actor, through a factory-registered `ledger:*` channel (FR-EL14)

**Given** a contact
**When** `lastEmployerChange(entityId)` is called
**Then** it returns the most recent employer change from the ledger, or nothing when there is none, without running a diff pass

**Given** the career timeline and the Freshness Cockpit
**When** they need the last employer change
**Then** they read this query when ledger rows exist and keep their current source otherwise, so neither view regresses for a contact with only backfilled rows (FR61)

**Given** a field with 50 ledger rows
**When** history is requested
**Then** the query is served by the 74.3 index (asserted with `EXPLAIN QUERY PLAN`) and is paginated

_Covers: FR-EL14, FR61 (Freshness Cockpit feed)._

### Story 74.11: A model's own confidence can no longer enter a decision

As a user,
I want the app to stop accepting a model's self-assessment as a reason,
So that the numbers behind my suggestions keep meaning something.

**Acceptance Criteria:**

**Given** the codebase
**When** the new architecture gate runs
**Then** it fails on a numeric `confidence` passed to `recordFact` or the ledger repository, on a new write of `ai_suggestions.confidence`, and on a model prompt contract that requests a confidence field (FR-EL29, AD-20)

**Given** the sites that exist today — including `DuplicationAnalysisService`, `SenderClassificationService`, `ContactClassifier`, `LinkedInProfileLLMExtractor`, `CareerHistoryBackfillService` and `ChatEnhancedExtraction`
**When** the gate lands
**Then** they are listed in a committed baseline that may only shrink: a new site fails, a removed site must be deleted from the baseline in the same change

**Given** a confidence that the code computes itself from observable inputs — `CompanyDeduplicationService`'s weighted name and domain similarity, the Fellegi-Sunter pair score
**When** the gate runs
**Then** it is out of scope: the gate targets numbers a model reports about its own answer, and a test pins that these computed scores are not flagged

**Given** the baseline file is missing, empty when sites exist, or unparsable
**When** the gate runs
**Then** it fails rather than passing with nothing to compare

**Given** the gate
**When** a deliberately planted violation of each of the three classes is fed to it in its own test
**Then** each is reported with file and line, so the gate is shown to detect what it claims and not only to pass

**Given** CI
**When** a PR runs
**Then** the gate runs with the other architecture gates and is blocking

_Covers: FR-EL29; NFR-EL4 (enforcement). Baseline is emptied by Epic 75._

### Story 74.12: Re-grade stored facts when the weights change

As the maintainer,
I want to recompute bands from stored evidence after changing a weight,
So that a mis-weighted source can be corrected as a set without touching records by hand.

**Acceptance Criteria:**

**Given** ledger rows in a non-terminal status
**When** the re-banding command runs without `--apply`
**Then** it recomputes score and band from stored evidence against the current weights and reports, per method, how many rows would change band and how many would change status, writing nothing (FR-EL30)

**Given** `--apply`
**When** it runs
**Then** it writes through the same transition rules as `recordFact`, audits each status transition with actor `reband`, and never changes a human-owned field or a `DISMISSED` row

**Given** the immutability trigger from 74.3
**When** re-banding changes a score or band
**Then** it does so by superseding the row with a new one carrying the same evidence, not by updating in place

**Given** a `--method <name>` filter
**When** supplied
**Then** only rows from that producer method are considered (FR-EL21)

**Given** a run interrupted part-way
**When** it is run again
**Then** it converges to the same result without duplicating rows

_Covers: FR-EL30, FR-EL21 (use)._

## Epic 75: Sources Report What They Saw

Each producer stops passing a model's number and reports observations through `recordFact`. One story per producer; each lands on its own and removes its own entries from the 74.11 baseline. Depends on Epic 74; story 75.7 additionally depends on Epics 69–70.

### Story 75.1: LinkedIn captures say what the profile showed

As a user capturing a LinkedIn profile,
I want the suggestion to say it came from the profile I opened myself,
So that I can tell a first-hand capture from a guess.

**Acceptance Criteria:**

**Given** a capture from the Chrome extension or the embedded tab
**When** its fields reach the ledger
**Then** each carries `linkedin.own-session-capture` (primary), plus `profile.email-match` when the profile lists an address already on the record, `linkedin.employer-and-name` when both match, or `employer-only` when only the employer matches (FR-EL15, FR59)

**Given** `LinkedInProfileLLMExtractor` and `CareerHistoryBackfillService`
**When** they produce a field or a relation
**Then** no model-reported confidence is persisted in provenance, relation properties or the suggestion row, and their 74.11 baseline entries are removed

**Given** a captured field that differs from a value the user entered
**When** it is recorded
**Then** it is refused as human-owned and the record is unchanged (74.4)

**Given** the shared extractor is edited
**When** the PR is prepared
**Then** the extension bundle is regenerated and the bundle-sync check passes

**Given** the method string
**When** rows are written
**Then** it is a stable versioned value (`linkedin_capture_v2`)

_Covers: FR-EL15, FR59._

### Story 75.2: Email and calendar suggestions cite the reply, the signature or the meeting

As a user,
I want suggestions from my mail and calendar to name what was actually seen,
So that "from Gmail" becomes "they replied from this address".

**Acceptance Criteria:**

**Given** a contact replied from an address
**When** that address is proposed
**Then** it carries `email.thread-reply` with the message id as source reference

**Given** a title or company read from a sender's own signature
**When** it is proposed
**Then** it carries `email.signature-block`, and the `detail` is a derived statement with a date, never a quoted body line (FR-EL27)

**Given** a shared calendar event
**When** attendance supports a fact
**Then** it carries `calendar.meeting-attendance`

**Given** the Epic 46 and Story 55.4 workflows and the retained header-scan paths
**When** they write
**Then** they go through `recordFact`, and their baseline entries are removed (FR-EL16)

**Given** Gmail metadata scope only
**When** a signature is not available
**Then** no `email.signature-block` evidence is fabricated; the fact rests on what was observed or is not recorded

_Covers: FR-EL16 (email and calendar kinds)._

### Story 75.3: Job-change hints show both sides of the disagreement

As a user,
I want a suspected job change to show what my record says and what the new source says,
So that it is presented as a disagreement to settle, not a fact.

**Acceptance Criteria:**

**Given** the email-domain job-change heuristic (`JobChangeHintService`)
**When** it fires
**Then** it records a `contradiction` entry plus `email.signature-block` or `email.thread-reply` evidence, with no constant 0.6 confidence, and the fact is `HELD` (FR-EL16)

**Given** the DMA snapshot diff (Story 59.3)
**When** it finds a changed employer or title
**Then** it records `dma.snapshot-field` plus `contradiction`, and never edits the record (FR80)

**Given** existing `job_change` suggestions
**When** they render
**Then** they keep their type and their card, now with band and rationale (Epic 46 / 55.6 / 59.3 contract)

**Given** a `(contact, sender_domain)` pair the user suppressed before
**When** the heuristic would fire again
**Then** it stays suppressed, through the ledger's dismissal memory or the compatibility reader

_Covers: FR-EL16 (job-change and DMA diff), FR80._

### Story 75.4: Imported fields name the card, file or snapshot they came from

As a user syncing Apple Contacts or importing a file,
I want each imported field tied to the record it came from,
So that source strength is judged the same way everywhere.

**Acceptance Criteria:**

**Given** an Apple Contacts, CSV or DMA snapshot field
**When** it is tapped into the ledger
**Then** it carries one `apple.card-field`, `csv.import-field` or `dma.snapshot-field` entry with the source-record id as source reference (FR-EL17)

**Given** survivorship source priority `manual > apple > linkedin > gmail`
**When** evidence weights for these kinds are set
**Then** a test asserts the two orderings agree, so the ledger and survivorship never rank two sources oppositely

**Given** a changed field on an Apple card
**When** the sync detects it
**Then** it is surfaced through `recordFact` and the user sees it as a proposal or a held fact (FR48)

**Given** a bulk import or sync of thousands of fields
**When** it runs
**Then** the tap batches within the engine's transaction boundaries, one failing field does not abort the batch, and the sync's existing performance tests stay within budget

**Given** the sync engine's source scoping (Story 54.0)
**When** the tap reads source records
**Then** it reads by `(source, remote_id)`

_Covers: FR-EL17, FR48._

### Story 75.5: Duplicate suggestions list the fields that matched

As a user reviewing possible duplicates,
I want to see which fields matched and which conflicted,
So that the verdict is something I can check.

**Acceptance Criteria:**

**Given** the dedup LLM prompt in `DuplicationAnalysisService`
**When** it is rewritten
**Then** the JSON contract is `is_duplicate` plus `matched_fields` and `conflicting_fields`; `confidence` is removed from the schema and from every few-shot exemplar (FR-EL18)

**Given** a model reply that still includes a `confidence` key
**When** it is parsed
**Then** the key is ignored and never read

**Given** the pair decision
**When** it is computed
**Then** matched and conflicting fields become fixed-weight evidence on the pair, the Fellegi-Sunter score stays the primary signal, and the 0.93 / 0.65 thresholds in `DeduplicationConfig.ts` are untouched

**Given** the dedup scenario fixtures
**When** they run at both the review line and the auto-merge line
**Then** no pair changes side without being listed in the PR, and the prompt eval harness (Story 51.1) shows no regression

**Given** the Inbox duplicate card
**When** it renders
**Then** merge, dismiss and defer work as before and the matched / conflicting fields appear as evidence (FR5)

_Covers: FR-EL18, FR5._

### Story 75.6: People found in my mail are kept for what the message shows

As a user,
I want a person extracted from mail kept or dropped by what the message actually contains,
So that the model's opinion of its own answer stops deciding who appears in my Inbox.

**Acceptance Criteria:**

**Given** `EntityExtractionService`
**When** it decides whether to keep an extracted entity
**Then** it bands the metadata actually present — sender address, display name, signature block, domain → company — and keeps the entity at `POSSIBLE` or above; no model-reported confidence is thresholded or stored (FR-EL19)

**Given** `SenderClassificationService`
**When** its prompt is rewritten
**Then** it returns the classification and reasoning only; `"confidence"` is removed from the schema

**Given** `ContactClassifier`'s `confidence >= 0.5` suggestion gate
**When** it is replaced
**Then** suggestion creation is decided by band, and the fixtures that sat either side of 0.5 are listed with their new outcome

**Given** a message with an address and nothing else
**When** it is extracted
**Then** the outcome is defined by the vocabulary weights and pinned by a test, not left to a default

**Given** the three files
**When** the story lands
**Then** their baseline entries are removed

_Covers: FR-EL19; plus the two out-of-inventory sites on the same path._

### Story 75.7: Agent writes say which agent, and never overwrite what I entered

As a user who lets an AI agent add and update contacts,
I want an agent's values to go through the same rules as every other source,
So that an agent can add what is missing but cannot replace what I entered or verify a fact on its own word.

**Acceptance Criteria:**

**Given** the agent catalog commands that set contact or company field values (`add-contact`, `update-contact`, from Epic 69's catalog)
**When** an agent calls one with write access on
**Then** each field value is recorded through `recordFact` with `agent.user-request`, `agent.pasted-content` or `agent.host-connector` evidence, carrying the agent id, session and command in `detail` and source reference (FR-EL20, Assistant PRD FR-8)
**And** a static test finds no agent command writing a contact field by any other path

**Given** an agent `update-contact` on a field the user entered or pinned
**When** it runs
**Then** that field is refused as human-owned and unchanged, the other fields in the same call are processed, and the response tells the agent which fields were refused and why

**Given** an agent `update-contact` on a field that holds a source-provided value
**When** it runs
**Then** the agent's value is `PROPOSED` for the user, not applied — agent evidence is never primary, so it cannot band `VERIFIED` (asserted for every agent kind alone and in combination)

**Given** an agent `add-contact`
**When** the contact is new
**Then** the contact is created as today and each supplied field has a ledger row with agent evidence, so the badge on the contact page names the agent (74.9)
**And** a `duplicates_found` response still creates nothing

**Given** a value the user dismissed
**When** an agent supplies it
**Then** it is refused by dismissal memory (Assistant PRD FR-25)

**Given** the agent's response envelope
**When** fields were proposed or refused rather than applied
**Then** it reports per field `applied`, `proposed` or `refused` with a stable code, so an agent does not report success for a value that is waiting in the Inbox

**Given** Epic 71's undo of an agent write (FR-AG17)
**When** it runs after this story
**Then** it reverses the ledger rows the write created along with the field values

**Given** the headless and MCP processes
**When** they handle an agent write
**Then** `recordFact` runs in the main process on the single writer (AD-2, AD-14); a headless read-only session never reaches it

**Given** pasted content
**When** `detail` is written
**Then** it describes the origin and never quotes the pasted text (FR-EL27)

**Depends on:** Epic 69 (agent command catalog and enforcement wrapper) and Epic 70 (writes through the running app). Not startable before them.

**Not covered — recorded gap:** the Assistant PRD's propose-rights flow (FR-4 propose contact, FR-5 propose batch with "possible duplicate of X") has no epic in any program as of 2026-10-03; Epics 69–73 deliver direct agent writes only. When that flow is planned, its proposals enter through `recordFact` exactly as above and need no further ledger work.

_Covers: FR-EL20; Assistant PRD FR-8, FR-25 (agent side). Assistant PRD FR-4 / FR-5: ledger side ready, entry point unplanned._

### Story 75.8: Private categories of information never reach a record

As a privacy-conscious user,
I want health, politics, religion and similar details dropped even when a source volunteers them,
So that my CRM holds business context and nothing I would not want kept.

**Acceptance Criteria:**

**Given** an extraction or proposal containing special-category data — health, political opinion, religion, sexual orientation, ethnicity, trade-union membership
**When** it passes the validator
**Then** that content is dropped before it reaches the ledger, a field or an observation (FR-EL26)

**Given** content outside business context (anything other than name, title, employer, tenure, seniority, public profile, public news)
**When** it is validated
**Then** it is dropped the same way

**Given** a drop
**When** it is audited
**Then** the entry records that a drop happened and the producer method, and never the content or a hash of it

**Given** the validator
**When** it runs
**Then** it is a deterministic rule on the write path and does not depend on a model following a prompt instruction; prompt-level instructions may exist in addition

**Given** every producer story in this epic that writes through `recordFact`
**When** it writes
**Then** it passes through the validator, with one test per producer using a fixture that volunteers a special-category detail

**Given** a legitimate business value that resembles a category term (an employer in healthcare, a title at a union or a political body)
**When** it is validated
**Then** it is kept, with fixtures pinning these cases

_Covers: FR-EL26._

### Story 75.9: People I mention in chat are kept for what I said

As a user adding contacts through the AI chat,
I want what the chat extracts judged by what my message contains,
So that the chat follows the same rule as every other source.

**Acceptance Criteria:**

**Given** the extraction prompt in `ChatEnhancedExtraction`
**When** it is rewritten
**Then** it no longer asks the model for a `confidence` number, and the parsed type has no such field

**Given** an entity extracted from a chat message
**When** `ChatExtractionService` decides what to offer
**Then** it uses the fields actually present in the user's message; nothing is thresholded on a model-reported number

**Given** a model reply that still includes a `confidence` key
**When** it is parsed
**Then** the key is ignored

**Given** the chat confirmation flow
**When** the user confirms an extracted contact
**Then** the values are written as the user's own decision (`manual` source), as today — the user typed and confirmed them

**Given** `ChatExtractionService`'s duplicate-match threshold
**When** the gate runs
**Then** it is untouched and not flagged: it is a computed match score, not a model's self-assessment

**Given** the chat extraction tests and the prompt eval harness
**When** they run
**Then** extraction outcomes on the existing fixtures are unchanged or the differences are listed in the PR

**Given** the file
**When** the story lands
**Then** its baseline entry is removed

_Covers: NFR-EL4 (chat extraction site)._

### Story 75.10: No model-graded number is left in the pipeline

As a user,
I want the last self-graded confidence site closed,
So that the rule is enforced everywhere it is claimed, with no exceptions.

**Acceptance Criteria:**

**Given** the 74.11 baseline after 75.1–75.9
**When** this story lands
**Then** it is empty, the baseline mechanism is deleted, and the gate becomes a plain check with no exemption list (decided 2026-10-03)

**Given** new suggestions
**When** they are created
**Then** `ai_suggestions.confidence` is no longer written; readers that still display it take band and score from the ledger

**Given** the `legacy.confidence` kind
**When** production code is swept
**Then** only the 74.6 backfill emits it

**Given** a later change that needs a model-reported number as a decision input
**When** it is proposed
**Then** the gate fails and there is no list to add it to; the gate's failure message says so

_Covers: NFR-EL4 (invariant closed), FR-EL29 (final form)._

## Epic 76: Fill Empty Fields for Me

An opt-in for users who want empty fields filled from well-supported proposals, with every fill audited and undoable, and a lock for users who want to review everything. The default is unchanged. Depends on Epic 74; independent of Epic 75.

### Story 76.1: Choose how empty fields get filled

As a user,
I want to choose between confirming everything, filling empty fields automatically, or manual review only,
So that the app matches how much I want to be asked.

**Acceptance Criteria:**

**Given** Settings → AI
**When** the user opens it
**Then** three radio options are shown with the copy from UX-DR-EL4 — "Confirm everything", "Fill empty fields automatically (you can undo any fill)", "Manual review only" — keyboard operable, with en/fr keys (NFR-EL7)

**Given** a fresh install or an existing install with no stored value
**When** the setting is read
**Then** it is `confirm everything` (AD-10, FR34), and a test reads the setting from the code path that consumes it, not only from the seed

**Given** the user changes the mode
**When** it is saved
**Then** the change is audited, takes effect on the next `recordFact` call, and applies nothing retroactively in this story

**Given** `manual review only`
**When** any fact arrives, including `VERIFIED`
**Then** it is `PROPOSED` or `HELD`, never applied without the user

**Given** the first-run onboarding callout
**When** it renders
**Then** it keeps "You decide what enters your graph" and names the current mode

**Given** the setting channel
**When** it is added
**Then** it is factory-registered and Zod-validated, with the vocabulary test using the values the writer actually stores

_Covers: FR-EL10 (setting), FR34; UX-DR-EL4; NFR-EL7._

### Story 76.2: Empty fields fill themselves when the evidence is strong

As a user who opted in,
I want a well-supported value to land in an empty field without a click,
So that my contacts fill in while I work.

**Acceptance Criteria:**

**Given** mode `auto-fill blanks` and a field with no human value and no applied fact
**When** a fact at `PROBABLE` or above arrives
**Then** `recordFact` applies it in the same transaction as any other apply, with actor `auto-fill` (FR-EL10)

**Given** a field that already has a value
**When** a non-`VERIFIED` fact arrives in any mode
**Then** it waits for the user; auto-fill never replaces

**Given** a `HELD` fact, a human-owned field, or a dismissed value
**When** auto-fill is on
**Then** the 74.4 rules win and nothing is filled

**Given** an automatic fill at `PROBABLE`
**When** it commits
**Then** `last_verified_at` is not written (Story 55.1 contract) and `kg:change` is broadcast

**Given** two proposals for the same blank field arriving together
**When** they are recorded
**Then** the first eligible one is applied and the other is settled or left pending by the 74.4 rules, with the same result regardless of arrival order within a tick

**Given** mode `confirm everything`
**When** the same fact arrives
**Then** it is `PROPOSED`, as before

_Covers: FR-EL10 (behaviour), FR34 (default preserved)._

### Story 76.3: Suggestions already waiting catch up after I opt in

As a user who just switched on automatic fill,
I want proposals already waiting for empty fields to be applied,
So that I do not have to approve the backlog by hand.

**Acceptance Criteria:**

**Given** pending proposals whose field is still blank
**When** the sweep runs under `auto-fill blanks`
**Then** each eligible one is applied through `recordFact` and competing proposals for that field are settled (FR-EL13)

**Given** a pass
**When** it finishes
**Then** it has scanned at most 500 rows, and reports `applied`, `settled` and `unscanned` counts to the audit log; it never claims completion while `unscanned` is above zero (NFR-EL5, FR38)

**Given** the sweep
**When** it is scheduled
**Then** it is a domain scheduler in the pattern of the existing auto-sync schedulers, never runs during sign-in or app start, and introduces no generic job table (AD-19)

**Given** a sweep interrupted or run twice
**When** it resumes
**Then** no field is filled twice and no row is duplicated

**Given** any other mode
**When** the tick fires
**Then** the sweep does nothing

**Given** 2 000 pending proposals
**When** they are swept across passes on the reference machine
**Then** total processing time is under 2 s and the main process event loop is not blocked beyond the existing budget (NFR-EL8)

**Given** proposals for different fields of one contact
**When** one fails to apply
**Then** the others are still processed

_Covers: FR-EL13, FR61; NFR-EL5, NFR-EL8 (sweep)._

### Story 76.4: Undo any automatic fill

As a user,
I want to see every automatic fill and reverse it,
So that opting in never costs me control.

**Acceptance Criteria:**

**Given** an automatic fill
**When** it appears in the audit log viewer
**Then** the row reads "Filled <field> on <contact> from <kind label>" with an Undo action that has an accessible name including the field and contact (UX-DR-EL8, FR38)

**Given** the user chooses Undo
**When** it commits
**Then** the field is cleared, the ledger row returns to `PROPOSED` with `decided_by = user-undo`, the provenance row is removed, and the change is audited and broadcast

**Given** a row marked `user-undo`
**When** the sweep runs or the same value is observed again
**Then** it is not auto-filled again; it stays in the Inbox for an explicit decision

**Given** the user edited the field after the fill
**When** they choose Undo on the old fill
**Then** the undo is refused with an explanation and the edit is kept

**Given** a fill later superseded by a `VERIFIED` fact
**When** the audit row is shown
**Then** Undo is not offered for the superseded fill

**Given** the audit viewer filters
**When** the user filters by automatic fills
**Then** only those rows are listed

_Covers: FR-EL10 (reversibility), FR38; UX-DR-EL8._

## Final Validation (2026-10-03)

- **FR coverage:** FR-EL1–FR-EL30 each appear in at least one story's _Covers_ line; inherited anchors FR5, FR34, FR38, FR48, FR59, FR61, FR69, FR80 and Assistant PRD FR-4, FR-5, FR-8, FR-25 likewise. NFR-EL1–11 and UX-DR-EL1–8 are each named in a story.
- **Tables:** one new table, created by the first story that needs it (74.3). No story creates schema for a later one.
- **Dependencies:** no story depends on a later story in its epic. Epic 75 and Epic 76 depend on Epic 74 only and not on each other. One cross-program dependency is declared: 75.7 on Epics 69–70 (agent command catalog, writes through the running app).
- **File churn:** `recordFact` is written in 74.4 and extended once, in 76.2, behind the setting from 76.1. Producers are touched once each, in Epic 75.
- **Counts:** Epic 74 — 12 stories · Epic 75 — 10 stories · Epic 76 — 4 stories · 26 total.

**Product-owner decisions (2026-10-03)** — the four items left open at authoring, all closed:

1. **Agent writes (75.7).** Re-scoped from the unplanned propose-rights flow to the direct agent writes Epics 69–71 deliver: they go through `recordFact`, so an agent cannot overwrite a human-owned value. The Assistant PRD's FR-4 / FR-5 propose flow remains without an epic and is recorded in 75.7 as a gap.
2. **Initial weights.** Approved as drafted; the table and worked examples are in 74.1.
3. **_Dismiss both_ (74.8).** Dismisses both proposed values and leaves the field untouched. No Inbox action clears a field.
4. **Exemptions (74.11, 75.9, 75.10).** None. `ChatEnhancedExtraction` is converted by the new story 75.9; `CompanyDeduplicationService` is a computed score and out of the gate's scope.

**Still open, outside this program:** the Assistant PRD "Proposal-First Agent Writes" section (FR-4 to FR-10) has no epic.
