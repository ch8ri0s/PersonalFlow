// SPDX-License-Identifier: EUPL-1.2
/**
 * LinkedInTabBrowserService — embedded LinkedIn browser surface (Story 44.1)
 *
 * Why `WebContentsView` (not `BrowserView`):
 * -------------------------------------------------------------------------
 * PersonalFLOW runs on Electron 41 (see `package.json`). `BrowserView` is
 * deprecated/superseded by `WebContentsView` since Electron 30. We use
 * `WebContentsView` exclusively here. The view is attached to the main
 * window via `window.contentView.addChildView(view)` and removed via
 * `window.contentView.removeChildView(view)`.
 *
 * Why NO `preload` script:
 * -------------------------------------------------------------------------
 * The embedded LinkedIn webContents must be a fully isolated, untrusted
 * renderer. Attaching a preload would expose PersonalFLOW's IPC bridge to
 * the LinkedIn page, which is unacceptable on every axis: privacy (the
 * LinkedIn renderer would be able to call `kg:*` channels), security
 * (a compromised page could exfiltrate the user's local CRM), and policy
 * (LinkedIn's Terms of Service prohibit automated interaction with the
 * authenticated DOM). Communication is strictly main-process side: we
 * read `webContents.getURL()` and listen to navigation events. No
 * scripts are injected in Story 44.1. (Story 44.3 may use
 * `executeJavaScript` in the isolated world — explicit opt-in only.)
 * Story 87.12 keyboard access injects nothing either: `focus()` calls
 * `webContents.focus()`, and a main-side `before-input-event` filter
 * forwards only Esc, ⌘K and ⌘⇧A out of the view.
 *
 * Why partition `persist:linkedin-tab`:
 * -------------------------------------------------------------------------
 * Cookies, storage, and HTTP cache for the LinkedIn session live in a
 * dedicated partition that is **persistent** across app restarts (so the
 * user signs in once) and **scoped** so it never touches the main app
 * session, the OAuth flow used by the LinkedIn plugin, or any other
 * webContents. PersonalFLOW never reads or transmits the contents of
 * this partition — Chromium owns the cookie jar; we only check whether
 * the `li_at` cookie exists for sign-in detection.
 *
 * Story reference: _bmad-output/implementation-artifacts/44-1-linkedin-tab-shell-and-connect-flow.md
 */
import {
  app,
  BrowserWindow,
  Rectangle,
  WebContentsView,
  session,
} from 'electron';
import { EventEmitter } from 'node:events';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { logger } from '../../utils/logger';
import { installSessionGuard } from '../security/networkGuard';
import {
  buildPeopleSearchUrl,
  canonicaliseLinkedInUrl,
} from './linkedinTabUrls';
import {
  buildProfileExtractionScriptFromBundle,
  buildContentBlobScriptFromBundle,
} from './linkedinDomSelectors';
import type { LinkedInTabForwardedKey } from '../../shared/linkedinTabKeyForwarding';

/**
 * Relative path to the committed shared-extractor bundle, built by
 * `scripts/build-extension-bundle.mjs` and CI-guarded for staleness by
 * `tests/unit/architecture/extension-bundle-sync.test.ts`. The bundle
 * is shipped via `extensions/linkedin` extraResources (see
 * `electron-builder.config.cjs`) — so the same relative segment
 * resolves in dev (`app.getAppPath()`) and in packaged builds
 * (`process.resourcesPath`).
 */
const EXTRACTOR_BUNDLE_REL = path.join(
  'extensions',
  'linkedin',
  'content',
  '_shared-extractor.bundle.js'
);

let cachedExtractorBundle: string | null = null;
let pendingExtractorBundle: Promise<string> | null = null;

function resolveExtractorBundlePath(): string {
  const basePath = app.isPackaged ? process.resourcesPath : app.getAppPath();
  return path.join(basePath, EXTRACTOR_BUNDLE_REL);
}

/**
 * Lazily load the shared-extractor bundle source.
 *
 * Single-flight: concurrent first callers share the same pending
 * promise so we never schedule the `readFile` twice.
 */
async function loadExtractorBundle(): Promise<string> {
  if (cachedExtractorBundle !== null) return cachedExtractorBundle;
  pendingExtractorBundle ??= readFile(resolveExtractorBundlePath(), 'utf8')
    .then((src) => {
      cachedExtractorBundle = src;
      return src;
    })
    .catch((err) => {
      // Clear the pending slot so a retry can re-attempt the read
      // (e.g. dev workflow where the bundle is regenerated mid-session).
      pendingExtractorBundle = null;
      throw err;
    });
  return pendingExtractorBundle;
}

const LINKEDIN_PARTITION = 'persist:linkedin-tab';
const LINKEDIN_LOGIN_URL = 'https://www.linkedin.com/login';
const LINKEDIN_LI_AT_COOKIE = 'li_at';

/**
 * Recognises top-frame URLs we treat as the embedded tab's "current
 * page". LinkedIn's internal click-tracking / affiliate hops (notably
 * `*.ns1p.net`) and external links fire `did-navigate` as the browser
 * passes through them, but they are NOT pages the user actually lands
 * on — surfacing them in the renderer makes the URL indicator flicker
 * to non-LinkedIn hostnames and prevents the "Save URL" gate from
 * recognising that the displayed page IS the saved profile. Filtering
 * at the service boundary fixes both surfaces.
 */
function isTrackedLinkedInUrl(url: string): boolean {
  try {
    const { hostname } = new URL(url);
    return hostname === 'linkedin.com' || hostname.endsWith('.linkedin.com');
  } catch {
    return false;
  }
}

/**
 * Pattern matching post-login LinkedIn URLs (per AC5).
 *
 * Matches: /feed, /in/<vanity>, /mynetwork, /messaging, /notifications, /jobs.
 * Excludes login/signup URLs to prevent false positives.
 */
const LOGGED_IN_URL_PATTERN =
  /^https:\/\/(?:www\.)?linkedin\.com\/(?:feed|in\/[^/?#]+|mynetwork|messaging|notifications|jobs)/;

export type { LinkedInTabForwardedKey };

export interface LinkedInTabEvents {
  'sign-in-detected': (payload: { url: string }) => void;
  navigation: (payload: { url: string; isInPage: boolean }) => void;
  'key-forwarded': (payload: { key: LinkedInTabForwardedKey }) => void;
}

/** Narrow shape of Electron's `before-input-event` `Input`. */
export interface LinkedInTabInputLike {
  type: string;
  key: string;
  shift: boolean;
  control: boolean;
  alt: boolean;
  meta: boolean;
  isAutoRepeat?: boolean;
  /** An IME composition is in progress: never treat it as a shortcut. */
  isComposing?: boolean;
}

const hasAnyModifier = (input: LinkedInTabInputLike): boolean =>
  input.shift || input.control || input.alt || input.meta;

/**
 * Story 87.12 — map one `before-input-event` input to the app shortcut it
 * stands for, or `null` when it must reach the view untouched. The
 * platform's primary modifier is ⌘ on darwin and Ctrl elsewhere; the
 * other one must not be held.
 */
export function matchForwardedKey(
  input: LinkedInTabInputLike,
  platform: NodeJS.Platform = process.platform
): LinkedInTabForwardedKey | null {
  if (input.isComposing) return null;
  const key = input.key.toLowerCase();
  if (key === 'escape') return hasAnyModifier(input) ? null : 'escape';
  const isMac = platform === 'darwin';
  const primary = isMac ? input.meta : input.control;
  const secondary = isMac ? input.control : input.meta;
  if (!primary || secondary || input.alt) return null;
  if (key === 'k' && !input.shift) return 'cmd-k';
  if (key === 'a' && input.shift) return 'cmd-shift-a';
  return null;
}

export interface LinkedInProfileFieldRead {
  company: string | null;
  jobTitle: string | null;
  headline: string | null;
  location: string | null;
}

/**
 * Empty read result. Returned when the view is detached/destroyed or
 * when `executeJavaScript` throws — every field is `null`, which the
 * renderer interprets as Story 44.3's AC3 "selector failure".
 */
const EMPTY_PROFILE_READ: LinkedInProfileFieldRead = {
  company: null,
  jobTitle: null,
  headline: null,
  location: null,
};

export interface LinkedInTabBrowserServiceLike {
  attach(window: BrowserWindow, bounds: Rectangle): Promise<void>;
  detach(): void;
  destroy(): void;
  navigate(url: string): Promise<void>;
  navigateToContactProfile(params: {
    linkedinUrl?: string;
    searchQuery?: string;
  }): Promise<void>;
  isSignedIn(): Promise<boolean>;
  signOut(): Promise<void>;
  getCurrentUrl(): string | null;
  setBounds(bounds: Rectangle): void;
  /** Story 87.12 — focus the attached view; throws `NOT_ATTACHED`. */
  focus(): void;
  /**
   * Story 44.3 — narrow opt-in DOM read. Runs ONE
   * `webContents.executeJavaScript` in the isolated world against a
   * stable selector set (`linkedinDomSelectors`) and returns the
   * current company + job title from the displayed LinkedIn profile.
   * Returns `{ company: null, jobTitle: null }` if selectors fail or
   * the view is not attached — the renderer treats both-null as the
   * "LinkedIn DOM changed" error signal (AC3).
   */
  readProfileFields(): Promise<LinkedInProfileFieldRead>;
  /**
   * P3 — capture the whole main-column visible text as one blob, for
   * LLM-assisted rich extraction. Returns `null` if the view is not
   * attached or the read fails. Same ISOLATED-world, user-gestured
   * boundary as `readProfileFields`.
   */
  readProfileContentBlob(): Promise<string | null>;
  on<E extends keyof LinkedInTabEvents>(
    event: E,
    handler: LinkedInTabEvents[E]
  ): this;
  off<E extends keyof LinkedInTabEvents>(
    event: E,
    handler: LinkedInTabEvents[E]
  ): this;
}

/**
 * Manages the lifecycle of the embedded LinkedIn `WebContentsView` for a
 * single `BrowserWindow`. One instance is created per window (lazily on
 * first attach). The view is created once, then attached/detached as the
 * user navigates between contact-detail tabs. The view is destroyed only
 * when the contact-detail page unmounts (or the app shuts down) so that
 * navigation history is preserved across tab switches.
 */
export class LinkedInTabBrowserService
  extends EventEmitter
  implements LinkedInTabBrowserServiceLike
{
  private view: WebContentsView | null = null;
  private attachedWindow: BrowserWindow | null = null;
  private currentBounds: Rectangle | null = null;
  private resizeHandler: (() => void) | null = null;
  private destroyed = false;
  /** Last URL accepted by `isTrackedLinkedInUrl` — see that fn for why. */
  private lastLinkedInUrl: string | null = null;

  /**
   * Attach the embedded LinkedIn view to the given window. Lazily creates
   * the underlying `WebContentsView` on first call. If the user is not
   * already signed in (no valid `li_at` cookie), the view navigates to
   * LinkedIn's login URL.
   */
  async attach(window: BrowserWindow, bounds: Rectangle): Promise<void> {
    if (this.destroyed) {
      throw new Error(
        'LinkedInTabBrowserService has been destroyed; create a new instance'
      );
    }

    if (!this.view) {
      this.view = this.createView();
    }
    // Pre-warm the shared-extractor bundle on first attach so the first
    // Check-for-Updates click doesn't pay the ~17KB disk read in line
    // with the user's gesture. Fire-and-forget — `readProfileFields`
    // awaits the same single-flight promise if pre-warm hasn't landed.
    void loadExtractorBundle().catch(() => {});
    const view = this.view;

    this.attachedWindow = window;
    this.currentBounds = bounds;

    // Add child view if not already in the tree. removeChildView is
    // idempotent in modern Electron, but addChildView is not — calling
    // it twice silently leaves a duplicate in the children list.
    const children = window.contentView.children;
    if (!children.includes(view)) {
      window.contentView.addChildView(view);
    }

    view.setBounds(bounds);
    this.attachResizeListener(window);

    // If we don't have a current URL, this is the first attach for this
    // view. Navigate to login or do nothing if the user is already
    // signed in. We let the renderer drive subsequent navigation.
    const currentUrl = this.getCurrentUrl();
    if (!currentUrl) {
      const signedIn = await this.isSignedIn();
      const target = signedIn
        ? 'https://www.linkedin.com/feed/'
        : LINKEDIN_LOGIN_URL;
      await this.navigate(target);
    }
  }

  /**
   * Detach the view from its window without destroying it. Navigation
   * state and cookies are preserved. Use this when the user switches to
   * a different contact-detail tab.
   */
  detach(): void {
    if (!this.view || !this.attachedWindow) {
      return;
    }

    if (!this.attachedWindow.isDestroyed()) {
      // Story 87.12 — a view holding keyboard focus would leave the app
      // webContents unfocused once removed; hand focus back first.
      const viewHadFocus = this.isViewFocused();
      this.attachedWindow.contentView.removeChildView(this.view);
      if (viewHadFocus) {
        this.focusAppWebContents();
      }
    }

    this.detachResizeListener();
    this.attachedWindow = null;
    this.currentBounds = null;
  }

  /**
   * Destroy the underlying `WebContentsView`. After this returns the
   * service is unusable — callers must create a new instance. Used on
   * contact-detail page unmount and during app shutdown.
   */
  destroy(): void {
    if (this.destroyed) {
      return;
    }
    this.destroyed = true;

    this.detach();

    if (this.view) {
      try {
        // webContents.close() releases the underlying renderer process.
        this.view.webContents.removeAllListeners();
        this.view.webContents.close();
      } catch (error) {
        logger.warn('LinkedInTabBrowserService: failed to close view', {
          error: (error as Error).message,
        });
      }
      this.view = null;
    }

    this.removeAllListeners();
  }

  /**
   * Navigate the embedded view to the given URL.
   */
  async navigate(url: string): Promise<void> {
    if (!this.view) {
      throw new Error('LinkedInTabBrowserService: view not attached');
    }
    const view = this.view;
    await view.webContents.loadURL(url);
  }

  /**
   * Navigate to a contact's LinkedIn surface — either the stored profile
   * URL (preferred) or a pre-filled people-search URL.
   *
   * Story 44.2 Task 1.1. Falsy or whitespace-only `linkedinUrl` falls
   * through to `searchQuery`; if neither resolves, throws.
   */
  async navigateToContactProfile(params: {
    linkedinUrl?: string;
    searchQuery?: string;
  }): Promise<void> {
    const { linkedinUrl, searchQuery } = params;
    if (typeof linkedinUrl === 'string' && linkedinUrl.trim() !== '') {
      return this.navigate(canonicaliseLinkedInUrl(linkedinUrl));
    }
    if (typeof searchQuery === 'string' && searchQuery.trim() !== '') {
      return this.navigate(buildPeopleSearchUrl(searchQuery));
    }
    throw new Error(
      'LinkedInTabBrowserService.navigateToContactProfile: ' +
        'either linkedinUrl or searchQuery must be provided'
    );
  }

  /**
   * Check whether a valid `li_at` cookie exists in the LinkedIn
   * partition. The cookie is HTTP-only, so this is the only place
   * outside the embedded renderer that knows about the session.
   */
  async isSignedIn(): Promise<boolean> {
    try {
      const cookies = await session
        .fromPartition(LINKEDIN_PARTITION)
        .cookies.get({ name: LINKEDIN_LI_AT_COOKIE });
      const now = Date.now();
      return cookies.some((cookie) => {
        if (!cookie.value) {
          return false;
        }
        // Session cookies (no expirationDate) are still valid for the
        // life of the partition. Persistent cookies must not be expired.
        if (cookie.expirationDate === undefined) {
          return true;
        }
        return cookie.expirationDate * 1000 > now;
      });
    } catch (error) {
      logger.error(
        'LinkedInTabBrowserService.isSignedIn failed',
        error as Error
      );
      return false;
    }
  }

  /**
   * Clear the LinkedIn partition's cookies, navigate the view back to
   * the login page (so the next sign-in lands on a fresh prompt), and
   * detach the view from the host window. Detach is required here
   * because the renderer's tab state machine transitions to `'empty'`
   * on sign-out, and the attach/detach lifecycle effect is gated on
   * `state === 'connected'` — without an explicit detach the
   * WebContentsView would remain physically attached and render the
   * /login page over the renderer's empty-state UI. The renderer is
   * still responsible for clearing the `linkedin_session_connected_at`
   * setting; that stays loose-coupled.
   */
  async signOut(): Promise<void> {
    // LinkedIn persists session-related state in localStorage, IndexedDB,
    // and service workers in addition to the `li_at` cookie. Clearing only
    // cookies leaves residue across "sign out → sign in as another user"
    // flows. We clear all session-scoped storages to make sign-out
    // privacy-preserving.
    await session.fromPartition(LINKEDIN_PARTITION).clearStorageData({
      storages: [
        'cookies',
        'localstorage',
        'indexdb',
        'shadercache',
        'serviceworkers',
      ],
    });

    const view = this.view;
    if (view && !view.webContents.isDestroyed()) {
      try {
        await view.webContents.loadURL(LINKEDIN_LOGIN_URL);
      } catch (error) {
        logger.warn(
          'LinkedInTabBrowserService.signOut: navigate to login failed',
          { error: (error as Error).message }
        );
      }
    }

    // Defensive: if loadURL failed before did-navigate fired, the cached
    // pre-signOut URL would leak across re-login. Reset explicitly.
    this.lastLinkedInUrl = null;

    this.detach();
  }

  /**
   * Return the view's current URL, or `null` if the view has not yet
   * been created/navigated.
   */
  getCurrentUrl(): string | null {
    if (!this.view || this.view.webContents.isDestroyed()) {
      return null;
    }
    // Prefer the cached LinkedIn-host URL over `webContents.getURL()`
    // for the reason documented on `isTrackedLinkedInUrl`.
    if (this.lastLinkedInUrl) return this.lastLinkedInUrl;
    const url = this.view.webContents.getURL();
    return url && url.length > 0 ? url : null;
  }

  /**
   * Story 87.12 — move keyboard focus into the attached view. Throws
   * `NOT_ATTACHED` when no view is attached to a live window. No script
   * is injected; Tab / Shift+Tab stay native inside the view.
   */
  focus(): void {
    const view = this.view;
    const window = this.attachedWindow;
    if (
      !view ||
      !window ||
      window.isDestroyed() ||
      view.webContents.isDestroyed()
    ) {
      throw new Error('NOT_ATTACHED');
    }
    view.webContents.focus();
  }

  /**
   * Update the view's bounds (called on window resize and when the
   * renderer container's bounding rect changes).
   */
  setBounds(bounds: Rectangle): void {
    this.currentBounds = bounds;
    if (this.view) {
      this.view.setBounds(bounds);
    }
  }

  /**
   * Story 44.3 — one-shot DOM read of the current LinkedIn profile's
   * company + jobTitle. Single `executeJavaScript` call with
   * `userGesture: true` in the isolated world (Electron's default).
   * Both-null return signals selector failure (AC3) — the renderer
   * surfaces a clear inline error rather than silently no-op'ing.
   */
  async readProfileFields(): Promise<LinkedInProfileFieldRead> {
    if (!this.view || this.view.webContents.isDestroyed()) {
      return { ...EMPTY_PROFILE_READ };
    }
    const view = this.view;
    try {
      const bundleSource = await loadExtractorBundle();
      const result: unknown = await view.webContents.executeJavaScript(
        buildProfileExtractionScriptFromBundle(bundleSource),
        true /* userGesture */
      );
      if (result === null || typeof result !== 'object') {
        return { ...EMPTY_PROFILE_READ };
      }
      // The shared extractor (src/shared/linkedin/profileExtractor.ts)
      // emits snake_case keys matching ProfileFieldKey. Translate the
      // one casing mismatch (`job_title` → `jobTitle`) at this boundary
      // so the rest of the main-process code stays on the existing
      // 44.3 camelCase surface.
      const r = result as Record<string, unknown>;
      const readString = (key: string): string | null =>
        typeof r[key] === 'string' ? (r[key] as string) : null;
      return {
        company: readString('company'),
        jobTitle: readString('job_title'),
        headline: readString('headline'),
        location: readString('location'),
      };
    } catch (error) {
      logger.warn(
        'LinkedInTabBrowserService.readProfileFields: executeJavaScript failed',
        { error: (error as Error).message }
      );
      return { ...EMPTY_PROFILE_READ };
    }
  }

  /**
   * P3 — capture the whole main-column visible text as one blob for the
   * LLM enricher. Mirrors {@link readProfileFields}: same ISOLATED-world,
   * user-gestured single-shot `executeJavaScript`. Returns `null` on a
   * detached view or any failure (callers degrade gracefully).
   */
  async readProfileContentBlob(): Promise<string | null> {
    if (!this.view || this.view.webContents.isDestroyed()) {
      return null;
    }
    const view = this.view;
    try {
      const bundleSource = await loadExtractorBundle();
      const result: unknown = await view.webContents.executeJavaScript(
        buildContentBlobScriptFromBundle(bundleSource),
        true /* userGesture */
      );
      if (result === null || typeof result !== 'object') {
        return null;
      }
      const visibleText = (result as Record<string, unknown>).visibleText;
      return typeof visibleText === 'string' && visibleText.length > 0
        ? visibleText
        : null;
    } catch (error) {
      logger.warn(
        'LinkedInTabBrowserService.readProfileContentBlob: executeJavaScript failed',
        { error: (error as Error).message }
      );
      return null;
    }
  }

  // ---- typed EventEmitter overloads ----------------------------------

  on<E extends keyof LinkedInTabEvents>(
    event: E,
    handler: LinkedInTabEvents[E]
  ): this {
    return super.on(event, handler);
  }

  off<E extends keyof LinkedInTabEvents>(
    event: E,
    handler: LinkedInTabEvents[E]
  ): this {
    return super.off(event, handler);
  }

  // ---- private helpers -----------------------------------------------

  private createView(): WebContentsView {
    // The embedded tab has its own session, so the default-session guard does
    // not reach it. Enforce the allowlist here too (Story 6-11).
    installSessionGuard(session.fromPartition(LINKEDIN_PARTITION));

    const view = new WebContentsView({
      webPreferences: {
        partition: LINKEDIN_PARTITION,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        // NO preload — see top-of-file rationale.
      },
    });

    const handleNavigation = (url: string, isInPage: boolean): void => {
      if (!isTrackedLinkedInUrl(url)) return;
      this.lastLinkedInUrl = url;
      this.emit('navigation', { url, isInPage });
      void this.maybeEmitSignInDetected(url);
    };

    view.webContents.on('did-navigate', (_event, url) => {
      handleNavigation(url, false);
    });

    view.webContents.on('did-navigate-in-page', (_event, url) => {
      handleNavigation(url, true);
    });

    // Story 87.12 — forward only Esc, ⌘K and ⌘⇧A (Ctrl on Windows/Linux)
    // out of the view. The matching keyUp is swallowed too so the page
    // never sees half a chord; auto-repeat is not re-emitted.
    view.webContents.on('before-input-event', (event, input) => {
      this.handleViewInput(event, input as LinkedInTabInputLike);
    });

    return view;
  }

  private handleViewInput(
    event: { preventDefault: () => void },
    input: LinkedInTabInputLike
  ): void {
    if (input.type !== 'keyDown' && input.type !== 'keyUp') return;
    const key = matchForwardedKey(input);
    if (key === null) return;
    event.preventDefault();
    if (input.type !== 'keyDown' || input.isAutoRepeat) return;
    this.focusAppWebContents();
    this.emit('key-forwarded', { key });
  }

  private isViewFocused(): boolean {
    const view = this.view;
    if (!view || view.webContents.isDestroyed()) return false;
    try {
      return view.webContents.isFocused();
    } catch {
      return false;
    }
  }

  /** Focus the attached window's own (app) webContents, if still alive. */
  private focusAppWebContents(): void {
    const window = this.attachedWindow;
    if (!window || window.isDestroyed()) return;
    try {
      if (!window.webContents.isDestroyed()) window.webContents.focus();
    } catch (error) {
      logger.debug('LinkedInTabBrowserService: app refocus failed', {
        error: (error as Error).message,
      });
    }
  }

  /**
   * Emit `sign-in-detected` when the URL matches a logged-in pattern AND
   * the `li_at` cookie is actually present. Both signals are required to
   * avoid false positives from public profile pages or login bounces.
   */
  private async maybeEmitSignInDetected(url: string): Promise<void> {
    if (!LOGGED_IN_URL_PATTERN.test(url)) {
      return;
    }
    const signedIn = await this.isSignedIn();
    if (signedIn) {
      this.emit('sign-in-detected', { url });
    }
  }

  private attachResizeListener(window: BrowserWindow): void {
    if (this.resizeHandler) {
      return;
    }
    const handler = (): void => {
      // We don't know the renderer's content rect here; we just keep
      // whatever bounds the renderer last set. The renderer pushes
      // updated bounds via `kg:linkedin-tab:resize` after window
      // resize events, but if those are throttled we re-apply the
      // last known bounds defensively.
      if (this.view && this.currentBounds) {
        this.view.setBounds(this.currentBounds);
      }
    };
    window.on('resize', handler);
    this.resizeHandler = handler;
  }

  private detachResizeListener(): void {
    if (this.attachedWindow && this.resizeHandler) {
      try {
        this.attachedWindow.removeListener('resize', this.resizeHandler);
      } catch {
        // window may already be destroyed; safe to ignore.
      }
    }
    this.resizeHandler = null;
  }
}
