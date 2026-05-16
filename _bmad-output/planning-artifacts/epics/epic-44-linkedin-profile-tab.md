---
epicNumber: 44
title: 'LinkedIn Profile Tab in Contact Details'
status: 'draft'
dependencies: []
relatedEpics:
  - 12 # LinkedIn Enrichment (separate concern: public-data extraction)
  - 35 # LinkedIn Plugin Extraction (separate concern: connector packaging)
sourceFile: 'authored 2026-04-26 from user request'
authoredAt: '2026-04-26'
---

## Epic 44: LinkedIn Profile Tab in Contact Details

Users can open a contact and view that contact's LinkedIn profile inline as a tab in the contact-detail view, signed in with their own private LinkedIn account through an embedded Electron browser session. If the contact has no stored LinkedIn URL, the tab offers a one-click search by first name + last name + company. After viewing a profile, the user can opt in to a one-shot diff that flags differences between the LinkedIn profile and the stored contact (company, job title) and offers to update the contact entity.

**FRs covered:** FR-LT1 through FR-LT12
**NFRs:** NFR-LT1 (privacy: display-only browser session, no automatic data extraction), NFR-LT2 (session persistence via dedicated Electron partition), NFR-LT3 (i18n via `useTranslation()`), NFR-LT4 (a11y: keyboard-navigable tab, focus management, screen reader compatible), NFR-LT5 (additive — no changes to existing 7 services / 3 KG tables / existing IPC handlers), NFR-LT6 (snake_case backend / camelCase frontend), NFR-LT7 (sandboxed BrowserView with `contextIsolation: true`, `nodeIntegration: false`)
**Hard dependencies:** None
**Related epics:** Epic 12 (LinkedIn Enrichment — distinct: public-data API/scrape path), Epic 35 (LinkedIn Plugin Extraction — distinct: connector runtime packaging). This epic is a separate user-facing browser surface and does NOT consume or extend either of those.

### Design Principles

1. **Display-only by default.** The embedded LinkedIn session renders the page; PersonalFLOW does not read or extract DOM content automatically. Diff-and-update is an explicit, user-initiated action.
2. **User's own LinkedIn session.** Authentication happens in the embedded browser the same way it would in Chrome — LinkedIn email/password (or SSO) entered into LinkedIn's own login page. PersonalFLOW never sees, stores, or proxies credentials.
3. **Session sandboxing.** The LinkedIn session uses a dedicated Electron partition (`persist:linkedin-tab`) isolated from PersonalFLOW's own Electron session and from other webviews. Sandboxed renderer with no Node integration.
4. **Search is a hint, not a guarantee.** When no LinkedIn URL is stored, the tab opens a LinkedIn search URL pre-filled with the contact's name + company. The user picks the right profile from LinkedIn's own results — PersonalFLOW does not auto-pick.
5. **Diff is opt-in and one-shot.** Reading profile fields for comparison happens only when the user clicks "Check for updates" on the currently-displayed profile. No background extraction, no continuous polling.
6. **Confirmation always.** Differences are shown in a preview card with field-level toggles. Updates apply only on explicit user confirm. KG observations record both old and new values with `linkedin_diff_2026-04-26` source provenance.

---

### Story 44.1: LinkedIn Tab Shell + Authentication Connect Flow

As a PersonalFLOW user,
I want a LinkedIn tab in the contact detail view that prompts me to connect my LinkedIn account on first use,
So that I can sign in once with my own LinkedIn credentials and view contacts' profiles inline without leaving the app.

**FRs covered:** FR-LT1, FR-LT2, FR-LT3, FR-LT9
**Depends on:** None (standalone vertical slice — uses existing contact-detail UI)

**Acceptance Criteria:**

**Given** the user opens any contact's detail view
**When** the contact-detail tabs render
**Then** a "LinkedIn" tab appears alongside existing tabs (Overview, Notes, Network, etc.) (FR-LT1)
**And** the tab is positioned per the contact-detail tab convention (after existing tabs, before any future-only tabs) and uses i18n key `contactDetail.tabs.linkedin` (NFR-LT3)
**And** the tab is keyboard-reachable via the existing tab-list ARIA pattern (NFR-LT4)

**Given** the user has never connected LinkedIn before (no persistent session cookies for `persist:linkedin-tab` exist)
**When** they click the LinkedIn tab
**Then** the tab body shows a "Connect your LinkedIn account" empty state with: a brief explanation, a primary "Connect LinkedIn" button (i18n key `linkedinTab.connect.cta`), and a privacy note explaining that PersonalFLOW never sees the user's credentials (FR-LT9)
**And** clicking "Connect LinkedIn" opens an embedded Electron BrowserView pointed at `https://www.linkedin.com/login`
**And** the BrowserView uses session partition `persist:linkedin-tab` (NFR-LT2), `contextIsolation: true`, `nodeIntegration: false`, sandboxed (NFR-LT7)

**Given** the user signs in to LinkedIn inside the embedded browser (including any 2FA / SSO flow LinkedIn requires)
**When** LinkedIn redirects to a logged-in URL (e.g. `linkedin.com/feed`)
**Then** the connect flow detects the signed-in state by inspecting the partition's cookies (presence of `li_at` cookie) (FR-LT2)
**And** the empty state is replaced with the normal LinkedIn tab UI (search prompt or profile view per Stories 44.2/44.3)
**And** a `linkedin_session_connected_at` Setting entity is recorded (timestamp only, no profile data)

**Given** the user has previously connected LinkedIn (persistent session exists)
**When** they reopen the app on a new launch and click the LinkedIn tab
**Then** the persistent session is restored automatically — the user is NOT re-prompted to log in (NFR-LT2)
**And** the "Connect LinkedIn" empty state is bypassed entirely

**Given** any user-facing string in the tab, empty state, connect button, or privacy note
**When** rendered
**Then** it uses `useTranslation()` (NFR-LT3) — no hardcoded strings
**And** the connect button has a clear accessible name (NFR-LT4)

**Given** the new LinkedIn tab UI
**When** implemented
**Then** the tab component lives at `src/renderer/src/components/ContactDetail/tabs/LinkedInTab.tsx` (camelCase frontend per NFR-LT6)
**And** the BrowserView management (creation, partition config, lifecycle) lives in a new main-process module `src/electron/services/linkedinTabBrowserService.ts` (snake_case-style file but service class TypeScript convention)
**And** new IPC channels are added under `kg:linkedin-tab:*` (e.g. `kg:linkedin-tab:connect`, `kg:linkedin-tab:status`) — no existing channels are modified (NFR-LT5)

---

### Story 44.2: Profile-URL-Based Display + Search Fallback

As a PersonalFLOW user,
I want the LinkedIn tab to load the contact's stored LinkedIn URL if one exists, and otherwise open a LinkedIn search pre-filled with the contact's name and company,
So that I can find and view the right LinkedIn profile in one or two clicks without typing anything.

**FRs covered:** FR-LT4, FR-LT5, FR-LT6
**Depends on:** Story 44.1 (tab shell + connected session)

**Acceptance Criteria:**

**Given** the user has a connected LinkedIn session (Story 44.1) AND opens a contact whose entity has a `linkedin_url` field populated
**When** they click the LinkedIn tab
**Then** within the BrowserView, LinkedIn's profile page at the stored URL loads directly (FR-LT4)
**And** the URL is loaded as-is, with no rewriting beyond canonicalisation (e.g. ensuring `https://` prefix and trailing slash hygiene)

**Given** the user opens a contact with NO `linkedin_url` field populated
**When** they click the LinkedIn tab
**Then** the BrowserView loads a LinkedIn search URL of the form `https://www.linkedin.com/search/results/people/?keywords=<first>+<last>+<company>` (FR-LT5)
**And** the search keywords use the contact's `first_name`, `last_name`, and the company name from the most recent active employment relation (or omit the company if none exists)
**And** the keywords are URL-encoded (handles spaces, accents, apostrophes correctly)

**Given** the BrowserView shows LinkedIn search results
**When** the user clicks a profile in LinkedIn's own results UI
**Then** LinkedIn navigates the BrowserView to that profile (default LinkedIn behaviour — PersonalFLOW does not interfere)
**And** the LinkedIn tab UI surfaces a "Save this URL to contact" affordance positioned outside the BrowserView (in the surrounding tab chrome) (FR-LT6)
**And** clicking "Save this URL to contact" reads the BrowserView's current URL via `webContents.getURL()`, validates it matches the LinkedIn profile URL pattern (`/^https://(?:www\.)?linkedin\.com/in/[^/?#]+/?$/`), and persists it to the contact's `linkedin_url` field via the existing `kg:entity:update` channel
**And** an observation is recorded on the contact entity: `linkedin_url linked from LinkedIn search on 2026-04-26 by user`

**Given** the contact has both a `linkedin_url` AND the user wants to re-search
**When** they click a "Search instead" button in the tab chrome
**Then** the BrowserView navigates to the search URL (FR-LT5 fallback path)
**And** the user can pick a different profile and re-save (overwriting the stored URL only after confirmation modal — destructive action protection)

**Given** the user navigates within LinkedIn (clicks links inside the BrowserView)
**When** the URL changes
**Then** the URL change does NOT automatically save to the contact — saving is always explicit via the "Save this URL to contact" action
**And** the surrounding tab chrome reflects the current URL (e.g. a small "current page: linkedin.com/in/jane-doe" indicator)

**Given** the user-facing chrome around the BrowserView (tab buttons, "Save URL" button, "Search instead" button, current-URL indicator)
**When** rendered
**Then** all strings use `useTranslation()` (NFR-LT3) and all buttons have accessible names (NFR-LT4)
**And** focus management correctly returns focus to the chrome buttons when the user Tabs out of the BrowserView (NFR-LT4)

---

### Story 44.3: Opt-In Diff & Update Contact from Profile

As a PersonalFLOW user,
I want to click "Check for updates" while viewing a contact's LinkedIn profile and see a side-by-side diff of company and job title between LinkedIn and my contact record,
So that I can keep my contact's most important career fields current with one explicit confirmation.

**FRs covered:** FR-LT7, FR-LT8, FR-LT10, FR-LT11, FR-LT12
**Depends on:** Stories 44.1 (connected session) and 44.2 (profile loaded in BrowserView)

**Acceptance Criteria:**

**Given** the BrowserView is currently displaying a LinkedIn profile page (URL matches `/^https://(?:www\.)?linkedin\.com/in/[^/?#]+/?$/`)
**When** the surrounding tab chrome is rendered
**Then** a "Check for updates" button is visible and enabled (FR-LT7)
**And** the button has an i18n label (e.g. `linkedinTab.checkUpdates.cta`) and an accessible name (NFR-LT3, NFR-LT4)
**And** the button is disabled (with tooltip explaining why) when the BrowserView is on a non-profile URL (search results, feed, etc.)

**Given** the user clicks "Check for updates"
**When** the diff runs
**Then** PersonalFLOW reads ONLY the visible profile fields needed for the diff: current company name and current job title (FR-LT8)
**And** field reading happens via a one-shot `webContents.executeJavaScript` call against a narrow, pre-defined set of LinkedIn DOM selectors — no broader extraction, no scraping of activity, posts, connections, or other PII (NFR-LT1)
**And** if LinkedIn's DOM has changed and selectors fail, the user sees a clear error: "Couldn't read profile fields — LinkedIn may have updated their layout. Update manually instead." (no silent failure)

**Given** company and job title were successfully read from the profile
**When** PersonalFLOW computes the diff
**Then** it compares against the contact's most recent active employment relation (`works_at` with `is_current = 1`)
**And** field-by-field differences are computed: `company` (LinkedIn vs stored), `job_title` (LinkedIn vs stored)
**And** the comparison is case-insensitive, whitespace-trimmed, and treats null/empty as "no value" rather than as a difference

**Given** at least one field differs
**When** the diff result is shown
**Then** a preview card renders with: contact's current value, LinkedIn value, a per-field toggle (default: ON for changed fields), and a primary "Apply selected updates" action (FR-LT10)
**And** the preview card surfaces both fields side-by-side, labelled clearly with provenance ("from your contact record" vs "from LinkedIn profile loaded just now")
**And** the user can deselect any field before applying

**Given** no fields differ
**When** the diff completes
**Then** the preview card shows "Contact is up to date with LinkedIn" (i18n) and dismisses gracefully — no destructive action required
**And** the timestamp of the most recent successful "no diff" check is stored as an observation on the contact (`linkedin_diff_checked_at`) for future reference

**Given** the user clicks "Apply selected updates" with one or more fields toggled ON
**When** updates are applied
**Then** for the company field: if the LinkedIn company differs from the current `works_at` target, a new employment relation is created (existing `is_current=1` relation is set to `is_current=0` with `valid_to = now`, new relation is created with `is_current=1` and `valid_from = now`) — preserving career history per existing Epic 1 patterns (FR-LT11)
**And** for the job title field: the title is updated on the new (or existing if company unchanged) employment relation
**And** every applied change emits an observation on the contact AND on the relation, with `source: 'linkedin_diff_2026-04-26T<timestamp>'` and the original stored value captured for audit (FR-LT12)
**And** the change goes through the existing `kg:entity:update` and `kg:relation:create` IPC channels — no new write paths bypass the existing service layer (NFR-LT5)

**Given** the user dismisses the diff card without applying
**When** dismissed
**Then** no observations are written, no entity is modified
**And** a "diff dismissed" event is logged to the local audit log only (no observation on the contact)

**Given** the diff has been applied
**When** complete
**Then** the contact-detail view re-renders to reflect the new values (existing reactive subscription pattern handles this)
**And** the LinkedIn tab remains on the same profile URL — no auto-navigation away
**And** the user can re-run "Check for updates" later; the new diff will show no changes for fields just applied

---

## Out of scope for Epic 44

Documented explicitly to keep this epic small and to flag follow-up work:

- **Bulk LinkedIn scan across all contacts** — out of scope. Single-contact, user-initiated only. A future epic could add bulk diff if proven valuable.
- **Continuous background polling for LinkedIn changes** — out of scope. Display-only + opt-in diff is the privacy boundary for V1.
- **Extracting fields beyond company and job title** (location, headline, photo, education) — out of scope for V1. Add as a follow-up story if user feedback demands it.
- **LinkedIn-aware deduplication or contact-import suggestions** — that's Epic 12's territory (LinkedIn Enrichment via public data).
- **Sharing the embedded session with the existing LinkedIn Chrome extension** (`extensions/linkedin/`) — separate sessions by design. The extension uses the user's own Chrome; this epic uses an in-app Electron browser.
- **Storing LinkedIn cookies or auth tokens in PersonalFLOW's encrypted DB** — never. The Electron partition stores cookies in its own protected location managed by Chromium; PersonalFLOW does not read or persist them through its services.

---

## Auth approach: rejected alternatives

Investigated 2026-04-27. The question came up: could we authenticate in the user's default OS browser and reuse "the token" inside the embedded BrowserView, similar to how Epic 35's LinkedIn plugin uses `shell.openExternal()` + RFC 8252 OAuth callback? Conclusion: **no — this works for OAuth API integrations, but not for cookie-based webview rendering.** The reasoning, captured here so the question doesn't get re-litigated:

- **OAuth tokens cannot become web session cookies.** LinkedIn's OAuth access tokens authorize `api.linkedin.com/v2/*` calls. The www.linkedin.com frontend does not consume OAuth tokens — it consumes a separate set of cookies (`li_at`, `JSESSIONID`, `bcookie`, `bscookie`, `lidc`) issued only by an actual sign-in inside a browser context. There is no LinkedIn endpoint that trades an OAuth token for a session cookie. This is intentional design: every major social platform isolates web sessions from API authorization.
- **Reading cookies out of the OS Chrome/Safari/Firefox cookie store** is technically possible (decrypt the SQLite store via OS keychain) but is hostile behaviour: triggers keychain prompts that look like credential theft, only works for one specific browser at a time, breaks every time browsers harden cookie storage (Chrome 127+ App-Bound Encryption already restricts this), and would fail app-store notarization.
- **Custom-protocol redirects cannot carry linkedin.com cookies** to a domain we control — browser domain isolation prevents cross-domain cookie setting by design.
- **Electron BrowserViews cannot share cookie storage with the OS browser.** They are separate Chromium process trees with isolated `Session`s; there is no API to mount Chrome.app's cookie jar into an Electron `session.fromPartition(...)`.
- **Auth-handoff theatre** (sign in to OS browser, then BrowserView prompts again) is misleading UX with strictly higher friction than just signing in inside the BrowserView once.
- **Dropping the embedded view and using LinkedIn's API instead** doesn't work because LinkedIn's public API only returns the _authenticated user's own_ profile via `r_liteprofile`/`r_emailaddress`. Reading a contact's profile data requires partner-only Marketing Developer Platform / Talent Solutions access, gated behind business approval and contract minimums incompatible with a personal contacts CRM.

The chosen approach (sign-in inside the embedded BrowserView with persistent partition `persist:linkedin-tab`) is the same pattern Slack desktop, Discord, Signal, Notion, and every other Electron app with an authenticated webview uses. It delivers the user-perceived "sign in once, stays signed in across restarts" outcome via `session.fromPartition('persist:linkedin-tab')`.

The OAuth + system-browser pattern remains the right fit for **Epic 35** (LinkedIn plugin's API enrichment flow) — but Epic 44 is a different problem class.

---

## Functional Requirements (FR-LT)

| ID      | Requirement                                                                                                                                                                                    |
| ------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| FR-LT1  | A "LinkedIn" tab is added to the contact detail view alongside existing tabs                                                                                                                   |
| FR-LT2  | The LinkedIn tab uses an Electron BrowserView with a dedicated persistent session partition (`persist:linkedin-tab`) so users log in once and stay signed in across app restarts               |
| FR-LT3  | When no persistent session exists, the tab shows a "Connect your LinkedIn account" empty state with explicit user-initiated connect action                                                     |
| FR-LT4  | If the contact has a stored `linkedin_url`, the BrowserView loads it directly                                                                                                                  |
| FR-LT5  | If the contact has no `linkedin_url`, the BrowserView loads a LinkedIn people-search URL pre-filled with the contact's first name + last name + current company                                |
| FR-LT6  | The tab chrome offers a "Save this URL to contact" action that persists the BrowserView's current URL to the contact's `linkedin_url` field after validating the URL pattern                   |
| FR-LT7  | A "Check for updates" action is offered in the tab chrome, enabled only when the BrowserView is on a LinkedIn profile URL                                                                      |
| FR-LT8  | "Check for updates" reads ONLY company and job title from the visible profile via a one-shot, narrow DOM-selector script — no other fields, no scraping                                        |
| FR-LT9  | The connect flow shows a clear privacy note explaining that PersonalFLOW never sees the user's LinkedIn credentials                                                                            |
| FR-LT10 | Differences between LinkedIn and the stored contact are surfaced in a preview card with per-field toggles defaulted to ON for changed fields                                                   |
| FR-LT11 | Applying a company change creates a new employment relation per existing Epic 1 career-history patterns (`is_current` flip + `valid_to`/`valid_from`) — never destructive overwrite of history |
| FR-LT12 | Every applied diff change emits observations on the contact and relation with `source: 'linkedin_diff_<timestamp>'` and the prior value captured for audit                                     |

## Non-Functional Requirements (NFR-LT)

| ID      | Requirement                                                                                                                                                                                   |
| ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| NFR-LT1 | Privacy: display-only browser session by default. No automatic data extraction. Diff is opt-in, narrow, one-shot.                                                                             |
| NFR-LT2 | Session persistence via `session.fromPartition('persist:linkedin-tab')`. Cookies/localStorage isolated from PersonalFLOW's own session and from other webviews.                               |
| NFR-LT3 | All user-facing strings use `useTranslation()` — no hardcoded text.                                                                                                                           |
| NFR-LT4 | Accessibility: tab-list ARIA pattern, keyboard-navigable controls, focus management when entering/leaving the BrowserView, all icon-only buttons have `aria-label`, screen reader compatible. |
| NFR-LT5 | Additive architecture: no modifications to existing 7 services / 3 KG tables / existing IPC handlers. Only new services and `kg:linkedin-tab:*` channels.                                     |
| NFR-LT6 | Naming: snake_case in backend, camelCase in frontend per existing conventions.                                                                                                                |
| NFR-LT7 | Sandboxed BrowserView: `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, no `webPreferences.preload` exposing privileged APIs to the LinkedIn renderer.                    |

## Architecture notes (for implementation phase)

- BrowserView vs `<webview>`: prefer `BrowserView` (or `WebContentsView` if on Electron 30+) since it gives main-process control over partition + lifecycle and avoids the deprecated `<webview>` tag's quirks.
- Partition string: `persist:linkedin-tab` (the `persist:` prefix is what makes it survive restarts; everything after is the partition name).
- DOM selector strategy for FR-LT8: store selectors in a single config file (`src/electron/services/linkedinDomSelectors.ts`) so when LinkedIn changes their layout, fix is one file. Selectors should target `[data-test-id]` attributes if available; fall back to semantic HTML (`h1`, `[aria-label="Current position"]`, etc.). Document the selector set in the file's header comment.
- Career history changes (FR-LT11) MUST go through the existing employment relation pattern (Epic 1) — do not invent a new write path.
- Cookies and credentials NEVER touch PersonalFLOW's encrypted DB. Chromium handles partition cookie storage in `app.getPath('userData')/Partitions/linkedin-tab/`; that's by design and out of PersonalFLOW's service layer.
- `webContents.executeJavaScript` for FR-LT8 must use the `userGesture: true` parameter and run in the isolated world to avoid leaking PersonalFLOW context into the LinkedIn page.
