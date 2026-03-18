# Wisprflow-Inspired Layout Redesign

**Date:** 2026-03-18
**Branch:** `feature/full-width-topbar`
**Status:** Approved for implementation

---

## Overview

Redesign the PersonalFLOW shell to match the Wisprflow macOS aesthetic: unified chrome surface (TopBar + sidebars share background, no internal borders), a floating main content window with pronounced radius, and a fixed sidebar toggle that never moves.

---

## CSS Variables

`--sidebar` is already defined in `src/renderer/src/styles/globals.css` (maps to `--background`). `bg-sidebar` is safe to use. `var(--gradient-sidebar, var(--sidebar))` is also safe — falls back to `--sidebar` if the gradient var is unset.

---

## Electron Window (`src/electron/windowManager.ts`)

In `createWindow()`, add the following — **macOS only**:

```ts
...(process.platform === 'darwin' ? {
  titleBarStyle: 'hiddenInset',
  trafficLightPosition: { x: 12, y: 16 },
} : {}),
```

Note: the correct Electron API property is `trafficLightPosition` (no trailing 's'). This vertically centers the traffic lights within the 52px TopBar. On non-macOS platforms the existing titlebar behavior is unchanged.

---

## TopBar (`src/renderer/src/components/TopBar/TopBar.tsx`)

- **Root div:** `relative h-[52px] bg-sidebar flex items-center shrink-0` with `style={{ WebkitAppRegion: 'drag' } as React.CSSProperties}`
- **Remove** the gradient bottom border `div` entirely (the `aria-hidden` div with `absolute bottom-0`)
- **Sidebar toggle (☰):**
  - Absolutely positioned on the root div: `absolute top-[12px] left-[16px]`
  - Always visible regardless of sidebar state — `Menu` icon only, no state change
  - `style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}`
- **Content wrapper** (inner div containing left/center/right zones): add `pl-24` (96px) to clear traffic lights (≈72px) + toggle button (28px) + gap
- **Remove** the now-empty `w-[200px]` left zone div
- **Right zone icons (left to right):** Theme dropdown · Notifications bell · Sparkles (AI sidebar opener) · Profile (User)
  - All right-zone buttons: `style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}`
- All other right-zone buttons already present remain unchanged

---

## Left Sidebar — Expanded (`src/renderer/src/components/sidebar/Expanded.tsx`)

- **Remove `SidebarHeader` component** entirely (the `const SidebarHeader` declaration and its JSX usage)
- **Remove unused imports** freed by removal: `ChevronLeft` from lucide-react, `logoColor` PNG import
- **`onCollapse` prop:** remove from `ExpandedSidebar`'s destructured props — it is only used by `SidebarHeader`. Keep `onCollapse` in the `SidebarProps` interface; `Sidebar/index.tsx` continues to pass it (used nowhere in `ExpandedSidebar` after this change, which is fine)
- **Root div classes:** `w-64 h-full flex flex-col overflow-hidden rounded-xl` with `style={{ background: 'var(--gradient-sidebar, var(--sidebar))' }}` — `overflow-hidden` clips nav items at rounded corners
- **Nav starts directly** from top of container with `pt-2` — no header space reserved
- **Nav grouping (already present in `buildNavItems`):**
  - Section "Views" → Contacts, Companies, Network
  - Section "Smart Lists" → Duplicates, Suggestions, Bookmarks
  - Bookmarks item: add `hidden` class or wrap in `{false && ...}` to hide it — do not delete

---

## Left Sidebar — Collapsed (`src/renderer/src/components/sidebar/Collapsed.tsx`)

- **Remove the header `h-[52px]` div** (contains `SidebarLogo`) and its contents
- **Remove `SidebarLogo`** from the JSX; if it becomes the only use of that import, remove the import too
- **Root div classes:** `w-16 bg-sidebar h-full flex flex-col overflow-hidden rounded-xl`
- **Nav starts from top** with `pt-2`

---

## Sidebar Wrapper (`src/renderer/src/components/sidebar/index.tsx`)

The wrapper applies `sidebarStyle` (from `useSidebarShadow()`) as an inline style, which sets `background: 'var(--background)'` and a `boxShadow`. With the unified surface design:

- **Remove `boxShadow`** from `useSidebarShadow()` return value (or set it to `'none'`)
- **Remove `background: 'var(--background)'`** from the inline style — the background is now set on the inner `Expanded/Collapsed` root div via the gradient var. Leaving it overrides the inner background

---

## Main Content Area (`src/renderer/src/layout/AppLayout.tsx`)

- **Body row div:** change to `flex flex-1 overflow-hidden min-h-0 px-1.5 pb-1.5 gap-1.5`
  - `px-1.5 pb-1.5 gap-1.5` creates the floating gaps around sidebar and main content
  - No top padding — TopBar is flush with top of window
- The inner `<div className="flex flex-1 flex-col overflow-hidden min-w-0">` wrapper around `<main>` is kept as-is
- `useOnboarding` import and onboarding redirect are already absent (removed in keen-borg commit) — no action needed

---

## Right Sidebar / AI Chat (`src/renderer/src/components/AiChatSidebar.tsx`)

- **Root div:** replace `bg-background border-l border-border` with `bg-sidebar rounded-xl`
- Do not add `overflow-hidden` — the resize handle at `left-0` must remain interactive

---

## CSS Cleanup (`src/renderer/src/styles/layout.css`)

Remove all of the following from both the light and dark `.sidebar` rules (lines ~38–51):

- `border-right: 1px solid var(--sidebar-border)` — both light and dark variants
- `box-shadow: ...` — both light and dark variants

These create visual artifacts between sidebar and main content with the unified surface design.

---

## Body Row Layout (accurate DOM structure for reference)

```tsx
{/* Body row */}
<div className="flex flex-1 overflow-hidden min-h-0 px-1.5 pb-1.5 gap-1.5">
  <Sidebar ... />

  {/* Inner wrapper */}
  <div className="flex flex-1 flex-col overflow-hidden min-w-0">
    <main className="flex-1 overflow-auto p-4 text-foreground rounded-tl-2xl bg-background">
      ...
    </main>
  </div>

  {aiAssistantOpen && <AiChatSidebar ... />}
</div>
```

---

## Files to Change

| File | Change |
|------|--------|
| `src/electron/windowManager.ts` | `titleBarStyle: 'hiddenInset'` + `trafficLightPosition`, macOS-only guard |
| `src/renderer/src/layout/AppLayout.tsx` | Update body-row padding/gap |
| `src/renderer/src/components/TopBar/TopBar.tsx` | Drag region, content wrapper `pl-24`, absolute sidebar toggle at `left-[16px]`, remove left zone div, remove bottom border div |
| `src/renderer/src/components/sidebar/index.tsx` | Remove `boxShadow` and `background` from `useSidebarShadow` inline style |
| `src/renderer/src/components/sidebar/Expanded.tsx` | Remove `SidebarHeader`, remove `ChevronLeft`/`logoColor` imports, remove `onCollapse` from props, add `overflow-hidden rounded-xl`, hide bookmarks |
| `src/renderer/src/components/sidebar/Collapsed.tsx` | Remove header div + `SidebarLogo`, add `overflow-hidden rounded-xl bg-sidebar` |
| `src/renderer/src/components/AiChatSidebar.tsx` | Replace `bg-background border-l border-border` with `bg-sidebar rounded-xl` |
| `src/renderer/src/styles/layout.css` | Remove `border-right` and `box-shadow` from light + dark `.sidebar` rules |

---

## Out of Scope

- No changes to nav item click handlers or routing
- Right sidebar content/functionality unchanged
- Command palette trigger stays inside main content area
- `SidebarProps.onCollapse` interface field is kept
