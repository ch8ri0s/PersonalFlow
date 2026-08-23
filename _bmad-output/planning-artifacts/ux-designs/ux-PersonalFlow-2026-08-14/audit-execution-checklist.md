# Audit Execution Checklist — Tasks #9-16

**Phase:** 2 (Accessibility)  
**Timeline:** 2-3 weeks  
**Your role:** Follow this checklist day-by-day  
**Status:** ⏳ Ready to execute

---

## Tool Failure Fallback Plan

**If a tool crashes or times out, follow this:**

| Tool | Failure Mode | Fallback | Notes |
|------|---|---|---|
| **Lighthouse** | Times out (>60 sec) on a page | Skip Lighthouse, use axe only; note in results "Lighthouse timeout" | axe catches most WCAG violations anyway |
| **Lighthouse** | DevTools tab missing | Refresh Chrome; if still missing, reinstall Chrome or use Edge | Don't spend >15 min troubleshooting |
| **axe DevTools** | Extension crashes during scan | Hard refresh (Cmd+Shift+R), re-run scan | If crashes again, skip page and note "axe unstable" |
| **axe DevTools** | Reports 0 violations but page has obvious errors | axe may be overfit to your app's state. Proceed to manual testing (Day 6) | Use manual + VoiceOver as confirmation |
| **WAVE** | Extension doesn't install | Skip WAVE, use Lighthouse + axe (WAVE is optional anyway) | No single tool is required; two tools suffice |
| **VoiceOver** | Mac crashes or VoiceOver won't enable | Restart Mac, re-enable (Cmd+F5) | Test on the pages that matter most if time is short |
| **App crash** | PersonalFlow crashes during testing | Restart app, clear browser cache, re-run scan on that page | Note crash in "Blockers" section of task results |

**Decision rule:** Don't let one tool failure block the audit. Document the failure and move to fallback. If >2 tools fail on a page, mark that page "INCOMPLETE" and escalate to Day 21 synthesis.

---

## Week 1: Component Audit (Task #10)

### Day 1: Setup (1 hour)

- [ ] **Install axe DevTools**
  - Go to: https://chrome.google.com/webstore/detail/axe-devtools-web-accessibility-testing/lhdoppojpmngadmnkpklempisson
  - Install to Chrome
  - Verify: DevTools → Lighthouse tab exists

- [ ] **Install WAVE extension (optional)**
  - Go to: https://chrome.google.com/webstore/detail/wave-evaluation-tool/jbbplnpobllcpibcl-ppbcberibnbipmn
  - Install to Chrome

- [ ] **Start PersonalFlow locally**
  - Run: `npm run dev` (or your dev server command)
  - Verify: App loads at http://localhost:PORT

- [ ] **Create audit results file**
  - File: `_bmad-output/planning-artifacts/ux-designs/ux-PersonalFlow-2026-08-14/component-audit-results.md`
  - Copy template from `component-audit-setup.md`

---

### Day 2: Lighthouse Scan — Page 1 (1.5 hours)

**Page:** Contacts List (`/contacts`)

**TIME LOG:**
- [ ] Start time: ______
- [ ] End time: ______
- [ ] Actual hours: ______

**LIGHT MODE:**

- [ ] Open page in Chrome at `http://localhost:XXXX/contacts`
- [ ] Verify Settings → Appearance is set to **Light**
- [ ] Open DevTools (F12)
- [ ] Go to Lighthouse tab
- [ ] Click "Analyze page load" (Accessibility only)
  - Wait 30 seconds for scan
- [ ] Screenshot report (scroll to capture all violations)
- [ ] Record in `component-audit-results.md`:
  - [ ] Lighthouse score: ____ / 100
  - [ ] Total violations: ____
  - [ ] Top 3 violations (copy exact text from report)
  - [ ] Screenshot filename: `lighthouse-contacts-light-001.png`

**DARK MODE:**

- [ ] Toggle Settings → Appearance to **Dark**
- [ ] Hard refresh page (Cmd+Shift+R)
- [ ] Re-run Lighthouse scan (same steps as above)
- [ ] Record:
  - [ ] Dark mode score: ____ / 100
  - [ ] Violations unique to dark mode: ____
  - [ ] Screenshot filename: `lighthouse-contacts-dark-001.png`

**CONTRAST COMPARISON:**
- [ ] Compare light vs. dark scores
- [ ] If dark score is >10 points lower, note contrast issue in results table
- [ ] If both modes pass, mark both as ✅

---

### Day 3: Lighthouse — Pages 2-3 (2 hours)

**Pages:** Contact Detail + Graph View

**TIME LOG:**
- [ ] Start time: ______
- [ ] End time: ______
- [ ] Actual hours: ______

**Contact Detail** (`/contacts/1` or any real ID)

- [ ] Load page
- [ ] **Light mode:** Run Lighthouse, record score + violations, screenshot: `lighthouse-detail-light-001.png`
- [ ] **Dark mode:** Toggle, hard refresh, re-run Lighthouse, record score + violations, screenshot: `lighthouse-detail-dark-001.png`
- [ ] Note in results: Is form navigable? Are labels visible?

**Graph View** (`/graph`)

- [ ] Load page
- [ ] **Light mode:** Run Lighthouse, record score + violations, screenshot: `lighthouse-graph-light-001.png`
- [ ] **Dark mode:** Toggle, hard refresh, re-run Lighthouse, record score + violations, screenshot: `lighthouse-graph-dark-001.png`
- [ ] Note: Graph may time out (complex canvas). If timeout, proceed to axe + manual.

---

### Day 4: Lighthouse — Pages 4-6 (2.5 hours)

**Pages:** Settings + Suggestions Inbox + Command Palette

**TIME LOG:**
- [ ] Start time: ______
- [ ] End time: ______
- [ ] Actual hours: ______

**Settings** (`/settings`)

- [ ] Load page
- [ ] **Light mode:** Run Lighthouse, record score + violations, screenshot: `lighthouse-settings-light-001.png`
- [ ] **Dark mode:** Toggle, hard refresh, re-run Lighthouse, record score + violations, screenshot: `lighthouse-settings-dark-001.png`
- [ ] Note: Toggle switches and radio buttons often missing labels

**Suggestions Inbox** (try `/suggestions`)

- [ ] If 404: Note "Feature not yet implemented" in results, skip to Command Palette
- [ ] If exists:
  - [ ] **Light mode:** Run Lighthouse, screenshot: `lighthouse-suggestions-light-001.png`
  - [ ] **Dark mode:** Run Lighthouse, screenshot: `lighthouse-suggestions-dark-001.png`

**Command Palette** (Cmd+K anywhere)

- [ ] Go to any page (e.g., `/contacts`)
- [ ] Trigger Command Palette (Cmd+K)
  - Wait for palette to fully render
- [ ] **Light mode:** Open DevTools, run Lighthouse while palette is visible, screenshot: `lighthouse-palette-light-001.png`
- [ ] Close palette (Esc)
- [ ] Toggle dark mode
- [ ] Re-trigger Cmd+K
- [ ] **Dark mode:** Run Lighthouse, screenshot: `lighthouse-palette-dark-001.png`

---

### Day 5: axe DevTools Scans (3 hours)

**For each of the 6 pages, run axe scan in BOTH modes and document:**

**TIME LOG:**
- [ ] Start time: ______
- [ ] End time: ______
- [ ] Actual hours: ______

**SCAN TEMPLATE (repeat for each page × 2 modes):**

**Page: [Name]** — Light Mode

- [ ] Open page
- [ ] Verify Appearance: Light
- [ ] Open DevTools (F12) → axe DevTools tab
- [ ] Click "Scan ALL of my page"
- [ ] Wait for scan complete (~15 sec)
- [ ] Document:
  - [ ] Violations (red) count: ____
  - [ ] Best Practices (yellow) count: ____
  - [ ] Needs Review (blue) count: ____
  - [ ] Top 3 violations (copy exact text):
    1. ____
    2. ____
    3. ____
  - [ ] For each violation, note:
    - [ ] Component name (e.g., "Button.close")
    - [ ] Severity via decision tree (CRITICAL/HIGH/MEDIUM/LOW) — see task-9
    - [ ] Estimated fix time (0.5/1/1.5/2+ hrs)
  - [ ] Screenshot: `axe-[page]-light-001.png`

**Page: [Name]** — Dark Mode

- [ ] Toggle Appearance: Dark
- [ ] Hard refresh (Cmd+Shift+R)
- [ ] Repeat axe scan (same doc as above)
- [ ] Screenshot: `axe-[page]-dark-001.png`
- [ ] Compare light vs. dark violations
  - [ ] Are contrast issues in dark only? Mark in results table.

**Pages to scan:**
1. Contacts List
2. Contact Detail
3. Graph View
4. Settings
5. Suggestions (if exists)
6. Command Palette

---

### Day 6: Manual Spot-Checks + Component Inventory (3 hours)

**TIME LOG:**
- [ ] Start time: ______
- [ ] End time: ______
- [ ] Actual hours: ______

#### Component Inventory Creation

**Goal:** Catalog all interactive components to ensure audit coverage.

- [ ] Open `src/renderer/components/` directory
- [ ] List all **exported components** (not internal helpers):
  - [ ] Buttons (Button, IconButton, ButtonGroup)
  - [ ] Forms (Input, Textarea, Select, Checkbox, RadioGroup, Toggle)
  - [ ] Modals (Modal, Dialog, Popover)
  - [ ] Navigation (Tabs, Sidebar, Breadcrumb)
  - [ ] Data display (Table, DataGrid, List, Card)
  - [ ] Others you find
- [ ] Create file: `component-audit-results.md` → **Appendix: Component Inventory**
- [ ] For each component:
  - [ ] Component name
  - [ ] File path (e.g., `src/renderer/components/Button.tsx`)
  - [ ] Tested in Task #10? (Light/Dark/Both/Not Tested)
  - [ ] High-risk? (Yes/No) — modals, forms, graph nodes = high risk

**Example:**

```markdown
## Appendix: Component Inventory

| Component | File Path | Task #10 Coverage | High-Risk | Notes |
|-----------|-----------|---|---|---|
| Button | src/renderer/components/ui/Button.tsx | Light+Dark | No | Primary action |
| IconButton | src/renderer/components/ui/IconButton.tsx | Light+Dark | Yes | No aria-label? |
| Modal | src/renderer/components/Modal.tsx | Light+Dark | Yes | Missing DialogDescription? |
| ContactsTable | src/renderer/components/ContactsTable.tsx | Light+Dark | Yes | Dense table, accessibility risk |
```

#### Icon-Only Buttons Check

**For EVERY icon-only button found in inventory:**

- [ ] Open component file (e.g., `IconButton.tsx`)
- [ ] Search for `aria-label` in the code
- [ ] If missing: Record button type, page where used, severity = CRITICAL
- [ ] If present: Mark ✅ in inventory

**Examples to check:**
- [ ] Close button (modals)
- [ ] Settings/gear icon
- [ ] Delete/trash icon
- [ ] Add/plus icon
- [ ] Search icon
- [ ] Any others in inventory

#### Modal DialogDescription Check

**For EVERY modal component:**

- [ ] Open modal component (e.g., `Modal.tsx`, `Dialog.tsx`)
- [ ] Search for `DialogDescription` or `useId()` for description
- [ ] If missing: Record modal type, severity = HIGH
- [ ] If present: Mark ✅

**Check in app at runtime too:**
- [ ] Open Settings modal
- [ ] Open Delete confirmation
- [ ] Open any other modal
- [ ] Right-click modal → Inspect → Search for `DialogDescription`

#### Form Labels Check

**For form components:**

- [ ] Open form file (e.g., `ContactForm.tsx`)
- [ ] Search for `<label htmlFor=` pattern
- [ ] Compare input `id` with label `htmlFor` — must match
- [ ] If unassociated: Record field name, file path, severity = HIGH

#### Focus Ring Visibility

**For each of 6 pages (light + dark):**

- [ ] Tab through page (press Tab 10+ times)
- [ ] Watch for focus indicator (blue/purple ring)
- [ ] If invisible or very faint:
  - [ ] Record component name
  - [ ] Record mode (light/dark)
  - [ ] Severity = HIGH
  - [ ] Screenshot: `manual-[page]-[mode]-focus-ring-001.png`

---

### Day 7: Finalize Task #10 (2 hours)

**TIME LOG:**
- [ ] Start time: ______
- [ ] End time: ______
- [ ] Actual hours: ______

- [ ] Review all findings from Days 1-6
- [ ] Sort findings by severity using decision tree (task-9-audit-framework.md):
  - [ ] CRITICAL (blocks shipping, users can't use core flows)
  - [ ] HIGH (WCAG violation, must fix)
  - [ ] MEDIUM (WCAG violation, edge case)
  - [ ] LOW (best practice, nice-to-have)
  
- [ ] Create summary table at top of `component-audit-results.md`:

```markdown
## Summary

| Severity | Count | Est. Total Fix Time | Blockers |
|----------|-------|---|---|
| CRITICAL | —— | —— hrs | ☐ None ☐ Yes (describe) |
| HIGH | —— | —— hrs | |
| MEDIUM | —— | —— hrs | |
| LOW | —— | —— hrs | |
| **TOTAL** | **——** | **—— hrs** | |
```

- [ ] Remediation Priority Order (for Phase 2):
  - [ ] List CRITICAL issues first (must fix to ship)
  - [ ] Then HIGH issues (WCAG compliance)
  - [ ] MEDIUM/LOW in backlog
  
- [ ] Task #10 Completion Checklist:
  - [ ] All 6 pages scanned (Lighthouse + axe, light + dark)
  - [ ] Manual spot-checks completed (icons, modals, forms, focus)
  - [ ] Component inventory created
  - [ ] All findings recorded with file paths and severity
  - [ ] Screenshots organized and named (naming scheme: task-9)
  - [ ] Time logged for each day
  - [ ] Blockers documented (tool failures, skipped pages)

**TOTAL TASK #10 TIME:** Days 2-7 actual hours logged = _____ hrs (Planned: 6-8 hrs)

- [ ] **Mark Task #10 ✅ COMPLETE**

---

### Week 1 Summary

**What you completed:**
- ✅ Scanned 6 key pages with Lighthouse (light + dark)
- ✅ Scanned 6 key pages with axe DevTools (light + dark)
- ✅ Manual verification of icons, modals, forms, focus
- ✅ Component inventory created
- ✅ ~____ issues found (____% CRITICAL, ____% HIGH, ____% MEDIUM, ____% LOW)
- ✅ Estimated remediation: ____ hours

**Blockers encountered:**
- ☐ Tool failures (list): ________________
- ☐ Pages not accessible: ________________
- ☐ App instability: ________________
- ☐ None

**What's ready for Task #11 (next week):**
- `component-audit-results.md` completed
- Component inventory for targeted testing
- Remediation priority list for developers

---

## Week 2: Keyboard Navigation (Task #11)

### Day 8-10: Keyboard Testing (2 hours/day)

**For each of 6 key pages:**

- [ ] Open page in browser
- [ ] **Tab Navigation Test:**
  - [ ] Start at top of page
  - [ ] Press Tab repeatedly
  - [ ] Does focus move left→right, top→bottom? (logical order)
  - [ ] Does focus ever get trapped? (can't escape an element)
  - [ ] Record any out-of-order focus
  
- [ ] **Focus Ring Visibility Test:**
  - [ ] Tab through page again
  - [ ] Is focus ring visible on EVERY interactive element?
  - [ ] Is it at least 2-3px thick? (visible)
  - [ ] Record invisible focus rings

- [ ] **Keyboard Shortcuts Test:**
  - [ ] Try Cmd+K (command palette) — does it open?
  - [ ] Try Escape to close modals — does it work?
  - [ ] Try Arrow keys in graph view — do they navigate?
  - [ ] Try Enter on buttons/links — do they activate?
  - [ ] Record any shortcuts that don't work

**Document findings in `keyboard-audit.md`:**
- [ ] Tab order issues: ____
- [ ] Invisible focus rings: ____
- [ ] Broken keyboard shortcuts: ____
- [ ] Trapped focus: ____

---

### Day 11: Finalize Task #11 (1 hour)

- [ ] Review keyboard findings
- [ ] Categorize by severity
- [ ] Create summary in `keyboard-audit.md`
- [ ] **Mark Task #11 COMPLETE**

---

## Week 2-3: Screen Reader Testing (Task #12)

### Day 12-14: VoiceOver Testing (macOS) (3 hours total)

**Enable VoiceOver:**
- [ ] System Preferences → Accessibility → VoiceOver → Enable
- [ ] Or: Cmd+F5 to toggle

**Basic VoiceOver Controls:**
- [ ] VO key = Control+Option
- [ ] VO + Arrow keys = move through page
- [ ] VO + Space = activate element
- [ ] VO + U = open rotor (headings, links, forms list)

**Test Sequence:**

- [ ] Open `/contacts` page
- [ ] Enable VoiceOver (Cmd+F5)
- [ ] Open rotor (VO+U)
  - [ ] Does "Headings" list show h1, h2, h3, etc.? (correct hierarchy?)
  - [ ] Does "Links" list show all links? (descriptive text?)
  - [ ] Does "Form Controls" list show all inputs? (associated with labels?)
- [ ] Tab through page
  - [ ] Does each field announce: label + field type + value?
  - [ ] Are error states announced? ("This field is required")
- [ ] Document findings:
  - [ ] Heading hierarchy: ____ (e.g., "correct" or "skips h2")
  - [ ] Missing link descriptions: ____ (which links?)
  - [ ] Missing form labels: ____ (which fields?)
  - [ ] Unannounced error states: ____ (which forms?)

**Repeat for Graph view, Detail form, Settings**

- [ ] Graph View: Is the graph navigable? Can you understand structure?
- [ ] Detail Form: Can you fill it in with keyboard + screen reader only?
- [ ] Settings: Can you access all settings with screen reader?

---

### Day 15: Optional NVDA Testing (Windows users)

If you have Windows or VM:
- [ ] Download NVDA: https://www.nvaccess.org/
- [ ] Follow same test sequence as VoiceOver
- [ ] Compare results (should be similar)

---

### Day 16: Finalize Task #12 (1 hour)

- [ ] Review screen reader findings
- [ ] Compare VoiceOver vs. manual testing results
- [ ] Categorize issues
- [ ] Create summary in `screen-reader-audit.md`
- [ ] **Mark Task #12 COMPLETE**

---

## Week 3: Dialog & Icon Audit (Tasks #13-14)

### Day 17: DialogDescription Audit (Task #13) (1 hour)

**For every modal in the app:**

- [ ] Open modal (e.g., settings, delete confirmation, etc.)
- [ ] Right-click on modal background → Inspect
- [ ] Search HTML for `DialogDescription` or similar
- [ ] Expected pattern:
  ```jsx
  <Dialog>
    <DialogContent>
      <DialogDescription>…</DialogDescription>
      {/* Modal content */}
    </DialogContent>
  </Dialog>
  ```
- [ ] If missing: Record modal name + severity = HIGH
- [ ] If present: Record "✓ Has DialogDescription"

**Create `dialog-verification.md` with table:**

| Modal Name | Has DialogDescription? | Screenshot |
|-----------|------------------------|------------|
| Settings | ❌ NO | [link] |
| Delete Contact | ✅ YES | [link] |

**Mark Task #13 COMPLETE**

---

### Day 18: Icon-Only Button Audit (Task #14) (1 hour)

**Find all icon-only buttons:**

- [ ] Close button (modals, panels)
- [ ] Settings/gear icon
- [ ] Delete/trash icon
- [ ] Add/plus icon
- [ ] Search/magnifying glass
- [ ] Back arrow
- [ ] Any others

**For each button:**
- [ ] Right-click → Inspect
- [ ] Look for `aria-label="[Label]"` attribute
- [ ] If missing: Record button type, page, severity = CRITICAL
- [ ] If present: Record "✓ Labeled"

**Create `icon-button-audit.md` with table:**

| Button Type | Page | aria-label? | Screenshot |
|------------|------|-------------|------------|
| Close (modal) | Settings | ❌ NO | [link] |
| Delete | Contacts | ✅ YES | [link] |

**Mark Task #14 COMPLETE**

---

## Week 3: Graph & CI (Tasks #15-16)

### Day 19: Graph Accessibility (Task #15) (1.5 hours)

- [ ] Open Graph view (`/graph`)
- [ ] Enable VoiceOver (Cmd+F5)
- [ ] Try to navigate using:
  - [ ] Tab key (does focus move to nodes?)
  - [ ] Arrow keys (do nodes move?)
  - [ ] Screen reader announces nodes? (e.g., "Contact: John Smith")
- [ ] Questions to answer:
  - [ ] Is graph navigable via keyboard? (yes/no)
  - [ ] Does screen reader announce nodes? (yes/no)
  - [ ] Is there a text alternative? (table, list, etc.)
  - [ ] Can you understand the connections? (yes/no/unclear)

**Create `graph-accessibility.md`:**

```markdown
# Graph Visualization Accessibility Assessment

## Findings

- Keyboard navigable? ❌ NO
- Screen reader support? ❌ NO
- Text alternative? ❌ NO
- Connections understandable? ⚠️ PARTIALLY

## Issues

1. **CRITICAL:** Graph nodes not focusable (no tabindex)
2. **CRITICAL:** No ARIA labels on nodes
3. **HIGH:** No text alternative (list view, table)

## Recommendations

- Add tabindex="0" to nodes
- Add aria-label="Contact: John Smith" per node
- Add "View as List" alternative
```

**Mark Task #15 COMPLETE**

---

### Day 20: CI/CD Setup (Task #16) (3 hours)

- [ ] Check if PersonalFlow has test suite:
  - [ ] Look in `tests/` directory
  - [ ] Check `package.json` for test framework (jest? vitest? playwright?)

- [ ] Install accessibility testing library:
  - [ ] Option A (Unit tests): `npm install --save-dev jest-axe`
  - [ ] Option B (E2E tests): `npm install --save-dev axe-playwright`

- [ ] Create 1-2 sample tests:

**Sample Jest-axe test:**
```javascript
// tests/accessibility/Button.test.ts
import { render, screen } from '@testing-library/react'
import { axe } from 'jest-axe'
import { Button } from '@/components/Button'

test('Button has no accessibility violations', async () => {
  const { container } = render(<Button>Click me</Button>)
  const results = await axe(container)
  expect(results).toHaveNoViolations()
})
```

**Sample Playwright + axe test:**
```javascript
// tests/e2e/accessibility.spec.ts
import { test, expect } from '@playwright/test'
import { injectAxe, checkA11y } from 'axe-playwright'

test('Contacts page has no a11y violations', async ({ page }) => {
  await page.goto('/contacts')
  await injectAxe(page)
  await checkA11y(page, null, {
    detailedReport: true,
    detailedReportOptions: { html: true }
  })
})
```

- [ ] Add to CI pipeline (GitHub Actions):
  - [ ] Create `.github/workflows/a11y.yml`
  - [ ] Run tests on every PR
  - [ ] Fail if violations found

- [ ] Create `ci-a11y-setup.md`:
  - [ ] Tool chosen + why
  - [ ] Test code (sample above)
  - [ ] CI configuration added
  - [ ] Next: expand to all pages

**Mark Task #16 COMPLETE**

---

## Week 3: Synthesis & Wrap-up

### Day 21: Synthesis & Prioritization (3 hours)

- [ ] Read all 7 audit documents:
  - [ ] `component-audit-results.md`
  - [ ] `keyboard-audit.md`
  - [ ] `screen-reader-audit.md`
  - [ ] `dialog-verification.md`
  - [ ] `icon-button-audit.md`
  - [ ] `graph-accessibility.md`
  - [ ] `ci-a11y-setup.md`

- [ ] Aggregate all findings:
  - [ ] Total CRITICAL issues: ____
  - [ ] Total HIGH issues: ____
  - [ ] Total MEDIUM issues: ____
  - [ ] Total LOW issues: ____

- [ ] Create master `accessibility-audit-summary.md`:
  - [ ] Executive summary (1 paragraph)
  - [ ] Severity breakdown (table)
  - [ ] Top 10 issues (short description, severity, estimated fix time)
  - [ ] Estimated total remediation effort: ____

- [ ] **Mark Tasks #9-16 COMPLETE**

---

## Success Criteria Checklist

**Phase 1 (Component Audit)**
- [ ] All 6 key pages scanned with Lighthouse
- [ ] All 6 pages scanned with axe DevTools
- [ ] Manual checks (icons, modals, forms, focus) completed
- [ ] `component-audit-results.md` finalized

**Phase 2 (Keyboard)**
- [ ] Tab order tested on all pages
- [ ] Focus visibility assessed
- [ ] Keyboard shortcuts verified
- [ ] `keyboard-audit.md` finalized

**Phase 3 (Screen Reader)**
- [ ] VoiceOver testing completed (macOS)
- [ ] Heading hierarchy verified
- [ ] Form labels tested
- [ ] `screen-reader-audit.md` finalized

**Phase 4 (Dialogs & Icons)**
- [ ] All modals checked for DialogDescription
- [ ] All icon buttons checked for aria-label
- [ ] `dialog-verification.md` + `icon-button-audit.md` finalized

**Phase 5 (Graph & CI)**
- [ ] Graph accessibility assessed
- [ ] CI tests added to pipeline
- [ ] `graph-accessibility.md` + `ci-a11y-setup.md` finalized

**Phase 6 (Synthesis)**
- [ ] All 7 documents reviewed
- [ ] Issues aggregated & prioritized
- [ ] Master summary created
- [ ] Estimated remediation effort calculated

---

## Notes & Guardrails

**Screenshots:**
- Store all screenshots in: `_bmad-output/planning-artifacts/ux-designs/ux-PersonalFlow-2026-08-14/audit-screenshots/`
- Use naming scheme from `component-audit-setup.md`: `[tool]-[page]-[mode]-[type]-[#].png`
- Link screenshots in results table with relative path

**Time Management:**
- Track actual hours per day (not estimates)
- If a day overruns by >1 hour, note the blocker
- Don't sacrifice quality for speed — better late + accurate than on-time + incomplete
- If falling behind by >4 hours by Day 5, escalate to Day 21 synthesis

**Tool Failures:**
- Use fallback plan (see "Tool Failure Fallback Plan" at top of checklist)
- Don't spend >15 min troubleshooting one tool
- If >2 tools fail on a page, mark page "INCOMPLETE" and continue

**Dark Mode Testing:**
- Every page scanned in BOTH light AND dark modes
- If Lighthouse scores differ >10 points, record contrast issue
- If violations differ, note which mode in results table

**Source-of-Truth:**
- Every issue must link to file path + line number (if possible)
- Component names must match `src/renderer/components/` inventory
- Screenshots are evidence, not replacements for code locations

**Conflicts:**
- If tools disagree (e.g., Lighthouse ✓ vs. axe ✗), record both
- Use severity decision tree to break ties
- VoiceOver behavior is ground truth over tool violations

**When Stuck:**
- Re-read `component-audit-setup.md` (detailed step-by-step)
- Refer to `task-9-audit-framework.md` (severity decision tree, conflict resolution)
- Check "Tool Failure Fallback Plan" above
- If all else fails, skip to next page and note blocker

---

## Ready?

**Start with Day 1:** Install axe DevTools, create `component-audit-results.md`, open PersonalFlow.

Let me know when you've completed Day 1. 🚀
