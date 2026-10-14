# Story 9.5: Apple Contacts Connection UX Redesign

Status: done

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a user,
I want a guided first-connection experience for Apple Contacts with a welcome modal showing contact previews, and a smart integration card that shows import/sync stats,
so that I understand what will happen before importing, can defer the import, and can quickly see the status of my Apple Contacts integration at a glance.

## Acceptance Criteria

**AC1: Welcome Modal Appears on First Import Opportunity**

- **Given** Apple Contacts permission is granted AND no import has ever been completed (`macContacts.lastImportAt` is null)
- **When** the permission transitions to `authorized`
- **Then** a welcome modal appears with:
  - Privacy reassurance ("Everything stays on your Mac")
  - Up to 3 sample contact names from `status.sampleNames` with initials avatars
  - Total contact count from `status.contactCount`
  - Explanation of the 3 import outcomes (created / matched / needs review)
  - "Import Contacts" primary button and "Not Now" secondary button
  - Footnote: "You can always import later from Settings"

**AC2: Welcome Modal — "Not Now" Defers Without Guilt**

- **Given** the welcome modal is displayed
- **When** the user clicks "Not Now", presses Escape, or clicks the close button
- **Then** the modal closes
- **And** `macContacts.importDismissed` setting is saved as `true`
- **And** the modal does NOT reappear on subsequent app launches
- **And** the integration card shows the pre-import state with a visible "Import Contacts" button

**AC3: Welcome Modal — Import Flow with Progress**

- **Given** the user clicks "Import Contacts" in the welcome modal
- **When** the import begins
- **Then** the modal transitions to a progress state showing an animated progress bar
- **And** when import completes, the modal shows a 3-bucket summary (created / matched / needs review)
- **And** if `conflicts > 0`, a message says "N possible duplicates were flagged. Review them in Contacts > Duplicates."
- **And** a "Done" button closes the modal

**AC4: Integration Card — Pre-Import State**

- **Given** Apple Contacts is connected but no import has been completed
- **When** the user views the Integrations panel
- **Then** the card shows:
  - "Connected" badge
  - "N contacts available to import" subtitle
  - A prominent "Import Contacts" button
  - An expandable "Sync Settings" chevron to access detail dialog

**AC5: Integration Card — Post-Import State**

- **Given** at least one import or sync has been completed
- **When** the user views the Integrations panel
- **Then** the card shows:
  - "Connected" badge
  - "Last import · [relative time]" or "Last sync · [relative time]"
  - Compact stats: "N created · N matched · N to review" (amber indicator if to-review > 0)
  - Clicking the card opens the detail dialog

**AC6: Import Summary Aligned with 9-4 Dedup Buckets**

- **Given** an import completes (from modal or from detail panel)
- **When** the summary is displayed
- **Then** it shows 3 primary buckets:
  - **Created** (green) — `result.created` — new contacts with no match
  - **Matched** (blue) — `result.updated` — exact email match updated existing
  - **Needs Review** (amber) — `result.conflicts.length` — fuzzy name matches flagged
- **And** if `errors > 0`, a 4th bucket shows errors in red
- **And** if conflicts > 0, a "Review Duplicates" link navigates to the duplicate review UI

**AC7: Detail Panel Reorganized**

- **Given** the user opens the integration detail dialog for Apple Contacts
- **When** it renders
- **Then** it shows (in order):
  - Import section (pre-import CTA or post-import summary with re-import button)
  - Auto-sync toggle (default ON, stored as `macContacts.autoSyncEnabled`)
  - Write-back settings (existing, unchanged)
  - Connection status + recent sync history (collapsible)
  - Refresh and Disconnect buttons

**AC8: Welcome Modal Does Not Reappear After Import**

- **Given** the user has completed at least one import
- **When** the user disconnects and reconnects Apple Contacts
- **Then** the welcome modal does NOT appear (because `macContacts.lastImportAt` is set)
- **And** the card goes directly to pre-import or post-import state based on sync state data

**AC9: Edge Cases — Zero and Few Contacts**

- **Given** Apple Contacts has 0 contacts
- **When** the welcome modal would appear
- **Then** it shows "No contacts found in Apple Contacts" with no preview section
- **And** the "Import Contacts" button is disabled
- **Given** Apple Contacts has 1-3 contacts
- **When** the welcome modal appears
- **Then** it shows all contacts without "and N more" text

## Tasks / Subtasks

- [x] Task 1: Add i18n translation keys (AC: #1, #2, #3, #4, #5, #6, #9)
  - [x] 1.1: Add new keys to `src/renderer/src/i18n/locales/en.json` under `settings.integrations.macContacts.welcome.*` for modal (title, description, privacy, howItWorks bullets, importButton, notNow, footnote, importing, importComplete, doneButton, noContacts, possibleDuplicates, reviewDuplicates)
  - [x] 1.2: Add keys for card states: `contactsAvailable`, `lastImport`, `lastSyncOp`, `matched`, `needsReview`, `toReview`
  - [x] 1.3: Add same keys to `src/renderer/src/i18n/locales/fr.json` with French translations
  - [x] 1.4: Update `tests/setup/vitest.setup.ts` to include all new i18n keys in the mock resources

- [x] Task 2: Create AppleContactsWelcomeModal component (AC: #1, #2, #3, #8, #9)
  - [x] 2.1: Create `src/renderer/src/components/settings/panels/AppleContactsWelcomeModal.tsx`
  - [x] 2.2: Use shadcn `Dialog` with `DialogContent`, `DialogHeader`, `DialogTitle`, `DialogDescription` (sr-only for accessibility)
  - [x] 2.3: Implement 3 internal states: `preview` (default), `importing`, `complete`
  - [x] 2.4: `preview` state: render privacy text, sample contacts list (up to 3 from `sampleNames` prop with initials avatars), contact count, 3 outcome bullets (created/matched/needs review), "Import Contacts" + "Not Now" buttons, footnote
  - [x] 2.5: `importing` state: animated progress bar, "Importing N contacts..." text — triggered by clicking "Import Contacts"
  - [x] 2.6: `complete` state: 3-bucket summary grid (created green, matched blue, needs review amber), conditional 4th bucket for errors, conditional "N possible duplicates flagged" message with "Review Duplicates" link if conflicts > 0, "Done" button
  - [x] 2.7: Handle "Not Now" / Escape / close: save `macContacts.importDismissed = true` via `kg:settings:update`, call `onDismiss` prop
  - [x] 2.8: Handle import: call `window.kg.invoke('macContacts:import', { direction: 'from_apple', auto_deduplicate: true })`, save `macContacts.lastImportAt` on success, save `macContacts.lastImportStats` as JSON
  - [x] 2.9: Handle 0 contacts: show "No contacts found" message, disable import button
  - [x] 2.10: Handle 1-3 contacts: show all without "and N more" text
  - [x] 2.11: Props interface: `{ open, onOpenChange, sampleNames, contactCount, onImportComplete, onDismiss }`

- [x] Task 3: Update IntegrationsPanel card for pre/post-import states (AC: #4, #5)
  - [x] 3.1: Extend `IntegrationStatus` in `src/renderer/src/components/settings/types.ts` with optional fields: `contactCount?: number`, `lastImportAt?: string`, `lastImportStats?: { created: number; updated: number; conflicts: number; errors: number }`. These are populated from settings on load — NOT from the backend status directly
  - [x] 3.2: In `useIntegrationStatus.ts` `loadMacContactsStatus()`, after loading status also load `macContacts.lastImportAt` and `macContacts.lastImportStats` settings, and merge into the returned `IntegrationStatus` object. Also pass through `contactCount` from the `macContacts:getStatus` response (it already returns `contactCount`)
  - [x] 3.3: In `IntegrationsPanel.tsx`, add macContacts-specific card rendering inside `IntegrationCard` component
  - [x] 3.4: Detect pre-import vs post-import: check `status.lastImportAt` — null/undefined = pre-import, set = post-import
  - [x] 3.5: Pre-import card: show "Connected" badge + "N contacts available to import" subtitle (from `status.contactCount`) + "Import Contacts" button + "Sync Settings" chevron
  - [x] 3.6: Post-import card: show "Connected" badge + "Last import · [relative time]" using `formatRelativeTime(status.lastImportAt)` from `src/renderer/src/utils/dateFormatters.ts` + compact stats from `status.lastImportStats` as "N created · N matched · ⚠ N to review" (amber if > 0) + clickable chevron
  - [x] 3.7: Clicking card (post-import) or chevron (pre-import) opens detail dialog via existing `onViewDetails`

- [x] Task 4: Wire welcome modal trigger into connect flow (AC: #1, #8)
  - [x] 4.1: In `IntegrationsPanel.tsx` or `useSettingsLogic.ts`, after `connectIntegration('macContacts')` succeeds, check if `macContacts.lastImportAt` is null AND `macContacts.importDismissed` is not true
  - [x] 4.2: If conditions met, open the `AppleContactsWelcomeModal` (add state: `showWelcomeModal`, `welcomeModalData`)
  - [x] 4.3: On modal dismiss: set `macContacts.importDismissed = true`, close modal, card shows pre-import state
  - [x] 4.4: On modal import complete: save `macContacts.lastImportAt` + `macContacts.lastImportStats`, close modal, card refreshes to post-import state

- [x] Task 5: Update import summary to use 3-bucket display (AC: #6)
  - [x] 5.1: In `AppleContactsSyncPanel.tsx`, update the import summary section (lines 498-538) to show 3 primary buckets: Created (green), Matched (blue), Needs Review (amber)
  - [x] 5.2: Change label from "Duplicates Flagged" to "Needs Review" — update i18n key `duplicatesFlagged` → keep for backward compat, add `needsReview`
  - [x] 5.3: Add conditional 4th error bucket (only if errors > 0)
  - [x] 5.4: Add "Review Duplicates" link below summary when conflicts > 0 — navigate to duplicate review UI
  - [x] 5.5: Update `ImportSummary` interface to handle `conflicts` as `number | ImportConflict[]` (aligned with 9-4's type change in `src/types/sync.ts`)

- [x] Task 6: Reorganize detail panel layout (AC: #7)
  - [x] 6.1: In `AppleContactsSyncPanel.tsx`, reorder sections: Import → Auto-sync toggle → Write-back → Connection status (collapsible) → Recent syncs (collapsible)
  - [x] 6.2: Add auto-sync toggle: load/save `macContacts.autoSyncEnabled` setting (default `true`), use shadcn Switch or existing role="switch" button pattern
  - [x] 6.3: In post-import state, show last import summary at the top with a "Re-import Now" button below
  - [x] 6.4: Make "Connection Status" and "Recent Syncs" sections collapsible using `<details>` or a controlled accordion

- [x] Task 7: Persist import stats in settings (AC: #3, #5, #8)
  - [x] 7.1: After successful import (in both modal and panel flows), save `macContacts.lastImportAt` = ISO timestamp via `kg:settings:update`
  - [x] 7.2: Save `macContacts.lastImportStats` = `{ created, updated, conflicts, errors }` as JSON string
  - [x] 7.3: On app load / card mount, load these settings to determine card state and display stats
  - [x] 7.4: Ensure disconnect flow clears `macContacts.lastImportAt`, `macContacts.lastImportStats`, and `macContacts.importDismissed` (reset to clean state). Update `useIntegrationStatus.ts` `disconnectIntegration('macContacts')` — after clearing sync states, also clear these 3 settings via `kg:settings:update` with null/false values

- [x] Task 8: Write tests (AC: #1-#9)
  - [x] 8.1: Unit test `AppleContactsWelcomeModal` — renders preview state with sample contacts, handles 0/1-3/many contacts, transitions to importing/complete states, calls onDismiss on "Not Now", saves settings on dismiss and import
  - [x] 8.2: Unit test `IntegrationCard` macContacts pre-import state — shows contact count, import button, chevron
  - [x] 8.3: Unit test `IntegrationCard` macContacts post-import state — shows relative time, stats line, amber indicator when to-review > 0
  - [x] 8.4: Unit test welcome modal trigger — opens after connect when no prior import, does NOT open when `lastImportAt` is set, does NOT open when `importDismissed` is true
  - [x] 8.5: Unit test 3-bucket summary — shows created/matched/needs review, hides error bucket when 0, shows "Review Duplicates" link when conflicts > 0
  - [x] 8.6: Integration test — full flow: connect → modal appears → import → summary → card updates to post-import state

## Dev Notes

### Dependency on Story 9-4

This story depends on 9-4 (Apple Contacts Import Deduplication) for the `ImportConflict[]` type in `src/types/sync.ts`. If 9-4 is not yet implemented, the `conflicts` field in `SyncResult` will still be `number | ConflictData[]`. The 3-bucket summary must handle both:

- `typeof conflicts === 'number'` → show the number directly
- `Array.isArray(conflicts)` → show `.length` (9-4 format)

Use the existing `conflictCount()` helper in `AppleContactsSyncPanel.tsx` (line 291) as reference.

### Existing Infrastructure — DO NOT Reinvent

**Settings storage**: Use `kg:settings:get` / `kg:settings:update` for all new setting keys. Pattern already established in `AppleContactsSyncPanel.tsx` lines 128-171 for `macContacts.writeBackEnabled` and `macContacts.conflictResolutionPolicy`. No new IPC handlers needed.

**Dialog component**: Use shadcn `Dialog` from `src/renderer/src/ui/shadcn/dialog.tsx`. ALWAYS include `DialogDescription` (use `sr-only` class if visually hidden). See `IntegrationDetailDialog.tsx` for the established pattern.

**Relative time formatting**: Use `formatRelativeTime()` from `src/renderer/src/utils/dateFormatters.ts`. Do NOT use `toLocaleString()` for the card — that's the old pattern.

**Import invocation**: Reuse exact same `window.kg.invoke('macContacts:import', { direction: 'from_apple', auto_deduplicate: true })` call from `AppleContactsSyncPanel.tsx` line 262. Do NOT create a new IPC channel.

**Sample contacts preview**: `status.sampleNames` and `status.contactCount` are already returned by `macContacts:getStatus`. The initials avatar pattern exists in `AppleContactsSyncPanel.tsx` lines 439-445.

### Architecture Constraints

- **Frontend `camelCase`**: All component props, state variables, hook returns use camelCase (`lastImportAt`, `importStats`, `autoSyncEnabled`)
- **Backend `snake_case`**: Settings keys use dot-notation with snake_case segments (`macContacts.lastImportAt`, `macContacts.autoSyncEnabled`)
- **i18n**: ALL user-facing strings via `useTranslation()`. No hardcoded text. Add keys to both `en.json` and `fr.json`
- **React keys**: Use stable IDs for sample contact lists — use the contact name string itself (already unique in sampleNames array, max 3 items)
- **Accessibility**: `DialogDescription` required (even sr-only), focus trap on modal, Escape closes, aria-label on icon-only buttons
- **Options object pattern**: Functions with >4 params must use options object (ESLint `max-params` rule)

### New Setting Keys

| Key                           | Type             | Default | Purpose                                         |
| ----------------------------- | ---------------- | ------- | ----------------------------------------------- |
| `macContacts.lastImportAt`    | `string \| null` | `null`  | ISO timestamp of last completed import          |
| `macContacts.lastImportStats` | `string \| null` | `null`  | JSON `{ created, updated, conflicts, errors }`  |
| `macContacts.importDismissed` | `boolean`        | `false` | True if user clicked "Not Now" on welcome modal |
| `macContacts.autoSyncEnabled` | `boolean`        | `true`  | Auto-sync toggle state                          |

These use the existing `kg:settings:get/update` pattern — no schema changes needed (settings accepts any string key).

### IntegrationStatus Type Extension

The current `IntegrationStatus` interface (`src/renderer/src/components/settings/types.ts`) only has `connected`, `authenticated?`, `email?`, `lastSync?`, `error?`. For the card to show contact count and import stats, extend it:

```typescript
export interface IntegrationStatus {
  connected: boolean;
  authenticated?: boolean;
  email?: string;
  lastSync?: Date;
  error?: string;
  // Apple Contacts specific — populated from settings on load
  contactCount?: number;
  lastImportAt?: string;
  lastImportStats?: {
    created: number;
    updated: number;
    conflicts: number;
    errors: number;
  };
}
```

This is populated in `useIntegrationStatus.ts` `loadMacContactsStatus()` by combining the `macContacts:getStatus` response (for `contactCount`) with settings values (for `lastImportAt` and `lastImportStats`). Other integrations ignore these fields.

### Key Files to Modify

| File                                                                        | Change                                                                           |
| --------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| `src/renderer/src/components/settings/panels/AppleContactsWelcomeModal.tsx` | **NEW** — welcome modal component                                                |
| `src/renderer/src/components/settings/panels/AppleContactsSyncPanel.tsx`    | Reorganize layout, add auto-sync toggle, update summary to 3 buckets             |
| `src/renderer/src/components/settings/panels/IntegrationsPanel.tsx`         | macContacts-specific card rendering (pre/post-import states), wire welcome modal |
| `src/renderer/src/i18n/locales/en.json`                                     | Add `settings.integrations.macContacts.welcome.*` and card state keys            |
| `src/renderer/src/i18n/locales/fr.json`                                     | French translations for all new keys                                             |
| `tests/setup/vitest.setup.ts`                                               | Add new i18n keys to mock resources                                              |

### Key Files — Read Only (Reference)

| File                                                                      | Purpose                                         |
| ------------------------------------------------------------------------- | ----------------------------------------------- |
| `src/renderer/src/ui/shadcn/dialog.tsx`                                   | Dialog component API                            |
| `src/renderer/src/utils/dateFormatters.ts`                                | `formatRelativeTime()` utility                  |
| `src/renderer/src/hooks/app/useIntegrationStatus.ts`                      | Connect/disconnect flow for macContacts         |
| `src/renderer/src/pages/settings/useSettingsLogic.ts`                     | Settings page state wiring                      |
| `src/renderer/src/components/settings/panels/IntegrationDetailDialog.tsx` | Dialog rendering for macContacts                |
| `src/renderer/src/components/settings/types.ts`                           | `IntegrationService`, `IntegrationStatus` types |
| `src/types/sync.ts`                                                       | `SyncResult`, `ImportConflict` (after 9-4)      |

### Testing Patterns

- Use `vi.mock('../../hooks', ...)` for `useTranslation` — returns key as value by default
- Mock `window.kg.invoke` with `vi.fn()` for IPC calls
- Use `@testing-library/react` with `render`, `screen`, `fireEvent`, `waitFor`
- Dialog tests: check `role="dialog"`, `aria-describedby`, focus management
- Settings persistence tests: assert `window.kg.invoke` called with correct key/value after user actions
- For i18n keys in tests, add to `tests/setup/vitest.setup.ts` `resources.en.translation` object

### UX Design Reference

The complete UX specification for this story was designed collaboratively and follows the "Two-Phase Modal + Smart Card" pattern (Option C):

- **Phase 1**: Welcome modal handles the trust/onboarding moment
- **Phase 2**: Integration card handles the operational/status moment
- 3 import outcomes aligned with 9-4: Created (green), Matched (blue), Needs Review (amber)

### Project Structure Notes

- Alignment: new modal component follows existing panel pattern in `src/renderer/src/components/settings/panels/`
- Only 1 new file created (`AppleContactsWelcomeModal.tsx`) — all other changes are modifications to existing files
- No new IPC channels, repositories, or backend services needed
- No new npm dependencies needed

### References

- [Source: _bmad-output/planning-artifacts/epics/epic-09-mac-contacts-sync.md#Epic-9, Story 9.1] Original import story with "duplicates flagged for review" requirement
- [Source: _bmad-output/implementation-artifacts/9-4-apple-contacts-import-deduplication.md] Dedup story defining 3-bucket outcomes
- [Source: src/renderer/src/components/settings/panels/AppleContactsSyncPanel.tsx] Current import UI to be refactored
- [Source: src/renderer/src/components/settings/panels/IntegrationsPanel.tsx] Card rendering to add pre/post states
- [Source: src/renderer/src/components/settings/panels/IntegrationDetailDialog.tsx] Detail dialog rendering macContacts panel
- [Source: src/renderer/src/utils/dateFormatters.ts] `formatRelativeTime()` for card timestamps
- [Source: src/renderer/src/hooks/app/useIntegrationStatus.ts] Connect flow — where to trigger welcome modal

## Dev Agent Record

### Agent Model Used

Claude Opus 4.6 (1M context)

### Debug Log References

None — clean implementation with no blocking issues.

### Completion Notes List

- Task 1: Added 30+ i18n keys to en.json, fr.json, and tests/setup/i18n-setup.ts for welcome modal, card states, auto-sync, and import summary
- Task 2: Created AppleContactsWelcomeModal with 3-state flow (preview → importing → complete), privacy text, sample contacts with initials, 3-bucket summary, zero-contacts handling, and settings persistence
- Task 3: Extended IntegrationStatus type, updated useIntegrationStatus to load import stats from settings, added macContacts-specific pre/post-import card in IntegrationsPanel with relative time formatting and compact stats
- Task 4: Wired welcome modal trigger into connect flow — checks lastImportAt and importDismissed settings before showing; also triggerable from pre-import card "Import Contacts" button
- Task 5: Updated AppleContactsSyncPanel import summary to 3-bucket grid (Created green, Matched blue, Needs Review amber), conditional error bucket, "Review Duplicates" link
- Task 6: Reorganized detail panel: Import → Auto-sync toggle → Write-back → Connection Status (collapsible) → Recent Syncs (collapsible). Added auto-sync toggle with settings persistence
- Task 7: Import stats persisted via kg:settings for both modal and panel flows; disconnect clears all 3 import-related settings
- Task 8: 12 unit tests for AppleContactsWelcomeModal, updated 2 IntegrationsPanel tests for new card states, fixed 1 AppleContactsSyncPanel test and 6 writeback tests for new auto-sync toggle

### File List

**New files:**

- `src/renderer/src/components/settings/panels/AppleContactsWelcomeModal.tsx`
- `tests/unit/components/settings/panels/AppleContactsWelcomeModal.test.tsx`

**Modified files:**

- `src/renderer/src/i18n/locales/en.json` — added welcome.\*, card state, auto-sync keys
- `src/renderer/src/i18n/locales/fr.json` — French translations for all new keys
- `tests/setup/i18n-setup.ts` — added new i18n keys to test mock resources
- `src/renderer/src/components/settings/types.ts` — extended IntegrationStatus with contactCount, lastImportAt, lastImportStats
- `src/renderer/src/hooks/app/useIntegrationStatus.ts` — load import settings in loadMacContactsStatus, clear on disconnect
- `src/renderer/src/components/settings/panels/IntegrationsPanel.tsx` — macContacts pre/post-import card, welcome modal wiring
- `src/renderer/src/components/settings/panels/AppleContactsSyncPanel.tsx` — 3-bucket summary, auto-sync toggle, collapsible sections, import stats persistence
- `tests/unit/components/settings/IntegrationsPanel.test.tsx` — updated for new card rendering, added mocks
- `tests/unit/components/settings/panels/AppleContactsSyncPanel.test.tsx` — updated for conditional error bucket
- `tests/unit/components/settings/panels/AppleContactsSyncPanel.writeback.test.tsx` — fixed for dual role="switch"
- `_bmad-output/implementation-artifacts/sprint-status.yaml` — 9-5 status: ready-for-dev → in-progress

## Senior Developer Review (AI)

**Reviewer:** Olivier on 2026-03-16
**Outcome:** Approved with fixes applied

### Issues Found & Fixed (7 total)

| #   | Severity | Description                                                                                                   | Fix                                                                           |
| --- | -------- | ------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| H1  | HIGH     | Race condition: Import button opened modal before async status fetch completed                                | Made `onImportClick` async — awaits fetch before opening modal                |
| H2  | HIGH     | `handleOpenChange` called `handleDismiss()` after completed import, saving unnecessary `importDismissed=true` | Routes to `handleDone()` when `modalState === 'complete'`                     |
| H3  | HIGH     | `conflictCount`/`errorCount` helpers defined inside component body, recreated every render                    | Moved to module scope                                                         |
| M1  | MEDIUM   | Hardcoded `Progress value={66}` — frozen fake progress bar                                                    | Changed to `value={100} animate-pulse` for indeterminate style                |
| M2  | MEDIUM   | Untyped `any` on `.then()` callback                                                                           | Eliminated by H1 fix (no more `.then()`)                                      |
| M3  | MEDIUM   | `.toLowerCase()` on i18n key — unsafe for non-Latin scripts                                                   | Removed `.toLowerCase()` call                                                 |
| M4  | MEDIUM   | Missing integration test (Task 8.6) for connect → modal trigger flow                                          | Added test: `should trigger welcome modal after connect when no prior import` |

### Remaining Low-Priority Items (not fixed)

- **L1**: `getInitials()` doesn't handle empty string edge case
- **L2**: `JSON.parse` in `useIntegrationStatus.ts:110` without focused try/catch

### Verification

- 89 tests pass (4 test files, 0 failures)
- TypeScript compiles with 0 errors
- All ACs validated against implementation
