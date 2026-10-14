# Story 15.2: Activity Center UI

Status: done

## Story

As a PersonalFlow user,
I want to see active and recent background workflows in the sidebar with real-time progress and stage indicators,
so that I always know what PersonalFlow is doing without navigating away from my current page.

## Acceptance Criteria

1. **Given** the user has the sidebar expanded **When** one or more background workflows are active **Then** an "Activity" section appears at the bottom of the sidebar, above the user dropdown **And** it is visible without scrolling when the sidebar has standard navigation items **And** it shows up to 3 activity cards (active first, then most recent) (AC: FR-WO1, UX1, UX4)

2. **Given** the user has the sidebar expanded **When** no workflows are active and no recent activities exist **Then** the Activity section is hidden entirely (no empty state message) (AC: UX5)

3. **Given** an active workflow (e.g., Gmail scan) **When** it is displayed as an ActivityCard **Then** it shows: a spinning status icon, the workflow title, stage indicators as filled/empty/spinning circles (e.g., `● Scanning → ○ Extract → ○ Suggest`), items counter (e.g., "342/1,500"), estimated time remaining (e.g., "~2 min left"), and a Cancel button (AC: FR-WO1, AR4, UX2, UX4)

4. **Given** a completed workflow **When** it is displayed as an ActivityCard **Then** it shows: a checkmark status icon, the workflow title, completion timestamp (e.g., "10:23 AM"), and a results summary (e.g., "47 contacts created") (AC: FR-WO2)

5. **Given** a failed workflow **When** it is displayed as an ActivityCard **Then** it shows: an error status icon (red), the workflow title, the error message, and a Retry button (AC: FR-WO2, FR-WO4)

6. **Given** a workflow that produced navigable results (e.g., suggestions created) **When** the user views the completed ActivityCard **Then** an artifact link is displayed (e.g., "Created 47 suggestions → View") that navigates to the relevant page (e.g., `/suggestions`) (AC: FR-WO5)

7. **Given** more than 3 activities exist (active + recent) **When** the Activity section renders **Then** a "View all activity" link appears at the bottom of the section (AC: UX6)

8. **Given** the user has the sidebar collapsed **When** one or more background workflows are active **Then** an Activity icon (from lucide-react) appears in the collapsed sidebar with a badge dot indicating active workflows (AC: UX3)

9. **Given** the `useActivityCenter` hook is mounted **When** `activity:progress` IPC events arrive rapidly **Then** the hook debounces updates to prevent excessive re-renders **And** the UI updates at most once per second per activity (AC: NFR-WO1)

10. **Given** the `useActivityCenter` hook mounts **When** initial data is needed **Then** it fetches via `activity:list` IPC on mount **And** subscribes to `activity:progress` events for real-time updates **And** transforms snake_case backend data to camelCase frontend format (AC: AR2)

11. **Given** the Activity section renders **When** a screen reader user navigates to it **Then** the section has `aria-label="Background activity"` **And** progress updates are announced via `aria-live="polite"` region **And** all interactive elements (Cancel, Retry, View links) are keyboard accessible with visible focus indicators **And** stage indicators use both icon shape (filled/empty circle) AND color — not color alone (AC: NFR-WO2)

12. **Given** the application language is set to French **When** the Activity section renders **Then** all labels, status text, and time estimates use `activity.*` translation keys from `fr.json` (AC: i18n)

## Tasks / Subtasks

- [x] Task 1: Create useActivityCenter hook (AC: #9, #10)
  - [x] 1.1 Create `src/renderer/src/hooks/activity/useActivityCenter.ts`
  - [x] 1.2 Fetch initial state via `window.kg.activity.getActive()` and `getRecent()` on mount
  - [x] 1.3 Subscribe to `activity:progress` events via `window.kg.activity.onProgress()` with cleanup
  - [x] 1.4 Transform snake_case backend → camelCase frontend using local transformer functions
  - [x] 1.5 Debounce progress updates (max 1 render/sec per activity using timestamp tracking)
  - [x] 1.6 Expose: `activities`, `activeCount`, `recentActivities`, `cancelActivity(id)`, `isLoading`
  - [x] 1.7 Sort: active activities first, then recent by `completedAt` descending

- [x] Task 2: Create ActivityCard component (AC: #3, #4, #5, #6, #11)
  - [x] 2.1 Create `src/renderer/src/components/activity/ActivityCard.tsx`
  - [x] 2.2 Running state: spinner icon (Loader2 from lucide-react with `animate-spin`), title, StageIndicators, items counter, time estimate, Cancel button
  - [x] 2.3 Completed state: CheckCircle2 icon (green), title, completion time (format: "10:23 AM"), results summary
  - [x] 2.4 Failed state: XCircle icon (red), title, error message (truncated), Retry button
  - [x] 2.5 Cancelled state: MinusCircle icon (muted), title, "Cancelled" text
  - [x] 2.6 Artifact links for completed activities: "Created N suggestions → View" with navigation
  - [x] 2.7 Use `useTranslation()` for all user-facing strings with `activity.*` keys
  - [x] 2.8 Keyboard accessible: all buttons/links focusable, visible focus indicators (`focus-visible:ring-2`)
  - [x] 2.9 Use stable keys: `activity.id` (never array index)

- [x] Task 3: Create StageIndicators component (AC: #3, #11)
  - [x] 3.1 Create `src/renderer/src/components/activity/StageIndicators.tsx`
  - [x] 3.2 Render named stages as circles: filled (●) for completed, spinning for current, empty (○) for pending
  - [x] 3.3 Use both color AND shape — not color alone (filled vs empty circle shapes distinguishable without color)
  - [x] 3.4 Stages connected with → arrows
  - [x] 3.5 aria-label on each stage for screen readers (e.g., "Stage 1 of 3: Scanning, Completed")

- [x] Task 4: Create ActivitySection component (AC: #1, #2, #7)
  - [x] 4.1 Create `src/renderer/src/components/activity/ActivitySection.tsx`
  - [x] 4.2 Section header: "Activity" with blue badge count of active items
  - [x] 4.3 Render up to 3 ActivityCards (active first, then recent)
  - [x] 4.4 "View all activity" link when total > 3
  - [x] 4.5 Hidden entirely when no activities exist (return null)
  - [x] 4.6 Wrap in `<section aria-label>` with `aria-live="polite"` region

- [x] Task 5: Integrate into Expanded sidebar (AC: #1)
  - [x] 5.1 Modify `src/renderer/src/components/sidebar/Expanded.tsx`
  - [x] 5.2 Add `<ActivitySection />` between navigation items and footer
  - [x] 5.3 Use `useActivityCenter()` hook to get activity data
  - [x] 5.4 Uses flex layout with existing sidebar structure

- [x] Task 6: Integrate into Collapsed sidebar (AC: #8)
  - [x] 6.1 Modify `src/renderer/src/components/sidebar/Collapsed.tsx`
  - [x] 6.2 Add Activity icon (lucide-react `Activity` icon) in collapsed nav
  - [x] 6.3 Show badge dot (small blue circle) when `activeCount > 0`
  - [x] 6.4 Tooltip showing active workflow count on hover

- [x] Task 7: Add i18n translation keys (AC: #12)
  - [x] 7.1 Add `activity.*` keys to `src/renderer/src/i18n/locales/en.json`
  - [x] 7.2 Add `activity.*` keys to `src/renderer/src/i18n/locales/fr.json`
  - [x] 7.3 All required keys added: title, viewAll, cancel, retry, view, timeRemaining, itemsProgress, completed, failed, cancelled, running, stage, stageOf, activeWorkflows, createdSuggestions, createdContacts, importedContacts

- [x] Task 8: Add i18n keys to test setup (AC: #12)
  - [x] 8.1 Add all new `activity.*` translation keys to `tests/setup/i18n-setup.ts` in `resources.en.translation`
  - [x] 8.2 Add `window.kg.activity` mock to `tests/setup/vitest.setup.ts`

- [x] Task 9: Write component tests (AC: all)
  - [x] 9.1 Create `tests/unit/components/activity/ActivityCard.test.tsx` (17 tests)
  - [x] 9.2 Create `tests/unit/components/activity/ActivitySection.test.tsx` (12 tests)
  - [x] 9.3 Create `tests/unit/components/activity/StageIndicators.test.tsx` (7 tests)
  - [x] 9.4 Create `tests/unit/hooks/activity/useActivityCenter.test.ts` (11 tests)
  - [x] 9.5 Test all states: running, completed, failed, cancelled
  - [x] 9.6 Test empty state (hidden)
  - [x] 9.7 Test "View all" link visibility (>3 activities)
  - [x] 9.8 Test artifact link rendering and navigation
  - [x] 9.9 Test accessibility: aria-labels, keyboard navigation, focus-visible rings
  - [x] 9.10 Mock `window.kg.activity` API for hook tests

## Dev Notes

### Frontend Type Definitions

Create camelCase frontend types in the hook or a separate types file:

```typescript
// camelCase frontend types
export interface ActivityItem {
  id: string;
  workflowType: string;
  status: 'pending' | 'running' | 'completed' | 'failed' | 'cancelled';
  title: string;
  currentStage?: string;
  totalStages?: number;
  completedStages?: number;
  progressPercent: number;
  itemsTotal?: number;
  itemsProcessed?: number;
  startedAt: string;
  completedAt?: string;
  estimatedRemainingSeconds?: number;
  errorMessage?: string;
  retryCount?: number;
  context?: Record<string, unknown>;
}
```

### Transformer Pattern

Transform snake_case backend → camelCase frontend at the hook level:

```typescript
function transformActivity(raw: WorkflowActivity): ActivityItem {
  return {
    id: raw.id,
    workflowType: raw.workflow_type,
    status: raw.status,
    title: raw.title,
    currentStage: raw.current_stage,
    totalStages: raw.total_stages,
    completedStages: raw.completed_stages,
    progressPercent: raw.progress_percent,
    itemsTotal: raw.items_total,
    itemsProcessed: raw.items_processed,
    startedAt: raw.started_at,
    completedAt: raw.completed_at,
    estimatedRemainingSeconds: raw.estimated_remaining_seconds,
    errorMessage: raw.error_message,
    retryCount: raw.retry_count,
    context: raw.context,
  };
}
```

### Hook Pattern (mirrors useDataSourceScan)

```typescript
export function useActivityCenter() {
  const [activities, setActivities] = useState<ActivityItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    // Fetch initial state
    window.kg.activity.list().then((result) => {
      if (result.success) {
        const all = [...result.data.active, ...result.data.recent].map(
          transformActivity
        );
        setActivities(all);
      }
      setIsLoading(false);
    });

    // Subscribe to progress events
    const unsub = window.kg.activity.onProgress((event) => {
      // Debounced update logic
      setActivities((prev) => mergeActivityUpdate(prev, event));
    });

    return unsub;
  }, []);

  const activeCount = activities.filter(
    (a) => a.status === 'running' || a.status === 'pending'
  ).length;
  const recentActivities = activities.filter(
    (a) => a.status !== 'running' && a.status !== 'pending'
  );

  return {
    activities,
    activeCount,
    recentActivities,
    isLoading,
    cancelActivity,
  };
}
```

### Sidebar Integration

`Expanded.tsx` current structure (conceptual):

```
<div className="flex flex-col h-full">
  <Logo />
  <nav> ... navigation items ... </nav>
  <ActivitySection />      ← NEW: Add here
  <UserDropdown />         ← Existing: push to bottom with mt-auto
</div>
```

Use flexbox: nav items take available space, ActivitySection sits between, UserDropdown pinned to bottom with `mt-auto`.

### Component Design — Cowork-Inspired

**ActivityCard layout:**

```
┌─────────────────────────────────┐
│ 🔄 Gmail Scan                   │
│ ● Scanning → ○ Extract → ○ Sugg│
│ 342/1,500 · ~2m left   [Cancel]│
└─────────────────────────────────┘
```

**Completed:**

```
┌─────────────────────────────────┐
│ ✓ CSV Import          10:23 AM │
│ 47 contacts created   [View →] │
└─────────────────────────────────┘
```

**Failed:**

```
┌─────────────────────────────────┐
│ ✗ Dedup Scan           9:45 AM │
│ Timeout error          [Retry] │
└─────────────────────────────────┘
```

### Stage Indicator Mapping

Define stage names per workflow type:

```typescript
const WORKFLOW_STAGES: Record<string, string[]> = {
  gmail_scan: ['Scanning', 'Extract', 'Suggest'],
  data_source_scan: ['Initialize', 'Scan', 'Process'],
  bulk_import: ['Validate', 'Import', 'Link'],
  deduplication: ['Scan', 'Compare', 'Group'],
  embedding_generation: ['Queue', 'Process'],
  suggestion_pipeline: ['Classify', 'Score', 'Create'],
};
```

### Lucide React Icons

Use existing lucide-react (already installed):

- Running: `<Loader2 className="animate-spin" />`
- Completed: `<CheckCircle2 className="text-green-500" />`
- Failed: `<XCircle className="text-red-500" />`
- Cancelled: `<MinusCircle className="text-muted-foreground" />`
- Collapsed sidebar: `<Activity />` with badge dot

### i18n Keys Structure

```json
{
  "activity": {
    "title": "Activity",
    "viewAll": "View all activity",
    "cancel": "Cancel",
    "retry": "Retry",
    "view": "View",
    "timeRemaining": "~{{minutes}}m left",
    "itemsProgress": "{{processed}}/{{total}}",
    "completed": "Completed",
    "failed": "Failed",
    "cancelled": "Cancelled",
    "running": "Running",
    "interruptedByRestart": "Interrupted by application restart",
    "createdSuggestions": "Created {{count}} suggestions",
    "createdContacts": "Created {{count}} contacts",
    "importedContacts": "Imported {{count}} contacts"
  }
}
```

### Accessibility Requirements

- `<section aria-label={t('activity.title')}>` wrapper
- `<div aria-live="polite">` for progress announcements — only announce status changes, not every tick
- All buttons: `<Button aria-label={t('activity.cancel')}>` with visible focus ring
- Stage indicators: `<span aria-label="Stage 1 of 3: Scanning, completed" role="img">●</span>`
- Use semantic HTML: `<ul>` for activity list, `<li>` for each card
- Color + shape: filled circle (●) vs empty circle (○) distinguishable without color

### Project Structure Notes

- New components: `src/renderer/src/components/activity/` (new directory)
  - `ActivityCard.tsx`
  - `ActivitySection.tsx`
  - `StageIndicators.tsx`
- Hook: `src/renderer/src/hooks/activity/useActivityCenter.ts`
- Modified: `src/renderer/src/components/sidebar/Expanded.tsx`, `Collapsed.tsx`
- i18n: `src/renderer/src/i18n/locales/en.json`, `fr.json`
- Tests: `tests/unit/components/activity/`, `tests/unit/hooks/activity/`

### Testing Standards

- Use happy-dom environment (Vitest project config)
- Mock `window.kg.activity` API with vi.fn()
- Add all `activity.*` i18n keys to `tests/setup/vitest.setup.ts` resources
- Use `@testing-library/react` for component tests
- Test accessibility with `aria-*` attribute assertions
- Use `role="tab"`, `role="img"` queries for semantic elements
- Stable keys: always use `activity.id` as React key

### References

- [Source: src/renderer/src/components/sidebar/Expanded.tsx] — Sidebar navigation structure, integration point
- [Source: src/renderer/src/components/sidebar/Collapsed.tsx] — Collapsed sidebar icon pattern
- [Source: src/renderer/src/hooks/useDataSourceScan.ts] — IPC event subscription pattern with cleanup
- [Source: src/renderer/src/types/window.d.ts] — KGApi interface, add ActivityOperations
- [Source: src/main/preload.ts] — Activity API object added in Story 15.1
- [Source: src/renderer/src/i18n/locales/en.json] — i18n key structure
- [Source: tests/setup/vitest.setup.ts] — i18n test setup with resource keys
- [Source: _bmad-output/planning-artifacts/epics/epic-15-activity-center.md] — Story 15.2 acceptance criteria

## Dev Agent Record

### Agent Model Used

Claude Opus 4.6

### Debug Log References

- TypeScript TS2304: `ActivitySummary`/`ActivityProgressEvent` types module-scoped in window.d.ts → created local interfaces in hook
- ESLint complexity 24>15 in ActivityCard → extracted StatusIcon, RunningDetails, CompletedDetails, FailedDetails sub-components
- ESLint no-unused-vars `currentStage` → prefixed with `_currentStage`
- Test failures: missing `React` import in TSX test files → added `import React from 'react'`
- Test failures: i18n mock returns English text not keys → updated assertions to match rendered text

### Completion Notes List

- All 9 tasks complete with 76 tests across 6 files (25 ActivityCard + 12 ActivitySection + 7 StageIndicators + 14 useActivityCenter + 10 ActivityStepList + 8 ActivityCompletionSummary)
- Full test suite: 11,202 tests pass, 0 failures, 497 test files pass
- Pre-existing: 2 TypeScript errors in ActivityRegistryService.ts (Story 15.1 scope), lint errors only in .claude/worktrees/
- Hook uses debounce pattern with timestamp tracking (DEBOUNCE_MS=1000), terminal states flush immediately
- ActivityCard decomposed into sub-components for ESLint complexity compliance

### File List

**New Files:**

- `src/renderer/src/hooks/activity/useActivityCenter.ts` — Core hook: fetch, subscribe, debounce, transform
- `src/renderer/src/components/activity/ActivityCard.tsx` — Activity card with 4 status states
- `src/renderer/src/components/activity/StageIndicators.tsx` — Visual pipeline stages (●→○→○)
- `src/renderer/src/components/activity/ActivitySection.tsx` — Sidebar section with max 3 cards
- `tests/unit/hooks/activity/useActivityCenter.test.ts` — 11 hook tests
- `tests/unit/components/activity/ActivityCard.test.tsx` — 17 component tests
- `tests/unit/components/activity/ActivitySection.test.tsx` — 12 component tests
- `tests/unit/components/activity/StageIndicators.test.tsx` — 7 component tests

**Modified Files:**

- `src/renderer/src/components/sidebar/Expanded.tsx` — Added ActivitySection integration
- `src/renderer/src/components/sidebar/Collapsed.tsx` — Added Activity icon with badge dot
- `src/renderer/src/i18n/locales/en.json` — Added activity.\* translation keys
- `src/renderer/src/i18n/locales/fr.json` — Added activity.\* French translations
- `tests/setup/i18n-setup.ts` — Added activity.\* keys to test i18n resources
- `tests/setup/vitest.setup.ts` — Added window.kg.activity mock
