# Network Allowlist Enforcement

**Status**: Implemented
**Date**: 2026-08-02
**Relates to**: Story 6-11 (No Third-Party Data Transmission), Story 6-10 (No Telemetry by Default)

## Problem

`NetworkAllowlistService` defined `ALLOWED_DOMAINS` as "the ONLY legitimate outbound
connections", and the Privacy panel presents that list to the user as the app's network
commitment. Nothing enforced it.

`verifyRequest()` existed but had exactly two callers, both IPC handlers that answer
questions for the UI. No code path consulted it before opening a connection, so the list
documented an intention rather than describing a constraint.

Three further gaps made the stated commitment inaccurate:

1. **A second, drifting copy of the policy.** `windowManager.setupCSP()` built its
   `connect-src` from a hardcoded literal array rather than from `getAllowedDomains()`.
   The two lists had already diverged.
2. **The allowlist did not describe the app.** Live features called hosts absent from it:
   `api.linkedin.com`, `www.linkedin.com`, `graph.microsoft.com`,
   `login.microsoftonline.com`, `api.openai.com`, `api.mistral.ai`.
3. **Remote fonts on every launch.** `src/renderer/index.html` carried `preconnect` hints
   to `fonts.googleapis.com`, `fonts.gstatic.com`, `cdnjs.cloudflare.com` and `rsms.me`,
   and `src/renderer/public/theme-init.js` injected `<link rel="stylesheet">` elements for
   Google Fonts and Font Awesome at startup. A local-first, privacy-focused app announced
   every launch to Google and Cloudflare before showing a single contact.

   Worth recording how this was nearly missed. An audit grepped the stylesheets for
   `@font-face`, `@import` and `url(https://…)`, found nothing, and concluded no remote
   font was loaded — but the loader is JavaScript, and the index.html comment describing
   it (*"load fonts through JavaScript to avoid CSP issues"*) was dismissed as vestigial.
   The grep proved "no remote fonts **declared in CSS**", not "no remote fonts". Removing
   the CSP hosts on that false premise broke the app's typography and failed two E2E
   shards on `connect-src` violations — the links set `crossOrigin='anonymous'`, so a
   blocked stylesheet reports against `connect-src`, not `style-src`, which made the error
   look unrelated to fonts.

   Resolution: **the fonts are self-hosted.** Rethink Sans and Hedvig Letters Serif (both
   SIL OFL 1.1) ship in `src/renderer/src/assets/fonts/`, declared by
   `src/renderer/src/styles/fonts.css` and bundled by Vite, which emits relative asset
   paths that resolve under `file://` in the packaged app. Font Awesome was deleted rather
   than vendored: the app renders icons with `lucide-react` and used no `fa-*` class
   anywhere. No font host appears in the allowlist, because nothing is fetched.

## The two layers are not interchangeable

`session.webRequest` intercepts Chromium's network stack: renderer `fetch`, images,
stylesheets, and the embedded LinkedIn tab.

It does **not** see Node. Gmail, LinkedIn's API, Microsoft Graph, Google Calendar, OAuth
token exchange, Opik and the AI providers all call out from the main process, which never
touches Chromium's stack. A session hook alone would enforce the policy precisely where
no sensitive data flows.

Wrapping `globalThis.fetch` covers the main process completely: every outbound call in
`src/services/**`, `src/electron/**` and `src/plugins/**` uses bare `fetch` or
`globalThis.fetch`. There are no direct `https.request` or axios callers.

## Design

### One policy object, three consumers

`NetworkAllowlistService` remains the single source of truth and gains `toCspSources()`.
The session guard, the Node guard and the CSP all derive from it, so the policy cannot
drift out of sync with itself again.

### `src/electron/security/networkGuard.ts`

The guard lives under `src/electron/` rather than beside the policy: the session
installer needs Electron's `Session` type, and only two files in `src/services/**` import
`electron` today. Keeping enforcement in the Electron layer leaves the policy module
framework-free and preserves the dependency direction (electron → services).

Two installers over the same `verifyRequest()`:

- **`installSessionGuard(session)`** — registers
  `webRequest.onBeforeRequest({ urls: ['<all_urls>'] })`. Non-http(s) schemes (`file:`,
  `devtools:`, `blob:`, `data:`, `chrome-extension:`) pass untouched; everything else is
  checked and cancelled on a miss. Idempotent per session via a `WeakSet`, because
  `setupCSP()` runs on every window creation.
- **`installNodeGuard()`** — wraps `globalThis.fetch` exactly once. A non-allowlisted
  origin throws `NetworkPolicyError` before the request opens.

### Wiring

- `installNodeGuard()` runs early in `app.whenReady()`, before service initialization, so
  plugin traffic is covered from the first call.
- `installSessionGuard()` runs on `defaultSession` during window creation, and on the
  `persist:linkedin-tab` partition where that session is created.

### Allowlist additions

Enforcement is only safe once the list describes what the app legitimately does:

| Domain                     | Purpose                                       | requires_consent |
| -------------------------- | --------------------------------------------- | ---------------- |
| `*.linkedin.com`           | LinkedIn profile capture and API              | yes              |
| `*.licdn.com`              | LinkedIn's asset CDN, used by the embedded tab | yes             |
| `graph.microsoft.com`      | Outlook / Microsoft calendar sync             | yes              |
| `login.microsoftonline.com`| Microsoft OAuth authentication                | yes              |
| `api.anthropic.com`        | Anthropic provider, only with a user-supplied key | yes           |
| `api.openai.com`           | OpenAI provider, only with a user-supplied key | yes              |
| `api.mistral.ai`           | Mistral provider, only with a user-supplied key| yes              |

`api.anthropic.com` was missed in the initial survey and surfaced only when the
host-coverage test enumerated every host in `src/**` — which is the argument for that
test existing.

The four `preconnect` hints are removed, along with the font/CDN hosts in `style-src` and
`font-src` that nothing used.

### Failure is loud

A blocked Node call throws `NetworkPolicyError` naming the host and pointing at this
allowlist; callers already wrap `fetch` in `try/catch`, so it surfaces as an ordinary
integration failure. A blocked Chromium request is cancelled and logged at `warn`.
Nothing is dropped silently.

## Testing

- Guard decisions per URL and scheme, including the non-http(s) passthrough.
- Idempotence of both installers.
- The `fetch` wrapper's throw and pass paths, and that it forwards arguments unchanged.
- CSP sources derive from `getAllowedDomains()`.
- **Host coverage**: a test scans `src/**` for hardcoded `https://` hosts and fails when
  one is neither allowlisted nor explicitly exempted. This is what keeps the list honest
  as the app grows — without it, the next integration silently re-opens the gap.
  Exemptions (external links handed to `shell.openExternal`, documentation URLs, fixture
  domains) each carry a written reason.

  Three traps this test has to avoid, all of which would make it pass while checking
  nothing: `fs` and `path` are globally mocked in the vitest setup, so it must
  `vi.importActual` them; it asserts a minimum host count, so a scan that silently finds
  nothing fails loudly instead of reporting success; and it scans `.js` as well as
  `.ts`/`.tsx`, because the Google Fonts and Font Awesome leak lived in
  `public/theme-init.js` and a TypeScript-only scan walked straight past it.

`*.licdn.com` is worth calling out: the embedded LinkedIn tab is a real browser session,
and LinkedIn serves its images, scripts and styles from that CDN. Guarding the partition
without it would leave the tab rendering broken — a failure mode no unit test sees, so the
embedded tab needs a manual smoke test after any change here.

## Known gaps

- `electron-updater` issues requests through Node's `https` module rather than `fetch`, so
  the Node guard does not cover it. It targets `github.com`, which is allowlisted.
- A future `axios` or `https.request` caller would bypass the `fetch` wrapper. The
  host-coverage test is the backstop that surfaces it.

## Adding a domain

Add an entry to `ALLOWED_DOMAINS` in `NetworkAllowlistService.ts` with a purpose, an i18n
`purpose_key` (defined in `en.json` and `fr.json`), a category, and an honest
`requires_consent`. Update the size assertion in the allowlist test. Both guards and the
CSP pick it up automatically.
