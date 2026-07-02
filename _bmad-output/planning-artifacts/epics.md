---
stepsCompleted: ['step-01-validate-prerequisites']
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

**Shared sync core + Apple rework + Outlook connector (#575)**

- FR-AR19: A shared two-way sync engine implements the vdirsyncer decision table over a `sync_status` base-snapshot table (`source, ident, remote_ref, remote_version, local_version, content_hash_remote, content_hash_local, tombstoned_at`), with content-hash change detection, per-item commit/retry, and the StorageEmpty rail (abort if a non-empty side becomes suddenly empty).
- FR-AR20: Sync conflicts are stored as first-class data and resolved by policy or user review — never silently at ingest; no wall-clock timestamps in sync decisions.
- FR-AR21: The Apple connector replaces AppleScript full-scan with `CNChangeHistoryFetchRequest` (ObjC N-API addon; `getChanges(sinceToken)`), sets `transactionAuthor: "PersonalFLOW"` on writes and excludes it on fetch (echo suppression), and handles `DropEverythingEvent` / `changeHistoryExpired` via the resync path. Sync operates on per-container source records (`shouldUnifyResults=false`).
- FR-AR22: The Outlook connector syncs via Microsoft Graph per-folder delta queries (persisted `deltaLink` per folder), applies `@removed` tombstones, upserts idempotently by `id` (replays expected), fetches photos separately, and treats `410 Gone`/`syncStateNotFound` as the first-class resync path. Polling on interval + app-focus (no webhooks on desktop).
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

- Plugin boundary: new connector code lives under `src/plugins/*` and accesses core services via `IPluginContext` (ADR-011) — and should *actually* respect it (review found the boundary aspirational; new code must not add violations).
- The ObjC N-API addon for CNChangeHistory follows the existing native-module strategy (`NATIVE_MODULES_QUICK_START.md`, `scripts/rebuild-native.cjs`); SQLite-reading unit tests stay native-module-free (MEMORY.md rule).
- New `kg:*` IPC channels update BOTH the contract-integrity snapshot and the handler-count test in the same PR (MEMORY.md rule).
- Extension bundle changes re-run `build:extension-bundle` + `extension-bundle-sync.test.ts` (Epic 44 precedent).
- No starter template (brownfield); migrations via `npm run migration:create`.

### UX Design Requirements

The 2026-01 UX spec predates this scope; the following UX-DRs derive from the review, the reference research (folk/Dex patterns), and existing panel conventions:

- UX-DR1: **Merge-review panel upgrade** — show *why* records were flagged (per-field match-weight breakdown), keep all values, star-pick the primary per multi-value field (folk pattern); merge/dismiss writes keep-together/keep-separate rules.
- UX-DR2: **Capture-time link affordance** — when a capture matches an existing contact, the extension popup offers "Update existing <name>" as the primary action (Dex "link existing" pattern) with a field-level preview of what will change.
- UX-DR3: **Conflict review queue** — sync/capture conflicts land in a reviewable queue (per-field accept/reject), consistent with the existing DuplicateManagement/diff-modal conventions; never a blocking modal storm.
- UX-DR4: **Freshness surfaces** — staleness sort/filter in the contact list, a dashboard tile ("N contacts unverified 6+ months"), a re-check queue view for the LinkedIn tab, and job-change suggestions as actionable events ("verify on LinkedIn") — never silent field updates.
- UX-DR5: **Diagnostics panel** — extraction-source share (voyager/DOM/manual), selector-failure rate, offline-queue state incl. overflow warnings, per-connector sync health (last sync, token state, pending conflicts).
- UX-DR6: All new surfaces meet the standing checklist: i18n keys, `DialogDescription`, `aria-label` on icon buttons, keyboard navigation, non-color-only status indicators.

### FR Coverage Map

{{requirements_coverage_map}}

## Epic List

{{epics_list}}
