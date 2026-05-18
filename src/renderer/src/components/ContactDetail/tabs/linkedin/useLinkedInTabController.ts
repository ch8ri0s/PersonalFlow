// SPDX-License-Identifier: EUPL-1.2
/**
 * useLinkedInTabController (Story 44.1, extended by Story 44.2)
 *
 * Encapsulates state, IPC plumbing and lifecycle effects for `LinkedInTab`.
 * Kept in its own module so the component file stays within the project's
 * `max-lines` / `max-lines-per-function` budgets.
 *
 * Story 44.2 additions: current-URL tracking via the `linkedin-tab:navigation`
 * push event, "Save URL" enable/disable derivation, "Search instead"
 * dispatch, and the overwrite-confirmation modal state.
 */

import type React from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { useToast } from '../../../../hooks/app/useToast';
import { logger } from '../../../../utils/logger';
import { settingsClient } from '../../../../ipc/clients';
import {
  attachLinkedInTab,
  detachLinkedInTab,
  getLinkedInTabStatus,
  onLinkedInTabNavigation,
  onLinkedInTabSignInDetected,
  resizeLinkedInTab,
  signOutLinkedInTab,
  type CheckLinkedInUpdatesDiagnostic,
  type LinkedInDiffEntry,
  type LinkedInTabBounds,
} from '../../../../ipc/operations/linkedinTabOperations';
import {
  useSaveAndSearchActions,
  type SaveDisabledReason,
} from './useLinkedInTabSaveAndSearch';
import {
  useLinkedInTabCheckUpdates,
  type CheckUpdatesState,
  type DiffField,
} from './useLinkedInTabCheckUpdates';

export type LinkedInTabState = 'loading' | 'empty' | 'connected';

export type { SaveDisabledReason };

const SETTING_KEY_CONNECTED_AT = 'linkedin_session_connected_at';

/** ~60ms throttle (~16fps) for resize callbacks. */
const RESIZE_THROTTLE_MS = 60;

/** Round bounds to integers — Electron expects integer pixel rectangles. */
const readBounds = (element: HTMLElement): LinkedInTabBounds => {
  const rect = element.getBoundingClientRect();
  return {
    x: Math.round(rect.left),
    y: Math.round(rect.top),
    width: Math.round(rect.width),
    height: Math.round(rect.height),
  };
};

const isUsableBounds = (b: LinkedInTabBounds): boolean =>
  b.width > 0 && b.height > 0;

const boundsEqual = (
  a: LinkedInTabBounds | null,
  b: LinkedInTabBounds
): boolean =>
  a !== null &&
  a.x === b.x &&
  a.y === b.y &&
  a.width === b.width &&
  a.height === b.height;

/** Persist the timestamp setting recording the active LinkedIn session. */
const writeConnectedAtSetting = async (): Promise<void> => {
  const result = await settingsClient.update({
    key: SETTING_KEY_CONNECTED_AT,
    value: new Date().toISOString(),
  });
  if (!result.success) {
    logger.warn(
      'LinkedInTab: failed to persist linkedin_session_connected_at setting',
      { error: result.error }
    );
  }
};

/** Remove the timestamp setting on sign-out. */
const clearConnectedAtSetting = async (): Promise<void> => {
  const result = await settingsClient.delete({
    key: SETTING_KEY_CONNECTED_AT,
  });
  if (!result.success) {
    logger.warn(
      'LinkedInTab: failed to clear linkedin_session_connected_at setting',
      { error: result.error }
    );
  }
};

/**
 * Reduce a full LinkedIn URL to its host + path (sans `www.`, sans
 * query/hash) for the compact URL indicator (Story 44.2 AC4). Falls back
 * to the input when `new URL` rejects.
 */
export const toPathOnlyUrl = (url: string): string => {
  try {
    const parsed = new URL(url);
    const host = parsed.host.replace(/^www\./, '');
    const path = parsed.pathname.replace(/\/+$/, '');
    return path === '' ? host : `${host}${path}`;
  } catch {
    return url;
  }
};

/** Hook providing the imperative attach/detach/resize bridge. */
const useAttachBridge = (params: {
  contactId: string;
  containerRef: React.RefObject<HTMLDivElement | null>;
  isAttachedRef: React.RefObject<boolean>;
  lastBoundsRef: React.RefObject<LinkedInTabBounds | null>;
  setErrorMessage: (msg: string | null) => void;
  setState: (state: LinkedInTabState) => void;
  setStatusMessage: (msg: string) => void;
  setCurrentUrl: (url: string | null) => void;
  t: TFunction;
  toastError: (msg: string) => void;
}) => {
  const {
    contactId,
    containerRef,
    isAttachedRef,
    lastBoundsRef,
    setErrorMessage,
    setState,
    setStatusMessage,
    setCurrentUrl,
    t,
    toastError,
  } = params;

  return useCallback(
    async (options?: { silent?: boolean }): Promise<void> => {
      const node = containerRef.current;
      if (!node) return;

      const bounds = readBounds(node);
      if (!isUsableBounds(bounds)) return;

      const result = await attachLinkedInTab({ contactId, bounds });
      if (!result.success) {
        if (!options?.silent) {
          setErrorMessage(t('linkedinTab.errors.attachFailed'));
          toastError(t('linkedinTab.errors.attachFailed'));
        }
        // ERR_ABORTED is Chromium's signal that the navigation was
        // preempted (typically by an immediate detach during a fast
        // re-mount). It's expected, not a real failure — log as warn
        // without the alarming "attach failed" message.
        const errMsg = result.error ?? '';
        if (errMsg.includes('ERR_ABORTED')) {
          logger.warn('LinkedInTab: attach aborted (navigation preempted)', {
            error: errMsg,
          });
        } else {
          logger.error('LinkedInTab: attach failed', { error: errMsg });
        }
        return;
      }

      isAttachedRef.current = true;
      lastBoundsRef.current = bounds;
      setErrorMessage(null);
      setCurrentUrl(result.data?.currentUrl ?? null);

      if (result.data?.isSignedIn) {
        setState('connected');
        setStatusMessage(t('linkedinTab.connected.placeholder'));
      } else {
        setState('empty');
      }
    },
    [
      contactId,
      containerRef,
      isAttachedRef,
      lastBoundsRef,
      setErrorMessage,
      setState,
      setStatusMessage,
      setCurrentUrl,
      t,
      toastError,
    ]
  );
};

/** Hook subscribing to the resize observer + window resize listener. */
const useResizeWatcher = (params: {
  containerRef: React.RefObject<HTMLDivElement | null>;
  isAttachedRef: React.RefObject<boolean>;
  lastBoundsRef: React.RefObject<LinkedInTabBounds | null>;
}): void => {
  const { containerRef, isAttachedRef, lastBoundsRef } = params;

  useEffect(() => {
    const node = containerRef.current;
    if (!node) return;

    let timer: ReturnType<typeof setTimeout> | null = null;

    const flushResize = (): void => {
      if (!isAttachedRef.current) return;
      const current = containerRef.current;
      if (!current) return;

      const bounds = readBounds(current);
      if (!isUsableBounds(bounds)) return;
      if (boundsEqual(lastBoundsRef.current, bounds)) return;

      lastBoundsRef.current = bounds;
      void resizeLinkedInTab(bounds);
    };

    const scheduleResize = (): void => {
      if (timer) return;
      timer = setTimeout(() => {
        timer = null;
        flushResize();
      }, RESIZE_THROTTLE_MS);
    };

    const observer = new ResizeObserver(() => scheduleResize());
    observer.observe(node);
    globalThis.window.addEventListener('resize', scheduleResize);

    return () => {
      observer.disconnect();
      globalThis.window.removeEventListener('resize', scheduleResize);
      if (timer) clearTimeout(timer);
    };
  }, [containerRef, isAttachedRef, lastBoundsRef]);
};

/**
 * Lifecycle effects bundled together to keep the main controller hook
 * within the project's max-lines-per-function budget.
 */
const useLinkedInTabLifecycleEffects = (params: {
  state: LinkedInTabState;
  isActive: boolean;
  isAttachedRef: React.RefObject<boolean>;
  lastBoundsRef: React.RefObject<LinkedInTabBounds | null>;
  setState: (state: LinkedInTabState) => void;
  setStatusMessage: (msg: string) => void;
  setCurrentUrl: (url: string | null) => void;
  attachToCurrentBounds: (options?: { silent?: boolean }) => Promise<void>;
  t: TFunction;
}): void => {
  const {
    state,
    isActive,
    isAttachedRef,
    lastBoundsRef,
    setState,
    setStatusMessage,
    setCurrentUrl,
    attachToCurrentBounds,
    t,
  } = params;

  // Initial status fetch.
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const result = await getLinkedInTabStatus();
      if (cancelled) return;
      if (!result.success) {
        logger.warn('LinkedInTab: status query failed', {
          error: result.error,
        });
        setState('empty');
        return;
      }
      if (result.data?.isSignedIn) {
        setState('connected');
        setStatusMessage(t('linkedinTab.connected.placeholder'));
      } else {
        setState('empty');
      }
      setCurrentUrl(result.data?.currentUrl ?? null);
    })();
    return () => {
      cancelled = true;
    };
  }, [t, setState, setStatusMessage, setCurrentUrl]);

  // Attach/detach when the connected state intersects with `isActive`.
  useEffect(() => {
    if (state !== 'connected') return;
    if (isActive) {
      void attachToCurrentBounds({ silent: true });
      return;
    }
    if (isAttachedRef.current) {
      void (async () => {
        const result = await detachLinkedInTab();
        if (result.success) {
          isAttachedRef.current = false;
        } else {
          logger.warn('LinkedInTab: detach failed', { error: result.error });
        }
      })();
    }
  }, [state, isActive, attachToCurrentBounds, isAttachedRef]);

  // Sign-in-detected push event.
  useEffect(() => {
    const unsubscribe = onLinkedInTabSignInDetected(({ url }) => {
      setState('connected');
      setStatusMessage(t('linkedinTab.connected.placeholder'));
      if (url) setCurrentUrl(url);
      void writeConnectedAtSetting();
    });
    return () => unsubscribe();
  }, [t, setState, setStatusMessage, setCurrentUrl]);

  // Story 44.2: navigation events update the URL indicator + Save gate.
  useEffect(() => {
    const unsubscribe = onLinkedInTabNavigation(({ url }) => {
      setCurrentUrl(url);
    });
    return () => unsubscribe();
  }, [setCurrentUrl]);

  // Detach view on unmount — the service is a window-scoped singleton
  // (instantiated once in registerHandlers.ts and torn down by
  // `shutdownHandlers()` on process exit). Calling `destroy` here was
  // the original 44.1 design but it leaves the singleton in a
  // destroyed state, so the next contact-detail mount fails the
  // `this.destroyed` guard in `LinkedInTabBrowserService.attach()`
  // with "has been destroyed; create a new instance". Detach removes
  // the WebContentsView from the host window without tearing down
  // the underlying webContents, preserving LinkedIn navigation state
  // across contact navigations and letting the next mount re-attach
  // cleanly.
  useEffect(
    () => () => {
      void detachLinkedInTab();
      isAttachedRef.current = false;
      lastBoundsRef.current = null;
    },
    [isAttachedRef, lastBoundsRef]
  );
};

export interface LinkedInTabController {
  state: LinkedInTabState;
  statusMessage: string;
  errorMessage: string | null;
  isConnecting: boolean;
  isSigningOut: boolean;
  containerRef: React.RefObject<HTMLDivElement | null>;
  handleConnect: () => Promise<void>;
  handleSignOut: () => Promise<void>;
  // Story 44.2 additions
  currentUrl: string | null;
  saveDisabledReason: SaveDisabledReason;
  isSaving: boolean;
  isSearching: boolean;
  showOverwriteModal: boolean;
  isSearchInsteadVisible: boolean;
  handleSaveUrl: () => void;
  handleConfirmOverwrite: () => Promise<void>;
  handleCancelOverwrite: () => void;
  handleSearchInstead: () => Promise<void>;
  // Story 44.3 additions
  checkUpdatesState: CheckUpdatesState;
  checkUpdatesDiff: LinkedInDiffEntry[];
  checkUpdatesSelectedFields: Set<DiffField>;
  checkUpdatesError: string | null;
  /** Diagnostic payload exposed on selector-failure for stale-selector triage. */
  checkUpdatesDiagnostic: CheckLinkedInUpdatesDiagnostic | null;
  handleCheckUpdates: () => Promise<void>;
  handleToggleDiffField: (field: DiffField) => void;
  handleApplyDiff: () => Promise<void>;
  handleDismissDiff: () => Promise<void>;
}

export const useLinkedInTabController = (params: {
  contactId: string;
  isActive: boolean;
  /**
   * Story 44.2: the contact's currently stored `linkedin_url`, threaded
   * from the parent contact detail container. `null`/`undefined` means
   * no URL has been saved yet.
   */
  contactLinkedInUrl?: string | null;
  /**
   * Story 44.2 (D2): invoked with the freshly-saved URL after a
   * successful `kg:entity:update`. The parent owns the canonical
   * `Contact` state — wiring this callback ensures the prop above
   * reflects the save without depending on a `kg:change` broadcast.
   */
  onUrlSaved?: (url: string) => void;
  /**
   * Story 44.3: invoked after a successful diff apply (or no-changes
   * dismiss). The parent re-fetches the contact so the contact-detail
   * page reflects the new employment + observation timestamp.
   */
  onContactRefreshed?: () => void;
}): LinkedInTabController & { t: TFunction } => {
  const {
    contactId,
    isActive,
    contactLinkedInUrl = null,
    onUrlSaved,
    onContactRefreshed,
  } = params;
  const { t } = useTranslation();
  const toast = useToast();

  const containerRef = useRef<HTMLDivElement | null>(null);
  const lastBoundsRef = useRef<LinkedInTabBounds | null>(null);
  const isAttachedRef = useRef(false);

  const [state, setState] = useState<LinkedInTabState>('loading');
  const [statusMessage, setStatusMessage] = useState<string>('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isConnecting, setIsConnecting] = useState(false);
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [currentUrl, setCurrentUrl] = useState<string | null>(null);

  const saveAndSearch = useSaveAndSearchActions({
    contactId,
    currentUrl,
    contactLinkedInUrl,
    t,
    toastSuccess: toast.success,
    toastError: toast.error,
    onUrlSaved,
  });

  const checkUpdates = useLinkedInTabCheckUpdates({
    contactId,
    t,
    toastSuccess: toast.success,
    toastError: toast.error,
    onContactRefreshed,
  });

  const attachToCurrentBounds = useAttachBridge({
    contactId,
    containerRef,
    isAttachedRef,
    lastBoundsRef,
    setErrorMessage,
    setState,
    setStatusMessage,
    setCurrentUrl,
    t,
    toastError: toast.error,
  });

  useLinkedInTabLifecycleEffects({
    state,
    isActive,
    isAttachedRef,
    lastBoundsRef,
    setState,
    setStatusMessage,
    setCurrentUrl,
    attachToCurrentBounds,
    t,
  });

  // Track layout changes and forward to main process.
  useResizeWatcher({ containerRef, isAttachedRef, lastBoundsRef });

  const handleConnect = useCallback(async (): Promise<void> => {
    setIsConnecting(true);
    setErrorMessage(null);
    try {
      await attachToCurrentBounds();
    } finally {
      setIsConnecting(false);
    }
  }, [attachToCurrentBounds]);

  const handleSignOut = useCallback(async (): Promise<void> => {
    setIsSigningOut(true);
    setErrorMessage(null);
    try {
      const result = await signOutLinkedInTab();
      if (!result.success) {
        setErrorMessage(t('linkedinTab.errors.signOutFailed'));
        toast.error(t('linkedinTab.errors.signOutFailed'));
        logger.error('LinkedInTab: sign-out failed', { error: result.error });
        return;
      }

      await clearConnectedAtSetting();
      isAttachedRef.current = false;
      lastBoundsRef.current = null;
      setState('empty');
      setStatusMessage('');
      setCurrentUrl(null);
    } finally {
      setIsSigningOut(false);
    }
  }, [t, toast]);

  return {
    t,
    state,
    statusMessage,
    errorMessage,
    isConnecting,
    isSigningOut,
    containerRef,
    handleConnect,
    handleSignOut,
    currentUrl,
    saveDisabledReason: saveAndSearch.saveDisabledReason,
    isSaving: saveAndSearch.isSaving,
    isSearching: saveAndSearch.isSearching,
    showOverwriteModal: saveAndSearch.showOverwriteModal,
    isSearchInsteadVisible: saveAndSearch.isSearchInsteadVisible,
    handleSaveUrl: saveAndSearch.handleSaveUrl,
    handleConfirmOverwrite: saveAndSearch.handleConfirmOverwrite,
    handleCancelOverwrite: saveAndSearch.handleCancelOverwrite,
    handleSearchInstead: saveAndSearch.handleSearchInstead,
    // Story 44.3
    checkUpdatesState: checkUpdates.state,
    checkUpdatesDiff: checkUpdates.diff,
    checkUpdatesSelectedFields: checkUpdates.selectedFields,
    checkUpdatesError: checkUpdates.errorMessage,
    checkUpdatesDiagnostic: checkUpdates.diagnostic,
    handleCheckUpdates: checkUpdates.handleCheckUpdates,
    handleToggleDiffField: checkUpdates.handleToggleField,
    handleApplyDiff: checkUpdates.handleApplyDiff,
    handleDismissDiff: checkUpdates.handleDismiss,
  };
};
