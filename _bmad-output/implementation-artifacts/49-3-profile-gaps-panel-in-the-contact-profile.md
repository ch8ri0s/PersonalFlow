# Story 49.3: "Profile Gaps" Panel in the Contact Profile

Status: ready-for-dev

## Story

As a user viewing a contact,
I want to see that contact's gaps as an actionable panel on their profile,
so that I know exactly what to go find or fill in — the app tells me what it does NOT know, not just what it does.

**Epic context:** Story 49.1 built the deterministic `InsightsService.gapAnalysis(entityId)` returning `GapSignal[]`. Story 49.3 puts it on screen: a new IPC channel exposes the call to the renderer, and a `ProfileGapsPanel` React component renders each gap as an actionable item (with a positive empty state when the profile is complete). This is the first user-facing surface of Epic 49 and the home of FR-GA5. Dismiss/snooze controls are added in Story 49.4; the base-wide review surface is Story 49.5.

**Audience:** Full stack — one new IPC channel + preload entry + renderer component wired into the existing contact profile.

**Accessibility + i18n are acceptance criteria, not polish (NFR-GA2):** every string is a translation key, severity is conveyed by text/icon (never color alone), the panel is keyboard-navigable, and updates announce via `aria-live`. These are gated by tests here.

## Acceptance Criteria

1. **AC1 — IPC channel `kg:intelligence:gap-analysis`.** Register a new factory handler in `src/electron/handlers/migrated/intelligenceHandlers.ts` on channel `kg:intelligence:gap-analysis` that calls `services.kgIntelligenceService.gapAnalysis(entity_id, options)` and returns its `ServiceResult<GapSignal[]>`. Follow the exact factory shape of the surrounding handlers (Zod schema, `rateLimit`, `logger.debug`, `SERVICE_UNAVAILABLE` guard when the service is absent). Request schema `{ entity_id: string; staleness_days?: number }` added to `src/electron/validation/intelligenceSchemas.ts` and surfaced via `schemas.intelligence.gapAnalysis`.

2. **AC2 — Preload exposure + snake→camel transform at the boundary (NFR-GA4).** Add `gapAnalysis: (entityId, options?) => ipcRenderer.invoke('kg:intelligence:gap-analysis', { entity_id: entityId, ...options })` to `src/main/preload/intelligence.ts`. The `GapSignal` payload crosses snake_case (`gap_type`, `recommended_action`) and is transformed to camelCase (`gapType`, `recommendedAction`) for the renderer — done via the project's boundary transform (match how sibling channels transform; the renderer's declared type is camelCase). Add the method to `IntelligenceDirectOperations` in `src/renderer/src/ipc/operations/intelligenceOperations.ts` and to the renderer `window.kg.intelligence` type surface (`window.d.ts` / the intelligence API type — note MEMORY "renderer has TWO IPC type surfaces": update both).

3. **AC3 — `ProfileGapsPanel` renders each gap as an actionable item.** New component `src/renderer/src/components/ContactIntelligence/ProfileGapsPanel.tsx` lists each returned gap with its `description` and a primary action button whose label depends on `gapType` — e.g. `missing_email` → "Add email", `missing_company_relation` → "Link a company", `missing_phone` → "Add phone", `missing_linkedin` → "Add LinkedIn", `stale_interaction` → "Log an interaction", `orphan` → "Link this contact", `incomplete_role` → "Add role / company". Model the panel structure on the existing `ProfileDataPanel.tsx` / `ContactIntelligencePanel.tsx` in the same folder (Card/CardHeader/CardContent, `useTranslation`, loading/error states).

4. **AC4 — Actions open the relevant edit affordance, pre-scoped.** Clicking a gap action opens the corresponding contact-edit surface focused on that field/relation: email/phone/linkedin actions open the contact's inline-edit / `ContactModal` field; `missing_company_relation` opens the existing "Link a company" dialog (`src/renderer/src/components/ContactDetail/tabs/LinkCompanyDialog.tsx`); `stale_interaction`/`orphan` route to the appropriate add-note / link affordance. Reuse existing affordances — do NOT build new edit forms. Where a perfectly pre-scoped affordance does not exist, open the closest existing one (e.g. `ContactModal` in edit mode) and note the gap in Dev Notes rather than inventing UI.

5. **AC5 — Positive empty state.** When `gapAnalysis` returns `[]`, the panel shows an affirmative empty state ("Profile is complete" with a check icon), NOT an empty box and NOT a hidden/absent panel. The empty state reassures rather than nags (Design Principle 5).

6. **AC6 — Placement in the contact profile.** Render `ProfileGapsPanel` inside the Information tab of `src/renderer/src/pages/ContactDetail.tsx` (the `<TabsContent value="information">` block, alongside `ContactInfoTab`), passing `contactId`. Do NOT add a new top-level tab in this story. The panel loads its own data via the hook (AC7) so it does not enlarge `ContactInfoTab`'s props.

7. **AC7 — Data hook.** Add a `useProfileGaps(contactId)` hook (co-located, e.g. `src/renderer/src/components/ContactIntelligence/hooks/useProfileGaps.ts`, matching the `useGmailSuggestions` co-location pattern) that calls `window.kg.intelligence.gapAnalysis`, exposes `{ gaps, isLoading, error, refetch }`, and refetches when the contact's data changes (so a filled gap disappears — subscribe to the existing `kg:change` signal the profile already listens to, or expose `refetch` for the parent to call after an edit). Cache is a fast-path, never a fetch gate (MEMORY "Renderer caches are fast-path, not fetch gates").

8. **AC8 — i18n (NFR-GA2).** All panel strings (title, each gap description fallback, each action label, empty state, error state) use `useTranslation()` keys added to BOTH `src/renderer/src/i18n/locales/en.json` and `fr.json`. NO hardcoded user-facing text. Prefer rendering the backend `description`/`recommendedAction` where present, but action-button labels and the panel chrome are renderer-owned i18n keys.

9. **AC9 — Severity without color alone (NFR-GA2 a11y).** Each gap's severity is conveyed with an icon AND/OR text label (e.g. "High"), never by color alone. A severity color MAY be added on top, but removing color must not lose the signal. Use a non-color indicator that survives grayscale.

10. **AC10 — Keyboard + aria-live (NFR-GA2 a11y).** The panel is fully keyboard-navigable (action buttons Tab-focusable with visible focus, accessible names on icon-only controls). The list container has `aria-live="polite"` so that when a gap is resolved and drops off, assistive tech announces the change. The panel exposes a heading associated with the list.

11. **AC11 — No breaking changes / additive.** New handler, new preload entry, new component + hook, new i18n keys. No change to existing `ContactInfoTab` behavior, no change to `gapAnalysis` service. No new IPC prefix (reuses `kg:intelligence:`). No DB writes.

## Tasks / Subtasks

- [ ] **Task 1 — IPC handler + schema** (AC: 1, 11)
  - [ ] 1.1 Add `intelligenceGapAnalysisSchema = z.object({ entity_id: z.string().min(1), staleness_days: z.number().int().positive().optional() })` to `src/electron/validation/intelligenceSchemas.ts`; wire into `schemas.intelligence.gapAnalysis`.
  - [ ] 1.2 Register `kg:intelligence:gap-analysis` in `intelligenceHandlers.ts` mirroring the `enrichEntity` handler (guard `services.kgIntelligenceService`, `rateLimit: { maxRequests: 60, windowMs: 60000 }`, `logger.debug`). Call `gapAnalysis(params.entity_id, { staleness_days: params.staleness_days })`.
  - [ ] 1.3 Confirm `IntelligenceHandlerServices.kgIntelligenceService` (in `intelligence-services.types.ts`) is `any | null` and already exposes the facade — `gapAnalysis` is reachable without a type change (it's `any`-typed today). No wiring change in `registerHandlers.ts`.

- [ ] **Task 2 — Preload + renderer type surfaces** (AC: 2)
  - [ ] 2.1 Add `gapAnalysis` to `src/main/preload/intelligence.ts` invoking `kg:intelligence:gap-analysis`.
  - [ ] 2.2 Apply the snake→camel transform for the returned `GapSignal[]` at the preload boundary (match the sibling transform approach — see `src/main/preload/gmailScan.ts` for the transform-at-preload precedent). Renderer sees `gapType`, `recommendedAction`, `entityId`.
  - [ ] 2.3 Add `gapAnalysis(entityId, options?): Promise<ServiceResult<GapSignalView[]>>` to `IntelligenceDirectOperations` AND the `window.kg.intelligence` declared type (both renderer type surfaces — MEMORY "renderer dual type decls"). Define the camelCase `GapSignalView` renderer type.

- [ ] **Task 3 — `ProfileGapsPanel` component + hook** (AC: 3, 5, 8, 9, 10)
  - [ ] 3.1 Create `useProfileGaps(contactId)` hook (AC7) with `{ gaps, isLoading, error, refetch }`.
  - [ ] 3.2 Create `ProfileGapsPanel.tsx` modeled on `ProfileDataPanel.tsx`: Card chrome, loading spinner, error `Alert`, list of gaps, positive empty state.
  - [ ] 3.3 Map `gapType → action label` and `gapType → icon` via a `Record<GapType, ...>` (MEMORY "Map vs Record for dynamic key dispatch" — use a typed record, not object-injection). Severity indicator via icon+text (AC9).
  - [ ] 3.4 `aria-live="polite"` on the list container; heading + `aria-labelledby`; icon-only buttons get `aria-label` (AC10).
  - [ ] 3.5 Add all i18n keys to `en.json` + `fr.json` (AC8). Keys grouped under a `profileGaps.*` namespace (title, actions per type, emptyState, error, severity labels).

- [ ] **Task 4 — Wire actions to existing edit affordances** (AC: 4)
  - [ ] 4.1 `missing_company_relation` → open `LinkCompanyDialog`. Email/phone/linkedin/role → open `ContactModal` (edit) or the inline-edit field via the existing `useContactInlineEdit` path. `stale_interaction` → open the add-note dialog the Notes tab already uses. `orphan` → link affordance (company link or note).
  - [ ] 4.2 After a successful edit, call `refetch()` (or rely on the `kg:change` subscription) so the resolved gap disappears (feeds AC5/AC10 live update).

- [ ] **Task 5 — Wire panel into ContactDetail Information tab** (AC: 6, 11)
  - [ ] 5.1 In `src/renderer/src/pages/ContactDetail.tsx`, render `<ProfileGapsPanel contactId={id || ''} />` inside `<TabsContent value="information">` (after `ContactInfoTab`). Keep `ContactInfoTab`'s props unchanged.

- [ ] **Task 6 — Component tests** (AC: 3, 5, 8, 9, 10)
  - [ ] 6.1 `tests/unit/renderer/components/ContactIntelligence/ProfileGapsPanel.test.tsx` — render one item per `gapType` from a mocked hook; assert action label + description per type.
  - [ ] 6.2 Empty-state test: hook returns `[]` → "Profile is complete" rendered (AC5).
  - [ ] 6.3 i18n test: no hardcoded strings — assert keys resolve (mock `react-i18next`; MEMORY "react-i18next mock must export initReactI18next").
  - [ ] 6.4 a11y tests: severity conveyed without color (assert text/icon present), `aria-live` on list, action buttons have accessible names, keyboard focusable (AC9/AC10).
  - [ ] 6.5 Loading + error state tests. Handler test: `kg:intelligence:gap-analysis` returns `SERVICE_UNAVAILABLE` when service absent; forwards to `gapAnalysis` when present.

## Dev Notes

### Previous Story Intelligence (Stories 49.1, 49.2)

- **Service contract is ready:** `IntelligenceServiceFacade.gapAnalysis(entity_id, options?)` returns `ServiceResult<GapSignal[]>`, sorted by severity high→low (49.1 AC8). Render in returned order — do not re-sort.
- **`GapSignal` is snake_case** (`gap_type`, `severity`, `description`, `recommended_action`, `confidence`) — this story is where the snake→camel boundary transform happens (49.1 explicitly deferred the transform to 49.3). This is the NFR-GA4 responsibility of this story.
- **Severity table from 49.1:** `missing_email`/`orphan` = high; `missing_company_relation`/`stale_interaction`/`incomplete_role` = medium; `missing_phone`/`missing_linkedin` = low. The panel's severity indicator (AC9) renders this value; do not recompute severity in the renderer.
- **`gapType` union is fixed at seven values** — the `Record<GapType, ...>` action/icon maps must be exhaustive (TS will enforce if typed against the imported union). If Story 49.1's union grows, the maps fail to compile — a good tripwire.
- **Rollup (49.2) is NOT consumed here** — that is for the review surface (49.5). This story is per-contact only.

### Existing patterns to reuse (do NOT reinvent)

- **Panel structure:** `src/renderer/src/components/ContactIntelligence/ProfileDataPanel.tsx` and `ContactIntelligencePanel.tsx` — same folder, same Card/Alert/Badge/Loader idiom, `useTranslation`. Copy the shape, not the content.
- **Co-located hook pattern:** `src/renderer/src/components/ContactIntelligence/hooks/useGmailSuggestions.ts` shows the hook-per-panel convention. Mirror for `useProfileGaps`.
- **IPC handler factory:** every handler in `intelligenceHandlers.ts` is the template — Zod schema, rate limit, `SERVICE_UNAVAILABLE` guard, `logger.debug`. The `enrichEntity` handler (takes `entity_id` + `options`) is the closest analog.
- **Preload transform precedent:** `src/main/preload/gmailScan.ts` transforms snake_case backend payloads to camelCase renderer types at the preload boundary. Follow it for `GapSignal` → `GapSignalView`.
- **Link-company affordance:** `src/renderer/src/components/ContactDetail/tabs/LinkCompanyDialog.tsx` already exists — the `missing_company_relation` action opens it. Do not build a new company-linking form.
- **Inline edit:** `useContactInlineEdit` (used by `ContactInfoTab`) is how fields are saved; the email/phone actions can reuse it or open `ContactModal`.

### IPC correctness traps (from MEMORY)

- **Preload↔handler exact-name pairing** — the channel string `kg:intelligence:gap-analysis` must be byte-identical in the handler registration, the preload `invoke`, and any allowlist. Drift = silent failure ("preload↔handler exact-name pairing drift").
- **Payload keys must be camelCase to survive auto-transform** on the way in, snake_case on the way out is transformed to camelCase for the renderer. Send `{ entity_id }` from preload (backend schema is snake_case), receive camelCase (`gapType`). Confirm the direction against the existing `enrichEntity` round-trip.
- **`invokeKg` direct calls bypass preload renames** — components must go through `window.kg.intelligence.gapAnalysis` (the typed API), NOT a raw `window.kg.invoke('kg:intelligence:gap-analysis')`, or they get the untransformed snake_case shape ("invokeKg direct call bypasses preload renames").
- **Renderer has TWO IPC type surfaces** — update both `IntelligenceDirectOperations` and the `window.kg.intelligence` declaration, or one call site sees the wrong type.

### Accessibility checklist (project rule + NFR-GA2)

Panel is not a Dialog, so no `DialogDescription` needed — but: heading + `aria-labelledby` on the list region, `aria-live="polite"` for resolution announcements, `aria-label` on icon-only action buttons, visible focus rings, severity via icon+text (color-independent). See `CLAUDE.md` → "Accessibility Checklist".

### What this story does NOT do

- ❌ No dismiss/snooze controls or persistence — Story 49.4 adds those buttons to this panel.
- ❌ No base-wide review surface, no rollup consumption — Story 49.5.
- ❌ No new top-level profile tab — the panel lives inside the Information tab.
- ❌ No new edit forms — reuse existing affordances only.
- ❌ No DB writes, no MCP change.

### Project Structure Notes

Files to CREATE:

- `src/renderer/src/components/ContactIntelligence/ProfileGapsPanel.tsx`
- `src/renderer/src/components/ContactIntelligence/hooks/useProfileGaps.ts`
- `tests/unit/renderer/components/ContactIntelligence/ProfileGapsPanel.test.tsx`

Files to UPDATE:

- `src/electron/validation/intelligenceSchemas.ts` — add `intelligenceGapAnalysisSchema` + `schemas.intelligence.gapAnalysis`.
- `src/electron/handlers/migrated/intelligenceHandlers.ts` — register `kg:intelligence:gap-analysis`.
- `src/main/preload/intelligence.ts` — add `gapAnalysis` + transform.
- `src/renderer/src/ipc/operations/intelligenceOperations.ts` — add to `IntelligenceDirectOperations`.
- `window.d.ts` (renderer `window.kg.intelligence` type surface) — add `gapAnalysis` + `GapSignalView`.
- `src/renderer/src/pages/ContactDetail.tsx` — render `ProfileGapsPanel` in the Information tab.
- `src/renderer/src/i18n/locales/en.json` + `fr.json` — `profileGaps.*` keys.
- `src/renderer/src/components/ContactIntelligence/index.ts` — export the new panel if the barrel exports siblings.

### References

- Epic file: `epic-49-profile-gap-analysis.md` § "Story 49.3" + FR-GA5 + NFR-GA2/GA4.
- Previous stories: `49-1-*.md` (service + `GapSignal` contract, severity table), `49-2-*.md` (rollup — not consumed here).
- Panel model: `src/renderer/src/components/ContactIntelligence/ProfileDataPanel.tsx`, `ContactIntelligencePanel.tsx`.
- Hook model: `src/renderer/src/components/ContactIntelligence/hooks/useGmailSuggestions.ts`.
- Handler template: `src/electron/handlers/migrated/intelligenceHandlers.ts` (`enrichEntity`).
- Preload transform precedent: `src/main/preload/gmailScan.ts`; preload sub-API: `src/main/preload/intelligence.ts`.
- Company-link affordance: `src/renderer/src/components/ContactDetail/tabs/LinkCompanyDialog.tsx`.
- Profile host: `src/renderer/src/pages/ContactDetail.tsx` (Information tab).
- MEMORY → "preload↔handler exact-name pairing drift", "payload keys camelCase to survive auto-transform", "invokeKg direct call bypasses preload renames", "renderer has TWO IPC type surfaces", "Map vs Record for dynamic key dispatch", "react-i18next mock must export initReactI18next", "Renderer caches are fast-path, not fetch gates", "aria-label on non-interactive span needs tabIndex".
- `CLAUDE.md` → "i18n", "Accessibility Checklist", "React Keys" (use stable `gapType`/entity ids as keys, never indices).

## Open Questions for Architect (resolve before merging the story PR)

1. **Pre-scoped edit affordances coverage.** `missing_company_relation` maps cleanly to `LinkCompanyDialog`. But is there an existing "add a single email inline" affordance that can be opened focused, or must email/phone/linkedin route through the full `ContactModal` edit dialog? Confirm the intended target per gap type so actions feel pre-scoped rather than "opens the whole editor."
2. **`stale_interaction` action.** "Log an interaction" — does this open the add-note dialog, or is there a dedicated interaction/meeting logging surface it should use? Pick the canonical one so 49.5's inline actions match.
3. **Refetch trigger.** Should `useProfileGaps` subscribe to the existing `kg:change` broadcast the profile already consumes, or is an explicit parent-driven `refetch()` after edits sufficient? The former makes gaps live-update on any mutation; confirm the profile already receives `kg:change` for this contact.

## Dev Agent Record

### Agent Model Used

(populate when implementing)

### Debug Log References

### Completion Notes List

### File List
