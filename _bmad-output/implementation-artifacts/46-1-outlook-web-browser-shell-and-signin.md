# Story 46.1: Outlook Web Browser Shell + Sign-in Detection

Status: draft

## Story

As a PersonalFLOW user,
I want to connect my Outlook account by signing in once inside the app,
so that PersonalFLOW can scan my emails in the background without me needing to register an Azure app or grant third-party API access.

**Epic context:** Epic 46 replaces the planned MS365 API approach (Epic 37) with an embedded web browser strategy, mirroring what Epic 44 built for LinkedIn. Story 46.1 is the foundation — it adds the `OutlookWebBrowserService` (a WebContentsView wrapper with a dedicated persistent partition) and the connection flow that users go through once. Subsequent stories (46.3–46.7) build on top of this service.

**Technical precedent:** `src/electron/services/linkedinTabBrowserService.ts` is the direct model. The structure, partition strategy, cookie-based sign-in detection, and IPC pattern are replicated for Outlook. Key difference: Outlook requires detecting Microsoft auth cookies (`ESTSAUTH`, `ESTSAUTHPERSISTENT`, or `OIDCAuth`) rather than LinkedIn's `li_at`. A secondary detection strategy — checking whether the post-login URL matches a known Outlook inbox/calendar pattern — provides a fallback.

**Where the UI lives:** Unlike the LinkedIn tab (per-contact), Outlook connection is global. The entry point is Settings › Integrations › Outlook (Story 46.7 builds the full settings card; this story wires the IPC and service layer, plus a minimal "connect" trigger usable from a placeholder settings entry).

**Privacy boundary (non-negotiable):** The WebContentsView uses `persist:outlook-web` partition with `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, and **no preload script**. PersonalFLOW never reads Microsoft credentials. No cookies are transmitted off-device. Story 46.1 is connection-only — no DOM extraction, no email reading.

## Acceptance Criteria

1. **AC1 — OutlookWebBrowserService exists.** A new service at `src/electron/services/outlookWebBrowserService.ts` implements the embedded browser lifecycle:
   - Accepts a `BrowserWindow` reference on construction.
   - `attach(bounds: Rectangle): void` — creates a `WebContentsView` (Electron 41) with `webPreferences: { partition: 'persist:outlook-web', contextIsolation: true, nodeIntegration: false, sandbox: true }` and no `preload`. Attaches it via `window.contentView.addChildView(view)`.
   - `detach(): void` — removes the child view without destroying it.
   - `destroy(): void` — removes and destroys; idempotent.
   - `navigateTo(url: string): void` — calls `view.webContents.loadURL(url)`.
   - `isSignedIn(): Promise<boolean>` — checks for any of: cookie named `ESTSAUTH`, `ESTSAUTHPERSISTENT`, or `OIDCAuth` in the `persist:outlook-web` session; OR current URL matching `OUTLOOK_SIGNED_IN_URL_PATTERN`.
   - `signOut(): Promise<void>` — clears all storage in the partition via `session.fromPartition('persist:outlook-web').clearStorageData()`, then navigates to the sign-in URL.
   - `setBounds(bounds: Rectangle): void` — updates the view's bounds.
   - Extends `EventEmitter` and emits `'sign-in-detected'` (payload: `{ url: string; account_type: 'personal' | 'work' | 'unknown' }`) once when sign-in is confirmed.
   - Emits `'navigation'` on every `did-navigate` + `did-navigate-in-page` event.

2. **AC2 — Sign-in URL patterns.** Two constants defined in `src/electron/services/outlookWebUrls.ts`:
   - `OUTLOOK_PERSONAL_LOGIN_URL = 'https://login.live.com/login.srf'` (outlook.com / hotmail / live)
   - `OUTLOOK_WORK_LOGIN_URL = 'https://login.microsoftonline.com/'` (office.com / work accounts)
   - `OUTLOOK_SIGNED_IN_URL_PATTERN = /^https:\/\/(?:outlook\.live\.com|outlook\.office\.com|outlook\.office365\.com)\/(?:mail|calendar|people)/` — matches any Outlook Web signed-in page.
   - `OUTLOOK_INBOX_URL = 'https://outlook.live.com/mail/inbox'` (personal default nav target post-login)
   - `OUTLOOK_WORK_INBOX_URL = 'https://outlook.office.com/mail/inbox'` (work default)
   - `classifyAccountType(url: string): 'personal' | 'work' | 'unknown'` — inspects the URL to determine account type.

3. **AC3 — IPC handlers for `kg:outlook-web:connect` namespace.** A new handler file at `src/electron/handlers/migrated/outlookWebHandlers.ts` registers:
   - `kg:outlook-web:get-status` → returns `{ connected: boolean; account_type: string | null; connected_at: string | null }`. Reads connection metadata from `SettingsService`.
   - `kg:outlook-web:connect` → opens a visible WebContentsView navigated to the sign-in URL (personal or work, per optional `{ account_type }` param). Returns `{ success: boolean }`. The view is shown until `sign-in-detected` fires or the user closes it.
   - `kg:outlook-web:disconnect` → calls `outlookWebBrowserService.signOut()`, clears connection metadata from `SettingsService`. Returns `{ success: boolean }`.
   - `kg:outlook-web:show-browser` / `kg:outlook-web:hide-browser` → `attach` / `detach` the WebContentsView with given bounds. Used by Story 46.7's settings UI and Story 46.5's background scan.

4. **AC4 — Connection metadata persisted.** On successful sign-in (`sign-in-detected` event), write three settings via `kg:settings:set`:
   - `outlook_web_connected_at` — ISO timestamp.
   - `outlook_web_account_type` — `'personal'` | `'work'` | `'unknown'`.
   - No credentials, no cookies, no PII beyond the account type classification.
   On disconnect, delete both settings.

5. **AC5 — Persistent session across restarts.** When the app is relaunched and `isSignedIn()` returns `true`, the service is considered connected. `kg:outlook-web:get-status` reports `connected: true` without requiring the user to sign in again. Verified by an integration test that creates the service, fakes the cookie presence, and asserts `isSignedIn()` returns `true` and `get-status` reflects that.

6. **AC6 — Account type selection.** `kg:outlook-web:connect` accepts an optional `{ account_type: 'personal' | 'work' }` parameter:
   - `'personal'` → navigate to `OUTLOOK_PERSONAL_LOGIN_URL`
   - `'work'` → navigate to `OUTLOOK_WORK_LOGIN_URL`
   - Omitted → navigate to `OUTLOOK_PERSONAL_LOGIN_URL` (default; Story 46.7 lets user pick)

7. **AC7 — Sandboxed isolation.** The Outlook WebContentsView partition `persist:outlook-web` is entirely separate from `persist:linkedin-tab`, the main app session, and any OAuth session. The test suite asserts that `session.fromPartition('persist:outlook-web')` is a different object from `session.defaultSession`.

8. **AC8 — No preload.** The `webContents` attached to the Outlook view has no `preload` path. Verified in the unit test by asserting `view.webContents.getURL()` is reachable but `view.webContents.executeJavaScript('typeof window.__pf_bridge')` resolves to `'undefined'` (no IPC bridge injected). Note: this assertion runs in Story 46.3 when `executeJavaScript` is first used; Story 46.1 documents the architectural decision.

9. **AC9 — Additive architecture.** No modifications to existing services, IPC handlers, or KG schema tables. New code lives in: `outlookWebBrowserService.ts`, `outlookWebUrls.ts`, `outlookWebHandlers.ts`. The handler file is registered in the main process handler index alongside existing migrated handlers.

10. **AC10 — i18n keys stubbed.** Add the `outlookWeb.*` namespace to both `en.json` and `fr.json` with keys needed by this story: `outlookWeb.accountType.personal`, `outlookWeb.accountType.work`, `outlookWeb.status.connected`, `outlookWeb.status.disconnected`. Story 46.7 fills in the full key set.

## Tasks / Subtasks

- [ ] **Task 1 — URL constants + account type classifier** (AC: 2)
  - [ ] 1.1 Create `src/electron/services/outlookWebUrls.ts` with all URL constants and `classifyAccountType(url)`
  - [ ] 1.2 Unit tests: `classifyAccountType` returns correct type for personal/work/unknown URLs

- [ ] **Task 2 — OutlookWebBrowserService** (AC: 1, 4, 5, 7, 8)
  - [ ] 2.1 Create `src/electron/services/outlookWebBrowserService.ts` — `OutlookWebBrowserService` class
  - [ ] 2.2 Implement `attach` / `detach` / `destroy` / `navigateTo` / `setBounds` following `linkedinTabBrowserService.ts` structure
  - [ ] 2.3 Implement `isSignedIn()` — cookie check for `ESTSAUTH`, `ESTSAUTHPERSISTENT`, `OIDCAuth` + URL pattern fallback
  - [ ] 2.4 Implement `signOut()` — `clearStorageData()` + re-navigate
  - [ ] 2.5 Typed `EventEmitter` — `sign-in-detected` + `navigation` events
  - [ ] 2.6 `did-navigate` + `did-navigate-in-page` listeners emit events; `sign-in-detected` fires once on first detection
  - [ ] 2.7 Unit tests: `isSignedIn()` with mock cookies, sign-out clears storage

- [ ] **Task 3 — IPC handlers** (AC: 3, 4, 6, 9)
  - [ ] 3.1 Create `src/electron/handlers/migrated/outlookWebHandlers.ts`
  - [ ] 3.2 Register `kg:outlook-web:get-status`, `kg:outlook-web:connect`, `kg:outlook-web:disconnect`, `kg:outlook-web:show-browser`, `kg:outlook-web:hide-browser`
  - [ ] 3.3 Register handler file in main process handler index
  - [ ] 3.4 Unit tests: all 5 channels return correct shapes; connect writes settings on sign-in

- [ ] **Task 4 — IPC renderer operations** (AC: 3)
  - [ ] 4.1 Add `src/renderer/src/ipc/operations/outlookWebOperations.ts` with typed wrappers for all 5 channels

- [ ] **Task 5 — i18n** (AC: 10)
  - [ ] 5.1 Add `outlookWeb.*` stub keys to `en.json` and `fr.json`

- [ ] **Task 6 — IPC contract snapshot** (AC: 9)
  - [ ] 6.1 Regenerate `tests/unit/architecture/__snapshots__/ipc-contract-integrity.test.ts.snap` with new `kg:outlook-web:*` channels

## Dev Notes

**Cookie names:** Microsoft auth cookies vary slightly by tenant. The three checked (`ESTSAUTH`, `ESTSAUTHPERSISTENT`, `OIDCAuth`) cover the vast majority of personal and corporate accounts. The URL pattern fallback catches edge cases where the cookie name differs.

**WebContentsView vs BrowserView:** Use `WebContentsView` (Electron 41). `BrowserView` is deprecated since Electron 30. See `linkedinTabBrowserService.ts` top-of-file JSDoc for the full rationale — identical reasoning applies here.

**Session partitions:** Three isolated sessions in the app: `persist:linkedin-tab` (Epic 44), `persist:outlook-web` (this story), and the main default session. They never share cookies or storage.

**No executeJavaScript in 46.1:** DOM extraction starts in Story 46.3. This story is display-only — the WebContentsView is shown to the user for login only. The "no preload" architectural decision is made here but verified in 46.3.
