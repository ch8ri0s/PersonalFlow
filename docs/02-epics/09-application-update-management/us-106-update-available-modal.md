# US-106: Update Available Modal with Verification Status

Status: ready-for-dev

## User Story

**As a** PersonalFLOW user
**I want to** see a detailed modal dialog when an update is available that shows the new version, verification status, release date, and file size
**So that** I can make an informed decision about downloading and installing the update with confidence in its authenticity

## Acceptance Criteria

- [ ] Modal opens when an update is detected (triggered by `update-available` IPC event or manual check)
- [ ] Displays the new version number prominently
- [ ] Shows release date in localized format
- [ ] Shows file size in human-readable units (MB)
- [ ] Displays SHA512 verification status badge (verified/unverified/pending)
- [ ] Displays code signing verification status badge (signed/unsigned/pending)
- [ ] Verification badges use color-coded indicators (green for valid, yellow for pending, red for failed)
- [ ] "Download & Install" primary action button triggers the download flow
- [ ] "Later" secondary action button dismisses the modal without action
- [ ] Link to release notes opens GitHub release page in external browser
- [ ] Modal uses shadcn/ui Dialog component with proper DialogDescription for accessibility
- [ ] All user-facing strings use i18n translation keys via `useTranslation()`
- [ ] Modal is keyboard-navigable (Tab between buttons, Escape to close)
- [ ] Focus is trapped within the modal while open
- [ ] Download progress is shown inline when download is in progress (delegates to US-109)
- [ ] Failed verification blocks the "Download & Install" button with a warning message
- [ ] Modal gracefully handles missing optional fields (releaseNotes, fileSize)

## Technical Implementation

### Component Interface (UpdateAvailableModal.tsx)

```typescript
// src/renderer/src/components/UpdateAvailableModal.tsx

interface UpdateInfo {
  version: string;
  releaseDate: string;
  releaseNotes?: string;
  fileSize?: number;
  downloadUrl?: string;
}

interface VerificationStatus {
  sha512Valid: boolean | null;   // null = pending/unknown
  signatureValid: boolean | null; // null = pending/unknown
  checksumUrl?: string;
}

interface UpdateAvailableModalProps {
  open: boolean;
  onClose: () => void;
  updateInfo: UpdateInfo;
  verificationStatus: VerificationStatus;
  onDownload: () => void;
  isDownloading?: boolean;
  downloadProgress?: number;
}
```

### Frontend Component (UpdateAvailableModal.tsx)

```typescript
import React from 'react';
import { useTranslation } from 'react-i18next';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Button,
  Badge,
} from './ui';
import {
  Shield,
  CheckCircle,
  XCircle,
  AlertTriangle,
  Download,
  ExternalLink,
  Clock,
  HardDrive,
} from 'lucide-react';

export const UpdateAvailableModal: React.FC<UpdateAvailableModalProps> = ({
  open,
  onClose,
  updateInfo,
  verificationStatus,
  onDownload,
  isDownloading = false,
  downloadProgress = 0,
}) => {
  const { t } = useTranslation();

  const allVerified =
    verificationStatus.sha512Valid === true &&
    verificationStatus.signatureValid === true;

  const anyFailed =
    verificationStatus.sha512Valid === false ||
    verificationStatus.signatureValid === false;

  const handleViewReleaseNotes = async () => {
    const url = `https://github.com/ch8ri0s/PersonalFlow/releases/tag/v${updateInfo.version}`;
    try {
      await window.kg.version.openReleases();
    } catch {
      window.kg.system('openExternal', url);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(isOpen) => !isOpen && onClose()}>
      <DialogContent
        className="sm:max-w-md"
        data-testid="update-available-modal"
      >
        <DialogHeader>
          <DialogTitle data-testid="update-available-modal-title">
            {t('update.availableTitle')}
          </DialogTitle>
          <DialogDescription className="sr-only">
            {t('update.availableDescription', {
              version: updateInfo.version,
            })}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {/* Version Information */}
          <div
            className="p-3 bg-blue-50 dark:bg-blue-950 rounded-lg"
            data-testid="update-available-modal-version-info"
          >
            <div className="text-sm text-gray-600 dark:text-gray-400">
              {t('update.newVersion')}
            </div>
            <div className="text-lg font-semibold text-gray-900 dark:text-white">
              v{updateInfo.version}
            </div>
            <div className="flex gap-4 mt-2 text-xs text-gray-500 dark:text-gray-400">
              {updateInfo.releaseDate && (
                <span className="flex items-center gap-1">
                  <Clock className="h-3 w-3" aria-hidden="true" />
                  {new Date(updateInfo.releaseDate).toLocaleDateString()}
                </span>
              )}
              {updateInfo.fileSize && (
                <span className="flex items-center gap-1">
                  <HardDrive className="h-3 w-3" aria-hidden="true" />
                  {formatFileSize(updateInfo.fileSize)}
                </span>
              )}
            </div>
          </div>

          {/* Security Verification Status */}
          <div
            className="border rounded-lg p-3 dark:border-gray-700"
            data-testid="update-available-modal-verification"
          >
            <h3 className="font-medium mb-2 flex items-center gap-2 text-sm">
              <Shield className="h-4 w-4" aria-hidden="true" />
              {t('update.securityVerification')}
            </h3>

            <div className="space-y-2 text-sm">
              {/* SHA512 Status */}
              <VerificationBadge
                label={t('update.sha512Verified')}
                labelPending={t('update.sha512Pending')}
                labelFailed={t('update.sha512Failed')}
                status={verificationStatus.sha512Valid}
                dataTestId="update-verification-sha512"
              />

              {/* Code Signing Status */}
              <VerificationBadge
                label={t('update.signatureVerified')}
                labelPending={t('update.signaturePending')}
                labelFailed={t('update.signatureFailed')}
                status={verificationStatus.signatureValid}
                dataTestId="update-verification-signature"
              />
            </div>
          </div>

          {/* Verification Warning */}
          {anyFailed && (
            <div
              className="flex items-start gap-2 p-3 bg-red-50 dark:bg-red-950 border border-red-200 dark:border-red-800 rounded-lg text-sm text-red-700 dark:text-red-300"
              role="alert"
              data-testid="update-verification-warning"
            >
              <AlertTriangle
                className="h-4 w-4 mt-0.5 flex-shrink-0"
                aria-hidden="true"
              />
              <span>{t('update.verificationFailedWarning')}</span>
            </div>
          )}

          {/* Download Progress (inline, delegates to US-109 for detailed indicators) */}
          {isDownloading && (
            <div className="space-y-2" data-testid="update-download-progress">
              <div className="flex items-center justify-between text-xs text-gray-500">
                <span>{t('update.downloading')}</span>
                <span>{Math.round(downloadProgress)}%</span>
              </div>
              <div className="w-full bg-gray-200 dark:bg-gray-700 rounded-full h-2">
                <div
                  className="bg-blue-500 h-2 rounded-full transition-all duration-300"
                  style={{ width: `${downloadProgress}%` }}
                />
              </div>
            </div>
          )}

          {/* Release Notes Link */}
          <button
            onClick={handleViewReleaseNotes}
            className="flex items-center gap-1 text-xs text-blue-600 dark:text-blue-400 hover:underline"
            data-testid="update-release-notes-link"
          >
            <ExternalLink className="h-3 w-3" aria-hidden="true" />
            {t('update.viewReleaseNotes')}
          </button>
        </div>

        <DialogFooter className="flex gap-2 sm:gap-2">
          <Button
            variant="outline"
            onClick={onClose}
            data-testid="update-later-button"
          >
            {t('update.later')}
          </Button>
          <Button
            onClick={onDownload}
            disabled={anyFailed || isDownloading}
            className="flex items-center gap-2"
            data-testid="update-download-button"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            {isDownloading
              ? t('update.downloadingAction')
              : t('update.downloadAndInstall')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
```

### Helper Components

```typescript
// VerificationBadge sub-component (same file or extracted)
interface VerificationBadgeProps {
  label: string;
  labelPending: string;
  labelFailed: string;
  status: boolean | null;
  dataTestId: string;
}

const VerificationBadge: React.FC<VerificationBadgeProps> = ({
  label,
  labelPending,
  labelFailed,
  status,
  dataTestId,
}) => {
  if (status === true) {
    return (
      <div className="flex items-center gap-2" data-testid={dataTestId}>
        <CheckCircle className="h-4 w-4 text-green-500" aria-hidden="true" />
        <span className="text-green-700 dark:text-green-400">{label}</span>
      </div>
    );
  }
  if (status === false) {
    return (
      <div className="flex items-center gap-2" data-testid={dataTestId}>
        <XCircle className="h-4 w-4 text-red-500" aria-hidden="true" />
        <span className="text-red-700 dark:text-red-400">{labelFailed}</span>
      </div>
    );
  }
  return (
    <div className="flex items-center gap-2" data-testid={dataTestId}>
      <div
        className="h-4 w-4 border-2 border-gray-300 dark:border-gray-600 rounded-full"
        aria-hidden="true"
      />
      <span className="text-gray-500 dark:text-gray-400">{labelPending}</span>
    </div>
  );
};

// Utility function
function formatFileSize(bytes: number): string {
  if (bytes >= 1024 * 1024 * 1024) {
    return `${(bytes / (1024 * 1024 * 1024)).toFixed(1)} GB`;
  }
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  if (bytes >= 1024) {
    return `${(bytes / 1024).toFixed(0)} KB`;
  }
  return `${bytes} B`;
}
```

### IPC Integration

The modal receives data from the existing `update-available` IPC event via `window.kg.on()`:

```typescript
// In parent component or hook (e.g., useUpdateNotification.ts enhancement)
// Existing events used:
//   window.kg.on('update-available', callback)   - triggers modal open
//   window.kg.on('download-progress', callback)  - updates progress bar
//   window.kg.on('update-downloaded', callback)   - marks download complete

// Existing actions used:
//   window.kg.version.download()       - initiates download
//   window.kg.version.install()        - installs and restarts
//   window.kg.version.openReleases()   - opens GitHub releases page
//   window.kg.system('openExternal', url) - fallback for external URLs
```

**Note**: The `UpdateInfo` from the IPC event currently provides `version`, `releaseNotes`, and `releaseDate`. The `fileSize` and `verificationStatus` fields require enhancement of the backend `UpdateService` (see US-104, US-105) to include `sha512` and `size` from `latest.yml` parsing, and signature verification results.

### Relationship to Existing Components

This modal **complements** the existing `UpdateNotification.tsx` banner component:

- `UpdateNotification.tsx` -- Lightweight toast/banner notification (already exists at `src/renderer/src/components/UpdateNotification.tsx`)
- `UpdateAvailableModal.tsx` -- Full modal dialog with verification details (this story)

The banner can include a "View Details" button that opens this modal, or the modal can be triggered directly from the About dialog's "Check for Updates" flow (US-101).

## Tasks / Subtasks

- [ ] Task 1: Create UpdateAvailableModal component (AC: #1-7, #11, #17)
  - [ ] 1.1 Create `src/renderer/src/components/UpdateAvailableModal.tsx`
  - [ ] 1.2 Implement VerificationBadge sub-component with three states (verified/failed/pending)
  - [ ] 1.3 Implement formatFileSize utility function
  - [ ] 1.4 Wire up shadcn/ui Dialog with DialogDescription (accessibility)
  - [ ] 1.5 Add dark mode support classes
- [ ] Task 2: Add i18n translation keys (AC: #12)
  - [ ] 2.1 Add keys to `src/renderer/src/i18n/locales/en.json` under `update.*` namespace
  - [ ] 2.2 Add keys to `src/renderer/src/i18n/locales/fr.json` under `update.*` namespace
- [ ] Task 3: Integrate with useUpdateNotification hook (AC: #1, #8, #9, #15)
  - [ ] 3.1 Extend `useUpdateNotification.ts` to expose verification status from IPC events
  - [ ] 3.2 Add modal open/close state management to the hook
  - [ ] 3.3 Wire onDownload to existing `window.kg.version.download()`
- [ ] Task 4: Implement keyboard navigation and accessibility (AC: #13, #14)
  - [ ] 4.1 Verify Tab order: Later button, Download & Install button, Release Notes link
  - [ ] 4.2 Verify Escape key closes modal (shadcn/ui Dialog provides this)
  - [ ] 4.3 Add `aria-label` to icon-only elements
  - [ ] 4.4 Add `role="alert"` to verification warning
- [ ] Task 5: Handle verification failure state (AC: #16)
  - [ ] 5.1 Disable "Download & Install" button when any verification fails
  - [ ] 5.2 Display prominent warning banner within modal
- [ ] Task 6: Write unit tests (AC: all)
  - [ ] 6.1 Test modal renders with all fields populated
  - [ ] 6.2 Test modal renders with optional fields missing
  - [ ] 6.3 Test verification badge states (verified/failed/pending)
  - [ ] 6.4 Test Download & Install button disabled on verification failure
  - [ ] 6.5 Test Later button calls onClose
  - [ ] 6.6 Test release notes link opens external URL
  - [ ] 6.7 Test download progress display
  - [ ] 6.8 Test keyboard navigation (Escape closes)
  - [ ] 6.9 Test accessibility: DialogDescription present, aria-labels set
  - [ ] 6.10 Test i18n: all strings use translation keys

## Dev Notes

### Architecture Patterns and Constraints

- **Frontend naming**: All props, state, and variables use `camelCase` (CLAUDE.md mandate)
- **Backend naming**: IPC event payloads from main process use `snake_case`; transformer layer converts (though current `update-available` event payload uses camelCase already -- maintain consistency)
- **Component location**: `src/renderer/src/components/UpdateAvailableModal.tsx` (alongside existing `UpdateNotification.tsx`)
- **Test location**: `tests/unit/components/UpdateAvailableModal.test.tsx`
- **UI framework**: shadcn/ui components imported from `./ui` barrel export
- **Icons**: lucide-react (already used throughout codebase)
- **State management**: No Redux/Zustand needed; local state + existing `useUpdateNotification` hook

### Existing Code to Reuse (DO NOT Reinvent)

- **`useUpdateNotification.ts`** (`src/renderer/src/hooks/app/useUpdateNotification.ts`): Already manages `updateInfo`, `isDownloading`, `downloadProgress`, `handleDownload`, `handleInstall`, `handleDismiss`. Extend this hook rather than creating a new one.
- **`UpdateNotification.tsx`** (`src/renderer/src/components/UpdateNotification.tsx`): Reference for IPC event patterns (`window.kg.on`, `window.kg.version.*`). Do not duplicate its event listener setup.
- **`AddNoteDialog.tsx`** (`src/renderer/src/components/CompanyDetail/AddNoteDialog.tsx`): Reference for shadcn/ui Dialog + DialogDescription accessibility pattern.
- **IPC types** (`src/types/ipc.ts`): Already declares `update-available`, `update-downloaded`, `download-progress` event types.
- **`formatSpeed`** in `useUpdateNotification.ts`: Reuse for download speed display if needed.

### Testing Standards

- **Framework**: Vitest + @testing-library/react + userEvent
- **Mock pattern**: Mock `window.kg` with event listener registration (see existing `UpdateNotification.test.tsx` for exact pattern)
- **i18n testing**: Mock returns key as value; add explicit translations in `vitest.setup.ts` if needed
- **Accessibility testing**: Query by role, check aria attributes, verify DialogDescription presence

### Project Structure Notes

- Component at `src/renderer/src/components/UpdateAvailableModal.tsx` -- consistent with sibling `UpdateNotification.tsx`
- Test at `tests/unit/components/UpdateAvailableModal.test.tsx` -- consistent with sibling `UpdateNotification.test.tsx`
- i18n keys added to existing `en.json`/`fr.json` -- no new locale files

### References

- [Source: docs/02-epics/09-application-update-management/09-epic-overview.md#Theme 2: Update Notification & Display]
- [Source: docs/02-epics/09-application-update-management/technical-implementation.md#Step 6: Update UI Components]
- [Source: docs/02-epics/09-application-update-management/security-verification.md#Verification Layers]
- [Source: docs/02-epics/09-application-update-management/us-101-manual-version-check.md#Verification Display]
- [Source: docs/02-epics/09-application-update-management/us-104-sha512-verification.md#UI Verification Display]
- [Source: src/renderer/src/components/UpdateNotification.tsx -- existing banner component]
- [Source: src/renderer/src/hooks/app/useUpdateNotification.ts -- existing hook to extend]
- [Source: src/renderer/src/components/CompanyDetail/AddNoteDialog.tsx -- DialogDescription accessibility pattern]
- [Source: tests/unit/components/UpdateNotification.test.tsx -- test mock patterns for window.kg]
- [Source: CLAUDE.md#Accessibility Checklist -- DialogDescription mandate]
- [Source: CLAUDE.md#Naming Conventions -- camelCase frontend rule]

## Accessibility Requirements

- **DialogDescription**: Required (CLAUDE.md mandate). Use `className="sr-only"` if description is not visually needed, but it MUST be present for screen readers.
- **Keyboard Navigation**: Tab cycles through interactive elements (Later, Download & Install, Release Notes link). Escape closes modal. shadcn/ui Dialog provides focus trap by default.
- **ARIA Labels**: Icon-only decorative elements use `aria-hidden="true"`. The verification warning section uses `role="alert"` for screen reader announcement.
- **Color Independence**: Verification status uses both color AND icon shape (CheckCircle, XCircle, circle outline) so color is never the sole indicator.
- **Focus Management**: Focus moves to modal on open, returns to trigger element on close (shadcn/ui Dialog handles this).

## i18n Requirements

All user-facing strings MUST use `useTranslation()`. Required translation keys:

| Key | English Value |
|-----|---------------|
| `update.availableTitle` | Update Available |
| `update.availableDescription` | A new version ({{version}}) of PersonalFLOW is available for download |
| `update.newVersion` | New Version |
| `update.securityVerification` | Security Verification |
| `update.sha512Verified` | SHA512 checksum verified |
| `update.sha512Pending` | SHA512 verification pending |
| `update.sha512Failed` | SHA512 verification failed |
| `update.signatureVerified` | Code signature verified |
| `update.signaturePending` | Code signature pending |
| `update.signatureFailed` | Code signature verification failed |
| `update.verificationFailedWarning` | Verification failed. This update may have been tampered with. Do not install. |
| `update.downloading` | Downloading... |
| `update.downloadAndInstall` | Download & Install |
| `update.downloadingAction` | Downloading... |
| `update.later` | Later |
| `update.viewReleaseNotes` | View release notes and checksums |

## Security Requirements

- HTTPS only for all external links and API calls
- Failed verification MUST block the download/install action (button disabled, warning shown)
- No user data sent in any update-related request
- Verification status must originate from the main process (trusted context), not renderer
- The modal itself does not perform verification -- it only displays status received via IPC from the backend `UpdateService`

## Privacy Considerations

- No telemetry or usage tracking from the modal
- No automatic actions without explicit user consent (user must click "Download & Install")
- Dismissing with "Later" does not trigger any network requests
- Release notes link opens in external browser (no in-app webview that could track)

## Testing Requirements

### 1. Unit Tests (`tests/unit/components/UpdateAvailableModal.test.tsx`)

- Renders modal when `open={true}` with all update info fields
- Does not render when `open={false}`
- Displays version number, release date, file size correctly
- Shows verification badges in all three states: verified (green check), failed (red X), pending (gray circle)
- Disables "Download & Install" when any verification fails
- Shows verification warning banner when verification fails
- Calls `onDownload` when "Download & Install" clicked
- Calls `onClose` when "Later" clicked
- Calls `onClose` when Escape pressed
- Opens external URL for release notes link
- Displays download progress bar when `isDownloading={true}`
- Handles missing optional fields (no fileSize, no releaseNotes) gracefully
- Renders all strings via i18n translation keys
- DialogDescription is present in the DOM (accessibility)
- All decorative icons have `aria-hidden="true"`

### 2. Integration Tests

- Modal integrates with `useUpdateNotification` hook state
- IPC event `update-available` triggers modal open with correct data
- Download flow: click Download -> progress shown -> completion

### 3. Accessibility Tests

- Verify DialogDescription element exists
- Verify focus trap: Tab does not escape modal
- Verify Escape key closes modal
- Verify `role="alert"` on verification warning
- Verify all interactive elements are keyboard-reachable

## Definition of Done

- [ ] `UpdateAvailableModal.tsx` component implemented with all props
- [ ] `VerificationBadge` sub-component handles three states
- [ ] `formatFileSize` utility function implemented
- [ ] shadcn/ui Dialog with DialogDescription for accessibility
- [ ] Dark mode support via Tailwind dark: classes
- [ ] i18n translation keys added to en.json and fr.json
- [ ] Integration with existing `useUpdateNotification` hook
- [ ] All unit tests passing (14+ test cases)
- [ ] Accessibility audit passing (DialogDescription, focus trap, keyboard nav, ARIA)
- [ ] TypeScript compiles with no errors (`npm run typecheck`)
- [ ] ESLint passes with `--max-warnings=0` (`npm run lint`)
- [ ] Code reviewed

## Priority

**P1** - High (Theme 2 core feature, required before US-107 release notes and US-109 progress indicators)

## Estimated Effort

**3 Story Points**

## Dependencies

- **US-101**: Manual version check (provides the trigger flow for opening this modal)
- **US-104**: SHA512 verification implementation (provides `sha512Valid` in verification status)
- **US-105**: Code signature verification (provides `signatureValid` in verification status)
- electron-updater v6.6.2 (already installed)
- shadcn/ui Dialog component (already available in project)

## Related User Stories

- **US-101**: Manual version check from About dialog (triggers update check that opens this modal)
- **US-104**: SHA512 verification implementation (feeds verification status to this modal)
- **US-105**: Code signature verification (feeds verification status to this modal)
- **US-107**: Release notes display with changelog (extends this modal's release notes link)
- **US-109**: Verification progress indicators (enhances the download progress section)

---

**Status**: Ready for Development
**Assignee**: TBD
**Sprint**: Sprint 2
**Last Updated**: 2026-02-26

## Dev Agent Record

### Agent Model Used

Claude Opus 4.6

### Debug Log References

### Completion Notes List

Ultimate context engine analysis completed -- comprehensive developer guide created with full codebase artifact analysis, existing component reuse mapping, accessibility mandates, and test pattern references.

### File List

- `src/renderer/src/components/UpdateAvailableModal.tsx` (new)
- `src/renderer/src/hooks/app/useUpdateNotification.ts` (modify -- add verification status, modal state)
- `src/renderer/src/i18n/locales/en.json` (modify -- add `update.*` keys)
- `src/renderer/src/i18n/locales/fr.json` (modify -- add `update.*` keys)
- `tests/unit/components/UpdateAvailableModal.test.tsx` (new)
