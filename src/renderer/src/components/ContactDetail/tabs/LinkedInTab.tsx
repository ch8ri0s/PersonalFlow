// SPDX-License-Identifier: EUPL-1.2
/**
 * LinkedInTab Component (Story 44.1)
 *
 * Hosts an in-app LinkedIn profile surface inside the contact detail view.
 * The actual LinkedIn page renders inside an Electron `WebContentsView`
 * owned by the main process (see `linkedinTabBrowserService`); the renderer
 * is responsible for:
 *
 *  - showing the connect / connected UI states
 *  - feeding the main process the bounds of the embedded view
 *  - reacting to the sign-in detection push event
 *  - persisting a `linkedin_session_connected_at` setting timestamp
 *
 * Privacy boundary: PersonalFLOW never sees the user's LinkedIn credentials.
 * The embedded view runs in a sandboxed, isolated `persist:linkedin-tab`
 * partition with no preload script — Chromium owns the cookies.
 */

import React, { type CSSProperties } from 'react';
import type { TFunction } from 'i18next';
import { Linkedin, Loader2, ShieldCheck } from 'lucide-react';
import { Button } from '../../../ui';
import { useLinkedInTabController } from './useLinkedInTabController';

interface LinkedInTabProps {
  /** ID of the contact whose profile is being viewed. */
  contactId: string;
  /** True when the LinkedIn tab is the currently selected tab. */
  isActive: boolean;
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
      <Linkedin className="h-6 w-6 text-muted-foreground" aria-hidden="true" />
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

interface ConnectedStateContentProps {
  isSigningOut: boolean;
  errorMessage: string | null;
  onSignOut: () => void;
  t: TFunction;
}

const ConnectedStateContent: React.FC<ConnectedStateContentProps> = ({
  isSigningOut,
  errorMessage,
  onSignOut,
  t,
}) => (
  <div
    className="absolute inset-0 flex flex-col"
    data-testid="linkedin-tab-connected-state"
  >
    <p className="flex-1 flex items-center justify-center px-6 text-center text-sm text-muted-foreground">
      {t('linkedinTab.connected.placeholder')}
    </p>

    <div className="m-4 flex items-center justify-end">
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

    {errorMessage && (
      <p
        className="mx-4 mb-2 text-sm text-destructive"
        role="alert"
        data-testid="linkedin-tab-error"
      >
        {errorMessage}
      </p>
    )}
  </div>
);

export const LinkedInTab: React.FC<LinkedInTabProps> = ({
  contactId,
  isActive,
}) => {
  const {
    t,
    state,
    statusMessage,
    errorMessage,
    isConnecting,
    isSigningOut,
    containerRef,
    handleConnect,
    handleSignOut,
  } = useLinkedInTabController({ contactId, isActive });

  const containerStyle: CSSProperties = { minHeight: '32rem' };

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
        <div
          ref={containerRef}
          className="relative flex-1 rounded-md border border-border bg-muted/30"
          style={containerStyle}
          data-testid="linkedin-tab-webview-container"
        >
          {state === 'empty' && (
            <EmptyStateContent
              isConnecting={isConnecting}
              errorMessage={errorMessage}
              onConnect={handleConnect}
              t={t}
            />
          )}

          {state === 'connected' && (
            <ConnectedStateContent
              isSigningOut={isSigningOut}
              errorMessage={errorMessage}
              onSignOut={handleSignOut}
              t={t}
            />
          )}
        </div>
      )}
    </div>
  );
};
