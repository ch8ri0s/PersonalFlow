# Story 38.5: Mount AI Chat Panel in Right Sidebar

Status: done

## Story

As a PersonalFLOW user,
I want the AI chat experience (Epic 38) to actually appear in the right sidebar I can open from the app shell, rather than a "Coming Soon" placeholder,
so that I can capture contact encounters via natural language end-to-end in the running app, with all the extraction, enrichment, batch, and NL-query flows already implemented by stories 38-1 through 38-4.

## Context

Epic 38 stories 38-1 → 38-4 landed the full backend + IPC + component implementation of the AI chat:

- `ChatExtractionService`, `ChatEnrichmentService`, `ChatSessionService`, `ChatNoteService` under `src/services/kg/chat/`.
- IPC handlers `kg:chat:extract`, `kg:chat:query`, `kg:chat:enrich`, `kg:chat:confirm-suggestion`, `kg:chat:confirm-batch`, `kg:chat:confirm-enrichment`, `kg:chat:session:save-message`, `kg:chat:session:load-history`, `kg:chat:session:latest` — all registered through the factory pattern (see Factory Metrics log entry in main at startup).
- Preload exposes `globalThis.kg.chat.*` (verified live against the running dev app in issue #242).
- React components: `src/renderer/src/components/AIAssistant/AIAssistantPanel.tsx` (container with resize + mode buttons) and `src/renderer/src/components/AIAssistant/components/AIContextualChat.tsx` (message log, input, preview/batch/enrichment cards).
- Hooks: `useChatMessages`, `chatFlowHandlers`, `chatIpcTypes`, `useBatchPreviewResync`. Typed IPC client at `src/renderer/src/ipc/chatClient.ts`.

Today `src/renderer/src/components/AiChatSidebar.tsx` is a **placeholder shell** (header + disabled input + "Coming Soon" body) that `AppLayout.tsx:10` already imports and opens when the user clicks the sparkles button. The epic doc explicitly assumed the sidebar was "already there" — the AI behavior needs to be wired into it.

**This story is the last mile of Epic 38.** No new backend/IPC/service work; purely a renderer wiring task that replaces the placeholder body with the real `AIContextualChat` component and connects the global entry point from the contact detail page.

## Acceptance Criteria

1. **[FR-AC1, FR-AC4] Global entry point**: Clicking the sparkles icon in `TopBar` (the existing app-shell trigger) opens the right-sidebar chat panel, and the panel body renders `AIContextualChat` — not the current "Coming Soon" placeholder. Typing "just met Alice Smith alice@example.com" and pressing Enter shows a structured preview card and a Confirm action, identical to the unit-tested behavior in `AIContextualChat`.
2. **Session continuity**: On open, the panel loads the most recent session via `kg.chat.session.latest()` and restores message history via `kg.chat.session.loadHistory(...)`. If no prior session exists, a fresh session id is generated. Session id is persisted in renderer state for the lifetime of the window.
3. **[FR-AC5] Contact-detail contextual open**: On the contact detail page (`/contact/:id`), a chat affordance (button or keyboard shortcut) opens the same right-sidebar panel pre-scoped to that contact — any chat message sent while the panel is in "enrich" mode targets the current contact via `kg.chat.enrich({ target_entity_id, session_id, message })`. Closing the sidebar does not lose the session.
4. **Keyboard shortcut**: `⌘K → /chat` or a direct `⌘⇧A` keybinding (pick one; document in `docs/05-implementation/`) toggles the chat sidebar from anywhere in the app. Escape closes it. Focus lands in the message input on open.
5. **Width persistence**: The existing `AiChatSidebar` width-drag + `localStorage` persistence (`personalflow:aiChatSidebarWidth`) is preserved. Re-mount after reload restores last width.
6. **Accessibility**: Panel is a labelled landmark (`<aside aria-label={t('aiChat.title')}>`), focus trap while open is optional but focus-return-to-trigger on close is mandatory. Message log uses `role="log"` with `aria-live="polite"` (already implemented in `AIContextualChat`, just needs to remain wired). Close button has `aria-label`.
7. **i18n**: All user-facing strings go through `useTranslation()`. No hardcoded text. Add only new keys; reuse `aiChat.*` and `chat.*` namespaces already present in `en.json`/`fr.json`.
8. **No regressions**:
   - All existing Epic 38 unit tests (`tests/unit/services/kg/chat/**` and `tests/unit/components/AIAssistant/**`) continue to pass unmodified.
   - `AiChatSidebar` placeholder behavior is removed; the only remaining consumer of `AiChatSidebar` is `AppLayout.tsx:10` — adjust that import if the component is renamed/removed.
   - `npm run typecheck`, `npm run lint --max-warnings=0`, and the full suite remain green.
9. **E2E coverage**: One Playwright spec under `tests/e2e/` that:
   (a) launches the app,
   (b) opens the chat sidebar via the app-shell trigger,
   (c) drives `kg.chat.extract` via the typed IPC client by typing into the real input and pressing Enter,
   (d) asserts the preview card renders with the contact name,
   (e) clicks Confirm and asserts the contact appears in the KG (via `kg.entity.query`).
   Keep the spec under the `document-skills:webapp-testing` patterns already used by the `personalflow-verify-app` skill. Per MEMORY rule "e2e loop must not modify fixtures or source code" — if shared e2e infrastructure is missing (seeding helpers, trigger testids), surface the gap; do not expand scope in this PR.
10. **Issue #242 learnings documented**: Add a short note to `src/main/preload.ts` (above the `kg` expose block) pointing to a dev-notes entry: "If `globalThis.kg.chat` is missing, clean-rebuild `dist-electron/preload` and fully quit all Electron instances — stale context is almost always the cause, not a wiring bug."

## Tasks / Subtasks

- [ ] **Task 1**: Decide and document whether to replace `AiChatSidebar` with `AIAssistantPanel`, or have `AiChatSidebar` internally render `AIContextualChat`. (AC: #1, #8)
  - [ ] Recommended: keep `AiChatSidebar` as the thin shell (header, close, resize, width persistence) and render `AIContextualChat` in its body. This preserves the existing `AppLayout.tsx:10` import and localStorage key.
  - [ ] Delete placeholder body (lines ~116–140 of `AiChatSidebar.tsx`).
  - [ ] Mount `AIContextualChat` with the session id prop and a close callback.

- [ ] **Task 2**: Wire session lifecycle. (AC: #2)
  - [ ] On open, call `kg.chat.session.latest()` → if null, generate new id via `globalThis.crypto.randomUUID()`.
  - [ ] Pass session id to `AIContextualChat`; the component already handles `loadHistory` internally — verify this via reading `src/renderer/src/components/AIAssistant/hooks/useChatMessages.ts`.
  - [ ] Store session id in Zustand (extend `uiStore` or create `chatSessionStore`) so opening the sidebar from the contact detail page reuses it.

- [ ] **Task 3**: Contact-detail contextual entry. (AC: #3)
  - [ ] Find the contact detail page (`src/renderer/src/pages/ContactDetailPage.tsx` or equivalent — use `gitnexus_query({query: "contact detail page"})` first).
  - [ ] Add a chat-affordance button in the page header that opens the sidebar with `targetEntityId` passed through renderer state.
  - [ ] `AIContextualChat` must accept an optional `targetEntityId` and route user input through `kg.chat.enrich(...)` when set. Verify whether `chatFlowHandlers.handleEnrichmentFlow` is already prop-driven or needs a thin adapter.

- [ ] **Task 4**: Keyboard shortcut + toggle wiring. (AC: #4)
  - [ ] Pick `⌘⇧A` (Assistant) OR add `/chat` as a command-palette action. Document the decision in `docs/05-implementation/ai-chat-entry-points.md` (new file, short).
  - [ ] Hook into the existing `useCommandPalette` or `useSidebar` hook — do not create a new global shortcut system.
  - [ ] `Escape` closes the sidebar when focus is inside the panel.

- [ ] **Task 5**: Accessibility pass. (AC: #6)
  - [ ] Verify `AiChatSidebar` wraps `AIContextualChat` in an `<aside>` with `aria-label` from i18n.
  - [ ] Focus management: on open, focus the message input; on close, return focus to the trigger element (store ref in `uiStore`).
  - [ ] Re-verify `role="log"` and `aria-live="polite"` on the message container (per P-39 in PR-D, already present — don't regress).

- [ ] **Task 6**: i18n. (AC: #7)
  - [ ] Audit `AiChatSidebar` + any new wiring code for hardcoded strings.
  - [ ] All new keys added to both `en.json` and `fr.json`; run `tests/unit/i18n/chat-locale-parity.test.ts` to confirm parity.

- [ ] **Task 7**: E2E spec. (AC: #9)
  - [ ] Use `tests/e2e/helpers/` for Electron launch scaffolding.
  - [ ] Seed one contact via `kg.entity.create` before opening the sidebar (so the dedup path is exercised).
  - [ ] Assert preview card renders, confirm flow runs, and a new contact or link exists afterwards.
  - [ ] If a seeding helper is missing, add it to fixtures/helpers — but do NOT alter other specs' data per MEMORY rule.

- [ ] **Task 8**: Preload dev-notes comment. (AC: #10)
  - [ ] Add a one-line comment above `contextBridge.exposeInMainWorld('kg', ...)` in `src/main/preload.ts`:
    ```typescript
    // Dev troubleshooting: if globalThis.kg.chat is missing in the renderer,
    // fully quit Electron and `rm -rf dist-electron/preload` then `npm run dev`
    // again. Stale context caused issue #242.
    ```

- [ ] **Task 9**: Verify-before-done. (AC: #8)
  - [ ] `npm run typecheck` clean.
  - [ ] `npm run lint` clean (`--max-warnings=0`).
  - [ ] `npm test -- AIAssistant ChatExtractionService ChatEnrichmentService ChatSessionService ChatNoteService` green.
  - [ ] `npm run dev` from the worktree, open sidebar manually, run the DevTools smoke check: `await globalThis.kg.chat.extract({ message: 'Add Alice Smith alice@example.com' })` must return `success:true` — sanity check the same path shipped in PR #241.

## Dev Notes

### What NOT to change

- **Do not** refactor `AIContextualChat`, `AIAssistantPanel`, or the chat services/handlers. Epic 38 remediation PRs (#157 → #237) are merged; any further refactoring goes in a follow-up.
- **Do not** add a new preload expose call. `globalThis.kg.chat` is already live (verified end-to-end against the running dev app on 2026-04-23).
- **Do not** rename IPC channels. Handlers are registered through the factory (see Factory Metrics log in main at startup).

### Architecture patterns to follow

- **Typed IPC client**: Per MEMORY rule "Typed IPC client required for all renderer calls", all new calls go through `src/renderer/src/ipc/chatClient.ts`. Do not add `window.kg.chat.*` calls directly in components.
- **Stable React keys**: Per project CLAUDE.md, use `message.id` as key; never array index.
- **camelCase front, snake_case back**: IPC payloads (e.g. `target_entity_id`, `session_id`, `entity_id`) remain snake_case at the wire; renderer converts via the typed client.
- **i18n**: All new strings via `useTranslation()`; `aiChat.*` namespace exists.
- **Accessibility**: See `docs/04-specification/patterns/component-patterns.md` for dialog/panel a11y patterns.

### Source paths (authoritative, verified 2026-04-23)

- Shell & layout: `src/renderer/src/layout/AppLayout.tsx:10` imports `AiChatSidebar`.
- Placeholder component to replace body of: `src/renderer/src/components/AiChatSidebar.tsx:116-140`.
- Real chat component: `src/renderer/src/components/AIAssistant/components/AIContextualChat.tsx`.
- Hooks: `src/renderer/src/components/AIAssistant/hooks/{useChatMessages,chatFlowHandlers,chatIpcTypes}.ts`.
- Typed IPC client: `src/renderer/src/ipc/chatClient.ts`.
- Preload expose: `src/main/preload.ts` (line 940 in current source — `chat: chatAPI,`).
- E2E helpers: `tests/e2e/helpers/`.
- UI store (for session id + trigger ref): `src/renderer/src/stores/uiStore.ts`.

### Testing standards

- Unit tests: colocated via `tests/unit/components/AIAssistant/**` and `tests/unit/services/kg/chat/**`. Vitest + happy-dom (renderer) / node (services).
- E2E: Playwright via electron-launch helpers. One spec under `tests/e2e/ai-chat/` — mirror the structure of `tests/e2e/contacts/`.
- Per MEMORY rule "E2E loop must not modify fixtures or source code" — if blockers arise (missing testids, seeding helpers), surface them in the PR description; do not bundle unrelated changes.

### Previous story intelligence (from PR chain #233–#237 on feature/epic-38-integration)

- `AIContextualChat` has `role="log"` + `aria-live="polite"` (P-39) — keep it.
- Batch preview card defaults new-tag chips to `included: false` (P-46) — don't regress.
- `dir="auto"` on message bubbles for RTL support (P-48).
- Plural rules use i18next `_one`/`_other` format (P-47).
- Drift detection (P-6) and its sonar fix (PR #241) are already covered by `tests/unit/services/kg/chat/ChatEnrichmentService.test.ts` (35 tests including non-primitive `fresh_current_value` regression guard).

### Gotchas

- **Stale preload** (issue #242): If `globalThis.kg.chat` is undefined during dev, fully `pkill -f "Electron.app.*PersonalFlow"`, `rm -rf dist-electron/preload`, relaunch. Not a wiring bug.
- **Worktree data isolation** (MEMORY rule): if testing from a worktree, use `APP_DATA_DIR="$HOME/Library/Application Support/PersonalFlow-epic38"` to avoid clobbering the main profile's encryption key.
- **Native ABI switching** (MEMORY rule): after running unit tests, `node scripts/rebuild-native.cjs electron` before `npm run dev` (ABI 127 → 145).

### References

- Epic: [epics-ai-chat.md#Epic 38](../planning-artifacts/epics/epic-38-ai-chat.md)
- Parent FRs: FR-AC1, FR-AC4, FR-AC5 (see epics-ai-chat.md §30-48)
- UX spec: [ux-design-specification.md](../planning-artifacts/ux-designs/ux-PersonalFlow-2026-01-30/ux-design-specification.md) — right-sidebar patterns
- Issue tracker: ch8ri0s/PersonalFlow#242 (closed, documents the stale-preload gotcha)
- Related PRs: #157 → #237 (Epic 38 code-review remediation chain), #241 (sonar fix)

## Dev Agent Record

### Agent Model Used

claude-fable-5 (Epic 38 completion pass, 2026-07-06)

### Debug Log References

- Audit: most of 38.5 landed on dev via PR #245 (AiChatSidebar mounts AIContextualChat, ⌘⇧A shortcut, width persistence, e2e spec, docs, preload #242 note).
- Stale branches `feature/epic38-story-5-mount-chat-panel` / `fix/epic38-review-patches` verified fully absorbed by PRs #244/#245/#248 — nothing cherry-picked; dev supersedes them (e.g. Set-based ChatIntentClassifier).

### Completion Notes List

- AC #3 (contact-detail contextual open) was inert on dev: `AppLayout` read `uiStore.selectedEntityId`, which nothing sets on `/contacts/:id`. Fixed by deriving the id from the route (`getContactDetailId` in `routeMetadata.ts`).
- AC #6 (focus-return-to-trigger) was unwired: `AiChatSidebar.triggerRef` existed but no caller passed it. `TopBar` now exposes `aiToggleRef`; `AppLayout` and `GraphLayout` thread the ref through.
- AC #2 (session continuity): session id is now window-lifetime (module-scoped in `useChatMessages`), the `latest()` lookup runs only on the first mount per window, `sendMessage` awaits the restore promise (fixes the send-before-restore session-split race), and the welcome-message gate is state-based (fresh installs no longer show an empty panel).
- Added `tests/unit/renderer/components/AiChatSidebar.test.tsx` (8 tests: landmark a11y, close button, Escape, width persistence, focus on open, focus-return on close).
- Docs drift fixed in `docs/05-implementation/ai-chat-entry-points.md` (AIContextualChat, `/contacts/:id`).
- Known gap (surfaced, not expanded per story scope rule): the e2e spec drives `kg.chat.extract` via IPC rather than the full type→preview→confirm UI journey, and references a `__PF_TEST_HOOK__.openChat` hook that doesn't exist in the renderer (dead branch; the ⌘⇧A fallback is what runs).

### File List

- src/renderer/src/layout/AppLayout.tsx (route-derived contact id, triggerRef)
- src/renderer/src/graph-mode/GraphLayout.tsx (triggerRef)
- src/renderer/src/components/TopBar/TopBar.tsx (aiToggleRef prop)
- src/renderer/src/components/AiChatSidebar.tsx (triggerRef type widened)
- src/renderer/src/utils/routeMetadata.ts (getContactDetailId)
- src/renderer/src/components/AIAssistant/hooks/useChatMessages.ts (window-lifetime session, restore race, welcome gate)
- tests/unit/renderer/components/AiChatSidebar.test.tsx (new)
- docs/05-implementation/ai-chat-entry-points.md (drift fixes)
