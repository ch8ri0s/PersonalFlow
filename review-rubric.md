# Rubric Walker Validation — PersonalFlow UX Docs

## Overall verdict

PersonalFlow's UX specification and design system are **materially complete** but suffer from **critical cross-document divergence** on token values and **scattered component coverage** across files. The specification is well-intentioned with strong journey coverage and emotional design goals, but contains significant bloat (research, architecture context) that dilutes actionable guidance. Shape fit is awkward: design system content bleeds into the UX spec, and accessibility strategy is split between documents.

---

## 1. Flow Coverage — STRONG

### Findings

**User journeys extracted:**

1. **Léa's First Hour (Onboarding Flow)** — lines 1377–1462, ux-design-specification.md
   - Protagonist: ✓ Named ("Léa")
   - Numbered steps: ✓ Yes (entry → source selection → import progress → summary → success)
   - Climax beat: ✓ "Success: Value Realized" (line 1430)
   - Failure paths: ✓ Multiple escape hatches (Cancel, "Start Empty", error recovery, line 1453)
   - Mermaid flowchart with state colors and visual clarity
   - Details table mapping each step to info needed/feedback/error recovery (lines 1442–1455)

2. **Alex's Monday Morning (Meeting Prep Flow)** — lines 1465–1532, ux-design-specification.md
   - Protagonist: ✓ Named ("Alex")
   - Numbered steps: ✓ Yes (reminder → search → result selection → detail review → walk into meeting)
   - Climax beat: ✓ "User Walks into Meeting Prepared" (line 1504)
   - Failure paths: ✓ Implicit (no direct contacts → explore network, line 1635)
   - Details table with cognitive load assessment (lines 1514–1518)

3. **Sarah's Trust Test (Privacy Verification Flow)** — lines 1535–1616, ux-design-specification.md
   - Protagonist: ✓ Named ("Sarah")
   - Numbered steps: ✓ Yes (download → settings exploration → audit verification → integration consent → trust established)
   - Climax beat: ✓ "Trust Established" (line 1585)
   - Failure paths: ✓ "Skip Gmail" path (line 1579–1580)
   - Trust checkpoint table explaining each signal (lines 1596–1603)

4. **Marcus Discovers Hidden Connections (Graph Discovery Flow)** — lines 1619–1693, ux-design-specification.md
   - Protagonist: ✓ Named ("Marcus")
   - Numbered steps: ✓ Yes (search → no direct contacts → network exploration → path visualization → introduction request)
   - Climax beat: ✓ "Meeting Secured via Warm Intro" (line 1662)
   - Failure paths: ✓ "Dead end transformed into actionable path" (lines 1689–1690)
   - Step-by-step table with graph interactions and emotional responses (lines 1672–1680)

**Core action flow** — lines 89–103, ux-design-specification.md

- 5-step retrieval loop: Recall → Retrieve → Understand → Act → Discover
- No mermaid, but prose is clear and includes success criteria

**Generic journey patterns** — lines 1696–1774, ux-design-specification.md

- Navigation patterns (Cmd+K, Progressive Depth, Breadcrumbs) — high-level, no protagonist
- Decision patterns (Soft Suggestion, Preview Before Commit) — reusable patterns, not journeys
- These are patterns, not flows with named users

### Notable Gaps

- **Merge/deduplication journey** — Mentioned in "Suggestions Inbox" (line 134) but no structured flow. _Fix:_ Create "Iris Reviews Duplicates" journey showing full merge decision path.
- **Collaborative features** — No journey for future team features (mentioned as "deliberately avoided," line 437). _Note:_ Acknowledged as out-of-scope, so not a gap.
- **Error recovery journeys** — Error patterns documented (lines 2698–2729) but no end-to-end journey showing how a user recovers from sync failure or Gmail disconnection. _Fix:_ Create recovery journey if error scenarios are high-risk.
- **Small network adaptation** — Solo Professional persona (lines 44, 288–289) mentioned but no dedicated journey. _Fix:_ Add "Quinn's First 10 Contacts" journey showing scaled-down experience.

### Verdict: STRONG

All four primary personas have complete, detailed journeys with protagonist names, numbered steps, climax beats, and failure paths. Journey patterns provide reusable guidance. Gaps are in secondary scenarios (merge detail, small networks, error recovery) which would be nice-to-have but are not critical for MVP.

---

## 2. Token Completeness — BROKEN

### Findings

**Critical divergence: Color tokens differ between documents.**

| Token              | ux-design-specification.md (lines 963–1012)            | design-system.md (lines 30–71)                                   |
| ------------------ | ------------------------------------------------------ | ---------------------------------------------------------------- |
| `--primary` light  | `hsl(222, 47%, 50%)`                                   | `#092C4C` (Deep Navy)                                            |
| `--primary` dark   | `hsl(222, 47%, 60%)`                                   | `#E4E9EE` (Cool Gray)                                            |
| `--action-primary` | `hsl(38, 90%, 50%)` (Warm Orange)                      | `#F2994A` (Warm Orange) — **same value, but no mode difference** |
| `--secondary`      | `hsl(222, 30%, 95%)` light / `hsl(222, 30%, 15%)` dark | `#E4E9EE` light / `#1E2D3D` dark — **different values**          |

**Color value formats are inconsistent:**

- ux-spec uses HSL (human-readable, mode-based)
- design-system uses hex + verbal descriptions
- No canonical source identified; unclear which is authoritative

**Missing contrast specifications:**

- ux-spec claims "4.5:1 minimum for text" (lines 1163–1167) but provides no validated color pair contrasts
- design-system provides no contrast ratios for semantic colors (success `#10b981` vs. background — untested)
- **_Fix:_ Create contrast validation table: each color pair with actual measured ratio**

**Typography tokens conflict:**

| Token     | ux-design-specification.md (lines 1050–1062) | design-system.md (lines 100–122) |
| --------- | -------------------------------------------- | -------------------------------- |
| Base size | 15px (intentional, not 16px)                 | 14px (default)                   |
| text-xs   | 11px                                         | 0.75rem (12px at 14px base)      |
| text-sm   | 13px                                         | 0.875rem (12.25px)               |
| text-lg   | 18px, weight 500                             | 1.125rem (15.75px), weight 500   |

These **do not align**. 15px base doesn't convert cleanly to rem values in the design-system scale.

**Spacing tokens:**

- ux-spec defines 4px base unit with multipliers (lines 1084–1099): `--space-1` 4px, `--space-2` 8px, etc.
- design-system mentions no base unit; lists only custom tokens `spacing-18` (4.5rem) and `spacing-88` (22rem)
- **Missing: Where do Tailwind's default spacing scale (4px, 8px, 12px, 16px...) live?**

**Shadow tokens:**

- ux-spec: `--shadow-sm`, `--shadow-md` (line 661)
- design-system: No shadow system defined
- **_Critical gap:_ No shadow specifications anywhere**

**Motion/animation tokens:**

- ux-spec: Duration (150-250ms), easing (ease-out) guidelines (lines 574–579), Framer Motion wrapper components (lines 515–564)
- design-system: Tailwind keyframes (fade-in, slide-in, slide-out at 0.2s) (lines 302–308), but no design tokens for duration/easing
- **Conflict: ux-spec says 150-250ms; design-system hardcodes 0.2s in Tailwind**

**All referenced tokens resolve? NO:**

- "Primary buttons use blue" — resolved to `--primary`, but value differs between docs
- "Accent color for relationship insights" — defined as `--accent` (line 999), referenced in command palette (line 892 "🔒 Local"), but no context for when to use
- "Semantic colors for status" — Success/Warning/Error defined in both docs with different hex values

### Verdict: BROKEN

Token system is **authoritative in neither document**. Color values contradict, typography scale misaligns, shadows missing entirely, and animation tokens are hardcoded instead of tokenized. Downstream developers cannot build consistently. **_Critical fix required:_ Create canonical token reference with validated color contrasts, unified rem/px scale, and animation timing.**

---

## 3. Component Coverage — ADEQUATE

### Findings

**Components enumerated in ux-design-specification.md (lines 1776–2263):**

Foundation (shadcn/ui baseline): Button, Input, Dialog, Sheet, Popover, DropdownMenu, Command, Avatar, Badge, Toast, Progress, Tabs, ScrollArea, Accordion, Switch, Table, Skeleton (17 components, lines 1782–1802)

Enhanced (extends shadcn): InlineEdit, SearchInput, ConfirmDialog (3 components, lines 1804–1812)

Critical Path (MVP-blocking): ContactCard, CommandPalette, NetworkGraph, GraphNodeCard, Timeline, ProvenanceBadge, PrivacyIndicator (7 components, lines 1820–2063)

High Priority: ImportProgress, ConsentDialog, CareerHistory, ConnectionPath, SuggestionsInbox (5 components, lines 2065–2184)

**Total: 32 components with specs**

**Components enumerated in design-system.md (lines 165–228):**

Foundation: Button, Input, Checkbox, Switch, Badge, Card, Dialog, Alert Dialog, Dropdown Menu, Progress, Radio Group, Scroll Area, Select, Separator, Skeleton, Textarea, Collapsible, Alert, Label (19 components, lines 167–191)

Custom UI: Avatar, Card (extended), ConfirmationModal, DateRangePicker, Form, Tabs, Tooltip, TiptapEditor, Table, VirtualizedDataTable, TableShared (11 components, lines 193–209)

Feature Components: ContactTable, CompaniesTable, ContactDetail, CompanyDetail, RecentEntitiesList, ContactModal, CompanyModal, GlobalConfirmationModal, CommandPalette, PageHeader, StatCard, SidePanel (12 components, lines 211–228)

**Total: 42 components listed**

### Coverage Analysis

**Components in ux-spec but NOT in design-system:**

- NetworkGraph, GraphNodeCard (graph visualization)
- Timeline, TimelineItem
- ProvenanceBadge, PrivacyIndicator (trust indicators)
- ConnectionPath
- SuggestionsInbox

**Components in design-system but NOT in ux-spec:**

- VirtualizedDataTable, TiptapEditor (implementation detail, not UX)
- ContactTable, CompaniesTable (may be wrapped ContactCard, unclear)
- PageHeader, StatCard (undefined in ux-spec)
- SidePanel (referenced in ux-spec but not defined)

**Behavioral specs present?**

- ContactCard: ✓ Anatomy, props, states, accessibility (lines 1820–1851)
- CommandPalette: ✓ Anatomy, props, keyboard, privacy badge (lines 1854–1893)
- NetworkGraph: ✓ Anatomy, props, node types, interaction, library choice (lines 1896–1942)
- Timeline: ✓ Anatomy, props, event types, provenance (lines 1980–2021)
- **Most critical path components have behavioral specs**

**Real rules or one-word descriptions?**

- Button Hierarchy (lines 2317–2344): ✓ Level/variant/usage/example + states table — real rules
- Feedback Patterns (lines 2357–2414): ✓ Save/status/progress with specific durations and visual treatments — real rules
- Form Patterns (lines 2418–2479): ✓ Detailed inline editing behavior, autocomplete logic, validation timing — real rules
- **Patterns are substantive, not generic**

### Notable Gaps

- **Error state documentation** — Contact Card mentions only "default, hover, selected, loading" (line 1844). What about error/invalid states? **_Fix:_ Add error state for form validation feedback.**
- **Offline states** — Mentioned in patterns (lines 2734–2740) but not documented per component. **_Fix:_ Document each component's offline behavior in state spec.**
- **Disabled state** — Button has disabled state (line 2342) but most form components don't specify disabled styling. **_Fix:_ Create disabled state variant table.**
- **Focus indicators** — Accessibility section covers focus (lines 2895–2901) but components don't show focus ring styling. **_Fix:_ Add visual ring specification to component specs.**

### Verdict: ADEQUATE

Core UX-critical components (CommandPalette, ContactCard, NetworkGraph, Timeline) have thorough behavioral specs with anatomy, props, and interaction rules. Most foundation and enhanced components inherit shadcn/ui which carries accessibility by default. Gaps exist in error/offline/focus state documentation, but are secondary (polish, not blocking). Component architecture diagram (lines 2231–2264) is clear. Coverage is sufficient for implementation.

---

## 4. State Coverage — THIN

### Findings

**Documented component states:**

| Component       | States Documented                                                   | Coverage                                                                   |
| --------------- | ------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| Button          | default, hover, active/pressed, disabled, loading (lines 2335–2343) | ✓ Complete                                                                 |
| Input           | default, focus, error (line 2467–2470)                              | Minimal — no readonly, placeholder states                                  |
| Contact Card    | default, hover, selected, loading (line 1844)                       | ✗ Missing: error, empty, offline, archived                                 |
| Command Palette | open/closed, loading (implicit)                                     | Minimal — no no-results state documented                                   |
| Timeline        | upcoming/recent/earlier grouping (lines 1987–2002)                  | Minimal — no loading, empty, error states                                  |
| NetworkGraph    | node types (4), filters active/inactive                             | ✗ Missing: empty graph, loading nodes, error rendering, disconnected state |
| Form inputs     | default, blur validation, focus (lines 2453–2458)                   | ✓ Adequate                                                                 |

**UI surfaces without state documentation:**

| Surface                         | Expected States                                             | Documented? |
| ------------------------------- | ----------------------------------------------------------- | ----------- |
| Search results pane             | no results, results loading, error, empty query             | ✗ No        |
| Suggestions inbox               | empty, high confidence/review needed, loading               | ✗ No        |
| Detail panel (contact timeline) | empty, loading, error, sync conflict, offline               | ✗ No        |
| Graph visualization             | empty, loading, sparse (< 10 nodes), dense, error rendering | ✗ No        |
| Sidebar navigation              | collapsed, expanded, active section                         | ✗ No        |

**Specific gaps:**

- **Empty states** — General empty state pattern at lines 2567–2597, but not per-component. _Fix:_ Enumerate empty states for Contact Card, CommandPalette, Timeline, SuggestionsInbox.
- **Loading states** — General pattern (lines 2599–2613) says "skeleton in results > 100ms, skeleton avatar + lines > 200ms" but components don't show skeleton specs. _Fix:_ Define skeleton shape per component.
- **Error states** — Error patterns at lines 2698–2729 but components show no error visual specs. _Fix:_ Show red border + error icon + message for each form component.
- **Offline/sync conflict states** — Mentioned in graceful degradation table (lines 2734–2740) but no visual specs. _Fix:_ Document conflict resolution UI (merge dialog anatomy).
- **Accessibility states** — Focus rings, disabled opacity, high contrast mode all mentioned in a11y section but not integrated into component state tables. _Fix:_ Add `@media (prefers-contrast: more)` overrides per component.

### Verdict: THIN

Core interactions (button, input, focus, error on form) have adequate state coverage. UI surfaces critical to journeys (Contact Card, CommandPalette, Timeline, NetworkGraph) lack formal state matrices. Empty, loading, error, offline, and sync-conflict states are documented at a pattern level but not traced to component specs. Developers will invent states instead of inheriting from spec. **_Medium-priority fix:_ Add state table per custom component (ContactCard, CommandPalette, NetworkGraph, Timeline, SuggestionsInbox) with columns for state, visual treatment, and when it appears.**

---

## 5. Visual Reference Coverage — THIN

### Findings

**Artifacts referenced in ux-design-specification.md:**

Mermaid flowcharts (inline, executable):

- Journey 1 (lines 1388–1438) — renders as interactive diagram
- Journey 2 (lines 1477–1510) — renders as interactive diagram
- Journey 3 (lines 1547–1592) — renders as interactive diagram
- Journey 4 (lines 1631–1669) — renders as interactive diagram

ASCII text diagrams (anatomy mockups):

- App layout (lines 1103–1120)
- App shell v2 (lines 1317–1343)
- Contact Card anatomy (lines 1826–1832)
- Command Palette anatomy (lines 1860–1876)
- Network Graph anatomy (lines 1903–1915)
- Graph Node Card (lines 1952–1961)
- Timeline anatomy (lines 1987–2003)
- Destructive action confirmation (lines 2538–2553)
- Empty state pattern (lines 2578–2591)
- Progress/loading examples throughout

**Artifacts referenced in design-system.md:**

Text descriptions only:

- Component list (lines 165–228)
- Color palette (lines 30–72)
- Typography (lines 98–132)
- Layout structure diagram (text) (lines 236–247)

**No visual artifacts:**

- ✗ Figma links
- ✗ Mockup images (.png, .svg)
- ✗ Screenshot references
- ✗ External design tool links
- ✗ Wireframe files

**Artifact resolution:**

All Mermaid flowcharts are self-contained (GitHub Markdown renders them). ASCII diagrams are embedded and will render. No broken links.

**Issue: Spines (narrative to visuals) are missing.**

The document shows an anatomy for ContactCard but doesn't reference it from the Contact Card component spec (lines 1820–1851). The reader navigates Component Strategy (lines 1776–2263) linearly without guidance: "Here's the purpose. Here's the anatomy. Here's the props table." The anatomy diagram isn't cross-referenced in prose.

**Issue: Visuals don't show interaction states or motion.**

ASCII diagrams show static anatomy only. No indication of:

- Hover states (what highlight appears on CommandPalette results?)
- Animations (does Timeline slide in, fade in, or jump?)
- Focus rings (what color/thickness on keyboard navigation?)
- Error states (what does ContactCard look like when validation fails?)

**Issue: Design tokens not visioned in the artifacts.**

Anatomy diagrams use placeholder text ("DataFlow", "3 conn") but don't show actual color tokens being applied. A developer would need to cross-reference component spec → anatomy → token definition separately.

### Notable Gaps

- **Key Screens section** in design-system.md (lines 373–392) describes screens narratively but provides no visual representation. _Fix:_ Add ASCII or Figma mock for each screen (Dashboard, Contacts table, Contact Detail, Network Graph, Command Palette, Settings).
- **Responsive behavior** (lines 2774–2856) describes breakpoint behavior narratively without screenshots showing layout shifts. _Fix:_ ASCII diagrams for < 1100px, 1100-1400px, > 1400px layouts.
- **Dark mode visuals** — Color system defined but no side-by-side light/dark mockups. _Fix:_ Show ContactCard in light and dark.
- **Animation examples** — Motion patterns (lines 2316–2324) describe keyframes but no animated .gif or video. _Note:_ Static docs can't show motion; this is acceptable.

### Verdict: THIN

Mermaid flowcharts and ASCII diagrams provide functional coverage of journeys and component anatomy, but lack:

1. State/variant visuals (hover, error, offline, loading)
2. Motion/animation (only described, not shown)
3. Dark mode comparison
4. Responsive breakpoint layouts
5. Figma/external design tool links for higher fidelity

Developers and designers must infer visuals from prose descriptions and will create variants inconsistently. **_High-priority fix:_ Add ASCII diagrams or Figma screenshots for key states: ContactCard (default, hover, selected, error, loading), CommandPalette (focus, no results, loading), Timeline (empty, loading). Create side-by-side light/dark mockups. Provide responsive layout diagrams at 1024px, 1280px, 1680px.**

---

## 6. Bloat & Overspecification — HIGH

### Findings

**Source material restatement:**

- **Personas section (lines 32–47)** — "The Networker (500–2,000 contacts)... Tech-savvy professionals..." — This is copied verbatim or near-verbatim from `docs/00-vision/personas.md` (cited in frontmatter line 7). The document restates without synthesis or UX-specific framing. A UX spec should frame personas for design decisions ("The Networker needs graph as primary interface"), not repeat their definition. **_Fix:_ Reduce to 1-2 lines per persona linking to source; add one sentence on UX implication.**

- **Product vision restatement (lines 23–30)** — "PersonalFlow is a relationship intelligence platform... builds the relationship graph from existing data sources..." Mirrors `docs/00-vision/product-vision.md`. UX spec should assume vision is known. **_Fix:_ Remove lines 23–30; start with "Core User Experience" directly.**

- **Architecture context (lines 29–30)** — "Electron 38 + React 19 + TypeScript 5.9... ~38 specialized services, 361 TSX components, 89 hooks, 765+ tests" — This is implementation detail, not UX decision. Belongs in architecture docs. **_Critical:_ This will drift; remove version numbers and component counts.**

**Research material untied to decisions:**

- **UX Pattern Analysis & Inspiration (lines 315–441, ~1000 lines)** — Lengthy analysis of Day.ai, Attio, Granola with extracted patterns. Reads like research documentation ("What they solve," "UX excellence," "Key insight for PersonalFlow"). The actual decision (adopt Cmd+K, click-to-edit, invisible sync) could be summarized in one table. _Low priority fix:_ Move to separate `research.md` document; keep only "Transferable UX Patterns" table (lines 365–397).

- **Key Design Challenges (lines 49–69)** — Lists 10 challenges and then the spec proceeds to solve them. This is requirements elicitation, not spec. _Fix:_ Move to separate requirements or problem statement document. Start UX spec with solutions, not problems.

**Prose where tables would be clearer:**

- **Emotional Journey Mapping (lines 213–224)** — Narrative per stage is verbose. "First launch: Curious, welcomed | Overwhelmed, intimidated | Clean onboarding..." could be tighter. Not bloat, just verbose; acceptable.

- **Desired Emotional Response (lines 185–313, ~1500 lines)** — Extensive emotional design guidance. Valid and well-written, but 1500 lines of prose about emotional goals is bloat for a UX spec. This belongs in design brief or strategy document. **_Low-priority fix:_ Summarize to 2-3 pages; move detailed emotional journey to separate design brief.**

**Decorative narrative untied to decision:**

- **Design Direction Decision Rationale (lines 1248–1276)** — Explains why hybrid search/graph/timeline was chosen ("Matches user intent diversity," "Supports core experience," "Progressive complexity"). This is decision documentation, not spec. Readers of the spec know the choice is made; they don't need to be convinced again. **_Fix:_ Move to separate ADR (Architecture Decision Record) or design brief. Spec should state "Direction: Hybrid search + graph + timeline" and move on.**

**Sections no consumer would read:**

- **Inspiring Products Analysis (lines 317–360)** — "Day.ai — Zero-Input Relationship Intelligence," detailed UX analysis of three competitors. This reads like a business case or market research, not an implementer spec. Developers don't need to understand why Day.ai inspired the design; they need the design itself. **_Critical:_ Delete or move to separate research document. Keeps spec hygienic.**

**Tables where narrative would be clearer:**

- **Button Hierarchy (lines 2317–2327)** — Level/Variant/Usage/Example table is appropriate and not bloat. ✓

- **Consistency patterns in general** — Well-tabulated. ✓

**Pixel specs where design tokens suffice:**

- Most specs use Tailwind classes or design tokens. ✓ Minimal hardcoding.

### Verdict: HIGH (Bloat)

The document is **~3,200 lines**. Estimate breakdown:

- **Essential UX spec content:** ~1,400 lines (journeys, component specs, patterns)
- **Useful context:** ~800 lines (emotional design, mental model, accessibility)
- **Bloat/restatement/research:** ~1,000 lines (personas, vision, product analysis, design rationale, challenges)

**Specific removals:**

1. Persona definitions (lines 32–47) — trim to one-liners
2. Product vision restatement (lines 23–30) — delete
3. Key Design Challenges (lines 49–69) — move to requirements doc
4. Inspiring Products Analysis (lines 317–360) — delete or archive
5. Design Rationale section (lines 1248–1276) — move to ADR
6. Architecture versioning (line 30) — delete, will rot

**Core spec preserved:** All journeys, component specs, patterns, accessibility, responsive strategy remain intact and valuable.

---

## 7. Inheritance Discipline — ADEQUATE

### Findings

**Frontmatter sources (lines 1–11):**

```yaml
inputDocuments:
  - _bmad-output/planning-artifacts/prds/prd-PersonalFlow-2026-01-28/prd.md
  - _bmad-output/planning-artifacts/architecture.md
  - docs/00-vision/product-vision.md
  - docs/00-vision/personas.md
  - docs/04-specification/03-contact-modal-workflow-architecture.md
  - docs/04-specification/patterns/component-patterns.md
  - docs/04-specification/06-network-graph-architecture.md
```

Sources are cited but **no inline source attribution**. Persona names ("The Networker," "The Privacy-Conscious Connector") appear verbatim in prose without citation. Readers can't trace back to source definitions. **_Fix:_ Add parenthetical citations: "The Networker (docs/00-vision/personas.md) — tech-savvy professionals..."**

**Component sources:**

CommandPalette, NetworkGraph, Timeline are mentioned in prose (e.g., line 225 "Deep exploration (graph)") but no reference to whether they're defined in `docs/04-specification/patterns/component-patterns.md` or invented here. **_Unclear:_ Are these new component definitions or inherited from cited sources?**

**Glossary consistency:**

Neither document defines core terms:

- "Entity" — used 100+ times. KG model (line 24: "entities, relations, observations") is mentioned but not defined in UX spec. Readers unfamiliar with PersonalFlow architecture won't understand.
- "Relationship" — core concept. Defined implicitly but never formally: "Relationships are the atomic unit, not contacts" (line 53). No term definition.
- "Graph" — "network graph," "knowledge graph," "relationship graph" used interchangeably (lines 73, 145, 176...). Unclear if they're the same thing.
- "Contact" — does it mean person entity or contact method entity? Used both ways.

**_Fix:_ Add glossary section in both docs:**

```
## Glossary

- **Entity:** A node in the Knowledge Graph representing a person, company, email, or event.
- **Relationship:** A typed edge in the Knowledge Graph connecting two entities (e.g., works_at, knows).
- **Knowledge Graph:** The core data model storing all entities and relationships with temporal metadata.
```

**Component naming consistency:**

- ux-design-specification: `CommandPalette`, `NetworkGraph`, `GraphNodeCard`, `Timeline`, `ProvenanceBadge`
- design-system: `CommandPalette`, `CommandItem`, `CommandSection` (more granular?)
- **Divergence:** ux-spec treats CommandPalette as monolithic; design-system breaks it into sections/items. **_Fix:_ Align naming. If design-system's breakdown is correct, update ux-spec to reference CommandItem/CommandSection.**

**Other naming issues:**

- "Contact Card" (prose) vs. `ContactCard` (code). Naming is consistent enough.
- "Suggestions Inbox" (prose) — is there a component `SuggestionsInbox`? Yes, line 2187. ✓ Consistent.
- "Private button" — never actually defined as a component. "Ghost button" is used (line 326). Should be "Ghost Button" for consistency with Button Hierarchy.

### Verdict: ADEQUATE

Sources are cited in frontmatter but not inline in text. Glossary is missing, causing ambiguity on core terms (entity, relationship, graph). Component naming mostly consistent between documents but divergent breakdown (CommandPalette monolithic vs. CommandItem/Section). No major inconsistency that breaks implementation, but traceability is weak. **_Medium-priority fix:_ Add inline citations to key concepts, create shared glossary, align component naming granularity.**

---

## 8. Shape Fit — ADEQUATE

### Findings

**ux-design-specification.md structure:**

1. Executive Summary (vision, personas, challenges, opportunities) — lines 20–72
2. Core User Experience (interaction model, critical success moments, principles) — lines 85–184
3. Desired Emotional Response (goals, journey mapping, design implications) — lines 185–313
4. UX Pattern Analysis & Inspiration (product research, transferable patterns, anti-patterns) — lines 315–441 [**BLOAT: Move to separate doc**]
5. Design System Foundation (foundation choice, rationale, implementation, animation) — lines 443–746 [**PLACEMENT: Should be in design-system.md**]
6. User Mental Model & Experience Mechanics (how users solve problem, success criteria, novel patterns) — lines 747–859
7. Visual Design Foundation (color, typography, spacing, accessibility, icons) — lines 948–1156 [**PLACEMENT: Should be in design-system.md**]
8. Design Direction Decision (directions explored, chosen hybrid approach, persona enhancements) — lines 1217–1342
9. User Journey Flows (4 detailed journeys, patterns, flow optimization) — lines 1375–1765
10. Component Strategy (design system components, custom components, roadmap) — lines 1776–2314
11. UX Consistency Patterns (buttons, feedback, forms, navigation, modals, empty/loading, search, trust, error, keyboard, responsive, accessibility) — lines 2315–3237

**Assessment:**

- ✓ **Sections 1–4, 6, 8–11:** Logically ordered. Executive summary → Core experience → Emotional design → Patterns → Mental model → Journeys → Components → Consistency.
- **✗ Sections 5 & 7 (Design System):** These belong in design-system.md, not UX spec. Design system foundation (colors, tokens, component architecture) should be in the design system reference, not repeated in the UX spec.
- **✗ Section 3 (Emotional Response):** 1,500+ lines on emotional design is disproportionate for an implementer-facing spec. Should be condensed to 2–3 pages with detailed content moved to a design brief.
- **✗ Section 4 (UX Pattern Analysis):** Research-forward, not implementation-forward. Should be archived separately.

**design-system.md structure:**

1. Brand Identity — line 22
2. Color System — lines 30–95
3. Typography — lines 98–132
4. Spacing & Sizing — lines 136–162
5. Components — lines 165–228
6. Layout & Navigation — lines 232–268
7. Icons — lines 271–295
8. Motion & Animation — lines 298–351
9. Themes & Palettes — lines 355–370
10. Key Screens — lines 373–396

**Assessment:**

- ✓ **Sections 1–2, 4–7, 9:** Logical design system order. Brand → Colors → Type → Spacing → Components → Layout.
- **✗ Section 3:** Missing! Accessibility strategy (contrast, focus, motion, screen reader, keyboard nav) should be here but is split between UX spec patterns section and a11y section.
- **✗ Section 5 (Components):** Lists component names but doesn't reference component behavioral specs in ux-design-specification.md. Readers don't know ContactCard specs live elsewhere.
- **✗ Section 6 (Layout & Navigation):** Thin. Describes sidebar/content layout (lines 236–247) and navigation sections (lines 259–267) but doesn't reference responsive behavior documented in ux-spec (lines 2774–2856).
- **✗ Section 10 (Key Screens):** Narrative only, no visuals. Dashboard, Contacts, Contact Detail, Network Graph, Command Palette, Settings are described in 1–2 sentences each with no structural mockup or reference.

**Missing from both documents:**

- **Design Principles section** — Neither doc opens with guiding principles (e.g., "Empowered, not overwhelmed; transparent, not magical"). A reader doesn't know what decision-making framework to apply.
- **Accessibility first-class section** — Accessibility is buried in Responsive Design & Accessibility (lines 2773–3237) in the UX spec. It should be a top-level section in design-system.md with equal prominence to Color and Typography.
- **Implementation guide** — No section that says "When you build a component, follow these steps" (e.g., 1. Check shadcn. 2. Extend if needed. 3. Add to this directory. 4. Test a11y. 5. Document in Storybook).

### Verdict: ADEQUATE

**Section order is logical but placement is wrong.** Design system content (colors, typography, spacing) shouldn't be in the UX spec; it belongs in design-system.md. Conversely, component behavioral specs (ContactCard anatomy, CommandPalette keyboard navigation) live only in ux-design-specification.md; design-system.md just lists names.

**Recommended restructuring:**

_ux-design-specification.md_ → Keep:

1. Executive Summary (trim personas/vision restatement)
2. Core User Experience
3. Desired Emotional Response (condense)
4. User Mental Model
5. Design Direction Decision
6. User Journey Flows
7. Component Strategy (behavioral specs only; reference design tokens in design-system)
8. UX Consistency Patterns (remove duplicate design system sections)
9. Responsive Design Strategy
10. Accessibility Requirements

_design-system.md_ → Expand:

1. Design Principles (foundational, top-level)
2. Brand Identity
3. Color System (move from ux-spec, add contrast table)
4. Typography (move from ux-spec)
5. Spacing & Sizing (move from ux-spec)
6. Shadows & Motion (new)
7. Components
8. Layout & Navigation (expand with responsive diagrams)
9. Accessibility (new, move from ux-spec)
10. Icons
11. Motion & Animation (expand with Framer Motion wrapper components)
12. Themes & Palettes
13. Key Screens (with visuals)

---

## Mechanical notes

### Broken cross-references

| Reference                                                                           | Status                                                         |
| ----------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| Frontmatter cites `docs/00-vision/personas.md`                                      | Source presumably exists; not validated                        |
| Frontmatter cites `docs/04-specification/03-contact-modal-workflow-architecture.md` | Source presumably exists; not validated                        |
| Frontmatter cites `docs/04-specification/patterns/component-patterns.md`            | Source presumably exists; not validated                        |
| ux-spec references "design-system.md" (implied)                                     | design-system.md exists ✓ but has no back-reference to ux-spec |
| ux-spec line 1 frontmatter: `stepsCompleted: [1...14]`                              | Metadata only; unclear what steps mean                         |

### Inconsistencies requiring editorial decision

| Issue                                                                     | Severity                                    |
| ------------------------------------------------------------------------- | ------------------------------------------- |
| `--primary` color value differs between ux-spec HSL and design-system hex | **Critical** — Blocks implementation        |
| Base font size 14px (design-system) vs. 15px (ux-spec)                    | **Critical** — Rem scale breaks             |
| Animation duration 0.2s (design-system) vs. 150-250ms (ux-spec)           | **High** — Inconsistent feel                |
| Component list divergence (42 in design-system, 32 in ux-spec)            | **Medium** — Unclear which is authoritative |
| Glossary missing (entity, relationship, graph not formally defined)       | **Medium** — Ambiguity in communication     |
| Design system content split across two documents                          | **High** — Maintenance burden               |

### Accessibility of the documents themselves

- ✓ Mermaid flowcharts are accessible (text-based, semantic)
- ✓ Tables use markdown with headers
- ✗ ASCII diagrams may not be accessible to screen readers (no alt text)
- ✓ Heading hierarchy is consistent (H2 for sections, H3 for subsections)
- ✗ No table of contents in ux-design-specification.md (hard to navigate 3,200 lines)

**_Fix:_ Add markdown table of contents to both documents. Add alt text to ASCII diagrams: `<!-- Anatomy: ContactCard with avatar, name, company, metadata -->`**

---

## Summary by severity

### Critical (Blocks implementation)

1. **Token divergence** — Color values, typography scale, animation timings conflict between documents. **Owner:** Design tokens. **Action:** Create canonical token reference with all values, contrasts, and timing rules. Single source of truth.
2. **Design system placement** — Color, typography, spacing sections duplicate in ux-spec and design-system.md. **Owner:** Information architecture. **Action:** Move to design-system.md only. Update ux-spec to reference.

### High (Materially impacts completeness)

3. **Bloat in ux-spec** — ~1,000 lines of research, persona restatement, challenges, rationale not needed in spec. **Owner:** Content management. **Action:** Delete or archive to separate research document.
4. **Visual reference gaps** — Component anatomy and layouts lack state/variant visuals, dark mode comparison, responsive examples. **Owner:** Design/UX. **Action:** Add ASCII or mockup diagrams for ContactCard (all states), CommandPalette (focus/no-results), Timeline (empty/loading), and responsive breakpoints.
5. **State coverage** — Critical components (ContactCard, CommandPalette, NetworkGraph, Timeline) lack formal state matrices for error, offline, sync-conflict. **Owner:** UX. **Action:** Add state table per component.

### Medium (Nice-to-have clarity)

6. **Glossary missing** — Entity, relationship, graph not formally defined. **Owner:** Product. **Action:** Create shared glossary. Add to both documents.
7. **Inline citations** — Persona definitions and product vision not attributed inline. **Owner:** Content. **Action:** Add parenthetical source references.
8. **Component naming divergence** — CommandPalette atomic vs. CommandItem/Section in design-system. **Owner:** Design. **Action:** Align naming granularity.

### Low (Polish)

9. **Document navigation** — No TOC in 3,200-line ux-spec. ASCII diagrams lack alt text. **Owner:** Content. **Action:** Add markdown TOC. Add alt text to diagrams.
10. **Emotional design verbosity** — 1,500 lines on emotional goals is disproportionate. **Owner:** Content. **Action:** Condense to 2–3 pages; move detailed journey to design brief.
11. **Accessibility section placement** — Buried in responsive design section. **Owner:** Structure. **Action:** Move to top-level section in design-system.md.

---

## Recommended next steps

1. **Create canonical token reference** (1–2 days) — Reconcile color hex/HSL, validate contrast ratios, define typography rem scale, animation timing. Single .css or .json source.
2. **Refactor design-system.md** (2–3 days) — Move color, typography, spacing from ux-spec into design-system. Add accessibility section. Add Key Screens with visuals.
3. **Trim ux-spec** (1 day) — Delete bloat sections (personas, vision, research, challenges, design rationale). Condense emotional design to 2 pages.
4. **Add state matrices** (2 days) — Create state tables for ContactCard, CommandPalette, NetworkGraph, Timeline, SuggestionsInbox.
5. **Add visual artifacts** (2–3 days) — ASCII or Figma mockups for component states (default, hover, error, loading, offline) and responsive layouts.
6. **Create glossary** (half day) — Share between ux-spec and design-system.md.
7. **Add TOC and alt text** (half day) — Navigation and accessibility pass.

**Total effort:** ~1–2 weeks for full remediation. Implementable in phases; token reference and state matrices are most critical for unblocking development.
