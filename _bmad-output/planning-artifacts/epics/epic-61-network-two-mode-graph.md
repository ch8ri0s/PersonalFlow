---
epicNumber: 61
title: 'Network Graph Redesign — Two Focused Modes + Focus-Driven Camera'
status: 'done' # all stories shipped; epic merged to dev via PR #720 (2026-08-07)
completedAt: '2026-08-07'
stepsCompleted:
  [
    'step-01-validate-prerequisites',
    'step-02-design-epics',
    'step-03-create-stories',
  ]
# Execution note: Story 61.6 was split (2026-07-30) into 61.6a–e, and 61.6a further into
# 61.6a-i/ii/iii — 12 leaf stories total, all done. Per-story provenance: sprint-status.yaml.
# Known post-ship drift vs this file's FR text (deliberately NOT amended here — the FRs below
# read as authored, except FR-NG3, which is struck through and marked retired): FR-NG11 tag
# threshold relaxed 2→1 (PR #713, single-contact tags now render); NFR-NG2 shipped under the graphMode.* i18n namespace, not network.*; click-to-isolate shipped
# unplanned (PRs #716–#718). FR-NG3 secondary edges (reports_to/manages/colleagues) were never
# built and FR-NG3 is RETIRED (decision 2026-10-06, DW-185; amended 2026-12-21) — see its FR line.
dependencies: []
relatedEpics:
  - 11 # Network visualization (FR54) — original graph view this epic supersedes
  - 14 # Interactive graph visualization (FR62) — interaction model replaced by focus-driven camera
  - 16 # Tag nodes + sidebar controls — tag representation redesigned as tag hub mode
  - 25 # Graph intelligence (25-27) — community/bridge attrs remain available to the canvas
sourceFile: 'docs/superpowers/specs/2026-07-22-network-graph-two-mode-focus-design.md (approved design, brainstormed 2026-07-21; decisions log inline in spec)'
authoredAt: '2026-07-22'
inputDocuments:
  - docs/superpowers/specs/2026-07-22-network-graph-two-mode-focus-design.md (primary)
  - _bmad-output/planning-artifacts/architecture.md (constraints/context baseline)
  - _bmad-output/planning-artifacts/prds/prd-PersonalFlow-2026-01-28/prd.md (constraints/context baseline)
  - _bmad-output/planning-artifacts/epics/program-architecture-remediation.md + epics/index.md (numbering + overlap audit)
  - _bmad-output/planning-artifacts/ux-designs/ux-PersonalFlow-2026-01-30/ux-design-specification.md (UI conventions baseline)
---

## Epic 61: Network Graph Redesign — Two Focused Modes + Focus-Driven Camera

The Network page's filter-everything graph is replaced by two purpose-built modes —
**Company relationships** and **Tags** — with a focus-driven camera: selecting a
contact, company, or tag automatically zooms to its neighborhood and dims the rest;
deselecting zooms back out. Target scale: 1k–5k contacts (heavy LinkedIn / Gmail /
Apple Contacts imports). Sigma.js and the existing canvas stack are evolved, not
replaced.

**FRs covered:** FR-NG1 through FR-NG18 — defined inline below
**NFRs covered:** NFR-NG1 through NFR-NG6 — defined inline below
**Hard dependencies:** none (all consumed infrastructure is shipped)
**Standalone check:** ✅ Complete value chain (pick mode → see focused graph → click to zoom → hop neighbors → zoom out) with no dependency on unshipped work.

### Functional Requirements (this epic)

**Modes**

- FR-NG1: The Network page offers exactly two view modes — Company and Tags — via a segmented toggle; the filter-everything graph and its `allRelationships` seed mode are removed. The last-used mode persists across sessions (stored via the existing settings service).
- FR-NG2: Company mode renders all contacts + companies with `works_at` edges — solid for current employment, dashed/faded for past; companies sized by headcount. When both current and past `works_at` edges exist to the same company, only the current edge renders.
- ~~FR-NG3: Company mode renders `reports_to` / `manages` / `colleagues` as thin secondary edges between contacts.~~ **RETIRED 2026-12-21** (decision 2026-10-06, DW-185; Epic 61 retro action item 12). Rationale: Company mode shipped as an employment view of contacts and companies; it fetches `works_at` only (`src/renderer/src/hooks/domain/graphModeRelations.ts`) and no story built contact↔contact edges, so the FR described a surface the product does not have. Bringing secondary edges back needs a new story with its own acceptance criteria. Stopping the unrendered fetch of those relations is tracked separately (DW-120).
- FR-NG4: Company mode has a "show past employment" toggle, default on.
- FR-NG5: Tag mode renders contacts + tag hub nodes sized by √(contact count), with `tagged_with` edges only.

**Focus-driven camera**

- FR-NG6: Clicking a node focuses it — the camera animates (~300ms ease, ~15% padding) to the bounding box of the node plus its **visible** direct neighbors; non-neighborhood nodes dim to ~15% opacity; the node details panel opens. Camera zoom is clamped: focus never zooms in past a readable maximum (zero/near-zero-extent neighborhoods) nor out past full extent (giant hubs). Focus animation is a near-no-op when the target neighborhood already frames the viewport — the camera only moves when it adds information.
- FR-NG7: Clicking another node while focused animates the camera directly to the new neighborhood (no intermediate zoom-out).
- FR-NG8: Clicking empty canvas or pressing Escape clears the selection and closes the details panel as one state, animates back to the full visible extent, and lifts dimming.
- FR-NG9: Selecting a search result triggers the same focus path as clicking the node (one focus mechanism, two entry points). Search results include nodes hidden in the current mode, flagged as "not in this view"; selecting a hidden match does not move the camera.
- FR-NG10: Graphs load fully per mode (no expand-on-click); ForceAtlas2 runs a node-count-scaled iteration budget off-frame at load, then positions freeze. Per-mode positions are cached — switching back to a mode reuses them until data refreshes.
- FR-NG17: Focus clicks that arrive while the layout is still settling are queued and executed once positions freeze.
- FR-NG18: While focused, a persistent focus chip shows the focused node's name and the Esc exit hint (e.g. "Focused on Anna Meier — Esc to exit").

**Decluttering & edge cases**

- FR-NG11: Hub decluttering (min-connections) counts contact↔hub edges per mode topology, never hub↔hub edges. Per-mode defaults: Company mode keeps all companies regardless of headcount; Tag mode prunes single-contact tags, disclosed via the count chip.
- FR-NG12: Contacts with no edge in the current mode are hidden by default, with a visible count chip (e.g. "142 contacts not shown — no tags"). The chip is interactive: it explains why contacts are hidden and offers a per-mode remedy CTA — Company mode: "Add employer info to see them here"; Tag mode: "Tag contacts to see them here."
- FR-NG13: When the KG has no companies (Company mode) or no tags (Tag mode), a mode-specific empty state with an actionable CTA is shown — never a blank canvas. (AC note: a fully empty KG — zero contacts — falls through to the existing generic graph empty state.)
- FR-NG14: On mode switch while focused, a selected node that exists in the new mode (contacts do; companies/tags do not) is re-focused after the new layout settles; otherwise selection clears and the full extent is shown.
- FR-NG15: The details panel for a company or tag node shows its member list; clicking a member hops focus to that contact.

**Controls**

- FR-NG16: The degrees selector, relation-type checkboxes, and job-title/company/tag filter inputs are removed; the legend becomes purely informational; manual zoom in/out/reset buttons remain, and any manual camera gesture cancels an in-flight camera animation.

### Non-Functional Requirements (this epic)

- NFR-NG1: Smooth at 1k–5k contacts — layout computed off-frame, positions frozen after convergence, no live simulation during interaction.
- NFR-NG2: All new user-facing strings use i18n translation keys under the `network` namespace; no hardcoded text.
- NFR-NG3: Accessibility — the mode toggle is keyboard-accessible with `aria-pressed`; Escape is the keyboard path out of focus; icon-only buttons carry `aria-label`.
- NFR-NG4: CI gates pass — diff coverage ≥80% on changed lines, `check:components` size limits, typecheck and lint at zero warnings.
- NFR-NG5: Frontend code follows the camelCase naming convention; the snake_case↔camelCase transformer boundary is respected.
- NFR-NG6: Performance budget (measured, not aspirational): canvas interactive at seeded positions < 1s; settled layout ≤ 5s at 5k nodes.

### Additional Requirements (architecture/codebase constraints)

- Sigma.js + graphology stay; `graphology-layout-forceatlas2` is already a dependency.
- Reuse existing canvas machinery: `drawDashedEdges.ts`, the hover-dimming reducer (re-driven by selection), `SigmaCameraControls` (extended with `focusNode(nodeId)` / `resetView()`), `removeInsignificantHubs`, `removeOrphanedNodes`.
- No new IPC handlers expected — existing `kg:entity:*` / `kg:relation:*` data paths suffice.
- `GraphSeedMode` `'allRelationships'` and the expand-on-click model are deleted, not deprecated.
- Position ownership is serialized: layout runs once and freezes → camera animates over frozen positions → manual gestures cancel camera animations.
- Per-mode ForceAtlas2 tuning: LinLog mode + adjusted gravity for bipartite hub topologies (both modes are contact↔hub graphs); Barnes-Hut approximation above ~2k nodes.

### Conscious trades (decisions log)

- N-hop ego exploration (the degrees selector) is consciously dropped, not forgotten: focus mode is a 1-hop ego surrogate, and hop-by-hop focus clicks replace depth browsing. Do not reopen as a bug.

### UX Design Requirements (this epic)

- UX-DR1: Interaction grammar — hover = preview (light dim, no camera move); click = commitment (dim + camera move).
- UX-DR2: The segmented mode toggle follows existing shadcn/ui control patterns in the Network header.
- UX-DR3: Empty states use the established EmptyState pattern with actionable CTAs ("Import from LinkedIn" / "Tag your contacts").

## Stories

Sequencing logic: 61.1 proves the risky full-load/frozen-layout pipeline first; the focus camera (61.3) lands only on frozen positions (61.1/61.2); deletion (61.6) comes last so the old view exists until the new one is whole. Cross-cutting NFRs (i18n `network` namespace, a11y, CI gates, camelCase, perf budget) apply to every story.

### Story 61.1: Company graph, fully loaded and frozen

As a networker,
I want all my contacts and their companies rendered as one settled map,
So that I see who works where at a glance, without expanding nodes one by one.

**Acceptance Criteria:**

**Given** a KG with contacts, companies, and current + past `works_at` relations
**When** I open the Network page in Company mode
**Then** all contacts and companies render immediately (no expand-on-click), companies sized by headcount
**And** current employment edges render solid; past employment edges render dashed/faded (FR-NG2)

**Given** a contact with both a current and a past `works_at` edge to the same company
**When** the graph renders
**Then** only the solid current edge appears between that pair (FR-NG2)

~~**Given** `reports_to` / `manages` / `colleagues` relations exist between contacts
**When** the graph renders
**Then** they appear as thin secondary edges, visually subordinate to employment edges (FR-NG3)~~
_Retired with FR-NG3 (2026-12-21, DW-185): no longer an acceptance criterion of this story._

**Given** the "show past employment" toggle, default on
**When** I switch it off
**Then** dashed edges disappear, and contacts orphaned by that change are hidden (FR-NG4)

**Given** a dataset of 5k contacts
**When** the page loads
**Then** the canvas is interactive at seeded positions in < 1s
**And** ForceAtlas2 (LinLog + tuned gravity, Barnes-Hut above ~2k nodes) runs a node-count-scaled iteration budget off the UI thread and freezes within 5s
**And** no node moves after freeze (NFR-NG1, NFR-NG6, FR-NG10)

### Story 61.2: Tag mode, mode toggle, and persistence

As a user who organizes contacts by tags,
I want a tag-centric view and an instant, remembered switch between views,
So that I can flip between "who works where" and "how I've organized people" without waiting or re-configuring.

**Acceptance Criteria:**

**Given** contacts with `tagged_with` relations
**When** I switch to Tag mode
**Then** contacts and tag hub nodes render, hubs sized by √(contact count), with `tagged_with` edges only (FR-NG5)

**Given** the segmented [Companies | Tags] toggle
**When** I operate it by keyboard
**Then** it is reachable by Tab, switchable by Enter/arrows, and `aria-pressed` reflects the active mode (FR-NG1, NFR-NG3, UX-DR2)

**Given** I switch Companies → Tags → Companies
**When** I return to a previously visited mode
**Then** cached node positions are reused — no re-layout — until the underlying data refreshes (FR-NG10)

**Given** I used Tag mode last session
**When** I reopen the app and visit the Network page
**Then** Tag mode is active (persisted via the existing settings service) (FR-NG1)

### Story 61.3: Focus-driven camera

As a user exploring my network,
I want the view to zoom to whatever I select and back out when I let go,
So that navigation is one gesture — click — instead of click-then-pan-then-zoom.

**Acceptance Criteria:**

**Given** a settled graph
**When** I click a node
**Then** the camera animates (~300ms ease) to frame the node + its visible direct neighbors with ~15% padding, non-neighborhood nodes dim to ~15% opacity, and the details panel opens (FR-NG6)

**Given** a focused node whose neighborhood already fills the viewport
**When** I click it
**Then** the camera barely moves — focus is a near-no-op (FR-NG6)

**Given** a node with zero visible neighbors / a hub whose neighborhood spans the whole graph
**When** I focus it
**Then** zoom is clamped — never past readable maximum in, never past full extent out (FR-NG6)

**Given** an active focus
**When** I click a different node
**Then** the camera animates directly to the new neighborhood with no intermediate zoom-out (FR-NG7)

**Given** an active focus
**When** I click empty canvas or press Escape
**Then** selection clears and the details panel closes as one state, the camera animates to full visible extent, and dimming lifts (FR-NG8)

**Given** an active focus
**Then** a focus chip shows the focused node's name and "Esc to exit"; it disappears when focus clears (FR-NG18)

**Given** the layout is still settling
**When** I click a node
**Then** the click queues and executes once positions freeze (FR-NG17)

**Given** an in-flight camera animation
**When** I scroll, drag, or use the zoom buttons
**Then** the animation cancels immediately and manual control wins (FR-NG16 camera rule)

**Given** I hover a node without clicking
**Then** only a light preview dim appears — the camera never moves on hover (UX-DR1)

### Story 61.4: Focus from anywhere

As a user who navigates by search and lists,
I want search results, member lists, and mode switches to drive the same focus behavior as clicking,
So that however I find a person, the graph takes me to them the same way.

**Acceptance Criteria:**

**Given** the graph search
**When** I select a result that is visible in the current mode
**Then** the exact click-focus path runs — camera framing, dimming, details panel (FR-NG9)

**Given** a search match that is hidden in the current mode (orphaned or pruned)
**When** results render
**Then** the match is flagged "not in this view," and selecting it does not move the camera (FR-NG9)

**Given** a focused company or tag node
**When** its details panel shows the member list and I click a member
**Then** focus hops to that contact — same animation, dimming, and panel behavior (FR-NG15)

**Given** a focused **contact** and a mode switch
**When** the new mode's layout settles
**Then** the same contact is re-focused in the new mode (FR-NG14)

**Given** a focused **company or tag** and a mode switch
**When** the new mode renders
**Then** selection clears and the full extent shows — companies/tags don't exist in the other mode (FR-NG14)

### Story 61.5: Declutter and disclosure

As a user with messy real-world data,
I want noise pruned but never silently,
So that the graph stays readable and I always know why something isn't shown.

**Acceptance Criteria:**

**Given** Company mode with a 1-employee company
**When** decluttering runs
**Then** the company is kept — Company mode never prunes companies by headcount (FR-NG11)

**Given** Tag mode with single-contact tags
**When** decluttering runs
**Then** those tags are pruned, counted by contact↔hub edges (never hub↔hub), and disclosed in the count chip (FR-NG11)

**Given** contacts with no edge in the current mode
**When** the graph renders
**Then** they are hidden and a count chip shows (e.g. "142 contacts not shown — no tags") (FR-NG12)

**Given** the count chip
**When** I click it
**Then** it explains why contacts are hidden with the per-mode remedy CTA — Company: "Add employer info to see them here"; Tags: "Tag contacts to see them here" (FR-NG12)

**Given** a KG with contacts but zero companies (or zero tags)
**When** I open the corresponding mode
**Then** a mode-specific EmptyState renders with its CTA ("Import from LinkedIn" / "Tag your contacts") — never a blank canvas; a fully empty KG falls through to the generic graph empty state (FR-NG13, UX-DR3)

### Story 61.6: Retire the old graph

As a user,
I want the obsolete filter machinery gone,
So that the Network page has one clear mental model and no dead controls.

**Acceptance Criteria:**

**Given** the Network page after this story
**When** I look at the controls
**Then** the degrees selector, relation-type checkboxes, and job-title/company/tag filter inputs no longer exist; zoom in/out/reset remain (FR-NG16)

**Given** the legend
**When** I click an edge-type entry
**Then** nothing filters — the legend is purely informational (FR-NG16)

**Given** the codebase after this story
**Then** the `allRelationships` seed mode, the expand-on-click machinery, and the dead filter paths in `graphFilters.ts` are deleted (not deprecated), and `npm run check:circular` + `check:components` pass

**Given** the e2e suite
**When** CI runs
**Then** specs that exercised removed controls are updated to the two-mode + focus flows: per mode — switch, click node, assert camera ratio changed and panel opened, empty-click, assert reset — and all pass
