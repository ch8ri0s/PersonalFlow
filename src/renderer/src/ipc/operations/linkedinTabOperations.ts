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
import {
  isLinkedInTabForwardedKey,
  LINKEDIN_TAB_KEY_FORWARDED_EVENT,
  type LinkedInTabForwardedKey,
} from '../../../../shared/linkedinTabKeyForwarding';

export type { LinkedInTabForwardedKey };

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
 * Push-event payload for `linkedin-tab:navigation` (Story 44.2). Emitted by
 * the main process on every `did-navigate` / `did-navigate-in-page`.
 */
export interface LinkedInTabNavigationPayload {
  url: string;
  isInPage: boolean;
}

/** Push-event payload for `linkedin-tab:key-forwarded` (Story 87.12). */
export interface LinkedInTabKeyForwardedPayload {
  key: LinkedInTabForwardedKey;
}

/**
 * Channel constants. Keeping them centralized so refactors can find every
 * caller via static analysis.
 */
const CHANNEL = {
  attach: 'kg:linkedin-tab:attach',
  detach: 'kg:linkedin-tab:detach',
  // Story 87.12:
  focus: 'kg:linkedin-tab:focus',
  destroy: 'kg:linkedin-tab:destroy',
  status: 'kg:linkedin-tab:status',
  signOut: 'kg:linkedin-tab:sign-out',
  resize: 'kg:linkedin-tab:resize',
  navigateSearch: 'kg:linkedin-tab:navigate-search',
  // Story 44.3:
  checkUpdates: 'kg:linkedin-tab:check-updates',
  applyDiff: 'kg:linkedin-tab:apply-diff',
  entityUpdate: 'kg:entity:update',
  // P3 — LLM-assisted rich extraction:
  enrich: 'kg:linkedin-tab:enrich',
} as const;

/**
 * Push-event channel (no `kg:` prefix). Whitelisted in
 * `src/main/preload.ts`.
 */
export const LINKEDIN_TAB_SIGN_IN_DETECTED_CHANNEL =
  'linkedin-tab:sign-in-detected';

/** Push-event channel for navigation updates. Whitelisted in preload. */
export const LINKEDIN_TAB_NAVIGATION_CHANNEL = 'linkedin-tab:navigation';

/** Story 87.12 — invoke channel that moves focus into the native view. */
export const LINKEDIN_TAB_FOCUS_CHANNEL = CHANNEL.focus;

/** Story 87.12 — push-event channel for keys forwarded out of the view. */
export const LINKEDIN_TAB_KEY_FORWARDED_CHANNEL =
  LINKEDIN_TAB_KEY_FORWARDED_EVENT;

/**
 * Type guard around `window.kg.invoke`. Returns a typed `ServiceResult`
 * regardless of whether the bridge is available — failures during boot
 * surface as `API_UNAVAILABLE` so callers can fall back gracefully.
 */
async function invokeKg<T>(
  channel: string,
  params: Record<string, unknown> | undefined
): Promise<ServiceResult<T>> {
  const kg = globalThis.window?.kg;
  if (!kg || typeof kg.invoke !== 'function') {
    return {
      success: false,
      error: 'Knowledge Graph API is not available',
      code: 'API_UNAVAILABLE',
    };
  }

  try {
    const response = await (kg.invoke(channel, params ?? {}) as Promise<
      ServiceResult<T> | undefined
    >);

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
 * Story 87.12 — move keyboard focus into the attached native view. Fails
 * with `NOT_ATTACHED` when no view is attached.
 */
export function focusLinkedInTab(): Promise<ServiceResult<null>> {
  return invokeKg<null>(CHANNEL.focus, undefined);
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
  return subscribeKgEvent(LINKEDIN_TAB_SIGN_IN_DETECTED_CHANNEL, (data) => {
    if (data && typeof data === 'object' && 'url' in data) {
      callback(data as LinkedInTabSignInDetectedPayload);
    } else {
      callback({ url: '' });
    }
  });
}

/**
 * Subscribe to the `linkedin-tab:navigation` push event (Story 44.2).
 * Returns an unsubscribe function; no-op when the runtime event API is
 * unavailable.
 */
export function onLinkedInTabNavigation(
  callback: (payload: LinkedInTabNavigationPayload) => void
): () => void {
  return subscribeKgEvent(LINKEDIN_TAB_NAVIGATION_CHANNEL, (data) => {
    if (
      data &&
      typeof data === 'object' &&
      'url' in data &&
      typeof (data as { url: unknown }).url === 'string'
    ) {
      const payload = data as { url: string; isInPage?: unknown };
      // Code-review patch P8: strict boolean check — `Boolean("false")`
      // is `true`, which would silently let adversarial payloads coerce
      // arbitrary truthy strings into the in-page flag.
      const isInPage =
        typeof payload.isInPage === 'boolean' ? payload.isInPage : false;
      callback({ url: payload.url, isInPage });
    }
  });
}

/**
 * Story 87.12 — subscribe to `linkedin-tab:key-forwarded`. The payload is
 * validated strictly; anything but the three known keys is ignored.
 * Returns an unsubscribe function; no-op when the event API is missing.
 */
export function onLinkedInTabKeyForwarded(
  callback: (payload: LinkedInTabKeyForwardedPayload) => void
): () => void {
  return subscribeKgEvent(LINKEDIN_TAB_KEY_FORWARDED_CHANNEL, (data) => {
    if (!data || typeof data !== 'object') return;
    const key = (data as { key?: unknown }).key;
    if (isLinkedInTabForwardedKey(key)) callback({ key });
  });
}

/**
 * Story 44.2 Task 4.4: re-navigate the embedded view to the people-search
 * URL for the contact, even when a `linkedin_url` is already stored.
 */
export function navigateLinkedInTabSearch(params: {
  contactId: string;
}): Promise<ServiceResult<null>> {
  return invokeKg<null>(CHANNEL.navigateSearch, {
    contactId: params.contactId,
  });
}

/**
 * Story 44.2 Tasks 5.1–5.3: persist `linkedin_url` onto the contact
 * entity via the existing `kg:entity:update` channel. Kept here
 * (rather than in `entityOperations.ts`) so the LinkedIn tab is the
 * sole caller — the rest of the app updates entities via service-layer
 * orchestration.
 *
 * Bug fix on this call (P10 follow-up — silently broken since 44.2):
 *  - Param key was `properties`; the schema expects `data`. Direct
 *    `invokeKg` bypasses the preload's `entityClient.update` wrapper
 *    which would otherwise translate `updates → data`. Zod stripped
 *    the unknown `properties` field, found `data` missing, and
 *    rejected every Save URL request.
 *
 * P10: attaches an audit observation per the original 44.2 AC6 spec —
 * "linkedin_url linked from LinkedIn search on <ISO ts> by user" with
 * source `linkedin_tab_save_<ISO ts>`. The new `observation` field on
 * `kg:entity:update` writes the row atomically alongside the entity
 * update.
 */
export function saveLinkedInUrlToContact(params: {
  contactId: string;
  url: string;
}): Promise<ServiceResult<unknown>> {
  const nowIso = new Date().toISOString();
  return invokeKg<unknown>(CHANNEL.entityUpdate, {
    id: params.contactId,
    data: { linkedin_url: params.url },
    observation: {
      type: 'linkedin_url_linked',
      category: 'integration',
      content: `linkedin_url linked from LinkedIn search on ${nowIso} by user`,
      source: `linkedin_tab_save_${nowIso}`,
      properties: { linkedin_url: params.url },
    },
  });
}

// ── Story 44.3 + Story 44.4 ──────────────────────────────────────────────

/**
 * Single field difference returned by `kg:linkedin-tab:check-updates`.
 *
 * Story 44.3 shipped `company` + `job_title` (employment-relation
 * fields). Story 44.4 added `headline` + `location` (contact-entity
 * scalar properties).
 */
export interface LinkedInDiffEntry {
  field: 'company' | 'job_title' | 'headline' | 'location';
  stored: string | null;
  linkedin: string | null;
}

/**
 * Optional diagnostic payload attached to a `LINKEDIN_TAB_SELECTOR_FAILURE`
 * response so the renderer can render actionable info (URL, per-field
 * hits, timestamp) for stale-selector triage.
 */
export interface CheckLinkedInUpdatesDiagnostic {
  url: string;
  fields: {
    company: boolean;
    jobTitle: boolean;
    headline: boolean;
    location: boolean;
  };
  timestamp: string;
}

export interface CheckLinkedInUpdatesResult {
  diff: LinkedInDiffEntry[];
  diagnostic?: CheckLinkedInUpdatesDiagnostic;
}

/**
 * Read the LinkedIn profile DOM via one isolated-world
 * `executeJavaScript` call and return the diff against the contact's
 * current employment. Returns `LINKEDIN_TAB_SELECTOR_FAILURE` when
 * LinkedIn's DOM is unreadable (AC3 — renderer surfaces an inline
 * "update manually" message).
 */
export function checkLinkedInUpdates(params: {
  contactId: string;
}): Promise<ServiceResult<CheckLinkedInUpdatesResult>> {
  return invokeKg<CheckLinkedInUpdatesResult>(CHANNEL.checkUpdates, {
    contactId: params.contactId,
  });
}

export interface ApplyLinkedInDiffResult {
  observationsCreated: number;
  relationsChanged: number;
  noChangesRecorded: boolean;
}

/**
 * Apply the user-confirmed diff. Every apply field is optional —
 * omitting all of them records the `linkedin_diff_checked_at`
 * observation only (no-changes timestamp path per AC6/AC7).
 *
 * Story 44.4 added `applyHeadline` + `applyLocation` (contact-entity
 * scalars). The handler writes those via `entityService.updateEntity`
 * directly — not through the `kg:entity:update` IPC channel — to
 * avoid Story 44.2 P10's auto-observation hook firing alongside the
 * explicit observation the apply-diff transaction writes.
 */
export function applyLinkedInDiff(params: {
  contactId: string;
  applyCompany?: string;
  applyJobTitle?: string;
  applyHeadline?: string;
  applyLocation?: string;
}): Promise<ServiceResult<ApplyLinkedInDiffResult>> {
  const payload: Record<string, unknown> = { contactId: params.contactId };
  if (params.applyCompany !== undefined) {
    payload.applyCompany = params.applyCompany;
  }
  if (params.applyJobTitle !== undefined) {
    payload.applyJobTitle = params.applyJobTitle;
  }
  if (params.applyHeadline !== undefined) {
    payload.applyHeadline = params.applyHeadline;
  }
  if (params.applyLocation !== undefined) {
    payload.applyLocation = params.applyLocation;
  }
  return invokeKg<ApplyLinkedInDiffResult>(CHANNEL.applyDiff, payload);
}

// ─── P3: LLM-assisted rich extraction ──────────────────────────────

/** One role in the rich profile (snake_case, mirrors the backend schema). */
export interface EnrichedLinkedInExperience {
  company: string;
  title?: string;
  start_date?: string;
  end_date?: string;
  is_current?: boolean;
  location?: string;
}

export interface EnrichedLinkedInEducation {
  school: string;
  degree?: string;
  field?: string;
  start_year?: string;
  end_year?: string;
}

/** Rich profile returned by `kg:linkedin-tab:enrich` (LLM-extracted). */
export interface EnrichedLinkedInProfile {
  first_name?: string;
  last_name?: string;
  headline?: string;
  about?: string;
  location?: string;
  current_company?: string;
  current_title?: string;
  experiences: EnrichedLinkedInExperience[];
  education: EnrichedLinkedInEducation[];
  skills: string[];
  emails: string[];
  phones: string[];
}

export interface EnrichLinkedInProfileResult {
  profile: EnrichedLinkedInProfile | null;
  /** Which AI provider served the extraction (e.g. 'ollama', 'transformers'). */
  provider?: string | null;
}

/**
 * Run LLM-assisted rich extraction on the currently-open LinkedIn profile in
 * the embedded tab. Returns the structured profile (experiences/education/
 * skills/about) or a `ServiceResult` error (e.g. provider unavailable,
 * selector failure). Read-only — does not mutate the contact.
 */
export function enrichLinkedInProfile(params: {
  contactId: string;
}): Promise<ServiceResult<EnrichLinkedInProfileResult>> {
  return invokeKg<EnrichLinkedInProfileResult>(CHANNEL.enrich, {
    contactId: params.contactId,
  });
}

/**
 * Internal: shared kg.on / kg.off subscription helper.
 *
 * Code-review patch P7: always unsubscribe via `kg.off(channel, handler)`
 * and ignore whatever `kg.on` returns. Some preload versions return the
 * registered handler as a "handle" rather than an unsubscribe function;
 * calling that handle as if it were `unsubscribe()` leaked listeners
 * across multiple tab opens. Using `kg.off` with the same `(channel,
 * handler)` pair is deterministic regardless of `kg.on`'s return shape.
 */
function subscribeKgEvent(
  channel: string,
  handler: (data: unknown) => void
): () => void {
  const kg = globalThis.window?.kg;
  if (!kg || typeof kg.on !== 'function') {
    return () => {};
  }

  kg.on(channel, handler);
  // Guard against double-unsubscribe: React commit phases can flush effect
  // cleanups twice (StrictMode double-mount in dev, deletion-tree passive
  // unmount on rapid contact navigation). Without this flag the second
  // kg.off finds nothing in the preload registry and logs the misleading
  // "No registered listener found for channel" warning.
  let unsubscribed = false;
  return () => {
    if (unsubscribed) return;
    unsubscribed = true;
    if (typeof kg.off === 'function') {
      kg.off(channel, handler as (arg?: unknown) => void);
    }
  };
}
