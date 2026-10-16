# Story 49.3: "Profile Gaps" Panel in the Contact Profile

Status: done

Open Questions 1–3 decided 2026-10-15 (Olivier): `focusField` on `ContactModal`, `LinkCompanyDialog` for company and orphan gaps, one page-level `LinkCompanyDialog`. The epic's action table is amended to match.
Amended 2026-10-15: re-derived from the amended epic (`epic-49-profile-gap-analysis.md` § "Story 49.3" and "49.1 as shipped", Epic 49 review, PR #955). Code references re-verified against `dev` at `6c62c99b5`.

## Story

As a user viewing a contact,
I want to see that contact's gaps as an actionable panel on their profile,
so that I know exactly what to go find or fill in. The app tells me what it does NOT know, not just what it does.

**Epic context:** Story 49.1 shipped the deterministic `gapAnalysis` (`IntelligenceServiceFacade.gapAnalysis(entity_id, options?)` → `ServiceResult<GapSignal[]>`, `src/services/kg/IntelligenceServiceFacade.ts:429`). This story puts it on screen: one IPC channel, a typed client method, a `useProfileGaps` hook and a `ProfileGapsPanel` mounted in the contact profile's Information tab. It is the home of FR-GA5. Dismiss and snooze controls arrive in Story 49.4; the base-wide surface is Story 49.5.

**Audience:** Full stack: one handler, schema, preload entry, typed client and type decls, plus a renderer component and hook.

**Binding rules from 49.1 (do not re-decide):** see the epic's "49.1 as shipped" block. In particular: the backend `description` and `recommended_action` are English MCP fallbacks and are never rendered here; the renderer localizes from `gap_type` and `days_since`. The list arrives sorted (severity, then fixed type order), so the panel never re-sorts. An unknown, soft-deleted or non-Contact id is a failed `ServiceResult`, never "no gaps". Product surfaces never pass `staleness_days`.

**Accessibility and i18n are acceptance criteria, not polish (NFR-GA2).**

## Acceptance Criteria

1. **AC1: IPC channel `kg:intelligence:gapAnalysis`.** Register a factory handler in `src/electron/handlers/migrated/intelligenceHandlers.ts`. Follow the camelCase channel naming of its siblings (`kg:intelligence:enrichEntity`, `kg:intelligence:nlQuery`, `kg:intelligence:backfillCareerHistory`), not a kebab-case name. It calls `services.kgIntelligenceService.gapAnalysis(params.entity_id)` and returns its `ServiceResult<GapSignal[]>` unchanged. Shape: Zod schema, `rateLimit`, `logger.debug`, and the `SERVICE_UNAVAILABLE` guard when the service is absent, exactly like `enrichEntity`. The request schema is `{ entity_id: string }` (`z.string().min(1)`, strict). **It has no `staleness_days` field**, so no renderer can pass one (epic, "Threshold coupling").

2. **AC2: snake_case to camelCase at the typed IPC client (NFR-GA4).**
   - Preload: add `gapAnalysis: (params: { entity_id: string }) => ipcRenderer.invoke('kg:intelligence:gapAnalysis', params)` to `src/main/preload/intelligence.ts`. Like its siblings it passes payloads through untransformed.
   - Typed client: add `gapAnalysis(params: { entityId: string }): Promise<ServiceResult<GapSignalView[]>>` to `IntelligenceDirectOperations` (`src/renderer/src/ipc/operations/intelligenceOperations.ts`). The renderer calls it through `intelligenceDirectClient` (`src/renderer/src/ipc/clients.ts`). Its `defaultConfig` sets `transformToSnakeCase` and `transformToCamelCase`, so `entityId → entity_id` going in and `gap_type → gapType`, `recommended_action → recommendedAction`, `days_since → daysSince`, `entity_id → entityId` coming out. That client is the single transform point. The preload must not transform as well, or keys would be converted twice.
   - Type decls: add the method to `window.kg.intelligence` in `src/renderer/src/types/kg-api-domains.d.ts`, the surface where `nlQuery` and `backfillCareerHistory` are declared. Define the camelCase `GapSignalView` (with `gapType` typed against the seven-member union) once, next to `IntelligenceDirectOperations`.
   - Components never call `window.kg.intelligence.gapAnalysis` or `window.kg.invoke` directly. Only `intelligenceDirectClient` is used, otherwise they receive snake_case.

3. **AC3: Localized items, never backend strings.** For each gap, the panel renders `t('gaps.<gapType>.description', { daysSince })` and a primary action labelled `t('gaps.<gapType>.action')`. `GapSignalView.description` and `recommendedAction` are never rendered: a test asserts that a fixture's backend `description` text does not appear in the DOM. The `stale_interaction` copy says "Not contacted in {{daysSince}} days". It never says "not verified", because this is not the Epic 55 reconnect definition (epic, "Not the reconnect definition"). When `daysSince` is `null` (never contacted), a separate key renders "No recorded interaction".

4. **AC4: Each action opens the matching existing edit control.** One primary action per gap. The control is reused, never rebuilt. Targets verified in code (see Dev Notes, "Edit controls as they exist"):

   | `gapType`                  | Action label              | Opens (existing control)                                                                                                                                          |
   | -------------------------- | ------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
   | `missing_email`            | Add email                 | `ContactModal` in edit mode with `focusField: 'email'` (new prop). Emails are read-only in `ContactInfoTab` (`ContactMethodsList`)                                |
   | `missing_phone`            | Add phone                 | `ContactModal` in edit mode with `focusField: 'phone'`                                                                                                            |
   | `missing_linkedin`         | Add LinkedIn profile      | `ContactModal` in edit mode with `focusField: 'linkedinUrl'`                                                                                                      |
   | `missing_company_relation` | Link a company            | `LinkCompanyDialog` (`components/ContactDetail/LinkCompanyDialog.tsx`, company picker plus create, writes `works_at` via `contactClient.changeCompany`)           |
   | `incomplete_role`          | Add job title and company | `LinkCompanyDialog` for the company. The job title is the inline `EntityInfoField` in `ContactInfoTab` (`data-testid="contact-job-title"`); the action focuses it |
   | `stale_interaction`        | Log an interaction        | The Notes tab's add-note dialog: switch `activeTab` to `notes`, then call the page's `onOpenNoteDialog`                                                           |
   | `orphan`                   | Link this contact         | `LinkCompanyDialog` (a company is the most common first link)                                                                                                     |

   Every row is now "already scoped to that field" (epic). The `ContactModal` rows rely on a new optional `focusField` prop (`'email' | 'phone' | 'linkedinUrl'`) that moves focus to that field once the modal opens; it replaces nothing (`initialStep` stays deprecated and unused). This is the only change to an existing edit control; the story must not add a new edit form. The epic table was amended to this mapping on 2026-10-15.

5. **AC5: Orphan grouping (Design Principle 5).** When the list contains `orphan`, the other gaps render nested under the orphan item, not as separate top-level items. The orphan's own action stays primary, and each nested gap keeps its own action.

6. **AC6: Positive empty state.** On `success: true, data: []` the panel shows "Profile is complete" with a check icon and text. It is not an empty box and not hidden.

7. **AC7: Loading and error states never claim completeness.** While the request is in flight the panel shows a loading state. On a failed `ServiceResult` (including a missing or non-Contact id, `SERVICE_UNAVAILABLE`, or a thrown invoke) it shows an error state with a Retry button that calls `refetch`. Neither state ever renders the "Profile is complete" empty state. Tests cover both.

8. **AC8: Live recompute with delta-only announcements.** The panel recomputes when:
   - a `kg:change` arrives for this contact (`entityType: 'contact'`, `entityId === contactId`), subscribed through `dataService.subscribe('contact', …)`, the path `hooks/domain/useUnifiedData.ts:278` uses; and
   - any action launched from the panel completes (`LinkCompanyDialog.onLinked`, the `ContactModal` submit, the note dialog's `onNoteAdded`, the job-title save). These call `refetch()` explicitly, because relation and note writes do not broadcast a `kg:change` for the contact (see Dev Notes).

   An `aria-live="polite"` region announces only the gaps that appeared or disappeared, for example "Email gap resolved". It does not re-read the whole list. The delta is computed by `gapType` between the previous and the new successful result. The first load announces nothing.

9. **AC9: i18n (NFR-GA2).** Every string uses `useTranslation()`: the panel title, `gaps.<gapType>.description` and `gaps.<gapType>.action` for all seven types, the null-`daysSince` variant, the severity labels, the empty, loading and error states, Retry, and the live-region messages. Keys go in both `src/renderer/src/i18n/locales/en.json` and `fr.json`. No hardcoded text, and no `t()` default strings used as the only copy.

10. **AC10: Severity not conveyed by color alone (NFR-GA2).** Each item shows the severity as text ("High", "Medium", "Low", localized) and an icon. Color may be layered on top, but removing it must lose nothing. The severity value is rendered as received; the renderer never recomputes it.

11. **AC11: Keyboard and semantics (NFR-GA2).**
    - The panel has a heading tied to its list (`aria-labelledby`).
    - Every action is a real `<button>` with a visible focus ring, reachable by Tab in list order. Icon-only controls carry an `aria-label`.
    - After a gap resolves and its item unmounts, focus moves to the next item's action, or to the panel heading when none is left. Focus is never lost to `<body>`.
    - React keys are `gapType`, never indices.

12. **AC12: Additive.** The change adds a handler, a schema, a preload entry, a typed client method, a hook, a component and i18n keys. `gapAnalysis` and the `ContactInfoTab` behavior are unchanged, there is no new IPC prefix (`kg:` is already allowlisted in `src/shared/ipcChannelAllowlist.ts`) and no DB write.

## Tasks / Subtasks

- [x] **Task 1: Handler and schema** (AC: 1, 12)
  - [x] 1.1 Add `intelligenceGapAnalysisSchema = z.object({ entity_id: z.string().min(1) }).strict()` to `src/electron/validation/intelligenceSchemas.ts`. Export it through `src/electron/validation/schemas.ts` as `schemas.intelligence.gapAnalysis`, next to `intelligenceEnrichEntitySchema`.
  - [x] 1.2 Register `kg:intelligence:gapAnalysis` in `intelligenceHandlers.ts`, mirroring `enrichEntity` (guard, `rateLimit: { maxRequests: 60, windowMs: 60000 }`, `logger.debug` with `entity_id` only). It is read-only, so it does not call `broadcastKgChange`.
  - [x] 1.3 No wiring change: `IntelligenceHandlerServices.kgIntelligenceService` is `any` (`intelligence-services.types.ts:55`) and already holds the facade. Update the handler-count and channel assertions in `tests/unit/handlers/intelligenceHandlers.test.ts` and `tests/unit/handlers/registerHandlers.test.ts` (step 5 of the `src/electron/CLAUDE.md` ritual). Run `node scripts/validate-ipc-contracts.cjs`.

- [x] **Task 2: Preload, typed client and type decls** (AC: 2)
  - [x] 2.1 Add `gapAnalysis` to `src/main/preload/intelligence.ts`, with a passthrough params object and no transform.
  - [x] 2.2 Add `GapSignalView` and `gapAnalysis` to `IntelligenceDirectOperations`, and the method to `window.kg.intelligence` in `kg-api-domains.d.ts`.
  - [x] 2.3 Unit-test the round trip through `intelligenceDirectClient` against a mocked `window.kg.intelligence.gapAnalysis` returning snake_case. Assert that it is called with `{ entity_id }` and that the result has `gapType`, `daysSince` and `entityId`.

- [x] **Task 3: `useProfileGaps` hook** (AC: 7, 8)
  - [x] 3.1 Create `src/renderer/src/components/ContactIntelligence/hooks/useProfileGaps.ts`, co-located like `useGmailSuggestions.ts`. It returns `{ gaps, status: 'loading' | 'error' | 'ready', error, refetch, announcement }`.
  - [x] 3.2 Subscribe with `dataService.subscribe('contact', cb)`, filter on `entityId === contactId`, and unsubscribe on unmount or when the contact changes.
  - [x] 3.3 Guard against stale responses: a response for a previous `contactId`, or an older request, is dropped (a request counter, the pattern of the Epic 62 `useConsent` sequencing).
  - [x] 3.4 Compute the appeared and disappeared `gapType` delta between successive successful results for the announcement. The first load and failed refetches announce nothing.

- [x] **Task 4: `ProfileGapsPanel` component** (AC: 3, 5, 6, 7, 9, 10, 11)
  - [x] 4.1 Create `src/renderer/src/components/ContactIntelligence/ProfileGapsPanel.tsx`. Model the Card, Alert and loader idiom on `ProfileDataPanel.tsx` (258 lines) in the same folder. Keep the file under the `check:components` limits (`scripts/check-component-sizes.cjs`: 500 lines per file, 100 per function, JSX depth 6, 10 props); split out a `ProfileGapItem` if needed.
  - [x] 4.2 Use exhaustive `Record<GapType, …>` maps for the icon and the action target, typed against the union so that a new gap type fails compilation.
  - [x] 4.3 Orphan grouping, severity text and icon, the empty, loading and error-with-retry states, the live region, and focus management.
  - [x] 4.4 Export it from `components/ContactIntelligence/index.ts`, since the barrel exports its sibling panels.

- [x] **Task 5: Mount it and wire the actions** (AC: 4, 8)
  - [x] 5.1 Render `<ProfileGapsPanel …/>` inside `<TabsContent value="information">` in `src/renderer/src/components/ContactDetail/ContactDetailTabs.tsx`, after `ContactInfoTab`. That is where the tab panels live; `pages/ContactDetail.tsx` only passes props.
  - [x] 5.2 Wire the AC4 targets. The panel takes callbacks rather than owning the dialogs: `onEdit` (already a `ContactDetailTabs` prop), `onTabChange('notes')` + `onOpenNoteDialog` (already props), and a new `onLinkCompany` that opens `LinkCompanyDialog`. That dialog is currently rendered by `CompanyTab` (`CompanyTab.tsx:105`), so lift its open state into a host that the Information tab can reach, or render a second instance. Pick one and record it. Every completion path calls the hook's `refetch`.
  - [x] 5.3 `ContactDetailTabs` already has more than 20 props. Group the new callbacks into one `profileGapActions` object prop instead of adding several, and confirm that `check:components` does not report a new violation.

- [x] **Task 6: i18n** (AC: 3, 9)
  - [x] 6.1 Add a `gaps.*` namespace to `en.json` and `fr.json`: `gaps.panelTitle`, `gaps.<gapType>.description`, `gaps.<gapType>.action` (×7), `gaps.stale_interaction.descriptionNever`, `gaps.severity.{high,medium,low}`, `gaps.empty`, `gaps.loading`, `gaps.error`, `gaps.retry`, `gaps.announce.{appeared,resolved}`.
  - [x] 6.2 Read the `stale_interaction` copy from `en.json` in a test (not through the identity-mocked translator). It must contain "contacted" and must not contain "verified".

- [x] **Task 7: Tests** (AC: all)
  - [x] 7.1 `tests/unit/components/ContactIntelligence/ProfileGapsPanel.test.tsx`: one render per `gapType`, asserting the localized key and action. Also: the backend `description` is not in the DOM; orphan grouping; the empty state; loading and error states, with no "complete" text in either; Retry calls `refetch`; severity text is present; there is an `aria-labelledby` heading; Tab order; focus after a resolution. The `react-i18next` mock must export `initReactI18next`.
  - [x] 7.2 `useProfileGaps` tests: a `kg:change` for this contact refetches and one for another contact does not; stale responses are dropped; only the delta is announced; the first load is silent; unsubscribe on unmount.
  - [x] 7.3 Handler tests: `SERVICE_UNAVAILABLE` when the service is absent; forwards `entity_id`; rejects an extra `staleness_days` key (strict schema).

## Dev Notes

### Edit controls as they exist (verified 2026-10-15)

- **Emails, phones, LinkedIn URL.** `ContactInfoTab` renders emails and phones read-only through `ContactMethodsList`. Only job title, location and bio are inline `EntityInfoField`s. Editing contact methods goes through `ContactModal` in edit mode, which the page opens through `onEdit`. `ContactModal` has a `linkedinUrl` field but no prop to focus a field or step: `initialStep` is `@deprecated — No longer used` (`ContactModal.tsx:73`). The LinkedIn tab's "Save URL" only saves the URL of a profile already open in the embedded view, so it is not an "add LinkedIn" control.
- **Company link.** `LinkCompanyDialog` (`components/ContactDetail/LinkCompanyDialog.tsx`, props `open`, `onOpenChange`, `contactId`, `onLinked`) is the only company picker. It is mounted by `CompanyTab`. It writes through `contactClient.changeCompany`, which closes any previous current employment.
- **"Employment editor with a company picker" does not exist.** `EmploymentEditModal` edits an _existing_ employment (it requires `employment: EmploymentData`), covering dates and job title only, with no company picker. It is mounted only by `EmploymentHistoryCard`. That is why AC4 maps `incomplete_role` and `orphan` to `LinkCompanyDialog`, not to the epic's "Employment editor".
- **Note.** The add-note dialog lives inside `EntityNotesTab` and is controlled by the page's `isNoteDialogOpen` / `onOpenNoteDialog`, both already props of `ContactDetailTabs`. Radix `TabsContent` unmounts inactive tabs, so the action must switch to the `notes` tab first.

### `kg:change` coverage (why AC8 also needs explicit refetches)

- The renderer listens once in `UnifiedDataSubscriptionManager` and fans changes out by `entityType`. Hooks subscribe through `dataService.subscribe(entityType, cb)`. The `Change` payload is `{ entityType, operation, entityId, data? }`.
- Main-process broadcasts (`broadcastKgChange`) come from `entityHandlers.ts` (entity create, the contact update and the entity update), the contact CRUD and bulk handlers, merge, chat, LinkedIn-tab, suggestion and intelligence handlers. **`relationHandlers.ts` never broadcasts.** A note create broadcasts `entityType: 'note'` with the _note's_ id, not the contact's. So the writes that resolve most gaps (`has_email`, `works_at`, `has_note`) may not produce a `kg:change` for this contact. The explicit `refetch` on each action's completion is what makes AC8 hold for actions taken in the panel; the subscription covers edits made elsewhere.

### Previous story intelligence (49.1, as shipped)

- The `GapSignal` fields are `entity_id`, `gap_type`, `severity`, `description`, `recommended_action`, `confidence`, `days_since`. `days_since` is non-null only for `stale_interaction` with a known interaction.
- Severity: high for `orphan` and `missing_email`; medium for `missing_company_relation`, `incomplete_role` and `stale_interaction`; low for `missing_phone` and `missing_linkedin`. The array is already in final order.
- `missing_company_relation` and `incomplete_role` never appear together.
- 49.2's rollup is not consumed here.

### IPC traps

- The channel string must be identical in the handler, the preload and the tests ("preload↔handler exact-name pairing drift").
- There are two renderer type surfaces: `IntelligenceDirectOperations` and `kg-api-domains.d.ts` (`window.kg.intelligence`). Update both.
- Payloads are transformed exactly once, in `intelligenceDirectClient`. A preload transform on top would double-convert ("double transform hides in mocks").

### What this story does NOT do

- ❌ No dismiss, snooze or undo (Story 49.4).
- ❌ No rollup or base-wide surface (Story 49.5).
- ❌ No new top-level profile tab, and no new edit forms.
- ❌ No `staleness_days` anywhere on the renderer path.
- ❌ No DB writes and no MCP change.

### Project Structure Notes

Files to CREATE:

- `src/renderer/src/components/ContactIntelligence/ProfileGapsPanel.tsx` (plus `ProfileGapItem.tsx` if needed for the size gate)
- `src/renderer/src/components/ContactIntelligence/hooks/useProfileGaps.ts`
- `tests/unit/components/ContactIntelligence/ProfileGapsPanel.test.tsx`
- `tests/unit/components/ContactIntelligence/useProfileGaps.test.ts`

Files to UPDATE:

- `src/electron/validation/intelligenceSchemas.ts` and `src/electron/validation/schemas.ts`
- `src/electron/handlers/migrated/intelligenceHandlers.ts`
- `src/main/preload/intelligence.ts`
- `src/renderer/src/ipc/operations/intelligenceOperations.ts`
- `src/renderer/src/types/kg-api-domains.d.ts`
- `src/renderer/src/components/ContactDetail/ContactDetailTabs.tsx` (mount, `profileGapActions`)
- `src/renderer/src/components/ContactDetail/CompanyTab.tsx` and/or `pages/ContactDetail.tsx` (`LinkCompanyDialog` open state, Task 5.2)
- `src/renderer/src/components/ContactIntelligence/index.ts`
- `src/renderer/src/i18n/locales/en.json`, `fr.json`
- `tests/unit/handlers/intelligenceHandlers.test.ts`, `tests/unit/handlers/registerHandlers.test.ts`

### References

- Epic: `_bmad-output/planning-artifacts/epics/epic-49-profile-gap-analysis.md` § "49.1 as shipped" and § "Story 49.3"; FR-GA5, NFR-GA2, NFR-GA4; Design Principles 1 and 5.
- Epic 49 review: `_bmad-output/implementation-artifacts/epic-49-review-2026-10-15.md` (D13: localize from `gap_type`; D17: orphan grouping).
- Service: `src/services/kg/IntelligenceServiceFacade.ts` (`gapAnalysis`), `src/services/kg/intelligence/GapAnalysisService.ts`.
- Handler template: `src/electron/handlers/migrated/intelligenceHandlers.ts` (`enrichEntity`). Ritual: `src/electron/CLAUDE.md`.
- Typed client: `src/renderer/src/ipc/clients.ts` (`intelligenceDirectClient`, `defaultConfig`), `src/renderer/src/ipc/createIPCClient.ts` (`createDirectIPCClient`), `src/renderer/src/ipc/transforms.ts`.
- Profile host: `src/renderer/src/components/ContactDetail/ContactDetailTabs.tsx`, `tabs/ContactInfoTab.tsx`, `CompanyTab.tsx`, `LinkCompanyDialog.tsx`; `components/Notes/EntityNotesTab.tsx`; `components/ContactModal/ContactModal.tsx`; `components/Employment/EmploymentEditModal.tsx`.
- Live updates: `src/renderer/src/services/unifiedData/UnifiedDataSubscriptionManager.ts`, `hooks/domain/useUnifiedData.ts`, `src/electron/handlers/utils/kgChangeBroadcast.ts`.
- Renderer rules: `src/renderer/CLAUDE.md` (a11y checklist, i18n, stable keys).

## Open Questions (resolve before merging the story PR)

1. ~~Field-scoped `ContactModal`~~ **Decided 2026-10-15: (a)**, add the `focusField` prop in this story (AC4, Task 5.2).
2. ~~"Employment editor with a company picker"~~ **Decided: confirmed.** The company and orphan rows map to `LinkCompanyDialog`, and `incomplete_role` adds the inline job-title field. The epic table is amended to match. A combined title-and-company editor is out of scope for Epic 49.
3. ~~`LinkCompanyDialog` host~~ **Decided: lift its open state to the page** (`pages/ContactDetail.tsx`), so one instance serves `CompanyTab` and the panel through the grouped `profileGapActions` prop. No second instance.

## Dev Agent Record

### Agent Model Used

Claude Opus 5.5 (1M context), bmad-build dispatch from `spec-49-3-profile-gaps-panel-in-the-contact-profile.md`.

### Debug Log References

- `npm run typecheck`, `npm run lint`, `npm run check:components`, `npm run check:circular`, `node scripts/validate-ipc-contracts.cjs`: all pass (no new IPC drift, no new component-size violation, no cycle).
- Targeted vitest (handlers, ipc client, ContactIntelligence, ContactDetail, ContactModal, pages/ContactDetail) plus every unit file touching the changed modules: 45 files, 775 passed.

### Completion Notes List

- Task 5.2 decision: one `LinkCompanyDialog`, rendered by `ContactDetailLoadedView`; its open state lives in `useProfileGapHost`, called by `pages/ContactDetail.tsx`. `CompanyTab` lost its own instance and takes `onLinkCompany`.
- Refetch on completion: the page wraps `refetchContactDetails` as `refreshContactAndGaps`, which also bumps a gap refresh key. It is the `onRefresh` for the ContactModal submit and `LinkCompanyDialog.onLinked`, and the `onInteractionChanged` of `useEntityNotes` (note added). The inline job-title save calls `profileGapActions.onActionCompleted` through a new optional `ContactInfoTab.onFieldSaved`. The panel hook refetches when the key changes.
- `incomplete_role`: the action focuses the inline job-title field, then opens `LinkCompanyDialog`. Radix returns focus to the element focused at open, so closing the dialog lands on the title field.
- `focusField` on `ContactModal`: focuses the first empty `data-focus-field` input in `onOpenAutoFocus`; `linkedinUrl` renders the form in `full` display mode, because the LinkedIn input sits in the advanced section. The only change to the forms is the `data-focus-field` attribute on the email, phone and LinkedIn inputs.
- The hook keeps the list on screen while revalidating (loading only on a first load or a retry after an error), so a resolved gap's item can hand focus to the next action instead of the whole list unmounting.
- `ProfileGapActions` carries `refreshKey` and `onActionCompleted` alongside the four action callbacks, so `ContactDetailTabs` gains one prop.

### File List

- `src/electron/validation/intelligenceSchemas.ts`, `src/electron/validation/schemas.ts`
- `src/electron/handlers/migrated/intelligenceHandlers.ts`
- `src/main/preload/intelligence.ts`
- `src/renderer/src/ipc/operations/intelligenceOperations.ts`
- `src/renderer/src/types/kg-api-domains.d.ts`
- `src/renderer/src/components/ContactIntelligence/ProfileGapsPanel.tsx` (new), `ProfileGapItem.tsx` (new), `hooks/useProfileGaps.ts` (new), `index.ts`, `hooks/index.ts`
- `src/renderer/src/components/ContactDetail/useProfileGapHost.ts` (new), `ContactDetailTabs.tsx`, `ContactDetailLoadedView.tsx`, `CompanyTab.tsx`, `tabs/ContactInfoTab.tsx`
- `src/renderer/src/pages/ContactDetail.tsx`
- `src/renderer/src/components/ContactModal/ContactModal.tsx`, `src/renderer/src/components/contact/StreamlinedContactForm.tsx`, `StreamlinedContactAdvanced.tsx`
- `src/renderer/src/i18n/locales/en.json`, `fr.json`
- Tests: `tests/unit/handlers/intelligenceHandlers.test.ts`, `intelligenceNLQueryHandler.test.ts`, `tests/unit/ipc/intelligenceGapAnalysisClient.test.ts` (new), `tests/unit/components/ContactIntelligence/ProfileGapsPanel.test.tsx` (new), `useProfileGaps.test.ts` (new), `tests/unit/components/ContactDetail/useProfileGapHost.test.ts` (new), `CompanyTab.test.tsx`, `tests/unit/components/ContactModal/ContactModal.focusField.test.tsx` (new), `tests/unit/pages/ContactDetail.test.tsx`
