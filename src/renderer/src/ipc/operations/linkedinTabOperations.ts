// SPDX-License-Identifier: EUPL-1.2
/**
 * LinkedIn Tab IPC Operations (Story 44.1)
 *
 * Type definitions and thin wrappers for `kg:linkedin-tab:*` IPC channels and
 * the `linkedin-tab:sign-in-detected` push event used by the in-app LinkedIn
 * profile tab (Epic 44).
 *
 * The backend service owns a `WebContentsView`/`BrowserView` attached to the
 * main `BrowserWindow`. The renderer feeds it bounds (in CSS pixels relative
 * to the window's content area) and reacts to the lifecycle events exposed
 * here.
 *
 * Architecture note — this is intentionally NOT part of the LinkedIn plugin
 * (Epic 35). It uses a dedicated `kg:linkedin-tab:*` namespace and has no
 * shared state with `linkedinClient`.
 */
import type { ServiceResult } from '../createIPCClient';

/**
 * Bounds passed to the main process when attaching/resizing the LinkedIn
 * `WebContentsView`. Values are CSS pixels relative to the host
 * `BrowserWindow`'s content area (which starts at 0,0). Callers should round
 * to integers — Electron expects integer pixel rectangles.
 */
export interface LinkedInTabBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Status payload returned by `kg:linkedin-tab:status` and
 * `kg:linkedin-tab:attach`.
 */
export interface LinkedInTabStatus {
  isSignedIn: boolean;
  currentUrl: string | null;
}

/**
 * Push-event payload for `linkedin-tab:sign-in-detected`. Emitted by the main
 * process the first time it observes either a logged-in URL or the `li_at`
 * cookie after attach.
 */
export interface LinkedInTabSignInDetectedPayload {
  url: string;
}

/**
 * Channel constants. Keeping them centralized so refactors can find every
 * caller via static analysis.
 */
const CHANNEL = {
  attach: 'kg:linkedin-tab:attach',
  detach: 'kg:linkedin-tab:detach',
  destroy: 'kg:linkedin-tab:destroy',
  status: 'kg:linkedin-tab:status',
  signOut: 'kg:linkedin-tab:sign-out',
  resize: 'kg:linkedin-tab:resize',
} as const;

/**
 * Push-event channel (no `kg:` prefix). Whitelisted in
 * `src/main/preload.ts`.
 */
export const LINKEDIN_TAB_SIGN_IN_DETECTED_CHANNEL =
  'linkedin-tab:sign-in-detected';

/**
 * Type guard around `window.kg.invoke`. Returns a typed `ServiceResult`
 * regardless of whether the bridge is available — failures during boot
 * surface as `API_UNAVAILABLE` so callers can fall back gracefully.
 */
async function invokeKg<T>(
  channel: string,
  params: Record<string, unknown> | undefined
): Promise<ServiceResult<T>> {
  if (
    typeof globalThis.window === 'undefined' ||
    !globalThis.window.kg ||
    typeof globalThis.window.kg.invoke !== 'function'
  ) {
    return {
      success: false,
      error: 'Knowledge Graph API is not available',
      code: 'API_UNAVAILABLE',
    };
  }

  try {
    const response = (await globalThis.window.kg.invoke(
      channel,
      params ?? {}
    )) as ServiceResult<T> | undefined;

    if (response && typeof response === 'object' && 'success' in response) {
      return response;
    }

    return {
      success: false,
      error: 'Unexpected response format from IPC call',
      code: 'INVALID_RESPONSE',
    };
  } catch (error) {
    const message =
      error instanceof Error ? error.message : 'An unknown error occurred';
    return { success: false, error: message, code: 'IPC_ERROR' };
  }
}

/**
 * Attach the LinkedIn `WebContentsView` to the main window at the given
 * bounds. If the user is already signed in, the main process additionally
 * pushes a `linkedin-tab:sign-in-detected` event right after attach so
 * the renderer can transition to the connected state without an extra round
 * trip.
 */
export function attachLinkedInTab(params: {
  contactId: string;
  bounds: LinkedInTabBounds;
}): Promise<ServiceResult<LinkedInTabStatus>> {
  return invokeKg<LinkedInTabStatus>(CHANNEL.attach, {
    contactId: params.contactId,
    bounds: params.bounds,
  });
}

/**
 * Detach (but do not destroy) the LinkedIn `WebContentsView`. Used when the
 * user switches to a different tab inside the contact detail view.
 */
export function detachLinkedInTab(): Promise<ServiceResult<void>> {
  return invokeKg<void>(CHANNEL.detach, undefined);
}

/**
 * Destroy the LinkedIn `WebContentsView`. Used when the contact detail page
 * unmounts.
 */
export function destroyLinkedInTab(): Promise<ServiceResult<void>> {
  return invokeKg<void>(CHANNEL.destroy, undefined);
}

/**
 * Read whether the embedded LinkedIn session is currently signed in.
 */
export function getLinkedInTabStatus(): Promise<
  ServiceResult<LinkedInTabStatus>
> {
  return invokeKg<LinkedInTabStatus>(CHANNEL.status, undefined);
}

/**
 * Clear the embedded LinkedIn session (cookies + storage in the
 * `persist:linkedin-tab` partition). The renderer is responsible for
 * removing the `linkedin_session_connected_at` setting after this resolves.
 */
export function signOutLinkedInTab(): Promise<ServiceResult<void>> {
  return invokeKg<void>(CHANNEL.signOut, undefined);
}

/**
 * Resize the embedded `WebContentsView` to follow layout changes
 * (window resize, sidebar toggle, etc).
 */
export function resizeLinkedInTab(
  bounds: LinkedInTabBounds
): Promise<ServiceResult<void>> {
  return invokeKg<void>(CHANNEL.resize, { bounds });
}

/**
 * Subscribe to the `linkedin-tab:sign-in-detected` push event. Returns an
 * unsubscribe function. When the runtime event API is unavailable (e.g.
 * during tests without preload), the call is a no-op and the unsubscribe
 * function is also a no-op so callers can safely store/invoke it.
 */
export function onLinkedInTabSignInDetected(
  callback: (payload: LinkedInTabSignInDetectedPayload) => void
): () => void {
  if (
    typeof globalThis.window === 'undefined' ||
    !globalThis.window.kg ||
    typeof globalThis.window.kg.on !== 'function'
  ) {
    return () => {};
  }

  const wrapped = (data: unknown): void => {
    if (data && typeof data === 'object' && 'url' in data) {
      callback(data as LinkedInTabSignInDetectedPayload);
    } else {
      callback({ url: '' });
    }
  };

  const off = globalThis.window.kg.on(
    LINKEDIN_TAB_SIGN_IN_DETECTED_CHANNEL,
    wrapped
  );

  if (typeof off === 'function') {
    return off;
  }

  // Fallback when `on` does not return an unsubscribe function (older
  // preload versions): fall back to `off` if available.
  return () => {
    if (
      globalThis.window?.kg &&
      typeof globalThis.window.kg.off === 'function'
    ) {
      globalThis.window.kg.off(
        LINKEDIN_TAB_SIGN_IN_DETECTED_CHANNEL,
        wrapped as (arg?: unknown) => void
      );
    }
  };
}
