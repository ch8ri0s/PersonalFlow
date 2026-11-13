---
title: 'Story 87.12 — Keyboard into and out of the LinkedIn profile view'
type: 'feature'
created: '2026-10-27'
status: 'done'
baseline_commit: '6389233fb32d7f85f198695749278d9be72e4465'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-87-context.md'
  - '{project-root}/src/electron/CLAUDE.md'
  - '{project-root}/src/renderer/CLAUDE.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** The LinkedIn column's native profile view (a main-process `WebContentsView`) cannot be entered with the keyboard, and once a click puts focus in it, it swallows ⌘K, ⌘⇧A and Esc and leaves the app's focus on `<body>` when it detaches.

**Approach:** Add a focusable "LinkedIn profile" stop that moves focus into the view through one new invoke `kg:linkedin-tab:focus`; in main, a `before-input-event` filter on the view forwards only Esc, ⌘K and ⌘⇧A over one new event `linkedin-tab:key-forwarded` after refocusing the app window; the column runs the matching action directly and returns focus to the stop on Esc or detach. Story 87.12 of `epics-app-shell-nav-rail.md` L1229-1273 — its ACs are binding; AR20, AD-4.

**Decisions (orchestrator, from code facts):** AD-4 for these channels means: the event channel gets an `IPC_EVENT_CHANNELS` entry (the invoke is already allowed by the `kg:` prefix), a typed operation each, the invoke recorded in the contract snapshot (events are not snapshotted), and `npm run validate:ipc` + `ipc-contract-mirrors.test.ts` pass. The renderer knows the view holds focus by recording it when `kg:linkedin-tab:focus` succeeds and clearing it on the next `focusin` in the app document or a forwarded key; on a detach while set, focus moves to the stop (main also refocuses the app webContents). `cmd-k` calls `setCommandPaletteOpen(true)` ("opens", not the shell's toggle). For `cmd-k` / `cmd-shift-a` the column first focuses the stop so the overlay's own focus-restore lands there.

## Boundaries & Constraints

**Always:**

- Stop: a `<button>` in the column's Tab order immediately before the profile view container (`linkedin-tab-webview-container`), rendered only while the profile view state shows, named `linkedinTab.column.profileStop` ("LinkedIn profile" / "Profil LinkedIn"), `data-testid="linkedin-profile-stop"`, visible focus ring; Enter, Space or click → `focusLinkedInTab()` → `kg:linkedin-tab:focus`.
- Main (`src/electron/handlers/migrated/linkedinTabHandlers.ts` + `src/electron/services/linkedinTabBrowserService.ts`): `kg:linkedin-tab:focus` registered through the factory (strict empty schema in `validation/integrationSchemas.ts`, rate limit like `detach`, `ServiceResult`), calling `webContents.focus()` on the view (no-op/`NOT_ATTACHED` error if none). No script is injected into the view.
- `before-input-event` on the view's webContents (added in `createView()`): on `keyDown`, match `Escape` (no modifiers), `k` with the platform primary modifier (`input.meta` on darwin, `input.control` elsewhere) and no Shift/Alt, `a` with the primary modifier + Shift (compare `input.key.toLowerCase()`); for a match: `preventDefault()`, focus the attached window's own `webContents`, then emit, which the handler sends as `linkedin-tab:key-forwarded` `{ key: 'escape' | 'cmd-k' | 'cmd-shift-a' }` (guarded `isDestroyed()`, like `sign-in-detected`). Also `preventDefault()` the matching `keyUp`; ignore auto-repeat for emitting. Tab, Shift+Tab, ⌘B and everything else pass untouched.
- `detach()`: if the view's webContents `isFocused()` before removal, focus the attached window's webContents.
- Renderer ops (`src/renderer/src/ipc/operations/linkedinTabOperations.ts`): `focusLinkedInTab()` (invoke) and `onLinkedInTabKeyForwarded(cb)` (via `subscribeKgEvent`, payload validated strictly; unknown keys ignored), channel constants exported.
- The LinkedIn column is the only subscriber while mounted (unsubscribe on unmount) and calls actions directly, never a synthetic `keydown`: `escape` → focus the stop (a second Esc there closes the column via 87.5's Esc rule, focus to Enrich); `cmd-k` → focus the stop, `setCommandPaletteOpen(true)`; `cmd-shift-a` → focus the stop, `toggleAiAssistant()`.
- Detach while the view holds focus (modal, palette, popover, menu, review) → focus the stop, never `<body>`.
- Locales en/fr + mock: `linkedinTab.column.profileStop`.

**Never:**

- No other new IPC channel; no preload changes beyond the allowlist-driven generic `kg.on`/`kg.invoke`; no renderer privilege; no `executeJavaScript` for this.

## I/O & Edge-Case Matrix

| Scenario            | Input / State                                 | Expected Output / Behavior                                    | Error Handling                                  |
| ------------------- | --------------------------------------------- | ------------------------------------------------------------- | ----------------------------------------------- |
| Enter view          | Enter / Space / click on the stop             | `kg:linkedin-tab:focus` invoked; view webContents focused     | not attached: error result, focus stays on stop |
| Filter match        | Esc; ⌘K (darwin) / Ctrl+K; ⌘⇧A / Ctrl+Shift+A | `preventDefault`, app webContents focused, then event `{key}` | keyUp prevented; auto-repeat not re-emitted     |
| Filter pass         | Tab, Shift+Tab, ⌘B, Ctrl+K on darwin, letters | untouched, no event                                           | N/A                                             |
| Escape              | event `escape`, then Esc on stop              | focus on stop; then column closes, focus on Enrich            | N/A                                             |
| cmd-k / cmd-shift-a | event                                         | stop focused, palette opens / AI panel toggles                | N/A                                             |
| Detach              | view focused, modal opens                     | main refocuses app; renderer focuses the stop                 | view not focused: no focus move                 |
| Unmount             | column closes                                 | listener removed                                              | N/A                                             |

</frozen-after-approval>

## Code Map

- `src/shared/ipcChannelAllowlist.ts` L98-113 (`IPC_EVENT_CHANNELS`, `linkedin-tab:sign-in-detected` precedent), L17-18 (`kg:` prefix).
- `src/electron/handlers/migrated/linkedinTabHandlers.ts` L59 (event const), L128-145 (`registerLinkedInTabHandlers`, forwarding `service.on` → `mainWindow.webContents.send`), L220-235 (`detach` invoke precedent).
- `src/electron/services/linkedinTabBrowserService.ts` L15-24 (no-injection doc), L137-140 (`LinkedInTabEvents`), L227-289 (`attach`/`detach`, `attachedWindow`), L535-597 (typed `on`/`off`, emit precedent), L553-584 (`createView`).
- `src/electron/validation/integrationSchemas.ts` L128, L368-379; `validation/schemas.ts` (exports).
- `src/renderer/src/ipc/operations/linkedinTabOperations.ts` L64-88 (channels), L148 (`detachLinkedInTab`), L197-213 (subscription precedents), L441 (`subscribeKgEvent`).
- `src/renderer/src/components/ContactDetail/linkedin/LinkedInColumnContent.tsx` L181-185 (view container), `LinkedInColumn.tsx` L58-73 (`useColumnEscape`), `useLinkedInColumn.ts`, `tabs/useLinkedInTabController.ts` L117-128 / L288-296 / L328-330 (detach paths), `stores/ui/modalSlice.ts` L105, `stores/ui/sidebarSlice.ts` L47.
- Tests: `tests/unit/electron/linkedinTabBrowserService.test.ts` (WebContentsView mock L56-86; add `focus`/`isFocused`, capture `before-input-event`), `tests/unit/electron/handlers/linkedinTabHandlers.test.ts`, `tests/unit/architecture/ipc-contract-integrity.test.ts` (+ `__snapshots__`), `tests/unit/electron/ipc-contract-mirrors.test.ts`, `scripts/validate-ipc-contracts.cjs`, `ipc-mirror-baseline.json`; renderer `tests/unit/renderer/components/ContactDetail/linkedin/*`.

## Tasks & Acceptance

**Execution:**

- [x] Service: `before-input-event` filter, `focus()`, refocus-on-detach, typed `key-forwarded` event.
- [x] Handlers: `kg:linkedin-tab:focus` invoke + schema; forward the event to the window.
- [x] Allowlist entry; renderer operations; snapshot update; `validate:ipc` clean.
- [x] Column: stop, subscription, actions, focus tracking and detach focus.
- [x] Locales + mock.
- [x] Main unit tests (exact three chords forwarded with `preventDefault` preceded by app-webContents focus; keyUp prevented; detach of a focused view refocuses; Tab/Shift+Tab/⌘B/others pass; Ctrl vs ⌘ per platform). Renderer integration test with stubbed view + IPC (stop invokes focus; each forwarded key runs its action; escape then Esc closes with focus on Enrich; detach while focused moves focus to the stop). No e2e (needs a live LinkedIn cookie).

**Acceptance Criteria:**

- Given `npm run typecheck`, `npm run lint`, `npm run check:components`, `npm run validate:ipc` and the full unit suite, when run, then all pass.
- Given the Story 87.5 LinkedIn column e2e, when run, then it still passes.

## Implementation Notes

- Not verifiable here: focus round-trip into the real native view needs a live LinkedIn session — manual check before release (Tab into the stop, Enter, type in LinkedIn, Esc back to the stop, second Esc closes, ⌘K / ⌘⇧A from inside).

## Spec Change Log

## Review Triage Log

Pass 1 (blind / edge-case / verification-gap):

| #   | Finding                                                                                                                                              | Verdict | Evidence                                                                       | Route                                                      |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------- | ------- | ------------------------------------------------------------------------------ | ---------------------------------------------------------- |
| 1   | Nothing pins `linkedin-tab:key-forwarded` across main literal, allowlist and renderer constant; a drift silently no-ops the subscription (vg, blind) | medium  | `eventAPI.on` logs and returns a no-op on an unknown channel                   | patch: allowlist test + shared constant                    |
| 2   | Detach via the review / offline / state change unmounts the stop, so focus falls to `<body>` (blind, edge ×3)                                        | medium  | `ProfileArea` returns the review early; effect watches `isViewAttachable` only | patch: fallback target + watch those transitions           |
| 3   | A forwarded key while the stop is not rendered leaves focus on `<body>` (edge)                                                                       | medium  | `stopRef.current` null                                                         | patch: same fallback                                       |
| 4   | Holding Esc: auto-repeats reach the refocused app and close the column in one press (edge ×2)                                                        | medium  | `useColumnEscape` ignores `event.repeat`                                       | patch                                                      |
| 5   | Esc / ⌘K taken during IME composition in the view (blind)                                                                                            | medium  | `matchForwardedKey` ignores `input.isComposing`                                | patch                                                      |
| 6   | `activate()` race marks the view focused after focus already returned (blind, edge)                                                                  | low     | ref set on resolve                                                             | patch: sequence token                                      |
| 7   | Mouse-entered view or window refocus without `focusin` leaves the flag wrong (edge)                                                                  | medium  | flag only set by the stop's invoke                                             | patch: also track window blur/focus                        |
| 8   | Focus handler returns raw / empty error messages (blind, edge)                                                                                       | low     | other handlers map to stable codes                                             | patch: `LINKEDIN_TAB_FOCUS_FAILED`                         |
| 9   | Forwarded-key union and channel string duplicated main/renderer (blind)                                                                              | low     | two definitions                                                                | patch: move to `src/shared/`                               |
| 10  | View chords differ from the shell's (macOS Ctrl+K) (blind)                                                                                           | false   | Story AC: ⌘K on macOS, Ctrl+K elsewhere                                        | reject                                                     |
| 11  | No hint that Esc leaves the view (blind)                                                                                                             | low     | UX defines no hint copy                                                        | defer (UX)                                                 |
| 12  | Every bare Esc is taken from LinkedIn's own overlays (blind)                                                                                         | low     | Story AC forwards Esc unconditionally                                          | defer (UX trade-off)                                       |
| 13  | Renderer test focus model may not match Chromium; strict schema rejection untested (blind)                                                           | low     | stand-in `blur()`                                                              | patch: schema test; manual check with a live session noted |
| 14  | Spec bookkeeping incomplete (blind)                                                                                                                  | false   | filled at finalisation                                                         | reject                                                     |

## Verification

**Commands:**

- `node scripts/native-cache-manager.cjs ensure node && npx vitest run src/renderer/src tests/unit` -- expected: pass
- `npm run typecheck && npm run lint && npm run check:components && npm run validate:ipc` -- expected: clean
- `npm run build:electron && xvfb-run -a npx playwright test --project=electron tests/e2e/contacts/contact-linkedin-column.spec.ts tests/e2e/navigation` -- expected: pass (auto-updater `ERR_TUNNEL_CONNECTION_FAILED` console errors are environmental; re-run with `--last-failed`)
