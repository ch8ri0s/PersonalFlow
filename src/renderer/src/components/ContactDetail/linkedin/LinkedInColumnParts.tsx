// SPDX-License-Identifier: EUPL-1.2
/**
 * Presentational parts of the LinkedIn column body (Story 44.1/44.2, moved
 * from the former LinkedIn tab by Story 87.5): the connect empty state, the
 * URL chrome bar and the overwrite-confirm message.
 */
import React from 'react';
import type { TFunction } from 'i18next';
import { Loader2, ShieldCheck } from 'lucide-react';
import { LinkedInIcon } from '../../icons/LinkedInIcon';
import { Button } from '../../../ui';
import {
  toPathOnlyUrl,
  type SaveDisabledReason,
} from '../tabs/useLinkedInTabController';

interface EmptyStateContentProps {
  isConnecting: boolean;
  errorMessage: string | null;
  onConnect: () => void;
  t: TFunction;
}

export const EmptyStateContent: React.FC<EmptyStateContentProps> = ({
  isConnecting,
  errorMessage,
  onConnect,
  t,
}) => (
  <div
    className="absolute inset-0 flex flex-col items-center justify-center overflow-y-auto px-4 py-6 text-center"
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
  /** Story 87.5: offline disables every LinkedIn action until it returns. */
  isOffline?: boolean;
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

export const ChromeBar: React.FC<ChromeBarProps> = ({
  currentUrl,
  saveDisabledReason,
  isSaving,
  isSearching,
  isSigningOut,
  isSearchInsteadVisible,
  isOffline = false,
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
          disabled={saveDisabledReason !== null || isSaving || isOffline}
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
            disabled={isSearching || isOffline}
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
          disabled={isSigningOut || isOffline}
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

export const OverwriteModalMessage: React.FC<OverwriteModalMessageProps> = ({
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
