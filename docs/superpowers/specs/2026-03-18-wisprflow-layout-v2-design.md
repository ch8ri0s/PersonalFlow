# Wisprflow Layout v2 — Design Spec

**Date:** 2026-03-18
**Branch:** `feature/full-width-topbar`
**Status:** Approved for implementation

---

## Overview

Second iteration of the Wisprflow-inspired layout. Fixes bugs introduced in v1 and adds brand identity to the sidebar. The goal: TopBar + sidebars form one unified chrome frame; main content sits *inside* that frame with square inset corners; brand identity is present without a wordmark in the TopBar.

---

## Problems Being Fixed

| # | Problem | Root cause |
|---|---------|-----------|
| 1 | Expanded sidebar invisible in light mode | `--sidebar` = `--background` in default palette; no distinct bg set on expanded sidebar root |
| 2 | Bookmarks item still visible in collapsed sidebar | Filter only applied to `Expanded.tsx`, not `Collapsed.tsx` |
| 3 | Job title / secondary text low contrast in light mode | `text-muted-foreground` = `#3F88C5` on `#FBFBFF` ≈ 3:1 ratio (WCAG AA requires 4.5:1) |
| 4 | Main window has `rounded-tl-2xl` outer radius — looks wrong | Should have no corner radius where it meets the chrome frame; only outer edges of frame round |
| 5 | No brand identity after `SidebarHeader` removal | Logo and wordmark were removed; nothing replaced them |

---

## Design Decisions

### Chrome Frame
TopBar + left sidebar + right AI sidebar all share `bg-sidebar`. The outer `border-radius` on the window comes from the Electron `titleBarStyle: 'hiddenInset'` window shape. The chrome surface has no internal radii.

### Main Window Corner Radius
- Remove `rounded-tl-2xl` from `<main>` — the top-left corner where main meets sidebar+topbar is now square (flush with the chrome)
- Keep `rounded-xl` on the sidebar itself (bottom corners only are visible; top is flush with TopBar)
- The `gap-1.5` spacing from AppLayout creates the visual "floating" effect

### Sidebar Background — Light Mode Fix
The default palette has `--sidebar: var(--background)` which makes the sidebar invisible in light mode. The sidebars already set `bg-sidebar` but need an explicit colour token per palette. Solution: add `--sidebar` = distinct light value in the default `:root` palette (currently `#FBFBFF` → change to `#F0F2F6`, a very light cool grey — distinct from `--background` but not jarring). All other palettes already have distinct `--sidebar` values.

### Brand Identity

**Brand mark text is a branding constant, not a translatable string.** "PF", "Personal", and "FLOW" are hardcoded product brand elements — not user-facing UI copy. They are exempt from the i18n rule (same treatment as a logo SVG). No translation keys are needed.

**Collapsed sidebar** (`Collapsed.tsx`):
- Orange gradient icon mark: `w-[34px] h-[34px] rounded-[9px]` with `bg-gradient-to-br from-[#F2994A] to-[#e07740]`
- Shows "PF" text in white, `font-size: 0.65rem`, `font-weight: 800`
- Pinned at the top, `mx-auto mb-3`, above the first nav item

**Expanded sidebar** (`Expanded.tsx`) — Option A (horizontal lockup with animation):
- Container: `flex items-center gap-0 px-3 py-3 border-b border-border/30 mb-1.5 overflow-hidden`
- Icon: statically `w-[22px] h-[22px] rounded-[6px]` (small size — `ExpandedSidebar` is always the expanded state; no transition needed here)
- Wordmark: `ml-2` flex column — `<span>Personal</span>` in `text-[0.68rem] font-normal text-foreground/50` and `<span>FLOW</span>` in `text-[0.95rem] font-extrabold text-[#F2994A] tracking-widest`
- The visual transition between icon-only and icon+wordmark is a natural consequence of swapping `CollapsedSidebar` ↔ `ExpandedSidebar` in `Sidebar/index.tsx` (already animated via CSS width transition on the wrapper). No additional CSS transition is needed on the brand elements themselves.

### Bookmarks Filter — Collapsed Sidebar
In `Collapsed.tsx`, the `smartLists` section map must skip items where `item.path === '/bookmarks'` (same pattern already applied in `Expanded.tsx`).

### Readability — Secondary Text
`text-muted-foreground` in the default light palette resolves to `#3F88C5` (brand blue) — this was designed for sidebar nav items where the blue reads well against the sidebar background, but is too low-contrast for secondary text on the white main content area.

Fix: In `DetailPageHeader.tsx`, replace `text-muted-foreground` with `text-foreground/60` on the job title / position fields **only**. The two target locations are:

- Lines ~240–241: `InlineEditField` `className` and `displayClassName` props (the editable job title path)
- Line ~248: `<p className="text-sm text-muted-foreground mb-2 ...">` (the read-only subtitle fallback path)

**Do NOT change** line ~83 (`entity-position-indicator` — the "1 of 47" nav counter) or line ~126 (back button). Those are intentionally muted.

`text-foreground/60` gives `rgba(9,44,76,0.6)` ≈ `#6e8fa9` on white — contrast ratio ~4.6:1, passing WCAG AA.

Scope: **only `DetailPageHeader.tsx`** — do not do a global swap of `text-muted-foreground`. The issue is specifically secondary text rendered over `bg-background` content area, not sidebar or card contexts.

---

## Files to Change

| File | Change |
|------|--------|
| `src/renderer/src/styles/globals.css` | Change `:root` `--sidebar` from `var(--background)` to `#F0F2F6` (distinct light grey) |
| `src/renderer/src/layout/AppLayout.tsx` | Remove `rounded-tl-2xl` from `<main>` className |
| `src/renderer/src/components/sidebar/Collapsed.tsx` | Add orange PF brand mark at top; filter bookmarks from smartLists map |
| `src/renderer/src/components/sidebar/Expanded.tsx` | Add horizontal brand lockup (small icon + Personal/FLOW wordmark) at top with `border-b` divider |
| `src/renderer/src/components/DetailPage/DetailPageHeader.tsx` | Replace `text-muted-foreground` → `text-foreground/60` on position/job-title fields only |

---

## Out of Scope

- No changes to nav routing or click handlers
- No changes to `TopBar.tsx` (already correct from v1)
- No changes to `AiChatSidebar.tsx` (already correct from v1)
- No global `text-muted-foreground` → `text-foreground/60` swap
- No animation CSS for the sidebar expand/collapse transition (existing transition is sufficient)
- No changes to dark mode colour tokens (contrast is fine in dark mode)
