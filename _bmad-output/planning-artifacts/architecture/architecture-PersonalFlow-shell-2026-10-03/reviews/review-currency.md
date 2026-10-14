# Currency review — PersonalFLOW Shell architecture spine

Reviewed 2026-10-03 against `package.json` + `package-lock.json`, the npm registry (`npm view`), installed sources (main checkout `node_modules`), and current official docs. Spine not edited.

**Verdict: PASS WITH FIXES.** Versions in the Stack table are real and were registry-checked, but the check stopped at version numbers. Four API-level claims need a correction or a note before builders start (react-router package line, Radix version skew, sigma resize wording, shortcut ordering). Nothing invalidates an AD.

## Version table

| Tech                    | package.json | lockfile | registry latest                             | Spine says                              | Result                         |
| ----------------------- | ------------ | -------- | ------------------------------------------- | --------------------------------------- | ------------------------------ |
| react / react-dom       | ^19.1.0      | 19.2.4   | 19.3.0                                      | ^19.1.0; 19.3.0 current                 | Confirmed                      |
| react-router-dom        | ^7.6.3       | 7.18.2   | 7.18.4 (`react-router` latest is **8.4.0**) | ^7.6.3; 7.18.4 current                  | **Issue 1**                    |
| zustand                 | ^5.0.11      | 5.0.12   | 5.0.15                                      | ^5.0.11; 5.0.15 current                 | Confirmed                      |
| zod                     | ^4.3.6       | 4.3.6    | 4.6.5                                       | ^4.3.6                                  | Confirmed (no "current" given) |
| @radix-ui/react-popover | absent       | absent   | 1.1.23                                      | 1.1.23, new dep, peer includes React 19 | Confirmed, **Issue 2**         |
| tailwindcss             | ^4.2.1       | 4.2.2    | 4.3.3                                       | ^4.2.1                                  | Confirmed                      |
| sigma                   | ^3.0.2       | 3.0.3    | 3.0.3 (4.0.0-beta.7 on `beta`)              | ^3.0.2                                  | Confirmed, **Issue 3**         |
| electron                | ^42.0.0      | 42.9.0   | 44.5.1                                      | not in Stack table                      | **Issue 5**                    |

## Issues

### 1. react-router: "7.18.4 current" is the tail of a retired package line (medium)

- `npm view react-router dist-tags` → `latest: 8.4.0`, `version-7: 7.18.4`. `react-router-dom` latest is 7.18.4 only because the package stopped at v7.
- Official v7→v8 guide (reactrouter.com/upgrading/v7): "React Router v8 removes the `react-router-dom` re-export package … import DOM-specific APIs from `react-router/dom` and everything else from `react-router`." v8 needs `react >= 19.2.7` and `node >= 22.22` (repo lock is react 19.2.4).
- What the spine relies on is unchanged in v8: pathless layout routes ("routes without a `path` create new nesting for their children, but they don't add any segments to the URL"), `<Outlet />`, and `HashRouter` (declarative mode, imported from `react-router` in the v8 docs). AD-101/AD-102 stand.
- Fix: Stack row should read "react-router-dom ^7.6.3 (repo, v7 line; v8 drops this package)". Add a convention for the import source so two builders do not split: the repo imports from `react-router-dom` today (`main.tsx`, `AppRoutes.tsx`); `react-router` is only a transitive dependency, so importing from it now would be an undeclared dependency. Keep `react-router-dom` for this feature; the v8 move is a separate codemod.

### 2. Radix popover 1.1.23 will not share internals with the installed Radix packages (medium)

- Confirmed: `@radix-ui/react-popover@1.1.23` exists, peer `react: ^16.8 || ^17.0 || ^18.0 || ^19.0 || ^19.0.0-rc`. Docs confirm `side`, `align`, `onOpenAutoFocus`, `onCloseAutoFocus`, `modal` (Root).
- Not checked by the spine: it pins exact internal versions — `react-dismissable-layer 1.1.19`, `react-focus-scope 1.1.16`, `react-popper 1.3.7`, `react-portal 1.1.17`, `react-presence 1.1.10`. The lockfile has `dismissable-layer 1.1.11`, `focus-scope 1.1.7`, `popper 1.2.8`, `portal 1.1.9` (from dialog 1.1.15, tooltip 1.2.8, dropdown-menu 2.1.16, select 2.2.6). npm will install a second nested copy of each.
- Risk: the dismissable-layer stack (which layer owns `Esc` / outside-click) is module state. Two copies means the activity popover and the existing Dialog / Tooltip / DropdownMenu do not see each other's layers. The UX depends on that ordering (`Esc` belongs to the dialog; popover `Esc` must not also collapse the sidebar; tooltip closes on `Esc`).
- Fix: add to the Popovers convention "bump the sibling `@radix-ui/*` packages in the same change so `react-dismissable-layer` and `react-focus-scope` dedupe to one copy (`npm ls @radix-ui/react-dismissable-layer`)".
- Unified package: current Radix docs show only `import { Popover } from "radix-ui"` (`radix-ui` 1.6.7 bundles popover 1.1.23, dialog 1.1.23, tooltip 1.2.16). The repo uses 14 individual `@radix-ui/react-*` packages, so the spine's choice is consistent with the repo and still published. Not an error; migration to `radix-ui` is a possible Deferred row.
- `role="dialog"` on `Popover.Content`: not stated on the docs page fetched. Unconfirmed from docs (EXPERIENCE.md line 230 relies on it); verify in the installed source once added.

### 3. sigma 3 `resize()` — name right, behaviour needs two caveats (medium)

Read from installed `sigma@3.0.3` (`dist/sigma.cjs.dev.js`, `dist/declarations/src/sigma.d.ts`); the sigma docs site documents `refresh` / `scheduleRefresh` / `scheduleRender` but says nothing about resize or camera, so this is source-verified, not docs-verified.

- `resize(force?: boolean): this` exists. It re-measures `container.offsetWidth/Height`, resizes canvases and GL viewports, emits `resize`. It does **not** render.
- `render()` (and therefore `refresh()`) calls `this.resize()` first. So "`sigma.resize()` then `refresh()`" (EXPERIENCE.md line 318) is redundant; `refresh()` or `scheduleRefresh()` alone does both.
- Sigma only listens to **window** `resize` (and answers with `scheduleRefresh()`, "to rebuild the labelgrid"). It has no container observer, so the `ResizeObserver` in AD-109 is required. Confirmed.
- Camera: `resize()` never touches camera state, so the graph-space centre stays at the viewport centre with no extra code. Confirmed. Caveat: the camera matrix scales by `Math.min(width, height)`, so the graph keeps its size only while height is the smaller dimension. If the canvas becomes narrower than it is tall (narrow window + AI chat panel + 200px push) the graph rescales during the push. "Preserves the camera" is true for state, not always for apparent zoom.
- `resize()` throws "Container has no width" at 0px unless `allowInvalidContainer` is set. The repo does not set it and gates creation with `useContainerWidthReady`. Consistent with EXPERIENCE.md.
- Cost: `refresh()` re-processes the whole graph. Called synchronously from a `ResizeObserver` during a 180ms transition that is about 11 full reprocesses. Use `scheduleRefresh()` (rAF-coalesced, what sigma itself uses for window resize).
- Fix: AD-109 wording "calls `scheduleRefresh()` from its own `ResizeObserver`; never `resetView`". sigma 4 is in beta (`4.0.0-beta.7`); no action.

### 4. Shortcut ordering in AD-107 does not match how the repo's listeners are attached (high — see also reconcile-experience.md)

- DOM fact: bubble-phase listeners on the same target run in registration order. "Content-level handlers run first" holds only for handlers on elements below `window`.
- Repo today: `useGraphModeKeyboard`, `useCommandPalette` and `useAiChatShortcut` all listen on `window`; `useKeyPress` listens on `document`. A lazy-loaded graph canvas registers its `window` listener after `AppShell`, so the shell handler runs **first**, the opposite of AD-107 and of EXPERIENCE.md line 329.
- `useGraphModeKeyboard` calls `preventDefault()` on every `Escape` unconditionally, so even with the right order the sidebar `Esc` would never fire in Graph mode.
- Electron side: confirmed in the Electron 44.5.1 docs that `before-input-event` "is emitted before dispatching `keydown` and `keyup` events in the renderer" and that a default menu "will be created automatically if the app does not set one". Confirmed in the repo: no `setApplicationMenu`, `accelerator`, `globalShortcut` or `before-input-event` anywhere under `src/electron`. The statement "a menu accelerator fires before the renderer sees the event" is not stated in those words on the docs pages fetched; the rule "never register one" is safe either way. **Unconfirmed:** that the default menu binds no `CmdOrCtrl+B` (default-menu source could not be fetched; from the documented roles — File, Edit, View, Window — none uses B). Worth a one-line manual check on Windows/Linux, where the default menu bar is visible.

### 5. Electron 42 is the oldest supported major (low)

Registry latest is 44.5.1; Electron supports the latest three stable majors, so 42 leaves support when 45 ships. No shell decision depends on a 43+/44+ API. Add `electron ^42.0.0 (repo)` to the Stack table since AD-107 and the Deferred title-bar row depend on it. Confirmed in `windowManager.ts`: `titleBarStyle: 'hiddenInset'` on darwin only; native frame elsewhere.

## Confirmed without issue

- **React 19** — nothing version-specific asserted. `Suspense` + error boundary (AD-110) still needs a class boundary in 19; the repo has `RouteErrorBoundary`.
- **zustand 5 slices** — official guide: slices are combined with `create((...a) => ({ ...sliceA(...a), ...sliceB(...a) }))`, and "you should only apply middlewares in the combined store. Applying them inside individual slices can lead to unexpected issues." `uiStore.ts` does exactly this with `devtools`. AD-106's hand-written helper (instead of `persist` inside `navRailSlice`) is therefore the correct shape. Peer `react >= 18`.
- **zod 4** — 4.3.6 locked; "validate with a default on failure" is plain `safeParse` / `.catch()`. Note the default for `sidebarMode` is width-based, so the helper needs a default _function_, not a constant.
- **tailwindcss 4 theme variables** — v4.3 docs: theme variables are emitted as regular CSS variables; "when defining theme variables that reference other variables, use the `inline` option". `globals.css` already follows this (`@theme inline { --color-x: var(--x) }` over `:root` / `.dark` / `[data-palette]` blocks). AD-114 is consistent. Gap: AD-114 says "reference the property only" but not how — `bg-(--nav-active-bg)` versus a mapped utility `bg-nav-active-bg` via a new `@theme inline` entry. Pick one. The docs page does not cover per-selector overrides; that part rests on plain CSS cascade plus the existing repo pattern.
- **ResizeObserver** — web standard, available in Electron 42's Chromium; already used in `useContainerWidthReady`.

## Could not confirm

| Claim                                           | Why                                                                                 |
| ----------------------------------------------- | ----------------------------------------------------------------------------------- |
| Electron default menu binds no ⌘B               | source file fetch failed; docs list roles only                                      |
| Menu accelerators pre-empt renderer `keydown`   | docs fetched state it for `before-input-event`, not for accelerators in those words |
| Radix `Popover.Content` renders `role="dialog"` | not on the docs page; package not installed yet                                     |
| sigma camera behaviour on resize                | docs silent; verified from 3.0.3 source only                                        |
