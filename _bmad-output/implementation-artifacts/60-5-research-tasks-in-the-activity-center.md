# Story 60.5: Research Tasks in the Activity Center

Status: backlog

> **Held 2026-12-08: re-plan before use.** Epic 60 is deferred past the Contact-Focused Release (`planning-artifacts/sprint-change-proposal-2026-12-08.md`). Do not start this story from the text below. Corrections verified against code on 2026-12-08:
>
> - `WorkflowType` is at `src/services/kg/orchestration/ActivityRegistry.types.ts:10-22` and has no `'contact_research'`.
> - Epic 15 is done and Epic 86 rebuilt the shell around the Activity Center. Re-check where the card renders. The in-dialog fallback (AC5) stays valid.

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a user running research in the background,
I want research tasks visible in the Activity Center,
so that I can track, retry, or navigate to results without keeping a dialog open.

**Epic context:** Story 60.5 promotes the research task from the in-dialog progress of Story 60.3 into the Epic 15 Activity Center — a card with real-time progress, an artifact link to the resulting suggestions, and a retry that safely re-runs the preview→confirm flow (never a silent re-send). This is Epic 60's **designated de-scope valve** (FR-PE11): if the epic overruns, it ships as a fast-follow and 60.3's in-dialog progress remains the fully-functional fallback. It is additive — it introduces no new data transmission and no new consent surface.

**Audience:** Backend (register the research workflow as an activity + retry re-invocation) + a small renderer addition (artifact-link branch).

**Scope note — there is NO SQLite job queue.** The codebase has no general-purpose durable job/scheduler queue; the "battery-friendly SQLite-backed job queue" mentioned for Monitor polling does not exist and is NOT built here. The Activity Center (`workflow_activities` + `ActivityRegistryService`) is a **progress/observability registry**, not a durable executor. Research tasks are executed by `ParallelResearchService` (60.3) and merely _report_ into the registry. Crash recovery is limited to `ActivityRegistryService.recoverStaleActivities()` marking stale `running` activities `failed` on restart — not re-execution.

## Acceptance Criteria

1. **AC1 — Research task registers as an activity with progress (FR-PE11, UX-PE6).** **Given** a research task is submitted (60.3 `startResearch`), **when** it runs, **then** `ParallelResearchService` registers it via `context.activityRegistryService?.registerActivity({ workflow_type: 'contact_research', title, status: 'running', total_stages })` and reports progress via `updateActivity(...)` through the task lifecycle, completing with `completeActivity(...)` or `failActivity(...)`. It appears as an Activity Center card with real-time progress. Registration is null-safe optional-chaining (`activityRegistryService` is `ActivityRegistryService | null`), mirroring `GmailScanService`.

2. **AC2 — New `contact_research` workflow type (FR-PE11).** Add `'contact_research'` to the `WorkflowType` union (`src/services/kg/orchestration/ActivityRegistry.types.ts:10-21`) and an entry to `WORKFLOW_NOTIFICATION_TIERS` (`:27-42`, recommended tier `'toast'` so completion surfaces a toast; `failActivity` already force-upgrades failures to `'persistent'`).

3. **AC3 — Card artifact link navigates to the resulting suggestions (FR-PE11).** **Given** a completed research task, **when** the user clicks the card's artifact link, **then** they navigate to the resulting `web_research` suggestions in the inbox (`/suggestions`). Implement by (a) writing the created-suggestion count and route into the activity `context` at completion (final `updateActivity`/`completeActivity`, mirroring how `GmailScanService` writes `suggestionsCreated`), and (b) adding a `contact_research` branch to `getArtifactLink` in `src/renderer/src/components/activity/ActivityCard.tsx:30-65` returning `{ path: '/suggestions', i18nKey, count }`. Navigation flows through the existing `onNavigate` prop (`ActivityCard ← ActivitySection ← Expanded.tsx`).

4. **AC4 — Retry re-shows preview→confirm; never silent re-send (FR-PE5, FR-PE17).** **Given** a failed research task, **when** the user clicks retry, **then** the preview→confirm dialog from Story 60.3 is shown again — retry MUST NOT silently re-transmit contact data — and a fresh write-ahead audit intent/completion pair AND a fresh `ParallelCostLedger.recordCostOrBlock` reserve are produced (a retry is a new priced, audited send). Concretely: the `reinvokeWorkflow` switch in `src/electron/handlers/migrated/activityHandlers.ts:88-126` gets a `contact_research` case that, instead of re-running the send, re-opens the 60.3 preview flow for the same `entity_id` (carried in the activity `context`). `ActivityRegistryService.retryActivity` creates the new `pending` activity; the actual re-send only happens after the user re-confirms.

5. **AC5 — In-dialog fallback remains fully functional (FR-PE11 de-scope valve).** **Given** the Activity Center is unavailable OR this story is de-scoped to a fast-follow, **when** research runs, **then** the in-dialog progress from Story 60.3 remains fully functional as the fallback. The registry integration is strictly additive: if `context.activityRegistryService` is null, the research send and its in-dialog states behave exactly as in 60.3 (optional-chaining, no throw).

6. **AC6 — i18n + a11y (NFR-PE7).** New card strings (title, artifact-link label, retry) use `useTranslation()` keys; the card meets the existing Activity Center a11y patterns (expandable card, keyboard-operable buttons, `aria-label` on icon-only controls) — reuse `ActivityCard`/`ActivityDetailPanel`, do not fork them.

## Tasks / Subtasks

- [ ] **Task 1 — Workflow type + tier** (AC: 2)
  - [ ] 1.1 Add `'contact_research'` to `WorkflowType` (`src/services/kg/orchestration/ActivityRegistry.types.ts:10-21`).
  - [ ] 1.2 Add `contact_research: 'toast'` to `WORKFLOW_NOTIFICATION_TIERS` (`:27-42`).
  - [ ] 1.3 Update any exhaustive `WorkflowType` switch/consumers that the compiler flags (e.g. tier maps, frontend `ActivityItem` mapping in `useActivityCenter.ts`).

- [ ] **Task 2 — Register the research task as an activity** (AC: 1, 3, 5)
  - [ ] 2.1 In `ParallelResearchService` (60.3), hold an optional `activityRegistryService` from `context.activityRegistryService` and an `activityId`. In `research(...)`: `registerActivity({ workflow_type: 'contact_research', title: 'Contact research: <name>', status: 'running', total_stages })` (null-safe). Mirror `GmailScanService.ts` (register at start, `updateActivity` for stages, `completeActivity`/`failActivity` at end).
  - [ ] 2.2 On success, write the ingested-suggestion count + `entity_id` + `{ suggestionsCreated }` into the activity `context` via the final `updateActivity`, then `completeActivity(activityId)`. On failure, `failActivity(activityId, message)`.
  - [ ] 2.3 Ensure the whole registry path is optional-chained so a null registry (or de-scope) leaves 60.3 behavior intact (AC5).

- [ ] **Task 3 — Artifact link to suggestions** (AC: 3)
  - [ ] 3.1 Add a `contact_research` branch to `getArtifactLink` (`ActivityCard.tsx:30-65`) returning `{ count: ctx.suggestionsCreated ?? ctx.suggestions_created, i18nKey: 'activity.createdResearchSuggestions', path: '/suggestions' }` when count > 0.
  - [ ] 3.2 Add the i18n key(s) to en.json/fr.json and `tests/setup/i18n-setup.ts`. Confirm the existing `onNavigate={navigate}` wiring (`Expanded.tsx`) carries the click to `/suggestions` — no new nav plumbing needed.

- [ ] **Task 4 — Safe retry (re-preview, not silent re-send)** (AC: 4)
  - [ ] 4.1 Add a `contact_research` case to the `reinvokeWorkflow` helper in `src/electron/handlers/migrated/activityHandlers.ts:88-126`. Instead of re-executing the send, emit an event / return a signal that instructs the renderer to re-open the 60.3 `ResearchPreviewDialog` for the `entity_id` stored in the activity `context`.
  - [ ] 4.2 The re-send only proceeds after the user re-confirms in the preview dialog, which runs the full 60.3 gated path (fresh consent check → `recordCostOrBlock` reserve → allowlist → write-ahead audit → send). Assert no code path re-sends from `retry` without passing back through preview+confirm.
  - [ ] 4.3 `ActivityRegistryService.retryActivity` creates the new `pending` activity (retry_count+1) — reuse it; the new activity transitions to `running` only when the re-confirmed send starts.

- [ ] **Task 5 — Tests** (AC: 1–6)
  - [ ] 5.1 Registry integration: research run registers `contact_research`, reports progress, completes with `suggestionsCreated` in `context`; failure calls `failActivity`.
  - [ ] 5.2 Null-safety/fallback: with `activityRegistryService = null`, research still works and in-dialog states behave as 60.3 (no throw).
  - [ ] 5.3 Artifact link: `getArtifactLink` returns `/suggestions` for a completed `contact_research` with count > 0; `onNavigate` invoked with `/suggestions` on click.
  - [ ] 5.4 **Retry safety (critical):** clicking retry re-opens the preview dialog and does NOT call `fetch`/`ParallelHttpClient.research` until re-confirm; on re-confirm a fresh audit intent+completion pair and a fresh ledger reserve are produced. Assert retry never re-sends silently.
  - [ ] 5.5 i18n/a11y: new keys present; card reuses existing accessible `ActivityCard`.

## Dev Notes

### Previous Story Intelligence (Story 60.3, and 60.4)

- **60.3 owns the research send + in-dialog progress** (queued/running/complete/failed) and the gated path (consent → cap reserve → allowlist → write-ahead audit → send → completion audit). 60.5 makes that same lifecycle also visible as an Activity Center card — it does NOT change the send logic; it adds `registerActivity`/`updateActivity`/`completeActivity`/`failActivity` calls alongside the existing in-dialog state updates.
- **60.4 created the `web_research` suggestions** the card links to. The artifact-link count is the number of suggestions 60.4's ingestor created for that task — write it into the activity `context`.
- **The preview→confirm dialog (`ResearchPreviewDialog`, 60.3) is the reuse target for retry.** Retry re-opens it; it already enforces the four-field payload + cost + gates. This is what makes "retry never silently re-sends" true by construction.

### Existing infrastructure to REUSE

| Need                                              | Reuse                                                                                         | Source                                                                                               |
| ------------------------------------------------- | --------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| Activity registry API                             | `registerActivity` / `updateActivity` / `completeActivity` / `failActivity` / `retryActivity` | `src/services/kg/orchestration/ActivityRegistryService.ts:92,137,160,180,222`                        |
| Registration precedent (null-safe optional-chain) | `GmailScanService` register/update/complete/fail                                              | `src/plugins/gmail/services/GmailScanService.ts:193-204, 318, 394, 476, 482`                         |
| Workflow type + tier unions                       | `WorkflowType`, `WORKFLOW_NOTIFICATION_TIERS`, `ActivityStatus`                               | `src/services/kg/orchestration/ActivityRegistry.types.ts:10-21, 27-42, 44-50`                        |
| Card + artifact link + navigation                 | `ActivityCard.getArtifactLink`, `onNavigate` chain                                            | `src/renderer/src/components/activity/ActivityCard.tsx:30-65`; `ActivitySection.tsx`; `Expanded.tsx` |
| Retry re-invocation                               | `reinvokeWorkflow` switch + `activity:retry` handler                                          | `src/electron/handlers/migrated/activityHandlers.ts:88-126, 200`                                     |
| Activity IPC                                      | `activity:getActive/getRecent/cancel/retry`, `activity:progress` event                        | `src/electron/handlers/migrated/activityHandlers.ts`                                                 |
| `PluginContext` registry handle                   | `context.activityRegistryService: ActivityRegistryService                                     | null`                                                                                                | `src/plugins/core/types.ts:165-200` |

### Architecture decisions

- **Additive, null-safe, de-scopable.** The registry is injected as `... | null`. Every call is optional-chained so this story can be cut to a fast-follow without breaking 60.3. This is the FR-PE11 de-scope valve made concrete.
- **Retry = re-preview, by design.** The single most important safety property: a retry is a NEW consented, priced, audited transmission. It MUST route back through `ResearchPreviewDialog`, not re-fire the last request. The `reinvokeWorkflow` case therefore signals the renderer to re-open the dialog rather than re-executing server-side. Do NOT add a server-side silent re-send path.
- **No durable job queue is introduced.** The activity registry is observability, not scheduling. If a future durable/battery-friendly Monitor scheduler is needed (Epic 47), that is net-new infrastructure (table + enqueue + poll/execute loop) — explicitly out of scope here.
- **Artifact link reuses the Gmail-scan pattern exactly.** Write a count into `context`, add a `getArtifactLink` branch — no new navigation mechanism.

### What this story does NOT do

- No change to the research send, payload chokepoint, gates, or Zod validation — those are 60.3.
- No change to suggestion ingestion or provenance — those are 60.4.
- No durable/background scheduler, no Monitor polling — Epic 47.
- No new consent/data-transmission surface — additive observability only.

### Project Structure Notes

Files to UPDATE:

- `src/services/kg/orchestration/ActivityRegistry.types.ts` — `'contact_research'` + tier
- `src/plugins/parallel/services/ParallelResearchService.ts` — activity register/update/complete/fail (null-safe)
- `src/renderer/src/components/activity/ActivityCard.tsx` — `getArtifactLink` branch
- `src/electron/handlers/migrated/activityHandlers.ts` — `contact_research` retry re-invocation (re-open preview)
- `src/renderer/src/hooks/activity/useActivityCenter.ts` — if the frontend `ActivityItem`/type map needs the new workflow type
- i18n locales, `tests/setup/i18n-setup.ts`
- Tests under `tests/unit/plugins/parallel/**`, `tests/unit/components/activity/**`, `tests/unit/handlers/**`

Files to CREATE: none required (all extensions to existing modules).

### References

- Epic: `_bmad-output/planning-artifacts/epics/epic-60-parallel-contact-research.md` § "Story 60.5", FR-PE11 (de-scope valve), UX-PE6
- Previous stories: `60-3-research-this-contact-preview-send-and-track.md`, `60-4-review-research-results-as-suggestions.md`
- Activity registry (Epic 15): `_bmad-output/implementation-artifacts/15-1-activity-registry-and-first-integration.md`, `15-2-activity-center-ui.md`, `15-4-expandable-activity-cards-with-step-details.md`
- Registration precedent: `src/plugins/gmail/services/GmailScanService.ts`
- Card/artifact-link: `src/renderer/src/components/activity/ActivityCard.tsx:30-65`
- Retry: `src/electron/handlers/migrated/activityHandlers.ts:88-126`

## Open Questions for Architect (resolve before merging the story PR)

1. **Retry re-invocation transport.** Confirm the cleanest way for the `reinvokeWorkflow` `contact_research` case to signal the renderer to re-open `ResearchPreviewDialog` (a dedicated `parallel:reopenResearch` event vs. a return value the retry handler surfaces). It must carry the original `entity_id` from the activity `context`.
2. **`total_stages` for a research task.** Define the stage model (e.g. queued → submitted → polling → ingesting) so progress is meaningful; if the Task API is effectively single-shot, a 1–2 stage model is fine — confirm with 60.3's `getResearchStatus`.
3. **De-scope decision.** Per FR-PE11, confirm whether Epic 60 ships 60.5 in-band or as a fast-follow. If fast-follow, this story is cut and 60.3's in-dialog progress stands alone (no code changes needed to 60.1–60.4).

## Dev Agent Record

### Agent Model Used

(populate when implementing)

### Debug Log References

### Completion Notes List

### File List
