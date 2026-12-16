# Changelog

All notable changes to PersonalFLOW are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [2.0.5] - 2026-12-16

Security hotfix.

### 🔒 Security

- **A plaintext copy of the database stayed on disk after encryption.** When an
  existing unencrypted database is encrypted at startup, a full plaintext copy
  is taken first so a failed encryption can be rolled back. That copy,
  `<database>.unencrypted.backup` in the app data folder, was never deleted:
  the startup cleanup only removes `<database>.backup-<timestamp>` files. Every
  install that was migrated from an unencrypted database therefore kept all its
  contacts readable without the key. The copy is now deleted as soon as
  encryption succeeds, and after a successful rollback. It is kept only if the
  rollback itself fails, because then it is the only intact copy. A startup
  sweep also removes a copy left by an earlier build, once the live database
  is confirmed encrypted. Copies already captured by Time Machine or APFS
  snapshots are outside the app's reach.

## [2.0.4] - 2026-08-17

Patch release. **No application changes** — the last of the releases that exist
only to repair the installer pipeline. Cut from the `v2.0.3` tag with two fixes
cherry-picked; **zero `src/` changes**.

**This is the first release to ship a Windows installer.** Both platforms now
package successfully, verified before release by a dispatch build:

|                                             |                                        |
| ------------------------------------------- | -------------------------------------- |
| `PersonalFLOW-2.0.4-mac-arm64.dmg` / `.zip` | packaged, strict verifier passed       |
| `PersonalFLOW-2.0.4-win-x64.exe`            | **first ever**, strict verifier passed |

### 🐛 Bug Fixes

- **Windows packaging switched native ABIs mid-build.** `build:publish` ran a
  unit test suite in the middle of packaging: `build:mcp` chained `test:mcp`,
  and npm's automatic `pretest:mcp` hook exists specifically to switch native
  modules to the Node ABI. Packaging then tried to unlink a `.node` file that
  vitest had loaded. Unix permits unlinking open files; Windows does not, which
  is why only Windows ever failed. `build:mcp` no longer runs tests —
  `tests/unit/mcp` already runs in the CI test job, so this removes a redundant
  execution rather than coverage.
- **The pre-rebuild clean removed more than it needed to.** It deleted the
  entire `build/` tree; it now removes only `build/Release/*.node`, which is
  what `prebuild-install`'s existence check consults. The removal cannot be
  skipped entirely: `prebuild-install` no-ops when a binding exists, so the
  rebuild would otherwise report success while keeping the previous ABI's
  binary.

### 📝 Notes

Both fixes also apply to `build`, `build:signed`, `build:draft`, `build:mac`
and `build:win`, which all chain `build:mcp`.

Three earlier attempts treated the symptom at the wrong layer — retrying the
delete, narrowing it, and removing it — because a swallowed failure surfaced
three steps later as a misleading `gyp ERR! clean error`. A `workflow_dispatch`
path added in the meantime now packages either platform without publishing, so
this class of failure is reproducible in minutes instead of costing a release.

## [2.0.3] - 2026-08-16

Patch release. **No application changes** — like 2.0.1 and 2.0.2, this exists
only to complete the installer pipeline. Cut from the `v2.0.2` tag with one fix
cherry-picked; **zero `src/` changes**.

2.0.2 published working macOS installers for the first time since 0.10.0, but
stopped short of a complete set and Windows still produced nothing. Both causes
are addressed here.

### 🐛 Bug Fixes

- **Windows: a locked build directory failed silently, breaking the rebuild
  later.** On Windows a freshly written `.node` file stays briefly locked, so
  removing the build directory threw `EBUSY`. The cleanup logged a warning and
  carried on with a stale directory in place; `prebuild-install` then could not
  overwrite it and node-gyp's own clean failed too, so the real fault surfaced
  three steps later as a misleading `gyp ERR! clean error`. The cleanup now
  retries and fails loudly if it still cannot remove the directory.
- **macOS: the upload aborted after 3 of 6 artifacts.** electron-builder
  resolves the target release by listing releases and matching on tag, then
  creates one if it finds no match. That listing is eventually consistent, so a
  release created moments earlier can be missing from it and the create then
  fails with `422 already_exists`. The release is now created before the build
  runs, so the publisher only ever uploads.

### 📝 Notes

`EP_GH_IGNORE_TIME` is now set for the publish step. electron-builder refuses to
upload into a release published more than two hours ago — returning silently
rather than failing — which, with the release matrix running sequentially, could
have produced a green build with no artifacts attached.

**Correction to the 2.0.2 notes.** That entry attributed the `422` to the macOS
and Windows jobs racing each other, and serialised the release matrix on that
basis. The serialisation works and is retained, but it was not the cause: in the
2.0.2 run macOS hit the same `422` while running alone. The race is between
concurrent uploads _within_ a single job, which is what the pre-created release
addresses.

## [2.0.2] - 2026-08-16

Patch release. **No application changes** — like 2.0.1, this exists only to get
working installers published. Cut from the `v2.0.1` tag with two fixes
cherry-picked; **zero `src/` changes**.

2.0.1 confirmed that the earlier Windows and authentication fixes worked, then
failed on the two problems those fixes exposed. This release addresses both.

### 🐛 Bug Fixes

- **Windows build failed on the Node ABI rebuild.** `rebuildForNode()` set
  `npm_config_build_from_source`, which makes `npm rebuild` skip the package's
  `prebuild-install || node-gyp rebuild` install script and compile from source
  — impossible under MSVC. A matching prebuild
  (`better-sqlite3-v12.8.0-node-v127-win32-x64.tar.gz`) existed all along; the
  build simply never asked for it. Dropping the flag lets prebuild-install run
  first, with node-gyp preserved as an automatic fallback for ABIs that have no
  prebuild.
- **Both platforms raced to create the same release.** The macOS and Windows
  matrix jobs each run `electron-builder --publish=always` against the same
  release in the artifacts repo, and electron-builder creates it when missing.
  Starting one second apart, both issued create-a-release and the loser got
  `422 Unprocessable Entity`, aborting its upload — which is why 2.0.1
  published a single orphan `.dmg.blockmap` and no installers. The release
  matrix is now serialised (`max-parallel: 1`), so the first job creates the
  release and the second reuses it.

### 📝 Notes

The 2.0.1 release in the artifacts repository was deleted: it carried only that
orphan blockmap, had zero downloads, and was being advertised as the latest
release ahead of `v0.10.0`, the most recent version with real installers.

## [2.0.1] - 2026-08-16

Patch release. **No application behaviour changes** — 2.0.1 is 2.0.0 with a
working build pipeline. Cut from the `v2.0.0` tag with only the two fixes below
cherry-picked, deliberately excluding unrelated work that landed on `dev` after
2.0.0 was released.

If 2.0.0 is already installed and running, there is nothing here for you. This
release exists because 2.0.0 shipped without installers.

### 🐛 Bug Fixes

- **Windows installer could not be built.** `postinstall` compiled
  `better-sqlite3-multiple-ciphers` from source against Electron 42's headers,
  which fails under MSVC (`cppgc/heap.h: error C3861: '__builtin_frame_address':
identifier not found`). It should never have compiled at all — upstream
  publishes a matching `electron-v146-win32-x64` prebuild. The blocker was that
  `prebuild-install` carried its own nested `node-abi@3.87.0`, which predates
  Electron 42 and cannot resolve its ABI, so the prebuild was never fetched. A
  scoped override pins that copy to `^4.31.0`, matching the override already in
  place for `@electron/rebuild`.
- **Renderer production build failed.** `minify: 'terser'` was configured
  without terser being declared as a dependency; since Vite 3 it is optional, so
  the build died with `[vite:terser] terser not found`. Now declared.

### 🔢 Versions

`package.json`, `package-lock.json` and the Chrome extension manifest all move
to `2.0.1` together. The extension itself is unchanged — the versions are kept
in lockstep because `scripts/build-extension-zip.cjs` names the published ZIP
from `package.json` while Chrome displays the manifest's version.

## [2.0.0] - 2026-08-14

Development window: 2026-05-22 → 2026-08-14 (743 non-merge commits).

This release closes Epics 30/31 (graph), 44 (LinkedIn), 46 (metadata linking),
50–52 (capture, local AI, deduplication), 53 (two-way sync), 55–56 (freshness and
temporal employment), 57–59 (capture health, trust map, LinkedIn DMA) and 61
(graph focus and declutter).

> **Why 2.0.0.** The in-binary API surface (plugin `IPluginContext`, IPC channels,
> MCP tools) changed only additively — no consumer contract was removed. The major
> bump reflects the two surfaces that upgrade _independently_ of the binary and can
> therefore leave a user in a mixed-version state:
>
> 1. **Database** — migrations are **forward-only**, so a database opened by 2.0.0
>    can no longer be read by 0.10.0.
> 2. **Chrome extension** — breaking, separately installed, and with no version
>    handshake to detect the mismatch. It must be reinstalled.
>
> The version also skips 1.x deliberately: the `v1.0.1`–`v1.0.4` tags predate the
> current release line, and a `1.x` number would sort below them for
> `electron-updater`.
>
> **Before upgrading: back up your database, and plan to reinstall the extension.**
> See "Breaking Changes" below.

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

206 fixes landed across the graph renderer, deduplication and merge semantics,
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

118 documentation commits, including the Epic 58 trust map and root sweep, ADRs
0032–0034 (cloud-AI tier feature flag, IPC three-mirror contract ratchet,
extension capture consent and TOFU origin pin), and removal of artifacts that no
longer reflected the shipped code.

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

_Chrome extension — you must reinstall it:_

The LinkedIn extension is versioned and distributed **separately** from the app
(sideloaded via "Load unpacked" or the release zip), and the app performs **no
version handshake** with it — access is gated by origin alone
(`src/plugins/linkedin/server/extensionOriginPolicy.ts`). An outdated extension
therefore fails _silently and differently_ rather than reporting a version error.

- **Extension `1.0.2` → `2.0.0`**, realigned onto the application's version. Treat
  the majors as a matched pair: **app 2.x requires extension 2.x.**
- `content/voyager-interceptor.js` is **removed**, along with its `content_scripts`
  registration for `https://www.linkedin.com/in/*` in the MAIN world. Profile
  capture no longer intercepts Voyager API traffic.
- Capture is gated on explicit consent, with an opt-in UI and an honest refusal
  path when consent is absent.
- The extension origin is now pinned. Because the manifest ships no `key`, the
  extension ID is not stable across machines or reinstalls; operators can pin IDs
  explicitly with the `PF_LINKEDIN_EXTENSION_IDS` environment variable.
- Identity OAuth moved to OpenID Connect.
- Extraction-source telemetry and queue-loss warnings were added
  (`utils/telemetry.js`).

_Other behavioral changes:_

- The AppleScript-based contact scan is retired in favour of native
  `CNChangeHistory`. Existing Apple sync state is migrated automatically.
- Cloud AI providers are no longer exposed; only local providers are selectable,
  with the cloud tier gated at runtime.
- Phantom relationship IPC channels were deleted. They had no callers, so no
  working integration is affected.

_Not breaking:_ the plugin API (`src/plugins/core`) changed additively, and no
live IPC channel or MCP tool was removed.

### 🔌 Compatibility Surfaces

PersonalFLOW exposes four independently-visible contracts. Their upgrade
characteristics differ, which is what the version number has to account for:

| Surface                       | Ships with the app?                        | Changed in 2.0.0                              |
| ----------------------------- | ------------------------------------------ | --------------------------------------------- |
| IPC channels (`kg:*`)         | Yes — atomic with the binary               | Additive; dead channels removed               |
| MCP tools                     | Yes — atomic with the binary               | Additive (consent gating, graph query/delete) |
| Plugin API (`IPluginContext`) | Yes — atomic with the binary               | Additive (`+140 / -3`)                        |
| **Chrome extension**          | **No — installed and upgraded separately** | **Breaking; reinstall required**              |
| Database schema               | Migrated on first launch                   | Forward-only                                  |

Only the extension and the database can leave a user in a mixed-version state.
Both are called out above.

### 🔢 Versioning Note

This release jumps from `0.10.0` to `2.0.0`. The `v1.0.1`–`v1.0.4` tags date from
2025-06-01 and belong to a superseded versioning line; releasing into `1.x` would
produce a version that sorts below them under semver, which `electron-updater`
uses to determine the newest release. `2.0.0` clears them unambiguously.

---

## [0.10.0] - 2026-05-22

See `git log v0.9.0..v0.10.0` for details.

[2.0.4]: https://github.com/ch8ri0s/PersonalFlow/compare/v2.0.3...v2.0.4
[2.0.3]: https://github.com/ch8ri0s/PersonalFlow/compare/v2.0.2...v2.0.3
[2.0.2]: https://github.com/ch8ri0s/PersonalFlow/compare/v2.0.1...v2.0.2
[2.0.1]: https://github.com/ch8ri0s/PersonalFlow/compare/v2.0.0...v2.0.1
[2.0.0]: https://github.com/ch8ri0s/PersonalFlow/compare/v0.10.0...v2.0.0
[0.10.0]: https://github.com/ch8ri0s/PersonalFlow/compare/v0.9.0...v0.10.0
