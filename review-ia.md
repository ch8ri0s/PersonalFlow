# Information Architecture Reviewer — PersonalFlow

## Overall Verdict

The UX specification demonstrates a mature, well-articulated IA with clear navigation paradigms, comprehensive user journeys, and strong mental model education. The hybrid design (Search + Graph + Timeline) is coherent and personas are explicitly mapped to entry points. However, critical gaps exist: (1) the relationship between Suggestions Inbox and core contact flow is under-specified, (2) state management for multi-view coordination lacks explicit definition, and (3) keyboard/deep-link navigation patterns are referenced but not systematically documented.

The specification is **strong on strategic vision and journey mapping, weak on systematic state and navigation completeness**. Ready for designer implementation with caveats noted below.

---

## Navigation Architecture — **PASS with Notes**

The navigation strategy is well-defined with clear entry points and persona-driven paradigm selection.

### Findings

**High-Level Architecture:**
- **Primary paradigm:** Command Palette (Cmd+K) with configurable home view (Graph/List/Dashboard) — excellent choice, explicitly mapped to personas
- **Entry points clearly named:** Cmd+K global shortcut, sidebar navigation, menu bar widget (future), calendar notifications (future) — locations match platform capabilities
- **Alternative navigation paths:** Search (Enterprise Professional), Graph visualization (Networker), Timeline (Relationship Manager), Simple list (Solo Professional) — well-reasoned persona mapping (UX spec, section "Persona-Validated Enhancements")

### Gaps & Issues

- **critical** State transitions documented with animation but not with explicit *navigation availability*. When in Detail view, can user Cmd+K to jump elsewhere? Can user navigate back via browser-style back/forward? The spec mentions "Browser-style navigation history" (section "View Persistence") but doesn't specify whether all views maintain a history stack or only certain transitions. _Fix:_ Add explicit "Navigation Stack" table documenting what navigation options are available in each state (Detail view, Graph view, Cmd+K open, etc.).

- **high** Deep linking / bookmarking behavior mentioned only once in passing: "Deep linking/bookmarking behavior considered" in the Design Opportunities section, but never specified. If user bookmarks a contact URL (`app://contact/12345`), what happens? Can users share links? This is essential for power users (Enterprise Professional). _Fix:_ Add explicit "Deep Linking Strategy" section documenting shareable link formats and fallback behavior (e.g., what if contact is deleted?).

- **medium** Mobile/responsive navigation deferred (Section "Responsive Design & Accessibility" explicitly excludes mobile). This is fine for Electron, but the spec should clarify: "Desktop only. Minimum window: 1024×700. Mobile cross-platform is Vision tier (FR64)." Currently implied but not flagged prominently. _Fix:_ Add a "Scope" callout early in the spec: "This spec covers macOS/Windows desktop only."

- **medium** Back navigation in detail/sidebar states relies on implicit breadcrumb behavior mentioned in "Navigation Patterns" but not shown in the UX spec's navigation architecture diagram (section "Design Direction Decision"). The diagram shows states but not return paths clearly. _Fix:_ Extend the state transition table to show explicit back-navigation paths and which UI elements trigger them.

---

## Mental Model Clarity — **PASS with Strong Foundation**

The specification explicitly surfaces user mental models and provides education strategy. This is well done.

### Findings

**Mental Models Explicitly Stated:**
- "User Mental Model & Experience Mechanics" section (lines 747–824) clearly identifies user expectations: "Contact = Person Card," "Search = Primary Navigation," "Edit = Immediate," "Relationships = Implicit," "Privacy = Control"
- Confusion points identified: "Graph vs. List Paradigm," "Suggestions Inbox," "Company as Entity," "Local AI" (section lines 760–767)
- Education strategy provided for novel patterns (section "Novel vs. Established UX Patterns," lines 825–858) with explicit "Progressive introduction" for graph visualization

**Metaphors Leveraged:**
- Inbox metaphor for suggestions ✓
- Card metaphor for contact display ✓
- Network/graph metaphor for relationships ✓
- Timeline metaphor for history ✓
- Folder/tag metaphor for organization ✓

### Gaps & Issues

- **high** "Suggestions Inbox" concept is called out as novel and requiring education, but the *interaction model* for that inbox is vague. The spec says "Nothing enters the graph without explicit user action" and shows batch-approve controls, but doesn't explain: Are suggestions shown *on first import only* or *continuously as Gmail syncs*? Are dismissed suggestions shown again? Does the inbox show duplication warnings before user approves? The "SuggestionsInbox" component section (lines 2187–2216) shows the UI but not the logic. _Fix:_ Add explicit "Suggestions Inbox Interaction Model" documenting: (1) What triggers a suggestion to appear, (2) When is a suggestion removed (approve/dismiss/ignore threshold?), (3) What happens on re-import (deduplicate against already-approved?).

- **high** "Company as Entity" distinction is mentioned but the education moment isn't wired to the UI. When does a user learn that clicking a company shows *all* contacts there? Is this demonstrated in onboarding? Mentioned in help? The spec shows the benefit ("clicking a company shows all contacts there") but not the *teaching moment*. _Fix:_ Add "Company Entity Education" section documenting where this distinction is surfaced (e.g., first time user clicks a company card, show tooltip "View all contacts at [Company]").

- **medium** The "Local AI Processing" mental model assumes users will understand "processed locally" terminology. The Privacy Verification flow (Journey 3) walks through it, but there's no explicit definition of what user needs to *feel* or *understand* after seeing a "Processed locally" badge. Does it mean "no internet required"? "Secure"? "Instant"? _Fix:_ Add "Local Processing Clarity" section defining the mental model: "When user sees 🔒 Processed locally, they understand: (1) Their data never left this device, (2) This happened instantly without internet, (3) It's encrypted on disk."

- **low** The spec mentions "Explained intelligence" principle (line 301: "Every surprise is explainable") but the timeline doesn't show data provenance everywhere. The Timeline component shows provenance badges, but does the Contact Card on search results show where data came from? The spec is silent on this. _Fix:_ Clarify whether data provenance badges appear only in detail view (Timeline) or also in list/search contexts.

---

## Information Hierarchy — **PASS**

Information hierarchy is well-specified per component and consistent across surfaces.

### Findings

**Primary Information Always Visible:**
- Contact Card (compact view): Avatar, Name, Company, Role, Last Interaction Date, Connection Count (lines 1820–1850) ✓
- CommandPalette results: Avatar, Name, Company, Role, Last Interaction, Connection Count (lines 1858–1876) ✓
- Timeline: Date, event type (icon + label), source badge (lines 1980–2020) ✓

**Secondary Information One Click Away:**
- Emails, phones, notes accessed via inline expand (Contact Detail has "Contact Methods" tab)
- Career history accessible in Timeline (separate section)
- Relationship connections shown in "Related Contacts" section

**Tertiary Information Available on Demand:**
- Audit trail (Privacy flow mentions "Audit Log Available," line 1582)
- Full interaction history (Timeline)
- Meeting history and context

**Consistency:**
The hierarchy is consistent: Name > Company > Metadata across all surfaces.

### Gaps & Issues

- **medium** The "Information at a Glance" principle (line 166) states "every screen should answer the user's immediate question without interaction," but it's not verified for all screens. The Dashboard view is not shown (spec mentions "RelationshipHealthDashboard" component but no wireframe). For a user whose immediate question is "Am I neglecting anyone?" what does that screen show *without scrolling*? _Fix:_ Add "Dashboard Information Hierarchy" section specifying visible-without-scroll content.

- **medium** Graph view information hierarchy undefined. When a node is rendered, what information is visible without hover? Node size (by connection count), node color (by entity type). On hover, a card appears. But the spec doesn't specify: "At a glance, what does the graph tell you about relative importance?" Is node size the only visual signal? Line weight for relationships? _Fix:_ Add "Graph Visualization Hierarchy" documenting: (1) What visual properties communicate at-a-glance (node size, color, positioning), (2) What requires hover, (3) What requires selection.

- **low** The "Empty State" section (lines 2564–2597) shows 5 different empty-state messages but doesn't specify their information hierarchy (what's the primary message vs. supporting text?). _Fix:_ Minor clarity improvement only.

---

## User Flows (Journey Mapping) — **STRONG PASS**

The specification includes four detailed journeys with explicit success criteria, emotional mapping, and error recovery.

### Findings

**Critical Flows Named and Documented:**

1. **Journey 1: Léa's First Hour (Onboarding)** — 15-min zero-friction import → first aha moment
   - Entry points: Fresh install
   - Steps: Choose data source → Permission flow → Progress display → Import summary
   - Feedback: Progress bar with entity counts ✓
   - Completion state: Import summary + "View Graph/Duplicates/Search" options ✓
   - Success criteria: First contact retrieved in < 15 min, all import paths lead to aha ✓

2. **Journey 2: Alex's Monday Morning (Meeting Prep)** — Full context in < 60 seconds
   - Triggers: Calendar notification, app running, menu bar quick lookup
   - Steps: Cmd+K → type company → select contact → detail view
   - Feedback: Results appear as you type, rich context in card ✓
   - Completion state: User walks into meeting prepared ✓
   - Success criteria: Company search → context in < 60s, career history visible, mutual connections surfaced ✓

3. **Journey 3: Sarah's Trust Test (Privacy Verification)** — Build trust through transparency
   - Triggers: First launch, Settings, skeptical user
   - Steps: Notice no signup → Check settings → Explore audit log → Test features → Consider Gmail
   - Feedback: Clear trust checkpoints with visible indicators ✓
   - Completion state: Trust established ✓
   - Success criteria: Trust incremental, offline functionality works, audit log auditable ✓

4. **Journey 4: Marcus Discovers Hidden Connections (Graph Discovery)** — Find introduction path
   - Triggers: No direct contacts for target, want exploration
   - Steps: Cmd+K "NovaParts" → "No results, explore network?" → Graph opens → Hover nodes → Double-click detail
   - Feedback: Path visualization, hover preview, clear action ✓
   - Completion state: Warm introduction path identified ✓
   - Success criteria: Dead end transformed, connection chain clear, introduction achievable ✓

**Each Journey Includes:**
- Mermaid flowchart (visual flow) ✓
- Flow design details table (steps, info needed, feedback, error recovery) ✓
- Emotional journey mapping ✓
- Success criteria ✓

### Gaps & Issues

- **high** No explicit "Post-Session Ambient Intelligence" flow. The spec mentions "ambient relationship awareness" and "proactive alerts" (lines 81–82) as differentiators but no journey documents this. A 5th journey should capture: User hasn't opened app for a week → App sends notification "Sarah changed companies" → User opens app → Sees update in feed. This is the "relationship reminder" critical success moment (line 159) but has no documented flow. _Fix:_ Add Journey 5: "Jamie's Weekly Check-In (Ambient Intelligence)" documenting the notification → app launch → discovery flow.

- **high** No explicit error-recovery journeys. The spec mentions error patterns (section "Handle Errors Gracefully") but doesn't walk through a complete flow like: "Gmail OAuth fails → User sees recovery options → Chooses 'Continue offline' → Can still search/edit local data." Current journeys show happy paths only. _Fix:_ Add explicit "Error Recovery Flows" documenting 2–3 critical failure paths (Gmail OAuth fail, CSV parse error, network unavailable) with step-by-step recovery.

- **medium** Journey 2 (Meeting Prep) doesn't mention what happens if search returns 20+ contacts at the same company. Does the user need to filter/scroll? This is a scale issue not addressed. _Fix:_ Add scale note: "At 50+ contacts per company, result list is paginated or grouped by role."

- **medium** No journey for "Duplicate Discovery & Merge." The spec mentions duplicates (line 1419: "4 duplicates merged") but the flow to review and merge them is missing. Léa's journey assumes duplicates appear in Suggestions Inbox, but is the merge review a separate flow? _Fix:_ Clarify: Are duplicates presented in Suggestions Inbox or a separate Merge History view? Add flow or reference.

- **low** Journey 3 mentions "Audit log available" but doesn't show what user sees when they open it. Timeline section shows data provenance badges, but is the full audit log a table? A timeline? _Fix:_ Specify audit log presentation format.

---

## State Management — **PASS with Clarity Gaps**

Component states are well-defined per component, but multi-component state coordination is unclear.

### Findings

**Single-Component State Management:**
- ContactCard: Default, Hover, Selected, Loading ✓
- CommandPalette: Open/closed with sections (Recent, Results, Actions) ✓
- Timeline: Open/closed sections (Upcoming, Recent, Earlier) ✓
- Button states: Default, Hover, Active, Disabled, Loading ✓
- Form input: Normal, Focus, Error, Disabled ✓

**Empty/Loading States:**
- Empty states for all contexts documented (lines 2564–2597) ✓
- Loading state patterns per context (instant, skeleton, spinner, progress modal) ✓
- Error states with recovery actions ✓

### Gaps & Issues

- **high** No documented state for "multi-view mode coordination." When user is in Detail view (right panel showing contact) and is also viewing a Graph or List (left panel), what happens when they: (1) select a different contact in the list, (2) update a field in the detail panel, (3) close the detail panel? Is detail panel a modal overlay or always-persistent on large screens? The spec mentions "detail panel (optional)" but doesn't specify state transitions. _Fix:_ Add "Multi-View State Coordination" section documenting: (1) Detail panel: modal vs. persistent based on window width, (2) When updating a field in detail, does the list update live? (3) When user selects a new item in list while detail is open, does detail update or require confirmation?

- **high** "Suggestions Inbox" state machine not specified. The spec shows component UI but not states: Is inbox empty, pending, reviewed, approved, dismissed? Can user mark individual items vs. only batch approve? Can they undo approval? How long are dismissed items kept? _Fix:_ Add "SuggestionsInbox State Machine" documenting all states and transitions.

- **medium** Graph node selection state not specified. When user clicks a node, is it selected (visual ring) while detail panel opens? Can user multi-select nodes? Can they deselect? The spec mentions "selectedId" prop but doesn't document the interaction model. _Fix:_ Add "Graph Selection State" documenting single vs. multi-select behavior and visual feedback.

- **medium** Undo state not specified. The spec mentions "Cmd+Z" and "undo for 30 seconds" but doesn't specify: (1) Does undo stack work across views (edit in detail, then Cmd+Z in list view)? (2) What happens if user navigates away and back? (3) Does undo affect only the current field or entire record? _Fix:_ Add "Undo State Management" section.

- **low** View persistence (Graph/List/Dashboard toggle) mentioned in "Navigation Patterns" but implementation not specified. Is the preference stored per session, per-user setting, or per workspace? Does it persist across app restart? _Fix:_ Clarify persistence scope.

---

## Adaptive UI — **STRONG PASS**

The specification explicitly maps personas to UI paradigm choices and includes scale-adaptive patterns.

### Findings

**Persona-Driven Adaptation:**
| Persona | Primary Paradigm | Adaptation | Documented |
| --- | --- | --- | --- |
| **Networker** | Graph visualization | Hover preview, graph filtering, path discovery | Lines 1290–1296 ✓ |
| **Privacy-Conscious Connector** | Timeline + audit | Data provenance badges, audit log, consent dialogs | Lines 1304–1311 ✓ |
| **Relationship Manager** | Timeline + career history | Employment history timeline, company change alerts | Implied in lines 40–41 ✓ |
| **Solo Professional** | Simple list | Small network adaptations, follow-up suggestions, relationship health | Lines 1286–1288 ✓ |
| **Enterprise Professional** | Search (Cmd+K) | Recency weighting, graph filtering, bulk operations | Lines 1300–1303 ✓ |

**Scale-Adaptive Patterns:**
- Small networks (< 50 contacts): Relationship health emphasis, follow-up suggestions (lines 2593) ✓
- Large networks (1,000+ nodes): Virtual scrolling implied, graph filtering, search-first navigation ✓
- Graph sparse handling: Highlight clusters, suggest introduction paths (line 1296) ✓

**Progressive Complexity:**
- Cmd+K is immediately familiar (everyone knows search) ✓
- Graph is optional ("available as secondary view toggle") ✓
- Timeline reveals depth when users want it ✓

### Gaps & Issues

- **medium** "Small network adaptations" mentioned for < 50 contacts but UI specifics undefined. The spec says "Show relationship health instead of network complexity" (line 2593) but doesn't specify what "relationship health dashboard" displays. What metrics? How many? What actions? _Fix:_ Add "Small Network Dashboard" section specifying: (1) Primary metric (e.g., "Relationship Health Index"), (2) Secondary widgets (e.g., "Last Interaction Distribution"), (3) Call-to-action ("Add more contacts to see network").

- **medium** Scale threshold for graph rendering undefined. At what contact count does the UI switch from showing all nodes to filtering/searching? 100? 500? 1000? The spec mentions "target capacity 50,000+ entities" but doesn't specify at what scale the UX fundamentally changes. _Fix:_ Add "Scale Thresholds" table documenting: (1) 0–50 contacts: simple list/relationship health, (2) 50–500: graph viable with all nodes visible, (3) 500+: graph requires filtering/search-first.

- **low** Density modes (Comfortable vs. Compact) mentioned as "deferred" (lines 636–647 in design system) but not integrated into adaptive UI spec. Should Compact mode be preferred for large networks? _Fix:_ Clarify if density adaptation is separate from scale adaptation or coordinated.

---

## Accessibility (IA Perspective) — **STRONG PASS**

Comprehensive WCAG 2.1 AA coverage with keyboard and screen reader implementation guidelines.

### Findings

**Keyboard Navigation Complete:**
- Global shortcuts documented: Cmd+K, Cmd+Z, Cmd+Shift+Z, Cmd+, Esc, ? (lines 2747–2755) ✓
- Context-specific keys: Arrow keys for lists, Tab for focus cycling (lines 2758–2764) ✓
- Escape always available for dismissal ✓
- No keyboard traps (Cmd+K opens from anywhere) ✓

**Focus Management:**
- Visible focus rings (2px with offset) specified (lines 2896–2898) ✓
- Logical tab order (left-to-right, top-to-bottom) ✓
- Focus restoration after modal close (lines 2788) ✓
- Skip to content link mentioned (line 2762) ✓

**Screen Reader Support:**
- Landmarks defined (nav, main, complementary) (lines 2940–2947) ✓
- Live regions for status updates (lines 2950–2958) ✓
- Descriptive labels for icon-only buttons (line 1849, icon aria-label) ✓
- Custom widget roles documented (combobox, listbox, option, button) ✓

**Color Contrast & Motion:**
- WCAG AA target 4.5:1 for text, 3:1 for UI (lines 2880–2887) ✓
- Reduced motion support (disables animations when set) (lines 2981–3004) ✓
- High contrast mode support (lines 3014–3023) ✓

**Hidden/Shown Logic:**
- `sr-only` class for screen-reader-only text (lines 3207–3224) ✓
- `aria-live="polite"` for non-urgent updates ✓
- `aria-hidden` (not explicitly shown but implied in methodology) ✓

### Gaps & Issues

- **medium** Hidden content logic for collapsible sections not fully specified. The spec mentions "Collapsible sections in settings, contact detail" but doesn't specify: When a section is collapsed, is it `aria-hidden="true"` or just visually hidden with keyboard access? For timeline "Earlier" section, is it collapsed visually but in DOM? _Fix:_ Add "Hidden Content Patterns" section documenting: (1) Collapsed sections: use `aria-expanded` on trigger, content still in DOM (or dynamically added), (2) Truly hidden: use `aria-hidden` or `display: none`.

- **medium** Graph accessibility not fully detailed. The spec mentions "Graph nodes navigable and described" in testing checklist (line 3070) but doesn't specify keyboard navigation *within* the graph. Can user Tab through nodes? Use arrow keys to pan/zoom? Is there a search within graph or only zoom controls? _Fix:_ Add "Graph Keyboard Navigation" section: (1) Tab cycles through visible nodes, (2) Arrow keys pan/zoom, (3) Enter/Space selects, (4) Home/End go to first/last, (5) Search accessible via Cmd+F within graph context.

- **medium** Inline editing accessibility requires testing but is not fully specified. When user clicks a field to edit, does focus automatically move to the input? What announces "Edit mode" to screen readers? When user presses Tab to move to next field, is the previous field saved or does it require Enter? _Fix:_ Add "Inline Editing Accessibility" section documenting: (1) Click field → announce "Edit mode [field name]" via aria-live, (2) Focus moves to input, (3) Tab saves and moves to next, Escape cancels, (4) Success announced after save.

- **low** Form validation error announcement timing not specified. The spec says "Error messages announced immediately" (testing checklist, line 3069) but doesn't specify via what mechanism. Live region? Focus move? Both? _Fix:_ Minor clarity: use `role="alert" aria-live="assertive"` for error regions.

---

## Consistency — **PASS with Minor Gaps**

Terminology, patterns, and component behavior are largely consistent, with a few ambiguities.

### Findings

**Terminology Consistency:**
- "Contact" used consistently for person entity ✓
- "Company" used consistently for organization entity ✓
- "Timeline" used consistently for chronological view ✓
- "Suggestions Inbox" used consistently for staging area ✓
- "ProvenanceBadge" used consistently for data source indicator ✓

**Interaction Pattern Consistency:**
- Click-to-edit everywhere (inline editing consistent across contact card, timeline, detail panel) ✓
- Cmd+K available globally for search ✓
- Escape dismisses modals/overlays (consistent) ✓
- Undo via Cmd+Z consistent ✓
- Hover reveals actions consistent (e.g., action menu on contact card) ✓

**Component Behavior Consistency:**
- Buttons follow hierarchy (primary, secondary, destructive, ghost) ✓
- Modals follow pattern (focus trap, restore focus, Escape closes) ✓
- Forms follow pattern (optional by default, no asterisks on required fields) ✓
- Loading states use consistent pattern (skeleton, spinner, or progress bar per context) ✓

**Language & Microcopy:**
- Error messages use plain language (e.g., "Couldn't connect to Gmail," not "OAuth error 401") ✓
- Success messages frame as achievement (e.g., "3 duplicate contacts unified," not "records merged") ✓
- Relationship language consistent (e.g., "mutual connections," "worked at," "attended") ✓

### Gaps & Issues

- **medium** "View Toggle" terminology ambiguous. The spec uses "view toggle" in some places (e.g., line 2790) and "home view" in others (line 1245). Are these the same? Can user toggle views dynamically or is home view a persistent preference? Section "Configurable Experience" says "users choose their home" suggesting a preference, but "View Toggle" suggests a button. _Fix:_ Standardize terminology: Use "**Home View**" for user preference (Graph/List/Dashboard), "**View Toggle**" for switching between them at runtime (if that's a feature). Clarify if both are supported or just home preference.

- **medium** "Merge History" vs. "Suggestions Inbox" terminology unclear. The spec mentions "Duplicates / Merge History" as a sidebar section (design system, line 266) but also shows "Suggestions Inbox" as a separate flow (Léa's journey, line 1423). Are these the same feature (suggestions include duplicates) or different? If different, when does each appear? _Fix:_ Add "Duplicates and Merge Terminology" clarifying: (1) "Suggestions Inbox" contains both new contacts and duplicate warnings, (2) "Merge History" is the archive of past merges (for undo/audit), or (2) these are unified into one view.

- **low** "Recency weighting" mentioned for Cmd+K (line 1300) and "View Persistence" mentioned for sidebar (line 2510) but not coordinated. If user has a "default view" preference, does Cmd+K always respect it or override temporarily? _Fix:_ Clarify interaction: Does Cmd+K result → selected contact open in configured view, or always in detail panel?

- **low** Icon terminology inconsistent: The spec uses "Lucide icons" and "Font Awesome" (design system, lines 274–292) but doesn't specify which icons are used where. Timeline section shows emoji for event types (📧, 📅, etc.) but component spec shows icon names (Mail icon, Calendar icon). Are these emojis or icon components? _Fix:_ Standardize: Use Lucide icons everywhere (consistent, accessible), not emoji (not screen-reader friendly unless wrapped in aria-label).

---

## Key Gaps & Recommendations

### Critical (blocks implementation)

1. **Suggestions Inbox interaction model** — Spec shows UI but not logic. When does a suggestion appear? When is it dismissed? Are re-imports deduplicated against approved suggestions?

2. **Multi-view state coordination** — No documented state for how detail panel (optional modal vs. persistent) and list/graph views coordinate. What happens when user selects a new item in list while detail is open?

3. **Navigation stack and deep linking** — Back/forward navigation mentioned but not systematically documented. Do all views maintain history? Can users bookmark contact URLs?

### High Priority (affects user testing)

4. **Error recovery flows** — Spec shows happy paths only (4 journeys). Add 2–3 critical error journeys (Gmail OAuth fail, CSV parse error, network unavailable).

5. **Small network dashboard specification** — Mentioned as adaptation for < 50 contacts but no UI specifics. What does the dashboard show? What metrics?

6. **Graph keyboard navigation** — Accessibility testing checklist mentions graphs must be navigable, but interaction model not specified. Can user arrow-key pan? Tab through nodes?

7. **Ambient intelligence journey** — The "relationship reminder" is a critical success moment (line 159) but has no documented flow. Add Journey 5 for notification → app launch → discovery.

### Medium Priority (clarity)

8. **Scale thresholds** — At what contact count does UX fundamentally change from "show all nodes" to "search-first"? Spec mentions 50,000 capacity but no threshold guidance.

9. **Inline editing accessibility** — Click → edit → Tab/Enter/Escape behavior is described but not mapped to announcements for screen readers.

10. **View toggle vs. home view** — Terminology inconsistency. Clarify if these are the same feature or coordinated separately.

---

## Strengths

1. **Exceptional journey mapping** — Four detailed end-to-end journeys with emotional mapping and success criteria
2. **Explicit mental model education** — Confusion points identified and education strategies provided
3. **Persona-driven adaptation** — All five personas explicitly mapped to UI paradigm choices
4. **Comprehensive accessibility** — WCAG 2.1 AA coverage with keyboard, screen reader, motion, contrast specs
5. **Clear component anatomy** — Each critical component has props, states, interaction examples
6. **Error recovery patterns** — Documented approaches for network errors, validation, permission denial, etc.

---

## Recommended Next Steps

1. **For Designers:** Use this spec to create high-fidelity wireframes, especially for: Suggestions Inbox interaction, small network dashboard, multi-view state coordination, error recovery flows.

2. **For Developers:** Implement component library per architecture section. Highest priority: CommandPalette, ContactCard, Timeline, ImportProgress (Journey 1 critical path).

3. **For QA/Testing:** Validate 4 journeys documented. Add coverage for: error recovery (Gmail fail, CSV errors), edge cases (large networks >5000, small networks <10), accessibility (keyboard nav through graph, screen reader on timeline).

4. **For Product:** Confirm Suggestions Inbox interaction model with stakeholders (when does a suggestion appear vs. persist vs. auto-dismiss?). Clarify merge history UX (undo depth, long-term audit).
