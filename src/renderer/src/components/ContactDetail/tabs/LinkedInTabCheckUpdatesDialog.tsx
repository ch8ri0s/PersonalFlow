// SPDX-License-Identifier: EUPL-1.2
/**
 * `CheckUpdatesDialog` — extracted from `LinkedInTab.tsx` to keep that
 * file under the project's `max-lines` budget after Story 44.x moved
 * the check-updates flow into a modal.
 *
 * Renders the external "Check for updates" trigger button (visible
 * inline within the LinkedIn tab's connected surface) and the shadcn
 * `Dialog` that wraps the existing `CheckUpdatesPanel`. The trigger
 * both opens the dialog AND fires `handleCheckUpdates()` so the user
 * sees the loading state inside the modal rather than the panel's
 * (now-redundant) inline idle button.
 */
import React from 'react';
import { Loader2, RefreshCw } from 'lucide-react';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '../../../ui';
import { CheckUpdatesPanel } from './LinkedInTabCheckUpdatesPanel';
import type { useLinkedInTabController } from './useLinkedInTabController';

interface CheckUpdatesDialogProps {
  ctrl: ReturnType<typeof useLinkedInTabController>;
  /**
   * Controlled open state — lifted to `LinkedInTab` so the parent can
   * synthesize `effectiveIsActive` for the controller (Electron's
   * native `WebContentsView` renders ABOVE the renderer's DOM, so the
   * webview is detached while the modal is open).
   */
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export const CheckUpdatesDialog: React.FC<CheckUpdatesDialogProps> = ({
  ctrl,
  open: isOpen,
  onOpenChange: setOpen,
}) => {
  const isCheckLoading =
    ctrl.checkUpdatesState === 'checking' ||
    ctrl.checkUpdatesState === 'applying';

  return (
    <>
      <div
        className="flex items-center justify-end gap-2 px-3 py-2"
        data-testid="linkedin-tab-check-updates-trigger-row"
      >
        <Button
          size="sm"
          variant="outline"
          disabled={isCheckLoading}
          onClick={() => {
            ctrl.handleCheckUpdates().catch(() => {});
            setOpen(true);
          }}
          data-testid="linkedin-tab-check-updates-open"
        >
          {isCheckLoading ? (
            <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
          ) : (
            <RefreshCw className="mr-2 h-4 w-4" aria-hidden="true" />
          )}
          {ctrl.t('linkedinTab.checkUpdates.cta')}
        </Button>
      </div>
      <Dialog
        open={isOpen}
        onOpenChange={(open) => {
          setOpen(open);
          if (!open) {
            ctrl.handleDismissDiff().catch(() => {});
          }
        }}
      >
        <DialogContent
          className="max-w-2xl"
          data-testid="linkedin-tab-check-updates-dialog"
        >
          <DialogHeader>
            <DialogTitle>
              {ctrl.t('linkedinTab.checkUpdates.preview.title')}
            </DialogTitle>
            <DialogDescription className="sr-only">
              {ctrl.t('linkedinTab.checkUpdates.cta')}
            </DialogDescription>
          </DialogHeader>
          <CheckUpdatesPanel
            state={ctrl.checkUpdatesState}
            diff={ctrl.checkUpdatesDiff}
            selectedFields={ctrl.checkUpdatesSelectedFields}
            errorMessage={ctrl.checkUpdatesError}
            diagnostic={ctrl.checkUpdatesDiagnostic}
            currentUrl={ctrl.currentUrl}
            onCheck={() => {
              ctrl.handleCheckUpdates().catch(() => {});
            }}
            onToggleField={ctrl.handleToggleDiffField}
            onApply={() => {
              ctrl
                .handleApplyDiff()
                .catch(() => {})
                .finally(() => {
                  setOpen(false);
                });
            }}
            onDismiss={() => {
              ctrl.handleDismissDiff().catch(() => {});
              setOpen(false);
            }}
            t={ctrl.t}
          />
        </DialogContent>
      </Dialog>
    </>
  );
};
