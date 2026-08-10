# Epic 61 Context: Network Graph Redesign — Two Focused Modes + Focus-Driven Camera

<!-- Generated from planning artifacts. Regenerate with compile-epic-context if planning docs change. -->

## Goal

The Network page currently renders contacts, companies, and tags in one graph behind five stacked subtractive filters, with manual-only camera control — it answers no specific question well. Epic 61 replaces it with two purpose-built modes, **Company relationships** and **Tags**, plus a focus-driven camera: selecting a contact, company, or tag automatically frames its neighborhood and dims the rest; deselecting frames the full extent again. Each mode loads fully (no expand-on-click), lays out once off-frame, and freezes — frozen positions are the precondition for a reliable focus camera. Target scale is 1k–5k contacts from heavy LinkedIn / Gmail / Apple Contacts imports. The existing Sigma.js + graphology + ForceAtlas2 canvas stack is evolved, not replaced (note: any planning doc that still frames graphology/Sigma as a deferred, unmade decision is stale — the stack is shipped and is exactly what this epic modifies).

## Stories

- Story 61.1: Company graph, fully loaded and frozen
- Story 61.2: Tag mode, mode toggle, and persistence
- Story 61.3: Focus-driven camera
- Story 61.4: Focus from anywhere (search, member lists, mode switch)
- Story 61.5: Declutter and disclosure
- Story 61.6: Retire the old graph

## Requirements & Constraints

- Exactly two modes, selected by a segmented toggle; the last-used mode persists across sessions through the existing settings service.
- Company mode: all contacts + companies with `works_at` edges — solid for current employment, dashed/faded for past; companies sized by headcount; when both a current and a past edge exist for the same contact↔company pair, only the current edge renders. `reports_to` / `manages` / `colleagues` render as thin, visually subordinate contact↔contact edges. A "show past employment" toggle defaults on.
- Tag mode: contacts + tag hub nodes sized by √(contact count), `tagged_with` edges only.
- Focus behavior: click frames the node plus its **visible** direct neighbors (~15% padding, ~300ms ease), dims non-neighborhood nodes to ~15% opacity, and opens the details panel. Zoom is clamped at both ends — never past a readable maximum in, never past full extent out — and focus is a near-no-op when the neighborhood already frames the viewport. Focusing while already focused animates directly to the new neighborhood, with no intermediate zoom-out.
- Clearing focus (empty-canvas click or Escape) clears selection, closes the panel, restores full visible extent, and lifts dimming — as one state transition.
- Search-result selection runs the identical focus path. Search must still surface matches that are hidden in the current mode, flagged "not in this view"; selecting one must not move the camera.
- Nothing disappears silently: contacts with no edge in the current mode are hidden behind an interactive count chip that explains why and offers a per-mode remedy CTA. Mode-specific empty states (no companies / no tags) always render with an actionable CTA rather than a blank canvas; a fully empty KG falls through to the existing generic graph empty state.
- Decluttering counts contact↔hub edges only — never hub↔hub, which is structurally zero when a mode seeds one side of a relation. Company mode never prunes companies by headcount; Tag mode prunes single-contact tags and discloses the count.
- Removed outright, not deprecated: degrees selector, relation-type checkboxes, job-title/company/tag filter inputs, legend-click filtering, the `allRelationships` seed mode, and the expand-on-click machinery. Zoom in/out/reset remain as manual overrides; the legend becomes purely informational.
- Performance is measured, not aspirational: canvas interactive at seeded positions in under 1s; layout settled within 5s at 5k nodes; no live simulation during interaction.
- Cross-cutting per story: all user-facing strings via i18n keys in the `network` namespace; keyboard-accessible mode toggle with `aria-pressed`; Escape as the keyboard exit from focus; `aria-label` on icon-only buttons; camelCase frontend naming with the transformer boundary respected; CI gates (diff coverage ≥80%, `check:components`, `check:circular`, typecheck and lint at zero warnings) green.

## Technical Decisions

- Camera-only focus over a static full graph. Graph content never changes on selection — no ego-network re-seeding, no semantic zoom, no third "everything" mode, no engine swap.
- Position ownership is strictly serialized: layout runs once and freezes → camera animates over frozen positions → any manual gesture (wheel, drag, zoom buttons) immediately cancels an in-flight camera animation. Focus clicks arriving during settle are queued and executed once positions freeze.
- Per-mode positions are cached; returning to a previously visited mode reuses them until the underlying data refreshes.
- Bounding-box math uses visible nodes only — Sigma's own extent calculation counts hidden nodes and would over-zoom-out.
- ForceAtlas2 is tuned per mode for bipartite contact↔hub topologies (LinLog mode plus adjusted gravity), with Barnes-Hut approximation above roughly 2k nodes and a node-count-scaled iteration budget run off the UI thread.
- Existing canvas machinery is reused rather than rewritten: dashed-edge rendering, the hover-dimming reducer (re-driven by selection, where selection wins over hover), the Sigma camera-controls surface (extended with node-focus and reset-view operations), and the insignificant-hub / orphan-node pruning helpers. Camera logic lives where the Sigma instance lives.
- No new IPC handlers are expected — existing `kg:entity:*` / `kg:relation:*` data paths suffice. Mode selection collapses the old multi-filter props into a single mode prop plus the Company-mode past-employment toggle; the filter helper module shrinks to per-mode helpers.
- N-hop ego exploration (the old degrees selector) is a conscious drop, not an oversight: 1-hop focus plus hop-by-hop focus clicks replaces depth browsing. Do not reopen it as a bug.

## UX & Interaction Patterns

- Interaction grammar: hover = preview (light dim, camera never moves); click = commitment (dim + camera move).
- While focused, a persistent focus chip names the focused node and shows the Escape exit hint; it disappears when focus clears.
- Company and tag node details panels show a member list; clicking a member hops focus to that contact with the same animation, dimming, and panel behavior.
- The segmented mode toggle follows the existing shadcn/ui control patterns in the Network header, alongside the surviving search and refresh controls.
- Empty states use the established EmptyState pattern with actionable CTAs ("Import from LinkedIn" / "Tag your contacts").

## Cross-Story Dependencies

- Sequencing is deliberate: 61.1 proves the risky full-load / frozen-layout pipeline first; 61.2 adds the second mode, toggle, position caching, and persistence; 61.3's focus camera lands only on frozen positions from 61.1/61.2; 61.4 extends that single focus mechanism to search, member lists, and mode switching, so it needs both 61.2's mode switching and 61.3's camera; 61.5's pruning and disclosure depends on both mode topologies; 61.6 deletes the old machinery last, so the old view stays usable until the new one is whole.
- No hard dependency on unshipped work outside this epic — all consumed infrastructure exists.
- Supersedes the earlier network-visualization and interactive-graph work: the original graph view is replaced, its interaction model swapped for the focus camera, and tag representation redesigned as tag hub nodes. Graph-intelligence attributes (community, bridge) remain available to the canvas but are not part of this epic's scope.
- 61.6 also owns updating the e2e specs that exercised removed controls, retargeting them at the two-mode + focus flows.
