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

`voyager-response.json` is a hand-crafted minimal response matching the
shape that `content/voyager-interceptor.js` parses. If the interceptor's
parser changes, update the fixture by capturing a real Voyager response
(DevTools → Network → `identity/dash/profiles`) and trimming to the fields
the parser reads.
