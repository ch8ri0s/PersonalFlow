// SPDX-License-Identifier: EUPL-1.2
/**
 * useLinkedInTabController (Story 44.1)
 *
 * Encapsulates state, IPC plumbing and lifecycle effects for `LinkedInTab`.
 * Kept in its own module so the component file stays within the project's
 * `max-lines` / `max-lines-per-function` budgets.
 */

import type React from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { useToast } from '../../../hooks/app/useToast';
import { logger } from '../../../utils/logger';
import { settingsClient } from '../../../ipc/clients';
import {
  attachLinkedInTab,
  detachLinkedInTab,
  destroyLinkedInTab,
  getLinkedInTabStatus,
  onLinkedInTabSignInDetected,
  resizeLinkedInTab,
  signOutLinkedInTab,
  type LinkedInTabBounds,
} from '../../../ipc/operations/linkedinTabOperations';

export type LinkedInTabState = 'loading' | 'empty' | 'connected';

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

/** Hook providing the imperative attach/detach/resize bridge. */
const useAttachBridge = (params: {
  contactId: string;
  containerRef: React.RefObject<HTMLDivElement | null>;
  isAttachedRef: React.RefObject<boolean>;
  lastBoundsRef: React.RefObject<LinkedInTabBounds | null>;
  setErrorMessage: (msg: string | null) => void;
  setState: (state: LinkedInTabState) => void;
  setStatusMessage: (msg: string) => void;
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
        logger.error('LinkedInTab: attach failed', { error: result.error });
        return;
      }

      isAttachedRef.current = true;
      lastBoundsRef.current = bounds;
      setErrorMessage(null);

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

export interface LinkedInTabController {
  state: LinkedInTabState;
  statusMessage: string;
  errorMessage: string | null;
  isConnecting: boolean;
  isSigningOut: boolean;
  containerRef: React.RefObject<HTMLDivElement | null>;
  handleConnect: () => Promise<void>;
  handleSignOut: () => Promise<void>;
}

export const useLinkedInTabController = (params: {
  contactId: string;
  isActive: boolean;
}): LinkedInTabController & { t: TFunction } => {
  const { contactId, isActive } = params;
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

  const attachToCurrentBounds = useAttachBridge({
    contactId,
    containerRef,
    isAttachedRef,
    lastBoundsRef,
    setErrorMessage,
    setState,
    setStatusMessage,
    t,
    toastError: toast.error,
  });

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
    })();
    return () => {
      cancelled = true;
    };
  }, [t]);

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
  }, [state, isActive, attachToCurrentBounds]);

  // Subscribe to sign-in-detected push event.
  useEffect(() => {
    const unsubscribe = onLinkedInTabSignInDetected(() => {
      setState('connected');
      setStatusMessage(t('linkedinTab.connected.placeholder'));
      void writeConnectedAtSetting();
    });
    return () => unsubscribe();
  }, [t]);

  // Track layout changes and forward to main process.
  useResizeWatcher({ containerRef, isAttachedRef, lastBoundsRef });

  // Destroy view on unmount.
  useEffect(
    () => () => {
      void destroyLinkedInTab();
      isAttachedRef.current = false;
      lastBoundsRef.current = null;
    },
    []
  );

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
  };
};
