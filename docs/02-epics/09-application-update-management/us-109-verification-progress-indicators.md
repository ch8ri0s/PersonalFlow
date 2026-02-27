# US-109: Verification Progress Indicators

Status: ready-for-dev

## Story

**As a** PersonalFLOW user downloading an application update,
**I want to** see clear, step-by-step progress indicators during the multi-step verification process,
**So that** I understand exactly what is happening, how long it will take, and can trust that each security check is completing successfully before installation.

## Acceptance Criteria

1. **Multi-step verification pipeline displayed**: A vertical stepper UI shows four discrete steps: Downloading, Calculating SHA512, Verifying Signature, Ready to Install. Each step has a label, icon, and status indicator.
2. **Step-by-step status transitions**: Each verification step transitions through states: `pending` (grey, not started), `inProgress` (blue, animated), `completed` (green, checkmark), `failed` (red, error icon). Only one step is `inProgress` at a time.
3. **Download progress with percentage**: The Downloading step shows a determinate progress bar with percentage (0-100%), bytes transferred, total size, and estimated time remaining calculated from transfer speed.
4. **Animated progress indicators**: Active steps display a smooth animated indicator (pulsing or spinning) using Framer Motion. Completed steps animate a checkmark entrance. Failed steps animate an error icon entrance.
5. **Estimated time remaining**: During download, display estimated time remaining (e.g., "~2 min remaining") calculated from rolling average transfer speed. During hash calculation, show indeterminate progress with "Verifying..." label.
6. **Cancel option during download**: A Cancel button is visible and enabled during the Downloading step. Clicking Cancel aborts the download, resets progress, and returns to the update-available state. Cancel is disabled once verification begins (post-download).
7. **Failure handling with details**: When any verification step fails, the pipeline halts, the failed step shows an error state with a brief error message, and an expandable "Technical Details" section shows the specific failure reason (e.g., hash mismatch values).
8. **IPC progress events from main process**: The main process emits granular IPC events (`update:download-progress`, `update:verification-step`) to the renderer for each verification phase transition, not just download percentage.
9. **All user-facing strings use i18n**: Every label, status text, error message, and tooltip uses translation keys via `useTranslation()` (namespace: `update`).
10. **Accessible progress indicators**: Progress bars have `role="progressbar"`, `aria-valuenow`, `aria-valuemin`, `aria-valuemax`. Step status changes are announced via `aria-live="polite"` region. Cancel button has `aria-label`. Focus management returns to a logical element after cancel.

## Tasks / Subtasks

- [ ] Task 1: Create `VerificationProgress` component with stepper UI (AC: #1, #2, #4)
  - [ ] 1.1: Define `VerificationStep` interface with `id`, `label`, `status`, `progress`, `error` fields
  - [ ] 1.2: Build vertical stepper layout with step icons, labels, and connector lines
  - [ ] 1.3: Implement status-based styling (pending/inProgress/completed/failed) with Tailwind classes
  - [ ] 1.4: Add Framer Motion `AnimatePresence` for step status transitions (checkmark entrance, error entrance, pulse on active)
- [ ] Task 2: Implement download progress tracking with ETA (AC: #3, #5)
  - [ ] 2.1: Create `useDownloadProgress` hook that listens to `update:download-progress` IPC events
  - [ ] 2.2: Calculate rolling average transfer speed and estimated time remaining
  - [ ] 2.3: Display bytes transferred, total size, percentage, and ETA in download step
  - [ ] 2.4: Format file sizes (`formatBytes`) and time durations (`formatDuration`) with i18n
- [ ] Task 3: Implement cancel functionality (AC: #6)
  - [ ] 3.1: Add Cancel button visible during download step only
  - [ ] 3.2: Wire Cancel to `version:cancelDownload` IPC channel (new handler)
  - [ ] 3.3: Handle cancel in main process: call `autoUpdater.cancel()` or abort download stream
  - [ ] 3.4: Reset all progress state on cancel and emit `update:download-cancelled` event
- [ ] Task 4: Add granular IPC verification events from main process (AC: #8)
  - [ ] 4.1: Emit `update:verification-step` event with `{ step: string, status: string, detail?: string }` payload after download completes
  - [ ] 4.2: Emit step transitions for SHA512 calculation start/complete/fail
  - [ ] 4.3: Emit step transitions for code signature verification start/complete/fail
  - [ ] 4.4: Emit final `update:verification-complete` or `update:verification-failed` with aggregate result
- [ ] Task 5: Implement failure display with expandable details (AC: #7)
  - [ ] 5.1: Show inline error message on failed step
  - [ ] 5.2: Add expandable `<details>` section with technical info (expected vs actual hash, error codes)
  - [ ] 5.3: Provide "Retry" and "Download Manually" action buttons on failure
- [ ] Task 6: Add i18n translation keys (AC: #9)
  - [ ] 6.1: Add all verification progress strings to `en.json` and `fr.json` under `update.verification` namespace
  - [ ] 6.2: Replace all hardcoded strings in component with `t('update.verification.*')` calls
- [ ] Task 7: Implement accessibility (AC: #10)
  - [ ] 7.1: Add `role="progressbar"` with `aria-valuenow`/`aria-valuemin`/`aria-valuemax` on progress bars
  - [ ] 7.2: Add `aria-live="polite"` region that announces step status changes
  - [ ] 7.3: Ensure Cancel button has descriptive `aria-label`
  - [ ] 7.4: Manage focus: return focus to logical element after cancel or completion
- [ ] Task 8: Write unit and integration tests (AC: all)
  - [ ] 8.1: Unit tests for `VerificationProgress` component rendering all states
  - [ ] 8.2: Unit tests for `useDownloadProgress` hook (ETA calculation, speed averaging)
  - [ ] 8.3: Unit tests for cancel flow and state reset
  - [ ] 8.4: Integration test for IPC event flow (mock main process events, verify UI updates)
  - [ ] 8.5: Accessibility tests with `jest-axe` for `toHaveNoViolations()`

## Dev Notes

### Technical Implementation

#### Verification Step Interface

```typescript
// src/renderer/src/components/UpdateVerification/types.ts
export type VerificationStepStatus = 'pending' | 'inProgress' | 'completed' | 'failed';

export interface VerificationStep {
  id: 'downloading' | 'sha512' | 'signature' | 'ready';
  label: string;           // i18n key resolved
  status: VerificationStepStatus;
  progress?: number;       // 0-100, only for downloading step
  error?: string;          // error message if failed
  detail?: {               // technical details for failure display
    expectedHash?: string;
    actualHash?: string;
    errorCode?: string;
  };
}

export interface DownloadProgressData {
  percent: number;
  bytesPerSecond: number;
  transferred: number;
  total: number;
}
```

#### Component Architecture

```
src/renderer/src/components/UpdateVerification/
  VerificationProgress.tsx        # Main stepper component
  VerificationStepItem.tsx        # Individual step row with icon, label, status
  DownloadProgressDetail.tsx      # Download-specific: progress bar, ETA, bytes
  VerificationFailureDetail.tsx   # Expandable failure details section
  useVerificationProgress.ts      # Hook: manages step state from IPC events
  useDownloadProgress.ts          # Hook: ETA calculation, speed averaging
  types.ts                        # Shared TypeScript interfaces
  index.ts                        # Barrel export
```

#### IPC Event Flow (Main Process)

The existing `updateHandlers.ts` at `src/electron/handlers/migrated/updateHandlers.ts` already emits `update-progress` and `update-status` events via `sendToAllWindows()`. Extend this pattern:

```typescript
// In updateHandlers.ts - extend the autoUpdater.on('update-downloaded') handler
// BEFORE hash verification:
sendToAllWindows('update:verification-step', { step: 'sha512', status: 'inProgress' });

// After hash verification succeeds:
sendToAllWindows('update:verification-step', { step: 'sha512', status: 'completed' });

// Then signature verification:
sendToAllWindows('update:verification-step', { step: 'signature', status: 'inProgress' });
// ... and so on
```

**IPC Channel Naming**: Follow existing pattern `version:*` for invoke channels (e.g., `version:cancelDownload`) and `update:*` prefix for push events to renderer (e.g., `update:verification-step`). The existing code uses `update-progress` and `update-status` -- migrate these to colon-separated format: `update:download-progress`, `update:verification-step`.

#### Cancel Download Implementation

`electron-updater` v6.6.2+ supports `autoUpdater.cancelUpdate()` (previously undocumented). In the main process:

```typescript
// New handler in updateHandlers.ts
factory.register({
  channel: 'version:cancelDownload',
  schema: undefined,
  rateLimit: { maxRequests: 5, windowMs: 60000 },
  handler: async () => {
    if (!isDownloading) {
      return { success: false, error: 'No download in progress' };
    }
    try {
      // electron-updater cancellation token approach
      autoUpdater.emit('error', new Error('Download cancelled by user'));
      isDownloading = false;
      downloadProgress = 0;
      sendToAllWindows('update:download-cancelled', {});
      return { success: true };
    } catch (error) {
      return { success: false, error: 'Failed to cancel download' };
    }
  },
});
```

**Note**: Check `electron-updater` v6.7.3 API for `CancellationToken` support. The `autoUpdater.downloadUpdate()` returns a `CancellationToken` in recent versions -- use this for clean cancellation instead of emitting a synthetic error.

#### Framer Motion Animations

The project already uses `framer-motion` v12.9.7 (confirmed in `package.json`). Use the following animation patterns:

```typescript
import { motion, AnimatePresence } from 'framer-motion';

// Step status transition
<AnimatePresence mode="wait">
  {step.status === 'completed' && (
    <motion.div
      key="check"
      initial={{ scale: 0, opacity: 0 }}
      animate={{ scale: 1, opacity: 1 }}
      transition={{ type: 'spring', stiffness: 300, damping: 20 }}
    >
      <CheckCircle className="h-5 w-5 text-green-600" />
    </motion.div>
  )}
  {step.status === 'inProgress' && (
    <motion.div
      key="spinner"
      animate={{ rotate: 360 }}
      transition={{ repeat: Infinity, duration: 1, ease: 'linear' }}
    >
      <Loader className="h-5 w-5 text-blue-primary" />
    </motion.div>
  )}
</AnimatePresence>

// Progress bar animation
<motion.div
  className="h-2 rounded-full bg-blue-500"
  initial={{ width: 0 }}
  animate={{ width: `${progress}%` }}
  transition={{ duration: 0.3, ease: 'easeOut' }}
/>
```

#### ETA Calculation Algorithm

```typescript
// useDownloadProgress.ts
const SPEED_SAMPLES = 10; // Rolling window for speed averaging

function calculateEta(transferred: number, total: number, speedSamples: number[]): number {
  if (speedSamples.length === 0) return Infinity;
  const avgSpeed = speedSamples.reduce((a, b) => a + b, 0) / speedSamples.length;
  if (avgSpeed <= 0) return Infinity;
  return (total - transferred) / avgSpeed; // seconds remaining
}
```

### Existing Patterns to Reuse

| Pattern | Source File | What to Reuse |
|---------|-----------|---------------|
| Step-by-step progress UI | `src/renderer/src/components/ContactEnhancement/EnhancementProgress.tsx` | Vertical stepper layout, `ProgressStep` sub-component, status-based styling pattern |
| Processing step cards | `src/renderer/src/components/AIAssistant/components/ProcessingStepCard.tsx` | Status icon mapping (`getStatusIcon`), progress bar color mapping (`getProgressBarColor`), card layout |
| Progress bar primitive | `src/renderer/src/ui/Progress.tsx` | Base `Progress` component with percentage calculation |
| IPC event listening | `src/renderer/src/components/UpdateNotification.tsx` | `window.kg.on()` pattern for update events, cleanup via return function |
| Update handler events | `src/electron/handlers/migrated/updateHandlers.ts` | `sendToAllWindows()` helper, `autoUpdater` event wiring, state management pattern |
| `data-testid` pattern | `UpdateNotification.tsx` | Dynamic test ID generation with base prefix |

**Do NOT reinvent**: The `EnhancementProgress` component and `ProcessingStepCard` already solve similar problems. Study their patterns and adapt -- do not build a stepper from scratch.

### Architecture Compliance

- **Backend naming**: `snake_case` -- IPC event payloads use `snake_case` for fields (e.g., `bytes_per_second`, `expected_hash`)
- **Frontend naming**: `camelCase` -- Component props, state, and hooks use `camelCase` (e.g., `bytesPerSecond`, `expectedHash`)
- **Transformer at IPC boundary**: Convert `snake_case` IPC payloads to `camelCase` in the `useVerificationProgress` hook, not in the component
- **Named exports only**: No default exports from any file
- **Radix + shadcn + Tailwind**: Use existing `Progress` primitive from `src/renderer/src/ui/Progress.tsx`; use Tailwind for all styling
- **ServiceResult pattern**: Main process handlers return `{ success: boolean, data?: T, error?: string }`
- **IPC channel format**: `{domain}:{action}` with colon separator (e.g., `version:cancelDownload`, not `version-cancelDownload`)
- **Zustand**: If verification progress state needs to be shared across components (e.g., between `UpdateNotification` and `UpdateModal`), use a `useUpdateStore` Zustand store at `src/stores/updateStore.ts`

### File Structure Requirements

```
# New files to create
src/renderer/src/components/UpdateVerification/
  VerificationProgress.tsx
  VerificationStepItem.tsx
  DownloadProgressDetail.tsx
  VerificationFailureDetail.tsx
  useVerificationProgress.ts
  useDownloadProgress.ts
  types.ts
  index.ts

# Files to modify
src/electron/handlers/migrated/updateHandlers.ts         # Add verification step events + cancel handler
src/renderer/src/components/UpdateNotification.tsx        # Integrate VerificationProgress component
src/locales/en.json                                       # Add update.verification.* keys
src/locales/fr.json                                       # Add update.verification.* keys
tests/setup/vitest.setup.ts                               # Add i18n keys if needed for test mocking
```

### Library & Framework Requirements

| Library | Version | Usage |
|---------|---------|-------|
| `framer-motion` | ^12.9.7 (installed) | Step status animations, progress bar transitions |
| `electron-updater` | 6.6.2+ (installed) | Download cancellation, progress events |
| `lucide-react` | (installed) | Icons: `CheckCircle`, `XCircle`, `Loader`, `Shield`, `Download`, `AlertTriangle` |
| `react-i18next` | (installed) | `useTranslation()` hook for all strings |
| `@axe-core/react` | (installed) | Accessibility validation in dev mode |
| `jest-axe` | (installed) | `toHaveNoViolations()` in tests |

**No new dependencies required.** All libraries are already installed.

### Testing Requirements

#### Unit Tests

```typescript
// tests/unit/components/UpdateVerification/VerificationProgress.test.tsx
describe('VerificationProgress', () => {
  it('renders all four verification steps', () => {});
  it('shows pending state for steps not yet reached', () => {});
  it('shows inProgress state with animation for active step', () => {});
  it('shows completed state with checkmark for finished steps', () => {});
  it('shows failed state with error icon and message', () => {});
  it('displays expandable technical details on failure', () => {});
  it('shows Cancel button only during download step', () => {});
  it('disables Cancel once verification begins', () => {});
});

describe('useDownloadProgress', () => {
  it('calculates ETA from rolling average speed', () => {});
  it('handles zero transfer speed gracefully', () => {});
  it('formats bytes correctly (KB, MB, GB)', () => {});
  it('formats time remaining correctly (seconds, minutes)', () => {});
  it('resets state on cancel', () => {});
});
```

#### Integration Tests

```typescript
// tests/integration/update-verification-flow.test.ts
describe('Update Verification Flow', () => {
  it('transitions through all steps on successful verification', () => {});
  it('halts pipeline and shows error on SHA512 failure', () => {});
  it('halts pipeline and shows error on signature failure', () => {});
  it('handles cancel during download', () => {});
  it('emits correct IPC events for each step transition', () => {});
});
```

#### Accessibility Tests

```typescript
describe('VerificationProgress Accessibility', () => {
  it('has no axe violations', async () => {
    const { container } = render(<VerificationProgress steps={mockSteps} />);
    const results = await axe(container);
    expect(results).toHaveNoViolations();
  });
  it('announces step changes via aria-live region', () => {});
  it('progress bars have correct ARIA attributes', () => {});
  it('Cancel button has descriptive aria-label', () => {});
});
```

**Test setup notes**:
- Use `happy-dom` project in Vitest config for renderer component tests
- Mock `window.kg.on()` for IPC event simulation
- Mock `framer-motion` to avoid animation issues in tests (or use `{ motion: { div: 'div' } }` stub)
- Add `update.verification.*` translation keys to `tests/setup/vitest.setup.ts` i18n mock resources

### Project Structure Notes

- Component location follows existing pattern: feature-specific components under `src/renderer/src/components/UpdateVerification/` (parallel to `ContactEnhancement/`, `AIAssistant/`)
- Hooks co-located with component (not in a separate `hooks/` folder) -- matches `EnhancementProgress` pattern
- Tests co-located or in `tests/unit/components/` directory -- match existing test organization
- No conflicts with existing `UpdateNotification.tsx` -- this component is embedded within or replaces the progress section of the existing notification

### References

- [Source: docs/02-epics/09-application-update-management/09-epic-overview.md#Theme 2] - US-109 story definition and context within Epic 9
- [Source: docs/02-epics/09-application-update-management/technical-implementation.md#Step 6] - UpdateModal UI implementation with progress and verification display
- [Source: docs/02-epics/09-application-update-management/security-verification.md#Verification Flow] - Multi-step verification sequence diagram
- [Source: docs/02-epics/09-application-update-management/us-104-sha512-verification.md#UI Verification Display] - `UpdateVerificationStatus` component with `VerificationStatusProps` interface
- [Source: src/renderer/src/components/ContactEnhancement/EnhancementProgress.tsx] - Existing step-by-step progress pattern to reuse
- [Source: src/renderer/src/components/AIAssistant/components/ProcessingStepCard.tsx] - Existing processing step card with status icons
- [Source: src/renderer/src/components/UpdateNotification.tsx] - Existing update notification with download progress
- [Source: src/electron/handlers/migrated/updateHandlers.ts] - Existing IPC update handlers with `sendToAllWindows` pattern
- [Source: src/renderer/src/ui/Progress.tsx] - Existing Progress bar primitive component
- [Source: _bmad-output/planning-artifacts/architecture.md#Implementation Patterns] - Naming conventions, IPC patterns, export conventions

## Security Requirements

- HTTPS only for all download and verification API calls
- Never skip verification steps even if user requests fast-track
- Failed verification blocks installation unconditionally
- Log all verification step transitions and failures for audit trail
- Clear memory after hash calculation (no sensitive data in component state beyond display)
- Cancel during download cleans up partial files (no corrupted artifacts left on disk)

## Privacy Considerations

- No telemetry or analytics sent during verification process
- Download progress data stays local (never transmitted)
- Verification failure details shown only to local user
- No user data included in any IPC event payloads

## Definition of Done

- [ ] `VerificationProgress` component renders all four steps with correct status transitions
- [ ] Download progress shows percentage, bytes, speed, and ETA
- [ ] Framer Motion animations for step transitions are smooth and performant
- [ ] Cancel button works during download and properly resets state
- [ ] Failure state shows error message with expandable technical details
- [ ] Main process emits granular `update:verification-step` IPC events
- [ ] All user-facing strings use i18n translation keys
- [ ] Accessibility: `role="progressbar"`, `aria-live`, `aria-label` all present and correct
- [ ] All unit tests passing
- [ ] Accessibility tests passing (`toHaveNoViolations()`)
- [ ] Integration tests for full verification flow passing
- [ ] TypeScript compiles with zero errors (`npm run typecheck`)
- [ ] ESLint passes with `--max-warnings=0` (`npm run lint`)
- [ ] Performance: UI renders at 60fps during progress animations

## Priority

**P1** - High (Theme 2: Update Notification & Display)

## Estimated Effort

**5 Story Points**

## Dependencies

- US-104: SHA512 Verification Implementation (provides the hash verification logic this story visualizes)
- US-105: Code Signature Verification (provides the signature verification logic this story visualizes)
- US-106: Update Available Modal (provides the modal container where verification progress is displayed)
- US-110: Secure Download with Integrity Checks (provides the download flow this story tracks)
- `electron-updater` v6.6.2+ (installed) for download progress events
- `framer-motion` v12.9.7 (installed) for animations

## Related User Stories

- US-104: SHA512 Verification Implementation -- verification logic displayed by this story
- US-105: Code Signature Verification -- verification logic displayed by this story
- US-106: Update Available Modal -- parent UI container for verification progress
- US-107: Release Notes Display -- co-located within update modal
- US-110: Secure Download with Integrity Checks -- download flow tracked by this story

## Dev Agent Record

### Agent Model Used

Claude Opus 4.6

### Debug Log References

### Completion Notes List

### File List

---

**Status**: Ready for Development
**Assignee**: TBD
**Sprint**: Sprint 2
**Last Updated**: 2026-02-26
