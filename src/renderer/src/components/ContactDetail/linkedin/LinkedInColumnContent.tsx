// SPDX-License-Identifier: EUPL-1.2
/**
 * LinkedInColumnContent — the body of the contact-detail LinkedIn column
 * (Story 87.5; the former LinkedIn tab of Stories 44.1-44.4 and P3c).
 *
 * Every state of the old tab: connect LinkedIn; search for and save the
 * profile URL; the profile view with "Check for updates"; "Enrich with AI".
 * The actual LinkedIn page renders inside an Electron `WebContentsView`
 * owned by the main process (`linkedinTabBrowserService`); the controller
 * attaches it over the profile area only while nothing can draw over it.
 *
 * "Check for updates" results replace the profile view in place (the view is
 * detached, not destroyed) and stay until Apply or Dismiss — they live in the
 * column, so switching the page's tabs keeps them. A polite live region
 * announces how many suggestions arrived; focus stays on "Check for updates"
 * (the review is the next Tab stop) and returns to it when the review ends.
 *
 * Privacy boundary: PersonalFLOW never sees the user's LinkedIn credentials.
 * The embedded view runs in a sandboxed, isolated `persist:linkedin-tab`
 * partition with no preload script — Chromium owns the cookies.
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Loader2, WifiOff } from 'lucide-react';
import { ConfirmationModal } from '../../../ui/ConfirmationModal';
import { useLinkedInTabController } from '../tabs/useLinkedInTabController';
import { LinkedInEnrichPanel } from '../tabs/LinkedInEnrichPanel';
import { useLinkedInEnrich } from '../tabs/useLinkedInEnrich';
import {
  ChromeBar,
  EmptyStateContent,
  OverwriteModalMessage,
} from './LinkedInColumnParts';
import {
  CheckUpdatesTrigger,
  LinkedInColumnReview,
} from './LinkedInColumnReview';
import { Button } from '../../../ui';
import {
  useLinkedInProfileStop,
  type LinkedInProfileStopApi,
} from './useLinkedInProfileStop';

export interface LinkedInColumnContentProps {
  /** ID of the contact whose profile is being viewed. */
  contactId: string;
  /** False while offline: the profile area shows the offline message. */
  isOnline: boolean;
  /**
   * The column shows the profile view (default true): false while the
   * network status is still loading and while the column animates closed.
   */
  isActive?: boolean;
  /** The contact's stored `linkedin_url` (Story 44.2). */
  contactLinkedInUrl?: string | null;
  /** Fires with the freshly-saved URL so the page updates its Contact. */
  onUrlSaved?: (url: string) => void;
  /** Fires after a diff apply (or no-changes dismiss); the page re-fetches. */
  onContactRefreshed?: () => void;
}

type Ctrl = ReturnType<typeof useLinkedInTabController>;

/** Focus a button on the next frame, once React has settled `disabled`. */
const focusSoon = (ref: React.RefObject<HTMLButtonElement | null>) =>
  globalThis.requestAnimationFrame(() => {
    const btn = ref.current;
    if (btn && !btn.disabled) btn.focus();
  });

/**
 * Story 44.2 AC10: return focus to the Save URL button after the
 * overwrite-confirm modal closes. Deferred a frame, skipped when disabled.
 */
const useFocusAfterClose = (
  isOpen: boolean,
  ref: React.RefObject<HTMLButtonElement | null>
) => {
  const wasOpenRef = useRef(false);
  useEffect(() => {
    const wasOpen = wasOpenRef.current;
    wasOpenRef.current = isOpen;
    if (!wasOpen || isOpen) return undefined;
    const raf = focusSoon(ref);
    return () => globalThis.cancelAnimationFrame(raf);
  }, [isOpen, ref]);
};

/**
 * The live-region text announcing a review that just appeared: the count of
 * suggestions, or the existing "up to date" text for an empty diff. Cleared
 * when a check starts, so a re-check with the same count is announced again.
 */
const useReviewAnnouncement = (ctrl: Ctrl): string => {
  const [announcement, setAnnouncement] = useState('');
  const { isReviewOpen, checkUpdatesState, checkUpdatesDiff, t } = ctrl;
  useEffect(() => {
    if (checkUpdatesState === 'preview') {
      setAnnouncement(
        checkUpdatesDiff.length === 0
          ? t('linkedinTab.checkUpdates.preview.upToDate')
          : t('linkedinTab.review.found', { count: checkUpdatesDiff.length })
      );
    } else if (checkUpdatesState === 'checking' || !isReviewOpen) {
      setAnnouncement('');
    }
  }, [checkUpdatesState, checkUpdatesDiff.length, isReviewOpen, t]);
  return announcement;
};

/**
 * Apply / Dismiss return focus to "Check for updates" — only once the review
 * really ended (not when an apply failed or had nothing selected).
 */
const useFocusWhenReviewEnds = (
  isReviewOpen: boolean,
  ref: React.RefObject<HTMLButtonElement | null>
): (() => void) => {
  const endRequestedRef = useRef(false);
  useEffect(() => {
    if (isReviewOpen || !endRequestedRef.current) return undefined;
    endRequestedRef.current = false;
    const raf = focusSoon(ref);
    return () => globalThis.cancelAnimationFrame(raf);
  }, [isReviewOpen, ref]);
  return useCallback(() => {
    endRequestedRef.current = true;
  }, []);
};

/**
 * An empty-diff preview records the "no changes" observation when it is
 * dismissed (Story 44.3 AC6). Closing the column or changing contact while it
 * is open ends it too, so it is dismissed on unmount.
 */
const useDismissEmptyPreviewOnUnmount = (ctrl: Ctrl): void => {
  const latestRef = useRef(ctrl);
  useEffect(() => {
    latestRef.current = ctrl;
  });
  useEffect(
    () => () => {
      const { checkUpdatesState, checkUpdatesDiff, handleDismissDiff } =
        latestRef.current;
      if (checkUpdatesState === 'preview' && checkUpdatesDiff.length === 0) {
        handleDismissDiff().catch(() => {});
      }
    },
    []
  );
};

/**
 * Story 87.12 — the "LinkedIn profile" Tab stop, immediately before the
 * native view's container: Enter, Space or click moves focus into the view.
 */
const ProfileStop: React.FC<{ stop: LinkedInProfileStopApi; t: Ctrl['t'] }> = ({
  stop,
  t,
}) => (
  <Button
    ref={stop.stopRef}
    type="button"
    variant="ghost"
    size="sm"
    className="mb-1 self-start focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
    onClick={stop.activate}
    data-testid="linkedin-profile-stop"
  >
    {t('linkedinTab.column.profileStop')}
  </Button>
);

const ProfileArea: React.FC<{
  ctrl: Ctrl;
  isOnline: boolean;
  profileStop: LinkedInProfileStopApi;
  onApply: () => void;
  onDismiss: () => void;
}> = ({ ctrl, isOnline, profileStop, onApply, onDismiss }) => {
  if (!isOnline) {
    return (
      <div
        className="flex flex-1 min-h-0 flex-col items-center justify-center gap-2 rounded-md border border-border bg-muted/30 px-4 py-6 text-center text-sm text-muted-foreground"
        data-testid="linkedin-column-offline"
      >
        <WifiOff className="h-5 w-5" aria-hidden="true" />
        <p>{ctrl.t('linkedinTab.column.offline')}</p>
      </div>
    );
  }
  if (ctrl.isReviewOpen) {
    return (
      <div className="flex-1 min-h-0 overflow-y-auto">
        <LinkedInColumnReview
          diff={ctrl.checkUpdatesDiff}
          selectedFields={ctrl.checkUpdatesSelectedFields}
          isApplying={ctrl.checkUpdatesState === 'applying'}
          onToggleField={ctrl.handleToggleDiffField}
          onApply={onApply}
          onDismiss={onDismiss}
          t={ctrl.t}
        />
      </div>
    );
  }
  return (
    <>
      {ctrl.state === 'connected' && (
        <ProfileStop stop={profileStop} t={ctrl.t} />
      )}
      <div
        ref={ctrl.containerRef}
        className="relative flex-1 min-h-0 rounded-md border border-border bg-muted/30"
        data-testid="linkedin-tab-webview-container"
      >
        {ctrl.state === 'empty' && (
          <EmptyStateContent
            isConnecting={ctrl.isConnecting}
            errorMessage={ctrl.errorMessage}
            onConnect={ctrl.handleConnect}
            t={ctrl.t}
          />
        )}
        {ctrl.state === 'connected' && ctrl.errorMessage && (
          <p
            className="absolute bottom-2 left-2 right-2 rounded bg-destructive/10 px-2 py-1 text-sm text-destructive"
            role="alert"
            data-testid="linkedin-tab-error"
          >
            {ctrl.errorMessage}
          </p>
        )}
      </div>
    </>
  );
};

/**
 * The post-loading surface: chrome bar, the "Check for updates" row, the
 * profile area (view, review or offline message) and "Enrich with AI".
 */
const ConnectedSurface: React.FC<{
  ctrl: Ctrl;
  contactId: string;
  isOnline: boolean;
  saveButtonRef: React.RefObject<HTMLButtonElement | null>;
  profileStop: LinkedInProfileStopApi;
}> = ({ ctrl, contactId, isOnline, saveButtonRef, profileStop }) => {
  const enrich = useLinkedInEnrich(contactId);
  const checkButtonRef = useRef<HTMLButtonElement | null>(null);
  const announcement = useReviewAnnouncement(ctrl);
  const requestFocusOnEnd = useFocusWhenReviewEnds(
    ctrl.isReviewOpen,
    checkButtonRef
  );
  const isConnected = ctrl.state === 'connected';
  const endReview = (action: () => Promise<void>) => {
    requestFocusOnEnd();
    action().catch(() => {});
  };
  return (
    <>
      {isConnected && ctrl.saveDisabledReason !== 'alreadySaved' && (
        <ChromeBar
          currentUrl={ctrl.currentUrl}
          saveDisabledReason={ctrl.saveDisabledReason}
          isSaving={ctrl.isSaving}
          isSearching={ctrl.isSearching}
          isSigningOut={ctrl.isSigningOut}
          isSearchInsteadVisible={ctrl.isSearchInsteadVisible}
          isOffline={!isOnline}
          saveButtonRef={saveButtonRef}
          onSaveUrl={ctrl.handleSaveUrl}
          onSearchInstead={() => {
            ctrl.handleSearchInstead().catch(() => {});
          }}
          onSignOut={() => {
            ctrl.handleSignOut().catch(() => {});
          }}
          t={ctrl.t}
        />
      )}
      {isConnected && (
        <CheckUpdatesTrigger
          ref={checkButtonRef}
          state={ctrl.checkUpdatesState}
          errorMessage={ctrl.checkUpdatesError}
          diagnostic={ctrl.checkUpdatesDiagnostic}
          currentUrl={ctrl.currentUrl}
          isOffline={!isOnline}
          onCheck={() => {
            ctrl.handleCheckUpdates().catch(() => {});
          }}
          t={ctrl.t}
        />
      )}
      <div
        className="sr-only"
        role="status"
        aria-live="polite"
        data-testid="linkedin-column-review-status"
      >
        {announcement}
      </div>
      <div className="flex flex-1 min-h-0 flex-col px-3 pb-3">
        <ProfileArea
          ctrl={ctrl}
          isOnline={isOnline}
          profileStop={profileStop}
          onApply={() => endReview(ctrl.handleApplyDiff)}
          onDismiss={() => endReview(ctrl.handleDismissDiff)}
        />
      </div>
      {isConnected && (
        <div className="max-h-[40%] shrink-0 overflow-y-auto border-t border-border">
          <LinkedInEnrichPanel enrich={enrich} t={ctrl.t} />
        </div>
      )}
    </>
  );
};

export const LinkedInColumnContent: React.FC<LinkedInColumnContentProps> = ({
  contactId,
  isOnline,
  isActive = true,
  contactLinkedInUrl,
  onUrlSaved,
  onContactRefreshed,
}) => {
  const ctrl = useLinkedInTabController({
    contactId,
    isActive: isOnline && isActive,
    contactLinkedInUrl,
    onUrlSaved,
    onContactRefreshed,
  });
  const saveButtonRef = useRef<HTMLButtonElement | null>(null);
  const profileStop = useLinkedInProfileStop(
    ctrl.isViewAttachable && ctrl.state === 'connected'
  );
  useFocusAfterClose(ctrl.showOverwriteModal, saveButtonRef);
  useDismissEmptyPreviewOnUnmount(ctrl);

  return (
    <div className="flex flex-1 min-h-0 flex-col" data-testid="linkedin-tab">
      <div className="sr-only" aria-live="polite" role="status">
        {ctrl.statusMessage}
      </div>

      {ctrl.state === 'loading' && (
        <div
          className="flex flex-1 items-center justify-center text-muted-foreground"
          data-testid="linkedin-tab-loading"
        >
          <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
        </div>
      )}

      {ctrl.state !== 'loading' && (
        <ConnectedSurface
          ctrl={ctrl}
          contactId={contactId}
          isOnline={isOnline}
          saveButtonRef={saveButtonRef}
          profileStop={profileStop}
        />
      )}

      <ConfirmationModal
        isOpen={ctrl.showOverwriteModal}
        onClose={ctrl.handleCancelOverwrite}
        onConfirm={() => void ctrl.handleConfirmOverwrite()}
        title={ctrl.t('linkedinTab.chrome.saveUrl.confirmOverwrite.title')}
        message={
          <OverwriteModalMessage
            existingUrl={contactLinkedInUrl ?? ''}
            newUrl={ctrl.currentUrl ?? ''}
            t={ctrl.t}
          />
        }
        confirmText={ctrl.t(
          'linkedinTab.chrome.saveUrl.confirmOverwrite.confirm'
        )}
        cancelText={ctrl.t('common.cancel')}
        variant="warning"
        isLoading={ctrl.isSaving}
      />
    </div>
  );
};
