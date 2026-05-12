# Story 44.1: LinkedIn Tab Shell + Authentication Connect Flow

Status: ready-for-dev

## Story

As a PersonalFLOW user,
I want a LinkedIn tab in the contact detail view that prompts me to connect my LinkedIn account on first use,
so that I can sign in once with my own LinkedIn credentials and view contacts' profiles inline without leaving the app.

**Epic context:** Epic 44 adds an in-app LinkedIn profile-tab feature with three stories (44.1 shell + connect, 44.2 URL/search loading, 44.3 opt-in diff). This is the first story — a vertical slice that adds the tab itself plus the embedded-browser auth-connect flow. It is **standalone** (no hard dependencies on other epics) and uses the existing `ContactDetail.tsx` tab system + a brand-new `BrowserView` pattern (no precedent in the codebase yet).

**Audience:** End user (the tab is user-visible). Implementation touches both the renderer (new tab component + tab registration) and the main process (new BrowserView lifecycle service + new IPC channels).

**Privacy boundary (non-negotiable):** The embedded LinkedIn session uses a dedicated persistent partition (`persist:linkedin-tab`) and is sandboxed (`contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`). PersonalFLOW never sees or stores the user's LinkedIn credentials — Chromium's partition handles cookie storage. Story 44.1 is **display-only**; no DOM extraction, no scraping. (DOM reads come later in Story 44.3 as a narrow opt-in.)

## Acceptance Criteria

1. **AC1 — Tab renders in contact detail.** When the user opens any contact's detail view, a "LinkedIn" tab appears alongside existing tabs (Information, Company, Notes, Network, etc.) using i18n key `linkedinTab.tabLabel`. The tab is keyboard-reachable via the existing tab-list ARIA pattern.

2. **AC2 — Empty state on first use.** When no persistent session cookies for `persist:linkedin-tab` exist, clicking the LinkedIn tab shows a "Connect your LinkedIn account" empty state with: a brief explanation, a primary "Connect LinkedIn" button (i18n key `linkedinTab.connect.cta`), and a privacy note (i18n key `linkedinTab.connect.privacyNote`) explaining PersonalFLOW never sees the user's credentials.

3. **AC3 — Connect flow opens embedded login.** Clicking "Connect LinkedIn" opens an embedded Electron `BrowserView` (or `WebContentsView` if Electron 30+; see Dev Notes) pointed at `https://www.linkedin.com/login`, attached to the main `BrowserWindow` and sized to fill the LinkedIn tab body.

4. **AC4 — Sandboxed browser configuration.** The `BrowserView` uses session partition `persist:linkedin-tab`, with `webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true }` and **no** `preload` script (the LinkedIn renderer must have zero PersonalFLOW context).

5. **AC5 — Sign-in detection.** When LinkedIn navigates to a logged-in URL (matched against pattern `/^https:\/\/(?:www\.)?linkedin\.com\/(?:feed|in\/[^/?#]+|mynetwork|messaging|notifications|jobs)/`), the connect flow detects sign-in by checking the partition's cookies for the presence of the `li_at` cookie via `session.fromPartition('persist:linkedin-tab').cookies.get({ name: 'li_at' })`. The empty state is replaced with a connected-state placeholder (i18n key `linkedinTab.connected.placeholder`) — Stories 44.2/44.3 fill this in.

6. **AC6 — Persistent session across restarts.** When the user has previously connected, reopening the app on a new launch and clicking the LinkedIn tab restores the persistent session automatically. The connect empty state is bypassed entirely; the connected placeholder renders directly. **Verify** with an integration test that closes and re-opens the BrowserView and confirms the `li_at` cookie persists.

7. **AC7 — Connection metadata recorded.** On successful sign-in, a Setting entity `linkedin_session_connected_at` is recorded with the timestamp (no profile data, no cookies, no PII). Stored via the existing `kg:settings:set` IPC channel.

8. **AC8 — i18n.** All user-facing strings (tab label, empty state explanation, connect CTA, privacy note, connected placeholder, error toasts) use `useTranslation()`. Keys are added under a new `linkedinTab.*` namespace in `src/renderer/src/i18n/locales/en.json` AND `fr.json` (parity required).

9. **AC9 — Accessibility.** The tab uses the existing `Tabs`/`TabsTrigger`/`TabsContent` ARIA pattern from `ContactDetail.tsx`. The "Connect LinkedIn" button has an accessible name. Focus correctly moves into the BrowserView when it loads, and back to the tab chrome when the BrowserView is closed/dismissed (handled via `webContents.focus()` + `webContents.on('blur')`). New chat messages and errors announce via `aria-live="polite"`.

10. **AC10 — Additive architecture (NFR-LT5).** No modifications to existing services in `src/services/`, no modifications to existing IPC handlers, no schema changes to the 3 KG tables. The new code lives in: a new tab component, a new main-process service for BrowserView lifecycle, and a new handler file with `kg:linkedin-tab:*` channels.

11. **AC11 — Sign-out support.** The connected-state placeholder includes a "Sign out of LinkedIn" affordance that, when invoked, clears the partition's cookies (`session.fromPartition('persist:linkedin-tab').clearStorageData({ storages: ['cookies'] })`), removes the `linkedin_session_connected_at` setting, and reverts the tab to the empty state.

12. **AC12 — BrowserView lifecycle.** The `BrowserView` is created lazily on first navigation to the LinkedIn tab, attached when the tab is active, **detached** (not destroyed) when the user switches to a different contact-detail tab, and destroyed when the contact-detail page unmounts. Verify no orphaned `BrowserView`s leak on rapid tab switching.

## Tasks / Subtasks

- [ ] **Task 1 — Add LinkedIn tab to contact detail** (AC: 1, 8, 9)
  - [ ] 1.1 Create `src/renderer/src/components/ContactDetail/tabs/LinkedInTab.tsx` (new file, follows the `ContactInfoTab.tsx` pattern at `src/renderer/src/components/ContactDetail/tabs/ContactInfoTab.tsx`)
  - [ ] 1.2 Export it from `src/renderer/src/components/ContactDetail/index.ts` (follows the line 20 pattern: `export { LinkedInTab } from './tabs/LinkedInTab';`)
  - [ ] 1.3 In `src/renderer/src/pages/ContactDetail.tsx` (L532–607), import the new tab, add a `<TabsTrigger value="linkedin">` to the TabsList (L537–564), and a `<TabsContent value="linkedin">` to the tabs section (L577–607). Use i18n key `linkedinTab.tabLabel` for the trigger label.
  - [ ] 1.4 Add new translation keys to `src/renderer/src/i18n/locales/en.json` AND `fr.json` under a new `"linkedinTab": { ... }` namespace. Required keys listed in Dev Notes.

- [ ] **Task 2 — BrowserView lifecycle service in main process** (AC: 3, 4, 5, 6, 11, 12)
  - [ ] 2.1 Create `src/electron/services/linkedinTabBrowserService.ts`. Class `LinkedinTabBrowserService` with methods: `attach(window: BrowserWindow, bounds: Rectangle)`, `detach()`, `destroy()`, `navigate(url: string)`, `isSignedIn(): Promise<boolean>`, `signOut(): Promise<void>`, `getCurrentUrl(): string | null`, `on(event: 'sign-in-detected' | 'navigation', handler)`.
  - [ ] 2.2 Use `WebContentsView` if Electron 30+ is in use (check `package.json`), else fall back to `BrowserView`. Document the choice in a top-of-file comment.
  - [ ] 2.3 Configure `webPreferences`: `partition: 'persist:linkedin-tab'`, `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, NO `preload` script.
  - [ ] 2.4 Implement `isSignedIn()` by reading the `li_at` cookie from `session.fromPartition('persist:linkedin-tab').cookies.get({ name: 'li_at' })`. Return true if the cookie exists and `expirationDate * 1000 > Date.now()`.
  - [ ] 2.5 Listen for navigation via `webContents.on('did-navigate', ...)` and `webContents.on('did-navigate-in-page', ...)`. When the URL matches the logged-in pattern from AC5, emit `sign-in-detected`.
  - [ ] 2.6 Implement `signOut()` via `session.fromPartition('persist:linkedin-tab').clearStorageData({ storages: ['cookies'] })`, then navigate the BrowserView back to `https://www.linkedin.com/login`.
  - [ ] 2.7 Bounds management: on attach, position the view absolutely over the tab body. Hook into `BrowserWindow.on('resize')` to keep bounds in sync. Detach (`window.contentView.removeChildView(view)`) when the user switches contact-detail tabs to prevent the LinkedIn page from rendering over other tabs.

- [ ] **Task 3 — IPC handlers for `kg:linkedin-tab:*`** (AC: 3, 5, 6, 7, 11)
  - [ ] 3.1 Create `src/electron/handlers/migrated/linkedinTabHandlers.ts` (follows the same factory pattern as `src/plugins/linkedin/handlers/linkedinHandlers.ts` L14–26).
  - [ ] 3.2 Channels (kebab-case-with-colons per existing convention):
    - `kg:linkedin-tab:attach` — params: `{ contactId: string, bounds: { x, y, width, height } }`. Calls `service.attach(...)` and either navigates to LinkedIn login (if not signed in) OR emits `sign-in-detected` immediately (if already signed in).
    - `kg:linkedin-tab:detach` — no params. Calls `service.detach()`.
    - `kg:linkedin-tab:destroy` — no params. Calls `service.destroy()` on contact-detail unmount.
    - `kg:linkedin-tab:status` — no params. Returns `{ isSignedIn: boolean, currentUrl: string | null }`.
    - `kg:linkedin-tab:sign-out` — no params. Calls `service.signOut()` and removes the `linkedin_session_connected_at` setting.
    - `kg:linkedin-tab:resize` — params: `{ bounds }`. For window-resize handling.
  - [ ] 3.3 Add Zod schemas to `src/electron/validation/schemas.ts` under a new `linkedinTab` namespace (follows the line 157–167 `linkedIn` namespace pattern).
  - [ ] 3.4 Register handlers via the existing factory mechanism. **Decision point:** since this feature is NOT part of the LinkedIn plugin (Epic 35), register the handlers in `src/electron/handlers/registerHandlers.ts` directly, NOT via the plugin runtime. This keeps Epic 44 cleanly separated from Epic 35. (See "Architecture Decision" in Dev Notes.)

- [ ] **Task 4 — Renderer-side IPC client + tab component logic** (AC: 1, 2, 3, 5, 6, 7, 11)
  - [ ] 4.1 Create `src/renderer/src/ipc/operations/linkedinTabOperations.ts` (mirrors `src/renderer/src/ipc/operations/linkedinOperations.ts`). Wraps the 6 channels as typed async functions.
  - [ ] 4.2 In `LinkedInTab.tsx`:
    - On mount: call `kg:linkedin-tab:status`. If `isSignedIn === false`, render the empty state. If `true`, render the connected-state placeholder.
    - The component renders an absolutely-positioned `<div ref={containerRef} />` whose bounding rect is fed to `kg:linkedin-tab:attach` via `getBoundingClientRect()`.
    - On the contact-detail tab switching away (handled by parent via `value` change), call `kg:linkedin-tab:detach`.
    - On unmount: call `kg:linkedin-tab:destroy`.
    - Listen for an IPC event `linkedin-tab:sign-in-detected` (emit via `event.sender.send(...)` from main process) and re-render to the connected state.
  - [ ] 4.3 On sign-in detection, write the `linkedin_session_connected_at` setting via the existing `kg:settings:set` IPC operation.
  - [ ] 4.4 The connected-state placeholder includes the "Sign out of LinkedIn" button (calls `kg:linkedin-tab:sign-out`).

- [ ] **Task 5 — Tests** (AC: all)
  - [ ] 5.1 Unit test: `tests/unit/electron/linkedinTabBrowserService.test.ts` — mock `BrowserWindow`, `WebContentsView`, `session.fromPartition`. Test sign-in detection on cookie presence, sign-out clears cookies, navigation events emit correctly.
  - [ ] 5.2 Unit test: `tests/unit/renderer/components/ContactDetail/LinkedInTab.test.tsx` — render with mocked IPC; assert empty state when `isSignedIn=false`, connected placeholder when `true`, sign-out button calls the right channel.
  - [ ] 5.3 Integration test for AC6 (persistent session): use Playwright + Electron's `app.getPath('userData')` to launch the app twice, sign in once, confirm second launch skips the empty state. Lives in `tests/e2e/linkedin-tab-persistence.spec.ts`.
  - [ ] 5.4 Add the new translation keys to the test setup at `tests/setup/vitest.setup.ts` (per project memory: i18n test setup needs explicit keys when adding new components).

- [ ] **Task 6 — Documentation hooks** (AC: all)
  - [ ] 6.1 Update `docs/04-specification/patterns/component-patterns.md` if a new "Embedded BrowserView in tab" pattern emerges (only if appropriate — do not create new docs proactively).
  - [ ] 6.2 Add a top-of-file JSDoc block to `linkedinTabBrowserService.ts` explaining the partition isolation and why no `preload` script is used (privacy/security rationale).

## Dev Notes

### Why this story is the foundation

Story 44.1 introduces a brand-new pattern — embedded `BrowserView` in a renderer tab — that no other code in the project uses today. Stories 44.2 and 44.3 build on this exact same `LinkedinTabBrowserService` (44.2 calls `navigate(url)`, 44.3 calls `webContents.executeJavaScript` for the diff). Get the lifecycle and partition isolation right here and the next two stories are 80% wiring.

### Architecture Decision: NOT part of the LinkedIn plugin

Epic 35 extracted `src/plugins/linkedin/` (Chrome-extension data flow, OAuth, deep-link import). Epic 44 is conceptually separate — it's a user-facing browser surface inside contact details, with no shared state, no shared services, no shared API. Mixing the two would force the LinkedIn plugin to load whenever a contact detail opens, defeat the plugin's commercial-license boundary, and bloat the plugin's responsibility surface.

**Implementation decision:** Epic 44 lives outside the plugin runtime. Files go in `src/electron/services/` and `src/electron/handlers/migrated/`, NOT in `src/plugins/linkedin/`. The IPC namespace `kg:linkedin-tab:*` is intentionally distinct from the plugin's `linkedin:*` channels.

### BrowserView vs WebContentsView vs `<webview>`

- `<webview>` tag is **deprecated** by Electron — do not use.
- `BrowserView` is being replaced by `WebContentsView` (Electron 30+). Both work today; `WebContentsView` is the future.
- **Action:** Check `package.json` for the Electron version. If ≥30, use `WebContentsView`. If <30, use `BrowserView`. Document the choice at the top of `linkedinTabBrowserService.ts` and structure the service so the API is identical regardless of which underlying class is used.

### LinkedIn sign-in cookie heuristic

The `li_at` cookie is LinkedIn's primary authentication cookie. It is HTTP-only, secure, and set when the user successfully signs in. Detecting its presence is the standard pattern for "is the user signed in to LinkedIn in this browser context." Validate `expirationDate` to avoid false positives from expired cookies.

Edge case: if LinkedIn changes their cookie name (rare but possible), the connect flow will fail silently. Mitigation: also listen for navigation to a known logged-in URL pattern (AC5). Either signal alone is sufficient to declare "signed in" — use `OR`.

### Privacy and sandbox

The BrowserView **must not** have a `preload` script. Adding one would expose PersonalFLOW's IPC bridge to the LinkedIn renderer, which is unacceptable — the LinkedIn page must run in a fully isolated context. Communication between PersonalFLOW and the BrowserView is one-way: PersonalFLOW reads `webContents.getURL()` and listens to navigation events from the main process. PersonalFLOW does NOT inject anything into the LinkedIn page in Story 44.1. (Story 44.3 will use `webContents.executeJavaScript` in the isolated world for the opt-in diff — that's a separate explicit-consent flow.)

**Why not "auth in the OS browser, reuse the token in the BrowserView"?** Because LinkedIn's web session is cookie-based (`li_at` etc.) and not portable: OAuth tokens cannot become web session cookies, OS browser cookie stores cannot be safely scraped, and Electron BrowserViews cannot mount the OS Chrome cookie jar. Full rationale captured in `epic-44-linkedin-profile-tab.md` → "Auth approach: rejected alternatives". The OAuth + `shell.openExternal()` pattern used in `src/plugins/linkedin/` is the right fit for **Epic 35** (API enrichment) but does not solve **Epic 44** (embedded webview rendering). Don't try to reuse `OAuthRedirectHandler` here.

### Existing patterns to mirror

- **Tab component pattern:** `src/renderer/src/components/ContactDetail/tabs/ContactInfoTab.tsx` (functional component, `useEntity` or similar hook for contact data, returns JSX).
- **IPC handler factory:** `src/electron/handlers/ipcHandlerFactory.ts` (L51+) — `IPCHandlerFactory.register({ channel, schema, rateLimit, handler })`.
- **Plugin handler example:** `src/plugins/linkedin/handlers/linkedinHandlers.ts` (L14–26) shows the `registerXxxHandlers(factory, service, ctx)` shape. Mirror it as `registerLinkedinTabHandlers(factory, service)` — no `ctx` because we're not in a plugin.
- **Renderer IPC client:** `src/renderer/src/ipc/operations/linkedinOperations.ts` shows how to wrap channels as typed async functions.
- **Settings persistence:** existing `kg:settings:set` channel for the `linkedin_session_connected_at` timestamp.

### Required i18n keys (en.json and fr.json)

```json
"linkedinTab": {
  "tabLabel": "LinkedIn",
  "connect": {
    "headline": "Connect your LinkedIn account",
    "explanation": "View this contact's LinkedIn profile inline. You stay signed in across app restarts.",
    "cta": "Connect LinkedIn",
    "privacyNote": "PersonalFLOW never sees your LinkedIn credentials. You sign in directly with LinkedIn in the embedded window."
  },
  "connected": {
    "placeholder": "Connected. Profile loading will be added in the next story.",
    "signOut": "Sign out of LinkedIn"
  },
  "errors": {
    "attachFailed": "Couldn't open the LinkedIn tab. Please try again.",
    "signOutFailed": "Couldn't sign out. Please try again."
  }
}
```

### Files NOT to touch

- `src/plugins/linkedin/**` — Epic 35 plugin code. Don't modify.
- `extensions/linkedin/**` — Chrome extension. Don't modify.
- `src/renderer/src/utils/linkedinEnrichment.ts` — Epic 12 territory.
- `src/electron/oauth/**` — separate OAuth flow for the LinkedIn plugin's deep-link import.

### Project Structure Notes

- New files (verified against existing project structure):
  - `src/renderer/src/components/ContactDetail/tabs/LinkedInTab.tsx`
  - `src/electron/services/linkedinTabBrowserService.ts`
  - `src/electron/handlers/migrated/linkedinTabHandlers.ts`
  - `src/renderer/src/ipc/operations/linkedinTabOperations.ts`
  - `tests/unit/electron/linkedinTabBrowserService.test.ts`
  - `tests/unit/renderer/components/ContactDetail/LinkedInTab.test.tsx`
  - `tests/e2e/linkedin-tab-persistence.spec.ts`
- Modified files:
  - `src/renderer/src/components/ContactDetail/index.ts` (export new tab)
  - `src/renderer/src/pages/ContactDetail.tsx` (register new TabsTrigger + TabsContent)
  - `src/renderer/src/i18n/locales/en.json` (add `linkedinTab` namespace)
  - `src/renderer/src/i18n/locales/fr.json` (add `linkedinTab` namespace, parity)
  - `src/electron/handlers/registerHandlers.ts` (register `kg:linkedin-tab:*` handlers)
  - `src/electron/validation/schemas.ts` (add `linkedinTab` Zod namespace)
  - `tests/setup/vitest.setup.ts` (add new translation keys per project i18n test setup convention)

No detected conflicts with existing project conventions. The new tab follows the established `ContactInfoTab` pattern; the new IPC handlers follow the factory + Zod-schema pattern; the new service file fits the existing main-process service organization.

### Testing Standards Summary

- Unit tests with Vitest + happy-dom (renderer) / Vitest node project (main process).
- Mock `BrowserWindow`, `WebContentsView`/`BrowserView`, `session.fromPartition` for service-layer unit tests.
- E2E test for AC6 uses Playwright (existing `tests/e2e/` pattern).
- Per project memory: when adding new i18n keys to a component, add explicit translations to `tests/setup/vitest.setup.ts` `resources.en.translation` so component tests don't fall through to "key as value" defaults.
- Per project memory: use `globalThis.crypto.randomUUID()` (not `crypto.randomUUID()`) — though Story 44.1 may not need any UUIDs, this applies if you generate any.

### References

- Epic spec: [Source: _bmad-output/planning-artifacts/epics/epic-44-linkedin-profile-tab.md#Story 44.1]
- FR coverage: FR-LT1, FR-LT2, FR-LT3, FR-LT9 [Source: epic-44-linkedin-profile-tab.md#Functional Requirements (FR-LT)]
- NFR compliance: NFR-LT1, NFR-LT2, NFR-LT3, NFR-LT4, NFR-LT5, NFR-LT6, NFR-LT7 [Source: epic-44-linkedin-profile-tab.md#Non-Functional Requirements (NFR-LT)]
- Tab system: [Source: src/renderer/src/pages/ContactDetail.tsx L532–607]
- Tab component pattern: [Source: src/renderer/src/components/ContactDetail/tabs/ContactInfoTab.tsx]
- IPC factory: [Source: src/electron/handlers/ipcHandlerFactory.ts L51, L78]
- Handler factory pattern: [Source: src/plugins/linkedin/handlers/linkedinHandlers.ts L14–26]
- Validation schemas: [Source: src/electron/validation/schemas.ts L157–167]
- i18n locales: [Source: src/renderer/src/i18n/locales/en.json, fr.json]
- Renderer IPC client mirror: [Source: src/renderer/src/ipc/operations/linkedinOperations.ts]
- Project naming + i18n + a11y conventions: [Source: CLAUDE.md "Critical Rules"]
- Electron BrowserView vs WebContentsView: https://www.electronjs.org/docs/latest/api/web-contents-view (verify Electron version in package.json)
- LinkedIn `li_at` cookie: HTTP-only authentication cookie set on successful login; observed standard practice across Electron-based LinkedIn integrations.

## Dev Agent Record

### Agent Model Used

(to be filled by dev agent)

### Debug Log References

(to be filled by dev agent)

### Completion Notes List

(to be filled by dev agent)

### File List

(to be filled by dev agent)
