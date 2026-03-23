# Wisprflow Layout Redesign Implementation Plan

> **For agentic workers:** REQUIRED: Use superpowers:subagent-driven-development (if subagents available) or superpowers:executing-plans to implement this plan. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Redesign the PersonalFLOW shell to match Wisprflow's macOS aesthetic — unified chrome surface (TopBar + sidebars share background, no borders), floating main content with radius, fixed sidebar toggle.

**Architecture:** Eight targeted file edits touching Electron window config, the TopBar component, both sidebar variants, the sidebar wrapper, the AI chat sidebar, AppLayout body row, and the layout CSS. No new files needed. All changes are isolated to visual structure — no routing, state, or data logic is touched.

**Tech Stack:** Electron (windowManager), React + TypeScript + Tailwind 4 (components), CSS custom properties (`--sidebar`, `--gradient-sidebar`)

**Spec:** `docs/superpowers/specs/2026-03-18-wisprflow-layout-design.md`

---

## Task 1: Electron — hiddenInset title bar

**Files:**
- Modify: `src/electron/windowManager.ts:141-156`

- [ ] **Step 1: Add `titleBarStyle` + `trafficLightPosition` to `BrowserWindow` options**

In `createWindow()`, replace:

```ts
mainWindow = new BrowserWindow({
  width: 1200,
  height: 800,
  icon: iconPath,
  title: isDev ? 'PersonalFLOW (Dev)' : 'PersonalFLOW',
  webPreferences: {
```

with:

```ts
mainWindow = new BrowserWindow({
  width: 1200,
  height: 800,
  icon: iconPath,
  title: isDev ? 'PersonalFLOW (Dev)' : 'PersonalFLOW',
  ...(process.platform === 'darwin'
    ? {
        titleBarStyle: 'hiddenInset' as const,
        trafficLightPosition: { x: 12, y: 16 },
      }
    : {}),
  webPreferences: {
```

- [ ] **Step 2: Typecheck**

```bash
npm run typecheck 2>&1 | grep -E "windowManager|error" | head -20
```

Expected: no errors in `windowManager.ts`.

- [ ] **Step 3: Commit**

```bash
git add src/electron/windowManager.ts
git commit -m "feat(window): hiddenInset title bar with traffic light position"
```

---

## Task 2: CSS — remove sidebar border and shadow

**Files:**
- Modify: `src/renderer/src/styles/layout.css:38-51`

- [ ] **Step 1: Remove `border-right` and `box-shadow` from both light and dark `.sidebar` rules**

In `layout.css`, the `.sidebar` rule (around line 38) currently contains:

```css
border-right: 1px solid var(--sidebar-border);
box-shadow: 1px 0 3px rgba(0, 0, 0, 0.04), 4px 0 16px rgba(0, 0, 0, 0.04);
```

And the `.dark .sidebar` rule (around line 49) contains:

```css
border-right: 1px solid var(--sidebar-border);
box-shadow: 1px 0 3px rgba(0, 0, 0, 0.12), 4px 0 16px rgba(0, 0, 0, 0.08);
```

Remove both `border-right` and `box-shadow` lines from both rules. Leave all other properties intact.

- [ ] **Step 2: Lint**

```bash
npm run lint 2>&1 | grep -E "layout.css|error" | head -10
```

Expected: no errors.

- [ ] **Step 3: Commit**

```bash
git add src/renderer/src/styles/layout.css
git commit -m "style(sidebar): remove border-right and box-shadow for unified surface"
```

---

## Task 3: Sidebar wrapper — strip inline background and shadow

**Files:**
- Modify: `src/renderer/src/components/sidebar/index.tsx:8-17`

- [ ] **Step 1: Strip `boxShadow` and `background` from `useSidebarShadow`**

Replace the entire `useSidebarShadow` function:

```ts
function useSidebarShadow(): React.CSSProperties {
  const shadow = useDarkModeShadow();
  return React.useMemo(
    () => ({
      boxShadow: shadow,
      background: 'var(--background)',
    }),
    [shadow]
  );
}
```

with:

```ts
function useSidebarShadow(): React.CSSProperties {
  return {};
}
```

The `useDarkModeShadow` import from `./components` will now be unused — remove it from the import line too:

```ts
// Before:
import { useDarkModeShadow } from './components';

// After — remove entirely if useDarkModeShadow is the only import:
// (check if other exports from './components' are still used in this file first)
```

- [ ] **Step 2: Check for remaining usages of `useDarkModeShadow` in the file, then lint + typecheck**

```bash
grep -n "useDarkModeShadow" src/renderer/src/components/sidebar/index.tsx
npm run typecheck 2>&1 | grep "sidebar/index" | head -10
npm run lint -- --max-warnings 0 src/renderer/src/components/sidebar/index.tsx 2>&1 | head -20
```

Expected: no usages, no errors.

- [ ] **Step 3: Commit**

```bash
git add src/renderer/src/components/sidebar/index.tsx
git commit -m "style(sidebar): remove inline background and shadow override from wrapper"
```

---

## Task 4: Collapsed sidebar — remove header, add radius

**Files:**
- Modify: `src/renderer/src/components/sidebar/Collapsed.tsx`

- [ ] **Step 1: Remove header div (contains `SidebarLogo`) and fix root div classes**

In `Collapsed.tsx`:

1. Find and delete the header `<div>` block:
```tsx
<div
  data-testid={tid(testIdPrefix, 'header', FALLBACK_PREFIX)}
  className="h-[52px] flex items-center justify-center"
>
  <SidebarLogo
    isDev={isDev}
    testIdPrefix={testIdPrefix}
    fallbackPrefix={FALLBACK_PREFIX}
  />
</div>
```

2. Update the root div `className`:
```tsx
// Before:
className="w-16 bg-sidebar h-full flex flex-col"

// After:
className="w-16 bg-sidebar h-full flex flex-col overflow-hidden rounded-xl pt-2"
```

3. Remove `SidebarLogo` from the import — find the import line:
```ts
import {
  tid,
  buildNavItems,
  getNavSection,
  SidebarLogo,
  CollapsedNavItem,
} from './components';
```
Remove `SidebarLogo,` from it.

- [ ] **Step 2: Typecheck + lint**

```bash
npm run typecheck 2>&1 | grep "Collapsed" | head -10
npm run lint -- --max-warnings 0 src/renderer/src/components/sidebar/Collapsed.tsx 2>&1 | head -20
```

Expected: no errors.

- [ ] **Step 3: Commit**

```bash
git add src/renderer/src/components/sidebar/Collapsed.tsx
git commit -m "style(sidebar): remove header, add rounded-xl to collapsed sidebar"
```

---

## Task 5: Expanded sidebar — remove SidebarHeader, add radius, hide bookmarks

**Files:**
- Modify: `src/renderer/src/components/sidebar/Expanded.tsx`

- [ ] **Step 1: Remove `SidebarHeader` component declaration**

Delete the entire `const SidebarHeader` block (lines ~32–70 in current file — from `const SidebarHeader: React.FC<...>` through its closing `);`).

- [ ] **Step 2: Remove unused imports freed by `SidebarHeader` deletion**

Remove these two imports:
```ts
import { ChevronLeft } from 'lucide-react';
import logoColor from '../../assets/logo-color.png';
```

- [ ] **Step 3: Remove `SidebarHeader` JSX usage and `onCollapse` from destructured props**

In the `ExpandedSidebar` component:

1. Remove `onCollapse` from the destructured props:
```tsx
// Before:
} = ({
  collapsed: _collapsed,
  currentPath,
  onCollapse,
  'data-testid': testIdPrefix,
}) => {

// After:
} = ({
  collapsed: _collapsed,
  currentPath,
  'data-testid': testIdPrefix,
}) => {
```

2. Delete the `<SidebarHeader ... />` JSX inside the return.

- [ ] **Step 4: Update root div — add `overflow-hidden rounded-xl`**

```tsx
// Before:
<div
  className="w-64 h-full flex flex-col"
  style={{ background: 'var(--gradient-sidebar, var(--sidebar))' }}

// After:
<div
  className="w-64 h-full flex flex-col overflow-hidden rounded-xl"
  style={{ background: 'var(--gradient-sidebar, var(--sidebar))' }}
```

- [ ] **Step 5: Hide bookmarks nav item**

In `getNavSection(navItems, 'smartLists').map(...)`, wrap the `<ExpandedNavItem>` for bookmarks:

The bookmarks item has `path: '/bookmarks'`. The cleanest approach is to add a `hidden` prop check inline:

```tsx
{getNavSection(navItems, 'smartLists').map((item) => (
  <ExpandedNavItem
    key={item.path}
    item={item}
    currentPath={currentPath}
    testIdPrefix={testIdPrefix}
    fallbackPrefix={FALLBACK_PREFIX}
    tNavigation={tNavigation}
    className={item.path === '/bookmarks' ? 'hidden' : undefined}
  />
))}
```

If `ExpandedNavItem` doesn't accept a `className` prop, wrap instead:
```tsx
{getNavSection(navItems, 'smartLists').map((item) =>
  item.path === '/bookmarks' ? null : (
    <ExpandedNavItem
      key={item.path}
      item={item}
      currentPath={currentPath}
      testIdPrefix={testIdPrefix}
      fallbackPrefix={FALLBACK_PREFIX}
      tNavigation={tNavigation}
    />
  )
)}
```

- [ ] **Step 6: Typecheck + lint**

```bash
npm run typecheck 2>&1 | grep "Expanded" | head -10
npm run lint -- --max-warnings 0 src/renderer/src/components/sidebar/Expanded.tsx 2>&1 | head -20
```

Expected: no errors.

- [ ] **Step 7: Commit**

```bash
git add src/renderer/src/components/sidebar/Expanded.tsx
git commit -m "style(sidebar): remove SidebarHeader, add rounded-xl, hide bookmarks"
```

---

## Task 6: TopBar — drag region, absolute toggle, reorder icons, remove border

**Files:**
- Modify: `src/renderer/src/components/TopBar/TopBar.tsx`

- [ ] **Step 1: Add drag region to root div, remove bottom border div**

Update the root `<div>`:
```tsx
// Before:
<div
  className="relative h-[52px] px-4 bg-background flex items-center shrink-0"
  data-testid="topbar-container"
>
  {/* Gradient bottom border */}
  <div
    className="absolute bottom-0 left-0 right-0 h-px"
    style={{
      background: 'var(--gradient-toolbar-border, var(--border))',
    }}
    aria-hidden="true"
  />

// After:
<div
  className="relative h-[52px] bg-sidebar flex items-center shrink-0"
  data-testid="topbar-container"
  style={{ WebkitAppRegion: 'drag' } as React.CSSProperties}
>
```

- [ ] **Step 2: Add absolutely-positioned sidebar toggle**

After the root div opening tag, add the toggle as the first child:

```tsx
{/* Sidebar toggle — pinned top-left, always visible */}
<Tooltip>
  <TooltipTrigger asChild>
    <Button
      variant="ghost"
      size="icon"
      onClick={onToggleSidebar}
      className="absolute top-[12px] left-[16px] h-8 w-8 hover:bg-muted text-muted-foreground hover:text-foreground"
      style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}
      aria-label={tAccessibility('toggleSidebar')}
      data-testid="topbar-sidebar-toggle"
    >
      <Menu size={16} aria-hidden="true" />
    </Button>
  </TooltipTrigger>
  <TooltipContent>
    <p>{tAccessibility('toggleSidebar')}</p>
  </TooltipContent>
</Tooltip>
```

- [ ] **Step 3: Replace the content zones — remove left zone div, add `pl-24` wrapper**

Replace the existing three-zone structure:
```tsx
{/* Left zone — sidebar toggle (consistent Menu icon, like Wispr) */}
<div className="w-[200px] flex items-center gap-2">
  <Tooltip>
    ...toggle button...
  </Tooltip>
</div>
```

Remove that entire left zone div (the toggle is now absolute). Then wrap the center + right in a content wrapper with `pl-24`:

```tsx
{/* Content wrapper — pl-24 clears traffic lights + absolute toggle */}
<div className="flex items-center w-full pl-24 pr-4">
  {/* Center zone — ViewModeToggle */}
  <div className="flex-1 flex items-center justify-center">
    {onViewModeChange && (
      <ViewModeToggle
        viewMode={viewMode}
        onViewModeChange={onViewModeChange}
      />
    )}
  </div>

  {/* Right zone */}
  <div className="flex items-center justify-end gap-1">
    <ThemeDropdown ... />
    {/* Notification bell */}
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="h-8 w-8 hover:bg-muted text-muted-foreground hover:text-foreground"
          style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}
          aria-label={tAccessibility('notifications')}
          data-testid="topbar-notifications"
        >
          <Bell size={16} aria-hidden="true" />
        </Button>
      </TooltipTrigger>
      <TooltipContent><p>{tAccessibility('notifications')}</p></TooltipContent>
    </Tooltip>

    {/* AI sidebar toggle (Sparkles) */}
    {onToggleAiAssistant && (
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            variant="ghost"
            size="icon"
            onClick={onToggleAiAssistant}
            className={cn(
              'h-8 w-8 hover:bg-muted text-muted-foreground hover:text-foreground',
              aiAssistantOpen && 'bg-blue-accent text-blue-primary'
            )}
            style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}
            aria-label={tAccessibility('toggleAiAssistant')}
            data-testid="topbar-ai-toggle"
          >
            <Sparkles size={16} aria-hidden="true" />
          </Button>
        </TooltipTrigger>
        <TooltipContent><p>{tSettings('ai')}</p></TooltipContent>
      </Tooltip>
    )}

    {/* Profile */}
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="h-8 w-8 hover:bg-muted text-muted-foreground hover:text-foreground"
          style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}
          aria-label={tAccessibility('profileMenu')}
          data-testid="topbar-profile"
        >
          <User size={16} aria-hidden="true" />
        </Button>
      </TooltipTrigger>
      <TooltipContent><p>{tAccessibility('profileMenu')}</p></TooltipContent>
    </Tooltip>
  </div>
</div>
```

Note: The `ThemeDropdown` sub-component also needs `style={{ WebkitAppRegion: 'no-drag' }}` on its `DropdownMenuTrigger` `<Button>`. Add it there too.

- [ ] **Step 4: Typecheck + lint**

```bash
npm run typecheck 2>&1 | grep "TopBar" | head -10
npm run lint -- --max-warnings 0 src/renderer/src/components/TopBar/TopBar.tsx 2>&1 | head -20
```

Expected: no errors.

- [ ] **Step 5: Commit**

```bash
git add src/renderer/src/components/TopBar/TopBar.tsx
git commit -m "style(topbar): drag region, absolute sidebar toggle, unified bg, remove border"
```

---

## Task 7: AppLayout — floating body row

**Files:**
- Modify: `src/renderer/src/layout/AppLayout.tsx`

- [ ] **Step 1: Update body row div classes**

Find the body row div (currently `className="flex flex-1 overflow-hidden min-h-0"`):

```tsx
// Before:
<div className="flex flex-1 overflow-hidden min-h-0">

// After:
<div className="flex flex-1 overflow-hidden min-h-0 px-1.5 pb-1.5 gap-1.5">
```

That's the only change in this file.

- [ ] **Step 2: Typecheck + lint**

```bash
npm run typecheck 2>&1 | grep "AppLayout" | head -10
npm run lint -- --max-warnings 0 src/renderer/src/layout/AppLayout.tsx 2>&1 | head -10
```

Expected: no errors.

- [ ] **Step 3: Commit**

```bash
git add src/renderer/src/layout/AppLayout.tsx
git commit -m "style(layout): floating body row with px-1.5 pb-1.5 gap-1.5"
```

---

## Task 8: AiChatSidebar — unified surface + radius

**Files:**
- Modify: `src/renderer/src/components/AiChatSidebar.tsx`

- [ ] **Step 1: Update root div classes**

Find the root div of `AiChatSidebar` (contains `border-l border-border bg-background`). Replace `bg-background border-l border-border` with `bg-sidebar rounded-xl`:

```tsx
// Before (find the root div — it will contain these classes):
className="... border-l border-border ... bg-background ..."

// After — replace those three class tokens:
className="... bg-sidebar rounded-xl ..."
```

Keep all other classes (`h-full`, `flex-shrink-0`, `flex`, `flex-col`, `relative`, etc.) intact.

- [ ] **Step 2: Typecheck + lint**

```bash
npm run typecheck 2>&1 | grep "AiChatSidebar" | head -10
npm run lint -- --max-warnings 0 src/renderer/src/components/AiChatSidebar.tsx 2>&1 | head -10
```

Expected: no errors.

- [ ] **Step 3: Commit**

```bash
git add src/renderer/src/components/AiChatSidebar.tsx
git commit -m "style(ai-sidebar): unified bg-sidebar surface with rounded-xl"
```

---

## Task 9: Full typecheck + lint + visual verification

- [ ] **Step 1: Full typecheck**

```bash
npm run typecheck 2>&1 | tail -5
```

Expected: `Found 0 errors.`

- [ ] **Step 2: Full lint**

```bash
npm run lint 2>&1 | tail -5
```

Expected: `0 warnings, 0 errors`

- [ ] **Step 3: Visual check in dev**

```bash
cd /Users/olivier/Projects/PersonalFlow/.claude/worktrees/full-width-topbar
npm run dev
```

Verify:
- Native title bar gone — traffic lights float over TopBar
- TopBar, left sidebar, right sidebar all same background — no borders between them
- Sidebar toggle (☰) always at top-left, right of traffic lights
- No chevron `‹` in expanded sidebar header
- Main content area has dark bg with rounded corners, floats with gap
- Bookmarks hidden from Smart Lists section
- Sparkles button opens/closes AI sidebar; AI sidebar has same bg + rounded corners

- [ ] **Step 4: Final commit if any last-minute fixes**

```bash
git add -p
git commit -m "style(layout): final visual polish fixes"
```
