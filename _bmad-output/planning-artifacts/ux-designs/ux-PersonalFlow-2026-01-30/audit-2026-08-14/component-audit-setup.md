# Component Accessibility Audit Setup — Task #10

**Date:** 2026-08-14  
**Task:** PHASE 2, Task #10 — Audit 361 components for WCAG compliance  
**Scope:** Automated scanning (Lighthouse, axe DevTools, WAVE) + manual verification  
**Timeline:** Week 1 (this week) — 6-8 hours  
**Tools:** Free, no installation needed (except Chrome extensions)

---

## Prerequisites

✅ **Browser:** Chrome (or Chromium-based: Edge, Brave)  
✅ **VoiceOver ready:** Mac built-in (System Preferences → Accessibility → VoiceOver)  
✅ **PersonalFlow:** App running locally or in browser for testing

---

## Tool Setup (15 minutes)

### 1. Chrome DevTools (Built-in)

- Already installed with Chrome
- Open: F12 or Cmd+Option+I
- Navigate to: Lighthouse tab (in DevTools)

### 2. axe DevTools Extension

- **Install:** https://chrome.google.com/webstore/detail/axe-devtools-web-accessibility-testing/lhdoppojpmngadmnkpklempisson
- **Use:** Open DevTools → axe DevTools tab
- **Benefit:** More detailed ARIA/semantic violations than Lighthouse

### 3. WAVE Browser Extension (Optional, for visual feedback)

- **Install:** https://chrome.google.com/webstore/detail/wave-evaluation-tool/jbbplnpobllcpibcl-ppbcberibnbipmn
- **Use:** Click WAVE icon in toolbar → visual overlay on page
- **Benefit:** Color-coded feedback (errors, warnings, info)

---

## Key Pages to Audit

PersonalFlow has these critical surfaces — test each with all 3 tools:

| Page                  | Route                      | Why Important                          |
| --------------------- | -------------------------- | -------------------------------------- |
| **Contacts List**     | `/contacts`                | Primary view, dense table, interaction |
| **Contact Detail**    | `/contacts/[id]`           | Forms, modals, panels, state changes   |
| **Graph View**        | `/graph`                   | Complex visualization, keyboard nav    |
| **Settings**          | `/settings`                | Forms, tabs, toggle switches           |
| **Suggestions Inbox** | `/suggestions` (if exists) | New feature, state management          |
| **Command Palette**   | `Cmd+K` anywhere           | Critical UX, keyboard-driven           |

---

## Audit Workflow

### Phase 1: Lighthouse (30 min)

**For each page above:**

1. Open page in Chrome
2. Open DevTools (F12)
3. Go to **Lighthouse** tab
4. Click **Analyze page load**
   - Category filter: **Accessibility** only
5. Wait ~30 seconds for scan
6. Screenshot the results (full page)
7. Record in **Results Table** below:
   - Page name
   - Lighthouse score (0-100)
   - Top 3 violations

**Key violations to watch for:**

- Color contrast issues
- Missing ARIA labels
- Missing form labels
- Poor heading hierarchy
- Unlabeled buttons/links

---

### Phase 2: axe DevTools (45 min)

**For each page above:**

1. Keep page loaded from Lighthouse scan
2. Open DevTools (F12) → **axe DevTools** tab
3. Click **Scan ALL of my page**
4. Wait ~10-15 seconds for scan
5. Review findings:
   - **Violations** (red) — fails WCAG
   - **Best Practices** (yellow) — recommended
   - **Needs Review** (blue) — possible issues
6. Screenshot each section
7. Document in **Detailed Findings** table:
   - Violation type (e.g., "Missing aria-label")
   - Affected element (e.g., "Button.close")
   - Severity (critical/major/minor)
   - Impact (e.g., "Icon button invisible to screen readers")

---

### Phase 3: Manual Component Spot-Checks (2 hours)

**Focus on high-risk components:**

1. **Icon-Only Buttons**
   - Inspect each with DevTools (F12)
   - Look for: `aria-label="Close"` or similar
   - Missing? Record button name + page

2. **Modals & Dialogs**
   - Open each modal (settings, confirmations, suggestions, etc.)
   - Inspect HTML: Look for `<DialogDescription>` element
   - Missing? Record modal name

3. **Form Fields**
   - Open contact detail form
   - Tab through each field with DevTools open
   - Verify: `<label htmlFor="fieldId">` associated with `<input id="fieldId">`
   - Missing? Record field name

4. **Focus Rings**
   - Tab through page with plain eye test
   - Can you clearly see where focus is?
   - Record any invisible/hard-to-see focus indicators

---

## Results Template

Create file: `component-audit-results.md`

```markdown
# Component Accessibility Audit Results — PersonalFlow

**Date:** [today]  
**Auditor:** [your name]  
**Status:** IN PROGRESS

---

## Summary

| Page            | Lighthouse Score (Light) | Lighthouse Score (Dark) | axe Violations | Status |
| --------------- | ------------------------ | ----------------------- | -------------- | ------ |
| Contacts List   | —/100                    | —/100                   | —              | ⏳     |
| Contact Detail  | —/100                    | —/100                   | —              | ⏳     |
| Graph View      | —/100                    | —/100                   | —              | ⏳     |
| Settings        | —/100                    | —/100                   | —              | ⏳     |
| Command Palette | —/100                    | —/100                   | —              | ⏳     |
| Suggestions     | —/100                    | —/100                   | —              | ⏳     |
| **TOTAL**       | —                        | —                       | —              | ⏳     |

---

## Detailed Findings

### Critical Issues (Fail WCAG)

| Page           | Mode  | Component            | Issue                           | Severity | File Path / ID                                               | Fix Est. | Screenshot                                      | Notes                                          |
| -------------- | ----- | -------------------- | ------------------------------- | -------- | ------------------------------------------------------------ | -------- | ----------------------------------------------- | ---------------------------------------------- |
| Contacts List  | Light | Column header "Name" | Missing role="columnheader"     | HIGH     | `src/renderer/components/ContactsTable.tsx:45`               | 0.5 hrs  | `screenshot-001.png`                            | Screen reader doesn't announce as table header |
| Contact Detail | Both  | Email input          | Label not associated with input | CRITICAL | `src/renderer/components/ContactForm.tsx:72`                 | 0.5 hrs  | `screenshot-002.png`, `screenshot-002-dark.png` | VoiceOver can't announce label                 |
| Graph View     | Dark  | Node focus ring      | Contrast 2.1:1, needs 3:1       | HIGH     | `src/renderer/components/GraphView.tsx:120` (focus-ring CSS) | 1.0 hrs  | `screenshot-003-dark.png`                       | Focus invisible on dark background only        |

### High Issues (Non-Compliant)

| Page     | Component     | Issue              | Severity | Details                                           |
| -------- | ------------- | ------------------ | -------- | ------------------------------------------------- |
| Settings | Toggle switch | Missing aria-label | MEDIUM   | Icon-only toggle, not announced to screen readers |

### Best Practices

| Page          | Component  | Issue              | Severity | Details                   |
| ------------- | ---------- | ------------------ | -------- | ------------------------- |
| Contacts List | Pagination | Links not in <nav> | LOW      | Semantic HTML opportunity |

---

## Component Inventory

### ✅ Already Passing

- Primary buttons (navy, good contrast)
- Focus rings (tested on light/dark)
- Main heading hierarchy (h1 → h2 → h3)

### ❌ Needs Fixes

- [Record findings here as you scan]

### ⏳ Needs Manual Verification

- [Record components that need deeper testing]

---

## Next Steps

1. Complete all 6 key pages
2. Move issues to remediation queue (Task #11)
3. Prioritize: Critical → High → Medium → Low
```

---

## Execution Checklist

### Week 1 — This Week

**Day 1-2: Tool Setup + Lighthouse (2 hours)**

- [ ] Install axe DevTools extension
- [ ] Run Lighthouse on 6 key pages
- [ ] Screenshot all results
- [ ] Create `component-audit-results.md`
- [ ] Fill in Lighthouse scores

**Day 3-4: axe DevTools (3 hours)**

- [ ] Run axe scan on all 6 pages
- [ ] Document violations in Detailed Findings table
- [ ] Screenshot each violation

**Day 5: Manual Spot-Checks (2-3 hours)**

- [ ] Check all icon-only buttons for aria-label
- [ ] Verify DialogDescription in modals
- [ ] Inspect form field labels
- [ ] Test focus ring visibility

**Day 6: Synthesis (1 hour)**

- [ ] Review all findings
- [ ] Categorize by severity
- [ ] Create prioritized issue list
- [ ] Mark Task #10 complete

---

## Screenshot Naming Scheme

**All screenshots must follow this format** so developers can find the component:

```
[tool]-[page]-[mode]-[issue-type]-[#].png

Examples:
  lighthouse-contacts-light-contrast-001.png
  axe-detail-dark-aria-label-001.png
  manual-settings-both-focus-ring-001.png
  voiceover-graph-light-hierarchy-001.png
```

**Fields:**

- `tool`: `lighthouse`, `axe`, `manual`, `voiceover`
- `page`: `contacts`, `detail`, `graph`, `settings`, `suggestions`, `command-palette`
- `mode`: `light`, `dark`, `both` (if issue in both)
- `issue-type`: `contrast`, `aria-label`, `focus-ring`, `hierarchy`, `tab-order`, `label-assoc`
- `#`: Zero-padded number (001, 002, …)

Store all screenshots in: `_bmad-output/planning-artifacts/ux-designs/ux-PersonalFlow-2026-01-30/audit-2026-08-14/audit-screenshots/`

---

## Tips for Success

1. **Source-of-truth linking** — When recording an issue, capture:
   - File path (e.g., `src/renderer/components/Button.tsx:42`)
   - Component name (e.g., `IconButton`)
   - Line number or CSS selector if visible
   - This lets developers grep for the fix, not hunt through screenshots

2. **Dark mode is not optional** — Test EVERY page in BOTH light and dark modes. Contrast, focus rings, and icon visibility change per mode. Record mode in results table.

3. **Test both light & dark modes** — Contrast issues often show up in one mode only

4. **Take notes on unexpected patterns** — E.g., "All emotion emoji buttons missing aria-label" helps devs see if there's a component-level fix

5. **Don't get lost in "best practices"** — Focus on WCAG violations (red) in axe, yellow is optional. Use severity decision tree from `task-9-audit-framework.md` to categorize.

6. **When in doubt, record it and mark "NEEDS REVIEW"** — Better to document and let Day 21 synthesis decide than miss a real issue

---

## Resources

- **Lighthouse Accessibility Docs:** https://developer.chrome.com/docs/lighthouse/accessibility/
- **axe DevTools Guide:** https://www.deque.com/axe/devtools/
- **WCAG 2.1 AA Quick Ref:** https://www.w3.org/WAI/WCAG21/quickref/
- **WebAIM:** https://webaim.org/ (for contrast verification if needed)

---

## Output

**Deliverable:** `component-audit-results.md` (this file, filled in with findings)

**Ready?** Open Chrome, start with `/contacts` page. Let's go! 🚀
