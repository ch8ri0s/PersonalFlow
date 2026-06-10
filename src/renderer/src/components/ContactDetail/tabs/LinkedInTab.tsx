// SPDX-License-Identifier: EUPL-1.2
/**
 * LinkedInTab Component (Story 44.1, extended by Story 44.2)
 *
 * Hosts an in-app LinkedIn profile surface inside the contact detail view.
 * The actual LinkedIn page renders inside an Electron `WebContentsView`
 * owned by the main process (see `linkedinTabBrowserService`); the renderer
 * is responsible for:
 *
 *  - showing the connect / connected UI states
 *  - feeding the main process the bounds of the embedded view
 *  - reacting to the sign-in detection push event
 *  - rendering the chrome above the embedded view (URL indicator,
 *    Save URL, Search instead, Sign out) — Story 44.2
 *  - persisting a `linkedin_session_connected_at` setting timestamp
 *
 * Privacy boundary: PersonalFLOW never sees the user's LinkedIn credentials.
 * The embedded view runs in a sandboxed, isolated `persist:linkedin-tab`
 * partition with no preload script — Chromium owns the cookies.
 */

import React, { useEffect, useRef, useState, type CSSProperties } from 'react';
import type { TFunction } from 'i18next';
import { Loader2, ShieldCheck } from 'lucide-react';
import { LinkedInIcon } from '../../icons/LinkedInIcon';
import { Button } from '../../../ui';
import { ConfirmationModal } from '../../../ui/ConfirmationModal';
import {
  toPathOnlyUrl,
  useLinkedInTabController,
  type SaveDisabledReason,
} from './useLinkedInTabController';
import { CheckUpdatesDialog } from './LinkedInTabCheckUpdatesDialog';
import { LinkedInEnrichPanel } from './LinkedInEnrichPanel';
import { useLinkedInEnrich } from './useLinkedInEnrich';

interface LinkedInTabProps {
  /** ID of the contact whose profile is being viewed. */
  contactId: string;
  /** True when the LinkedIn tab is the currently selected tab. */
  isActive: boolean;
  /**
   * Story 44.2: the contact's stored `linkedin_url`, threaded from the
   * parent contact detail container so the Save URL button can compare
   * against it. `null`/`undefined` means no URL has been saved yet.
   */
  contactLinkedInUrl?: string | null;
  /**
   * Story 44.2 (D2): the parent owns the canonical Contact state. After
   * a successful save, this callback fires with the new URL so the
   * parent can update its `Contact` record. Removes the dependency on
   * a `kg:change` broadcast (system-wide, deferred).
   */
  onUrlSaved?: (url: string) => void;
  /**
   * Story 44.3: fires after a successful diff-apply (or no-changes
   * dismiss). The parent re-fetches the contact so the contact-detail
   * view reflects the new employment + observation timestamp.
   */
  onContactRefreshed?: () => void;
}

interface EmptyStateContentProps {
  isConnecting: boolean;
  errorMessage: string | null;
  onConnect: () => void;
  t: TFunction;
}

const EmptyStateContent: React.FC<EmptyStateContentProps> = ({
  isConnecting,
  errorMessage,
  onConnect,
  t,
}) => (
  <div
    className="absolute inset-0 flex flex-col items-center justify-center px-6 py-12 text-center"
    data-testid="linkedin-tab-empty-state"
  >
    <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-muted">
      <LinkedInIcon
        className="h-6 w-6 text-muted-foreground"
        aria-hidden="true"
      />
    </div>
    <h3 className="text-lg font-semibold mb-2">
      {t('linkedinTab.connect.headline')}
    </h3>
    <p className="text-sm text-muted-foreground max-w-md mb-6">
      {t('linkedinTab.connect.explanation')}
    </p>
    <Button
      onClick={onConnect}
      disabled={isConnecting}
      data-testid="linkedin-tab-connect-button"
    >
      {isConnecting && (
        <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
      )}
      {t('linkedinTab.connect.cta')}
    </Button>

    <div
      className="mt-8 flex items-start gap-2 max-w-md text-left rounded-md border border-border bg-muted/40 p-3 text-xs text-muted-foreground"
      data-testid="linkedin-tab-privacy-note"
    >
      <ShieldCheck className="h-4 w-4 mt-0.5 shrink-0" aria-hidden="true" />
      <p>{t('linkedinTab.connect.privacyNote')}</p>
    </div>

    {errorMessage && (
      <p
        className="mt-4 text-sm text-destructive"
        role="alert"
        data-testid="linkedin-tab-error"
      >
        {errorMessage}
      </p>
    )}
  </div>
);

interface ChromeBarProps {
  currentUrl: string | null;
  saveDisabledReason: SaveDisabledReason;
  isSaving: boolean;
  isSearching: boolean;
  isSigningOut: boolean;
  isSearchInsteadVisible: boolean;
  saveButtonRef: React.RefObject<HTMLButtonElement | null>;
  onSaveUrl: () => void;
  onSearchInstead: () => void;
  onSignOut: () => void;
  t: TFunction;
}

const saveDisabledTooltipKey = (
  reason: SaveDisabledReason
): string | undefined => {
  if (reason === 'notProfile') {
    return 'linkedinTab.chrome.saveUrl.disabled.notProfile';
  }
  if (reason === 'alreadySaved') {
    return 'linkedinTab.chrome.saveUrl.disabled.alreadySaved';
  }
  return undefined;
};

const ChromeBar: React.FC<ChromeBarProps> = ({
  currentUrl,
  saveDisabledReason,
  isSaving,
  isSearching,
  isSigningOut,
  isSearchInsteadVisible,
  saveButtonRef,
  onSaveUrl,
  onSearchInstead,
  onSignOut,
  t,
}) => {
  const disabledTooltip = saveDisabledTooltipKey(saveDisabledReason);
  return (
    <div
      className="flex flex-wrap items-center gap-3 border-b border-border bg-muted/30 px-3 py-2 text-sm"
      data-testid="linkedin-tab-chrome"
    >
      <div className="flex min-w-0 flex-1 items-center gap-2 text-muted-foreground">
        <span className="shrink-0 text-xs uppercase tracking-wide">
          {t('linkedinTab.chrome.currentUrlLabel')}
        </span>
        <span
          aria-live="polite"
          className="min-w-0 flex-1 truncate font-mono text-xs"
          data-testid="linkedin-tab-current-url"
        >
          {currentUrl ? toPathOnlyUrl(currentUrl) : '—'}
        </span>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <Button
          ref={saveButtonRef}
          size="sm"
          onClick={onSaveUrl}
          disabled={saveDisabledReason !== null || isSaving}
          title={disabledTooltip ? t(disabledTooltip) : undefined}
          aria-describedby={
            disabledTooltip ? 'linkedin-tab-save-url-help' : undefined
          }
          data-testid="linkedin-tab-save-url"
        >
          {isSaving && (
            <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
          )}
          {t('linkedinTab.chrome.saveUrl.cta')}
        </Button>
        {/*
          Code-review patch P6: native `title=` is mouse-hover only and
          unreliable on keyboard focus. Mirror the disabled-reason as
          screen-reader text via `aria-describedby` so keyboard users
          hear the same explanation. Only rendered when the button is
          actually disabled (i.e. a reason exists).
        */}
        {disabledTooltip && (
          <span id="linkedin-tab-save-url-help" className="sr-only">
            {t(disabledTooltip)}
          </span>
        )}
        {isSearchInsteadVisible && (
          <Button
            variant="outline"
            size="sm"
            onClick={onSearchInstead}
            disabled={isSearching}
            data-testid="linkedin-tab-search-instead"
          >
            {isSearching && (
              <Loader2
                className="mr-2 h-4 w-4 animate-spin"
                aria-hidden="true"
              />
            )}
            {t('linkedinTab.chrome.searchInstead.cta')}
          </Button>
        )}
        <Button
          variant="outline"
          size="sm"
          onClick={onSignOut}
          disabled={isSigningOut}
          data-testid="linkedin-tab-sign-out-button"
        >
          {isSigningOut && (
            <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
          )}
          {t('linkedinTab.connected.signOut')}
        </Button>
      </div>
    </div>
  );
};

interface OverwriteModalMessageProps {
  existingUrl: string;
  newUrl: string;
  t: TFunction;
}

const OverwriteModalMessage: React.FC<OverwriteModalMessageProps> = ({
  existingUrl,
  newUrl,
  t,
}) => (
  <div className="flex flex-col gap-3 text-sm">
    <div className="flex flex-col gap-1">
      <span className="text-xs uppercase tracking-wide text-muted-foreground">
        {t('linkedinTab.chrome.saveUrl.confirmOverwrite.currentLabel')}
      </span>
      <code className="break-all rounded bg-muted px-2 py-1 text-xs">
        {existingUrl}
      </code>
    </div>
    <div className="flex flex-col gap-1">
      <span className="text-xs uppercase tracking-wide text-muted-foreground">
        {t('linkedinTab.chrome.saveUrl.confirmOverwrite.newLabel')}
      </span>
      <code className="break-all rounded bg-muted px-2 py-1 text-xs">
        {newUrl}
      </code>
    </div>
  </div>
);

/**
 * Renders the post-loading surface: ChromeBar (when connected + not on
 * the saved profile), CheckUpdatesPanel (when connected), and the
 * webview container with its empty-state / error overlays. Extracted
 * to keep the main `LinkedInTab` function under the project's
 * max-lines-per-function ceiling.
 */
const ConnectedSurface: React.FC<{
  ctrl: ReturnType<typeof useLinkedInTabController>;
  contactId: string;
  containerRef: React.RefObject<HTMLDivElement | null>;
  saveButtonRef: React.RefObject<HTMLButtonElement | null>;
  isCheckUpdatesOpen: boolean;
  onCheckUpdatesOpenChange: (open: boolean) => void;
}> = ({
  ctrl,
  contactId,
  containerRef,
  saveButtonRef,
  isCheckUpdatesOpen,
  onCheckUpdatesOpenChange,
}) => {
  const containerStyle: CSSProperties = { minHeight: '32rem' };
  const enrich = useLinkedInEnrich(contactId);
  return (
    <>
      {ctrl.state === 'connected' &&
        ctrl.saveDisabledReason !== 'alreadySaved' && (
          <ChromeBar
            currentUrl={ctrl.currentUrl}
            saveDisabledReason={ctrl.saveDisabledReason}
            isSaving={ctrl.isSaving}
            isSearching={ctrl.isSearching}
            isSigningOut={ctrl.isSigningOut}
            isSearchInsteadVisible={ctrl.isSearchInsteadVisible}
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
      {ctrl.state === 'connected' && (
        <CheckUpdatesDialog
          ctrl={ctrl}
          open={isCheckUpdatesOpen}
          onOpenChange={onCheckUpdatesOpenChange}
        />
      )}
      {ctrl.state === 'connected' && (
        <LinkedInEnrichPanel enrich={enrich} t={ctrl.t} />
      )}
      <div
        ref={containerRef}
        className="relative flex-1 rounded-md border border-border bg-muted/30"
        style={containerStyle}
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

export const LinkedInTab: React.FC<LinkedInTabProps> = ({
  contactId,
  isActive,
  contactLinkedInUrl,
  onUrlSaved,
  onContactRefreshed,
}) => {
  // Detach the embedded `WebContentsView` while the check-updates
  // modal is open — Electron's native webview layer always renders
  // ABOVE the renderer's DOM regardless of `z-index`, so without
  // detaching the modal appears behind it. We synthesize an
  // `effectiveIsActive` flag so the controller's existing attach /
  // detach `useEffect` handles both transitions automatically; the
  // webContents itself stays alive (no page reload on re-attach).
  const [isCheckUpdatesOpen, setCheckUpdatesOpen] = useState(false);
  const effectiveIsActive = isActive && !isCheckUpdatesOpen;
  const ctrl = useLinkedInTabController({
    contactId,
    isActive: effectiveIsActive,
    contactLinkedInUrl,
    onUrlSaved,
    onContactRefreshed,
  });
  const {
    t,
    state,
    statusMessage,
    currentUrl,
    isSaving,
    showOverwriteModal,
    handleConfirmOverwrite,
    handleCancelOverwrite,
  } = ctrl;
  const { containerRef } = ctrl;
  const saveButtonRef = useRef<HTMLButtonElement | null>(null);

  // Story 44.2 AC10: return focus to the Save URL button after the
  // overwrite-confirm modal closes.
  //
  // Code-review patch P5: defer focus to the next animation frame so
  // React has settled disabled-state transitions before we call focus().
  // Skip the focus call if the button is disabled — focusing a disabled
  // element drops focus to body and confuses keyboard users.
  const previousModalOpenRef = useRef(false);
  useEffect(() => {
    if (previousModalOpenRef.current && !showOverwriteModal) {
      const raf = globalThis.requestAnimationFrame(() => {
        const btn = saveButtonRef.current;
        if (btn && !btn.disabled) {
          btn.focus();
        }
      });
      previousModalOpenRef.current = showOverwriteModal;
      return () => globalThis.cancelAnimationFrame(raf);
    }
    previousModalOpenRef.current = showOverwriteModal;
    return undefined;
  }, [showOverwriteModal]);

  return (
    <div className="flex flex-col h-full" data-testid="linkedin-tab">
      <div className="sr-only" aria-live="polite" role="status">
        {statusMessage}
      </div>

      {state === 'loading' && (
        <div
          className="flex flex-1 items-center justify-center text-muted-foreground"
          data-testid="linkedin-tab-loading"
        >
          <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
        </div>
      )}

      {state !== 'loading' && (
        <ConnectedSurface
          ctrl={ctrl}
          contactId={contactId}
          isCheckUpdatesOpen={isCheckUpdatesOpen}
          onCheckUpdatesOpenChange={setCheckUpdatesOpen}
          containerRef={containerRef}
          saveButtonRef={saveButtonRef}
        />
      )}

      <ConfirmationModal
        isOpen={showOverwriteModal}
        onClose={handleCancelOverwrite}
        onConfirm={() => void handleConfirmOverwrite()}
        title={t('linkedinTab.chrome.saveUrl.confirmOverwrite.title')}
        message={
          <OverwriteModalMessage
            existingUrl={contactLinkedInUrl ?? ''}
            newUrl={currentUrl ?? ''}
            t={t}
          />
        }
        confirmText={t('linkedinTab.chrome.saveUrl.confirmOverwrite.confirm')}
        cancelText={t('common.cancel')}
        variant="warning"
        isLoading={isSaving}
      />
    </div>
  );
};
