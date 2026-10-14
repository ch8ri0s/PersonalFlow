# AI Chat entry points

Shipped with Story 38.5 (mount AIContextualChat in the right rail).

## Global toggle

- **Shortcut:** `⌘⇧A` on macOS, `Ctrl+Shift+A` on Windows/Linux.
- **Button:** the sparkles icon in `TopBar` already mapped to `toggleAiAssistant` in `uiStore`.
- **Hook:** [`useAiChatShortcut`](../../src/renderer/src/hooks/ui/useAiChatShortcut.ts). Wired once in `AppShell` (`src/renderer/src/layout/AppShell.tsx`) and once in `GraphLayout` so the shortcut is live in both view modes.

### Why `⌘⇧A`, not `⌘/` or `⌘J`?

- `⌘K` is taken by the command palette (`useCommandPalette`). We intentionally don't reuse it so the two don't fight for focus.
- `⌘/` is convention-preserved for line comments in inputs / editors.
- `⌘J` clashes with macOS conventions in several native apps (e.g. "justify").
- `⌘⇧A` = "**A**ssistant", unclaimed by existing shell, easy to chord one-handed.

## Contextual entry — contact detail

When the panel is opened on `/contacts/:id`, the shell (`src/renderer/src/layout/ShellSidePanels.tsx`) forwards:

- `currentPage="contact-detail"`
- `selectedData={ entity_id: <currentContactId> }`

`useChatMessages` reads `selectedData.entity_id` and sets `routeTargetEntityId` on the handler context. Follow-up messages then route through `kg.chat.enrich` against that entity by default — pronoun/entity-context resolution still wins when the user explicitly references someone else in the session.

## Close behaviour

- The close button (`X` in the header) calls the `onClose` prop which maps to `setAiAssistantOpen(false)`.
- Pressing `Escape` while focus is inside the panel closes it (`AiChatSidebar` `onKeyDown`).
- On unmount the panel returns focus to the triggering element if a `triggerRef` was supplied. When the panel was opened via the keyboard shortcut we don't have a trigger ref; focus stays on the document body (browser default).

## Width persistence

Unchanged from the pre-Story-38.5 placeholder: stored in `localStorage` under `personalflow:aiChatSidebarWidth` with min 320 / max 640 / default 384. Drag the left edge to resize.

## Issue #242 gotcha (for dev)

If `globalThis.kg.chat` is ever undefined in the renderer:

```bash
pkill -f "Electron.app.*PersonalFlow"
rm -rf dist-electron/preload
APP_DATA_DIR="$HOME/Library/Application Support/PersonalFlow-epic38" npm run dev
```

The preload is rebuilt fresh and Electron re-binds. See `src/main/preload.ts` above the `contextBridge.exposeInMainWorld('kg', …)` block for the inline comment reminder.
