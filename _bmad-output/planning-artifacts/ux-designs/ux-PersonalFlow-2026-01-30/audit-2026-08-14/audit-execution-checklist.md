# Audit Execution Checklist — Tasks #9-16

**Phase:** 2 (Accessibility)  
**Timeline:** 2-3 weeks  
**Your role:** Follow this checklist day-by-day  
**Status:** ⏳ Ready to execute

---

## Tool Failure Fallback Plan

**If a tool crashes or times out, follow this:**

| Tool             | Failure Mode                                     | Fallback                                                                  | Notes                                               |
| ---------------- | ------------------------------------------------ | ------------------------------------------------------------------------- | --------------------------------------------------- |
| **Lighthouse**   | Times out (>60 sec) on a page                    | Skip Lighthouse, use axe only; note in results "Lighthouse timeout"       | axe catches most WCAG violations anyway             |
| **Lighthouse**   | DevTools tab missing                             | Refresh Chrome; if still missing, reinstall Chrome or use Edge            | Don't spend >15 min troubleshooting                 |
| **axe DevTools** | Extension crashes during scan                    | Hard refresh (Cmd+Shift+R), re-run scan                                   | If crashes again, skip page and note "axe unstable" |
| **axe DevTools** | Reports 0 violations but page has obvious errors | axe may be overfit to your app's state. Proceed to manual testing (Day 6) | Use manual + VoiceOver as confirmation              |
| **WAVE**         | Extension doesn't install                        | Skip WAVE, use Lighthouse + axe (WAVE is optional anyway)                 | No single tool is required; two tools suffice       |
| **VoiceOver**    | Mac crashes or VoiceOver won't enable            | Restart Mac, re-enable (Cmd+F5)                                           | Test on the pages that matter most if time is short |
| **App crash**    | PersonalFlow crashes during testing              | Restart app, clear browser cache, re-run scan on that page                | Note crash in "Blockers" section of task results    |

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
  - File: `_bmad-output/planning-artifacts/ux-designs/ux-PersonalFlow-2026-01-30/audit-2026-08-14/component-audit-results.md`
  - Copy template from `component-audit-setup.md`

---

### Day 2: Lighthouse Scan — Page 1 (1.5 hours)

**Page:** Contacts List (`/contacts`)

**TIME LOG:**

- [ ] Start time: **\_\_**
- [ ] End time: **\_\_**
- [ ] Actual hours: **\_\_**

**LIGHT MODE:**

- [ ] Open page in Chrome at `http://localhost:XXXX/contacts`
- [ ] Verify Settings → Appearance is set to **Light**
- [ ] Open DevTools (F12)
- [ ] Go to Lighthouse tab
- [ ] Click "Analyze page load" (Accessibility only)
  - Wait 30 seconds for scan
- [ ] Screenshot report (scroll to capture all violations)
- [ ] Record in `component-audit-results.md`:
  - [ ] Lighthouse score: \_\_\_\_ / 100
  - [ ] Total violations: \_\_\_\_
  - [ ] Top 3 violations (copy exact text from report)
  - [ ] Screenshot filename: `lighthouse-contacts-light-001.png`

**DARK MODE:**

- [ ] Toggle Settings → Appearance to **Dark**
- [ ] Hard refresh page (Cmd+Shift+R)
- [ ] Re-run Lighthouse scan (same steps as above)
- [ ] Record:
  - [ ] Dark mode score: \_\_\_\_ / 100
  - [ ] Violations unique to dark mode: \_\_\_\_
  - [ ] Screenshot filename: `lighthouse-contacts-dark-001.png`

**CONTRAST COMPARISON:**

- [ ] Compare light vs. dark scores
- [ ] If dark score is >10 points lower, note contrast issue in results table
- [ ] If both modes pass, mark both as ✅

---

### Day 3: Lighthouse — Pages 2-3 (2 hours)

**Pages:** Contact Detail + Graph View

**TIME LOG:**

- [ ] Start time: **\_\_**
- [ ] End time: **\_\_**
- [ ] Actual hours: **\_\_**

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

- [ ] Start time: **\_\_**
- [ ] End time: **\_\_**
- [ ] Actual hours: **\_\_**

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

- [ ] Start time: **\_\_**
- [ ] End time: **\_\_**
- [ ] Actual hours: **\_\_**

**SCAN TEMPLATE (repeat for each page × 2 modes):**

**Page: [Name]** — Light Mode

- [ ] Open page
- [ ] Verify Appearance: Light
- [ ] Open DevTools (F12) → axe DevTools tab
- [ ] Click "Scan ALL of my page"
- [ ] Wait for scan complete (~15 sec)
- [ ] Document:
  - [ ] Violations (red) count: \_\_\_\_
  - [ ] Best Practices (yellow) count: \_\_\_\_
  - [ ] Needs Review (blue) count: \_\_\_\_
  - [ ] Top 3 violations (copy exact text):
    1. ***
    2. ***
    3. ***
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

- [ ] Start time: **\_\_**
- [ ] End time: **\_\_**
- [ ] Actual hours: **\_\_**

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

| Component     | File Path                                 | Task #10 Coverage | High-Risk | Notes                           |
| ------------- | ----------------------------------------- | ----------------- | --------- | ------------------------------- |
| Button        | src/renderer/components/ui/Button.tsx     | Light+Dark        | No        | Primary action                  |
| IconButton    | src/renderer/components/ui/IconButton.tsx | Light+Dark        | Yes       | No aria-label?                  |
| Modal         | src/renderer/components/Modal.tsx         | Light+Dark        | Yes       | Missing DialogDescription?      |
| ContactsTable | src/renderer/components/ContactsTable.tsx | Light+Dark        | Yes       | Dense table, accessibility risk |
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

- [ ] Start time: **\_\_**
- [ ] End time: **\_\_**
- [ ] Actual hours: **\_\_**

- [ ] Review all findings from Days 1-6
- [ ] Sort findings by severity using decision tree (task-9-audit-framework.md):
  - [ ] CRITICAL (blocks shipping, users can't use core flows)
  - [ ] HIGH (WCAG violation, must fix)
  - [ ] MEDIUM (WCAG violation, edge case)
  - [ ] LOW (best practice, nice-to-have)
- [ ] Create summary table at top of `component-audit-results.md`:

```markdown
## Summary

| Severity  | Count  | Est. Total Fix Time | Blockers                |
| --------- | ------ | ------------------- | ----------------------- |
| CRITICAL  | ——     | —— hrs              | ☐ None ☐ Yes (describe) |
| HIGH      | ——     | —— hrs              |                         |
| MEDIUM    | ——     | —— hrs              |                         |
| LOW       | ——     | —— hrs              |                         |
| **TOTAL** | **——** | **—— hrs**          |                         |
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

**TOTAL TASK #10 TIME:** Days 2-7 actual hours logged = **\_** hrs (Planned: 6-8 hrs)

- [ ] **Mark Task #10 ✅ COMPLETE**

---

### Week 1 Summary

**What you completed:**

- ✅ Scanned 6 key pages with Lighthouse (light + dark)
- ✅ Scanned 6 key pages with axe DevTools (light + dark)
- ✅ Manual verification of icons, modals, forms, focus
- ✅ Component inventory created
- ✅ ~\_**\_ issues found (\_\_**% CRITICAL, \_**\_% HIGH, \_\_**% MEDIUM, \_\_\_\_% LOW)
- ✅ Estimated remediation: \_\_\_\_ hours

**Blockers encountered:**

- ☐ Tool failures (list): **\*\***\_\_\_\_**\*\***
- ☐ Pages not accessible: **\*\***\_\_\_\_**\*\***
- ☐ App instability: **\*\***\_\_\_\_**\*\***
- ☐ None

**What's ready for Task #11 (next week):**

- `component-audit-results.md` completed
- Component inventory for targeted testing
- Remediation priority list for developers

---

## Week 2: Keyboard Navigation (Task #11)

### Day 8-10: Keyboard Testing (2.5 hours/day)

**For each of 6 key pages × 2 modes (light + dark):**

**TIME LOG:**

- [ ] Start time: **\_\_**
- [ ] End time: **\_\_**
- [ ] Actual hours: **\_\_**

**Page: [Name]** — Light Mode

- [ ] Open page in browser
- [ ] Verify Appearance: Light
- [ ] **Tab Navigation Test:**
  - [ ] Start at top of page
  - [ ] Press Tab 20+ times through page
  - [ ] Focus order: left→right, top→bottom? (logical order)
  - [ ] Is focus ever trapped? (can't escape an element)
  - [ ] If out-of-order tab, note:
    - [ ] Component name (e.g., "ContactsTable.row[0]")
    - [ ] Expected order vs. actual
    - [ ] File path if identifiable
    - [ ] Severity (HIGH if confusing, MEDIUM if minor)
- [ ] **Focus Ring Visibility Test:**
  - [ ] Tab through page again, watching for ring
  - [ ] Is ring visible on EVERY interactive element?
  - [ ] Is it at least 2px thick (visible from arm's length)?
  - [ ] If invisible/faint:
    - [ ] Component name
    - [ ] Screenshot: `manual-[page]-light-focus-ring-001.png`
    - [ ] Severity = HIGH

- [ ] **Keyboard Shortcuts Test:**
  - [ ] Cmd+K (command palette) — does it open? Y/N
  - [ ] Escape in modal — does it close? Y/N
  - [ ] Arrow keys in graph — do they navigate? Y/N
  - [ ] Enter on buttons/links — do they activate? Y/N
  - [ ] If broken, note component + severity = HIGH

**Page: [Name]** — Dark Mode

- [ ] Toggle Appearance: Dark
- [ ] Repeat all tab, focus ring, shortcuts tests
- [ ] Compare vs. light mode:
  - [ ] Does focus ring visibility change? (often dark mode issue)
  - [ ] Tab order same in both? (should be)
  - [ ] If different, mark "MODE-SPECIFIC" issue

**Pages to test:**

1. Contacts List
2. Contact Detail
3. Graph View
4. Settings
5. Suggestions (if exists)
6. Command Palette

**Document findings in `keyboard-audit.md`:**

```markdown
# Keyboard Navigation Audit Results

**Date:** [today]  
**Auditor:** [you]  
**Time Logged:** [from tracker]  
**Status:** IN PROGRESS

---

## Summary

| Page                             | Mode  | Tab Order Issue? | Focus Ring Invisible? | Shortcuts Broken? | Total Issues | Severity |
| -------------------------------- | ----- | ---------------- | --------------------- | ----------------- | ------------ | -------- |
| Contacts List                    | Light | ☐ No ☐ Yes       | ☐ No ☐ Yes            | ☐ No ☐ Yes        | —            | —        |
| Contacts List                    | Dark  | ☐ No ☐ Yes       | ☐ No ☐ Yes            | ☐ No ☐ Yes        | —            | —        |
| [repeat for all pages × 2 modes] | —     | —                | —                     | —                 | —            | —        |

---

## Detailed Findings

### Tab Order Issues

| Page          | Mode  | Component       | Issue                                      | File Path                                       | Severity | Screenshot                               |
| ------------- | ----- | --------------- | ------------------------------------------ | ----------------------------------------------- | -------- | ---------------------------------------- |
| Contacts List | Light | ContactsTable   | Tab skips from "Name" col to outside table | `src/renderer/components/ContactsTable.tsx:120` | HIGH     | `manual-contacts-light-taborder-001.png` |
| Settings      | Dark  | Toggle switches | Tab order reversed (right-to-left)         | `src/renderer/components/SettingsForm.tsx:45`   | MEDIUM   | `manual-settings-dark-taborder-001.png`  |

### Focus Ring Visibility Issues

| Page            | Mode | Component   | Ring Contrast/Size                   | Severity | Screenshot                                |
| --------------- | ---- | ----------- | ------------------------------------ | -------- | ----------------------------------------- |
| Graph View      | Dark | Node        | Invisible (same color as background) | HIGH     | `manual-graph-dark-focus-ring-001.png`    |
| Command Palette | Both | Input field | 1px, hard to see                     | MEDIUM   | `manual-palette-light-focus-ring-001.png` |

### Keyboard Shortcuts Issues

| Page       | Shortcut   | Expected             | Actual                      | Severity | Notes                         |
| ---------- | ---------- | -------------------- | --------------------------- | -------- | ----------------------------- |
| Any        | Cmd+K      | Open command palette | Doesn't open                | CRITICAL | Check if feature-flagged      |
| Modals     | Escape     | Close modal          | Closes all modals (cascade) | HIGH     | Should close one level only   |
| Graph View | Arrow keys | Navigate nodes       | No response                 | HIGH     | Check if node has focus first |
```

---

### Day 11: Finalize Task #11 (1.5 hours)

**TIME LOG:**

- [ ] Start time: **\_\_**
- [ ] End time: **\_\_**
- [ ] Actual hours: **\_\_**

- [ ] Review keyboard findings from Days 8-10
- [ ] Categorize by severity using decision tree:
  - [ ] CRITICAL (blocks core flow entirely)
  - [ ] HIGH (keyboard user can't complete task)
  - [ ] MEDIUM (keyboard user can complete, but inefficient)
  - [ ] LOW (edge case, not blocking)

- [ ] Create summary in `keyboard-audit.md`:

```markdown
## Summary

| Severity  | Count | Est. Fix Time |
| --------- | ----- | ------------- |
| CRITICAL  | —     | — hrs         |
| HIGH      | —     | — hrs         |
| MEDIUM    | —     | — hrs         |
| LOW       | —     | — hrs         |
| **TOTAL** | **—** | **— hrs**     |

## Blockers

- ☐ None
- ☐ Cmd+K not working (feature-flagged? check main.ts)
- ☐ Graph view not responding (canvas focus trap?)
- ☐ [other]
```

- [ ] Identify patterns:
  - [ ] "All icon buttons skip in tab order" → component-level fix
  - [ ] "Focus ring invisible only in dark mode" → token/CSS issue
  - [ ] "Modal escape closes all" → handler issue
- [ ] **Mark Task #11 ✅ COMPLETE**

---

### Week 2a Summary

**Completed:**

- ✅ Tab order tested on 6 pages × 2 modes
- ✅ Focus visibility assessed
- ✅ Keyboard shortcuts verified
- ✅ Component patterns identified
- ✅ ~\_\_\_\_ issues found

**Blockers:**

- ☐ None
- ☐ Cmd+K feature-flagged (can't test fully)
- ☐ Graph canvas not keyboard-accessible (covered by Task #15)
- ☐ [other]

**Ready for Tasks #12–14:**

- Keyboard findings ready
- Focus issues isolated
- Shortcut issues clear

---

## Week 2-3: Screen Reader Testing (Task #12)

### Day 12-14: VoiceOver Testing (macOS) (3 hours/day)

**Setup (first time only):**

- [ ] Enable VoiceOver: Cmd+F5 (toggle on/off)
- [ ] VoiceOver Utility: Cmd+Option+U (opens settings)
- [ ] Startup sound: Disable to reduce noise while testing
- [ ] Web rotor: VO+U (lists headings, links, forms)

**Basic VoiceOver Controls Cheat Sheet:**

```
VO key = Control+Option

Navigation:
  VO + Right Arrow = next item
  VO + Left Arrow = previous item
  VO + Down Arrow = into group/list
  VO + Up Arrow = out of group/list

Interaction:
  VO + Space = activate item
  VO + U = open Web Rotor (headings, links, forms)
  Return = activate link
  Tab = move to next control
```

---

**Test Sequence — Day 12:**

**Time Log:**

- [ ] Start time: **\_\_**
- [ ] End time: **\_\_**
- [ ] Actual hours: **\_\_**

**Page: Contacts List** (`/contacts`)

- [ ] Open page
- [ ] Enable VoiceOver (Cmd+F5)
- [ ] Wait for startup sound + announcement
- [ ] **Web Rotor Test (VO+U):**
  - [ ] Open Headings list
    - [ ] Correct hierarchy? (h1 → h2 → h3, no skips) Y/N
    - [ ] If skips: Note which levels, severity = MEDIUM
  - [ ] Open Links list
    - [ ] All links present? Y/N
    - [ ] Descriptive text? (not "click here") Y/N
    - [ ] Missing: List link text + location
  - [ ] Open Form Controls list
    - [ ] All inputs present? Y/N
    - [ ] Associated with labels? Y/N
    - [ ] Missing: Note field name + severity = HIGH

- [ ] **Tab Through Page (keyboard + screen reader):**
  - [ ] Tab 20+ times
  - [ ] Does VoiceOver announce each field? (label + type + value)
  - [ ] Record any silent fields (not announced)

- [ ] **Document in `screen-reader-audit.md`:**
  - [ ] Heading hierarchy: correct / broken (describe)
  - [ ] Link descriptions: descriptive / vague (list examples)
  - [ ] Form labels: associated / missing (list fields)
  - [ ] Silent fields: none / [list]
  - [ ] Screenshot: `voiceover-contacts-light-001.png`

---

**Test Sequence — Day 13:**

**Time Log:**

- [ ] Start time: **\_\_**
- [ ] End time: **\_\_**
- [ ] Actual hours: **\_\_**

**Page: Contact Detail Form** (`/contacts/1`)

- [ ] Open page
- [ ] VoiceOver on (Cmd+F5)
- [ ] **Form Filling Test:**
  - [ ] Navigate to first input (Tab or VO+Down)
  - [ ] VoiceOver announces: label + type + placeholder? Y/N
  - [ ] Type test text (e.g., "Test Name")
  - [ ] Does VoiceOver announce value as you type? Y/N
  - [ ] Trigger validation error (submit empty field)
  - [ ] Does VoiceOver announce error? ("This field is required") Y/N
  - [ ] Fill form & submit
  - [ ] Does success message announce? Y/N

- [ ] **Modal Testing:**
  - [ ] Trigger a modal (e.g., Delete confirmation)
  - [ ] Focus goes to modal? (or stays outside) Y/N
  - [ ] Modal title announced? Y/N
  - [ ] Modal description announced? (should be by CLAUDE.md rule)
  - [ ] Escape closes modal + focus returns? Y/N
  - [ ] If issues: Note modal name + severity = HIGH

- [ ] **Document findings:**
  - [ ] Form fields announced correctly? Y/N
  - [ ] Validation errors announced? Y/N
  - [ ] Modals announce title + description? Y/N
  - [ ] Screenshot: `voiceover-detail-light-001.png`

---

**Test Sequence — Day 14:**

**Time Log:**

- [ ] Start time: **\_\_**
- [ ] End time: **\_\_**
- [ ] Actual hours: **\_\_**

**Page: Graph View** (`/graph`)

- [ ] Open page
- [ ] VoiceOver on
- [ ] **Canvas Navigation Test:**
  - [ ] VO+Right to move through page
  - [ ] Can you reach any graph nodes? (or trapped at canvas edge?)
  - [ ] If nodes focusable: Are they announced? ("Node: John Smith" etc.)
  - [ ] Can you understand graph structure via VoiceOver alone? Y/N
  - [ ] Alternative: Is there a list/table view of same data? Y/N

- [ ] **If graph not accessible:**
  - [ ] Severity = CRITICAL (complex visualization needs alt)
  - [ ] Note: "Graph nodes not exposed to screen reader, no text alternative"

- [ ] **Document findings:**
  - [ ] Graph navigable? Y/N
  - [ ] Nodes announced? Y/N
  - [ ] Text alternative exists? Y/N
  - [ ] Screenshot: `voiceover-graph-light-001.png`

**Page: Settings** (`/settings`)

- [ ] Open page
- [ ] VoiceOver on
- [ ] Tab through all settings
- [ ] Toggle switches announced? (e.g., "Dark mode, toggle off") Y/N
- [ ] Radio groups announced? (e.g., "Theme, Light selected") Y/N
- [ ] Dropdowns announced? Y/N
- [ ] Note any unannounc settings

- [ ] **Document:**
  - [ ] All settings navigable? Y/N
  - [ ] All announced correctly? Y/N
  - [ ] Screenshot: `voiceover-settings-light-001.png`

---

### Day 15: Optional NVDA Testing (Windows users only)

**If you have Windows or VM:**

- [ ] Download NVDA: https://www.nvaccess.org/download/
- [ ] Install & enable
- [ ] Follow same test sequence (Days 12-14) on each page
- [ ] Compare results to VoiceOver:
  - [ ] Same issues announced? Y/N
  - [ ] Different? (note differences)
  - [ ] VoiceOver is Mac standard; NVDA confirms cross-platform

- [ ] **Document:**
  - [ ] NVDA test completed? Y/N
  - [ ] Results match VoiceOver? Y/N
  - [ ] New issues found? (note)

---

### Day 16: Finalize Task #12 (1.5 hours)

**TIME LOG:**

- [ ] Start time: **\_\_**
- [ ] End time: **\_\_**
- [ ] Actual hours: **\_\_**

- [ ] Review screen reader findings (Days 12-15)
- [ ] Categorize by severity:
  - [ ] CRITICAL: Form fields silent, graph not accessible, modals don't announce
  - [ ] HIGH: Heading hierarchy wrong, links missing text, validation errors silent
  - [ ] MEDIUM: Minor announcement issues, type not announced
  - [ ] LOW: Nice-to-have improvements

- [ ] Create summary in `screen-reader-audit.md`:

```markdown
# Screen Reader Audit Results

**Date:** [today]  
**Auditor:** [you]  
**Tools:** VoiceOver (Mac) ✅, NVDA (Windows) [✅/⏭️]  
**Time Logged:** [tracker]  
**Status:** COMPLETE

---

## Summary

| Page          | Heading Hierarchy | Link Text          | Form Labels       | Validation Announced? | Error Count | Severity |
| ------------- | ----------------- | ------------------ | ----------------- | --------------------- | ----------- | -------- |
| Contacts List | ✅ Correct        | ⚠️ Vague (2 links) | ✅ All associated | ✅ Yes                | 2           | MEDIUM   |
| Detail Form   | ❌ Skips h2       | ✅ Descriptive     | ❌ 3 missing      | ⚠️ Partial            | 5           | HIGH     |
| Graph         | N/A (canvas)      | N/A                | N/A               | N/A                   | —           | CRITICAL |
| Settings      | ✅ Correct        | N/A                | N/A               | ✅ Yes                | 1           | LOW      |

---

## Detailed Findings

### Heading Hierarchy Issues

| Page        | Issue               | File Path                                    | Severity | Fix Est. |
| ----------- | ------------------- | -------------------------------------------- | -------- | -------- |
| Detail Form | Skips from h1 to h3 | `src/renderer/components/ContactForm.tsx:12` | MEDIUM   | 0.5 hrs  |

### Form Label Issues

| Page        | Field        | Status               | File Path                                    | Severity | Fix Est. |
| ----------- | ------------ | -------------------- | -------------------------------------------- | -------- | -------- |
| Detail Form | Email        | Missing label        | `src/renderer/components/ContactForm.tsx:85` | HIGH     | 0.5 hrs  |
| Settings    | Theme toggle | Label not associated | `src/renderer/components/Settings.tsx:120`   | HIGH     | 0.5 hrs  |

### Critical Issues

| Issue                | Impact                                | Recommendation                            |
| -------------------- | ------------------------------------- | ----------------------------------------- |
| Graph not accessible | Blind users can't explore connections | Add text alternative (list or table view) |
```

- [ ] Identify patterns:
  - [ ] "All modals missing announcements" → modal component fix
  - [ ] "Form labels unassociated" → form builder issue
  - [ ] "Graph completely inaccessible" → Task #15 focus

- [ ] **Mark Task #12 ✅ COMPLETE**

---

### Week 2-3a Summary

**Completed:**

- ✅ VoiceOver testing on 4+ pages
- ✅ Form field announcements verified
- ✅ Heading hierarchy checked
- ✅ Link descriptions assessed
- ✅ Graph accessibility evaluated
- ✅ ~\_\_\_\_ issues found

**Blockers:**

- ☐ None
- ☐ VoiceOver crashes (restart Mac)
- ☐ Graph canvas crashes when navigated
- ☐ [other]

**Ready for Tasks #13–16:**

- Screen reader findings documented
- Form/label issues clear
- Graph accessibility scope defined

---

## Week 3: Dialog & Icon Audit (Tasks #13-14)

### Day 17: DialogDescription Audit (Task #13) (1.5 hours)

**TIME LOG:**

- [ ] Start time: **\_\_**
- [ ] End time: **\_\_**
- [ ] Actual hours: **\_\_**

**For EVERY modal in the app:**

- [ ] **Identify all modals** (from component inventory or by triggering them):
  - [ ] Settings modal (click Settings gear)
  - [ ] Delete confirmation (try delete action)
  - [ ] Create modal (try create contact)
  - [ ] Edit modal (open contact, edit)
  - [ ] Confirmation modals (any other saves/actions)
  - [ ] Others? (scan UI for modal triggers)

- [ ] **For each modal, inspect:**
  - [ ] Open modal in app
  - [ ] Right-click modal background → Inspect
  - [ ] Search HTML for `DialogDescription` element
  - [ ] Expected pattern (shadcn/ui):
    ```jsx
    <Dialog>
      <DialogContent>
        <DialogTitle>…</DialogTitle>
        <DialogDescription>…</DialogDescription>
        {content}
      </DialogContent>
    </Dialog>
    ```
  - [ ] **Found?** Y/N
  - [ ] If missing: Note modal name, file path, severity = HIGH
  - [ ] If present: Check it's not empty (has actual descriptive text)
  - [ ] Screenshot: `manual-modal-[name]-dialogdesc.png`

- [ ] **Document in `dialog-verification.md`:**

```markdown
# DialogDescription Audit Results

**Date:** [today]  
**Auditor:** [you]  
**Time Logged:** [tracker]  
**Status:** IN PROGRESS

---

## Summary

| Modal Name     | Has DialogDescription? | Has Descriptive Text? | File Path                                      | Severity | Screenshot                             |
| -------------- | ---------------------- | --------------------- | ---------------------------------------------- | -------- | -------------------------------------- |
| Settings       | ❌ NO                  | N/A                   | `src/renderer/components/SettingsModal.tsx:45` | HIGH     | `manual-modal-settings-dialogdesc.png` |
| Delete Contact | ✅ YES                 | ✅ YES                | `src/renderer/components/DeleteModal.tsx:12`   | PASS     | `manual-modal-delete-dialogdesc.png`   |
| Confirm Action | ✅ YES                 | ⚠️ EMPTY              | `src/renderer/components/ConfirmModal.tsx:30`  | MEDIUM   | `manual-modal-confirm-dialogdesc.png`  |

---

## Detailed Findings

### Missing DialogDescription

| Modal          | Issue                             | File Path                                      | Severity | Fix Est. |
| -------------- | --------------------------------- | ---------------------------------------------- | -------- | -------- |
| Settings       | No DialogDescription element      | `src/renderer/components/SettingsModal.tsx:45` | HIGH     | 0.5 hrs  |
| Create Contact | Empty DialogDescription (no text) | `src/renderer/components/CreateModal.tsx:22`   | MEDIUM   | 0.25 hrs |

---

## Why This Matters

**WCAG Requirement:** All modals must have an associated description for screen readers. The `<DialogDescription>` component (shadcn/ui) auto-associates via `aria-describedby`. Screen reader users won't know what action a modal enables without it.
```

- [ ] **Mark Task #13 ✅ COMPLETE**

---

### Day 18: Icon-Only Button Audit (Task #14) (1.5 hours)

**TIME LOG:**

- [ ] Start time: **\_\_**
- [ ] End time: **\_\_**
- [ ] Actual hours: **\_\_**

**Find all icon-only buttons:**

First, use component inventory from Task #10 → search for IconButton or buttons with only icon children (no text).

- [ ] **Identify button locations:**
  - [ ] Close button (modals, panels, search box)
  - [ ] Settings/gear icon
  - [ ] Delete/trash icon
  - [ ] Add/plus icon
  - [ ] Search/magnifying glass
  - [ ] Back arrow
  - [ ] Menu hamburger
  - [ ] Expand/collapse chevron
  - [ ] Others? (scroll through all pages)

**For EACH button, inspect:**

- [ ] Open page where button exists
- [ ] Right-click button → Inspect
- [ ] Search HTML for `aria-label="…"` attribute
- [ ] **Found?** Y/N
- [ ] If missing:
  - [ ] Note button type + location (e.g., "Close button in Settings modal")
  - [ ] Severity = CRITICAL (blocks screen reader users)
  - [ ] File path (if visible in DevTools)
  - [ ] Screenshot: `manual-button-[type]-[page]-nolabel.png`
- [ ] If present:
  - [ ] Verify label is descriptive (not empty or "button")
  - [ ] Example good: `aria-label="Close settings dialog"`
  - [ ] Example bad: `aria-label="button"` ❌
  - [ ] Record "✓ Labeled: [text]"

- [ ] **Document in `icon-button-audit.md`:**

```markdown
# Icon-Only Button Audit Results

**Date:** [today]  
**Auditor:** [you]  
**Time Logged:** [tracker]  
**Status:** IN PROGRESS

---

## Summary

| Button Type   | Count | Missing aria-label | Correct Label | Severity |
| ------------- | ----- | ------------------ | ------------- | -------- |
| Close (modal) | 5     | ❌ 5               | —             | CRITICAL |
| Delete        | 3     | ✅ 0               | ✅ 3          | PASS     |
| Add           | 2     | ⚠️ 1               | ✅ 1          | CRITICAL |
| Settings/gear | 2     | ❌ 2               | —             | CRITICAL |

---

## Detailed Findings

### Missing aria-label

| Button Type   | Page            | File Path                                       | Label Text                         | Severity | Fix Est. |
| ------------- | --------------- | ----------------------------------------------- | ---------------------------------- | -------- | -------- |
| Close         | Settings modal  | `src/renderer/components/SettingsModal.tsx:88`  | Should be: "Close settings dialog" | CRITICAL | 0.25 hrs |
| Settings/gear | Contacts header | `src/renderer/components/ContactsHeader.tsx:45` | Should be: "Open settings"         | CRITICAL | 0.25 hrs |
| Add           | Contact Detail  | `src/renderer/components/ContactDetail.tsx:120` | Should be: "Add new phone number"  | CRITICAL | 0.25 hrs |

---

## Why This Matters

**WCAG Requirement:** Icon-only buttons MUST have `aria-label`. Screen reader users can't see the icon; the label is their only clue what the button does. "Close", "Settings", "Add" are the minimum; descriptive labels like "Close settings dialog" are better.
```

- [ ] **Mark Task #14 ✅ COMPLETE**

---

### Week 3a Summary

**Completed:**

- ✅ All modals inspected for DialogDescription
- ✅ All icon buttons inspected for aria-label
- ✅ Missing labels/descriptions documented
- ✅ ~\_\_\_\_ issues found

**Blockers:**

- ☐ None
- ☐ Modal source not accessible (minified JS?)
- ☐ Icon button component used inconsistently
- ☐ [other]

**Ready for Tasks #15–16:**

- Dialog findings clear
- Button label gaps mapped
- Remediation ready

---

## Week 3: Graph & CI (Tasks #15-16)

### Day 19: Graph Accessibility (Task #15) (2 hours)

**TIME LOG:**

- [ ] Start time: **\_\_**
- [ ] End time: **\_\_**
- [ ] Actual hours: **\_\_**

**Setup:**

- [ ] Open Graph view (`/graph`)
- [ ] Enable VoiceOver (Cmd+F5)
- [ ] Load test data (ensure graph has nodes/edges to navigate)

**Test Sequence:**

**Keyboard Navigation:**

- [ ] Tab key: Does focus move to any graph nodes? Y/N
  - [ ] If yes: Does focus move in logical order? (left→right, top→bottom)
  - [ ] If no: Graph may need tabindex="0" on nodes
- [ ] Arrow keys: Do arrow keys navigate within graph? Y/N
  - [ ] Try ↑↓←→ while on a node
- [ ] Escape: Does Escape exit graph focus? (or trap?)
- [ ] Document:
  - [ ] Keyboard navigable? Y/N
  - [ ] Focus trap? Y/N
  - [ ] Screenshot: `manual-graph-light-keyboard-001.png`

**Screen Reader Announcements:**

- [ ] Tab to a node (or VO+Right to reach it)
- [ ] VoiceOver announces:
  - [ ] Node name? (e.g., "John Smith") Y/N
  - [ ] Node type? (e.g., "Contact") Y/N
  - [ ] Relationships/edges? (e.g., "connected to 5 people") Y/N
- [ ] Try VO+U (Web Rotor) — does it list any nodes? Y/N
- [ ] Document:
  - [ ] Nodes announced? Y/N
  - [ ] Relationships described? Y/N
  - [ ] Screenshot: `manual-graph-light-sr-001.png`

**Text Alternative:**

- [ ] Is there a "List View" or "Table View" button? Y/N
- [ ] If yes: Can you see same data in text form?
- [ ] If no: Graph visualization is sole access point for blind users
- [ ] Document:
  - [ ] Text alternative exists? Y/N
  - [ ] If yes: Is it equivalent? (same data, all relationships visible)

**Accessibility Assessment:**

- [ ] Can you understand graph structure via keyboard+screen reader only? Y/N
- [ ] Is graph WCAG 2.1 AA compliant? (keyboard navigable + announced)
  - [ ] Yes → PASS
  - [ ] Partial (keyboard OK, SR broken) → HIGH
  - [ ] No (neither works) → CRITICAL

- [ ] **Create `graph-accessibility.md`:**

```markdown
# Graph Visualization Accessibility Assessment

**Date:** [today]  
**Auditor:** [you]  
**Time Logged:** [tracker]  
**Status:** IN PROGRESS

---

## Findings

| Criterion                          | Result       | Evidence                                     | Severity |
| ---------------------------------- | ------------ | -------------------------------------------- | -------- |
| Keyboard navigable (Tab to nodes)? | ❌ NO        | No focus ring on nodes                       | CRITICAL |
| Screen reader announces nodes?     | ❌ NO        | VoiceOver announces "Canvas" only, not nodes | CRITICAL |
| Text alternative (list/table)?     | ❌ NO        | No "View as List" option                     | CRITICAL |
| Understands connections?           | ⚠️ PARTIALLY | Visual only; connections invisible to SR     | CRITICAL |

---

## Issues

1. **CRITICAL:** Graph nodes not focusable
   - **Problem:** Nodes don't have `tabindex="0"`, so keyboard users can't reach them
   - **Evidence:** Tab skips from before canvas to after canvas; no node focus
   - **Fix:** Add `tabindex="0"` to node group

2. **CRITICAL:** No ARIA labels on nodes
   - **Problem:** Screen reader only says "Canvas" not "John Smith, 3 connections"
   - **Evidence:** VoiceOver announces no node content
   - **Fix:** Add `aria-label="[Name], [Type], [Connection count]"` per node

3. **CRITICAL:** No text alternative
   - **Problem:** No way for blind users to see all contacts and relationships at once
   - **Evidence:** Only visual graph exists
   - **Fix:** Add "View as List" or "View as Table" option that shows:
     - All contacts (text list)
     - All relationships/edges (table with "Contact A → Contact B")

4. **HIGH:** Zoom/pan not keyboard accessible
   - **Problem:** Graph can be zoomed with mouse, but no keyboard zoom (Cmd+Plus doesn't work)
   - **Evidence:** Can't zoom via keyboard
   - **Fix:** Add Cmd+Plus/Minus/0 shortcuts

---

## Recommendation

Graph is currently **NOT accessible to keyboard/screen reader users**. Remediation:

1. **Minimum (MVP):** Add list view alternative + ARIA labels on nodes
2. **Full:** Make graph fully keyboard-navigable + add zoom shortcuts

**Estimated effort:** 2-4 hours (depending on canvas library constraints)
```

- [ ] **Mark Task #15 ✅ COMPLETE**

---

### Day 20: CI/CD Setup (Task #16) (3 hours)

**TIME LOG:**

- [ ] Start time: **\_\_**
- [ ] End time: **\_\_**
- [ ] Actual hours: **\_\_**

**Step 1: Inventory Test Infrastructure**

- [ ] Open `package.json`
- [ ] Look for test-related scripts:
  - [ ] `npm run test`? (what framework?)
  - [ ] `npm run test:e2e`?
  - [ ] `npm run test:a11y`? (already exists?)
- [ ] Check `tests/` directory structure:
  - [ ] Unit tests? (where?)
  - [ ] E2E tests? (where?)
  - [ ] What test framework? (jest/vitest/playwright)

- [ ] **Check `package.json` for existing a11y tools:**

  ```bash
  grep -i "jest-axe\|axe-playwright\|axe-core" package.json
  ```

  - [ ] Already installed? Y/N
  - [ ] If yes: Can reuse. If no: Will install.

---

**Step 2: Choose Tool + Install**

Based on test structure, pick one:

| Framework      | Tool           | Command                                 | Use For    |
| -------------- | -------------- | --------------------------------------- | ---------- |
| **jest**       | jest-axe       | `npm install --save-dev jest-axe`       | Unit tests |
| **vitest**     | jest-axe       | `npm install --save-dev jest-axe`       | Unit tests |
| **playwright** | axe-playwright | `npm install --save-dev axe-playwright` | E2E tests  |
| **cypress**    | axe-core       | `npm install --save-dev axe-core`       | E2E tests  |

- [ ] **Install chosen tool:**
  ```bash
  npm install --save-dev [tool-name]
  ```
- [ ] Verify install:
  ```bash
  npm list [tool-name]
  ```

---

**Step 3: Create Sample Test**

**Option A: Jest/Vitest (unit tests)**

Create file: `tests/accessibility/Button.test.ts`

```typescript
import { render } from '@testing-library/react'
import { axe, toHaveNoViolations } from 'jest-axe'
import { Button } from '@/components/ui/Button'

expect.extend(toHaveNoViolations)

describe('Button Accessibility', () => {
  test('Primary button has no a11y violations', async () => {
    const { container } = render(<Button>Click me</Button>)
    const results = await axe(container)
    expect(results).toHaveNoViolations()
  })

  test('Button with aria-label passes', async () => {
    const { container } = render(
      <Button aria-label="Close dialog">×</Button>
    )
    const results = await axe(container)
    expect(results).toHaveNoViolations()
  })
})
```

- [ ] Run test:
  ```bash
  npm run test tests/accessibility/Button.test.ts
  ```
- [ ] Does it pass? Y/N
- [ ] If fail: Note which violations + severity

**Option B: Playwright (E2E tests)**

Create file: `tests/e2e/accessibility.spec.ts`

```typescript
import { test, expect } from '@playwright/test';
import { injectAxe, checkA11y } from 'axe-playwright';

test.describe('Accessibility', () => {
  test('Contacts page has no a11y violations', async ({ page }) => {
    await page.goto('/contacts');
    await injectAxe(page);
    await checkA11y(page, null, {
      detailedReport: true,
    });
  });

  test('Settings page passes a11y', async ({ page }) => {
    await page.goto('/settings');
    await injectAxe(page);
    await checkA11y(page);
  });
});
```

- [ ] Run test:
  ```bash
  npm run test:e2e tests/e2e/accessibility.spec.ts
  ```
- [ ] Does it pass? Y/N
- [ ] If fail: Note violations + pages affected

---

**Step 4: Add to CI Pipeline**

Create file: `.github/workflows/a11y.yml`

```yaml
name: Accessibility Tests

on:
  pull_request:
    branches: [dev, main]

jobs:
  a11y:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: '20'
          cache: 'npm'

      - run: npm ci
      - run: npm run test:a11y # or: npm run test tests/accessibility

      # (Optional) Also run e2e a11y tests
      - run: npm run test:e2e -- --grep "Accessibility"
```

- [ ] Commit workflow:
  ```bash
  git add .github/workflows/a11y.yml
  git commit -m "ci: add accessibility test workflow"
  ```
- [ ] Push to a test branch:
  ```bash
  git push origin [branch-name]
  ```
- [ ] Check GitHub Actions tab: Does workflow run? Y/N
- [ ] Do tests pass? Y/N

---

**Step 5: Document Setup**

Create file: `ci-a11y-setup.md`

````markdown
# CI/CD Accessibility Testing Setup

**Date:** [today]  
**Auditor:** [you]  
**Time Logged:** [tracker]  
**Status:** COMPLETE

---

## Tool Chosen

- ☐ jest-axe (unit tests)
- ☐ axe-playwright (E2E tests)
- ☐ Both

**Why:** [Brief rationale]

---

## Implementation

### Test File Location

- Unit tests: `tests/accessibility/`
- E2E tests: `tests/e2e/accessibility.spec.ts`

### Test Command

```bash
npm run test:a11y
```
````

### CI Workflow

- File: `.github/workflows/a11y.yml`
- Runs on: Pull requests to dev/main
- Fails if: Violations found

---

## Sample Results

**Button component:**

- ✅ Pass: Primary button
- ✅ Pass: Icon button with aria-label
- ✅ Pass: Disabled button

**Contacts page (E2E):**

- ✅ Pass: Page loads without a11y violations
- (To expand: Add settings, detail form, graph)

---

## Next Steps

1. **Expand test coverage:** Add all 6 key pages to E2E tests
2. **Add component tests:** All exported components from `src/renderer/components/`
3. **Baseline metrics:** Record current violation count
4. **Ratchet:** Fail if violations increase, not decrease

---

## How to Debug Test Failures

If a test fails:

```bash
# Run test with verbose output
npm run test tests/accessibility/Button.test.ts -- --verbose

# For playwright, generate HTML report
npm run test:e2e tests/e2e/accessibility.spec.ts -- --reporter=html
```

Check report to see exact violations (contrast, missing aria-label, etc.).

````

- [ ] Commit:
  ```bash
  git add ci-a11y-setup.md tests/accessibility tests/e2e
  git commit -m "ci: implement accessibility testing suite"
````

- [ ] **Mark Task #16 ✅ COMPLETE**

---

### Week 3b Summary

**Completed:**

- ✅ Graph accessibility assessed (keyboard, SR, text alt)
- ✅ CI/CD a11y testing tool installed
- ✅ Sample tests created + passing
- ✅ GitHub Actions workflow added
- ✅ Documentation completed

**Blockers:**

- ☐ None
- ☐ Graph uses canvas (tooling limitation)
- ☐ CI tool install failed (resolve: delete node_modules, npm ci)
- ☐ Workflow syntax error (check GitHub Actions logs)
- ☐ [other]

**Deliverables:**

- `graph-accessibility.md` — Accessibility assessment + recommendations
- `ci-a11y-setup.md` — Tool + test configuration
- `.github/workflows/a11y.yml` — CI pipeline
- Sample tests (unit + E2E)

---

## Week 3b: Synthesis & Wrap-up

### Day 21: Synthesis & Prioritization (3.5 hours)

**TIME LOG:**

- [ ] Start time: **\_\_**
- [ ] End time: **\_\_**
- [ ] Actual hours: **\_\_**

**Step 1: Read All Audit Documents**

- [ ] `component-audit-results.md` (Task #10)
  - [ ] Skim summary table (severity breakdown)
  - [ ] Note patterns (e.g., "All icon buttons missing aria-label")
- [ ] `keyboard-audit.md` (Task #11)
  - [ ] Tab order issues (count + severity)
  - [ ] Focus ring issues (count + severity)
  - [ ] Keyboard shortcut failures (count + severity)
- [ ] `screen-reader-audit.md` (Task #12)
  - [ ] Heading hierarchy issues (count + severity)
  - [ ] Form label issues (count + severity)
  - [ ] Graph accessibility (CRITICAL? HIGH?)
- [ ] `dialog-verification.md` (Task #13)
  - [ ] Missing DialogDescription (count + severity)
- [ ] `icon-button-audit.md` (Task #14)
  - [ ] Missing aria-label (count + severity)
- [ ] `graph-accessibility.md` (Task #15)
  - [ ] Graph keyboard-navigable? (Y/N)
  - [ ] Graph SR-announced? (Y/N)
  - [ ] Text alternative exists? (Y/N)
  - [ ] Severity assessment
- [ ] `ci-a11y-setup.md` (Task #16)
  - [ ] Tool installed? (Y/N)
  - [ ] Tests passing? (Y/N)
  - [ ] CI workflow active? (Y/N)

**Step 2: Aggregate All Findings**

Create table in `accessibility-audit-summary.md`:

```markdown
## Severity Breakdown

| Severity  | Task #10 | Task #11 | Task #12 | Task #13 | Task #14 | Task #15 | Task #16 | **TOTAL** |
| --------- | -------- | -------- | -------- | -------- | -------- | -------- | -------- | --------- |
| CRITICAL  | —        | —        | —        | —        | —        | —        | —        | **——**    |
| HIGH      | —        | —        | —        | —        | —        | —        | 0        | **——**    |
| MEDIUM    | —        | —        | —        | —        | 0        | 0        | 0        | **——**    |
| LOW       | —        | —        | 0        | 0        | 0        | 0        | 0        | **——**    |
| **TOTAL** | **——**   | **——**   | **——**   | **——**   | **——**   | **——**   | **0–1**  | **——**    |

**Hours Logged:**

- Task #10: **\_** hrs (planned: 6–8)
- Task #11: **\_** hrs (planned: 4–5)
- Task #12: **\_** hrs (planned: 5–6)
- Task #13: **\_** hrs (planned: 1.5)
- Task #14: **\_** hrs (planned: 1.5)
- Task #15: **\_** hrs (planned: 2)
- Task #16: **\_** hrs (planned: 3)
- **Total: **\_** hrs (planned: 23–26)**
```

**Step 3: Identify Patterns & Cross-Cutting Issues**

Questions to ask:

- [ ] **Pattern 1: Icon buttons**
  - [ ] How many icon buttons missing aria-label? (Task #10 + #14)
  - [ ] All from same component? (e.g., all from `IconButton.tsx`)
  - [ ] Severity: Can you fix at component level? (1 fix = 10+ buttons pass)

- [ ] **Pattern 2: Form labels**
  - [ ] How many form fields unassociated with labels? (Task #10 + #12)
  - [ ] Same form component? (e.g., `ContactForm.tsx`)
  - [ ] Component-level fix possible?

- [ ] **Pattern 3: Focus rings**
  - [ ] Invisible in light mode? Dark mode? Both?
  - [ ] Same element everywhere, or scattered?
  - [ ] CSS token issue (design-system.md)? Or per-element override?

- [ ] **Pattern 4: Modals**
  - [ ] How many missing DialogDescription? (Task #13)
  - [ ] Using shadcn/ui Dialog correctly? Or custom modals?
  - [ ] One Modal component fix? Or multiple?

- [ ] **Pattern 5: Graph**
  - [ ] Is graph the ONLY CRITICAL blocker? (Task #15)
  - [ ] Can text alternative (list view) unblock MVP shipping?

**Step 4: Create Master Summary**

File: `accessibility-audit-summary.md`

```markdown
# Accessibility Audit Summary — Phase 1 Complete

**Date:** [today]  
**Auditor:** [you]  
**Total Time Invested:** **\_** hours (planned: 23–26)  
**Status:** ✅ COMPLETE

---

## Executive Summary

PersonalFlow completed a comprehensive WCAG 2.1 AA audit across 6 key pages, 361 components, and 7 task categories (Tasks #9–16). The audit found **—— total issues** across all severity levels.

**Key Finding:** [Most impactful issue / pattern, e.g., "Icon button aria-labels missing on 12+ buttons (component-level fix)"]

**Remediation Estimate:** —— hours (1–2 weeks at 4 hrs/day)

**Shipping Blocker:** [If any CRITICAL preventing ship: describe; else "None"]

---

## Severity Breakdown

| Severity     | Count | Example Issues                                                  | Est. Fix Time |
| ------------ | ----- | --------------------------------------------------------------- | ------------- |
| **CRITICAL** | —     | Icon buttons missing labels (12 buttons), Graph not accessible  | —— hrs        |
| **HIGH**     | —     | Form labels unassociated (5 fields), Tab order broken (2 pages) | —— hrs        |
| **MEDIUM**   | —     | Heading hierarchy (1 page), Focus ring faint (dark mode)        | —— hrs        |
| **LOW**      | —     | Semantic HTML, minor UX improvements                            | —— hrs        |
| **PASS**     | —     | Primary buttons, main navigation, basic contrast                | —             |

---

## Top 10 Issues (By Priority)

| Rank | Issue                                     | Severity | Pages                      | Count | Est. Fix | File Path                                       |
| ---- | ----------------------------------------- | -------- | -------------------------- | ----- | -------- | ----------------------------------------------- |
| 1    | Icon buttons missing aria-label           | CRITICAL | Contacts, Settings, Detail | 12    | 1.0 hr   | `src/renderer/components/ui/IconButton.tsx`     |
| 2    | Graph not keyboard/SR accessible          | CRITICAL | Graph                      | 1     | 3–4 hrs  | `src/renderer/components/GraphView.tsx`         |
| 3    | Form labels unassociated with inputs      | HIGH     | Detail, Settings           | 5     | 1.5 hrs  | `src/renderer/components/ContactForm.tsx:85`    |
| 4    | Tab order reversed on Settings toggles    | HIGH     | Settings                   | 1     | 0.5 hr   | `src/renderer/components/SettingsForm.tsx:45`   |
| 5    | Modals missing DialogDescription          | HIGH     | Settings, Delete confirm   | 2     | 1.0 hr   | `src/renderer/components/SettingsModal.tsx:45`  |
| 6    | Focus ring invisible in dark mode         | HIGH     | Graph, Command Palette     | 2     | 2.0 hrs  | `src/renderer/styles/focus.css` (token)         |
| 7    | Heading hierarchy broken (h1→h3 skip)     | MEDIUM   | Detail form                | 1     | 0.5 hr   | `src/renderer/components/ContactForm.tsx:12`    |
| 8    | Command Palette keyboard shortcuts broken | CRITICAL | All pages                  | 1     | 1.0 hr   | (Cmd+K not working; feature-flagged?)           |
| 9    | VoiceOver doesn't announce error messages | HIGH     | Forms                      | 3     | 1.5 hrs  | `src/renderer/components/FormField.tsx`         |
| 10   | Link text too vague ("click here")        | MEDIUM   | Contacts table             | 2     | 0.5 hr   | `src/renderer/components/ContactsTable.tsx:120` |

---

## Component-Level Fixes (High ROI)

**Fixing these components unblocks multiple issues:**

| Component    | Issues                                      | Count | Est. Fix | Impact             |
| ------------ | ------------------------------------------- | ----- | -------- | ------------------ |
| IconButton   | Missing aria-label on all icon-only buttons | 12    | 1.0 hr   | 12 CRITICAL → PASS |
| ContactForm  | Unassociated labels + broken hierarchy      | 5     | 1.5 hrs  | 5 HIGH → PASS      |
| Modal        | Missing DialogDescription                   | 2     | 1.0 hr   | 2 HIGH → PASS      |
| SettingsForm | Tab order + missing labels                  | 3     | 1.5 hrs  | 3 issues → PASS    |

**Total component-level effort: 5 hours** = 50% of estimated remediation

---

## Blockers for MVP Shipping

- ☐ **CRITICAL:** Icon button labels (must fix before ship)
- ☐ **CRITICAL:** Graph not accessible (ship with "Known limitation" disclaimer, or add text alt)
- ☐ **CRITICAL:** Cmd+K not working (feature-flagged?)
- ☐ None

**Recommendation:** Fix icon buttons + add graph text alternative (8–10 hours) before shipping. Mark graph as "Limited accessibility, text alternative available" in release notes.

---

## What Worked Well

- ✅ Systematic audit (7 tasks, structured findings)
- ✅ Dark mode testing caught contrast issues
- ✅ Component inventory prevented missed components
- ✅ Time tracking identified realistic effort estimates
- ✅ File path linking → developers can fix fast

---

## What Was Unexpected

- [Note findings that surprised you or deviate from expected patterns]
  - E.g., "All icon buttons affected (component reuse issue)"
  - E.g., "Graph canvas tooling doesn't support ARIA"
  - E.g., "Settings toggles have backward tab order (CSS issue)"

---

## Next: Phase 2 Remediation

**Recommended Approach:**

1. **Sprint 1 (1 week):** Component-level fixes (IconButton, forms, modals) — 5 hours
2. **Sprint 2 (1 week):** Page-level fixes (tab order, focus, headings) — 5 hours
3. **Sprint 3 (optional):** Graph alternative + CI automation — 4 hours

**By EOW:** WCAG 2.1 AA compliant on all 6 key pages + automated testing in CI.

---

## Audit Artifacts Location

All audit documents and screenshots:
```

\_bmad-output/planning-artifacts/ux-designs/ux-PersonalFlow-2026-01-30/audit-2026-08-14/
├── audit-execution-checklist.md (this file)
├── task-9-audit-framework.md
├── component-audit-setup.md
├── component-audit-results.md (Task #10)
├── keyboard-audit.md (Task #11)
├── screen-reader-audit.md (Task #12)
├── dialog-verification.md (Task #13)
├── icon-button-audit.md (Task #14)
├── graph-accessibility.md (Task #15)
├── ci-a11y-setup.md (Task #16)
├── accessibility-audit-summary.md (this summary)
└── audit-screenshots/ (all Lighthouse/axe/manual/VoiceOver screenshots)

```

---

**Phase 1 (Audit): ✅ COMPLETE**

**Phase 2 (Remediation): 📋 Ready to start**
```

- [ ] **Mark Tasks #9–16 ✅ ALL COMPLETE**

---

## Success Criteria Checklist — All 7 Tasks

### Task #10: Component Audit ✅

- [ ] All 6 key pages scanned with Lighthouse (light + dark modes)
  - [ ] Contacts List: Light score **/100, Dark score **/100
  - [ ] Contact Detail: Light score **/100, Dark score **/100
  - [ ] Graph View: Light score **/100, Dark score **/100
  - [ ] Settings: Light score **/100, Dark score **/100
  - [ ] Suggestions: Light score **/100, Dark score **/100 (or "not implemented")
  - [ ] Command Palette: Light score **/100, Dark score **/100

- [ ] All 6 pages scanned with axe DevTools (light + dark modes)
  - [ ] Violations (red) count documented
  - [ ] Best practices (yellow) count documented
  - [ ] Component-level issues identified (e.g., "All IconButtons missing aria-label")

- [ ] Manual checks completed:
  - [ ] All icon-only buttons found + aria-label status recorded
  - [ ] All modals found + DialogDescription status recorded
  - [ ] All form fields found + label association status recorded
  - [ ] Focus ring visibility tested (both modes)

- [ ] Component inventory created:
  - [ ] All exported components listed
  - [ ] High-risk components tagged (modals, forms, graph)
  - [ ] Task #10 coverage documented (Light/Dark/Both/Not Tested)

- [ ] Deliverables:
  - [ ] `component-audit-results.md` (with summary + findings tables)
  - [ ] `audit-screenshots/lighthouse-*.png` (all scans documented)
  - [ ] Time logged (planned 6–8 hrs vs. actual)
  - [ ] Blockers documented (if any)

---

### Task #11: Keyboard Navigation ✅

- [ ] Tab order tested on all 6 pages (light + dark modes)
  - [ ] Logical order? (left→right, top→bottom)
  - [ ] Focus traps? (list any)
  - [ ] Issues found: \_\_\_\_ total

- [ ] Focus ring visibility assessed:
  - [ ] Visible on all interactive elements? Y/N
  - [ ] Thickness ≥2px? Y/N
  - [ ] Invisible in dark mode? (note pages)

- [ ] Keyboard shortcuts verified:
  - [ ] Cmd+K (command palette): Works? Y/N
  - [ ] Escape (close modals): Works? Y/N
  - [ ] Arrow keys (graph): Works? Y/N
  - [ ] Enter (buttons/links): Works? Y/N
  - [ ] Broken shortcuts: \_\_\_\_ total

- [ ] Deliverables:
  - [ ] `keyboard-audit.md` (with findings table + severity breakdown)
  - [ ] `audit-screenshots/manual-*-taborder-*.png`, `*-focus-ring-*.png`
  - [ ] Time logged (planned 4–5 hrs vs. actual)
  - [ ] Blockers documented (if any)

---

### Task #12: Screen Reader Testing ✅

- [ ] VoiceOver testing completed (macOS mandatory, NVDA optional):
  - [ ] Contacts List: Rotor tested (headings, links, forms) ✅
  - [ ] Contact Detail: Form filling tested + validation announced ✅
  - [ ] Graph View: Canvas navigable? Text alternative? ✅
  - [ ] Settings: Toggle/radio/dropdown accessible? ✅
  - [ ] Pages tested: 4–5 pages ✅

- [ ] Heading hierarchy verified:
  - [ ] Correct on all pages? Y/N
  - [ ] Hierarchy issues: \_\_\_\_ found

- [ ] Form labels tested:
  - [ ] Labels associated with inputs? (all pages)
  - [ ] Error states announced? Y/N
  - [ ] Unassociated labels: \_\_\_\_ found

- [ ] Deliverables:
  - [ ] `screen-reader-audit.md` (with Rotor findings + announced fields)
  - [ ] `audit-screenshots/voiceover-*.png` (Rotor lists, announcements)
  - [ ] Time logged (planned 5–6 hrs vs. actual)
  - [ ] Blockers documented (if any)

---

### Task #13: DialogDescription Verification ✅

- [ ] All modals inspected for DialogDescription:
  - [ ] Settings modal: Has DialogDescription? Y/N
  - [ ] Delete confirmation: Has DialogDescription? Y/N
  - [ ] Create modal: Has DialogDescription? Y/N
  - [ ] Edit modal: Has DialogDescription? Y/N
  - [ ] Other modals: \_\_\_\_ total inspected

- [ ] DialogDescription quality:
  - [ ] Has descriptive text? (not empty)
  - [ ] Missing on: \_\_\_\_ modals
  - [ ] Empty on: \_\_\_\_ modals

- [ ] Deliverables:
  - [ ] `dialog-verification.md` (with per-modal status table)
  - [ ] `audit-screenshots/manual-modal-*-dialogdesc.png`
  - [ ] Time logged (planned 1.5 hrs vs. actual)
  - [ ] Blockers documented (if any)

---

### Task #14: Icon-Only Button Audit ✅

- [ ] All icon-only buttons found + inspected:
  - [ ] Close buttons: \_**\_ total, \_\_** missing aria-label
  - [ ] Delete/trash: \_**\_ total, \_\_** missing aria-label
  - [ ] Settings/gear: \_**\_ total, \_\_** missing aria-label
  - [ ] Add/plus: \_**\_ total, \_\_** missing aria-label
  - [ ] Other icons: \_**\_ total, \_\_** missing aria-label

- [ ] aria-label quality (when present):
  - [ ] Descriptive text? ("Close settings" not just "button")
  - [ ] Vague labels: \_\_\_\_ found

- [ ] Deliverables:
  - [ ] `icon-button-audit.md` (with per-button status table + file paths)
  - [ ] `audit-screenshots/manual-button-*-nolabel.png`
  - [ ] Time logged (planned 1.5 hrs vs. actual)
  - [ ] Blockers documented (if any)

---

### Task #15: Graph Accessibility ✅

- [ ] Graph keyboard navigability:
  - [ ] Tab reaches nodes? Y/N
  - [ ] Arrow keys work? Y/N
  - [ ] Focus trap? Y/N

- [ ] Graph screen reader support:
  - [ ] Nodes announced? Y/N
  - [ ] Connections described? Y/N
  - [ ] Rotor lists nodes? Y/N

- [ ] Text alternative:
  - [ ] List/table view exists? Y/N
  - [ ] Equivalent to visual graph? Y/N

- [ ] Accessibility level:
  - [ ] ✅ Fully accessible (keyboard + SR)
  - [ ] ⚠️ Partially accessible (keyboard OR SR)
  - [ ] ❌ Not accessible (neither works)
  - [ ] If not accessible: Severity = CRITICAL

- [ ] Deliverables:
  - [ ] `graph-accessibility.md` (findings + recommendations)
  - [ ] `audit-screenshots/manual-graph-light-keyboard-*.png`, `*-sr-*.png`
  - [ ] Time logged (planned 2 hrs vs. actual)
  - [ ] Blockers documented (if any)

---

### Task #16: CI/CD Setup ✅

- [ ] Test infrastructure inventory:
  - [ ] Test framework found? (jest/vitest/playwright)
  - [ ] Location: `tests/` directory ✅

- [ ] a11y testing tool installed:
  - [ ] Tool chosen: jest-axe / axe-playwright / other: **\_\_\_**
  - [ ] Install verified: `npm list [tool]` ✅

- [ ] Sample test created + passing:
  - [ ] Unit test created? Y/N (if jest/vitest)
  - [ ] E2E test created? Y/N (if playwright)
  - [ ] Test passes locally? Y/N
  - [ ] No violations found in sample? Y/N

- [ ] CI workflow added:
  - [ ] File: `.github/workflows/a11y.yml` created ✅
  - [ ] Runs on PR? Y/N
  - [ ] Workflow triggered? Y/N
  - [ ] Passes in CI? Y/N

- [ ] Deliverables:
  - [ ] `ci-a11y-setup.md` (tool + test config + CI workflow)
  - [ ] Test files: `tests/accessibility/` or `tests/e2e/accessibility.spec.ts`
  - [ ] CI workflow: `.github/workflows/a11y.yml`
  - [ ] Time logged (planned 3 hrs vs. actual)
  - [ ] Blockers documented (if any)

---

### Task #9 (Synthesis): ✅

- [ ] All 7 audit documents read & reviewed:
  - [ ] `component-audit-results.md` ✅
  - [ ] `keyboard-audit.md` ✅
  - [ ] `screen-reader-audit.md` ✅
  - [ ] `dialog-verification.md` ✅
  - [ ] `icon-button-audit.md` ✅
  - [ ] `graph-accessibility.md` ✅
  - [ ] `ci-a11y-setup.md` ✅

- [ ] Findings aggregated:
  - [ ] Total CRITICAL issues: \_\_\_\_
  - [ ] Total HIGH issues: \_\_\_\_
  - [ ] Total MEDIUM issues: \_\_\_\_
  - [ ] Total LOW issues: \_\_\_\_
  - [ ] Total hours invested: \_\_\_\_ (planned: 23–26)

- [ ] Patterns identified:
  - [ ] Component-level fixes (e.g., IconButton): \_\_\_\_ issues
  - [ ] Page-level fixes (e.g., tab order): \_\_\_\_ issues
  - [ ] Feature-level fixes (e.g., graph alt): \_\_\_\_ issues

- [ ] Remediation plan created:
  - [ ] Top 10 issues prioritized (with file paths + fix estimates)
  - [ ] Component-level fixes identified (high ROI)
  - [ ] Shipping blockers identified (if any)
  - [ ] Estimated Phase 2 effort: \_\_\_\_ hours

- [ ] Deliverables:
  - [ ] `accessibility-audit-summary.md` (executive summary + top 10 + recommendations)
  - [ ] Time logged (planned 3.5 hrs vs. actual)

---

## PHASE 1 COMPLETE ✅

All tasks (#9–16) finished. Audit artifacts ready for Phase 2 (Remediation).

---

## Notes & Guardrails

**Screenshots:**

- Store all screenshots in: `_bmad-output/planning-artifacts/ux-designs/ux-PersonalFlow-2026-01-30/audit-2026-08-14/audit-screenshots/`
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
