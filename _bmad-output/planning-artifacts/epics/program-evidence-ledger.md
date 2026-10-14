---
stepsCompleted: [1, 2, 3, 4]
epicCount: 3
storyCount: 24 # 12 / 7 / 5; three Epic 75 stories moved to the Deferred section 2026-10-03
program: 'evidence-ledger'
epicNumberCeiling: 73 # verified 2026-10-02: epics/index.md (68), sprint-status.yaml (68), git log --grep=epic- (65), epics-ai-agent-cli.md (73 — Epics 69–73 authored 2026-09-25/30, not yet in index.md or sprint-status.yaml); 63 and 68 are retained gaps — first new epic is 74
inputDocuments:
  - _bmad-output/planning-artifacts/prds/prd-PersonalFlow-2026-01-28/prd.md
  - _bmad-output/planning-artifacts/prds/prd-PersonalFlow-2026-09-08/prd.md
  - _bmad-output/planning-artifacts/architecture.md
  - _bmad-output/planning-artifacts/ux-designs/ux-PersonalFlow-2026-01-30/ux-design-specification.md
  - _bmad-output/planning-artifacts/epics/program-architecture-remediation.md
  - docs/05-implementation/2026-07-09-survivorship-at-read-design.md
  - docs/05-implementation/2026-07-07-source-record-layer-design.md
  - https://github.com/trycompai/crm (apps/agent/agent/lib/evidence.ts, lib/facts.ts, skills/evidence.md, skills/identity-matching.md, skills/data-boundaries.md — reviewed 2026-10-02)
partyReview: '2026-10-03 party mode (Mary, John, Sally, Winston, Amelia), revised on top of fa9c087d2. Product-owner rulings: (1) the ledger ADVISES survivorship and never writes a displayed value; (2) a job change counts as a fill, under one switch, apply what is verified; (3) FR80 amended: never silent = off by default, opt-in, audited, reversible; (4) evidence vocabulary SPLIT into identity and field evidence; (5) legacy pending suggestions below the POSSIBLE floor are DROPPED, counted and audited; (6) FR-EL18 / FR-EL19 leave this program for a follow-on epic.'
uxContractNote: 'ux-designs/ux-PersonalFlow-2026-01-30/audit-2026-08-14 contains only WCAG audit artefacts (no DESIGN.md / EXPERIENCE.md spine); the legacy ux-design-specification.md is the UX contract for this run.'
shardedAt: '2026-10-08'
shardedFrom: '_bmad-output/planning-artifacts/epics-evidence-ledger.md@f41f55a07'
epicFiles:
  - ./epic-74-suggested-facts-show-evidence.md
  - ./epic-75-sources-report-what-they-saw.md
  - ./epic-76-verified-changes-apply-themselves.md
---

# PersonalFlow - Epic Breakdown — Evidence Ledger program

## Overview

This document provides the complete epic and story breakdown for the **Evidence Ledger** program of PersonalFlow, decomposing the requirements from the product PRD, the Assistant Front-End PRD (2026-09-08), the UX Design specification, the Architecture spine, the shipped Epic 52 / 55 / 59 designs and the trycompai/crm reference into implementable stories.

**Program intent.** Replace every self-graded confidence number in the suggestion pipeline with _observed evidence_: a producer (LinkedIn capture, email metadata, Apple Contacts, CSV, DMA snapshot, an AI agent) reports what it saw from a closed vocabulary of evidence kinds; a deterministic ledger prices the evidence and bands the fact, and one write path records it as a banded **candidate**. The Story 52.5 survivorship engine stays the only decider of displayed values and the only writer of `entity_field_provenance`; the ledger advises it. Three rules a prompt cannot enforce move into that write path: never overwrite a human-owned value, never re-offer a value the user dismissed, never write without a primary source. Reference: trycompai/crm `lib/evidence.ts` + `lib/facts.ts` (reviewed 2026-10-02).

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
- FR80 (PRD, **amended 2026-10-03**): DMA snapshots are diffed locally into job changes. "Never silent edits" means: automatic application is off by default, enabled only by the user's explicit opt-in, audited, and reversible. Without the opt-in, DMA job changes remain suggestions. Recorded in the PRD addendum the same day.
- FR-4 / FR-5 (Assistant PRD): an Assistant Host with propose rights submits contacts as Proposals into the Suggestions Inbox; a Proposal whose duplicate score reaches the review threshold is shown as "possible duplicate of X".
- FR-8 (Assistant PRD): Provenance (host, session, tool, origin: user request / pasted content / Host Connector) on every agent write, visible on the contact detail page.
- FR-25 (Assistant PRD): the dismissed blocklist survives Gmail retirement and is applied to agent Proposals.

**A. Evidence vocabulary and deterministic scoring (trycompai `evidence.ts`, `skills/evidence.md`)**

- FR-EL1: A fact proposal — one candidate value for one field of one entity — carries a list of **evidence entries**. Each entry names an evidence **kind** from a closed vocabulary, a human-readable `detail` written for the user ("their LinkedIn profile, captured 2 Oct, lists this address"), and an optional source reference (URL, source-record id, message id). No producer, human or model, may submit a numeric confidence with a fact.
- FR-EL2: The evidence vocabulary is closed, versioned, held in one config module, and **split in two** (ruling 2026-10-03, "who is not what"):
  - **Identity evidence** answers "is this source about _this_ person?": `profile.email-match`, `email.thread-reply` (each establishes identity alone), `linkedin.employer-and-name`, `calendar.meeting-attendance`, `search.cites-profile`, `handle.name-form`, `employer-only` (supporting only). It is recorded once per source, feeds the Story 52.3 matcher, and is never a value candidate.
  - **Field evidence** answers "how much do we trust _this value_?": `linkedin.own-session-capture`, `apple.card-field`, `dma.snapshot-field`, `email.signature-block` (primary-eligible), `csv.import-field`, `web.cited-claim`, `agent.user-request`, `agent.pasted-content`, `agent.host-connector`, `legacy.confidence` (never primary), and `contradiction`.
  - A field entry is **primary** only when its kind is primary-eligible **and** the identity verdict for its source passes. The verdict passes on an identity entry that establishes identity alone, or when the user tied the source to this contact (a capture opened from the contact, a `keep_together` rule, a source record aggregated to the contact by Story 52.2). The producer never sets the flag, so a colleague's title cannot land on a customer's record.
- FR-EL3: A pure, deterministic scorer combines the value's field entries and the identity entries of their sources (each identity entry counted once per source) as noisy-OR (`1 − Π(1 − wᵢ)`), caps the result at a ceiling, and assigns a **band**: `VERIFIED` (score ≥ 0.85 **and** at least one primary kind), `PROBABLE` (≥ 0.55), `POSSIBLE` (≥ 0.30), or none. Two observations from the same page are one entry, not two.
- FR-EL4: A `contradiction` entry (two current sources disagree on the same field) caps the score at 0.45. Holding is not a ledger status: a proposal carrying a `contradiction` makes the field's survivorship outcome `needs_manual`, which the held-fact card renders (FR-EL23). A newer observation of a changed value (a DMA snapshot showing a new employer) is a change, not a contradiction.
- FR-EL5: The scorer returns a one-sentence rationale assembled from the evidence labels ("Their own email signature says so and a cited web source states it") that the Inbox and the provenance badge display verbatim (FR69).

**B. The fact ledger and the single write path (trycompai `facts.ts`)**

- FR-EL6: An append-only **fact ledger** satellite table records every fact proposal: entity, field, value as the source said it, evidence JSON, score, band, status (`ACCEPTED · PROPOSED · DISMISSED · SUPERSEDED`; `ACCEPTED` means accepted into the survivorship candidate pool, and what is displayed remains survivorship's decision), method, source reference, originating run or session id, `observed_at`, `decided_by`, `decided_at`, `superseded_at`. Rows are never updated except for status transitions (NFR-S9).
- FR-EL7: **The ledger advises; it never decides.** Survivorship reads `ACCEPTED` rows as `FieldCandidate`s carrying their band, and the `single` strategy orders candidates by pin > `manual` source > band > source priority > `observed_at` recency (unbanded candidates rank below `POSSIBLE`). `recordFact` never writes `entities.properties` or `entity_field_provenance`; survivorship stays the single value decider and provenance writer (Story 52.5 AC4; no second decider). The one graph write an acceptance causes is the `works_at` transition for an employer fact (FR-EL31), through the existing employment writer.
- FR-EL8: One function — `recordFact` — is the only path by which a producer-sourced value reaches a contact field or the Inbox. It enforces, in order: empty value → not stored; no band → not stored, with the reason returned to the producer; a `DISMISSED` row with the same canonical value → refused ("a person already dismissed this exact value"); an `ACCEPTED` row with the same canonical value → no-op; a **human-owned** field (pinned, or whose current winner came from the `manual` source) → refused unless the user edits it; `VERIFIED` under the _apply what's verified_ mode (FR-EL10) → `ACCEPTED`, superseding prior `ACCEPTED` / `PROPOSED` rows for that field; otherwise → `PROPOSED` for the user, refused if the same canonical value is already pending. The user approving a proposal makes it `ACCEPTED` with `decided_by = user`; it keeps its producer source and does not make the field human-owned.
- FR-EL9: Values compare **canonically**: trimmed, whitespace-collapsed, lower-cased; `http(s)` URLs compare by host + path with `www.`, scheme, trailing slash and query dropped and `twitter.com` read as `x.com`. The stored value is always what the source said; only the comparison normalises.
- FR-EL10: **Apply what's verified.** One per-user setting with three positions: `confirm everything` (AD-10 / FR34 default), `apply what's verified` (Networker persona), `manual review only` (Privacy-Conscious persona, UX spec §133). Under _apply what's verified_, a `VERIFIED` fact is accepted without a click, including one that replaces a non-human value and including a job change (FR-EL31); `PROBABLE` and below always wait for the user. The band decides, not whether the field is empty. Every acceptance without a click is audited and reversible, and human-owned values are never replaced.
- FR-EL11: **Generic dismissal memory.** Dismissing a proposal records `(entity, field, canonical value)` as `DISMISSED` in the ledger; the write path never re-offers it, for every suggestion type. This generalises `job_change_hint_suppressions` (55.6) and the dismissed-email blocklist (`SuggestionBlocklistService`, Assistant PRD FR-25), which remain as compatibility readers until migrated.
- FR-EL12: Accepting one proposal **settles** the other pending proposals for the same field (`SUPERSEDED`), so accepting one never reveals the next offer for the same blank.
- FR-EL13: A dispatch-tick sweep (`sweepVerifiedFacts`) accepts, under _apply what's verified_, every pending proposal that has reached `VERIFIED` (after re-banding, a new observation, or the user switching modes), scans a bounded number of rows per pass, and reports `accepted`, `settled` and `unscanned` counts rather than claiming a clean sweep (AD-19 domain scheduler, no generic job table).
- FR-EL14: `lastEmployerChange(entityId)` and, generally, "what changed and when" for any field are ledger queries (`SUPERSEDED` → `ACCEPTED` pairs: what sources offered and what was decided), feeding the career timeline and the Freshness Cockpit without a diff pass.

**C. Producers report evidence, not confidence**

- FR-EL15: The LinkedIn capture path (Chrome extension + embedded tab, FR59) emits `linkedin.own-session-capture` field evidence per value, and once per capture the identity evidence it observed: `profile.email-match` when the profile lists an address already on the record, `linkedin.employer-and-name` when both match, `employer-only` when only the employer matches. The LLM extractor's numeric confidence is no longer persisted anywhere.
- FR-EL16: Email-metadata producers (Epic 46 / 55.4 workflows and the retained header-scan paths) emit identity evidence `email.thread-reply` (the contact replied from that address) and `calendar.meeting-attendance`, and field evidence `email.signature-block` (title / company from their own signature). The email-domain job-change heuristic (55.6) emits a `contradiction` entry plus its evidence instead of a constant confidence. The DMA diff (59.3) emits `dma.snapshot-field` on the changed employer and title, with no `contradiction`, because a newer snapshot is a change (FR-EL4).
- FR-EL17: Apple Contacts, CSV import and DMA snapshot taps emit one `apple.card-field` / `csv.import-field` / `dma.snapshot-field` entry per field, carrying the source-record id as the source reference, so survivorship source priority (52.5) and evidence weighting agree on which source is stronger.
- FR-EL18 (**moved out of this program 2026-10-03**, see Deferred): The dedup LLM verdict (`DuplicationAnalysisService`) is consumed as a **boolean plus matched / conflicting field lists** that become evidence entries with fixed weight on the pair decision; the model's `confidence` field is removed from the JSON contract. The Fellegi-Sunter score remains the primary signal; the auto-merge / review thresholds in `DeduplicationConfig.ts` are unchanged.
- FR-EL19 (**moved out of this program 2026-10-03**, see Deferred): `EntityExtractionService` stops thresholding on model-reported confidence; an extracted entity is kept when its evidence (metadata fields actually present: sender address, display name, signature block, domain → company) bands at `POSSIBLE` or above.
- FR-EL20: Agent Proposals (Assistant PRD FR-4 / FR-8) arrive with `agent.user-request`, `agent.pasted-content` or `agent.host-connector` evidence. The host supplies identifiers only (host, session, tool); PersonalFLOW renders `detail` from a template ("Proposed by Claude Desktop from pasted content, session 4f2a"), so untrusted host text is never shown in a trusted evidence frame. None of these kinds is primary, so an agent proposal can never band `VERIFIED` on its own; it is applied only through the user's decision or a later primary observation.
- FR-EL21: Each producer tells the ledger its **method** (a stable string such as `linkedin_capture_v2`, `email_signature_v1`) so a mis-weighted producer can be re-banded or rolled back as a set.

**D. Review surfaces (UX spec SuggestionsInbox, ProvenanceBadge)**

- FR-EL22: Inbox cards show the band as a labelled chip (never colour alone), the rationale sentence, and an evidence tooltip listing each entry's label, `detail` and source link; sorting "highest confidence first" (UX spec §133) becomes band then score.
- FR-EL23: A field whose survivorship outcome is `needs_manual` renders as a two-value **held** card ("LinkedIn says Head of Security at Acme · their 14 July signature says VP Security at Fernhill") with _keep current_, _use this_, _dismiss both_; resolving writes the chosen value as a user decision (`manual` source) and settles the rest.
- FR-EL24: The contact-detail `ProvenanceBadge` (UX spec P0) shows, for a producer-sourced field, the band, the rationale and the evidence list; for a user-entered or pinned field it shows "Manual entry · pinned", and for a field with a `PROPOSED` row waiting or a `needs_manual` outcome it shows a dot linking into the Inbox filtered to that contact and field.
- FR-EL25: Dismissing from any surface offers an optional reason (free text, ≤ 120 chars) stored on the `DISMISSED` row and shown if the same value is later observed again from a new source.

**E. Guardrails and migration**

- FR-EL26: A **record-content rule**: extraction and proposal validators drop special-category personal data (health, political opinion, religion, sexual orientation, ethnicity, trade-union membership) and anything outside business context (name, title, employer, tenure, seniority, public profile, public news) regardless of what a source volunteers; the audit log records that a drop happened and the producer, never the content (trycompai `skills/data-boundaries.md`; UX spec Privacy-Conscious persona).
- FR-EL27: Evidence `detail` text is written for the user and must not quote email bodies or pasted content; producers pass derived statements ("their signature on 14 July reads …"). The validator applies a per-kind policy: producer kinds allow one line of at most 240 characters; agent kinds accept no free text and are rendered from a template (FR-EL20).
- FR-EL28: **Migration.** Existing `entity_field_provenance` rows become `ACCEPTED` ledger rows and pending `ai_suggestions` rows become `PROPOSED` ledger rows, each with a single `legacy.confidence` evidence entry whose weight maps from the stored number and which is **not primary**, so no backfilled fact can band `VERIFIED` and nothing already on a record is removed. Pending suggestions whose mapped score is **below the `POSSIBLE` floor are deleted**, not archived (ruling 2026-10-03): the migration runs only after the pre-migration backup and writes the dropped count per suggestion type to the audit log. `job_change_hint_suppressions` and the dismissed-email blocklist are copied into `DISMISSED` rows. The migration is idempotent and self-contained (AD-17), and reversible **except** for the dropped suggestions, which `down()` cannot restore.
- FR-EL29: A CI gate (AD-20) fails when any producer passes a numeric `confidence` into `recordFact`, into the ledger repository, or into `ai_suggestions.confidence` for a new suggestion, and when a model prompt contract requests a confidence field.
- FR-EL31: **A job change is a fill.** Employer is a fact whose value is a company. Accepting it, by the user or under _apply what's verified_, performs a `works_at` transition through the existing employment writer: the current relation is closed (`is_current = 0`, end date set) and the new one opened, in one transaction, with `kg:change` broadcast. The company name is resolved to a company entity through the existing company matcher; an automatic acceptance never creates a company or picks between candidates. The undo reverses both halves in one transaction and ships with the transition.
- FR-EL32: **DMA feeds verified job changes.** A DMA-observed employer change is recorded with `dma.snapshot-field` evidence on a source record aggregated to the contact, so it is primary. When it bands `VERIFIED`, _apply what's verified_ applies it and the career feed shows "Ravi moved to DataFlow · from his own LinkedIn · Undo". Outside the EEA / CH, or without DMA, the same path is fed by other primary field evidence.
- FR-EL33: The fill setting states what currently feeds it, per region and connection ("LinkedIn data portability: not available in your region"); a mode whose feeds are all unavailable says so rather than showing a silent switch.
- FR-EL30: The ledger repository exposes **re-banding**: a maintenance command recomputes score and band for every non-terminal row from its stored evidence against the current weights, reports rows that would change status, and applies only with `--apply`; status transitions it causes are audited.

### NonFunctional Requirements

- NFR-EL1: Scoring and banding are pure functions of (evidence list, weights config): no network, no model, no clock, no database read. The same evidence always yields the same band (NFR-R3: AI model absence cannot block the ledger).
- NFR-EL2: Weights, floors, ceiling and contradiction cap live in one `as const` config module (`evidenceConfig.ts`), with units and rationale inline; no magic number appears at a call site.
- NFR-EL3: `recordFact` runs inside one `withTransaction` on the single writer (AD-2, NFR-D1): ledger row, supersessions, the `works_at` transition when there is one, and cache invalidation commit or roll back together.
- NFR-EL4: No LLM-authored number is persisted as a decision input anywhere in the suggestion, provenance or dedup pipelines after this program (NFR-EL4 is the invariant FR-EL29 gates). With FR-EL18 / FR-EL19 deferred, this program closes it everywhere except the four deferred sites; the deferred epic closes the rest.
- NFR-EL5: The verified-fact sweep is a domain scheduler (AD-19), bounded to 500 rows per pass, idempotent, and never runs inside sign-in or app start; it reports counts to the audit log (FR38).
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
- AD-10: default behaviour stays "confirm before graph write"; FR-EL10's _apply what's verified_ is an explicit, audited, reversible, per-user opt-in and does not change the default. FR80 is amended to the same definition of "never silent".
- AD-16: an applied or superseded fact broadcasts `kg:change` for the entity so open views refresh.
- AD-17: schema changes are migrations in `src/database/migrations/`; the backfill (FR-EL28) is self-contained native ESM and idempotent.
- AD-19: the verified-fact sweep is a domain scheduler, not a generic job table; the withdrawn `JobSchedulerService` must not return.
- AD-20: FR-EL29's gate joins the existing architecture CI gates.
- Story 52.5 contract: the survivorship engine remains the single value decider at read and the only writer of `entity_field_provenance`; ledger `ACCEPTED` rows are `FieldCandidate`s with a band, ordered pin > `manual` > band > source priority > recency; pins still short-circuit everything.
- Story 52.4 contract: dedup thresholds stay in `DeduplicationConfig.ts` (0.93 / 0.65); this program changes what feeds the pair score, not the thresholds.
- Story 55.1 contract: `last_verified_at` is written only by real verification events; a `VERIFIED` acceptance whose primary entry is `linkedin.own-session-capture` or `dma.snapshot-field` qualifies; nothing below `VERIFIED` does.
- Epic 46 / 55.6 / 59.3 contracts: existing `job_change` suggestions keep their type and inbox card; they gain evidence and lose the constant confidence.
- Epic 59 contract: Story 76.5 (DMA feed) depends on Stories 59.1–59.4 leaving review; 59.1 AC1 waits on LinkedIn business verification, a human action. Every other Epic 76 story stands without DMA.
- Repository coverage gate: every new repository class needs a test (`check:repo-coverage`).

### UX Design Requirements

From `ux-design-specification.md` (legacy whole document; no DESIGN.md / EXPERIENCE.md spine exists for 2026-08-14):

- UX-DR-EL1: **SuggestionsInbox** (P2 component, §2187) sorts by band then score, shows a band chip with text label, and supports batch approve / dismiss within a band ("approve all PROBABLE").
- UX-DR-EL2: **ProvenanceBadge** (P0, §2024) gains a band + rationale popover for producer-sourced fields and a "pending proposal" affordance that deep-links into the Inbox filtered to the field.
- UX-DR-EL3: **Held-fact card**: a new inbox card variant showing both values side by side with their evidence, three actions, and a keyboard path; the 200 ms slide-out / collapse on resolve (§560) applies.
- UX-DR-EL4: **Fill-mode setting** in Settings → AI with three radio options and persona-matched copy: "Confirm everything", "Apply what's verified (you can undo any change)", "Manual review only"; each mode lists its current feeds and whether each is available (FR-EL33); the first-run onboarding callout keeps "You decide what enters your graph" and names the current mode.
- UX-DR-EL5: **Evidence tooltip / popover**: the closed state is **one sentence**, the strongest entry ("From their own signature, 14 July"); expanding shows each entry as label + detail + source link, in the order primary → supporting → contradiction; detail text is the producer's user-facing sentence, never a key or a number.
- UX-DR-EL6: NFR-A5 — band is conveyed by label and icon, never colour alone; held facts use an icon distinct from "pending".
- UX-DR-EL7: Data-provenance on timeline items (§1304, §1609) shows the evidence kind label ("From LinkedIn capture", "From their signature") instead of the bare source name where a ledger row exists.
- UX-DR-EL8: Audit log viewer rows for acceptances without a click read "Applied <field> on <contact> from <kind label> (undo)"; job changes read "<contact> moved to <company> · from <kind label> (undo)". Undo returns the ledger row to `PROPOSED`; for a job change it reverses the `works_at` transition (FR-EL31).
- UX-DR-EL9: **Career feed entry** for an applied job change: one line with the source and Undo, no Inbox visit needed.

### FR Coverage Map

**Inherited anchors**

- FR5 (PRD): Epic 74 — dedup suggestions keep merge / dismiss / defer; band + rationale displayed on the card
- FR34 (PRD): Epic 74 (write path defaults to PROPOSED) · Epic 76 (default "confirm everything" preserved)
- FR38 (PRD): Epic 74 — every ledger transition audited · Epic 76 — automatic-acceptance audit rows with undo
- FR48 (PRD): Epic 75 — Apple Contacts change detection emits `apple.card-field` evidence
- FR59 (PRD): Epic 75 — LinkedIn own-session capture as primary evidence
- FR61 (PRD): Epic 76 — verified changes apply themselves, job changes on the career feed; Epic 74 — `lastEmployerChange` feeds the Freshness Cockpit
- FR69 (PRD): Epic 74 — band chip + rationale sentence on Inbox and ProvenanceBadge
- FR80 (PRD, amended): Epic 75 — DMA diff emits `dma.snapshot-field` evidence · Epic 76 — opt-in, audited, reversible automatic application (76.5)
- FR-4 / FR-5 (Assistant PRD): Epic 75 — ledger side only (75.7): agent values enter through `recordFact` with agent evidence kinds; the propose-rights entry point itself has no epic in any program (gap recorded in 75.7)
- FR-8 (Assistant PRD): Epic 75 — host / session / tool carried as identifiers; detail rendered from a template
- FR-25 (Assistant PRD): Epic 74 — dismissed-email blocklist migrated into generic dismissal memory

**Program FRs**

- FR-EL1: Epic 74 — evidence entries on every fact proposal, no numeric confidence accepted
- FR-EL2: Epic 74 — closed, versioned vocabulary split into identity and field evidence; primary derived from the identity verdict
- FR-EL3: Epic 74 — deterministic noisy-OR scorer and bands
- FR-EL4: Epic 74 — contradiction caps the band; holding is survivorship's `needs_manual`
- FR-EL5: Epic 74 — rationale sentence from evidence labels
- FR-EL6: Epic 74 — append-only fact ledger table
- FR-EL7: Epic 74 — ledger rows advise survivorship as banded candidates; survivorship stays sole decider
- FR-EL8: Epic 74 — `recordFact` decision table
- FR-EL9: Epic 74 — canonical value comparison
- FR-EL10: Epic 76 — _apply what's verified_ setting
- FR-EL11: Epic 74 — generic dismissal memory
- FR-EL12: Epic 74 — accepting one proposal settles the rest for the field
- FR-EL13: Epic 76 — bounded verified-fact sweep reporting counts
- FR-EL14: Epic 74 — field-change history as a ledger query
- FR-EL15: Epic 75 — LinkedIn capture emits evidence kinds
- FR-EL16: Epic 75 — email metadata, job-change hint and DMA diff emit evidence kinds
- FR-EL17: Epic 75 — Apple / CSV / DMA taps emit per-field source evidence
- FR-EL18: Deferred (D.1) — dedup LLM verdict becomes evidence
- FR-EL19: Deferred (D.2) — email entity extractor bands on evidence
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
- FR-EL31: Epic 76 (76.1) — job change as a fill: `works_at` transition and its undo
- FR-EL32: Epic 76 (76.5) — DMA as the verified employer feed
- FR-EL33: Epic 76 (76.2) — the setting states its feeds and their availability

**NFR placement:** NFR-EL1–4, NFR-EL6, NFR-EL8–11 → Epic 74 · NFR-EL5 → Epic 76 · NFR-EL7 → Epic 74 (Inbox, badge, held card) and Epic 76 (setting).

**UX-DR placement:** UX-DR-EL1, 2, 3, 5, 6, 7 → Epic 74 · UX-DR-EL4, 8, 9 → Epic 76.

## Epic List

### Epic 74: Every Suggested Fact Shows Its Evidence

Users see, on every producer-sourced value and every Inbox card, what was observed and how strong it is. A value they entered is never overwritten, a value they dismissed never comes back, and two sources disagreeing is shown as a held fact with both values instead of a guess. The ledger advises survivorship and never writes a displayed value. Existing provenance and pending suggestions migrate into the ledger without anything becoming verified by backfill, and below-floor legacy suggestions are dropped and counted. Standalone: ships the vocabulary, scorer, ledger, write path, migration, CI gate, Inbox and badge display, held-fact card and dismissal memory with no producer change required.
**FRs covered:** FR-EL1, FR-EL2, FR-EL3, FR-EL4, FR-EL5, FR-EL6, FR-EL7, FR-EL8, FR-EL9, FR-EL11, FR-EL12, FR-EL14, FR-EL21, FR-EL22, FR-EL23, FR-EL24, FR-EL25, FR-EL27, FR-EL28, FR-EL29, FR-EL30; inherited FR5, FR34, FR38, FR69, Assistant PRD FR-25.

### Epic 75: Sources Report What They Saw

Every producer stops inventing a number. LinkedIn capture, email metadata, Apple Contacts, CSV, DMA snapshots, agent writes and chat extraction emit evidence kinds through the one write path, so Inbox rationales name real observations. The dedup LLM verdict and the email entity extractor (FR-EL18 / FR-EL19) moved to a follow-on epic, so their four sites stay in the confidence-gate baseline until it lands. Extraction drops special-category personal data before it reaches a record. Depends on Epic 74; one story per producer so each lands independently.
**FRs covered:** FR-EL15, FR-EL16, FR-EL17, FR-EL20, FR-EL26; inherited FR48, FR59, FR80, Assistant PRD FR-4, FR-5, FR-8.

### Epic 76: Verified Changes Apply Themselves

Users who opt in see verified facts land without a click, and above all see job changes in their network apply themselves: "Ravi moved to DataFlow · from his own LinkedIn · Undo". A job change counts as a fill, under one switch. Every application is audited and reversible, and the setting says what feeds it in the user's region. Privacy-oriented users can lock to manual review only; the default stays "confirm everything", so AD-10 is untouched. Depends on Epic 74; 76.5 also depends on Epic 59.
**FRs covered:** FR-EL10, FR-EL13, FR-EL31, FR-EL32, FR-EL33; inherited FR61, FR80 (amended), FR34 (default preserved).

**Story-authoring notes (2026-10-03).** Four things the code and the requirements settled while the stories were written; each is carried by the story named.

- **The CI gate is a ratchet, not a wall (74.11, D.3).** Every producer still passes a model number when Epic 74 ships, so a hard FR-EL29 gate would be red on day one. 74.11 lands it with a committed baseline of today's sites that may only shrink and fails closed on a missing or unparsable baseline; each Epic 75 story removes its own entries; the deferred D.3 deletes the baseline once D.1 and D.2 have emptied it.
- **FR-EL8 refuses a dismissed value, FR-EL25 shows the reason when it is seen again.** Both hold if the refusal leaves a trace: a refused re-observation appends its own `DISMISSED` row carrying the new evidence (74.5), which is what the badge history reads (74.9). Append-only is preserved.
- **Undo of an automatic acceptance must not be re-accepted by the next sweep (76.3).** UX-DR-EL8 returns the row to `PROPOSED`; under _apply what's verified_ the sweep would accept it again within a tick. The undone row is marked `decided_by = user-undo` and both `recordFact` and the sweep skip it.
- **Three self-graded confidence sites are outside the inventory.** `SenderClassificationService` asks the model for `"confidence": <0..1>` and `ContactClassifier` gates suggestion creation on `confidence >= 0.5`; both sit on the email extraction path, so the deferred D.2 owns them. `ChatEnhancedExtraction` asks the model for a 0–1 confidence; 75.9 converts it, so the gate ends with no exemptions. `CompanyDeduplicationService` (0.7 / 0.9) is **not** a site: its confidence is computed from name and domain similarity, with no model involved.

The component the UX spec calls `ProvenanceBadge` is `SourceProvenanceBadge.tsx` (`src/renderer/src/components/ContactIntelligence/components/`) in the code; stories use the code name.

## Epic Files

Each epic's full text (goal, stories, acceptance criteria) moved verbatim into its own file on 2026-10-08. This program file keeps what the epics share: overview, requirements inventory, epic list and validation.

- [Epic 74: Every Suggested Fact Shows Its Evidence](./epic-74-suggested-facts-show-evidence.md)
- [Epic 75: Sources Report What They Saw](./epic-75-sources-report-what-they-saw.md)
- [Epic 76: Verified Changes Apply Themselves](./epic-76-verified-changes-apply-themselves.md)

## Final Validation (2026-10-03, revised after party review)

- **FR coverage:** FR-EL1–FR-EL17, FR-EL20–FR-EL33 each appear in at least one story's _Covers_ line; FR-EL18 and FR-EL19 are covered by the Deferred section, outside the program's epics. Inherited anchors FR5, FR34, FR38, FR48, FR59, FR61, FR69, FR80 and Assistant PRD FR-4, FR-5, FR-8, FR-25 likewise. NFR-EL1–11 and UX-DR-EL1–9 are each named in a story.
- **Tables:** one new table, created by the first story that needs it (74.3). No story creates schema for a later one.
- **Dependencies:** no story depends on a later story in its epic. Epic 75 and Epic 76 depend on Epic 74 only and not on each other. Cross-program: 75.7 on Stories 77.4 and 77.6 (79.1 for auto-approved writes) in `epic-77-agents-propose-i-decide.md` and `epic-79-trusted-agent-direct-writes.md` (was Epics 69–70 until 2026-10-05); 76.5 on Epic 59.
- **File churn:** `recordFact` is written in 74.4 and extended once, in 76.3, behind the setting from 76.2. Survivorship's `single` strategy is extended once, in 74.4 (band in the sort key) and 74.8 (`needs_manual`). Producers are touched once each, in Epic 75.
- **Counts:** Epic 74 — 12 stories · Epic 75 — 7 stories (75.5, 75.6, 75.10 retired) · Epic 76 — 5 stories · 24 total, plus 3 deferred.

**Product-owner decisions (2026-10-03), first round** — the four items left open at authoring, all closed:

1. **Agent writes (75.7).** Re-scoped from the unplanned propose-rights flow to the direct agent writes Epics 69–71 deliver: they go through `recordFact`, so an agent cannot overwrite a human-owned value. The Assistant PRD's FR-4 / FR-5 propose flow remains without an epic and is recorded in 75.7 as a gap. _(Superseded 2026-10-05: under AD-23/AD-24 every agent write is a proposal; the propose flow is Epic 77 and 75.7 now runs in the proposal appliers.)_
2. **Initial weights.** Approved as drafted; the table and worked examples are in 74.1.
3. **_Dismiss both_ (74.8).** Dismisses both proposed values and leaves the field untouched. No Inbox action clears a field.
4. **Exemptions (74.11, 75.9, D.3).** None in the end state. `ChatEnhancedExtraction` is converted by 75.9; `CompanyDeduplicationService` is a computed score and out of the gate's scope.

**Product-owner decisions (2026-10-03), party review** — applied in this revision:

5. **The ledger advises, it never decides (FR-EL7, 74.4).** Survivorship stays the single value decider and provenance writer; ledger rows are banded candidates. `APPLIED` became `ACCEPTED`; the `HELD` status is gone and holding is survivorship's `needs_manual` (74.8).
6. **A job change is a fill (FR-EL31, Epic 76).** One switch, _apply what's verified_: `VERIFIED` applies, `PROBABLE` waits, whether or not the field is empty. Epic 76 was rewritten around it: 76.1 transition and undo, 76.2 setting with honest feeds, 76.3 automatic application, 76.4 sweep, 76.5 DMA.
7. **FR80 amended.** "Never silent" means off by default, opt-in, audited, reversible. Recorded in the PRD addendum.
8. **Vocabulary split (FR-EL2, 74.1).** Identity evidence and field evidence; a field entry's primary flag derives from the identity verdict. The approved weights and the five worked examples are unchanged.
9. **Below-floor legacy suggestions are dropped (FR-EL28, 74.6),** after the backup, counted per type, and not restorable by `down()`.
10. **FR-EL18 / FR-EL19 leave the program** with stories 75.5, 75.6 and the closing 75.10, now D.1–D.3 below.

**Open for the product owner**

1. **A DMA job change alone does not reach `VERIFIED` (76.5).** `dma.snapshot-field` weighs 0.65, so a DMA employer change with no other evidence bands `PROBABLE` and never applies itself, which leaves ruling 6's headline case unreachable. Options: raise `dma.snapshot-field` to 0.85 or more (the person's own data through LinkedIn's official API is arguably the strongest employer evidence there is), or accept that DMA applies only when corroborated, for example by `profile.email-match`. Decide before 76.5 starts; 74.1's snapshot test makes any change a deliberate version bump.

**Still open, outside this program:** the Assistant PRD "Proposal-First Agent Writes" section (FR-4 to FR-10) has no epic.

## Deferred: Model Verdicts Without Self-Grading (follow-on epic, not numbered)

Moved out of the program on 2026-10-03 (ruling 10). FR-EL18 changes the JSON contract of `DuplicationAnalysisService`, a Stryker-enforced hot path, and FR-EL19 rewrites the email entity extractor; neither touches the ledger. When this becomes an epic it takes the next free number above the ceiling, its stories are renumbered, and it is registered in `epics/index.md` and `sprint-status.yaml` then. Until then its four sites stay in the 74.11 baseline. The story text below is unchanged except for its heading.

### Story D.1 (was 75.5): Duplicate suggestions list the fields that matched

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

### Story D.2 (was 75.6): People found in my mail are kept for what the message shows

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

### Story D.3 (was 75.10): No model-graded number is left in the pipeline

As a user,
I want the last self-graded confidence site closed,
So that the rule is enforced everywhere it is claimed, with no exceptions.

**Acceptance Criteria:**

**Given** the 74.11 baseline after Epic 75, D.1 and D.2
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
