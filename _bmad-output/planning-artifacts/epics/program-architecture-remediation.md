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
  - _bmad-output/planning-artifacts/prds/prd-PersonalFlow-2026-01-28/prd.md (constraints/context baseline)
  - _bmad-output/planning-artifacts/architecture.md (constraints/context baseline)
  - _bmad-output/planning-artifacts/epics/index.md (epic numbering + overlap audit, epics 40-49)
workflowType: 'epics'
scope: 'Architecture-review remediation program (2026-07-02): P0 core-loop fixes → identity/golden-record model → shared sync core (Apple rework + Outlook) → freshness surfacing → supporting consolidation'
epicNumberingStartsAt: 50
restoredFrom: '51b5b81d1^:_bmad-output/planning-artifacts/epics.md'
restoredAt: '2026-09-02'
restoreReason: 'Commit 51b5b81d1 (2026-08-14, macOS Extensions Phase 1) overwrote the shared epics.md filename, destroying this program document. Restored verbatim from the parent commit into a dedicated filename so the two programs can no longer clobber each other.'
shardedAt: '2026-10-08'
shardedFrom: '_bmad-output/planning-artifacts/epics-50-59-architecture-remediation.md@f41f55a07'
epicFiles:
  - ./epic-50-linkedin-capture-updates-not-duplicates.md
  - ./epic-51-trustworthy-local-ai.md
  - ./epic-52-non-destructive-identity.md
  - ./epic-53-shared-sync-core-apple-delta.md
  - ./epic-54-outlook-contacts-sync.md
  - ./epic-55-freshness-cockpit.md
  - ./epic-56-queryable-career-history.md
  - ./epic-57-capture-health-diagnostics.md
  - ./epic-58-repo-truth-context-hygiene.md
  - ./epic-59-linkedin-dma-connector.md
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

## Epic Files

Each epic's full text (goal, stories, acceptance criteria) moved verbatim into its own file on 2026-10-08. This program file keeps what the epics share: overview, requirements inventory, epic list and validation.

- [Epic 50: LinkedIn Capture That Updates, Not Duplicates](./epic-50-linkedin-capture-updates-not-duplicates.md)
- [Epic 51: Trustworthy Local AI](./epic-51-trustworthy-local-ai.md)
- [Epic 52: One Person, Many Sources — Non-Destructive Identity](./epic-52-non-destructive-identity.md)
- [Epic 53: Shared Sync Core + Apple Contacts Delta Rework](./epic-53-shared-sync-core-apple-delta.md)
- [Epic 54: Outlook Contacts Sync](./epic-54-outlook-contacts-sync.md)
- [Epic 55: Freshness Cockpit](./epic-55-freshness-cockpit.md)
- [Epic 56: Queryable Career History](./epic-56-queryable-career-history.md)
- [Epic 57: Capture Health & Diagnostics](./epic-57-capture-health-diagnostics.md)
- [Epic 58: Repo Truth — Context Hygiene (sequenced first)](./epic-58-repo-truth-context-hygiene.md)
- [Epic 59: LinkedIn DMA Connector (EEA/CH)](./epic-59-linkedin-dma-connector.md)
