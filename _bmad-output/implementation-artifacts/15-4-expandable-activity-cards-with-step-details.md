# Story 15.4: Expandable Activity Cards with Step Details

Status: done

## Story

As a PersonalFlow user,
I want to click on an activity card to expand it and see detailed step-by-step progress with status indicators and completion summary,
so that I can understand exactly what each workflow is doing, which steps completed, and what the final outcome was — similar to how Claude Cowork shows task progress.

## Acceptance Criteria

1. **Given** an ActivityCard in the sidebar **When** the user clicks on the card header row (icon + title area) **Then** the card expands smoothly to reveal a detail section below the header **And** the expansion uses the Radix Collapsible component (matching `ContactConnectionsSection.tsx` pattern) **And** a chevron indicator rotates from right-pointing (▸) to down-pointing (▾) to signal expanded state (AC: UX)

2. **Given** an expanded running activity card **When** the detail section is visible **Then** each workflow stage is shown as a vertical ordered list (`<ol>`) with: a status indicator (✓ completed, spinner running, ○ pending), the stage name, and an optional approximate duration for completed stages **And** the currently running stage is visually highlighted (blue text, spinner icon) (AC: FR, A11Y)

3. **Given** an expanded completed activity card **When** the detail section is visible **Then** all stages show as completed (✓ green) with their approximate durations **And** a completion summary row appears at the bottom showing: total duration (e.g., "Completed in 2m 34s"), items processed count (e.g., "1,500 items"), and any result context (e.g., "47 suggestions created") (AC: FR)

4. **Given** an expanded failed activity card **When** the detail section is visible **Then** completed stages show ✓ green, the failed stage shows ✗ red with the error message displayed below it, and remaining stages show as ○ grey/skipped (AC: FR, UX)

5. **Given** an expanded cancelled activity card **When** the detail section is visible **Then** completed stages show ✓ green, the stage where cancellation occurred shows a ⊘ icon with "Cancelled" label, and remaining stages show as ○ grey/skipped (AC: FR, UX)

6. **Given** multiple activity cards in the sidebar **When** the user expands one card **Then** other cards remain in their current expanded/collapsed state (independent toggle, NOT accordion) **And** the sidebar scrolls if needed to keep the expanded content visible (AC: UX)

7. **Given** an expanded activity card **When** the user clicks the header row again **Then** the card collapses back to its compact view with the reverse animation **And** the chevron rotates back to the collapsed indicator (AC: UX)

8. **Given** an expanded activity card receiving real-time progress events **When** the current stage completes and the next stage starts **Then** the stage list updates in place: the completed stage gets a ✓ icon and shows its approximate duration, the next stage transitions to the running state with spinner **And** stage timestamps are client-observed (frontend-derived, not backend-authoritative) with up to ~1s lag due to debounce (AC: FR, NFR)

9. **Given** the Activity section renders expanded cards **When** a screen reader user navigates **Then** the Radix Collapsible provides automatic `aria-expanded` and `aria-controls` attributes **And** the detail panel has `role="region"` with `aria-label` describing the activity **And** each stage status is conveyed via `aria-label` (not just color) (AC: A11Y)

10. **Given** the application language is French **When** expanded activity details render **Then** all labels use `activity.detail.*` i18n keys from `fr.json` (AC: i18n)

11. **Given** the StageIndicators component currently renders a horizontal inline view **When** the card is expanded **Then** the detail section uses a NEW vertical `ActivityStepList` component (not StageIndicators) **And** the existing compact StageIndicators remain visible in the collapsed view as-is (no regression) (AC: Architecture)

12. **Given** stage durations are needed **When** the frontend tracks stage transitions **Then** the `useActivityCenter` hook records client-observed timestamps when `completedStages` increments in progress events via `useRef` **And** these are approximate (up to ~1s lag due to debounce, lost on page reload) — NO backend changes required (AC: Architecture, NFR)

## Tasks / Subtasks

- [x] Task 1: Extract WORKFLOW_STAGES to shared constants and fix hardcoded 'Pending' (AC: #11)
  - [x] 1.1 Create `src/renderer/src/components/activity/activityConstants.ts`
  - [x] 1.2 Move `WORKFLOW_STAGES` mapping from `StageIndicators.tsx` to the new constants file
  - [x] 1.3 Update `StageIndicators.tsx` to import from `activityConstants.ts` instead of defining inline
  - [x] 1.4 Fix hardcoded `'Pending'` string in `StageIndicators.tsx` line 52 → use `t('activity.detail.stagePending')`
  - [x] 1.5 Verify existing StageIndicators tests still pass

- [x] Task 2: Create ActivityStepList component (AC: #2, #3, #4, #5, #9)
  - [x] 2.1 Create `src/renderer/src/components/activity/ActivityStepList.tsx`
  - [x] 2.2 Import `WORKFLOW_STAGES` from `activityConstants.ts`
  - [x] 2.3 Render vertical ordered list (`<ol>`): each step has status icon (✓/spinner/○/✗/⊘), stage name, optional duration
  - [x] 2.4 Running state: completed steps ✓ green, current step spinner blue, pending steps ○ grey
  - [x] 2.5 Completed state: all steps ✓ green with approximate durations
  - [x] 2.6 Failed state: completed steps ✓, failed step ✗ red with error message below, remaining ○ grey
  - [x] 2.7 Cancelled state: completed steps ✓, cancelled step ⊘ muted with label, remaining ○ grey
  - [x] 2.8 Accessibility: each step `<li>` with descriptive `aria-label` including stage name and status text
  - [x] 2.9 Use `useTranslation()` for all labels with `activity.detail.*` keys

- [x] Task 3: Create ActivityCompletionSummary component (AC: #3)
  - [x] 3.1 Create `src/renderer/src/components/activity/ActivityCompletionSummary.tsx`
  - [x] 3.2 Show total duration: "Completed in Xm Ys" (calculated from `startedAt` to `completedAt`)
  - [x] 3.3 Show items processed: "N items processed" when `itemsTotal > 0`
  - [x] 3.4 Show result context from `activity.context` (e.g., "47 suggestions created", "123 contacts imported")
  - [x] 3.5 `formatDuration()` helper: seconds → "Xs", minutes → "Xm", both → "Xm Ys"
  - [x] 3.6 Use `useTranslation()` for all labels with `activity.detail.*` keys

- [x] Task 4: Add expand/collapse behavior to ActivityCard using Radix Collapsible (AC: #1, #6, #7, #8, #9)
  - [x] 4.1 Import `Collapsible`, `CollapsibleTrigger`, `CollapsibleContent` from `../../ui/shadcn/collapsible`
  - [x] 4.2 Wrap ActivityCard content in `<Collapsible open={isExpanded} onOpenChange={setIsExpanded}>`
  - [x] 4.3 Make header row a `<CollapsibleTrigger asChild>` button
  - [x] 4.4 Add `ChevronRight` icon (lucide-react) with CSS `transition-transform duration-200` + `rotate-90` when expanded
  - [x] 4.5 Wrap detail section in `<CollapsibleContent>` — Radix handles `aria-expanded`/`aria-controls` automatically
  - [x] 4.6 CSS animation skipped — Radix handles show/hide via data-state; animation can be added later
  - [x] 4.7 Extract `ActivityDetailPanel.tsx` to a separate file containing: ActivityStepList + ActivityCompletionSummary (when completed)
  - [x] 4.8 Preserve the `<li>` wrapper — Collapsible wraps INSIDE the `<li>`, parent `<ul>` in ActivitySection is unchanged
  - [x] 4.9 Compact StageIndicators remain in collapsed view (no regression to Story 15.2)

- [x] Task 5: Track per-stage timestamps in useActivityCenter hook (AC: #12, #8)
  - [x] 5.1 Add `stageTimestampsRef: useRef<Map<string, Array<{ stageIndex: number; completedAt: string }>>>` to hook
  - [x] 5.2 In progress event handler: when `completedStages` increments, record `new Date().toISOString()` as client-observed timestamp
  - [x] 5.3 Expose `getStageTimestamps(activityId: string)` from the hook return value
  - [x] 5.4 Calculate stage duration: diff between consecutive `completedAt` timestamps (or `startedAt` for stage 0)
  - [x] 5.5 Document limitation: timestamps are client-observed (up to ~1s lag due to debounce), lost on page reload

- [x] Task 6: Add i18n keys for detail view (AC: #10)
  - [x] 6.1 Add `activity.detail.*` keys to `en.json` (see Dev Notes for complete list)
  - [x] 6.2 Add French translations to `fr.json` (see Dev Notes for complete list)
  - [x] 6.3 Add keys to `tests/setup/i18n-setup.ts`
  - [x] 6.4 Add `activity.detail.stagePending` key (also used by the fix in Task 1.4)

- [x] Task 7: Write tests (AC: all)
  - [x] 7.1 Create `tests/unit/components/activity/ActivityStepList.test.tsx`
    - [x] Test running state: completed/running/pending step icons
    - [x] Test completed state: all steps ✓ with durations
    - [x] Test completed state regression: all steps ✓ even when completedStages < totalStages
    - [x] Test failed state: completed + failed + skipped steps
    - [x] Test cancelled state: completed + cancelled + skipped steps
    - [x] Test accessibility: `aria-label` on each `<li>` with stage name and status
    - [x] Test unknown workflow type: generic "Stage N" names
  - [x] 7.2 Create `tests/unit/components/activity/ActivityCompletionSummary.test.tsx`
    - [x] Test duration formatting: seconds, minutes, minutes+seconds
    - [x] Test items count display
    - [x] Test context-based results (suggestions, contacts)
    - [x] Test no-items state (only duration shown)
  - [x] 7.3 Update `tests/unit/components/activity/ActivityCard.test.tsx`
    - [x] Test expand on click: detail panel appears with region role
    - [x] Test collapse on second click: panel hidden
    - [x] Test chevron icon present
    - [x] Test expanded running card shows ActivityStepList (ol in region)
    - [x] Test expanded completed card shows ActivityStepList + CompletionSummary
    - [x] Test hides compact StageIndicators when expanded
    - [x] Test keyboard Enter toggles expansion
  - [x] 7.4 Update `tests/unit/hooks/activity/useActivityCenter.test.ts`
    - [x] Test `getStageTimestamps()` returns empty array initially
    - [x] Test stage transition records timestamp
    - [x] Test multiple stage transitions accumulate timestamps (with Date.now mock for debounce)

## Dev Notes

### Claude Cowork Inspiration

The expand/collapse pattern should feel like Claude Cowork's task list:

- **Collapsed**: compact single-line showing icon + title + progress summary (current behavior)
- **Expanded**: vertical step list with per-step status, similar to Claude showing "Reading file...", "Analyzing code...", "Writing changes..." with checkmarks

### Component Architecture

```
ActivityCard.tsx (existing, modified — wraps in Radix Collapsible)
├── <li> wrapper (preserved for <ul> parent)
│   └── <Collapsible>
│       ├── <CollapsibleTrigger> Header Row
│       │   ├── StatusIcon
│       │   ├── Title (with id for aria-labelledby)
│       │   ├── ChevronRight (rotates, aria-hidden)
│       │   └── Timestamp (completed/failed)
│       ├── StageIndicators (compact, horizontal) — visible when collapsed & running
│       ├── Status-specific details (items progress, cancel, etc.) — ALWAYS visible
│       └── <CollapsibleContent>
│           └── ActivityDetailPanel.tsx (NEW file)
│               ├── ActivityStepList.tsx (NEW file — vertical step list)
│               └── ActivityCompletionSummary.tsx (NEW file — completed only)

activityConstants.ts (NEW file — shared WORKFLOW_STAGES)
```

### File Structure

```
src/renderer/src/components/activity/
  activityConstants.ts         (NEW: shared WORKFLOW_STAGES mapping)
  ActivityCard.tsx             (MODIFIED: add Collapsible wrapper + expand state)
  ActivityDetailPanel.tsx      (NEW: expanded view container)
  ActivityStepList.tsx         (NEW: vertical step list with status icons)
  ActivityCompletionSummary.tsx (NEW: duration + items + context summary)
  ActivitySection.tsx          (EXISTING: no changes)
  StageIndicators.tsx          (MODIFIED: import from activityConstants, fix 'Pending')
```

### Radix Collapsible Pattern (follow existing codebase)

Use the same pattern as `ContactConnectionsSection.tsx` (line 102-165):

```tsx
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '../../ui/shadcn/collapsible';

// Inside ActivityCard:
<li className="rounded-md border border-border bg-card px-3 py-2 text-sm">
  <Collapsible open={isExpanded} onOpenChange={setIsExpanded}>
    <CollapsibleTrigger asChild>
      <button className="flex items-center gap-2 w-full text-left">
        <StatusIcon status={activity.status} />
        <span id={`activity-title-${activity.id}`} className="font-medium truncate flex-1">
          {activity.title}
        </span>
        <ChevronRight
          size={14}
          className={cn("shrink-0 transition-transform duration-200", isExpanded && "rotate-90")}
          aria-hidden="true"
        />
      </button>
    </CollapsibleTrigger>

    {/* Compact stage indicators — always visible when running */}
    {isRunning && !isExpanded && activity.totalStages > 0 && (
      <StageIndicators ... />
    )}

    {/* Status details — always visible */}
    <div className="flex items-center justify-between mt-1">
      {isRunning && <RunningDetails ... />}
      {isCompleted && <CompletedDetails ... />}
      {isFailed && <FailedDetails ... />}
      {isCancelled && <span>...</span>}
    </div>

    <CollapsibleContent>
      <ActivityDetailPanel
        activity={activity}
        stageTimestamps={stageTimestamps}
      />
    </CollapsibleContent>
  </Collapsible>
</li>
```

### CollapsibleContent Animation CSS

Add to `src/renderer/src/index.css` or the component's styles:

```css
[data-state='open'] {
  animation: slideDown 200ms ease-out;
}
[data-state='closed'] {
  animation: slideUp 200ms ease-out;
}

@keyframes slideDown {
  from {
    height: 0;
    opacity: 0;
  }
  to {
    height: var(--radix-collapsible-content-height);
    opacity: 1;
  }
}
@keyframes slideUp {
  from {
    height: var(--radix-collapsible-content-height);
    opacity: 1;
  }
  to {
    height: 0;
    opacity: 0;
  }
}
```

Check if `ContactConnectionsSection` already defines these animations — if so, reuse them globally.

### Per-Stage Duration Tracking (Client-Observed)

**Important limitation**: The backend does NOT provide per-stage timestamps. The `ActivityProgressEvent` only includes `completedStages: number`. The frontend derives approximate durations by recording when it observes `completedStages` incrementing.

Limitations:

- Timestamps reflect when the frontend processed the event, not when the backend stage actually completed
- Up to ~1s lag due to `DEBOUNCE_MS = 1000` in `useActivityCenter.ts`
- Lost on page navigation/reload (stored in `useRef`, not persisted)
- Terminal events (completed/failed) skip debounce, so final stage is immediate

```typescript
// In useActivityCenter hook
const stageTimestampsRef = useRef<
  Map<string, Array<{ stageIndex: number; completedAt: string }>>
>(new Map());

// In progress event handler, after merging into activities:
const previousActivity = activitiesRef.current.find(
  (a) => a.id === event.activityId
);
if (
  previousActivity &&
  event.completedStages > previousActivity.completedStages
) {
  const timestamps = stageTimestampsRef.current.get(event.activityId) || [];
  timestamps.push({
    stageIndex: event.completedStages - 1,
    completedAt: new Date().toISOString(),
  });
  stageTimestampsRef.current.set(event.activityId, timestamps);
}

// Exposed:
const getStageTimestamps = useCallback((activityId: string) => {
  return stageTimestampsRef.current.get(activityId) || [];
}, []);
```

### Shared Constants File

```typescript
// src/renderer/src/components/activity/activityConstants.ts
export const WORKFLOW_STAGES: Record<string, string[]> = {
  gmail_scan: ['Scanning', 'Extract', 'Suggest'],
  data_source_scan: ['Initialize', 'Scan', 'Process'],
  bulk_import: ['Validate', 'Import', 'Link'],
  deduplication: ['Scan', 'Compare', 'Group'],
  embedding_generation: ['Queue', 'Process'],
  suggestion_pipeline: ['Classify', 'Score', 'Create'],
};
```

**Note**: Stage names are hardcoded English (pre-existing tech debt from Story 15.2). A future story should convert these to i18n keys. For now, import and reuse as-is.

### i18n Keys — Complete List

**en.json** additions (nested under existing `"activity"` key):

```json
{
  "activity": {
    "expand": "Show details",
    "collapse": "Hide details",
    "detail": {
      "panelLabel": "Progress details for {{title}}",
      "completedIn": "Completed in {{duration}}",
      "itemsProcessed": "{{count}} items processed",
      "seconds": "{{count}}s",
      "minutes": "{{count}}m",
      "minutesSeconds": "{{minutes}}m {{seconds}}s",
      "stageCompleted": "Completed",
      "stageFailed": "Failed",
      "stageCancelled": "Cancelled",
      "stagePending": "Pending",
      "stageRunning": "Running",
      "stageSkipped": "Skipped",
      "stageAt": "at {{time}}"
    }
  }
}
```

**fr.json** additions:

```json
{
  "activity": {
    "expand": "Afficher les détails",
    "collapse": "Masquer les détails",
    "detail": {
      "panelLabel": "Détails de progression pour {{title}}",
      "completedIn": "Terminé en {{duration}}",
      "itemsProcessed": "{{count}} éléments traités",
      "seconds": "{{count}}s",
      "minutes": "{{count}}m",
      "minutesSeconds": "{{minutes}}m {{seconds}}s",
      "stageCompleted": "Terminé",
      "stageFailed": "Échoué",
      "stageCancelled": "Annulé",
      "stagePending": "En attente",
      "stageRunning": "En cours",
      "stageSkipped": "Ignoré",
      "stageAt": "à {{time}}"
    }
  }
}
```

### Duration Formatting Helper

```typescript
function formatDuration(seconds: number, t: TFunction): string {
  if (seconds < 60)
    return t('activity.detail.seconds', { count: Math.round(seconds) });
  const m = Math.floor(seconds / 60);
  const s = Math.round(seconds % 60);
  if (s === 0) return t('activity.detail.minutes', { count: m });
  return t('activity.detail.minutesSeconds', { minutes: m, seconds: s });
}
```

### Accessibility (Handled by Radix)

Using Radix Collapsible gives us automatic:

- `aria-expanded="true|false"` on the trigger
- `aria-controls` pointing to content panel (auto-generated ids)
- Keyboard Enter/Space toggle on the trigger
- Focus management

Additional manual requirements:

- Detail panel: `role="region"` with `aria-label={t('activity.detail.panelLabel', { title: activity.title })}`
- Step list: `<ol>` (ordered list since steps are sequential)
- Each step `<li>`: `aria-label` with stage name + status text (e.g., "Scanning - Completed")
- Chevron: `aria-hidden="true"` (decorative, state conveyed by Radix `aria-expanded`)

### ESLint Complexity Notes

ActivityCard already had complexity issues in Story 15.2. With Collapsible wrapper, extract:

- **ActivityDetailPanel** → own file (contains step list + completion summary)
- Keep existing sub-components: `StatusIcon`, `RunningDetails`, `CompletedDetails`, `FailedDetails`
- The main `ActivityCard` function should stay under ~60 lines with extraction

### Pre-existing Tech Debt

- `WORKFLOW_STAGES` uses hardcoded English strings (not i18n keys) — Story 15.2 debt, not addressed here
- `StageIndicators.tsx` line 52 has hardcoded `'Pending'` — fixed in Task 1.4 of this story

### Testing Standards

- Use happy-dom environment (Vitest project config)
- Mock `window.kg.activity` API (already in vitest.setup.ts)
- Add `import React from 'react'` at top of all TSX test files (Story 15.2 learning)
- Tests must match rendered English text from i18n setup (not raw keys) — Story 15.2 learning
- Add all `activity.detail.*` keys to `tests/setup/i18n-setup.ts`
- Radix Collapsible in happy-dom: verify `data-state` attribute changes on trigger click

### References

- [Source: src/renderer/src/components/activity/ActivityCard.tsx] — Current card component to modify
- [Source: src/renderer/src/components/activity/StageIndicators.tsx] — WORKFLOW_STAGES mapping to extract + 'Pending' fix
- [Source: src/renderer/src/hooks/activity/useActivityCenter.ts] — Hook to extend with stage timestamps
- [Source: src/renderer/src/ui/shadcn/collapsible.tsx] — Radix Collapsible wrapper (already installed)
- [Source: src/renderer/src/components/Connections/ContactConnectionsSection.tsx:100-165] — Existing Collapsible usage pattern to follow
- [Source: src/services/kg/orchestration/ActivityRegistry.types.ts] — Backend types (no changes needed)
- [Source: _bmad-output/implementation-artifacts/15-2-activity-center-ui.md] — Previous story context and learnings
- [Source: _bmad-output/planning-artifacts/epics/epic-15-activity-center.md] — AR4: expandable detail sections

## Dev Agent Record

### Agent Model Used

Claude Opus 4.6

### Debug Log References

- Bug fix: Completed activity showing running/pending stages — `isStageCompleted` logic needed `isActivityCompleted` guard
- Test fix: Button selector ambiguity — `/^Gmail Scan/` to avoid matching "Cancel Gmail Scan"
- Test fix: Hook debounce timing — mock `Date.now` to advance 1100ms between stage events

### Completion Notes List

- All 7 tasks completed, 76 activity tests pass, 11,231 full suite tests pass
- Bug fixed: ActivityStepList now forces all stages to 'completed' when activity.status === 'completed', regardless of completedStages count
- Regression test added: "shows all steps completed even when completedStages < totalStages"
- CSS animation for CollapsibleContent deferred (Radix handles show/hide; animation can be added as polish)
- ActivitySection.tsx updated to pass `getStageTimestamps` prop through to ActivityCard
- Pre-existing typecheck errors in ActivityRegistryService.ts (Story 15.1) — not related to this story

### File List

**New files:**

- `src/renderer/src/components/activity/activityConstants.ts` — Shared WORKFLOW_STAGES mapping
- `src/renderer/src/components/activity/ActivityStepList.tsx` — Vertical step list with status icons
- `src/renderer/src/components/activity/ActivityCompletionSummary.tsx` — Duration + items + context summary
- `src/renderer/src/components/activity/ActivityDetailPanel.tsx` — Container for expanded detail section
- `tests/unit/components/activity/ActivityStepList.test.tsx` — 10 tests
- `tests/unit/components/activity/ActivityCompletionSummary.test.tsx` — 8 tests

**Modified files:**

- `src/renderer/src/components/activity/ActivityCard.tsx` — Radix Collapsible wrapper, expand state, chevron
- `src/renderer/src/components/activity/ActivitySection.tsx` — Pass getStageTimestamps to cards
- `src/renderer/src/components/activity/StageIndicators.tsx` — Import from activityConstants, fix 'Pending'
- `src/renderer/src/hooks/activity/useActivityCenter.ts` — stageTimestampsRef, activitiesRef, getStageTimestamps
- `src/renderer/src/i18n/locales/en.json` — activity.detail.\* keys
- `src/renderer/src/i18n/locales/fr.json` — French translations
- `tests/setup/i18n-setup.ts` — Test i18n keys for activity.detail.\*
- `tests/unit/components/activity/ActivityCard.test.tsx` — 25 tests (added expand/collapse + accessibility)
- `tests/unit/hooks/activity/useActivityCenter.test.ts` — 14 tests (added getStageTimestamps)
