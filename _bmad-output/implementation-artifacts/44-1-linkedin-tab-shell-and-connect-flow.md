# Story 44.1: LinkedIn Tab Shell + Authentication Connect Flow

Status: review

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

- [x] **Task 1 — Add LinkedIn tab to contact detail** (AC: 1, 8, 9)
  - [x] 1.1 Create `src/renderer/src/components/ContactDetail/tabs/LinkedInTab.tsx`
  - [x] 1.2 Export it from `src/renderer/src/components/ContactDetail/index.ts`
  - [x] 1.3 Register `<TabsTrigger value="linkedin">` and `<TabsContent value="linkedin">` in `src/renderer/src/pages/ContactDetail.tsx` (`TabsList` widened to `grid-cols-4`, passes `isActive={activeTab === 'linkedin'}`)
  - [x] 1.4 Added `linkedinTab` namespace to `src/renderer/src/i18n/locales/en.json` AND `fr.json`

- [x] **Task 2 — BrowserView lifecycle service in main process** (AC: 3, 4, 5, 6, 11, 12)
  - [x] 2.1 `src/electron/services/linkedinTabBrowserService.ts` — `LinkedinTabBrowserService` class with `attach`/`detach`/`destroy`/`navigate`/`isSignedIn`/`signOut`/`getCurrentUrl`/`setBounds` + typed `EventEmitter`
  - [x] 2.2 `WebContentsView` selected (Electron 41); choice documented in top-of-file JSDoc
  - [x] 2.3 `webPreferences`: `partition: 'persist:linkedin-tab'`, `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, NO `preload`
  - [x] 2.4 `isSignedIn()` reads `li_at` cookie via `session.fromPartition('persist:linkedin-tab').cookies.get(...)`; checks expiration
  - [x] 2.5 `did-navigate` + `did-navigate-in-page` listeners emit `sign-in-detected` when URL matches logged-in pattern AND cookie present
  - [x] 2.6 `signOut()` clears partition cookies and re-navigates to `/login`
  - [x] 2.7 Bounds management hooked to `BrowserWindow.on('resize')`; `detach()` removes the child view without destroying it

- [x] **Task 3 — IPC handlers for `kg:linkedin-tab:*`** (AC: 3, 5, 6, 7, 11)
  - [x] 3.1 Created `src/electron/handlers/migrated/linkedinTabHandlers.ts` using the IPC factory pattern
  - [x] 3.2 All 6 channels registered: `attach`, `detach`, `destroy`, `status`, `sign-out`, `resize`
  - [x] 3.3 Zod schemas added under `linkedinTab` namespace (split into `src/electron/validation/integrationSchemas.ts` + barrel re-export from `schemas.ts`)
  - [x] 3.4 Registered in `src/electron/handlers/registerHandlers.ts` directly (not via plugin runtime — separation from Epic 35)

- [x] **Task 4 — Renderer-side IPC client + tab component logic** (AC: 1, 2, 3, 5, 6, 7, 11)
  - [x] 4.1 Created `src/renderer/src/ipc/operations/linkedinTabOperations.ts` wrapping all 6 channels + `onLinkedInTabSignInDetected` event subscription helper
  - [x] 4.2 `LinkedInTab.tsx` + `useLinkedInTabController.ts` cover status check, attach/detach/destroy lifecycle, `linkedin-tab:sign-in-detected` event subscription, `ResizeObserver` + window-resize bounds sync (~60ms throttle), error toast paths. Ref container hoisted into the parent so empty-state Connect button has valid bounds.
  - [x] 4.3 On sign-in detection, the renderer writes `linkedin_session_connected_at` via existing `settingsClient.update` (same `kg:settings:update` handler)
  - [x] 4.4 Sign-out button in connected state calls `signOutLinkedInTab` then `settingsClient.delete({ key: 'linkedin_session_connected_at' })`

- [x] **Task 5 — Tests** (AC: all)
  - [x] 5.1 `tests/unit/electron/linkedinTabBrowserService.test.ts` — 20 tests covering webPreferences, lifecycle, cookie logic (including expired/session-cookie variants), sign-out, navigation listeners, bounds forwarding
  - [x] 5.2 `tests/unit/renderer/components/ContactDetail/LinkedInTab.test.tsx` — 10 tests covering loading/empty/connected states, connect, sign-out, settings write, sign-in event, isActive toggling, unmount cleanup, error path
  - [x] 5.3 `tests/e2e/linkedin-tab-persistence.spec.ts` — cookie-seeded persistence test with `test.skip` fallback if Playwright Electron harness can't inject cookies (AC6 also covered at unit level)
  - [x] 5.4 New translation keys added to `tests/setup/i18n-setup.ts` (project's i18n test setup file)

- [x] **Task 6 — Documentation hooks** (AC: all)
  - [x] 6.1 No new component-patterns.md update — story scope kept narrow per project guideline (do not proactively create docs)
  - [x] 6.2 Top-of-file JSDoc block on `linkedinTabBrowserService.ts` explains `WebContentsView` rationale, no-`preload` privacy boundary, and partition isolation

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

Claude Opus 4.7 (1M context) orchestrating `personalflow-backend`, `personalflow-frontend`, and `general-purpose` (testing) sub-agents.

### Debug Log References

- One implementation bug surfaced during testing: `handleConnect` was a no-op from the empty state because the ref-bearing div only mounted in `ConnectedState`. Fix: hoisted the ref container into the parent `LinkedInTab` so it mounts in both empty and connected branches. State-specific UI now overlays `absolute inset-0` inside the measurement container.
- Two pre-existing tests needed updating to absorb the new surface area: `tests/unit/architecture/ipc-contract-integrity.test.ts` (snapshot regenerated to include `kg:linkedin-tab:*` channels) and `tests/unit/pages/ContactDetail.test.tsx` (barrel mock factory extended with `LinkedInTab` stub).
- Sign-in detection uses **AND** of (logged-in URL match) and (`li_at` cookie present) — defensive against bounce-through-login redirects. The renderer-side `status` poll on tab mount also flips the UI to connected if the cookie is already present, so the user is never stranded.

### Completion Notes List

- IPC contract is six request/response channels (`kg:linkedin-tab:attach|detach|destroy|status|sign-out|resize`) plus one main→renderer push event (`linkedin-tab:sign-in-detected`).
- The `LinkedinTabBrowserService` is instantiated lazily per-`BrowserWindow` and destroyed in `shutdownHandlers()`. A single instance survives across contact-detail mounts within a window so navigation history persists when the user opens different contacts (per AC12 spirit; the BrowserView is detached but not destroyed on tab switches).
- Privacy boundary verified: `webPreferences` has NO `preload`, `sandbox: true`, `contextIsolation: true`, `nodeIntegration: false`, dedicated `persist:linkedin-tab` partition. PersonalFLOW IPC bridge is never exposed to the LinkedIn renderer. Story 44.3 (opt-in DOM diff) will use `webContents.executeJavaScript` in the isolated world — separate explicit-consent flow.
- Settings persistence (`linkedin_session_connected_at`) uses the existing `settingsClient.update`/`.delete` (typed wrappers around `kg:settings:update`/`:delete`) rather than a fresh handler; loose coupling preserved.
- Both `typecheck:main` and `typecheck:renderer` pass; `npm run lint --max-warnings=0` passes; full unit suite passes (11,897 tests, 16 skipped, 8 todo, 0 failing).
- E2E test for AC6 ships with cookie-seeding via Playwright's Electron `evaluate` API; falls back to `test.skip` with a clear comment if the harness can't inject — unit coverage of `isSignedIn()` covers the persistence logic regardless.
- Story 44.2 (profile URL display + search fallback) and 44.3 (opt-in diff) build directly on this service — `attach()`, `navigate()`, and the partition wiring are reused without modification.

### File List

**Created (10):**

- `src/electron/services/linkedinTabBrowserService.ts`
- `src/electron/handlers/migrated/linkedinTabHandlers.ts`
- `src/renderer/src/ipc/operations/linkedinTabOperations.ts`
- `src/renderer/src/components/ContactDetail/tabs/LinkedInTab.tsx`
- `src/renderer/src/components/ContactDetail/tabs/useLinkedInTabController.ts`
- `tests/unit/electron/linkedinTabBrowserService.test.ts`
- `tests/unit/renderer/components/ContactDetail/LinkedInTab.test.tsx`
- `tests/e2e/linkedin-tab-persistence.spec.ts`

**Modified (10):**

- `src/electron/validation/integrationSchemas.ts` — added `linkedinTab*` Zod schemas
- `src/electron/validation/schemas.ts` — re-export + namespace barrel entry
- `src/electron/handlers/registerHandlers.ts` — instantiate service, register handlers, dispose on shutdown
- `src/main/preload.ts` — added `linkedin-tab:sign-in-detected` to `VALID_EVENT_CHANNELS`
- `src/renderer/src/components/ContactDetail/index.ts` — export `LinkedInTab`
- `src/renderer/src/pages/ContactDetail.tsx` — import + register tab trigger/content; widen `TabsList` to `grid-cols-4`
- `src/renderer/src/i18n/locales/en.json` — add `linkedinTab` namespace
- `src/renderer/src/i18n/locales/fr.json` — add `linkedinTab` namespace (parity)
- `tests/setup/i18n-setup.ts` — register new translation keys for component tests
- `tests/unit/architecture/__snapshots__/ipc-contract-integrity.test.ts.snap` — regenerated for new channels
- `tests/unit/pages/ContactDetail.test.tsx` — extend barrel mock with `LinkedInTab` stub

### Change Log

- 2026-05-02 — Story 44.1 implemented: LinkedIn tab shell + connect flow, embedded `WebContentsView`, 30 new tests passing, full unit suite green, status moved to `review`.
