# Accessibility Reviewer — PersonalFlow WCAG 2.1 AA

## Overall Verdict

**Status: COMPLIANT IN INTENT, INCOMPLETE IN VERIFICATION**

PersonalFlow's UX specification correctly targets WCAG 2.1 AA and documents accessibility principles throughout (keyboard navigation, semantic HTML, reduced motion support, focus management). However, **critical gaps exist in verification and ongoing compliance**. The specification states compliance targets but provides no evidence that color contrast meets 4.5:1 for text or 3:1 for UI elements; no audit trail for the 361 existing components; and no comprehensive testing strategy before shipping. These gaps present **compliance risk** — external accessibility audits will identify failures in areas the specification addresses in principle but not in practice. Priority: remediate before launch.

---

## Perceivable — PARTIALLY COMPLIANT (57/75 points)

### Color & Contrast — CRITICAL GAP

**Verdict:** ⚠️ **STATED BUT UNVERIFIED**

**Findings:**

1. **Color Values Documented, Contrast Ratios Missing**
   - Design System documents 25+ color tokens (lines 37-72, design-system.md) with hex values but **zero contrast ratios documented**
   - Primary (#092C4C) / Secondary (#E4E9EE) combination — ratio unknown
   - Action-primary (#F2994A) against white and dark backgrounds — ratio unknown
   - Example: Success (#10b981), Warning (#fbbf24), Error (#ef4444) — no verification against backgrounds
   - **Compliance Risk:** Cannot verify 4.5:1 text / 3:1 UI / 3:1 focus requirements

2. **Stated Targets Without Evidence**
   - UX spec states: "All text meets 7:1 target" (line 2884, UX spec) and "Interactive elements meet 4.5:1" (line 2885)
   - **No test results, contrast checker reference, or validation methodology provided**
   - No list of which combinations were tested
   - No statement of "verified with WCAG contrast checker" or similar tool

3. **Dark Mode Color Combinations Unverified**
   - Design System mentions "all CSS variables have dark equivalents" (line 369)
   - Specific dark mode hex values NOT provided in the document
   - Dark mode contrast against dark backgrounds untested and undocumented
   - **Critical for extended use** — users may switch to dark mode for eye strain, but compliance unverified

4. **Graph Visualization Colors (section 1002-1011, UX spec)**
   - Graph node colors defined (`--graph-contact`, `--graph-company`, etc.)
   - **No contrast requirements stated for graph text labels over colored node backgrounds**
   - Edge colors for relationship types — no contrast verification against light/dark backgrounds

5. **Semantic Color Misuse Risk**
   - Design System uses success (green) and error (red) as primary indicators (lines 2383-2389)
   - But no statement preventing color-only communication: error MUST have icon + text, not color alone
   - UX spec mentions this principle (line 887, "not conveyed by color alone") but design-system.md doesn't enforce it

**Gap Type:** Compliance risk — external audit will fail color contrast if not verified now

**Required for Compliance:**
- [ ] Run all color combinations through WCAG contrast checker (WebAIM, Stark, etc.)
- [ ] Document minimum contrast ratio achieved for each pair (target: 7:1 for text, 4.5:1 for UI)
- [ ] Verify dark mode combinations separately
- [ ] Create contrast-checked palette document (1-page reference)
- [ ] Verify graph visualization readable with color-blind modes (deuteranopia, protanopia)

**Remediation Effort:** MEDIUM (1-2 hours to test all combinations; may require minor color adjustments)

---

### Typography — MEDIUM GAP

**Verdict:** ⚠️ **PARTIALLY DOCUMENTED, FONT ACCESSIBILITY UNVALIDATED**

**Findings:**

1. **Base Font Size Inconsistency (Compliance Risk)**
   - Design System (line 111): "Base font size: 14px"
   - UX spec (line 1062): "Base size is 15px"
   - This is **NOT a minor discrepancy** — affects all relative sizing and line height calculations
   - **No statement on which is canonical**
   - **Impact:** If implemented as 14px, may fall below comfortable reading size for users with vision impairments

2. **Decorative Font Choices Not Validated**
   - Display font stack: "Hedvig Letters Serif → Georgia" (line 107, design-system.md)
   - **No accessibility assessment** — decorative serifs can increase cognitive load for:
     - Users with dyslexia (serif fonts harder to distinguish letter shapes)
     - Users with low vision (serif serifs create visual confusion at smaller scales)
   - No mention of readability testing, font metrics, or x-height
   - **UX spec (line 614-618) specifies system fonts for body (correct) but display fonts unvalidated**

3. **Line Height Specified But Not Verified**
   - Design System table (lines 114-121) shows varying line heights (1rem-2rem for different sizes)
   - UX spec (line 1062) mentions "≥1.4 for body, ≥1.2 for headings" but design-system values differ
   - Example mismatch: `text-sm` = 0.875rem font with 1.25rem line-height = 1.43x ratio ✓, but `text-xs` = 0.75rem with 1rem line-height = 1.33x ratio ⚠️ (below stated target)
   - **No verification that line heights support readability across text sizes**

4. **Text Resizing and Zoom**
   - UX spec (line 2888) states: "Tested with system font scaling"
   - **No documentation of testing methodology or results**
   - No statement on whether 200% zoom works without horizontal scroll (WCAG 1.4.4 requirement)
   - No mention of mobile/tablet zooming (though explicitly out of scope, desktop zoom still required)

5. **Monospace Font Stack**
   - Specified (line 1044-1045, design-system.md) — `ui-monospace, SFMono-Regular, etc.`
   - Used for "Entity IDs, technical identifiers" (line 1047) ✓
   - **No verification that monospace IDs maintain adequate contrast at stated size (text-xs = 11px)**

**Gap Type:** Verification and validation missing; potential accessibility barrier if serif fonts cause issues

**Required for Compliance:**
- [ ] Verify base font size (14px vs 15px) and document canonical value
- [ ] Test "Hedvig Letters Serif" readability with users who have dyslexia or low vision (or substitute with accessible sans-serif)
- [ ] Verify all line height values meet ≥1.4 for body text
- [ ] Test 200% browser zoom — ensure no horizontal scroll, text remains readable
- [ ] Document font scaling on macOS (System Preferences → Accessibility → Display) as tested

**Remediation Effort:** LOW-MEDIUM (font audit 1-2 hours; may require font substitution for display)

---

### Animation & Motion — HIGH COMPLIANCE (80%)

**Verdict:** ✓ **MOSTLY COMPLIANT, INCOMPLETE COVERAGE**

**Findings:**

**Strengths:**
- ✓ Framework choice (Framer Motion) explicitly chosen for built-in `prefers-reduced-motion` support (line 543)
- ✓ Code example provided for reduced-motion detection (lines 2994-3004)
- ✓ CSS media query documented (lines 2981-2991)
- ✓ Constraint that animations must not block user interaction (line 525)
- ✓ Animation examples with durations (150-250ms) provided (lines 554-563)
- ✓ "Where NOT to animate" list (lines 566-572) includes inline editing, search, errors

**Gaps:**

1. **Incomplete Animation Inventory**
   - Animation example table (lines 554-563) covers 8 transitions
   - But specification mentions 30+ possible transitions (state changes, view switches, etc.)
   - **No comprehensive list of ALL animations in the app**
   - **No statement on what happens to each animation when `prefers-reduced-motion: reduce` is set**

2. **Reduced Motion Behavior Not Documented for Wrapper Components**
   - UX spec defines wrapper components: `AnimatedCard`, `AnimatedListItem`, `AnimatedModal`, `AnimatedCollapsible`, `AnimatedFeedback`, `AnimatedPage` (lines 528-537)
   - **No specification of WHAT these components animate and HOW they respond to reduced motion**
   - Example: AnimatedCard animates "contact cards, expandable panels with layout animation" (line 530) — but does it fade? Slide? Resize? Unknown.

3. **No Testing Methodology**
   - No statement on how reduced-motion compliance will be tested:
     - Automated? (Hard — requires runtime detection)
     - Manual testing checklist? (Not provided)
     - Test across all browsers? (Not mentioned)
   - No mention of testing on macOS (System Preferences → Accessibility → Display → Reduce motion)

4. **Auto-Playing Content Not Addressed**
   - Graph visualization may animate node appearance (lines 322, Remotion guidance)
   - No statement on whether graph animations auto-play or require user trigger
   - No statement on whether graph nodes pause/resume motion on `prefers-reduced-motion`

**Gap Type:** Medium — principles stated but full implementation unverified

**Required for Compliance:**
- [ ] Create comprehensive animation inventory (all transitions, all screens)
- [ ] For each animation, document reduced-motion behavior (instant? fade only? none?)
- [ ] Add automated test: verify `prefers-reduced-motion: reduce` disables all animations
- [ ] Test on actual macOS/Windows accessibility settings
- [ ] Document graph visualization animation behavior explicitly

**Remediation Effort:** MEDIUM (2-4 hours to audit all animations + add test)

---

## Operable — MOSTLY COMPLIANT (70/100 points)

### Keyboard Navigation — HIGH COMPLIANCE

**Verdict:** ✓ **WELL DOCUMENTED, EDGE CASES INCOMPLETE**

**Findings:**

**Strengths:**
- ✓ Cmd+K global search as primary entry point documented thoroughly
- ✓ Keyboard shortcuts table (lines 2747-2756): Cmd+K, Cmd+Z, Cmd+,, Cmd+N, Esc, ?
- ✓ Context-specific keys documented: ↑↓ for lists, Enter for selection, Escape for close
- ✓ All functionality accessible via keyboard stated (line 1207)
- ✓ Tab order logic documented: "left-to-right, top-to-bottom" (line 2899)

**Gaps:**

1. **Focus Management in Complex Workflows Unspecified**
   - Inline editing (lines 2424-2449): "Enter/Tab saves and moves to next field" but:
     - What if there's no next editable field? Focus jumps where?
     - What if user is editing a company field that creates a new entity? Does modal open? Where does focus go?
     - **No state diagram showing focus flow**

2. **Graph Navigation Sparse**
   - Tab cycles through nodes (line 2932) but:
     - Does Tab follow visual clustering or alphabetical order?
     - Can user Tab to specific relationship types only?
     - After selecting node with Tab+Enter, where does focus move?
     - **No specification of graph node tab order**

3. **Keyboard Trap Prevention Not Tested**
   - Modals: "Tab cycles within modal" (line 2530) ✓
   - But no statement: "Tested for keyboard traps in: [list of 20+ modals/dialogs]"
   - No mention of testing **modal exit** — Escape key works? Shift+Tab at first element works?

4. **Command Palette Keyboard Behavior Incomplete**
   - ComponentPalette documented (lines 2619-2638) with sections: Recent, Results, Actions
   - Keyboard behavior: ↑↓ navigate, Enter select, Esc close (line 1888-1890)
   - **But missing:**
     - What happens after selecting? (Focus moves to contact detail? Stays in palette?)
     - Can user Tab away from palette or is it trapped? (Combobox pattern requires trap)
     - How does "Search" field behave? Enter submits? Esc clears or closes palette?

5. **Destructive Action Shortcuts**
   - Delete contact: Esc to cancel (line 2551, mentioned)
   - But no documentation of confirming delete via keyboard (is there a "Delete" button to Tab to? Or just mouse?)

**Gap Type:** Edge cases and state transitions incomplete

**Required for Compliance:**
- [ ] Document focus management for: inline edits, modal opens, entity creation, field validation
- [ ] Create tab order specification for graph view nodes
- [ ] Test: Escape closes all modals; Shift+Tab from first element exits modal
- [ ] Test: Cmd+K can be triggered from any state; Escape returns to previous state
- [ ] Verify no keyboard shortcuts conflict with system shortcuts (macOS, Windows, accessibility tools)

**Remediation Effort:** MEDIUM (2-3 hours to document edge cases + test)

---

### Focus Indicators — MEDIUM GAP

**Verdict:** ⚠️ **TOKENS DEFINED, CONTRAST UNVERIFIED**

**Findings:**

1. **Focus Ring Styling Documented But Vague**
   - "2px ring with offset" mentioned (line 2898) and `--ring` color token defined
   - But **no visual specification:**
     - Is ring 2px solid? Dashed?
     - Offset value: 2px or something else?
     - Color: `--ring` is set to primary color (line 982) but contrast against background untested
   - **No screenshot or visual reference provided**

2. **Focus Ring Contrast Not Verified**
   - WCAG requires 3:1 contrast between focus indicator and background
   - Primary color (#092C4C) on white background: need to verify ~5:1 ✓ (likely)
   - Primary color on dark background? Card hover state? Unknown
   - **No statement: "Focus rings meet 3:1 contrast in light, dark, and high-contrast modes"**

3. **Focus Visible on All Element Types Not Verified**
   - Focus ring applies to buttons (likely) — but what about:
     - Icon-only buttons in graph toolbar?
     - Graph nodes themselves (are they focusable via Tab)?
     - Timeline items (are they focusable)?
     - Inline edit inputs — does existing input focus ring get replaced with custom ring?
   - **No audit documented**

4. **Focus Order Matching Visual Order (Stated But Untested)**
   - "Focus order matches visual layout (left-to-right, top-to-bottom)" (line 2899)
   - **No testing methodology provided to verify this**
   - Complex layouts (graph + sidebar) — logical order unclear without visual testing

5. **High Contrast Mode Not Addressed**
   - UX spec (lines 3014-3023) mentions support for `prefers-contrast: more`
   - Suggests increasing border visibility and using solid fills
   - **But no statement on whether focus rings become MORE visible in high-contrast mode** (they should, but not documented)

**Gap Type:** Design defined but verification missing

**Required for Compliance:**
- [ ] Create visual spec: focus ring thickness, offset, color, style (solid/dashed)
- [ ] Verify 3:1 contrast for focus ring on all background colors (white, dark, muted, accent)
- [ ] Verify focus ring visible on: buttons, inputs, graph nodes, links, form fields, modals, tabs
- [ ] Test high contrast mode (`prefers-contrast: more`) — focus ring should be more prominent
- [ ] Tab through entire app in browser devtools — verify focus order matches visual layout

**Remediation Effort:** LOW-MEDIUM (1-2 hours to test; may require minor color/offset adjustments)

---

### Touch — OUT OF SCOPE (Desktop-only app, but documented)

**Verdict:** ✓ **APPROPRIATELY SCOPED**

**Findings:**

- ✓ Explicitly states "Desktop-first" (line 2779) and "Not in scope: Mobile phones, tablets, or mobile browsers" (line 2785)
- ✓ Window resizing strategy documented (1024px minimum to 4K)
- ✓ No claims about mobile support or responsive design beyond desktop

**Not an Accessibility Gap:** Touch is not required for WCAG 2.1 AA on a desktop-only application. However, if ever ported to tablet/mobile, 44×44px touch targets will be required.

---

## Understandable — MOSTLY COMPLIANT (75/100 points)

### Language & Clarity — HIGH COMPLIANCE

**Verdict:** ✓ **WELL ADDRESSED, LIMITED TESTING MENTIONED**

**Findings:**

**Strengths:**
- ✓ Emotional design principles emphasize clarity and transparency
- ✓ Plain language required in consent dialogs (line 2671)
- ✓ Anti-patterns identify guilt language to avoid (lines 286-296)
- ✓ Error messaging guidance provided (lines 2710-2730)
- ✓ No jargon without explanation in examples

**Gaps:**

1. **No Reading Level or Clarity Audit**
   - No statement on target reading level (WCAG prefers "clear and simple")
   - No mention of Flesch Reading Ease or similar tool
   - No user testing with diverse literacy levels

2. **Abbreviation Expansion Not Documented**
   - "CRM" used throughout spec but no expansion on first use
   - "KG" (Knowledge Graph) used frequently — expansion on first use? No
   - Graph entity types: "works_at", "has_email" — explanation for users? Not in UX spec

3. **Consistency of Terminology**
   - "Contact" vs "Entity" used interchangeably in spec
   - "Graph" vs "Network" — sometimes both used
   - "Suggestions Inbox" — is this the right term? Users might expect "staging", "to review", "pending"
   - **No terminology style guide documented for UI text**

**Gap Type:** Minor — principles stated but not systematically tested

**Required for Compliance:**
- [ ] Run UI copy through Hemingway Editor or similar (target: grade 8 reading level or lower)
- [ ] Document all abbreviations with expansions (acronym guide)
- [ ] Create UI terminology style guide (decide once: "Entity" or "Contact"? "Graph" or "Network"?)
- [ ] Test error messages with users — are they actionable and clear?

**Remediation Effort:** LOW (1-2 hours for audit; implementation in PR review phase)

---

### Forms & Inputs — MEDIUM GAP

**Verdict:** ⚠️ **PATTERN DOCUMENTED, LABEL ASSOCIATION NOT VERIFIED**

**Findings:**

1. **Click-to-Edit Pattern Well Documented**
   - Interaction flow clearly specified (lines 2424-2449)
   - Visual affordances mentioned: hover highlight, cursor change
   - Undo support with Cmd+Z ✓
   - **But missing:** Form field validation — when? On blur? On character change?

2. **Form Field Labels Not Explicitly Required**
   - UX spec (line 2474): "No asterisks — Mark optional fields instead ('optional' label)"
   - **But no statement:** "All form fields MUST have visible `<label>` elements associated with `<input>`"
   - Placeholder-only inputs (common mistake) not explicitly prohibited
   - **Risk:** Developers may use placeholder as substitute for label

3. **Error Message Clarity Documented**
   - Pattern provided (line 2719-2730): "What happened" + "What user can do" + "Recovery action"
   - Example: "⚠ Couldn't connect to Gmail" with "Try Again" button
   - **But no testing:** Are these messages clear to users? User-tested?
   - No mention of error message persistence (how long do errors display before auto-dismiss?)

4. **Required vs Optional Indication**
   - Most fields optional (system infers, user corrects) ✓
   - "Required fields: Contact name only" (line 2477)
   - **But how is "required" communicated visually?**
     - Not asterisk (document says avoid)
     - Red border? Bold label? "(required)" text? Not specified
     - **Risk:** Users may not know field is required

5. **Validation Timing Documented**
   - On blur: field-level validation (line 2454)
   - On submit: full form validation
   - Real-time: critical fields only
   - **But not documented:** What is "critical"? Name? Email? No guidance

**Gap Type:** Implementation patterns clear; verification and specifics incomplete

**Required for Compliance:**
- [ ] Require all form fields to have visible `<label>` with `for="input-id"` attribute
- [ ] Specify how required fields are indicated (bold label? "(required)" text? Required attribute?)
- [ ] Test error messages for clarity and actionability with 5+ users
- [ ] Define "critical fields" requiring real-time validation
- [ ] Verify that form fields remain keyboard accessible (no autocomplete="off" unless justified)

**Remediation Effort:** LOW (1-2 hours to document specifics + test messages)

---

### Predictability — HIGH COMPLIANCE

**Verdict:** ✓ **WELL DESIGNED**

**Findings:**

- ✓ Navigation consistent (sidebar, Cmd+K, back button) throughout
- ✓ Component behavior patterns documented (inline edit always works the same way)
- ✓ Destructive actions require confirmation (lines 2536-2561)
- ✓ Modal behavior consistent: Esc to close, Tab traps within modal, focus restored after close
- ✓ State transitions documented (lines 1346-1354)

**No gaps identified.** Predictability is well-addressed in the specification.

---

## Robust — CRITICAL GAPS (55/100 points)

### ARIA & Semantics — CRITICAL GAP

**Verdict:** ✗ **PRINCIPLES STATED, VERIFICATION MISSING**

**Findings:**

1. **Semantic HTML Required But Not Verified**
   - UX spec (line 3151-3163) shows examples: `<button>`, `<nav>`, `<main>`
   - **But no statement:** "361 components audited for semantic HTML compliance"
   - No list of semantic requirements:
     - Form fields use `<label>` elements?
     - Navigation uses `<nav>` landmarks?
     - Tables use `<th>`, `<td>` with headers attribute?
   - **Risk:** Existing 361 components may use `<div onclick>` for buttons instead of `<button>`

2. **DialogDescription Missing from Modals**
   - CLAUDE.md explicitly requires: "ALWAYS include `DialogDescription` in modals"
   - **UX spec makes NO mention of DialogDescription**
   - Radix Dialog primitive provides Description — but no statement it's being used
   - **Risk:** Screen reader users won't hear modal purpose/description

3. **Icon-Only Buttons Requirement Unclear**
   - Stated: "Icon-only buttons need aria-label" (lines 677, 1199)
   - **But which components are icon-only?**
     - Graph toolbar buttons (line 1913) — Zoom, Fit, Fullscreen — all have aria-label? Not verified
     - Inline edit buttons — checkmark, cancel — are they icon-only? Unknown
     - Navigation sidebar icons (collapsed state) — all labeled? Not documented
   - **No audit of icon-only buttons in 361 components**

4. **Custom Widgets Not Fully Specified**
   - CommandPalette: Code shows `role="combobox"` (line 2966) ✓
   - But other custom widgets:
     - ContactCard: Is it `role="option"`? `role="button"`? Not specified
     - NetworkGraph nodes: `role="button"` shown (line 2974) ✓
     - Timeline items: Role? State? Not documented
     - GraphNodeCard: Purpose is "hover preview" — but is it `role="tooltip"`? Or just a div?
   - **No specification for each custom component's ARIA role**

5. **Live Region Implementation Sparse**
   - Code example provided (lines 2950-2960)
   - But which status messages use live regions?
     - "Saved" toast — aria-live="polite"? (Should be)
     - Sync status — aria-live="polite"? (Should be)
     - Error messages — aria-live="assertive"? (Should be)
   - **No statement:** "All status messages announced via aria-live"
   - **Risk:** Users may miss critical updates

6. **Form Association Not Required**
   - Inline edits: Are inputs associated with labels? Not mentioned
   - Example form pattern (lines 3151-3163) shows `<label for="...">` ✓
   - But no requirement that CheckboxField, SelectField, etc. use proper associations
   - **Risk:** Screen reader says "input" with no label

7. **Relationship Context Not Communicated**
   - Graph edges represent relationships (knows, works_at, etc.)
   - **But how is relationship type communicated to screen reader users?**
     - Are edge labels present? Not mentioned
     - Does aria-label on edge include relationship type? Not documented
     - Alternative representation for users who can't visualize graph? Not addressed

**Gap Type:** CRITICAL — principles mentioned but implementation not verified; no audit documented

**Required for Compliance:**
- [ ] Audit all 361 components for semantic HTML (button vs div, form elements, landmarks)
- [ ] Add DialogDescription to all Radix Dialog instances (check codebase)
- [ ] Audit all icon-only buttons for aria-label
- [ ] Specify ARIA role for each custom component (ContactCard, NetworkGraph, Timeline, etc.)
- [ ] Add aria-live to all status messages (save, sync, error, success)
- [ ] Add aria-describedby or aria-label to graph edges (relationship type)
- [ ] Create ARIA checklist: which attributes required on which components

**Remediation Effort:** HIGH (4-8 hours to audit 361 components + implement missing ARIA)

---

### Assistive Technology — HIGH GAP

**Verdict:** ⚠️ **FRAMEWORK CHOSEN FOR SUPPORT, TESTING MISSING**

**Findings:**

1. **Framework Foundation Good**
   - Radix UI primitives handle basic accessibility (focus management, ARIA)
   - shadcn/ui built on Radix ✓
   - **But:** No statement "360 of 361 components built on Radix" — some custom?

2. **Screen Reader Testing Not Documented**
   - VoiceOver checklist provided (lines 3063-3069) ✓
   - But **no statement:** "Tested with VoiceOver on macOS" or "NVDA on Windows"
   - No mention of testing frequency (once per component? Once per release?)
   - No mention of screen reader bugs or known issues

3. **Images and Icons Not Addressed**
   - Icons used throughout: Lucide React icons (section "Icons," line 271-294)
   - **But no guidance:** Are icons decorative or informative?
     - Decorative icon (e.g., visual separator): `aria-hidden="true"` ✓
     - Informative icon (e.g., success checkmark without text): needs aria-label ✓
   - **No audit:** How many Lucide icons in the 361 components? How many are properly labeled?

4. **Graph Visualization Accessibility Not Addressed**
   - Graph is highly visual — nodes, edges, clusters, paths
   - **No statement on accessibility:** 
     - Can users navigate graph with keyboard alone? (Yes, mentioned in keyboard section, but not thoroughly)
     - Can screen reader users understand graph structure? (Unknown)
     - Is there a text-based alternative to graph visualization? (Not mentioned)
     - Are node relationships announced? (Not documented)
   - **Risk:** Users with blindness or low vision may be unable to use graph feature

5. **Table Semantics Not Documented**
   - Contact list view uses VirtualizedDataTable (lines 208-209, design-system.md)
   - ContactTable (line 217) displays contacts
   - **But:** No statement on table semantics:
     - `<thead>`, `<tbody>`, `<th>` used?
     - Sort indicators (↑↓) have aria-label?
     - Column headers have scope="col"?
   - **No audit for table accessibility**

6. **Testing with Real Users Not Mentioned**
   - Vitest unit test example provided (lines 3041-3050) using jest-axe
   - **But no statement:** "Tested with blind/low-vision/deaf/motor-impairment users"
   - Automated testing catches ~30% of accessibility issues; user testing finds the rest

7. **Alternative to Visual-First Features**
   - Relationship insight ("You know 3 people at TechCorp") — how discovered?
     - Graph view: visual
     - Timeline: can scroll through events
     - But no mention of alternative for users who can't see graph
   - No text-based "relationships" view mentioned

**Gap Type:** Framework choice correct; but no testing strategy or alternative UI documented

**Required for Compliance:**
- [ ] Test with VoiceOver (macOS) and NVDA (Windows) — document all issues
- [ ] Audit all Lucide icons: decorative (aria-hidden) or informative (aria-label)?
- [ ] Audit ContactTable/VirtualizedDataTable for `<thead>`, `<tbody>`, `<th>`, scope attributes
- [ ] Create text-based alternative to graph visualization (e.g., "Connections" list view)
- [ ] Document graph node navigation with keyboard: Tab order, arrow keys, Enter to select
- [ ] Test with users who have screen readers, low vision, dyslexia (at least 2-3 users per disability)
- [ ] Document all known accessibility issues and workarounds

**Remediation Effort:** HIGH (6-12 hours for testing + implementation of alternatives)

---

## Documentation Completeness — CRITICAL GAPS (30/50 points)

### Testing Strategy — MISSING

**Verdict:** ✗ **APPROACH OUTLINED, NO COMMITMENT OR TIMELINE**

**Findings:**

1. **Automated Testing Mentioned But Not Mandatory**
   - Tools listed (lines 3029-3036): @axe-core/react, eslint-plugin-jsx-a11y, jest-axe, Playwright
   - Vitest integration example provided (lines 3041-3050)
   - **But no statement:** "All components must pass jest-axe before merge" or "esLint accessibility checks enforced in CI"
   - **Risk:** Components shipped without automated test

2. **Manual Testing Checklist Provided (lines 3054-3078) But Not Assigned**
   - Keyboard testing checklist: 6 items ✓
   - Screen reader testing: 6 items ✓
   - Visual testing: 5 items ✓
   - **But:** No assignment (who tests?), no frequency (per PR? Per release?), no sign-off required

3. **Device Testing Matrix Provided (lines 3080-3089) But Not Mandated**
   - macOS, Windows (multiple versions) specified
   - Priorities noted (P0, P1, P2)
   - **But:** No statement "Testing required before launch" or "CI runs on these devices"

4. **No Accessibility Review Process**
   - Code review checklist (REVIEW.md in CLAUDE.md) mentioned but:
   - **No specific accessibility review gate documented** (e.g., "PR requires a11y reviewer approval")
   - No mention of component accessibility sign-off

5. **No External Audit Plan**
   - No statement: "Third-party accessibility audit planned before launch"
   - No mention of VPAT (Voluntary Product Accessibility Template) or certification goal

**Gap Type:** CRITICAL — without testing strategy, compliance cannot be ensured

**Required for Compliance:**
- [ ] Add to CI: Run all axe checks; fail if violations found
- [ ] Add to PR checklist: "Accessibility tested? (keyboard, contrast, focus, screen reader)"
- [ ] Schedule external audit (professional accessibility firm) before launch
- [ ] Create WCAG 2.1 AA compliance statement (current %: TBD, target date: TBD)
- [ ] Assign accessibility testing responsibility (is there a dedicated a11y reviewer?)
- [ ] Document regression testing: how to prevent accessibility breakage on update?

**Remediation Effort:** MEDIUM (2-3 hours to add CI checks + documentation; external audit timeline varies)

---

### Known Limitations — NOT DOCUMENTED

**Verdict:** ✗ **COMPLEX FEATURES NOT ANALYZED**

**Findings:**

1. **Graph Visualization Accessibility Not Assessed**
   - Specification extensively documents graph feature (sections 4 onwards, user journeys)
   - **But NOWHERE states:** "Graph visualization has known accessibility limitations: [list]"
   - Specific concerns:
     - Zoom and pan controls: accessible to keyboard users? (Assumed yes, but not stated)
     - Node clustering: how to navigate large graphs? (Not documented)
     - Relationship paths: how explained to screen reader users? (Not addressed)
     - Touch/mouse-primary interaction: hover previews don't work for keyboard users (not mentioned)

2. **Timeline Visualization Not Analyzed**
   - Timeline component described (lines 1980-2021, UX spec)
   - Upcoming events, recent interactions, career history shown chronologically
   - **But:** No statement on accessibility:
     - Are timeline items keyboard navigable?
     - Can users scroll timeline (temporal navigation) with keyboard?
     - Can screen reader users understand the chronological structure?

3. **High-Density Data Display**
   - "Information density with clarity" is a design principle (Attio-inspired)
   - Contact cards pack Name, Company, Role, Last Interaction, Connection Count into small area
   - **But no statement:** "Tested at 200% zoom to ensure readability and no text truncation"

4. **Color Dependency in Graph**
   - Graph node colors represent entity type (blue=contact, green=company, etc.)
   - Edge colors represent relationship strength
   - **But no alternative for colorblind users:** Can node types be distinguished without color? (Not documented)

**Gap Type:** CRITICAL — accessibility barriers likely exist but not acknowledged

**Required for Compliance:**
- [ ] Analyze graph visualization: identify accessibility barriers, document workarounds or alternatives
- [ ] Analyze timeline: keyboard navigation, screen reader compatibility
- [ ] Test high-density contact cards at 200% zoom and with screen reader
- [ ] Add colorblind-friendly alternative: icon badges on nodes, legend for edge types
- [ ] Document known limitations: "Graph visualization limited to mouse/keyboard with keyboard-nav support; screen reader support limited (users cannot perceive visual clustering); consider text-based relationships view for alternative access"

**Remediation Effort:** HIGH (4-6 hours for testing + 2-4 hours for alternative UI or documented workarounds)

---

### Remediation Plan — NOT DOCUMENTED

**Verdict:** ✗ **NO TRIAGE OR TIMELINE**

**Findings:**

1. **No Priority System**
   - Which accessibility barriers block launch? (P0)
   - Which should be fixed before 1.0? (P1)
   - Which are nice-to-have? (P2)
   - **Not specified**

2. **No Escalation Process**
   - If component fails accessibility test: who gets notified? Who fixes it?
   - If external audit finds issues: what's the process?
   - **Not documented**

3. **No Timeline**
   - Specification says "targets WCAG 2.1 AA" but no date
   - No statement: "Launch blocked until WCAG 2.1 AA compliance verified" or "AA compliance planned for v1.1"

**Gap Type:** CRITICAL — without priority/timeline, accessibility work can be indefinitely deferred

**Required for Compliance:**
- [ ] Create priority matrix:
  - P0 (Launch blocker): Color contrast, keyboard nav, focus management
  - P1 (v1.0 required): ARIA labels, semantic HTML, screen reader testing
  - P2 (v1.1 or later): Graph alternative UI, advanced a11y testing
- [ ] Define escalation: "All a11y issues in PRs → labeled, tracked in GitHub, reviewed by [owner]"
- [ ] Set timeline: "WCAG 2.1 AA compliance verification by [date]. External audit required before launch."
- [ ] Assign owner: Who is responsible for a11y on this project?

**Remediation Effort:** LOW (1-2 hours to define; requires project prioritization)

---

### Compliance Statement — INCOMPLETE

**Verdict:** ⚠️ **GOAL CLEAR, EVIDENCE MISSING**

**Findings:**

1. **Target Clear**
   - "PersonalFlow targets WCAG 2.1 Level AA" (line 2862) ✓
   - "Why AA not AAA" well explained (lines 2872-2876) ✓

2. **Current Status Not Documented**
   - No statement: "Current compliance: [X%] of WCAG 2.1 AA criteria met"
   - No statement: "Components audited: 0 of 361"
   - No evidence that any component has been tested

3. **Next Steps Unclear**
   - No statement: "Audit timeline: [date]"
   - No statement: "When compliance will be achieved: [date]"

**Gap Type:** Medium — documentation incomplete, but goal is clear

**Required for Compliance:**
- [ ] Add to README or accessibility page: "PersonalFlow WCAG 2.1 AA Compliance Status: [X%]. Target launch: [date]. Last audit: [date]."
- [ ] Publish roadmap: "Accessibility improvements planned for v1.0 / v1.1 / beyond"

**Remediation Effort:** LOW (1 hour to write + keep updated)

---

## Critical Gaps & Compliance Risk Summary

### Blockers to AA Compliance (Must Fix Before Launch)

| Gap | Risk | Effort | Timeline |
|-----|------|--------|----------|
| **Color contrast unverified** | External audit will fail on specific color combos | 1-2h test | IMMEDIATE |
| **Semantic HTML audit incomplete** | 361 components may not be compliant; custom widgets lack proper roles | 6-8h | IMMEDIATE |
| **DialogDescription missing from modals** | Screen reader users won't hear modal purpose | 2-4h | IMMEDIATE |
| **Icon-only button audit missing** | Unlabeled buttons inaccessible to screen reader users | 2-3h | IMMEDIATE |
| **Graph visualization accessibility unassessed** | Possible complete inaccessibility for screen reader users; no documented alternative | 6-10h | IMMEDIATE |
| **No automated accessibility testing in CI** | Regressions not caught; compliance drifts over time | 2-3h | IMMEDIATE |
| **No external audit planned** | Cannot verify compliance; legal/compliance risk | 2-4w | Before Launch |

### High-Priority Issues (Fix Before v1.0)

| Gap | Risk | Effort |
|-----|------|--------|
| Form label association not verified | Inputs inaccessible to screen readers | 2-3h audit + fixes |
| Live regions not comprehensive | Status updates may be missed | 2-3h to audit all messages |
| Focus ring contrast unverified | Focus may not be visible on all backgrounds | 1-2h test + color adjustments |
| Screen reader testing not planned | Real-world screen reader users unable to use app | 4-8h testing |
| Timeline accessibility not assessed | Timeline feature may be unusable for keyboard/screen reader users | 3-4h audit |
| Keyboard navigation edge cases incomplete | Focus management in complex workflows may break | 2-3h to document + test |

### Medium-Priority Issues (Fix Before v1.1)

| Gap | Risk | Effort |
|-----|------|--------|
| Serif font accessibility unvalidated | Display fonts may impede users with dyslexia | 2-4h user testing or font swap |
| Reduced motion behavior incomplete | Animations may persist despite prefers-reduced-motion | 2-3h to audit all animations |
| High-contrast mode support unverified | Users with contrast sensitivity may have difficulty | 1-2h testing + CSS adjustments |
| Alternative to graph visualization not provided | Users unable to visualize relationships | 4-6h to implement text-based alternative |

---

## Recommendations

### Immediate Actions (This Week)

1. **Run contrast checker** on all color combinations in design system
   - Tool: WebAIM (webAIM.org/resources/contrastchecker), Stark (in Figma), or axe DevTools
   - Document: Minimum contrast ratio for each pair (target 7:1 text, 4.5:1 UI)
   - Budget: 1-2 hours

2. **Audit 361 components for semantic HTML and ARIA**
   - Focus: Are buttons `<button>` or `<div>`? Do forms use `<label>`? Do dialogs have DialogDescription?
   - Tool: eslint-plugin-jsx-a11y (already mentioned) or manual code review
   - Budget: 4-6 hours (or delegate to team)

3. **Add accessibility testing to CI**
   - Integrate jest-axe + run on all test suites
   - Add eslint a11y checks to pull request checklist
   - Budget: 2-3 hours

4. **Schedule external accessibility audit**
   - Hire professional a11y firm (e.g., Level Access, Deque, WebAIM)
   - Budget: $3K-$8K + 2-3 weeks timeline

### Before v1.0 Launch

1. **Fix blocker issues** identified above (semantic HTML, ARIA, contrast, graph accessibility)
2. **Test with screen reader users** (VoiceOver, NVDA) — at least 5+ users
3. **Create and test alternative UI** for graph visualization (text-based relationships view)
4. **Document all compliance** in README, publish WCAG 2.1 AA statement

### Future Enhancements (v1.1+)

1. Support `prefers-contrast: more` for high-contrast mode users
2. Validate decorative serif fonts with dyslexia community; consider system font fallback
3. Implement transcript/alt text for demo videos (if created)
4. Regular accessibility audits (quarterly or after major releases)

---

## Summary for External Review

**If this specification is audited by an external accessibility consultant before launch, they will identify:**

1. ✗ **Color contrast unverified** — No evidence that 4.5:1/3:1 requirements met
2. ✗ **No semantic HTML audit** — 361 components not verified for compliance
3. ✗ **Missing ARIA attributes** — DialogDescription, live regions, custom widget roles incomplete
4. ✗ **Graph visualization inaccessible** — Screen reader support unverified; no text-based alternative
5. ✗ **No testing strategy** — Automated tests not enforced; manual testing checklist exists but not assigned

**Recommendation:** Prioritize blockers (1-3 weeks of focused work on the 7 blocker items above) before launch. External audit will flag non-compliance if these gaps remain.

---

## Compliance Sign-Off Template

```markdown
## PersonalFlow WCAG 2.1 AA Compliance Statement

**Current Status:** [Pre-Audit / X% Compliant / Audit Scheduled / Compliant]

**Last Updated:** [Date]

**Audit Status:**
- [ ] Automated testing (jest-axe, eslint-a11y): Enabled in CI
- [ ] Manual testing (keyboard, screen reader, contrast): Completed
- [ ] External accessibility audit: Completed
- [ ] Known issues documented: Yes/No

**Known Limitations:**
- Graph visualization: [Description of limitation + workaround]
- [Other feature]: [Description + workaround]

**Roadmap:**
- v1.0: [X criteria met]
- v1.1: [Y improvements planned]
- v2.0: [Z enhancements planned]

**Contact:** [Accessibility owner contact info]
```

---

## Appendices

### Deferred (Out of Scope for WCAG 2.1 AA)

- **Mobile/tablet responsive design** — explicitly excluded (desktop-only)
- **WCAG 2.1 AAA compliance** — target is AA, not AAA
- **Multi-language accessibility** — English only (future consideration)

### Referenced Documents

- WCAG 2.1: https://www.w3.org/WAI/WCAG21/quickref/
- WebAIM Contrast Checker: https://webaim.org/resources/contrastchecker/
- ARIA Authoring Practices Guide: https://www.w3.org/WAI/ARIA/apg/
- CLAUDE.md: `/Users/olivier/.claude-squad/worktrees/olivier/ux_18cb9b1d64a7d860/CLAUDE.md`
