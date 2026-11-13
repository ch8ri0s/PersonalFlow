---
title: 'Story 87.5 — LinkedIn enrichment opens beside the contact'
type: 'feature'
created: '2026-10-27'
status: 'done'
baseline_commit: 'b2dda200f6118f65c4f98a51b71b9d2b1d37021d'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-87-context.md'
  - '{project-root}/src/renderer/CLAUDE.md'
  - '{project-root}/_bmad-output/planning-artifacts/ux-designs/ux-PersonalFlow-2026-10-02/EXPERIENCE.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** LinkedIn enrichment lives in a contact-detail tab whose "Check for updates" review is a modal that discards suggestions on close, so users cannot compare saved and LinkedIn values beside the contact or keep suggestions while switching tabs; the native profile view also ignores the app's modals and layers.

**Approach:** Replace the LinkedIn tab with an "Enrich" header button that opens an in-flow right-hand column on `/contacts/:id` holding the former tab content, with the review swapped in place of the native view, layer-aware detach, `ResizeObserver` re-bounding over the column and `<main>`, session memory, mutual exclusion with the AI chat panel below 1400px, and a published `--linkedin-column-inset` for right-edge overlays. Story 87.5 of `epics-app-shell-nav-rail.md` L889-976 — its ACs are binding; AD-109, AD-113, AD-115.

**Decisions (orchestrator, from code facts):** the Activity tab stays (the story names Information, Company, Notes because it predates it; only LinkedIn leaves the tab bar). Overlays keep today's default offsets and add the inset (`Toaster` right `calc(var(--linkedin-column-inset, 0px) + 20px)`, `FeedbackWidget` / `UpdateNotification` likewise on top of their current `right-6` / `right-4`). An open `ui/shadcn/select.tsx` also detaches the view (it is a `selectLayerOpen` registrant). The unused `toggleEnhancementSidebar` is deleted so the column owner is the only writer.

## Boundaries & Constraints

**Always:**

- Header: an "Enrich" action (LinkedIn icon, `linkedinTab.column.open`, accessible name and tooltip `linkedinTab.column.openLabel`, `data-testid="contact-enrich-btn"`, `aria-expanded`, `aria-controls` only while the column is mounted, pressed `bg-accent` while open). Tabs: Information, Company, Notes, Activity; `contact-tab-linkedin`, its `TabsContent` and `linkedinTab.tabLabel` (en/fr) are removed.
- Column: `<aside aria-labelledby data-testid="linkedin-column">` in the page's flow to the right of the contact-details pane, `--shell-linkedin-column-width` (380px) or `-compact` (350px) below 1400px, 1px left border, heading "LinkedIn" (`linkedinTab.column.title`, `tabindex="-1"`), icon-only close button (`linkedin-column-close`, named `linkedinTab.column.close`). It shows every former tab state (connect; search/save URL; profile view + "Check for updates"; "Enrich with AI") and the URL-saved / contact-refreshed callbacks the tab had. Only the column's width animates, 180ms ease-out, instant under `prefers-reduced-motion`.
- Focus: user activation of Enrich moves focus to the heading; close (button, Enrich, `Esc` inside the column when not `defaultPrevented`) returns focus to Enrich. A column reopened from session memory does not move focus.
- Review: suggestions replace the native view inside the column (view detached, not destroyed), "Currently saved" vs LinkedIn per field with checkboxes, "Apply selected updates" / "Dismiss"; suggestions survive tab switches while the column is open; Apply/Dismiss end the review, re-attach the view at the current bounds and return focus to "Check for updates". A polite live region in the column announces `linkedinTab.review.found_one/_other`; focus stays on "Check for updates" and the review is the next Tab stop. The modal `LinkedInTabCheckUpdatesDialog` goes.
- Native view attached only while the column shows the profile view and `!selectModalOpen && !selectLayerOpen` and no review is open; tooltips never detach it. The controller's `ResizeObserver` observes its own container node (re-observed when it mounts) and `#shell-main`; nothing else sends bounds.
- Offline (`useNetworkStatus`): the column opens, the profile area shows `linkedinTab.column.offline`, Enrich stays enabled, the view is not attached; it recovers when online.
- Session memory: a renderer module value (not persisted) reopens the column on the next contact; restart starts closed. `enhancementSidebarOpen` (`sidebarSlice`) is written only by the column owner: `true` on open, `false` on close and on unmount while open.
- Below 1400px (`matchMedia` / viewport hook, constant `NAV_DEFAULT_PINNED_MIN_WIDTH`): opening the column closes the AI chat panel and vice versa (`aiAssistantOpen`; toggle or ⌘⇧A); focus follows the one that opened. Narrowing below 1400px with both open closes the column (focus to Enrich only if it was inside). Any exclusion close ends session memory; memory never reopens the column below 1400px while chat is open (memory ends). At ≥1400px both may be open.
- Header icon-only: when the contact-details pane is narrower than `--shell-header-icon-only-threshold` (760px, measured with a `ResizeObserver`), every header action renders icon-only at the same height with its accessible name and a `ui/Tooltip.tsx` tooltip; no wrap, no horizontal scroll.
- `--linkedin-column-inset` on `document.documentElement` = window right edge − column left edge (from the controller/column `ResizeObserver` path), `0px` when closed or unmounted.
- Locales en/fr from EXPERIENCE L176-183: `linkedinTab.column.{open,openLabel,title,close,offline}`, `linkedinTab.review.found_one/_other`; parity passes. New strings only via `useTranslation()`.
- Delete `components/ContactEnhancement/` (confirm no importer) and its `eslint-suppressions.json` / `.component-size-baseline.json` entries; leave `ContactIntelligence` entries.

**Never:**

- No keyboard access into the native view, no `linkedin-profile-stop`, no new IPC channels (87.12); no `announce` calls (87.8); no column-priority withholding of `pinned` (87.6).
- No shell code sends view bounds; no content margin animation.

## I/O & Edge-Case Matrix

| Scenario      | Input / State                                                                     | Expected Output / Behavior                                                 | Error Handling                          |
| ------------- | --------------------------------------------------------------------------------- | -------------------------------------------------------------------------- | --------------------------------------- |
| Open          | Enrich on `/contacts/1`                                                           | column mounted, focus on heading, `enhancementSidebarOpen` true, inset > 0 | N/A                                     |
| Close ×3      | close button / Enrich / Esc inside                                                | column gone, focus on Enrich, flag false, inset `0px`                      | Esc ignored when `defaultPrevented`     |
| Layers        | modal, palette, popover, menu, review open                                        | view detached; re-attached when all clear                                  | tooltip: stays attached                 |
| Re-bound      | chat panel opens at ≥1400px                                                       | both open, view resized to the column's new rect                           | N/A                                     |
| Exclusion     | <1400px: open column with chat open; open chat with column open; narrow with both | other closes, focus follows opener; narrowing closes column; memory ends   | N/A                                     |
| Memory        | column open, navigate to `/contacts/2`                                            | column open, focus not moved                                               | reopen skipped if <1400px and chat open |
| Offline       | open while offline                                                                | offline text, no attach, Enrich enabled                                    | recovers online                         |
| Inset widths  | 380px / 350px / closed                                                            | inset matches column left edge / `0px`                                     | N/A                                     |
| Narrow header | pane < 760px                                                                      | header actions icon-only with names + tooltips                             | N/A                                     |

</frozen-after-approval>

## Code Map

- `src/renderer/src/pages/ContactDetail.tsx` (L37-43 tab state) → `components/ContactDetail/ContactDetailLoadedView.tsx` (root L109; header L110-170; content L172-196) -- wrap details pane + column in a flex row; the pane is what the 760px rule measures.
- `components/ContactDetail/contactDetailHeaderActions.tsx` L31-89 -- add Enrich; `components/DetailPage/DetailPageHeader.tsx` L133-146 -- add an icon-only mode with `ui/Tooltip.tsx` (Add-tag uses a custom `render`, L54-73, handle it too).
- `components/ContactDetail/ContactDetailTabs.tsx` -- remove linkedin trigger L121-123 and content L187-207 (move `onUrlSaved` / `onContactRefreshed` to the column owner); `grid-cols-5` → 4. `components/ContactDetail/index.ts` L9.
- `components/ContactDetail/tabs/LinkedInTab.tsx` (states, `ConnectedSurface` L281-356, `effectiveIsActive` hack L372-373, status div L419), `tabs/LinkedInTabCheckUpdatesDialog.tsx` (modal to replace), `tabs/LinkedInTabCheckUpdatesPanel.tsx` (reuse), `tabs/useLinkedInTabCheckUpdates.ts` L77-84 (diff state), `tabs/useLinkedInTabController.ts` (`useAttachBridge` L120-199, `useResizeWatcher` L202-246 — single-node observer + window listener, deps miss late mounts; attach effect L302-318; unmount L350-357).
- `ipc/operations/linkedinTabOperations.ts` -- existing attach/detach/resize; no new channels.
- `stores/ui/sidebarSlice.ts` L11-50 (`enhancementSidebarOpen`, `toggleEnhancementSidebar` to delete, `aiAssistantOpen`, `setAiAssistantOpen`, `toggleAiAssistant`); `stores/ui/selectors.ts` L17-33; `tests/unit/stores/uiStore.test.ts` L80-259.
- `hooks/ui/useShellShortcuts.ts` L35/53 (⌘⇧A); `layout/ShellTopBar.tsx` L37-38; `layout/ShellSidePanels.tsx`; `layout/ShellContent.tsx` L76 `<main id="shell-main">`.
- `config/toastConfig.ts` L34-38, L87-91 (`right` becomes a string); `components/FeedbackWidget.tsx` L39; `components/UpdateNotification.tsx` L77.
- `hooks/useNetworkStatus.ts`; `stores/ui/navRailSlice.ts` L23/29 constants; `styles/globals.css` L258-260 column/threshold tokens (map to `--spacing-shell-*` if needed).
- Tests: `tests/unit/renderer/components/ContactDetail/LinkedInTab.test.tsx` (L379 detach), `LinkedInTabCheckUpdatesPanel.test.tsx`, `tests/unit/pages/ContactDetail.test.tsx` (L347-350 stubs); e2e `tests/e2e/pages/ContactDetailPage.ts`.
- `components/ContactEnhancement/` (56 files, no importers); `eslint-suppressions.json` L215-275; `.component-size-baseline.json` L23-28.

## Tasks & Acceptance

**Execution:**

- [x] Column owner + column (`components/ContactDetail/linkedin/` — e.g. `LinkedInColumn.tsx`, `useLinkedInColumn.ts`, `linkedInColumnSession.ts`, `useViewportCompact.ts`) -- open/close, focus, session memory, flag writes, exclusion, inset publication.
- [x] Move tab content into the column; in-column review replacing the dialog; live region; offline state.
- [x] `useLinkedInTabController.ts` -- attach gating on modal/layer/review/offline; observer on own node (late mount) + `#shell-main`.
- [x] Header Enrich + `DetailPageHeader` icon-only mode; tabs without LinkedIn.
- [x] `sidebarSlice` -- delete `toggleEnhancementSidebar` (update its tests/selectors).
- [x] Overlays: `toastConfig.ts`, `FeedbackWidget.tsx`, `UpdateNotification.tsx`.
- [x] Locales en/fr + i18n mock; remove `linkedinTab.tabLabel`.
- [x] Delete `components/ContactEnhancement/` and its config entries.
- [x] Unit tests for every matrix row (move/rename the three listed tests to the column); e2e: `ContactDetailPage` gains the column; a spec opens it at 1024px (stored `personalflow:sidebarMode=rail`) and at 1440px pinned, asserting column/details boxes don't intersect and the shell's `scrollWidth <= clientWidth`.

**Acceptance Criteria:**

- Given `/contacts/:id` in the running app, when Enrich is activated, then the column opens beside the details without overlap and the review keeps its suggestions across tab switches.
- Given `npm run typecheck`, `npm run lint`, `npm run check:components` and the new + Story 87.2-87.4 e2e specs, when run, then all pass.

## Implementation Notes

- Column owner `components/ContactDetail/linkedin/useLinkedInColumn.ts`; column `LinkedInColumn.tsx`; body `LinkedInColumnContent.tsx` (+ `LinkedInColumnParts.tsx`, `LinkedInColumnReview.tsx` — the former `tabs/LinkedInTab.tsx` / `LinkedInTabCheckUpdatesPanel.tsx`); `linkedInColumnSession.ts`, `useViewportCompact.ts`, `useLinkedInColumnInset.ts`, `usePaneIconOnly.ts`.
- The user open animates 0 → token width and a close animates back to 0, then unmounts (transitionend on `width`, 260ms fallback); under reduced motion a close unmounts at once. The flag and `aria-expanded` follow the logical close; `aria-controls` follows the mount. Session-memory reopen is not animated.
- `Esc` is listened for on `document` (bubble) and scoped to the column node, so React `onKeyDown` handlers inside the column run first and can `preventDefault()`.
- The controller's container is a callback ref (late mount / review swap re-observed); the window `resize` listener is gone — `#shell-main`'s box covers resize, sidebar push and chat panel.
- `useNetworkStatus({ notifyOnReconnect: false })` added so the column does not duplicate `OfflineIndicator`'s reconnect toast.
- "Check for updates" stays rendered while the review is open — the focus anchor — but `aria-disabled` and inert; focus returns to it only when the review really ends. An empty diff announces the up-to-date text and is dismissed (no-changes observation) when the body unmounts.
- `<main>` stays the scroller: the page row is `flex min-h-full items-start`; the column is `sticky top-0` and `useStickyColumnHeight` sizes it to `<main>`'s visible area (scroll + resize), so the profile container resizes and the controller re-bounds.
- Attach: never at 0×0 (retried on the first non-zero resize flush), one attach in flight, and an attach resolving after a layer/modal/review opened is detached at once. Shared ids live in `config/shellIds.ts`.

## Spec Change Log

## Review Triage Log

Pass 1 (blind / edge-case / verification-gap):

| #   | Finding                                                                                                       | Verdict | Evidence                                                       | Route                                             |
| --- | ------------------------------------------------------------------------------------------------------------- | ------- | -------------------------------------------------------------- | ------------------------------------------------- |
| 1   | Attach in flight when a modal/layer/review opens: detach skipped, view paints over the layer (blind, edge ×2) | high    | detach guarded by `isAttachedRef`; attach is async             | patch                                             |
| 2   | First attach at 0 width (column animating from `w-0`) is skipped/lags and never retried (blind, edge)         | medium  | `attachToCurrentBounds` on 0×0 container                       | patch                                             |
| 3   | Re-check while the review is open discards selections (blind, edge)                                           | medium  | trigger stays enabled during `preview`                         | patch: `aria-disabled` no-op while open           |
| 4   | Focus jumps to "Check for updates" after a failed apply / empty selection (blind, edge)                       | medium  | `endReview` refocuses unconditionally                          | patch                                             |
| 5   | Empty diff announces "0 suggested updates" (edge)                                                             | low     | `found_*` with count 0                                         | patch: announce no-changes text                   |
| 6   | Same-count re-check not re-announced (edge)                                                                   | low     | live text unchanged                                            | patch: clear on `checking`                        |
| 7   | Header crossing 760px remounts the focused button (Tooltip wrapper toggles) (edge)                            | medium  | conditional wrapper in `DetailPageHeader`                      | patch: stable tree                                |
| 8   | Stale "heading" focus request survives an exclusion close (edge)                                              | low     | `closeColumn` keeps request                                    | patch                                             |
| 9   | ChromeBar actions enabled offline (edge)                                                                      | low     | Save/Search/Sign out not gated                                 | patch                                             |
| 10  | Window-resize fallback removed (edge)                                                                         | false   | `#shell-main` is always rendered by the shell                  | reject                                            |
| 11  | Closing the column mid-review with an empty diff no longer records the no-changes observation (edge)          | medium  | the removed dialog's `onOpenChange` called `handleDismissDiff` | patch                                             |
| 12  | View may attach before network status resolves (blind)                                                        | low     | `isOnline` starts `true` with `isLoading`                      | patch: require `!isLoading`                       |
| 13  | Contact page now scrolls in an inner pane; `<main>` keyboard scrolling after focus-to-main breaks (blind)     | medium  | root `flex h-full` + pane `overflow-y-auto`                    | patch: `<main>` stays the scroller, column sticky |
| 14  | e2e horizontal-scroll check misses the pane (blind)                                                           | low     | assertion on `#shell-main` only                                | patch                                             |
| 15  | Disabled "Check for updates" reasons not exposed (blind)                                                      | low     | Offline reason is shown as the profile-area text               | reject                                            |
| 16  | `SHELL_MAIN_ID` / `LINKEDIN_COLUMN_ID` duplicated or coupled (blind)                                          | low     | three definitions of `shell-main`                              | patch: shared constants                           |
| 17  | URL / `onUrlSaved` / `onContactRefreshed` wiring untested (blind, vg)                                         | medium  | both stubs ignore the props; diff-coverage gate                | patch: tests                                      |
| 18  | Dead `isViewAttachable` return; legacy `useAppState` flag (blind)                                             | low     | No readers; `useAppState` predates the story                   | patch return; reject `useAppState` (pre-existing) |
| 19  | Tests overwrite globals without restoring (blind)                                                             | low     | `getBoundingClientRect`, `matchMedia`, `innerWidth`            | patch                                             |
| 20  | `linkedin-tab*` ids / `CheckUpdatesTrigger` location naming (blind)                                           | low     | Cosmetic                                                       | reject (noted)                                    |
| 21  | Patch omits the folder deletion (blind)                                                                       | false   | Excluded from the review diff on purpose; it is in the tree    | reject                                            |
| 22  | Close is not animated; AC says width animates open and close (implementer note)                               | medium  | column unmounts at once                                        | patch: animate to 0, then unmount                 |

## Verification

**Commands:**

- `npx vitest run src/renderer/src tests/unit` -- expected: pass (run `node scripts/native-cache-manager.cjs ensure node` first if SQLite tests fail with an ABI error)
- `npm run typecheck && npm run lint && npm run check:components` -- expected: clean
- `npm run build:electron && xvfb-run -a npx playwright test --project=electron tests/e2e/navigation tests/e2e/contacts <new column spec>` -- expected: pass (auto-updater `ERR_TUNNEL_CONNECTION_FAILED` console errors are environmental; re-run with `--last-failed`)
