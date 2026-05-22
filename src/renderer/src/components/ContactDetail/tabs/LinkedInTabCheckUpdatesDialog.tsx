// SPDX-License-Identifier: EUPL-1.2
/**
 * `CheckUpdatesDialog` — external trigger + shadcn `Dialog` wrapping
 * the existing `CheckUpdatesPanel`. Open state is lifted to
 * `LinkedInTab` so it can synthesize `effectiveIsActive` for the
 * controller — Electron's native `WebContentsView` renders ABOVE the
 * renderer's DOM, so we detach the webview while the modal is open.
 *
 * The trigger fires `handleCheckUpdates()` and opens the dialog in the
 * same tick, so the user sees the loading state inside the modal
 * rather than the panel's now-redundant inline idle button.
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

/**
 * Narrow slice of the controller this component actually reads. Using
 * `Pick` (vs. `ReturnType<typeof useLinkedInTabController>`) documents
 * the contract while staying in lockstep with the source of truth —
 * adding a field to the controller doesn't silently widen this prop.
 */
type CheckUpdatesDialogCtrl = Pick<
  ReturnType<typeof useLinkedInTabController>,
  | 't'
  | 'currentUrl'
  | 'checkUpdatesState'
  | 'checkUpdatesDiff'
  | 'checkUpdatesSelectedFields'
  | 'checkUpdatesError'
  | 'checkUpdatesDiagnostic'
  | 'handleCheckUpdates'
  | 'handleApplyDiff'
  | 'handleDismissDiff'
  | 'handleToggleDiffField'
>;

interface CheckUpdatesDialogProps {
  ctrl: CheckUpdatesDialogCtrl;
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
        className="flex justify-end px-3 py-2"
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
