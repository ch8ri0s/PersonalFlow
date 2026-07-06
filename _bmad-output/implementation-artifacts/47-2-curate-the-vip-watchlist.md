# Story 47.2: Curate the VIP Watchlist

Status: ready-for-dev

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a user with key relationships,
I want to mark specific contacts for job-change watching,
so that standing monitoring applies to exactly the people I chose and no one else.

**Epic context:** Epic 47 puts VIP contacts under standing job-change watch. Story 47.2 delivers the **user-facing curation surface**: a "Watch for job changes" toggle on a contact's detail view, a locally-stored watchlist with a consent audit entry per change, an expected-monthly-cost hint when adding, and a watchlist management view inside the Integrations → Parallel section. It stores INTENT only — the actual remote watch lifecycle, reconciliation, and scheduled polling are Story 47.3. Toggling here changes local state and records consent; 47.3 makes remote state follow.

**Audience:** Full stack — a renderer toggle + settings sub-view, a thin IPC surface, a backend watchlist store (new SQLite table), and a consent audit entry. No detection calls, no remote watch creation, no scheduler in this story.

**Hard prerequisite (verify first):** Epic 60 Story 60.1 (Parallel connection + consent + `ParallelPlugin` + the Integrations → Parallel settings section + `parallel` branch in `useIntegrationStatus.ts`). **`src/plugins/parallel/` does not exist yet** at time of writing — confirm 60.1 has landed the plugin and the Parallel settings section this story extends. This story is **independent of Story 47.1** (it does not need the detector) but consumes 47.1's documented cost model for the cost-delta hint when available (see Dev Notes).

## Acceptance Criteria

1. **AC1 — "Watch for job changes" toggle on the contact detail view.** When the user views a Contact's detail view and the Parallel integration is **connected**, a "Watch for job changes" toggle is available with clear messaging about the standing data sharing it implies (which fields are transmitted on each check: name, company, job title, and a stored public profile URL when present — nothing else) (FR-PE12, UX-PE5).

2. **AC2 — Toggle disabled with a stated reason when the integration is unavailable.** When the Parallel integration is **disconnected** (or offline), the toggle is disabled and shows the reason (e.g. "Connect Parallel.ai in Settings to enable job-change monitoring") (UX-PE7, NFR-PE4). It never silently no-ops.

3. **AC3 — Toggling persists the watchlist locally + records a consent audit entry.** Turning the toggle on or off persists the watchlist membership to a **local SQLite table** and records a `consent_change` audit entry via `AuditLogService.logEvent` with `integration: 'parallel'` and the contact + action serialized into `metadata_json` (FR-PE5 pattern). No data leaves the device on toggle — this is local consent bookkeeping only.

4. **AC4 — Adding shows the expected monthly cost delta.** When the user turns watching ON, the UI shows the expected monthly cost delta for adding this contact, derived from the mechanism's documented per-watch cost model (from ADR-015 / a configured per-watch monthly estimate) × the scheduled check cadence (FR-PE17 tie-in). Removing does not show a cost.

5. **AC5 — Watchlist management view in the Parallel settings section.** The Integrations → Parallel section gains a watchlist view listing all watched contacts with a total count and a per-contact remove control (UX-PE4). Removing here is equivalent to toggling off on the contact (same store + same consent audit entry).

6. **AC6 — i18n + accessibility.** All strings use `useTranslation()` keys (zero hardcoded text). The toggle, the watchlist list, and the remove controls meet the accessibility checklist: the toggle has an accessible name, the disabled state communicates its reason to assistive tech (not color/opacity alone), icon-only remove buttons have `aria-label`, and any dialog has `DialogDescription` (NFR-PE7).

7. **AC7 — Snake_case backend / camelCase renderer, transformed only at IPC.** The watchlist table and backend service use snake_case (`entity_id`, `created_at`, …); renderer state uses camelCase; the typed IPC client auto-transforms at the boundary (NFR-PE8). New IPC channels are added correctly (see Task 3 — the two-tests-red rule).

8. **AC8 — No remote watch state in this story.** Toggling on does NOT create a remote Monitor watch and does NOT call the detector; toggling off does NOT delete a remote watch. Those are Story 47.3's reconciliation. This story only mutates the local watchlist + audit log. (This keeps 47.2 shippable and independently testable ahead of 47.3.)

## Tasks / Subtasks

- [ ] **Task 1 — Watchlist store (backend + migration)** (AC: 3, 7, 8)
  - [ ] 1.1 Add a migration `src/database/migrations/<timestamp>-add-vip-watchlist.ts` creating `vip_watchlist` (snake_case): `entity_id TEXT PRIMARY KEY` (FK → `entities(id)`), `created_at TEXT NOT NULL DEFAULT (datetime('now'))`, `paused INTEGER NOT NULL DEFAULT 0` (per-contact pause reserved for Story 47.5), and a nullable `detection_handle TEXT` column reserved for Story 47.3's remote-watch id (leave NULL here — do not populate it). Follow the existing migration style (see `20260220000000-add-workflow-activity-tables.ts`). Fix-forward only; never edit a shipped migration.
  - [ ] 1.2 Add a repository (e.g. `src/repositories/VipWatchlistRepository.ts` extending `BaseRepository`) with `add(entityId)`, `remove(entityId)`, `list()`, `has(entityId)`, `count()`. Use `IDatabaseAccess` patterns (single-row reads via `all(...)[0]`, `ON CONFLICT(entity_id) DO NOTHING` needs the PK/UNIQUE — the PK satisfies it).
  - [ ] 1.3 Add a thin service (or fold into the Parallel plugin) that wraps the repo AND records the consent audit entry on each mutation via `ctx.auditLogService.logEvent('consent_change', <description>, { integration: 'parallel', metadata_json: JSON.stringify({ entity_id, action: 'watch_on'|'watch_off' }) })`. Guard for `auditLogService` being null (Gmail guards with `?? undefined` — mirror it).

- [ ] **Task 2 — Consent audit wiring** (AC: 3)
  - [ ] 2.1 On watch-on and watch-off, write exactly one `consent_change` audit entry. `AuditEventType` already includes `'consent_change'` (`src/services/kg/privacy/AuditLogService.ts:20`). The entry shape has no per-contact column — serialize `entity_id` + action into `metadata_json`.
  - [ ] 2.2 Do NOT write an outbound-call audit entry here — no network call happens in this story.

- [ ] **Task 3 — IPC surface** (AC: 3, 5, 7)
  - [ ] 3.1 Add channels for `parallel:watchlist:add`, `parallel:watchlist:remove`, `parallel:watchlist:list`, `parallel:watchlist:has` (payloads snake_case: `{ entity_id }`). Register them via the plugin's handler-factory pattern (mirror `registerGmailHandlers` returning `string[]` of channel names, collected for teardown in `onUnload`).
  - [ ] 3.2 **Two tests go red per new channel** (project rule): the contract-integrity snapshot (`vitest -u`, verify the diff is ONLY your channels) and the handler file's registration-count test. Fix both in the same PR.
  - [ ] 3.3 Add preload wiring + a typed IPC client method (`src/renderer/src/ipc/clients.ts` / `operations`); typed clients never throw — check `result.success`. Preload must transform snake↔camel.

- [ ] **Task 4 — Contact detail toggle** (AC: 1, 2, 4, 6)
  - [ ] 4.1 Add a "Watch for job changes" control to the Contact detail view (`src/renderer/src/components/ContactDetail/`). Reuse the shadcn toggle/switch; gate enabled state on the `parallel` connection status from `useIntegrationStatus`.
  - [ ] 4.2 Disabled state shows the stated reason (AC2). Use a hook to read watch state (`parallel:watchlist:has`) and to mutate it optimistically with rollback on `result.success === false`.
  - [ ] 4.3 On turn-on, render the expected monthly cost delta (AC4). Source the per-watch cost from a single config constant/estimate (reconcile with ADR-015 when 47.1 lands — see Dev Notes); do NOT hardcode a currency string, format via i18n.
  - [ ] 4.4 All strings via `useTranslation()`; accessibility per AC6.

- [ ] **Task 5 — Watchlist management view in settings** (AC: 5, 6)
  - [ ] 5.1 In the Integrations → Parallel section (added by Epic 60 Story 60.1), add a watchlist sub-view listing watched contacts (resolve display names via the entity service / existing contact hooks), a total count, and a per-contact remove button (`aria-label`).
  - [ ] 5.2 Remove routes through the SAME service path as the contact toggle (single source of truth; single consent-audit path).

- [ ] **Task 6 — Tests** (AC: 1–8)
  - [ ] 6.1 Backend unit tests: repo add/remove/list/has/count with a mocked db handle; service test asserting a `consent_change` audit entry is written on each mutation and that NO outbound/detector call occurs.
  - [ ] 6.2 Renderer tests: toggle enabled/disabled by connection status; disabled reason rendered; cost delta shown on add only; optimistic rollback on failure; i18n keys used (no literal strings). Use `fireEvent.change` for the switch where `userEvent` under coverage is flaky.
  - [ ] 6.3 Contract + registration-count tests updated for the new channels.

## Dev Notes

### Scope discipline — intent only, no remote state

The whole point of splitting 47.2 from 47.3 is that **curation is local and reversible with zero network effect**. Do not create Monitor watches, do not call the detector, do not schedule anything. If you find yourself importing the detector from Story 47.1, you have crossed the boundary — stop. Story 47.3 reads this table and reconciles remote state; that is the seam.

### Previous Story Intelligence (Story 47.1)

- 47.1 established the plugin-internal `JobChangeDetector` interface and recorded the mechanism decision + **per-watch cost model** in `docs/architecture-decisions/ADR-015-job-change-detection-mechanism.md`. Use that cost model as the source for AC4's cost delta. If 47.1 has not merged when you implement 47.2 (they can proceed in parallel), use a single well-named config constant for the per-watch monthly estimate and leave a `// TODO(47.1): reconcile with ADR-015 cost model` — do NOT scatter magic numbers.
- 47.1 confirmed vendor isolation lives entirely inside `src/plugins/parallel/`. Keep 47.2's backend watchlist service inside the plugin (or in a repository the plugin owns) so the boundary stays clean; the renderer talks to it only via `parallel:*` IPC.
- 47.1 confirmed API keys use `ctx.secureStorage` (safeStorage), and `auditLogService` on the context is nullable — guard it.

### Real code to build on

- **Integrations settings panel:** `src/renderer/src/components/settings/panels/IntegrationsPanel.tsx` renders `services[]` → `<IntegrationCard>` (data-driven, line ~219). Per-service detail is `IntegrationDetailDialog.tsx`. The connect/disconnect/status dispatch is `src/renderer/src/hooks/app/useIntegrationStatus.ts` — Epic 60 adds the `parallel` branch there; the watchlist view is a NEW sub-component rendered inside the Parallel detail.
- **Contact detail view:** `src/renderer/src/components/ContactDetail/` (see `tabs/` for the LinkedIn tab precedent, e.g. `LinkedInTabCheckUpdatesPanel.tsx`, and controllers like `useLinkedInTabController.ts`). The toggle can sit in the profile/overview area or an integrations sub-section — match the existing layout; do not invent a new tab.
- **Audit log:** `src/services/kg/privacy/AuditLogService.ts` — `logEvent(eventType, description, { integration?, processed_locally?, metadata_json? })` (line 88). `'consent_change'` is a valid `AuditEventType` (line 20). Entries are stored as `AuditLog` entities; there is no per-contact column, so serialize into `metadata_json`.
- **Toast:** the app uses `react-hot-toast` (not sonner). Use it for success/failure feedback consistent with existing settings actions.
- **Migration style:** `src/database/migrations/` (e.g. `20260220000000-add-workflow-activity-tables.ts`). Schema truth is the migrations dir — never the root `knowledge-graph-schema.sql`.

### IPC + naming rules (project-specific gotchas)

- snake_case in payloads, camelCase renderer methods; `createIPCClient` auto-transforms both ways. Typed clients never throw — always check `result.success`.
- A new `kg:*`/`parallel:*` channel turns TWO tests red: the contract-integrity snapshot and the handler registration-count test. Both in the same PR.
- Preload must transform snake→camel (there's a documented trap where skipping it breaks the consumer shape).
- Zod schemas validate IPC payloads and use snake_case field names; use `.strict()` (never `.passthrough()`).

### What this story does NOT do

- ❌ No Monitor watch creation / deletion, no detector calls, no reconciliation (Story 47.3).
- ❌ No scheduler / polling (Story 47.3).
- ❌ No pause/resume controls — the `paused` column exists but is written by Story 47.5. Do not surface pause UI here.
- ❌ No `job_change` suggestion type, no career writes (Story 47.4).
- ❌ No Activity Center card (Story 47.5).

### Project Structure Notes

Files to CREATE:

- `src/database/migrations/<timestamp>-add-vip-watchlist.ts`
- `src/repositories/VipWatchlistRepository.ts`
- Watchlist service (inside `src/plugins/parallel/` or a plugin-owned module) + handler registration
- Renderer: a watch-toggle component under `src/renderer/src/components/ContactDetail/`, a watchlist sub-view under `settings/panels/`, a `useVipWatchlist` hook, and IPC client methods
- Tests for each

Files to UPDATE:

- The Parallel plugin `index.ts` (register the new watchlist handlers, collect channels for teardown)
- IPC client/operations + preload for the new channels
- Contract-integrity snapshot + registration-count test

### References

- Epic file: `epic-47-job-change-monitoring.md` § "Story 47.2"; UX-PE4/PE5/PE7 (source: `_bmad-output/planning-artifacts/archive/epics-parallel-enrichment.md` L90–96)
- Epic 60 foundation: `epic-60-parallel-contact-research.md` Story 60.1 (Parallel settings section, `useIntegrationStatus` parallel branch), FR-PE5, NFR-PE7/PE8
- Audit log: `src/services/kg/privacy/AuditLogService.ts`
- Settings panel: `src/renderer/src/components/settings/panels/IntegrationsPanel.tsx`, `hooks/app/useIntegrationStatus.ts`
- Contact detail: `src/renderer/src/components/ContactDetail/` (LinkedIn tab precedent for an integration-owned contact sub-panel)
- Previous story: `_bmad-output/implementation-artifacts/47-1-detection-mechanism-validation-spike.md` (cost model source, plugin boundary)
- MEMORY: `feedback_ipc-payload-key-must-be-camelcase`, `feedback_preload-ipc-payload-transform`, `feedback_ipc-prefix-three-mirrors`, `feedback_kg-change-broadcast-required`

## Open Questions for Architect (resolve before merging)

1. **Where does the watch toggle physically live on the contact detail view** — a field in the overview, or an integrations sub-section? Match whatever Epic 44's LinkedIn tab / Epic 60's research action established for per-contact integration affordances.
2. **Does turning the watch on need a `kg:change` broadcast** so other open views (the settings watchlist count) update live, or is a local refetch acceptable? If multiple surfaces show watch state, prefer the broadcast pattern.
3. **Cost-delta cadence assumption.** AC4's monthly delta = per-watch cost × checks/month. The check cadence is set in Story 47.3. Confirm the default cadence to display now (and reconcile when 47.3 finalizes it).

## Dev Agent Record

### Agent Model Used

(populate when implementing)

### Debug Log References

### Completion Notes List

### File List
