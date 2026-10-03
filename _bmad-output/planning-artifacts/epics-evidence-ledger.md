---
stepsCompleted: [1, 2]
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
- FR-4 / FR-5 (Assistant PRD): Epic 75 — agent proposals enter through `recordFact` with agent evidence kinds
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
