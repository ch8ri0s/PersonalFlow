# Story 47.1: Detection Mechanism Validation Spike

Status: ready-for-dev

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a developer de-risking standing web monitoring,
I want a validated job-change detection mechanism behind a plugin-internal interface,
so that the remaining Epic 47 stories build on a proven mechanism that can be swapped without any change leaking outside the Parallel plugin.

**Epic context:** Epic 47 "VIP Job-Change Monitoring" puts selected VIP contacts under standing job-change watch. Story 47.1 is the **de-risking foundation**: it introduces the plugin-internal `JobChangeDetector` interface that every later Epic 47 story programs against, evaluates the two candidate mechanisms (primary: Parallel Monitor API; fallback: scheduled Task-API batch re-research), and records the mechanism decision as an ADR. It is a **spike** — the value it delivers is a _proven, swappable mechanism plus a written decision_, not a shipped user feature. No UI changes.

**Audience:** Backend / plugin-internal only. Everything lives under `src/plugins/parallel/` behind the vendor-isolation boundary (NFR-PE6). No renderer, no IPC channels, no DB migrations in this story.

**Hard prerequisite (verify before starting):** This story builds on the **Epic 60 Parallel connector foundation** — specifically Story 60.1 (connect Parallel.ai, `ctx.secureStorage` API key, `ParallelConnector`/`ParallelPlugin` registered) and Story 60.2 (cost ledger chokepoint). At the time this story was written **`src/plugins/parallel/` does not yet exist** — the Gmail/LinkedIn/Calendar plugins are the only ones present. Confirm Epic 60's foundation has landed (the plugin directory, the plugin-internal Parallel HTTP client, and the ledger write chokepoint) before implementing. If it has not, this story is BLOCKED on Epic 60 and must not stub a fake plugin.

**Vendor-isolation boundary (non-negotiable, NFR-PE6):** The mechanism specifics (Parallel Monitor endpoints, Task-API endpoints, any future vendor) live **entirely inside** the plugin, behind the `JobChangeDetector` interface. No code outside `src/plugins/parallel/` may reference a mechanism detail. A future provider swap (Exa, Epic 29 piggyback) must touch only the plugin's detector implementations, never core services.

## Acceptance Criteria

1. **AC1 — Plugin-internal `JobChangeDetector` interface exists.** A TypeScript interface (e.g. `src/plugins/parallel/detection/JobChangeDetector.ts`) defines the full detection contract that BOTH candidate mechanisms implement: create a per-contact detection, remove a per-contact detection, check for detection events, and verify that a removed detection is actually gone remotely. Suggested shape (adjust names to match plugin conventions, keep the four capabilities): `createDetection(subject: DetectionSubject): Promise<DetectionHandle>`, `removeDetection(handle: DetectionHandle): Promise<void>`, `checkForEvents(handles: DetectionHandle[]): Promise<DetectionEvent[]>`, `verifyRemoved(handle: DetectionHandle): Promise<boolean>`. Value objects (`DetectionSubject`, `DetectionHandle`, `DetectionEvent`) are plugin-internal types.

2. **AC2 — Vendor isolation holds.** No file outside `src/plugins/parallel/` references any mechanism specific (no `monitor`, no Parallel/Exa endpoint, no Task-API call). Verified by grep and by the existing ESLint plugin boundary. The interface and both implementations are the ONLY surface; core services never see a mechanism detail (NFR-PE6, Epic 60 vendor-isolation note).

3. **AC3 — Payload conformance to the NFR-PE1 chokepoint.** Whatever a detection transmits about a contact passes through the SAME single whitelisting payload-builder chokepoint Epic 60 established (name, company, job title, and a stored public profile URL when present — nothing else). The evaluation documents that both mechanisms route their outbound subject data through that chokepoint; no detection path may transmit email, phone, notes, observations, or relationship data (NFR-PE1).

4. **AC4 — Parallel Monitor API evaluated (primary candidate).** The evaluation documents, for the Parallel Monitor API: (a) per-watch cost model, (b) event latency characteristics, (c) payload conformance to the NFR-PE1 chokepoint, and (d) **verified** that deleting a watch actually removes the remote watch state (this is the FR-PE4 prerequisite — disconnect must be able to delete all remote watches). "Verified" means a live call created a watch and a subsequent delete + `verifyRemoved` confirmed removal against the API.

5. **AC5 — Fallback candidate prototyped (scheduled Task-API batch re-research).** The fallback implements the SAME `JobChangeDetector` interface by batch-re-researching watched contacts via the Parallel Task API and diffing the returned current employer against the KG's current `works_at`. Its cost model is documented at **10 / 50 / 200-contact** watchlist sizes.

6. **AC6 — Mechanism decision recorded as an ADR.** The decision is recorded as `docs/architecture-decisions/ADR-015-job-change-detection-mechanism.md` (next free ADR number — the highest existing is ADR-014). The ADR follows the existing ADR format (`# ADR-015: …`, `**Status:** Accepted`, `**Date:**`, `## Context`, `## Decision`, `## Consequences`) and includes the head-to-head cost comparison from AC4/AC5.

7. **AC7 — ADR records the designated vendor-swap candidates.** The ADR records, from the Epic 60 vendor-isolation note: primary swap candidate **Exa** (deep-reasoning search with `output_schema` + citations; Monitors at $15/1k requests; webhook-first, so a polling adaptation is required; flag their `/research/v1` → `/search` migration as API-churn risk); secondary the **no-new-vendor Epic 29 piggyback** (Claude/OpenAI web-search tools + Task-batch re-research); and that **B2B data-broker APIs (People Data Labs, Apollo, Clearbit-style) remain explicitly rejected** (brand-incompatible, legally fragile — Proxycurl precedent).

8. **AC8 — Live detection test passes.** The chosen implementation passes a live test that detects at least one known job change end-to-end (create detection → check → observe a `DetectionEvent`). This test may be gated behind an env flag / `describe.skipIf(!process.env.PARALLEL_API_KEY)` guard so CI without a key does not fail, but it MUST run green with a real key.

9. **AC9 — No UI ships in this story.** No renderer changes, no new IPC channels, no settings-panel changes, no DB migrations. The story's only artifacts are the interface, the two implementations, the ADR, and tests.

## Tasks / Subtasks

- [ ] **Task 1 — Define the `JobChangeDetector` interface + value objects** (AC: 1, 3)
  - [ ] 1.1 Create `src/plugins/parallel/detection/JobChangeDetector.ts` with the interface and the plugin-internal value objects (`DetectionSubject`, `DetectionHandle`, `DetectionEvent`). `DetectionSubject` carries ONLY the whitelisted fields (name, company, job title, optional public profile URL) — do not add contact PII fields to it.
  - [ ] 1.2 `DetectionEvent` shape must carry what Story 47.4 will need: subject reference (entity id), detected new employer/title, citation URLs, detection timestamp, and a confidence signal. Keep it plain-data (no HTML), aligned with NFR-PE10.
  - [ ] 1.3 Route any outbound subject serialization through the Epic 60 whitelisting payload-builder chokepoint (do not build a second payload path). If Epic 60's chokepoint is not a shared function you can call, coordinate — do NOT duplicate the whitelist.

- [ ] **Task 2 — Implement the primary detector (Parallel Monitor)** (AC: 4)
  - [ ] 2.1 `src/plugins/parallel/detection/ParallelMonitorDetector.ts implements JobChangeDetector`, using the Epic 60 plugin-internal Parallel HTTP client (Monitor endpoints).
  - [ ] 2.2 Implement `createDetection` (one Monitor watch per contact), `removeDetection` (delete the remote watch), `checkForEvents` (poll for detection events — desktop cannot receive webhooks, so events are pulled, never pushed), and `verifyRemoved` (confirm the remote watch is gone).
  - [ ] 2.3 Capture, during a live evaluation, the per-watch cost, observed event latency, payload conformance, and the delete-actually-removes verification. These feed the ADR.

- [ ] **Task 3 — Prototype the fallback detector (Task-API batch re-research)** (AC: 5)
  - [ ] 3.1 `src/plugins/parallel/detection/TaskApiReResearchDetector.ts implements JobChangeDetector`, using the Epic 60 Task API path.
  - [ ] 3.2 `checkForEvents` batch-re-researches the watched subjects and diffs the returned current employer against the KG's current `works_at` (read via the injected relationship service — through `ctx`, never a direct import). Emit a `DetectionEvent` only on a real diff.
  - [ ] 3.3 Document the cost model at 10 / 50 / 200-contact watchlist sizes (batch sizing × per-request cost). These feed the ADR.

- [ ] **Task 4 — Write ADR-015** (AC: 6, 7)
  - [ ] 4.1 Create `docs/architecture-decisions/ADR-015-job-change-detection-mechanism.md` following the existing ADR format (see ADR-011 for structure).
  - [ ] 4.2 Record: the two candidate cost models side-by-side, event-latency comparison, the delete-verification result, the chosen mechanism + rationale, and the Consequences (what Story 47.3 programs against).
  - [ ] 4.3 Record the vendor-swap candidates and the rejected-broker list exactly as AC7 specifies.

- [ ] **Task 5 — Live detection test + unit tests** (AC: 8)
  - [ ] 5.1 `tests/…/plugins/parallel/detection/` — unit tests for both detectors using mocked HTTP clients: assert the interface contract, assert payload whitelist conformance (a test proving no field beyond the four allowed can appear), assert `checkForEvents` emits an event only on a real diff (fallback), assert `verifyRemoved` semantics.
  - [ ] 5.2 A live/integration test gated behind `PARALLEL_API_KEY` presence (`describe.skipIf`) that exercises the chosen detector end-to-end and detects at least one known job change. Never let it fail CI when the key is absent; never let it pass silently when the key IS present but the flow breaks (skip-vs-error distinction — see MEMORY: `integration-skip-vs-error`).

- [ ] **Task 6 — Verify boundary + gates** (AC: 2, 9)
  - [ ] 6.1 Grep to prove no file outside `src/plugins/parallel/` references a mechanism specific.
  - [ ] 6.2 `npm run typecheck && npm run lint` green. Confirm the ESLint plugin boundary passes (no absolute `src/services/**` value imports from the plugin).
  - [ ] 6.3 Confirm zero renderer/IPC/migration diff.

## Dev Notes

### Why this is a spike, and what "done" means

The deliverable is a _decision plus a proven, swappable mechanism_ — not a user-visible feature. The single most important property: **the mechanism choice never leaks past the plugin boundary.** Get `JobChangeDetector` right and Stories 47.3/47.4 program against a stable interface even if the underlying vendor changes later. This mirrors how Story 46.1 introduced `EmailHeaderEnvelope` as a contract every later story consumes.

### Prerequisite reality check — Epic 60 must exist first

**`src/plugins/parallel/` does not exist yet.** The present plugins are `apple-contacts/`, `calendar/`, `calendar-core/`, `core/`, `gmail/`, `linkedin/`. This story assumes Epic 60 Stories 60.1 + 60.2 have created:

- `ParallelPlugin` (a `Plugin` lifecycle class) registered in `src/electron/initialization/integration-services.ts`,
- `ParallelConnector` (an `IDataConnector`, `authMethod: 'api_key'`, new `sourceType: 'enrichment'`),
- the plugin-internal Parallel HTTP client (Task + Monitor endpoints) behind a thin interface,
- the single whitelisting payload-builder chokepoint (NFR-PE1),
- the cost-ledger write chokepoint (Story 60.2).

If any of these is missing, STOP — this story is blocked on Epic 60, and you must not fabricate a plugin skeleton to "unblock" it.

### Plugin architecture facts you must respect

- The lifecycle interface is named **`Plugin`** (not `IConnectorPlugin`) — `src/plugins/core/types.ts:45`. `PluginContext` (the injected service bag, `types.ts:165`) is how a plugin reaches core services: `entityService`, `relationshipService`, `settingsService`, `secureStorage`, `auditLogService` (nullable), `activityRegistryService`, `db`, `connectorRegistry`, `transactionManager`, `ipcFactory`.
- The data-layer `IDataConnector`, `ConnectorSourceType`, and `AuthMethod` live in a DIFFERENT file: `src/services/kg/integrations/connectors/types.ts` (`sourceType` union at line 14; Epic 60 adds `'enrichment'` there AND in the renderer mirror `src/renderer/src/hooks/app/useConnectors.ts:16`). The detector work in THIS story does not touch those — it lives purely inside the plugin.
- API key access is via **`ctx.secureStorage`** (`SecureStorage` interface, `core/types.ts:78` — `getPassword/setPassword/deletePassword`), backed by Electron **`safeStorage`** (`src/utils/keychain.ts`), NOT `keytar`. ESLint HARD-blocks importing `utils/keychain` from a plugin — always go through `ctx.secureStorage`.
- ESLint (`eslint.config.js` lines 357–413) blocks **absolute** `**/src/services/**` and `**/src/repositories/**` value imports from `src/plugins/**` (type-only allowed via `allowTypeImports`). `src/plugins/core/**` is exempt. Relative imports are intentionally allowed for genuinely shared infra, but for THIS story reach core services through `ctx`.

### Detection realities

- **Desktop apps cannot receive webhooks** — Monitor events are PULLED by polling in Story 47.3's scheduler, never pushed. So `checkForEvents` is a poll, and the Exa swap candidate (webhook-first) will need a polling adaptation (noted in the ADR).
- **`verifyRemoved` is load-bearing for FR-PE4.** Story 47.3 completes "disconnect deletes all remote watches BEFORE the API key is removed." That is only safe if delete is verifiable here. Do not treat a 200 on delete as proof — confirm the watch is actually gone.
- **Cost feeds the ledger.** Every check in Story 47.3 writes a ledger cost entry through Epic 60's chokepoint. The cost models documented here are what the watchlist UI (Story 47.2) shows as the "expected monthly cost delta."

### ADR conventions

- ADRs live in `docs/architecture-decisions/`. Highest current is `ADR-014-coverage-on-new-code-gate.md` → use **ADR-015**. (Note: git history references 4-digit `ADR-0005` etc., but the canonical on-disk convention is 3-digit `ADR-0NN` — follow the on-disk files.)
- Format reference: `docs/architecture-decisions/ADR-011-plugin-and-data-connector-layered-extension-model.md` (Status / Date / Amends / Related / Context / Decision tables).

### Testing standards

- Unit tests are native-module-free — mock the HTTP client, never hit the network in unit tests. The live test is a separate, key-gated integration test.
- Follow the skip-vs-error rule: a missing `PARALLEL_API_KEY` SKIPS the live test; a present key that produces a broken flow FAILS it. Never a silent pass.

### What this story does NOT do

- ❌ No watchlist UI, no toggle, no settings panel (Story 47.2).
- ❌ No scheduler, no reconciliation, no disconnect wiring (Story 47.3).
- ❌ No `job_change` suggestion type, no career-history writes (Story 47.4).
- ❌ No Activity Center card, no pause/resume, no cost display (Story 47.5).
- ❌ No IPC channels, no preload, no renderer, no DB migrations.

### Project Structure Notes

Files to CREATE (all plugin-internal):

- `src/plugins/parallel/detection/JobChangeDetector.ts` (interface + value objects)
- `src/plugins/parallel/detection/ParallelMonitorDetector.ts`
- `src/plugins/parallel/detection/TaskApiReResearchDetector.ts`
- `docs/architecture-decisions/ADR-015-job-change-detection-mechanism.md`
- `tests/…/plugins/parallel/detection/*.test.ts` (unit + key-gated live)

Files to UPDATE: none expected outside the plugin. The detector is instantiated by the plugin (wiring lands with the scheduler in Story 47.3), so no `integration-services.ts` change is required by THIS story unless you choose to construct the detector eagerly in the plugin's `onLoad` (optional; if you do, keep it inside `src/plugins/parallel/index.ts`).

License header: `src/plugins/parallel/` is a commercial-license plugin like Gmail — mirror the SPDX header used in `src/plugins/gmail/index.ts` (`LicenseRef-PersonalFLOW-Commercial`), NOT the EUPL-1.2 header used by `core/` and shared services.

### References

- Epic file: `_bmad-output/planning-artifacts/epics/epic-47-job-change-monitoring.md` § "Story 47.1"
- Epic 60 (foundation this depends on): `_bmad-output/planning-artifacts/epics/epic-60-parallel-contact-research.md` — Design Principles (vendor isolation, Exa swap), NFR-PE1/PE6/PE9/PE10, Stories 60.1/60.2
- Plugin contract: `src/plugins/core/types.ts` (`Plugin` L45, `PluginContext` L165, `SecureStorage` L78)
- Connector data-layer types: `src/services/kg/integrations/connectors/types.ts` (`ConnectorSourceType` L13, `AuthMethod` L19)
- Reference plugin: `src/plugins/gmail/index.ts` (lifecycle, `ctx.secureStorage` use), `src/plugins/gmail/GmailConnector.ts`
- ESLint boundary: `eslint.config.js` L357–413
- ADR format reference: `docs/architecture-decisions/ADR-011-plugin-and-data-connector-layered-extension-model.md`
- NFR set (shared with Epic 60): `epic-60-parallel-contact-research.md` § "Non-Functional Requirements"

## Open Questions for Architect (resolve before merging)

1. **Where exactly does Epic 60's whitelisting payload chokepoint live, and is it callable from the detection layer?** The detector must reuse it, not duplicate the whitelist. Confirm the exported function/path.
2. **Detection subject identity.** Monitor watches key on a subject descriptor (name + company + optional URL). How is a `DetectionHandle` mapped back to a PersonalFLOW entity id for Story 47.4? Store the mapping in the watchlist table (Story 47.2/47.3) — confirm that is the plan rather than encoding entity id in a remote field.
3. **Is a `PARALLEL_API_KEY` available for the live test in CI/dev?** If not, the live test only runs locally with a real key; make sure that is acceptable for the "live test passes" AC.

## Dev Agent Record

### Agent Model Used

(populate when implementing)

### Debug Log References

### Completion Notes List

### File List
