# LinkedIn Chrome Extension — Contract E2E

Contract-level Playwright suite for the LinkedIn Chrome extension.

Loads the real unpacked extension into headed Chromium, runs the real local
HTTP server against an in-memory Knowledge Graph, replays fixture Voyager
responses, and asserts the full capture/save path without touching
linkedin.com.

## Run

```bash
npm run test:e2e:extension           # headed (Chromium MV3 requires headed)
npm run test:e2e:extension:headed    # alias
```

## Layout

- `linkedin-capture.spec.ts` — the 4 contract tests
- `fixtures/extension.fixture.ts` — Playwright fixtures (server harness,
  persistent Chromium context, routed fake linkedin.com endpoints)
- `fixtures/linkedin-profile/` — static HTML + Voyager JSON fixtures
- `helpers/build-extension.ts` — copies `extensions/linkedin/` to `.build/`
  and patches manifest + content scripts so they match `http://localhost/*`
- `helpers/linkedin-server-harness.ts` — boots `routeLinkedinApi` on an
  ephemeral port wired to `setupKGTestEnvironment()`

## Scope

These tests verify the extension ↔ server ↔ KG contract: port/token
handshake, POST contact, duplicate detection, offline queue replay, auth
rejection. They deliberately **do not** exercise linkedin.com DOM drift or
authentication — cover those with targeted unit tests against the extractor.

## Refreshing fixtures

`voyager-response.json` is **vestigial**. `content/voyager-interceptor.js`
has been removed: it ran as a MAIN-world content script writing
`window.__pf_voyager_data`, while the extractor runs in the ISOLATED world
(separate JS globals), so the overlay was never readable and every capture
had always used the DOM path. Rather than bridge the two worlds — which
would have meant genuinely harvesting LinkedIn's private internal API — the
monkeypatch of `fetch`/`XMLHttpRequest` was deleted.

The fixture HTML still issues the request and the harness still fulfils it,
purely as a page-settled barrier for the specs. Nothing parses the response
any more, so there is no parser to keep it in sync with. It can be deleted
along with the `__pf_fixture_voyager_fired` waits by whoever next touches
this suite with the ability to run it.
