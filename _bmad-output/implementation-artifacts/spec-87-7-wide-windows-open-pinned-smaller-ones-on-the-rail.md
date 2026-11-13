---
title: 'Story 87.7 — Wide windows open pinned, smaller ones on the rail'
type: 'feature'
created: '2026-10-27'
status: 'done'
baseline_commit: '7d9bc70bd6fb80a803a1f38207fc00bbcf405f69'
route: 'oneshot'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-87-context.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** With nothing stored, `sidebarMode` defaults to `pinned` at every width, so a 1200px laptop window opens with a 264px sidebar even though the rail now shows labels on hover.

**Approach:** Resolve the unstored default from the window width through a function fallback of `readPref` — `pinned` when `window.innerWidth > NAV_DEFAULT_PINNED_MIN_WIDTH` (1400px), `rail` at or below — recomputed each launch and never written until the user toggles the pin; a stored preference (or a legacy migration result) always wins. Unit tests cover 1400 / 1401px with nothing stored, a stored `rail` above 1400px, a stored `pinned` below it, and that nothing is written on launch; e2e page objects never assume an expanded sidebar and fixtures needing labels set `personalflow:sidebarMode=pinned`; the suite passes (Story 87.7, AR4, AR6, UX-DR136/137/207).

</frozen-after-approval>

## Implementation Notes

- `navRailSlice.ts`: `DEFAULT_SIDEBAR_MODE` replaced by exported `widthDefaultSidebarMode(width = window.innerWidth)`, passed to `readPref` as a function fallback behind the legacy migration result; nothing is written on launch.
- `navRailSlice.test.ts`: width-boundary, stored-wins, storage-throws, invalid-value, migration-beats-width and store-creation cases at explicit widths.
- `tests/e2e/contacts/contact-linkedin-column.spec.ts`: the 1024px rail test now round-trips the pin to store `rail` (the app opens on the rail at that width, so `unpin()` alone stored nothing). No other page object assumed an expanded sidebar; `pin()` / `unpin()` already no-op on the matching state.

## Review Triage Log

- e2e not updated; the 1024px LinkedIn test depends on a stored `rail` that is no longer written — medium; confirmed by the e2e run (only real failure). Patched.
- 1400px boundary inconsistent with `viewportFlags` — false as a defect: the story fixes `pinned` strictly above 1400 and `rail` at or below; JSDoc now states it. Patched (doc).
- Migration tests can't tell a migrated value from the width default — low; patched (1600px legacy `true` → rail, 1200px legacy `false` → pinned).
- Storage-throws test indistinguishable from the old default — low; patched (1200px → rail).
- Invalid-legacy expectation computed like the actual value — low; patched (literal `rail`).
- `window?.` guard inconsistent with the rest of the slice — low; patched (guard removed).
- Duplicated width-mocking helpers across test files — low; rejected (cosmetic, no harm).
- Stale test header — low; patched. `originalWidth` captured at collection time — low; rejected (no earlier code mutates it).
- Redundant boundary test — low; rejected (kept as the direct unit of the helper, plus a default-argument case was added).
- Other e2e failures in the run (contact create/delete/search) are the known `submitMultiStepModal` timeout flake; they passed on `--last-failed`.
