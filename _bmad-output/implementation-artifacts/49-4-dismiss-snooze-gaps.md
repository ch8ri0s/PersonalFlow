# Story 49.4: Dismiss / Snooze Gaps

Status: ready-for-dev

## Story

As a user,
I want to dismiss or snooze a gap I can't act on right now,
so that the Profile Gaps panel stays a useful to-do list instead of nagging me about things I've already considered.

**Epic context:** Stories 49.1/49.3 surface per-contact gaps; they always recompute from live graph state. Story 49.4 adds user intent on top: dismiss (hide indefinitely until the underlying data changes) and snooze (hide until a chosen window elapses). State is persisted as **immutable observations** for provenance, and — where Epic 40 is present — an audit-log entry. `gapAnalysis` gains a filtering pass so dismissed/snoozed gaps don't resurface. This is FR-GA6. It must NOT break the "honest about absence" principle: dismissal never invents data; it only suppresses a still-true gap the user chose to defer.

**Audience:** Full stack — persistence + a filter in the service (49.1's `GapAnalysisService`), plus dismiss/snooze controls on the panel (49.3's `ProfileGapsPanel`).

**Key correctness property (Design Principle 1, epic AC3):** once the underlying data is filled, the gap simply ceases to exist — dismissal/snooze state becomes irrelevant. Suppression is only meaningful while the gap is still real.

## Acceptance Criteria

1. **AC1 — Dismiss persists an immutable observation.** Dismissing a gap on a contact writes an observation via `ObservationRepository` recording `gap_type`, action `'dismiss'`, timestamp, and optional `reason`. Observations are immutable (no update/delete) — this is provenance, matching the epic's "honest disclosure" and the KG soft-delete/immutable-observation model. The observation is keyed to the contact `entity_id` and carries the `gap_type` in its `data` JSON.

2. **AC2 — Snooze persists an immutable observation with an expiry.** Snoozing for a chosen window (default offered: 30 days) writes an observation with action `'snooze'`, `gap_type`, `snooze_until` (ISO timestamp = now + window), timestamp, and optional reason.

3. **AC3 — Dismissed gaps do not reappear (until data changes).** After dismiss, `gapAnalysis` for that contact omits that `gap_type` — provided the gap is still otherwise present. The suppression is per-(entity, gap_type). Other gap types on the same contact are unaffected.

4. **AC4 — Snoozed gaps reappear after the window.** While `now < snooze_until`, the gap is hidden. Once `now >= snooze_until`, it reappears if still unresolved. The filter reads the LATEST dismiss/snooze observation per (entity, gap_type) — a newer snooze overrides an older one; a dismiss after a snooze wins (most-recent-intent semantics).

5. **AC5 — Auto-resolution trumps suppression (epic AC3).** If the underlying data is later filled (e.g. an email is added), `gapAnalysis` no longer emits that gap at all — because the deterministic rule no longer fires. The dismissal/snooze observation remains in history (provenance) but is moot. No special "clear the dismissal" logic is required: the gap's absence is decided by the rule, and the filter only ever _removes_ still-present gaps.

6. **AC6 — Re-emergence after a resolved gap regresses.** If a gap was dismissed, then resolved (data filled), then the data is removed again so the gap re-fires — the gap SHOULD reappear (the old dismissal predates the resolution and should not silently suppress the new occurrence). Implement by comparing the latest dismiss/snooze observation timestamp against the signal's freshness: a dismissal only suppresses a gap that has been continuously present since the dismissal. (See Dev Notes "Re-emergence semantics" for the pragmatic rule and its limits.)

7. **AC7 — `ObservationRepository` gains a read path.** `ObservationRepository` today has ONLY `create()` (no read). Add a narrow read method — `findByEntityAndType(entity_id, observation_type)` (or a gap-specific `findGapDispositions(entity_id)`) — returning the stored observations (parsing the `data` JSON) needed to compute suppression. Keep it read-only and minimal; observations stay immutable.

8. **AC8 — Dismiss/snooze controls on `ProfileGapsPanel` (i18n + a11y).** Each gap item gains a "Dismiss" and a "Snooze" control (snooze offers a window choice — e.g. 7/30/90 days). All labels are translation keys (en.json + fr.json). Controls are keyboard-accessible with accessible names; acting on one announces the list change via the existing `aria-live` region (from 49.3). After a dismiss/snooze the gap drops off the panel immediately (optimistic update + refetch).

9. **AC9 — Audit entry when Epic 40 is available (feature-detected).** When the `AuditLogService` is wired (it is an OPTIONAL constructor dependency of `IntelligenceServiceFacade` today), emit an audit event for dismiss/snooze via `auditLogService.logEvent(...)`. When absent, skip silently — no hard dependency on Epic 40. The observation write (AC1/AC2) always happens; the audit entry is additive.

10. **AC10 — IPC channel for disposition.** Add `kg:intelligence:gap-dismiss` (and snooze via the same or a sibling channel) to `intelligenceHandlers.ts` with a Zod schema `{ entity_id, gap_type, action: 'dismiss' | 'snooze', snooze_days?, reason? }`, preload entry, and renderer type surfaces — same round-trip discipline as Story 49.3's `gap-analysis` channel. Returns `ServiceResult<void>` (or the updated gap list).

11. **AC11 — Additive, no breaking changes, no migration.** Dispositions reuse the existing `observations` table (the `data` JSON column already absorbs arbitrary caller fields — see `ObservationRepository` doc-block). No schema migration. No change to `gapAnalysis`'s public signature (the filter is internal). No change to unrelated observation consumers.

## Tasks / Subtasks

- [ ] **Task 1 — Persist dispositions as immutable observations** (AC: 1, 2, 11)
  - [ ] 1.1 Define an observation convention: `observation_type: 'gap_disposition'`, `category: 'user_action'`, `content` = human summary, `properties: { gap_type, action, snooze_until?, reason? }`, `confidence: 1.0`, `source: 'gap_analysis'`, `created_by: userId`. Reuse `ObservationRepository.create` — do NOT add a new table.
  - [ ] 1.2 Add `dismissGap(entity_id, gap_type, reason?)` and `snoozeGap(entity_id, gap_type, snooze_days, reason?)` on `GapAnalysisService` (or `InsightsService`), each writing one observation and returning `ServiceResult<void>`. Wrap in `safeExecute`.
  - [ ] 1.3 Facade delegates `dismissGap` / `snoozeGap` on `IntelligenceServiceFacade`.

- [ ] **Task 2 — Read path + filter in `gapAnalysis`** (AC: 3, 4, 5, 6, 7)
  - [ ] 2.1 Add `findByEntityAndType(entity_id, observation_type)` (returns parsed observations, newest first) to `src/repositories/ObservationRepository.ts`. Read-only; parse the `data` JSON column back into `{ properties, content, created_at, ... }`. Follow MEMORY "single-row reads via all(...)[0]" for the query shape (`this.db.prepare(...).all(...)`).
  - [ ] 2.2 In `GapAnalysisService`, after computing raw `GapSignal[]`, load the latest `gap_disposition` per (entity, gap_type) and filter: drop a signal if the latest disposition is `dismiss` (still active) or `snooze` with `snooze_until > now`. A snooze whose `snooze_until <= now` does NOT suppress (AC4).
  - [ ] 2.3 Re-emergence guard (AC6): only suppress when the gap has been continuously present since the disposition — see Dev Notes for the pragmatic timestamp comparison. Default to the simplest correct-enough rule and document its boundary in a code comment.
  - [ ] 2.4 Keep the filter deterministic and cheap (still <300ms, NFR-GA1): one extra `findGapDispositions(entity_id)` read per `gapAnalysis` call, not one per gap.

- [ ] **Task 3 — Audit (feature-detected)** (AC: 9)
  - [ ] 3.1 If `this.auditLogService` is present on the facade, call `logEvent('ai_processing' or a suitable type, 'gap dismissed/snoozed', { entity_id, gap_type, action })` inside a try/catch that never fails the main op (mirror the existing `logAuditEvent` helper in `IntelligenceServiceFacade`). Confirm the correct audit event type with Epic 40 (see Open Questions).

- [ ] **Task 4 — IPC + preload + renderer types** (AC: 10)
  - [ ] 4.1 `intelligenceGapDismissSchema` in `intelligenceSchemas.ts`: `{ entity_id, gap_type, action, snooze_days?, reason? }` (validate `gap_type` against the taxonomy enum, `action` enum).
  - [ ] 4.2 Register `kg:intelligence:gap-dismiss` handler mirroring 49.3's `gap-analysis` (guard, rate limit, logger). Call `dismissGap`/`snoozeGap` based on `action`.
  - [ ] 4.3 Preload entry in `src/main/preload/intelligence.ts`; add to `IntelligenceDirectOperations` + `window.kg.intelligence` type (both surfaces).

- [ ] **Task 5 — Panel controls** (AC: 8)
  - [ ] 5.1 Add Dismiss + Snooze controls to `ProfileGapsPanel.tsx` (snooze window picker: 7/30/90 days). i18n keys in en.json + fr.json. Accessible names; optimistic removal + `refetch()`.
  - [ ] 5.2 Reuse the existing `aria-live` list region (49.3) for announcements.

- [ ] **Task 6 — Tests** (AC: all)
  - [ ] 6.1 `tests/unit/services/kg/intelligence/gapDisposition.test.ts` — dismiss then `gapAnalysis` omits that gap (AC3); other gaps unaffected; snooze hides until `snooze_until`, reappears after (AC4, use fake timers); latest-intent wins (dismiss after snooze) (AC4).
  - [ ] 6.2 Auto-resolution (AC5): dismiss `missing_email`, then add an email → gap absent regardless of dismissal; observation still in history.
  - [ ] 6.3 Re-emergence (AC6): dismiss → resolve → regress → gap reappears (per the documented rule).
  - [ ] 6.4 `ObservationRepository.findByEntityAndType` returns parsed `data`, newest-first; immutability preserved (no update/delete added).
  - [ ] 6.5 Audit feature-detection: audit called when `auditLogService` injected, skipped (no throw) when absent (AC9).
  - [ ] 6.6 Panel test: dismiss/snooze controls render, i18n keys resolve, keyboard-accessible, gap removed optimistically (AC8). Handler round-trip test for `kg:intelligence:gap-dismiss`.

## Dev Notes

### Previous Story Intelligence (Stories 49.1, 49.3)

- **`GapAnalysisService`** (`src/services/kg/intelligence/GapAnalysisService.ts`) is where the filter belongs — it already computes the raw `GapSignal[]`. Add the disposition read + filter as a final pass so BOTH the profile panel (49.3) and the future review surface (49.5) and MCP (32.8) get filtered output for free (single source of truth).
- **`ProfileGapsPanel`** (`src/renderer/src/components/ContactIntelligence/ProfileGapsPanel.tsx`) + `useProfileGaps` hook already exist from 49.3, with an `aria-live` list region and a `Record<GapType, ...>` action map. Add the dismiss/snooze controls there; reuse `refetch()`.
- **IPC round-trip discipline** established in 49.3: exact channel-name pairing, camelCase payload on the way in / transformed camelCase out, both renderer type surfaces updated, go through `window.kg.intelligence.*` not raw invoke. Repeat it for `gap-dismiss`.
- **Determinism / perf budget** from 49.1: the filter adds ONE observation read per `gapAnalysis` call — keep it inside the <300ms budget; do not read per-gap.

### `ObservationRepository` has NO read method today — this is a real gap

`src/repositories/ObservationRepository.ts` currently exposes only `create()`. The doc-block confirms observations are immutable and that caller fields (`category`, `content`, `properties`, `source`, `created_by`) are folded into the `data` JSON column. To filter dispositions you MUST add a read method that:

- Queries `SELECT ... FROM observations WHERE entity_id = ? AND observation_type = ? ORDER BY observed_at DESC`.
- Parses the `data` JSON back out (the `properties` you wrote live inside `data.properties`).
- Returns a typed shape. Keep it read-only; do NOT add update/delete (immutability is a KG invariant — MEMORY "Undo flips is_current, never recreate from snapshot" and the epic's provenance stance).

Note the storage nuance: `create()` stores your `properties` under `data.properties` and your `content`/`category`/`source` under `data.*`. Your read method must reverse that mapping. Add a focused test for the round-trip (write a disposition, read it back, assert `properties.gap_type` / `properties.snooze_until` survive).

### Re-emergence semantics (AC6 — the subtle one)

The clean rule: a dismissal suppresses a gap only while that gap has been _continuously present since the dismissal timestamp_. Deterministic gaps don't carry a "first observed" timestamp, so the pragmatic implementation is:

- **Dismiss:** suppress the gap as long as it is still computed. Accept that a resolve→regress cycle will re-suppress unless you add a signal timestamp. Simplest v1: dismiss suppresses until data changes; if it regresses, the user sees it again ONLY if you compare against a per-gap "last cleared" marker.
- **Recommended v1 (document the boundary):** suppress `dismiss` unconditionally while the gap is present; rely on AC5 (resolution removes it) as the primary exit. For `stale_interaction`, treat a NEW interaction after the dismissal as auto-resolution (the gap won't fire), so re-staleness naturally re-emerges past the window. This satisfies AC5/AC4 cleanly; AC6's regress-after-resolve edge is rare — implement the timestamp comparison only if the architect wants it (Open Question 2). Whatever you choose, write it in a code comment and pin it with test 6.3.

### Audit (Epic 40) is optional and feature-detected

`IntelligenceServiceFacade` already takes `auditLogService?: AuditLogService` and has a private `logAuditEvent(description, metadata)` helper that no-ops when absent and swallows errors. Reuse exactly that pattern for dismiss/snooze — do NOT hard-import Epic 40 symbols or assume the service is present. `AuditLogService.logEvent(type, description, options)` is the signature (`src/services/kg/privacy/AuditLogService.ts`). MEMORY "Plugin migration nulls legacyBridge → dead guards" and "ADR prescription is not consumer evidence" — verify the service is actually wired in the code path you're in before assuming the audit fires.

### Naming / conventions

- Disposition `properties` are snake_case (`gap_type`, `snooze_until`) — DB-facing JSON. The renderer disposition request payload is snake_case into the handler (`gap_type`, `snooze_days`), matching the schema.
- License EUPL-1.2 on all touched `src/` files.
- React keys in the panel: stable `gapType` (never index) — CLAUDE.md rule.

### What this story does NOT do

- ❌ No new `gap_dispositions` table — reuse `observations`.
- ❌ No mutable/undo-able dispositions — observations are append-only; "un-dismiss" would be a NEW observation (out of scope unless the architect asks).
- ❌ No base-wide review surface — Story 49.5.
- ❌ No hard Epic 40 dependency.
- ❌ No schema migration.

### Project Structure Notes

Files to CREATE:

- `tests/unit/services/kg/intelligence/gapDisposition.test.ts`
- (panel/handler tests extend existing 49.3 test files or add siblings)

Files to UPDATE:

- `src/repositories/ObservationRepository.ts` — add read method (`findByEntityAndType` / `findGapDispositions`).
- `src/services/kg/intelligence/GapAnalysisService.ts` — `dismissGap`/`snoozeGap` + disposition filter in `gapAnalysis`.
- `src/services/kg/intelligence/InsightsService.ts` + `IntelligenceServiceFacade.ts` — delegates.
- `src/electron/validation/intelligenceSchemas.ts` — dismiss/snooze schema.
- `src/electron/handlers/migrated/intelligenceHandlers.ts` — `kg:intelligence:gap-dismiss` handler.
- `src/main/preload/intelligence.ts` + `intelligenceOperations.ts` + `window.d.ts` — dismiss method on both type surfaces.
- `src/renderer/src/components/ContactIntelligence/ProfileGapsPanel.tsx` (+ `useProfileGaps.ts`) — controls.
- `src/renderer/src/i18n/locales/en.json` + `fr.json` — dismiss/snooze keys.

### References

- Epic file: `epic-49-profile-gap-analysis.md` § "Story 49.4" + FR-GA6 + Design Principle 1/5 + related Epic 40 (audit).
- Previous stories: `49-1-*.md` (`GapAnalysisService`, taxonomy, perf), `49-3-*.md` (`ProfileGapsPanel`, IPC round-trip, aria-live).
- Observation storage: `src/repositories/ObservationRepository.ts` (doc-block explains `data` JSON folding).
- Audit: `src/services/kg/privacy/AuditLogService.ts` (`logEvent`); facade helper `IntelligenceServiceFacade.logAuditEvent`.
- MEMORY → "Undo flips is_current, never recreate from snapshot", "single-row reads via all(...)[0]", "Transaction-participating repos omit try/catch", "Plugin migration nulls legacyBridge → dead guards", "kg-change-broadcast-required" (broadcast a `kg:change` so the panel/review surface refresh after a disposition), "preload↔handler exact-name pairing drift".
- `CLAUDE.md` → "Soft Delete" (immutable observations, CASCADE), "i18n", "Accessibility Checklist".

## Open Questions for Architect (resolve before merging the story PR)

1. **Un-dismiss / manage dispositions.** Is there a need to reverse a dismissal (e.g. a "show dismissed gaps" toggle)? Not in scope here; if wanted, it's a NEW observation, not a delete. Confirm out-of-scope for 49.4.
2. **Re-emergence rigor (AC6).** Accept the pragmatic v1 (dismiss suppresses while present; resolution is the exit) or require the full "continuously present since dismissal" timestamp comparison? The latter needs a per-gap first-seen marker the deterministic engine doesn't currently keep.
3. **Audit event type.** Which `AuditLogService` event type/category should dismiss/snooze use (`ai_processing` is used by other intelligence ops but a dedicated `data_curation`/`user_action` type may be cleaner)? Confirm with Epic 40's taxonomy.
4. **`kg:change` broadcast.** Should a disposition broadcast `kg:change` so the 49.5 review surface and any open panels refresh live, or is local refetch enough? (MEMORY: mutations should broadcast `kg:change`.)

## Dev Agent Record

### Agent Model Used

(populate when implementing)

### Debug Log References

### Completion Notes List

### File List
