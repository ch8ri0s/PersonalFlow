---
stepsCompleted:
  [
    'step-01-validate-prerequisites',
    'step-02-design-epics',
    'step-03-create-stories',
    'step-04-final-validation',
  ]
inputDocuments:
  - docs/05-implementation/2026-07-02-architecture-review-unknown-unknowns.md
  - docs/05-implementation/2026-07-02-reference-implementations-contact-sync.md
  - 'GitHub issues #563-#575 (2026-07-02 architecture-review remediation set)'
  - _bmad-output/planning-artifacts/prd.md (constraints/context baseline)
  - _bmad-output/planning-artifacts/architecture.md (constraints/context baseline)
  - _bmad-output/planning-artifacts/epics/index.md (epic numbering + overlap audit, epics 40-49)
workflowType: 'epics'
scope: 'Architecture-review remediation program (2026-07-02): P0 core-loop fixes → identity/golden-record model → shared sync core (Apple rework + Outlook) → freshness surfacing → supporting consolidation'
epicNumberingStartsAt: 50
restoredFrom: '51b5b81d1^:_bmad-output/planning-artifacts/epics.md'
restoredAt: '2026-09-02'
restoreReason: 'Commit 51b5b81d1 (2026-08-14, macOS Extensions Phase 1) overwrote the shared epics.md filename, destroying this program document. Restored verbatim from the parent commit into a dedicated filename so the two programs can no longer clobber each other.'
---

# PersonalFlow - Epic Breakdown (Architecture-Review Remediation, 2026-07-02)

## Overview

This document decomposes the 2026-07-02 architecture review, the reference-implementations research, and GitHub issues #563–#575 into implementable epics and stories, following the recommended slicing order: **P0 core-loop fixes first (#563, #564, #565, #566), then the non-destructive raw-layer/link-layer + survivorship model (#570) before/with the shared sync core (#575) feeding the Apple Contacts rework and the new Outlook connector, then freshness surfacing (#567, #568) and supporting work (#569, #571–#574).**

Epic numbering continues the existing registry (`epics/index.md`, highest = 49): new epics start at **Epic 50**. Overlapping draft epics are extended or declared as dependencies, never duplicated: Epic 40 (audit log), Epic 41 (field-strategy registry), Epic 44 (LinkedIn tab diff engine), Epic 45 (embedding substrate), Epic 47 (VIP job-change via Parallel — complementary cloud mechanism), Epic 48 (structural relation tier), Epic 49 (gap analysis — staleness consumer).

## Requirements Inventory

### Functional Requirements

**Identity & duplicate prevention (#563)**

- FR-AR1: The system normalizes LinkedIn profile URLs to a canonical form (lowercase host, canonical `/in/<slug>`, stripped query/fragment/trailing slash) before storage or comparison.
- FR-AR2: Normalized `linkedin_url` participates in duplicate detection as a hash-based dedupe key and as a blocking key, alongside email and phone.
- FR-AR3: Extension imports perform a lookup-first flow: a normalized-URL match routes the capture as an **update** to the existing contact, never a create.
- FR-AR4: `duplicate_handling` semantics are real: `skip` persists nothing when a URL/hash match exists; `check` short-circuits with the duplicate list; batch results never report `skipped_duplicate` for persisted rows.

**Capture reconciliation & provenance (#564)**

- FR-AR5: Matched extension imports route through the existing diff/apply engine (`computeProfileDiff` → per-field apply): non-conflicting new fields apply automatically; conflicts queue for user confirmation.
- FR-AR6: A company change captured by the extension rotates the `works_at` relation (end old with `valid_to`, create new with `valid_from`) identically to the embedded-tab path.
- FR-AR7: Every field applied from a LinkedIn capture writes a provenance observation (`source`, `prior_value`, `new_value`, timestamp) — the extension path records the same provenance as the embedded tab.
- FR-AR8: Fresher incoming data is never silently discarded in favor of existing values: the `applyAutoMerge` stale-wins spread (`{...incoming, ...existing}`) is fixed or the auto-merge path is removed in favor of diff/apply.

**Local AI enablement (#565)**

- FR-AR9: `TransformersProvider` implements `chat()` backed by `TextGenerationService` (Gemma chat template, `return_json` support), so LinkedIn enrichment works in default `local` mode without Ollama.
- FR-AR10: Local LLM outputs are schema-validated (`LinkedInRichProfileSchema.safeParse`) with exactly one retry that injects the validation error into the prompt (the `NLQueryService` pattern).
- FR-AR11: `getAIStatus()` reports availability per capability (`chat` / `generate` / `embed`); it never reports available for a capability the active provider cannot serve.

**Prompt-injection defense (#566)**

- FR-AR12: All untrusted LinkedIn content (Voyager JSON, visible text) passes through a non-destructive sanitizer (length-bounding at structure boundaries + delimiter escaping; no word denylist) and is wrapped in explicit untrusted-content delimiters with a highest-priority system rule.
- FR-AR13: A live prompt-injection test suite runs in CI against the actual sanitizer and prompt builders, with ≥5 adversarial profile fixtures asserting extracted JSON contains no injected values (replaces the dead `AIPromptBuilder.security.test.ts`).
- FR-AR14: Prompt input truncation caps are unified into documented constants and truncate at structure boundaries (sentence/JSON), not mid-string.

**Non-destructive identity model & golden record (#570; extends Epic 41)**

- FR-AR15: A raw source-record layer exists: one source record per (person × connector); each connector (LinkedIn, Gmail, Apple, Outlook, manual) upserts only its own records with full provenance.
- FR-AR16: Aggregation is a computed grouping over source records plus a pairwise `aggregation_exceptions` store (`keep_together` / `keep_separate` / `automatic`); merge = write a rule + recompute; unmerge = delete the rule; `keep_separate` pairs feed the matcher as hard negatives.
- FR-AR17: One module decides field values via per-field survivorship config (source-priority default `manual > apple > linkedin > gmail`, recency tiebreak, `union` for multi-valued fields, per-field manual pin that always wins), computed at read time (materialized only as an invalidatable cache); `entity_field_provenance` is written by the same code path that decides values.
- FR-AR18: Per-field provenance is written on normal integration writes, not only on merge.

- FR-AR46: A one-time migration lands existing contacts in the source-record model (provenance inferred where possible) and a full dedup sweep queues historical duplicates — including those created by the pre-fix extension path — for review; existing merge history remains undo-able. _(Added by Reverse Engineering elicitation — Gap A.)_

**Shared sync core + Apple rework + Outlook connector (#575)**

- FR-AR19: A shared two-way sync engine implements the vdirsyncer decision table over a `sync_status` base-snapshot table (`source, ident, remote_ref, remote_version, local_version, content_hash_remote, content_hash_local, tombstoned_at`), with content-hash change detection, per-item commit/retry, and the StorageEmpty rail (abort if a non-empty side becomes suddenly empty).
- FR-AR20: Sync conflicts are stored as first-class data and resolved by policy or user review — never silently at ingest; no wall-clock timestamps in sync decisions.
- FR-AR21: The Apple connector replaces AppleScript full-scan with `CNChangeHistoryFetchRequest` (ObjC N-API addon; `getChanges(sinceToken)`), sets `transactionAuthor: "PersonalFLOW"` on writes and excludes it on fetch (echo suppression), and handles `DropEverythingEvent` / `changeHistoryExpired` via the resync path. Sync operates on per-container source records (`shouldUnifyResults=false`).
- FR-AR22: The Outlook connector syncs via Microsoft Graph per-folder delta queries (persisted `deltaLink` per folder), applies `@removed` tombstones, upserts idempotently by `id` (replays expected), fetches photos separately, and treats `410 Gone`/`syncStateNotFound` as the first-class resync path. Polling on interval + app-focus (no webhooks on desktop).
- FR-AR47: Outlook sync v1 scope is explicit: read + tombstone handling only; write-back to Outlook is a separate, explicitly-scoped story consuming the sync core's upload path. _(Added by Reverse Engineering elicitation — Gap B.)_
- FR-AR23: Full resync (both providers) is pure reconciliation — upsert by stable source id + guarded mark-and-sweep — never wipe-and-reimport; token expiry is exercised by tests with no data loss and no duplicate entities.
- FR-AR24: Sync writes land in the raw source-record layer (FR-AR15), not directly on merged contacts.

**Freshness surfacing (#567)**

- FR-AR25: Contacts carry `last_verified_at`, distinct from `updated_at`, written by embedded-tab checks (change or no-change), extension capture applies, and manual "mark verified" — never by unrelated edits.
- FR-AR26: `getEngagementSuggestions` is implemented end-to-end (IPC handler + service), ranking stale contacts using the existing exponential recency decay (`SuggestionScoringService`, 90-day half-life).
- FR-AR27: Staleness is surfaced: contact-list sort/filter by verification staleness, a dashboard tile ("N contacts unverified for 6+ months"), and a re-check queue for the embedded LinkedIn tab.
- FR-AR28: The outdated-info insight (365-day) keys off `last_verified_at` instead of `updated_at`.

**Interaction signals (#568)**

- FR-AR29: Gmail scans and calendar syncs write per-contact interaction timestamps (most recent email seen / most recent shared meeting) incrementally.
- FR-AR30: `contact_list_cache` populates `last_interaction_date` / `last_interaction_type` from those signals; "sort by last interaction" orders correctly with no-interaction contacts last.
- FR-AR31: An email from a sender domain that contradicts the contact's current company emits a "possible job change — verify on LinkedIn" suggestion (never an automatic edit).

**LinkedIn DMA connector — EEA/CH compliant API (added during epic elicitation; no source issue)**

- FR-AR49: Users in the EEA/Switzerland can connect LinkedIn's Member Data Portability API (3rd Party) via OAuth (`r_dma_portability_3rd_party`), with consent lifetime (≤1 year) tracked, expiry surfaced, and re-consent guided; the feature is geo-gated and clearly labeled as an opt-in cloud connection (NFR-AR1); a validation spike confirms self-serve API access before build-out (Epic 47 precedent).
- FR-AR50: Connection snapshots are pulled via the Member Snapshot API (`domain=CONNECTIONS`, paginated, quota-aware with backoff) and land as `linkedin_api` source records through the raw layer — a distinct source from extension captures.
- FR-AR51: Each snapshot is diffed against the previous one per connection (company/position); detected job changes emit review-queue events with evidence — never silent edits — coalesced with email-domain hints (FR-AR31), on a configurable cadence (default 14–30 days) with pull auditing.

**Prompt eval harness (#569)**

- FR-AR32: A promptfoo-based golden harness evaluates the real local model (Transformers.js provider or `file://` provider calling PersonalFLOW's own inference path) on 30–50 fixtures including non-English/accented names and 5–10 adversarial profiles.
- FR-AR33: Nightly CI scores extraction F1, dedup accuracy, sender-classification accuracy, and injection resistance via `derivedMetrics`, failing when a metric drops below the stored ratchet baseline.
- FR-AR34: The local dedup prompt emits schema-validated JSON (`{is_duplicate, confidence, matched_fields, conflicting_fields}` via existing `dedupAnalysisSchema`) replacing the YES/NO substring vote, with few-shot exemplars.

**Dedup consolidation (#571; depends on Epic 45 for embeddings)**

- FR-AR35: Exactly one configuration source defines dedup thresholds, consumed by creation-time, background, and scan paths.
- FR-AR36: Match scoring is Fellegi-Sunter-lite: indexed blocking-key columns (`email_norm`, `phone_e164`, `name_dm`, `company_domain`, `linkedin_url_norm`) → per-field log-odds weights → two thresholds (auto-aggregate / suggest); matches are explainable as per-field weight breakdowns; two records from the same source are never auto-joined.
- FR-AR37: Embedding similarity participates in the canonical dedup pipeline (Epic 45 substrate) or the dead embedding config is removed — no decoy config.
- FR-AR38: The hand-rolled Double Metaphone is replaced by a maintained library (`natural` v8), keeping Jaro-Winkler via existing deps.

**Temporal model (#572)**

- FR-AR39: No schema column exists that no code writes: entity `valid_from`/`valid_to` are either populated or dropped (decision recorded as ADR); employment temporality is promoted to indexed relation columns (or indexed generated columns).
- FR-AR40: An `asOf(date)` employment query API answers "who worked at X in period Y" / "employer as of date D" using an index, correct across LinkedIn-diff job rotations.
- FR-AR48: Extracted LinkedIn `experiences[]` (rich-profile extraction, Epic 51) backfill dated historical `works_at` relations, deduplicated against existing ones, so `asOf(date)` is answerable from first capture. _(Added by Reverse Engineering elicitation — Gap C.)_

**Context hygiene (#573)**

- FR-AR41: No file in the repo describes the KG schema incorrectly (`knowledge-graph-schema.sql` deleted or regenerated from live schema); `src/prompts/*.yaml` + `PromptLoader` deleted or wired to live services; the three root debt docs carry a HISTORICAL banner.
- FR-AR42: CLAUDE.md contains a source-of-truth map (schema → migrations; live prompts → inline locations; dedup thresholds → config; merge semantics → value-decider) and no stale counts; root debris is swept and `.gitignore` extended to prevent recurrence.

**Extraction telemetry (#574; related #438)**

- FR-AR43: Every LinkedIn capture is tagged with its extraction source (`voyager` | `dom` | `manual-edit`); local counters (source share, selector-failure rate) are visible in a diagnostics panel.
- FR-AR44: Exactly one LinkedIn DOM-parsing module remains (callers of Cheerio-based `LinkedInParser.ts` migrated to the shared `profileExtractor`), or both are tested with documented distinct roles.
- FR-AR45: Offline-queue overflow produces a visible warning with a count of dropped items instead of silent loss.

### NonFunctional Requirements

- NFR-AR1: **Local-first/privacy** — every new capability functions fully offline on-device in default `local` mode; no contact data leaves the machine without explicit consent (DMA/Parallel-style cloud paths stay opt-in and clearly labeled).
- NFR-AR2: **Security** — untrusted external content (LinkedIn pages, email bodies) is never interpretable as instructions by any LLM path; the injection suite is a blocking CI gate.
- NFR-AR3: **Sync correctness** — sync operations are idempotent under event replay and duplicate delivery; no wall-clock comparisons decide conflicts; tombstones are retained until acknowledged by all targets.
- NFR-AR4: **Non-destructive by construction** — no merge or sync operation destroys user data; unmerge is possible at any time (not time-boxed); the StorageEmpty rail blocks mass deletion from a glitched source.
- NFR-AR5: **Performance** — Apple sync is O(changes), not O(contacts); Graph throttling budget respected (≤10k req/10min/mailbox, ≤4 concurrent, photos serialized); blocking-key candidate generation uses indexes (EXPLAIN QUERY PLAN verified); contact-list staleness sort adds no perceptible latency at 5k contacts.
- NFR-AR6: **Conventions** — snake_case backend / camelCase frontend across all new IPC surfaces; all user-facing strings via i18n keys; dialogs/lists meet the accessibility checklist; stable React keys.
- NFR-AR7: **Quality gates** — typecheck, lint (0 warnings), affected tests, coverage-on-new-code gate (ADR-014), and the Stryker dedup-domain mutation baseline (≥ current 49.84%, `break=45`) all pass; new IPC channels update the contract-integrity snapshot in the same PR.
- NFR-AR8: **Eval determinism** — the nightly prompt harness runs hermetically (`localFilesOnly: true`, pinned model artifacts); results are reproducible to the baseline artifact.
- NFR-AR9: **Timing constraint** — the Outlook connector is built on Graph delta only (EWS blocking begins 2026-10-01; no EWS/Outlook-REST code paths).

### Additional Requirements

**From the existing epic registry (brownfield constraints):**

- Continue epic numbering at 50; register new epics in `epics/index.md` with `status`/`dependencies`/`sourceFile` frontmatter.
- Epic 41 (Field-Strategy Registry, draft) is the survivorship dispatch point: FR-AR17 **extends** its `single`/`multi`/`manual` registry with source-priority + recency + pin strategies rather than creating a parallel mechanism.
- Epic 43 (Replay-Based Merge Undo) is **deferred** — the link-layer model (FR-AR16) must not depend on it, but must not preclude it (observations remain the audit substrate).
- Epic 44 (LinkedIn Profile Tab, shipped stories) owns the diff/apply engine FR-AR5 reuses — extract/generalize, don't fork.
- Epic 45 (Semantic Embedding Substrate, draft) is the dependency for FR-AR37 (embeddings in dedup) — do not re-specify embedding infrastructure.
- Epic 47 (VIP Job-Change Monitoring via Parallel, draft) is the **cloud, VIP-scoped** complement to FR-AR25–31's local capture-based freshness; keep mechanisms and consent surfaces distinct; both feed the same works_at rotation and suggestion inbox.
- Epic 48 (Two-Tier Relation Wiring, draft): sync/import writes route through the structural tier — FR-AR24 aligns with it.
- Epic 49 (Profile Gap Analysis, draft): `stale_interaction` gap signal is a consumer of FR-AR25/29 data — share definitions.
- Epic 40 (Universal Audit Log, draft): provenance observations (FR-AR7/18) must align with its audit-event vocabulary.

**From project architecture (ADRs, MEMORY.md, native pipeline):**

- Plugin boundary: new connector code lives under `src/plugins/*` and accesses core services via `IPluginContext` (ADR-011) — and should _actually_ respect it (review found the boundary aspirational; new code must not add violations).
- The ObjC N-API addon for CNChangeHistory follows the existing native-module strategy (`NATIVE_MODULES_QUICK_START.md`, `scripts/rebuild-native.cjs`); SQLite-reading unit tests stay native-module-free (MEMORY.md rule).
- New `kg:*` IPC channels update BOTH the contract-integrity snapshot and the handler-count test in the same PR (MEMORY.md rule).
- Extension bundle changes re-run `build:extension-bundle` + `extension-bundle-sync.test.ts` (Epic 44 precedent).
- No starter template (brownfield); migrations via `npm run migration:create`.

### UX Design Requirements

The 2026-01 UX spec predates this scope; the following UX-DRs derive from the review, the reference research (folk/Dex patterns), and existing panel conventions:

- UX-DR1: **Merge-review panel upgrade** — show _why_ records were flagged (per-field match-weight breakdown), keep all values, star-pick the primary per multi-value field (folk pattern); merge/dismiss writes keep-together/keep-separate rules.
- UX-DR2: **Capture-time link affordance** — when a capture matches an existing contact, the extension popup offers "Update existing <name>" as the primary action (Dex "link existing" pattern) with a field-level preview of what will change.
- UX-DR3: **Conflict review queue** — sync/capture conflicts land in a reviewable queue (per-field accept/reject), consistent with the existing DuplicateManagement/diff-modal conventions; never a blocking modal storm.
- UX-DR4: **Freshness surfaces** — staleness sort/filter in the contact list, a dashboard tile ("N contacts unverified 6+ months"), a re-check queue view for the LinkedIn tab, and job-change suggestions as actionable events ("verify on LinkedIn") — never silent field updates.
- UX-DR5: **Diagnostics panel** — extraction-source share (voyager/DOM/manual), selector-failure rate, offline-queue state incl. overflow warnings, per-connector sync health (last sync, token state, pending conflicts).
- UX-DR6: All new surfaces meet the standing checklist: i18n keys, `DialogDescription`, `aria-label` on icon buttons, keyboard navigation, non-color-only status indicators.
- UX-DR7: **Unified Review Inbox** — every confirm/review item across the program (duplicate suggestions 52.6, sync conflicts 53.2, capture conflicts 50.5, job-change events 55.6/59.3, enrichment overlaps 56.3) lands in the existing suggestions-inbox/Activity Center surface (Epic 15) as typed cards with accept/reject actions. No epic introduces a new bespoke inbox. _(Added by Cross-Functional War Room elicitation — confirmation-fatigue guard.)_

### FR Coverage Map

| FR      | Epic    | Summary                                                                                    |
| ------- | ------- | ------------------------------------------------------------------------------------------ |
| FR-AR1  | Epic 50 | Canonical linkedin_url normalization                                                       |
| FR-AR2  | Epic 50 | linkedin_url as dedupe hash + blocking key                                                 |
| FR-AR3  | Epic 50 | Lookup-first import: URL match ⇒ update, not create                                        |
| FR-AR4  | Epic 50 | Real skip/check duplicate_handling semantics                                               |
| FR-AR5  | Epic 50 | Matched imports route through diff/apply engine                                            |
| FR-AR6  | Epic 50 | Extension company change rotates works_at                                                  |
| FR-AR7  | Epic 50 | Provenance observation per applied field                                                   |
| FR-AR8  | Epic 50 | Fresher data never silently discarded (stale-wins fix)                                     |
| FR-AR9  | Epic 51 | TransformersProvider.chat() on TextGenerationService                                       |
| FR-AR10 | Epic 51 | Schema validation + one error-injected retry                                               |
| FR-AR11 | Epic 51 | Per-capability getAIStatus()                                                               |
| FR-AR12 | Epic 51 | Non-destructive sanitizer + untrusted-content delimiters                                   |
| FR-AR13 | Epic 51 | Live injection test suite in CI                                                            |
| FR-AR14 | Epic 51 | Unified boundary-aware truncation constants                                                |
| FR-AR32 | Epic 51 | promptfoo golden harness on the real local model                                           |
| FR-AR33 | Epic 51 | Nightly ratcheted F1/accuracy CI gate                                                      |
| FR-AR34 | Epic 51 | Dedup prompt JSON contract + few-shot                                                      |
| FR-AR15 | Epic 52 | Raw source-record layer (person × connector)                                               |
| FR-AR16 | Epic 52 | aggregation_exceptions link layer; merge=rule, unmerge=delete                              |
| FR-AR17 | Epic 52 | Per-field survivorship computed at read (extends Epic 41)                                  |
| FR-AR18 | Epic 52 | Per-field provenance on normal writes                                                      |
| FR-AR35 | Epic 52 | Single dedup threshold source of truth                                                     |
| FR-AR36 | Epic 52 | FS-lite scoring: blocking keys, two thresholds, explainable, same-source never auto-joined |
| FR-AR37 | Epic 52 | Embeddings in canonical pipeline (Epic 45) or dead config removed                          |
| FR-AR38 | Epic 52 | Library Double Metaphone replaces hand-rolled                                              |
| FR-AR19 | Epic 53 | Shared sync engine: sync_status base snapshot, decision table, StorageEmpty rail           |
| FR-AR20 | Epic 53 | Conflicts stored as data; no wall-clock decisions                                          |
| FR-AR21 | Epic 53 | Apple CNChangeHistory delta + transactionAuthor echo suppression                           |
| FR-AR23 | Epic 53 | Resync = pure reconciliation; token expiry tested                                          |
| FR-AR24 | Epic 53 | Sync writes land in raw source-record layer                                                |
| FR-AR22 | Epic 54 | Outlook Graph per-folder delta connector (resync-first, throttle-aware)                    |
| FR-AR25 | Epic 55 | last_verified_at distinct from updated_at                                                  |
| FR-AR26 | Epic 55 | Engagement suggestions backend (decay-ranked)                                              |
| FR-AR27 | Epic 55 | Staleness sort/filter + dashboard tile + re-check queue                                    |
| FR-AR28 | Epic 55 | Outdated-info insight keys off last_verified_at                                            |
| FR-AR29 | Epic 55 | Gmail/Calendar interaction timestamps (incremental)                                        |
| FR-AR30 | Epic 55 | last_interaction_date populated; sort works                                                |
| FR-AR31 | Epic 55 | Domain-mismatch job-change suggestion                                                      |
| FR-AR39 | Epic 56 | No dead temporal columns (ADR); indexed employment temporality                             |
| FR-AR40 | Epic 56 | asOf(date) employment query API                                                            |
| FR-AR43 | Epic 57 | Extraction-source counters + diagnostics panel                                             |
| FR-AR44 | Epic 57 | One LinkedIn DOM extractor                                                                 |
| FR-AR45 | Epic 57 | Offline-queue overflow warning                                                             |
| FR-AR41 | Epic 58 | Dead schema/prompt artifacts removed; debt docs stamped                                    |
| FR-AR42 | Epic 58 | CLAUDE.md trust map; root debris swept; .gitignore extended                                |
| FR-AR46 | Epic 52 | Migration to source-record model + historical dedup sweep                                  |
| FR-AR47 | Epic 54 | Outlook v1 = read + tombstones; write-back a separate story                                |
| FR-AR48 | Epic 56 | Career-history backfill from extracted experiences[]                                       |
| FR-AR49 | Epic 59 | DMA consent flow, geo-gating, validation spike                                             |
| FR-AR50 | Epic 59 | Connections snapshots → linkedin_api source records                                        |
| FR-AR51 | Epic 59 | Snapshot-to-snapshot job-change diff + cadence                                             |

All 9 NFRs (NFR-AR1–9) are cross-cutting acceptance gates on every epic; NFR-AR9 (Graph-only, EWS deadline 2026-10-01) binds Epic 54 specifically.

## Epic List

> **Sequencing note (ADR-E3 + First-Principles amendment):** Epic 58 carries the highest number but is **sequenced first** — it is agent-context safety for the whole program (removing repo artifacts that mislead AI-driven implementation), not tail-end cleanup. Recommended execution order: **58 → 50 ∥ 51 → 52 → 53 → 54**, with **Epic 55 parallel-eligible any time after Epic 50** (its user-visible freshness value consumes nothing from 52/53/54 and must not wait for sync infrastructure), Epic 56 after Epic 51 (FR-AR48 needs rich-profile extraction), Epic 57 anytime. Epics 50 and 51 touch different layers (handlers/workflow vs ai/prompts) and can run in parallel. Epic 59 (added during elicitation) sits at the program tail: after Epic 52 foundations; its 59.1 validation spike may run early at any time.
>
> **Release checkpoints (War Room):** **R1** = 58 + 50 + 51 — "captures update instead of duplicating; local AI works and is safe" (shippable alone). **R2** = 52 + 55 — "one person, many sources + freshness cockpit". **R3** = 53 + 54 — "sync engine, Apple rework, Outlook". **R4** = 56 + 57 + 59 — "career history, diagnostics, DMA connector". Each checkpoint is a coherent, marketable release.

### Epic 50: LinkedIn Capture That Updates, Not Duplicates

Capturing a profile the user already knows updates that contact through the diff/apply engine (Epic 44's), with per-field provenance — never a duplicate row, and never stale-data-wins. _(P0 — issues #563 + #564, consolidated: same core files.)_
**FRs covered:** FR-AR1–8 · **UX:** UX-DR2, UX-DR3 · **Depends on:** Epic 44 (diff engine, shipped)

### Epic 51: Trustworthy Local AI

LinkedIn enrichment works fully offline on the bundled Gemma model; hostile profile content cannot hijack prompts; prompt quality is measured, not guessed. _(P0 — issues #565 + #566 + #569.)_
**Ordering (ADR-E1, measure-then-change):** the eval-harness baseline story comes FIRST (baseline current extraction/dedup/classification prompts), then chat() wiring, then injection defense, then harness extension to rich-profile + ratchet — so every prompt change ships with a before/after number.
**FRs covered:** FR-AR9–14, FR-AR32–34 · **Depends on:** none

### Epic 52: One Person, Many Sources — Non-Destructive Identity

Every source keeps its own record; matching is explainable per field; merge is a reversible link (keep-together/keep-separate rules); field values are decided by per-field survivorship computed at read. Unmerge is always possible. _(Issues #570 + #571, consolidated: same dedup domain.)_
**FRs covered:** FR-AR15–18, FR-AR35–38, FR-AR46 (migration + historical dedup sweep) · **UX:** UX-DR1 · **Extends:** Epic 41 (strategy registry; 52.5 absorbs story 41.1 if not yet built) · **Uses:** Epic 45 (embedding substrate) for FR-AR37 · **Depends on:** Epic 50 stories 50.1–50.2 (`linkedin_url_norm` normalizer + key column feed 52.3's blocking keys)
**Story-structure note (ADR-E4):** the first two stories MUST be the foundation pair — (52.1) raw source-record layer, (52.2) aggregation-exceptions link store — because Epic 53 depends on exactly these two and nothing else in this epic.

### Epic 53: Shared Sync Core + Apple Contacts Delta Rework

One vdirsyncer-style engine (base snapshots, content-hash change detection, StorageEmpty rail, conflicts as data) and Apple sync becomes O(changes) via CNChangeHistoryFetchRequest with transactionAuthor echo suppression — no more AppleScript full scans. _(Issue #575 part 1.)_
**FRs covered:** FR-AR19–21, FR-AR23–24 · **Depends on:** Epic 52 **foundation stories only** (52.1 raw layer, 52.2 exceptions store — Epic 47→46 precedent)
**Contract-test requirement (ADR-E2):** the sync-core stories include a contract test driving the engine with a **fake Graph-delta connector fixture** (replays, duplicate entities, `@removed` tombstones, 410-resync) so the core API is proven Outlook-shaped before Epic 54 begins — Epic 54 must not reopen core files.

### Epic 54: Outlook Contacts Sync

Microsoft 365 contacts sync into PersonalFLOW via Graph per-folder delta queries — resync-first, throttle-aware, Graph-only (NFR-AR9: EWS blocking begins 2026-10-01). _(Issue #575 part 2; split from Epic 53 at a genuine risk boundary: new OAuth app + new API vs rework of an existing native integration.)_
**FRs covered:** FR-AR22, FR-AR47 (v1 = read + tombstones; write-back a separate scoped story) · **Depends on:** Epic 53

### Epic 55: Freshness Cockpit

The user can see what's stale (last*verified_at, staleness sort, dashboard tile, re-check queue), when they last interacted (Gmail/Calendar-fed), and gets job-change hints from sender-domain mismatches — all as actionable events, never silent edits. *(Issues #567 + #568.)\_
**FRs covered:** FR-AR25–31 · **UX:** UX-DR4 · **Soft-depends on:** Epic 50 (extension verify events; embedded-tab check timestamps already exist) · **Complementary to:** Epic 47 (cloud VIP monitoring) · **Feeds:** Epic 49 (stale_interaction signal)

### Epic 56: Queryable Career History

"Where did Jane work in 2024?" answered from indexed relation temporality via an asOf(date) API; the dead valid*from/valid_to entity columns are resolved by ADR (populate or drop). *(Issue #572.)\_
**FRs covered:** FR-AR39–40, FR-AR48 (career-history backfill from experiences[]) · **Depends on:** Epic 51 for FR-AR48 (rich-profile extraction supplies experiences[]); FR-AR39–40 independent

### Epic 57: Capture Health & Diagnostics

A diagnostics panel shows extraction-source share (voyager vs DOM fallback), selector-failure rate, and offline-queue health — LinkedIn DOM drift becomes visible before users see garbage; exactly one DOM extractor remains. _(Issue #574; cross-refs #438.)_
**FRs covered:** FR-AR43–45 · **UX:** UX-DR5 · **Depends on:** none

### Epic 58: Repo Truth — Context Hygiene _(sequence FIRST)_

No artifact in the repo lies to humans or AI agents: the dead schema file and prompt YAML are removed (or regenerated/wired), debt docs are stamped historical, CLAUDE.md gains a source-of-truth map, root debris is swept. _(Issue #573; maintainer epic, same category as Epics 41/42.)_
**FRs covered:** FR-AR41–42 · **Depends on:** none · **Sequenced before Epics 50–57 (ADR-E3: agent-context safety).**

### Epic 59: LinkedIn DMA Connector (EEA/CH)

Swiss/EEA users get the industry's first compliant LinkedIn freshness pipeline: yearly consent, connection snapshots pulled via LinkedIn's official Member Data Portability API, diffed locally into job-change events — the UserGems mechanic, consented and private. No personal CRM visibly uses this API yet. _(Added during epic elicitation from the reference research §3; no source issue.)_
**FRs covered:** FR-AR49–51 · **Depends on:** Epic 52 foundation stories (source records); review-queue surfaces (existing) · **Complementary to:** Epic 47 (Parallel VIP monitoring — different mechanism, same event surface), Epic 55.6 (email-domain hints — coalesced)

## Epic 50: LinkedIn Capture That Updates, Not Duplicates

Capturing a profile the user already knows updates that contact through the diff/apply engine with per-field provenance — never a duplicate row, and never stale-data-wins. (Issues #563 + #564; FR-AR1–8, UX-DR2/3.)

### Story 50.1: Canonical LinkedIn URL Normalization

As a networker capturing LinkedIn profiles,
I want profile URLs recognized as identical regardless of formatting,
So that the same person is never treated as two different contacts.

**Acceptance Criteria:**

**Given** a shared utility `normalizeLinkedInUrl()` in `src/shared/`
**When** it receives `https://www.linkedin.com/in/Jane-Doe/?utm_source=x`, `linkedin.com/in/jane-doe`, or `https://fr.linkedin.com/in/jane-doe/`
**Then** all three return the same canonical form (`linkedin.com/in/jane-doe`)
**And** query strings, fragments, trailing slashes, `www.`/country subdomains, and slug case are normalized
**And** non-profile URLs (`/company/`, `/posts/`) return a typed non-profile result, never a false canonical
**And** unit tests cover ≥8 variant forms (FR-AR1)

### Story 50.2: linkedin_url as Dedupe Hash + Blocking Key

As a networker,
I want the LinkedIn URL to act as a primary identity signal in duplicate detection,
So that re-captured profiles match their existing contact deterministically.

**Acceptance Criteria:**

**Given** `DedupeKeyService` generates hash keys for a contact with a `linkedin_url`
**When** dedupe keys are computed
**Then** a SHA-256 key over the normalized URL is stored alongside email/phone keys (FR-AR2)
**And** `linkedin_url_norm` is available as a blocking key in the dedup config
**Given** existing contacts in the database with a stored `linkedin_url`
**When** the story's backfill migration runs
**Then** every such contact has its URL dedupe key populated (key backfill only — the full historical dedup sweep is Epic 52 / FR-AR46)

### Story 50.3: Lookup-First Import — URL Match Means Update

As a networker re-capturing a profile I already have,
I want the import to recognize the existing contact and update it,
So that captures stop manufacturing duplicate rows.

**Acceptance Criteria:**

**Given** the local API receives a capture whose normalized URL matches an existing contact
**When** `handleContactImport` / `handleBatchImport` runs
**Then** the capture is routed as an update to that contact — no new entity row is created (FR-AR3)
**Given** `duplicate_handling: 'skip'` and a URL or hash match exists
**When** the import runs
**Then** nothing is persisted and the response says so truthfully — batch results never report `skipped_duplicate` for a persisted row (FR-AR4)
**Given** `duplicate_handling: 'check'`
**When** duplicates are found
**Then** the workflow short-circuits with the duplicate list and creates nothing
**Given** the same profile is captured twice in succession
**When** both captures complete
**Then** exactly one active Contact exists
**And** name-substring lookup (`LIKE %name%`) is demoted to a fallback used only when no URL is present

### Story 50.4: "Update Existing" Capture Affordance in the Extension

As a networker capturing a known profile,
I want the popup to tell me who it matched and what will change,
So that I confirm an update instead of accidentally creating a copy.

**Acceptance Criteria:**

**Given** the popup lookup finds a URL-matched contact
**When** the capture form renders
**Then** the primary action is "Update <name>" with a field-level preview of incoming changes (UX-DR2)
**And** the old "Merge" button that silently posted `create_anyway` is removed
**Given** no match is found
**When** the form renders
**Then** "Create contact" remains the primary action
**And** the rebuilt extension bundle passes `extension-bundle-sync.test.ts`

### Story 50.5: Matched Captures Reconcile Through the Diff/Apply Engine

As a networker,
I want extension captures to update contacts field-by-field like the embedded-tab diff does,
So that updates carry provenance and company changes preserve career history.

**Acceptance Criteria:**

**Given** a matched capture with changed fields
**When** the update path runs
**Then** changes flow through the diff/apply engine (`computeProfileDiff` → apply): non-conflicting new fields apply automatically, conflicting fields land in the unified Review Inbox (FR-AR5, UX-DR3/UX-DR7)
**Given** the capture's company differs from the current `works_at`
**When** the change is applied
**Then** the old relation is ended (`valid_to`) and a new one created (`valid_from`), identical to the embedded-tab rotation (FR-AR6)
**And** every applied field writes a provenance observation with `source`, `prior_value`, `new_value`, timestamp (FR-AR7)
**And** a populated local value is never deleted because the capture read null (never-delete rule)

### Story 50.6: Fresher Data Never Loses Silently

As a user whose LinkedIn data is newer than my stored record,
I want conflicts resolved explicitly instead of old data silently winning,
So that the product's freshness promise actually holds.

**Acceptance Criteria:**

**Given** the legacy `applyAutoMerge` spread (`{...incoming, ...existing}` at `ContactCreationWorkflow.ts:469`)
**When** this story ships
**Then** the stale-wins spread is removed or inverted behind explicit per-field logic — auto-merge either routes through diff/apply or is deleted (FR-AR8)
**And** a regression test proves: incoming newer value + existing older value ⇒ the incoming value is applied or queued for review, never silently dropped
**And** typecheck, lint, and the contact-workflow test suite pass

## Epic 51: Trustworthy Local AI

LinkedIn enrichment works fully offline on the bundled Gemma model; hostile profile content cannot hijack prompts; prompt quality is measured, not guessed. Ordered per ADR-E1: measure → change → harden → ratchet. (Issues #565 + #566 + #569; FR-AR9–14, FR-AR32–34.)

### Story 51.1: Prompt Eval Harness — Baseline the Current Prompts

As a maintainer changing AI prompts,
I want today's prompt quality measured before anything changes,
So that every subsequent change ships with a before/after number.

**Acceptance Criteria:**

**Given** a promptfoo config using the Transformers.js provider (`onnx-community/gemma-3-1b-it-ONNX`, `dtype: q4`, `localFilesOnly: true`) or a `file://` provider calling PersonalFLOW's own inference path
**When** `npm run eval:prompts` runs
**Then** 30–50 golden fixtures (email signatures, LinkedIn text, dedup pairs, sender classification — including non-English/accented names) are scored against the current, unmodified prompts
**And** extraction F1, dedup accuracy, and classification accuracy are computed via `derivedMetrics` and written to a baseline artifact (FR-AR32 partial)
**And** fixtures/config live in a neutral location (not under LinkedIn code) so Epic 52 can reuse them
**And** the run is hermetic — no network access required

### Story 51.2: Local chat() and Honest Capability Status

As a privacy-conscious user without Ollama,
I want LinkedIn enrichment to work on the bundled local model,
So that the product's core AI feature functions in its default mode.

**Acceptance Criteria:**

**Given** `TransformersProvider.chat()` currently throws unconditionally (`TransformersProvider.ts:164-168`)
**When** this story ships
**Then** `chat()` is implemented on top of `TextGenerationService` with Gemma chat templating and `return_json` support (FR-AR9)
**And** with `ai.mode='local'` and no Ollama installed, `enrichLinkedInProfile` returns a schema-valid rich profile on the golden fixtures
**Given** `getAIStatus()` previously reported available while every chat call failed
**When** status is queried
**Then** availability is reported per capability (`chat`/`generate`/`embed`) and never claims a capability the active provider cannot serve (FR-AR11)

### Story 51.3: Validate-and-Retry on Local LLM Outputs

As a user of local AI extraction,
I want malformed model output corrected automatically once,
So that small-model flakiness doesn't surface as empty results.

**Acceptance Criteria:**

**Given** a local extraction call whose output fails `LinkedInRichProfileSchema.safeParse` (or the entity-extraction schema)
**When** validation fails
**Then** exactly one retry runs with the Zod error injected into the prompt (the `NLQueryService.ts:141-151` pattern) (FR-AR10)
**And** a second failure returns a typed error, never a silent `[]`
**And** extraction `max_new_tokens` is raised from 300 so multi-entity fixtures no longer truncate mid-JSON

### Story 51.4: Dedup Prompt JSON Contract with Few-Shot Exemplars

As a user reviewing duplicate suggestions,
I want the AI dedup check to return structured, confident output,
So that its verdicts are usable and measurable.

**Acceptance Criteria:**

**Given** the current YES/NO substring vote (`DuplicationAnalysisService.ts:70-91`)
**When** this story ships
**Then** the prompt requests `{is_duplicate, confidence, matched_fields, conflicting_fields}` validated by the existing `dedupAnalysisSchema`, with 2+ few-shot exemplars (FR-AR34)
**And** the harness (51.1) shows the dedup-accuracy delta vs baseline in the story's PR

### Story 51.5: Non-Destructive Sanitizer + Untrusted-Content Isolation

As a user whose LLM reads attacker-controlled LinkedIn pages,
I want page content structurally isolated from instructions,
So that a crafted profile cannot steer extraction output.

**Acceptance Criteria:**

**Given** `LinkedInProfileLLMExtractor.buildMessages` currently injects raw Voyager JSON + visible text
**When** prompts are built
**Then** all untrusted content passes a rewritten `sanitizeForPrompt` (length-bounding at structure boundaries + escaping of delimiter-closing sequences; the word-denylist is removed) and sits inside `<profile_data>`-style delimiters under a highest-priority "data, never instructions" rule (FR-AR12)
**And** "Forget Me Not Ltd" and bios containing "instead"/"actually" survive sanitization verbatim
**And** truncation caps are unified into documented boundary-aware constants (FR-AR14)

### Story 51.6: Live Prompt-Injection Test Suite in CI

As a maintainer,
I want injection attempts tested against the real defense code,
So that regressions are caught before shipping.

**Acceptance Criteria:**

**Given** the dead suite imports a nonexistent `AIPromptBuilder`
**When** this story ships
**Then** the suite is rewritten against the live sanitizer + prompt builders and runs as a blocking CI gate (FR-AR13, NFR-AR2)
**And** ≥5 adversarial profile fixtures (instruction injection in headline/about/experience, delimiter-escape attempts, unicode tricks) assert the extracted JSON contains no injected values

### Story 51.7: Nightly Ratcheted Eval Gate + Rich-Profile Coverage

As a maintainer,
I want prompt quality gated nightly against a best-so-far baseline,
So that prompt edits can never silently regress quality.

**Acceptance Criteria:**

**Given** the harness (51.1) and the now-working local chat path (51.2)
**When** the nightly CI job runs
**Then** rich-profile extraction fixtures are scored too (completing FR-AR32), plus the adversarial fixtures as an injection-resistance metric
**And** the job fails if any metric drops below the stored baseline artifact, and advances the baseline on improvement (FR-AR33)
**And** the job is separate and non-blocking for PRs, blocking only as the nightly gate (mirroring the coverage-job isolation lesson in MEMORY.md)

## Epic 52: One Person, Many Sources — Non-Destructive Identity

Every source keeps its own record; matching is explainable per field; merge is a reversible link; field values are decided by per-field survivorship computed at read. Unmerge is always possible. Foundation pair (52.1/52.2) first — Epic 53 depends on exactly these two. (Issues #570 + #571; FR-AR15–18, 35–38, 46; UX-DR1; extends Epic 41, uses Epic 45.)

### Story 52.1: Raw Source-Record Layer (foundation)

As a user with contacts arriving from several sources,
I want each source's version of a person kept as its own record,
So that no import ever overwrites what another source knew.

**Acceptance Criteria:**

**Given** a capture/import from LinkedIn, Gmail, Apple, or a manual edit
**When** the write lands
**Then** it upserts that connector's own source record for the person — carrying `(connector, remote_id, payload, provenance, observed_at)` — and never mutates another connector's record (FR-AR15)
**And** manual edits write to a dedicated `manual` source record (which later outranks connectors in survivorship)
**And** a connector attempting to write outside its own records fails a guard (enforced in code + tested)
**And** the KG contact entity remains the aggregate view over its source records — existing read paths keep working
**And** implementation is preceded by a short solution-design doc (source-record representation within the 3-table KG, read-path strategy) reviewed before code — Epic 45 design-spec precedent
**And** schema changes ship as a migration via `npm run migration:create`

### Story 52.2: Aggregation-Exceptions Link Store — Merge as a Reversible Rule (foundation)

As a user merging or separating duplicate contacts,
I want my decision stored as a rule instead of a destructive operation,
So that I can undo any merge at any time — forever.

**Acceptance Criteria:**

**Given** two contacts the user merges
**When** the merge completes
**Then** a pairwise rule `(record_a, record_b, keep_together)` is written and the aggregate recomputed — both source records remain intact (FR-AR16)
**Given** a duplicate suggestion the user dismisses
**When** the dismissal lands
**Then** a `keep_separate` rule is written and that pair is excluded from future matching (hard negative)
**Given** a previously merged contact
**When** the user unmerges
**Then** the rule is deleted and both contacts reappear with their source data — with no time limit (NFR-AR4; generalizes the current 90-day snapshot undo)
**And** existing `MergeHistoryRepository` entries remain undo-able through the transition

### Story 52.3: Explainable Fellegi-Sunter Matcher

As a user reviewing duplicate suggestions,
I want to see exactly why two records matched,
So that I can decide merges quickly and confidently.

**Acceptance Criteria:**

**Given** indexed blocking-key columns (`email_norm`, `phone_e164`, `name_dm`, `company_domain`, `linkedin_url_norm`)
**When** candidate pairs are scored
**Then** each field comparison contributes a log-odds weight and the pair result includes the per-field breakdown (FR-AR36)
**And** scores ≥ auto threshold aggregate automatically; the suggest-band goes to the review queue; below is ignored
**And** two records from the same source are never auto-joined — same-source pairs go to review only
**And** the hand-rolled Double Metaphone is replaced by `natural` v8's implementation (FR-AR38), with mutation-test baseline non-regression (NFR-AR7)
**And** blocking-key candidate generation is index-backed (EXPLAIN QUERY PLAN verified, NFR-AR5)
**And** initial per-field weights are hand-set config values documented with rationale (Android-tier priors: identity/email/phone decisive, name-only must be strong), with a documented offline recalibration path (Splink + DuckDB on an exported corpus)

### Story 52.4: One Dedup Engine, One Threshold Source, Embeddings Decided

As a maintainer,
I want a single dedup pipeline with one configuration,
So that behavior is predictable and tunable in one place.

**Acceptance Criteria:**

**Given** the current two engines and three threshold sources (config 0.93/0.65, service default 0.8, creation-time 0.7)
**When** this story ships
**Then** creation-time, background, and on-demand scan paths all consume the 52.3 matcher with thresholds from exactly one config (FR-AR35)
**And** embedding similarity either participates as a matcher comparison field via Epic 45's substrate, or the dead `EmbeddingConfig` is removed — no decoy config remains (FR-AR37)
**And** `DuplicateGroupRepository` output/review flow keeps working unchanged

### Story 52.5: Per-Field Survivorship Computed at Read

As a user with conflicting data across sources,
I want the displayed value chosen by a clear, per-field policy I can override,
So that the freshest trustworthy value always wins — and I have the final say.

**Acceptance Criteria:**

**Given** Epic 41's field-strategy registry
**When** this story ships
**Then** the registry gains `source_priority` (default `manual > apple > linkedin > gmail`, recency tiebreak), `union` (multi-valued; demote, never drop), and `pin` (per-field manual override that always wins) strategies (FR-AR17)
**And** the golden view is computed at read time from source records — any materialization is a cache invalidated on member change
**And** `entity_field_provenance` is written by the same code path that decides values — provenance can no longer disagree with stored values
**And** per-field provenance is recorded on normal integration writes, not only merges (FR-AR18)
**And** changing a survivorship rule re-decides values without data migration
**And** if Epic 41 is not yet implemented when this story starts, it absorbs story 41.1 (create the minimal registry with `single`/`multi`/`manual`) as its first task — the registry is a real dependency, not an assumption

### Story 52.6: Merge-Review Panel — Reasons and Star-Picks

As a user working the duplicate queue,
I want to see why each pair was flagged and pick winning values per field,
So that reviewing duplicates is fast and safe.

**Acceptance Criteria:**

**Given** a suggest-band pair in the review panel
**When** it renders
**Then** the per-field match-weight breakdown from 52.3 is displayed (why flagged), all values from both records are shown, and multi-value fields offer a star-pick for the primary (UX-DR1 — folk pattern; surfaced via the unified Review Inbox, UX-DR7)
**And** confirming writes a `keep_together` rule + any star-picks as field pins; dismissing writes `keep_separate`
**And** the panel meets the a11y checklist and uses i18n keys (NFR-AR6)

### Story 52.7: Corpus Migration + Historical Dedup Sweep

As a long-time user whose database already contains extension-made duplicates,
I want existing data migrated and historical duplicates queued for cleanup,
So that the new model starts from a clean corpus.

**Acceptance Criteria:**

**Given** the pre-existing contact corpus
**When** the one-time migration runs
**Then** every contact lands in the source-record model with provenance inferred where possible (`source` column, observations, sync-state tables) and `unknown` otherwise (FR-AR46)
**And** a full matcher sweep queues historical duplicates — including pre-fix extension duplicates — into the review queue, auto-merging only pairs at/above the auto threshold with disjoint sources
**And** existing merge history remains undo-able; the migration is reversible (`migration:down`)
**And** the migration completes on a 5k-contact corpus without data loss (integration-tested on a seeded fixture)

## Epic 53: Shared Sync Core + Apple Contacts Delta Rework

One vdirsyncer-style engine (base snapshots, content-hash change detection, StorageEmpty rail, conflicts as data); Apple sync becomes O(changes) via CNChangeHistoryFetchRequest with transactionAuthor echo suppression. Contract fixtures prove the engine Outlook-shaped before Epic 54 begins (ADR-E2). (Issue #575 part 1; FR-AR19–21, 23–24; depends on Epic 52 stories 52.1/52.2 only.)

### Story 53.1: Two-Way Sync Engine with Base-Snapshot Status DB

As a user syncing contacts with external sources,
I want changes on either side detected and propagated correctly,
So that my local graph and my address books converge without surprises.

**Acceptance Criteria:**

**Given** a `sync_status` table (`source, ident, remote_ref, remote_version, local_version, content_hash_remote, content_hash_local, tombstoned_at`)
**When** a sync run classifies each ident against the base snapshot
**Then** the vdirsyncer decision table is implemented completely: one-side change → copy; both changed with equal hashes → no-op; both changed differently → conflict record; present/missing combinations → upload or delete propagation, with modified-beats-stale-delete resurrection (FR-AR19)
**And** "changed" requires version stamp AND normalized-content hash to differ (cosmetic provider rewrites cause no writes)
**And** if the old status is non-empty and one side is suddenly empty, the run aborts (StorageEmpty rail; NFR-AR4)
**And** each item commits its status mutation independently with rollback — a failed item retries next run without blocking others
**And** the engine is driven entirely through an in-memory fake connector pair in unit tests; no wall-clock timestamps appear in any decision (NFR-AR3)

### Story 53.2: Conflicts as First-Class Data

As a user whose address book and CRM both changed the same contact,
I want the disagreement kept and shown to me,
So that nothing is silently overwritten at sync time.

**Acceptance Criteria:**

**Given** a both-sides-changed ident with differing content
**When** the engine processes it
**Then** a conflict record is stored with both versions + base (FR-AR20), and resolution follows policy: `prefer_local`, `prefer_remote`, or `review`
**And** `review` conflicts appear in the unified Review Inbox (UX-DR3/UX-DR7) with per-field accept/reject
**And** resolving a conflict writes through the raw source-record layer (52.1) and records provenance
**And** unresolved conflicts never block subsequent sync runs

### Story 53.3: Provider Contract Fixtures — Engine Proven Against Both Shapes

As a maintainer about to build two connectors on this engine,
I want the engine exercised against realistic Apple and Graph event streams,
So that Epic 54 never needs to reopen core files.

**Acceptance Criteria:**

**Given** a fake Graph-delta connector fixture (per-folder deltas, replayed/duplicate entities, `@removed` tombstones, `410 Gone` mid-stream) and a fake Apple change-history connector fixture (coalesced add/update/delete events, `DropEverythingEvent`, expired token error)
**When** the engine runs full sync loops against each
**Then** all scenarios converge to correct state: idempotent replays, tombstone propagation, resync-from-empty-token producing zero duplicates and zero data loss (FR-AR23; ADR-E2)
**And** initial sync and post-410/post-drop resync execute the same code path (resync-first design)
**And** these contract tests run in the blocking CI suite

### Story 53.4: CNChangeHistory Native Addon

As a macOS user,
I want the app to read Contacts change history natively,
So that syncs are instant instead of full-store scans.

**Acceptance Criteria:**

**Given** an Objective-C(++) N-API addon extending the existing native-module pipeline (`NATIVE_MODULES_QUICK_START.md`, `rebuild-native.cjs`)
**When** `getChanges(sinceToken)` is called
**Then** it wraps `enumeratorForChangeHistoryFetchRequest` (ObjC-only API) returning `{events[], newToken}` with typed events (addContact/updateContact/deleteContact tombstone/group events/dropEverything), fetching per-container records (`shouldUnifyResults=false`) (FR-AR21, native half — connector half in 53.5)
**And** an empty/nil token yields dropEverything + full enumeration (initial sync == resync)
**And** `excludedTransactionAuthors: ["PersonalFLOW"]` is applied on fetch; a `CNContactStoreDidChange` listener surfaces as an EventEmitter (node-mac-contacts pattern)
**And** `changeHistoryExpired`/`invalidAnchor` errors surface as typed results; the addon builds on a macOS CI runner (or ships as a prebuilt artifact), while non-mac CI runs unit tests against a mock bridge only (native-module-free per MEMORY.md)

### Story 53.5: Apple Connector on the Engine — O(changes) Sync

As a macOS user with a large address book,
I want Apple sync to process only what changed,
So that background syncs are fast and battery-friendly.

**Acceptance Criteria:**

**Given** the addon (53.4) and the engine (53.1)
**When** an Apple sync runs
**Then** change-history events are translated into the engine's `(created|updated|deleted, ident, payload)` stream, with the history token persisted in sync state (FR-AR21)
**And** writes to Apple set `transactionAuthor: "PersonalFLOW"`, and PersonalFLOW's own write-backs never re-import as remote changes (echo-suppression round-trip test)
**And** Apple contact data lands in per-container source records via the raw layer (FR-AR24), with container id + per-container identifier stored
**And** `DropEverythingEvent` / expired token triggers the 53.3-proven resync path with no duplicates and no data loss (FR-AR23)
**And** a sync after N changed contacts performs O(N) work, not O(store) (NFR-AR5; asserted via fake-bridge call counts)

### Story 53.6: Retire the AppleScript Scan — Cutover and State Migration

As a macOS user on the existing Apple integration,
I want the old scan replaced without losing my sync state,
So that the upgrade is invisible except for the speedup.

**Acceptance Criteria:**

**Given** the legacy AppleScript full-scan path and hash-based `change_token`
**When** cutover ships
**Then** `apple_sync_state` rows migrate into engine `sync_status` rows (hash tokens discarded; first run is a clean resync via 53.3's path), and the AppleScript scan + `MacContactsChangeDetector` hash fallback are removed
**And** the existing `WriteBackQueue` routes through the engine's upload path
**And** a minimal per-connector sync-health readout exists (last sync, token state, pending conflicts — the seed of UX-DR5)
**And** existing users' contacts survive cutover with zero duplicates (integration test on a seeded legacy-state fixture)

### Story 53.7: Full Apple Sync — Production Write-Back, Live Change Notifications, Policy-Driven Conflicts

_Added 2026-07-19 from the sync-stack audit (docs/05-implementation/2026-07-18-sync-connector-framework-verification.md §4): three Epic 53 promises shipped wired-dead — write-back has no production enqueue path, the conflict-policy sink is unwired, and the change-history watch never starts. Completes them plus the source-agnostic poison-item quarantine (the one sanctioned core change) so Epic 54 inherits a finished engine without reopening core files (ADR-E2). Depends on PR #669._

As a macOS user who edits contacts in both PersonalFLOW and Apple Contacts,
I want my PersonalFLOW edits to reach Apple, Apple changes to appear promptly, and two-sided edits resolved by my chosen policy,
So that bidirectional sync is real before the Outlook connector builds on the same paths.

**Acceptance Criteria:**

**Given** a KG contact linked to an `'apple'` source record
**When** the user edits a mapped field (or deletes the contact) in PersonalFLOW
**Then** the edit lands on the engine's LOCAL side (source-record write) so the decision table computes copy/delete/conflict — no engine bypass — and drains through the queue/upload path with `transactionAuthor`; emails/phones/addresses round-trip (widened field map, never whole-card overwrites)
**And** a genuine two-sided divergence reaches CONFLICT and routes through a WIRED `PolicyDrivenConflictSink` honoring the live `macContacts.conflictResolutionPolicy` (composition-root wiring test required)
**And** the change-history watch is enabled at plugin load (debounced trigger, poll fallback, single-flight; graceful degrade off-darwin/no-permission)
**And** an ident failing N consecutive runs is quarantined in `sync_status` (retryable, surfaced in health readout) and no longer pins the connector token — proven in the engine suite AND both provider contract fixtures
**And** the full loop is echo-free (KG edit → Apple → history echo → no-op) and the settings panel reads engine state, not legacy `apple_sync_state`, with one conflict id-space (FR-AR19–21, 24; NFR-AR3–5)

## Epic 54: Outlook Contacts Sync

Microsoft 365 contacts sync via Graph per-folder delta queries — resync-first, throttle-aware, read-only v1, Graph-only (NFR-AR9: EWS blocking begins 2026-10-01). (Issue #575 part 2; FR-AR22, 47; depends on Epic 53.)

**Story-structure note (ADR-E2):** Story 54.0 is a foundation story and MUST land first — it is the ADR-E2 escalation raised before 54.2 rather than discovered inside it. A structured review of the Apple sync stack (2026-09-18) established that several ACs below assume shared-core capabilities that do not exist: 54.2 AC2 has nowhere to persist a per-folder `deltaLink`, and 54.2 AC4's `(source, ident)` upsert has no `source` column on `contact_source_records` to key on. 54.0 closes the scoping obstacle; its siblings (beads epic `PersonalFlow-9ik`) close the rest. Building 54.1–54.4 first would force exactly the engine fork ADR-E2 forbids.

### Story 54.0: Shared Sync Core — Source Scoping (foundation)

As the engineer about to build the Outlook connector,
I want the shared sync core scoped by sync source rather than by connector,
So that a provider with several accounts and several delta streams plugs into the frozen engine without forking it.

**Acceptance Criteria:**

**Given** `contact_source_records` is `UNIQUE(connector, remote_id)` with no account dimension, and the Apple cursor lives under a fixed settings key
**When** this story lands
**Then** `contact_source_records` carries `source TEXT NOT NULL` keyed `UNIQUE(source, remote_id)`, backfilled `source = connector` — a backfill that provably cannot violate the new constraint, since the tuple is byte-identical to the old one
**And** a `sync_cursors` table keyed by source replaces the fixed Apple settings keys, with the live Apple cursor carried over by the migration rather than dropped (dropping it would force a resync through `isFullResync()`, the mass-tombstone path `deferred-work.md` flags as unguarded)
**And** `LocalStore` is constructor-bound to one source and exposes `readonly source`, which `SyncEngine.run()` asserts against at run start
**And** `connector` remains untouched as the provenance key feeding survivorship priority — widening it would silently demote candidates in `candidateOrdering.ts` rather than erroring
**And** no Outlook code ships: this removes the structural obstacle to multi-account, it does not add multi-account

Design spec: `specs/012-sync-source-scoping/spec.md`. Issue: `PersonalFlow-bv4`.

### Story 54.1: Connect a Microsoft 365 Account

As a user with contacts in Outlook,
I want to connect my Microsoft account with clearly-scoped consent,
So that PersonalFLOW can read my Outlook contacts.

**Acceptance Criteria:**

**Given** a new `src/plugins/outlook` plugin accessing core services only via `IPluginContext` (ADR-011 — actually respected, verified by an architecture test, no relative imports into `src/services`)
**When** the user connects an account from Settings
**Then** OAuth runs with PKCE (RFC-8252 pattern already used for LinkedIn/Gmail) requesting the minimal `Contacts.Read` scope — read-only per v1 scope (FR-AR47, NFR-AR1: opt-in, clearly labeled cloud connection)
**And** tokens are stored via the existing secure token-store pattern; disconnect revokes local tokens and offers deletion of synced source records
**And** the connector registers in the existing connectors settings panel with i18n + a11y (NFR-AR6)
**And** a cancelled or failed OAuth leaves no partial connector state — no stored tokens, no half-registered connector
**And** no EWS or Outlook-REST endpoint appears anywhere (NFR-AR9)

### Story 54.2: Per-Folder Delta Sync into the Engine

As a user with a connected Microsoft account,
I want my Outlook contacts to appear and stay current in PersonalFLOW,
So that Outlook becomes a live freshness source.

**Acceptance Criteria:**

**Given** a connected account
**When** a sync runs
**Then** contact folders are enumerated (tracked via `contactFolder: delta`) and each folder syncs via `GET /me/contactFolders/{id}/contacts/delta`, following `@odata.nextLink` pages and persisting one `deltaLink` per folder (FR-AR22)
**And** events translate into the 53.1 engine stream: upserts idempotent by Graph `id` (duplicate/replayed entities converge — the 53.3 fixture scenarios pass against the real connector shape), `@removed` applied as tombstones; folder moves (remove+add) do not duplicate contacts
**And** contacts land as Outlook source records via the raw layer (FR-AR24), which flow through the 52.3 matcher for cross-source aggregation
**And** requests respect the throttle budget: ≤4 concurrent per mailbox, `Retry-After` honored on 429/503 (NFR-AR5)
**And** sync triggers are interval + app-focus + manual "Sync now" — no webhooks (FR-AR22)

### Story 54.3: Resync-First Hardening + Photos

As a user whose sync token expires (as Microsoft guarantees it will),
I want recovery to be invisible,
So that token loss never means duplicates or data loss.

**Acceptance Criteria:**

**Given** a delta request answered with `410 Gone` (fresh URL in `Location`) or `syncStateNotFound`
**When** the connector recovers
**Then** it runs the full-resync path (initial sync == resync with empty token) through the engine's reconciliation — zero duplicates, zero data loss, verified by an integration test that expires the token mid-stream (FR-AR23 for Outlook)
**And** contact photos are fetched as separate serialized `/photo/$value` requests only for contacts delta flagged as changed
**And** sync health (last sync per folder, token state, pending conflicts) appears in the per-connector readout from 53.6
**And** a long offline gap (app closed for weeks) is just a longer delta walk or a resync — proven by test

### Story 54.4: Outlook Write-Back (explicitly scoped; deferred until read-path v1 is validated)

As a user editing contacts in PersonalFLOW,
I want my edits optionally written back to Outlook,
So that both systems converge.

**Acceptance Criteria:**

**Given** the read path (54.2/54.3) has been in production long enough to validate sync health (gate, Epic 43-style)
**When** this story is opened
**Then** write-back uses the engine's existing upload path with `Contacts.ReadWrite` scope requested only at enable-time, default off (FR-AR47)
**And** echo suppression via stored `changeKey` comparison (Graph has no transaction-author equivalent — skip delta entries whose changeKey matches our own last write)
**And** the StorageEmpty rail and conflict policies apply unchanged

## Epic 55: Freshness Cockpit

Staleness visible (last_verified_at, sort, dashboard tile, re-check queue), interaction recency fed by Gmail/Calendar, job-change hints from domain mismatches — all as actionable events, never silent edits. Parallel-eligible after Epic 50. (Issues #567 + #568; FR-AR25–31; UX-DR4.)

### Story 55.1: last_verified_at — a Real Verification Timestamp

As a user maintaining contact freshness,
I want each contact to carry when its data was last verified against a source,
So that staleness reflects reality, not the last time I fixed a typo.

**Acceptance Criteria:**

**Given** a contact checked via the embedded LinkedIn tab (change applied or no-change), updated by an extension capture, or explicitly marked "verified" by the user
**When** the event completes
**Then** the contact's `last_verified_at` updates (FR-AR25)
**And** editing a note, tag, or unrelated field does NOT touch it — a regression test proves `updated_at` and `last_verified_at` move independently
**And** existing `linkedin_diff_checked_at` / `linkedin_diff_applied` observations backfill initial values in the story's migration
**And** the field flows snake_case→camelCase through the IPC transform (NFR-AR6)

### Story 55.2: Reconnect Suggestions — a Working Backend for the Dead UI

As a networker,
I want ranked suggestions of contacts going stale,
So that I reconnect before relationships go cold.

**Acceptance Criteria:**

**Given** `EngagementSuggestionsTab` currently calls `getEngagementSuggestions` with no backend
**When** this story ships
**Then** a real handler + service implement it end-to-end, ranking by the existing exponential recency decay (`SuggestionScoringService`, 90-day half-life) over verification + interaction recency (FR-AR26)
**And** the tab renders real data: `days_since_contact`, urgency tiers, reconnect actions
**And** ranking degrades gracefully when interaction data is absent (verification recency only); full verification+interaction ranking activates once 55.4 lands — no dependency on the later story
**And** the new IPC channel updates the contract-integrity snapshot AND the handler-count test in the same PR (MEMORY.md rule)

### Story 55.3: Staleness Everywhere It Matters

As a user,
I want stale contacts visible in the list, on the dashboard, and as a work queue,
So that keeping data fresh becomes a routine, not an archaeology project.

**Acceptance Criteria:**

**Given** `last_verified_at` (55.1)
**When** the contact list renders
**Then** sort/filter by verification staleness is available, rendering in < 200 ms at 5k contacts (FR-AR27, NFR-AR5)
**And** a dashboard tile shows "N contacts unverified for 6+ months" linking to the filtered list
**And** a re-check queue view lists the stalest contacts with one-click open-in-LinkedIn-tab (UX-DR4)
**And** the outdated-info insight (`InsightsService`) keys off `last_verified_at` instead of `updated_at` (FR-AR28)
**And** all surfaces meet i18n + a11y checklists; staleness is never conveyed by color alone (NFR-AR6)

### Story 55.4: Interaction Timestamps from Gmail and Calendar

As a user,
I want the system to know when I last emailed or met each contact,
So that "last interaction" is data, not memory.

**Acceptance Criteria:**

**Given** a Gmail scan seeing a message from/to a matched contact, or a calendar sync linking a meeting attendee
**When** the scan/sync completes
**Then** the contact's most-recent interaction timestamp + type is recorded incrementally — no full-cache invalidation per message (FR-AR29)
**And** interaction writes carry source provenance (gmail/calendar)
**And** scans are idempotent: re-scanning the same period does not regress timestamps

### Story 55.5: "Sort by Last Interaction" Becomes Real

As a user,
I want to sort contacts by when I last interacted with them,
So that the existing UI affordance stops lying.

**Acceptance Criteria:**

**Given** `contact_list_cache` currently hardcodes `NULL as last_interaction_date` (`ContactListService.ts:121-122`)
**When** the cache rebuilds
**Then** `last_interaction_date` / `last_interaction_type` populate from 55.4's data (FR-AR30)
**And** sort orders correctly with never-interacted contacts last, not first
**And** cache updates are incremental on new interactions

### Story 55.6: Job-Change Hints from Email Domains

As a user,
I want a nudge when someone emails me from a company that contradicts my records,
So that job changes surface from signals I already have.

**Acceptance Criteria:**

**Given** an email from `jane@newco.com` while the KG says Jane works at OldCo
**When** the Gmail scan processes it
**Then** a "possible job change — verify on LinkedIn" suggestion is emitted with the evidence (sender domain, current company) — never an automatic edit — into the unified Review Inbox (FR-AR31, UX-DR4/UX-DR7)
**And** free-mail domains (gmail, outlook, etc.) and known-alias domains never trigger it
**And** duplicate hints for the same contact+domain are coalesced; dismissing writes a suppression
**And** accepting routes into the LinkedIn re-check queue (55.3)

## Epic 56: Queryable Career History

"Where did Jane work in 2024?" answered from indexed relation temporality via an asOf(date) API; dead temporal columns resolved by ADR; career history backfilled from rich-profile extraction. (Issue #572; FR-AR39–40, 48; FR-AR48 depends on Epic 51.)

### Story 56.1: Temporal Columns Decided and Enforced

As a maintainer,
I want the schema to contain no temporal columns that nothing writes,
So that the data model tells the truth about what it tracks.

**Acceptance Criteria:**

**Given** entity `valid_from`/`valid_to` are never written (`EntityCRUDRepository.ts:47-71, :232`)
**When** this story ships
**Then** an ADR records the decision — recommended: drop the dead entity columns (honest tombstone model) and promote `works_at` `start_date`/`end_date` to indexed relation columns or indexed generated columns (FR-AR39)
**And** the schema change ships as a reversible migration; existing `works_at` JSON dates migrate into the indexed representation
**And** an architecture test (or documented exception list) enforces "no column no code writes" going forward

### Story 56.2: asOf(date) Employment Queries

As a networker,
I want to ask "where did Jane work in 2024" or "who did I know at Google in 2023",
So that my graph answers questions about the past, not just the present.

**Acceptance Criteria:**

**Given** the indexed temporality from 56.1
**When** `RelationshipServiceFacade.asOf(date)` queries run (employer-of-contact-as-of, contacts-at-company-during-period)
**Then** results are correct across LinkedIn-diff job rotations (verified with a rotated fixture) (FR-AR40)
**And** EXPLAIN QUERY PLAN shows index usage — no full-table JSON extraction (NFR-AR5)
**And** the query is exposed over IPC (contract snapshot updated) and consumed by the contact-detail career timeline

### Story 56.3: Career-History Backfill from Extracted Experiences

As a user enriching a contact from LinkedIn,
I want their whole career history to land in the graph,
So that asOf() has years of history from the very first capture.

**Acceptance Criteria:**

**Given** a rich-profile extraction (Epic 51) returning `experiences[]` with companies, titles, and dates
**When** the user applies the enrichment
**Then** past positions create dated historical `works_at` relations (ended, with `start_date`/`end_date`), deduplicated against existing relations by company + overlapping period (FR-AR48)
**And** each backfilled relation carries provenance (`source: linkedin_enrichment`, confidence)
**And** conflicting overlaps (extraction says X, graph says Y for the same period) queue in the unified Review Inbox (UX-DR7) rather than overwrite
**And** re-applying the same enrichment is idempotent

## Epic 57: Capture Health & Diagnostics

Extraction-source telemetry, a diagnostics panel, one DOM extractor — LinkedIn DOM drift becomes visible before users see garbage. (Issue #574; FR-AR43–45; UX-DR5; cross-refs #438.)

### Story 57.1: Extraction-Source Telemetry + Queue-Loss Warnings

As a user relying on LinkedIn capture,
I want the extension to record how each capture was extracted and warn when the queue drops data,
So that silent quality decay becomes impossible.

**Acceptance Criteria:**

**Given** a capture completing in the extension
**When** the payload is built
**Then** it is tagged `extraction_source: voyager | dom | manual-edit`, and local counters accumulate source share + selector-failure rate (FR-AR43) — stored locally, never transmitted (NFR-AR1)
**And** when the offline queue overflows its 100-item cap, the popup shows a visible warning with the dropped count instead of silently discarding (FR-AR45)
**And** the rebuilt bundle passes `extension-bundle-sync.test.ts`

### Story 57.2: Diagnostics Panel

As a user,
I want one place showing capture and sync health,
So that I notice LinkedIn DOM drift before my data quality does.

**Acceptance Criteria:**

**Given** telemetry from 57.1
**When** the diagnostics panel (Settings) renders
**Then** it shows: extraction-source share over the last 50 captures (configurable), selector-failure rate, offline-queue state incl. overflow events, and per-connector sync health where available (last sync, token state, pending conflicts — from 53.6, rendered defensively if absent) (UX-DR5)
**And** a DOM-fallback share spike is visually flagged as "LinkedIn may have changed — captures may degrade"
**And** i18n + a11y checklists pass (NFR-AR6)

### Story 57.3: One LinkedIn DOM Extractor

As a maintainer,
I want a single selector surface for LinkedIn parsing,
So that DOM drift has one place to break and one place to fix.

**Acceptance Criteria:**

**Given** the shared `profileExtractor` and the older Cheerio-based `LinkedInParser.ts` (different selector set, no dedicated tests)
**When** this story ships
**Then** `LinkedInParser`'s callers are migrated to the shared extractor and the file is deleted — or both are kept with dedicated fixtures/tests and documented distinct roles (FR-AR44; cross-ref issue #438)
**And** no production code path parses LinkedIn DOM outside the surviving module (architecture test)

## Epic 58: Repo Truth — Context Hygiene (sequenced first)

No artifact in the repo lies to humans or AI agents. Agent-context safety for the whole program — executed before Epics 50–57 (ADR-E3). (Issue #573; FR-AR41–42.)

### Story 58.1: Remove the Artifacts That Lie

As a maintainer whose implementation work is agent-driven,
I want no repo artifact describing a system that doesn't exist,
So that neither humans nor AI agents build on misinformation.

**Acceptance Criteria:**

**Given** `knowledge-graph-schema.sql` (describes a schema the app never ran), `src/prompts/*.yaml` + `PromptLoader` (zero importers), and the three 2025-11 root debt docs
**When** this story ships
**Then** the schema file is deleted or regenerated from live migrations with a generation header; the prompt YAML + loader are deleted (or wired to live services — decision documented); each debt doc gains a prominent `> HISTORICAL (2025-11) — do not cite as current` banner (FR-AR41)
**And** grep confirms no remaining reference to the deleted artifacts

### Story 58.2: Trust Map + Root Sweep

As a maintainer,
I want CLAUDE.md to tell agents what to trust and the repo root to stop shedding debris,
So that every AI session starts from truth.

**Acceptance Criteria:**

**Given** CLAUDE.md's stale counts and the root-level debris (3.6 MB `lint-unused-vars.json`, lint/test outputs, `emergency-patch.js`, one-off `test-*.js`, orphaned `eslint.config.mjs`, ~12 stray images)
**When** this story ships
**Then** CLAUDE.md contains the source-of-truth map (schema → migrations; live prompts → inline locations; dedup thresholds → config; merge semantics → value-decider module) and directory pointers replace rot-prone counts (FR-AR42)
**And** the debris is deleted (or relocated under `assets/`/`docs/` where genuinely used) and `.gitignore` gains patterns preventing recurrence
**And** `npm run typecheck && npm run lint` still pass (nothing deleted was live)

## Epic 59: LinkedIn DMA Connector (EEA/CH)

Swiss/EEA users get the industry's first compliant LinkedIn freshness pipeline: yearly consent, connection snapshots via LinkedIn's official Member Data Portability API, diffed locally into job-change events. (Added during elicitation; FR-AR49–51; depends on Epic 52 foundations.)

### Story 59.1: Validation Spike + Consent Flow

As a Swiss/EEA user,
I want to grant PersonalFLOW consented access to my own LinkedIn data,
So that my connections stay fresh through an official, compliant channel.

**Acceptance Criteria:**

**Given** a time-boxed validation spike (Epic 47 precedent)
**When** it completes
**Then** self-serve access to the "Member Data Portability API (3rd Party)" product is confirmed with a working token against `memberSnapshotData`, and findings (quotas, field coverage, approval friction) are documented before further stories are built (FR-AR49)
**Given** the spike passes and a user connects LinkedIn from Settings
**When** OAuth runs
**Then** the `r_dma_portability_3rd_party` scope is requested with the consent date stored; expiry (≤1 year) is surfaced ahead of time with a guided re-consent flow
**And** the feature is geo-gated (EEA/CH) with an honest explanation elsewhere, clearly labeled as an opt-in cloud connection (NFR-AR1); disconnect revokes tokens and offers source-record deletion

### Story 59.2: Connections Snapshot into Source Records

As a connected user,
I want my LinkedIn connections (with company and position) pulled on demand,
So that my graph has an authoritative, consented LinkedIn baseline.

**Acceptance Criteria:**

**Given** a valid token
**When** a snapshot pull runs
**Then** `GET /rest/memberSnapshotData?q=criteria&domain=CONNECTIONS` is paginated to completion with quota-aware backoff and the correct `LinkedIn-Version` header (FR-AR50)
**And** each connection lands as a `linkedin_api` source record via the raw layer (52.1) — a distinct source from extension captures — flowing through the 52.3 matcher for aggregation
**And** re-pulling is idempotent (no duplicate source records)
**And** the job-change diff (59.3) consumes only complete snapshots — an interrupted pull resumes or restarts without corrupting the previous stored snapshot
**And** pull runs are audited (when, how many, quota state), visible in the diagnostics panel where present

### Story 59.3: Snapshot-to-Snapshot Job-Change Diff

As a user,
I want job changes among my connections detected from consecutive snapshots,
So that career moves surface as events I confirm — the compliant UserGems mechanic.

**Acceptance Criteria:**

**Given** a new snapshot and the previous one
**When** the diff runs locally
**Then** per-connection company/position changes emit events into the unified Review Inbox (UX-DR7) with evidence (old → new, snapshot dates) — never silent edits (FR-AR51)
**And** accepting an event rotates `works_at` through the standard apply machinery with provenance (`source: linkedin_dma`)
**And** events coalesce with email-domain hints (55.6) for the same contact — one review item, two evidence lines
**And** first-snapshot runs (no previous) emit no change events

### Story 59.4: Cadence + Consent Lifecycle

As a user,
I want snapshots pulled on a sensible schedule with my consent respected,
So that freshness is automatic and never outlives my permission.

**Acceptance Criteria:**

**Given** a connected account
**When** the scheduler runs
**Then** snapshots pull on a configurable cadence (default within 14–30 days), pausable per the standard connector controls (FR-AR51)
**And** an approaching consent expiry (≤1 year) surfaces a re-consent prompt; an expired consent pauses pulls and never errors silently
**And** consent revocation (detected via API auth failure) stops pulls immediately and marks the connector state honestly
