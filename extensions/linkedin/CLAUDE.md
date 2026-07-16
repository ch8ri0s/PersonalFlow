# LinkedIn Chrome Extension (MV3)

Plain-JavaScript Chrome Manifest V3 extension — **outside** the TypeScript build and vitest projects (`npm run typecheck`/`lint` don't cover it the same way; its e2e coverage is `tests/e2e-extension/`, Playwright).

## How it talks to the app

- Pairs with a local HTTP server in the Electron app: `src/plugins/linkedin/server/linkedinApiServer.ts`, routes `/api/linkedin/*`.
- Auth: per-session token from `/api/linkedin/auth`, sent as `X-PF-Token` — restricted to `chrome-extension://` origins. Client: `utils/api-client.js`; ports/storage keys/timeouts: `utils/constants.js`.
- The renderer-side counterpart is the `kg:linkedin-tab:*` IPC channel family.

## Gotchas

- If shared extractor logic changes in the app, **regenerate the extension bundle** — the extension ships its own copy (CI packages it via `build:extension-zip`).
- `executeScript` runs in an isolated world — page JS variables aren't directly visible; message via DOM/content-script bridges.
- The "connected" health check is a server self-ping, not proof the extension is installed.

## Manual testing

Chrome → `chrome://extensions` → Developer mode → "Load unpacked" → select `extensions/linkedin/`. Start the app (`npm run dev`) first so the local server is up, then browse a LinkedIn profile and use the popup.
