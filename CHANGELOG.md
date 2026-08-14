# Changelog

All notable changes to PersonalFLOW are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [2.0.0] - 2026-08-14

Development window: 2026-05-22 → 2026-08-13 (735 non-merge commits).

This release closes Epics 30/31 (graph), 44 (LinkedIn), 46 (metadata linking),
50–52 (capture, local AI, deduplication), 53 (two-way sync), 55–56 (freshness and
temporal employment), 57–59 (capture health, trust map, LinkedIn DMA) and 61
(graph focus and declutter).

> **Why 2.0.0.** The application API surface (plugin `IPluginContext`, IPC
> channels, MCP tools) changed only additively — no consumer contract was
> removed. The major bump reflects two things: the database migrations in this
> release are **forward-only**, so a database opened by 2.0.0 can no longer be
> read by 0.10.0; and the version skips 1.x deliberately, because the
> `v1.0.1`–`v1.0.4` tags predate the current release line and a `1.x` number
> would sort below them for `electron-updater`.
>
> **Back up your database before upgrading.** See "Breaking Changes" below.

### ✨ Features

**Knowledge graph visualization (Epics 30, 31, 61)**

- Interactive Sigma.js WebGL knowledge graph with a real canvas renderer
- Mode-aware layouts: hub-spoke and layered bands, plus company-centered work mode
- Community halos via Louvain detection, bridge highlighting, degree-based node sizing
- Edge visual encoding by relation type; dashed edges for former relationships
- Click to isolate a neighborhood and frame the camera; pane click restores; `Esc` clears isolation first
- Focus-driven camera, focus from anywhere, declutter and progressive disclosure
- Company mode full load with dedup and frozen layout
- Legend with edge types and analytics indicators, filter toggles, min-connections filter
- Tag view fits to screen and adapts on resize; filter acts as a visual lens

**Deduplication and identity (Epic 52)**

- Raw source-record layer — a non-destructive identity foundation
- Explainable Fellegi-Sunter matcher with indexed blocking keys
- One engine, one threshold, with embeddings decided
- Survivorship engine: strategy registry, pin store, and survivorship applied at read
- Aggregation-exceptions rule store, making merges reversible
- Merge-review panel showing reasons and star-picks
- Corpus backfill migration plus a user-invoked historical dedup sweep

**Local AI and prompt quality (Epic 51)**

- Local `chat()` on bundled Gemma with honest per-capability AI status
- Validate-and-retry on local LLM output — typed failures instead of silent `[]`
- Dedup JSON contract with few-shot exemplars replacing the YES/NO vote
- Non-destructive sanitizer with untrusted-content isolation
- Prompt-eval harness baselining shipped prompts, with a nightly ratcheted gate
- Only local AI providers are exposed; the cloud tier is gated at runtime

**LinkedIn capture and DMA (Epics 44, 50, 57, 59)**

- Canonical LinkedIn URL normalization; `linkedin_url` as dedupe hash and blocking key
- Lookup-first import — a URL match means update, not duplicate
- "Update existing" capture affordance with a diff/apply reconciliation engine
- Fresher data never loses silently
- Provider-agnostic LLM rich-profile extractor and an "Enrich with AI" panel
- DMA consent flow, connections snapshot pull, snapshot-to-snapshot job-change diff, and a cadence scheduler
- Capture-health diagnostics panel, extraction-source telemetry, and queue-loss warnings
- Consent opt-in UI with honest refusal in the extension; extension origin pinned and capture gated on explicit consent
- Identity OAuth migrated to OpenID Connect

**Two-way sync and Apple Contacts (Epic 53)**

- Provider-agnostic two-way sync engine with a `sync_status` base snapshot
- Conflicts as first-class data, with policy conflicts and quarantine
- Native `CNChangeHistory` capability plus a Node bridge; AppleScript scan retired
- Full bidirectional sync with live watch, O(changes) sync, and a configurable auto-sync interval

**Freshness and temporal data (Epics 55, 56)**

- `last_verified_at` — a real verification timestamp
- Staleness surfaced everywhere on a live query path; sort by last interaction is now real
- Interaction timestamps sourced from Gmail and calendar
- Reconnect-suggestion ranker
- Job-change hints from email domains, upgraded to company→domain matching
- `asOf(date)` employment query API end to end (service, IPC, preload, renderer)
- Career-history backfill with dedup/conflict matching and accept-routing

**Search**

- Hybrid search composing RRF fusion, heading boost, and MMR reranking
- `kg:search:hybrid` IPC handler with a 60/min limit, Zod schema, and preload exposure
- `sqlite-vec` KNN via `vec_entities`, cosine metric, wired end to end
- Soft-delete/restore propagated to `vec_entities` with a chunked backfill
- Network page wired to global `useNetworkSearch` with skeletons, semantic badges, timeout race, and typed fallbacks

**Calendar, MCP, and platform**

- Provider-agnostic calendar account resolver and connector registry; `MicrosoftCalendarConnector`
- MCP per-category consent gating, graph query and delete tools, and an audit trail for every AI agent tool invocation
- `RelationshipInferenceService` for co-attendance, with inferred edges rendered and confirm/dismiss in the graph
- Email and calendar metadata tag-based contact linking
- Network allowlist enforced at both network layers
- Three-mirror IPC contract ratchet; phantom relationship channels deleted
- Scoped Stryker mutation testing (nightly plus a PR diff gate)

### 🐛 Bug Fixes

203 fixes landed across the graph renderer, deduplication and merge semantics,
IPC contracts, OAuth and integration lifecycles, temporal/employment queries,
migrations, and the test suites. Notable areas:

- OAuth/auth lifecycle hardened for Gmail, Apple, and LinkedIn, including renderer notification on loopback OAuth completion
- Write-back consent gates enforced in the Apple Contacts service and sync engine tap
- LinkedIn DMA no longer reports a 403 geo-block as revoked consent
- Both critical `npm audit` advisories resolved; `tar` bumped to clear a critical CVE

### ⚡️ Performance

- Lean, bounded edge-list fetch for the graph instead of loading the whole relations table
- Entity DSL search filters and pagination pushed into SQL; `is_current` filtering moved into SQL
- Entity/relation indexes consolidated to match real query predicates
- Dedup scores on preprocessed entities, yields during comparison, and surfaces truncation
- Stored embeddings reused in the duplicate scan
- Renderer shares readiness state, dedups in-flight gets, and coalesces change storms
- IPC stops recompiling whitelist regexes and double-copying payloads per call
- Logging stops serializing full payloads on hot paths; PII redacted in KG logs
- Startup uses `PRAGMA quick_check` instead of a full `integrity_check`
- Prepared statements cached in `RelationSearchHelper`

### ♻️ Refactoring

100 refactors, concentrated on god-class decomposition, shared OAuth/PKCE
extraction, privacy allowlist construction, and SonarCloud finding remediation.

### 🧪 Tests

99 test commits, including E2E stabilization, visual-regression baselines for the
two-mode graph, provider contract fixtures proven against both Graph and Apple
shapes, and test-collection guards.

### 📝 Documentation

117 documentation commits, including the Epic 58 trust map and root sweep, and
removal of artifacts that no longer reflected the shipped code.

### 💥 Breaking Changes

**Migrations are forward-only. Back up your database before upgrading.** Once
2.0.0 has opened a database, 0.10.0 can no longer read it. Every migration ships
a `down()`, but rolling the whole release back is not a supported path.

_Schema changes applied on first launch:_

- `entities.valid_from` and `relations.valid_from` are dropped
  (`20260712000000-promote-employment-temporality`). The ADR-015 audit confirmed
  both were dead — no writer, always `null` — so no stored data is lost.
  `entities.valid_to` is live and retained. Employment temporality is now served
  by indexed VIRTUAL generated columns.
- The `observations` table is rebuilt from `observations_canonical` via
  `DROP` + `RENAME` (`20260710120000-repair-legacy-observations-schema`) to
  repair databases carrying the legacy column layout.
- `detected_changes` is dropped and Apple sync state is cut over to `sync_status`
  (`20260713010000-cutover-apple-sync-state-to-sync-status`).
- `idx_entities_temporal` is dropped; KG indexes are consolidated to match real
  query predicates (`20260705000000-consolidate-kg-performance-indexes`).

_Behavioral changes:_

- The AppleScript-based contact scan is retired in favour of native
  `CNChangeHistory`. Existing Apple sync state is migrated automatically.
- Cloud AI providers are no longer exposed; only local providers are selectable,
  with the cloud tier gated at runtime.
- LinkedIn capture now requires explicit consent and a pinned extension origin.
  Existing installs will be prompted to opt in and will refuse capture until
  they do.
- Phantom relationship IPC channels were deleted. They had no callers, so no
  working integration is affected.

_Not breaking:_ the plugin API (`src/plugins/core`) changed additively, and no
live IPC channel or MCP tool was removed.

### 🔢 Versioning Note

This release jumps from `0.10.0` to `2.0.0`. The `v1.0.1`–`v1.0.4` tags date from
2025-06-01 and belong to a superseded versioning line; releasing into `1.x` would
produce a version that sorts below them under semver, which `electron-updater`
uses to determine the newest release. `2.0.0` clears them unambiguously.

---

## [0.10.0] - 2026-05-22

See `git log v0.9.0..v0.10.0` for details.

[2.0.0]: https://github.com/ch8ri0s/PersonalFlow/compare/v0.10.0...v2.0.0
[0.10.0]: https://github.com/ch8ri0s/PersonalFlow/compare/v0.9.0...v0.10.0
