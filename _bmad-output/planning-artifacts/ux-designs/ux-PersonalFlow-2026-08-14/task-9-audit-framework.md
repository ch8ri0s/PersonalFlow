# Task #9 — Internal WCAG Accessibility Audit Framework

**Date:** 2026-08-14  
**Phase:** 2 (Accessibility)  
**Timeline:** 2-3 weeks (parallel with Tasks #10-16)  
**Effort:** ~25 hours total  
**Status:** Framework ready, execution begins Task #10

---

## Overview

Instead of hiring an external firm ($3-8K, 2-3 weeks), you'll conduct a comprehensive internal audit using free tools and manual testing. The audit covers:

✅ Component accessibility (Task #10)  
✅ Keyboard navigation (Task #11)  
✅ Screen reader compatibility (Task #12)  
✅ Modal/Dialog compliance (Task #13)  
✅ Icon button labeling (Task #14)  
✅ Graph visualization accessibility (Task #15)  
✅ CI/CD automation (Task #16)

---

## Why Self-Audit?

**Cost:** $0 vs. $3-8K  
**Timeline:** 2-3 weeks vs. 2-3 weeks (same)  
**Control:** You understand each issue as you find it  
**Learning:** Your team builds accessibility knowledge

**Trade-off:** You do the work vs. external firm does it. But you're the one who will maintain it.

---

## The Seven Tasks Breakdown

### Task #10: Component Audit (Week 1)

**Status:** IN PROGRESS  
**Deliverable:** `component-audit-results.md`  
**Tools:** Lighthouse, axe DevTools, WAVE  
**Your Role:** Run scans, document violations

### Task #11: Keyboard Navigation (Week 2)

**Status:** PENDING  
**Deliverable:** `keyboard-audit.md`  
**Tools:** Your keyboard (Tab, Escape, Cmd+K, Arrow keys)  
**Your Role:** Manual testing, tab order verification

### Task #12: Screen Reader Testing (Week 2-3)

**Status:** PENDING  
**Deliverable:** `screen-reader-audit.md`  
**Tools:** VoiceOver (Mac), NVDA (Windows), ChromeVox  
**Your Role:** Navigate with screen reader on, verify announcements

### Task #13: DialogDescription Verification (Week 3)

**Status:** PENDING  
**Deliverable:** `dialog-verification.md`  
**Tools:** DevTools HTML inspector  
**Your Role:** Check every modal for `<DialogDescription>` element

### Task #14: Icon-Button Labeling (Week 3)

**Status:** PENDING  
**Deliverable:** `icon-button-audit.md`  
**Tools:** DevTools HTML inspector  
**Your Role:** Verify all icon buttons have `aria-label`

### Task #15: Graph Accessibility (Week 3)

**Status:** PENDING  
**Deliverable:** `graph-accessibility.md`  
**Tools:** VoiceOver + manual testing  
**Your Role:** Assess if graph is navigable to screen reader users

### Task #16: CI/CD Setup (Week 3)

**Status:** PENDING  
**Deliverable:** `ci-a11y-setup.md` + test code  
**Tools:** jest-axe or axe-playwright  
**Your Role:** Add automated accessibility checks to CI pipeline

---

## Audit Methodology

### Phase 1: Automated Scanning (Week 1)

**Tools:** Lighthouse + axe DevTools  
**Scope:** 6 key pages × 2 tools = 12 scans  
**Output:** Quantified violations (# of ARIA errors, contrast issues, etc.)

**What you'll find:**

- Color contrast failures (compare against Phase 1 WCAG audit)
- Missing ARIA labels and roles
- Poor heading hierarchy
- Missing form labels
- Semantic HTML violations

### Phase 2: Manual Testing (Week 2-3)

**Tools:** Your keyboard, VoiceOver, DevTools  
**Scope:** Focused testing on high-risk components  
**Output:** Behavioral verification (can you actually tab through? Can screen reader announce?)

**What you'll find:**

- Focus management issues (focus trap, lost focus)
- Tab order problems
- Keyboard shortcuts inconsistent
- Screen reader announcements unclear
- Missing labels on interactive elements

### Phase 3: Synthesis (Week 3)

**Tools:** Your notes + audit documents  
**Scope:** Aggregate findings, prioritize by severity  
**Output:** Prioritized remediation list (Phase 2 fixes)

**What you'll deliver:**

- ~20-50 issues found (typical for mature app)
- ~30% critical, ~50% high, ~20% medium
- Estimated 1-2 weeks to fix

---

## Severity Decision Tree

Use this tree to categorize each finding. **Do not guess severity.**

```
Finding: [Issue Name]
  Q1: Does it violate WCAG 2.1 AA criterion?
    YES → Go to Q2
    NO → Go to Q4

  Q2: Does it block a core user flow (contacts, detail, graph)?
    YES → Go to Q3
    NO → MEDIUM

  Q3: Can users accomplish the task without it?
    YES (workaround exists) → HIGH
    NO (blocks completely) → CRITICAL

  Q4: Is it a best practice (semantic HTML, ARIA efficiency)?
    YES → LOW
    NO → (Not an a11y issue, skip)
```

**Severity Mapping**

| Severity     | WCAG Violation | Core Flow | Workaround | Example                                                                                |
| ------------ | -------------- | --------- | ---------- | -------------------------------------------------------------------------------------- |
| **CRITICAL** | Yes            | Yes       | No         | Icon button (no aria-label) in delete modal; user can't activate without screen reader |
| **HIGH**     | Yes            | Yes/No    | Yes        | Poor tab order in Settings; users find controls but in wrong sequence                  |
| **MEDIUM**   | Yes            | No        | —          | Heading hierarchy broken on Suggestions page (edge feature)                            |
| **LOW**      | No             | —         | —          | Link in `<nav>` vs. `<div>` (semantic, not functional)                                 |

**Estimate Fix Time**

For each issue, add estimated fix hours:

- **CRITICAL:** 0.5–3 hrs (usually CSS/HTML, sometimes refactor)
- **HIGH:** 0.5–2 hrs (label associations, focus management)
- **MEDIUM:** 0.25–1 hr (hierarchy, semantic markup)
- **LOW:** 0.25–0.5 hrs (one-liner fixes)

Do NOT sum estimates until Day 21; priorities may change after synthesis.

---

## Key Decisions Already Made

✅ **WCAG 2.1 AA** — Your accessibility target  
✅ **Contrast verified** — Phase 1 audit completed (22/26 pairs pass, 4 fixed)  
✅ **Design tokens canonical** — design-system.md is source of truth  
✅ **Dark mode pairs defined** — HSL light/dark for all colors

**Still to verify:**

- ❓ 361 components for keyboard/screen reader/ARIA compliance
- ❓ Modals have DialogDescription (CLAUDE.md requirement)
- ❓ Icon buttons have aria-label
- ❓ Graph visualization is accessible
- ❓ CI pipeline has automated checks

---

## Expected Findings Pattern

Based on typical mature app audits:

| Category                  | Expected Issues                  | Severity         |
| ------------------------- | -------------------------------- | ---------------- |
| Color Contrast            | 0-2 (Phase 1 fixed these)        | N/A or HIGH      |
| Missing aria-label        | 8-12 (icon buttons)              | CRITICAL         |
| Missing DialogDescription | 2-5 (modals)                     | HIGH             |
| Form label issues         | 3-6 (unassociated labels)        | HIGH             |
| Tab order problems        | 2-4 (nested modals, focus trap)  | HIGH             |
| Heading hierarchy         | 1-2 (skipped levels)             | MEDIUM           |
| Focus visibility          | 2-3 (insufficient contrast/size) | HIGH             |
| Graph accessibility       | 1 big issue or 0                 | CRITICAL or PASS |
| **Total**                 | **20-35 issues**                 | Mixed            |

---

## Test Environment Setup (Required)

**Before starting any task, configure your environment:**

```bash
# 1. Clone / pull latest dev branch
git checkout dev && git pull

# 2. Install dependencies
npm ci

# 3. Start app in dev mode
npm run dev
# Note the port: http://localhost:XXXX

# 4. Verify all 6 key pages load (no 404/500 errors)
# In browser, visit:
#   http://localhost:XXXX/contacts → 200 OK
#   http://localhost:XXXX/contacts/1 (any real ID) → 200 OK
#   http://localhost:XXXX/graph → 200 OK
#   http://localhost:XXXX/settings → 200 OK
#   http://localhost:XXXX/suggestions → 200 OK (if feature-flagged, note "gated")
#   Cmd+K on any page → command palette opens

# 5. Test in BOTH light and dark modes
# Settings → Appearance → toggle Light/Dark
# Verify colors readable in each mode

# 6. Clear browser cache (DevTools Settings → Network conditions → Disable cache)
```

**Test in multiple screen sizes (before starting):**

- Default (1920×1080)
- Tablet (768×1024)
- Mobile (375×667)

Use Chrome DevTools → Device toolbar (Cmd+Shift+M) to test.

---

## Before You Start: Sanity Checks

✅ **Phase 1 WCAG audit approved** — All 4 color fixes committed to PR #771  
✅ **Design system finalized** — No more token conflicts  
✅ **PersonalFlow running locally** — You can access `/contacts`, `/graph`, etc.  
✅ **Chrome + DevTools ready** — F12 opens DevTools smoothly  
✅ **Time blocked** — 2-3 hours/day for next 2 weeks  
✅ **Test environment configured** — All 6 key pages load, light/dark modes work

If any of these are false, pause here and resolve first.

---

## Documentation Template + Conflict Resolution

Each audit task (10-16) will produce a similar structure:

```markdown
# [Task Name] Audit Results

**Date:** [today]  
**Auditor:** [you]  
**Time Logged:** [see tracker below]  
**Status:** ✅ COMPLETE / ⏳ IN PROGRESS / ⚠️ BLOCKED

---

## Summary

[One-paragraph: how many issues found, severity breakdown, blockers if any]

---

## Results Table

| Page      | Component | Issue | Severity | Fix Est. | Notes                     | Screenshot |
| --------- | --------- | ----- | -------- | -------- | ------------------------- | ---------- |
| /contacts | …         | …     | CRITICAL | 1.5 hrs  | [Decision tree reasoning] | link       |

**Notes column fields:**

- Why this severity (trace decision tree)
- Tool that found it (Lighthouse/axe/manual/VoiceOver)
- File path (if known) or component name for devs
- Conflicts with other findings (see Conflict Resolution below)

---

## Conflict Resolution

**If this audit contradicts a prior finding:**

- Lighthouse says: "✓ Contrast OK" but eyes say: "Hard to read"
  - **Resolution:** Record both. Mark "NEEDS HUMAN REVIEW" and escalate to Day 21 synthesis.
- axe says: "Missing aria-label" but VoiceOver announces correctly
  - **Resolution:** axe is pedantic; VoiceOver is ground truth. Mark severity one level lower.
- Page works in light mode, breaks in dark mode
  - **Resolution:** Record both. Severity depends on which mode is primary (see design-system.md).

---

## Next Steps

[Recommended remediation actions, estimated effort, blockers]
```

**Time Tracker Template** (add to each task file):

```markdown
## Time Logged

| Day | Task                    | Planned | Actual       | Notes                    |
| --- | ----------------------- | ------- | ------------ | ------------------------ |
| 1   | Setup + Lighthouse scan | 1.0 hr  | 1.25 hrs     | Tool install took 15 min |
| 2   | axe DevTools            | 1.5 hrs | —            | ⏳ In progress           |
| —   | **Subtotal**            | —       | **1.25 hrs** | —                        |

**Blockers & Delays:**

- Lighthouse timed out on /graph, switched to axe-only (noted in results)
```

---

## Timeline at a Glance

```
Week 1
  Mon-Tue: Component audit (Lighthouse, axe) — Task #10
  Wed-Thu: Keyboard navigation — Task #11
  Fri: Begin screen reader testing — Task #12

Week 2
  Mon-Wed: Screen reader testing (VoiceOver/NVDA) — Task #12
  Thu: Dialog/icon audit — Tasks #13-14
  Fri: Graph assessment — Task #15

Week 3
  Mon-Tue: CI/CD setup — Task #16
  Wed: Synthesis & prioritization
  Thu-Fri: Buffer / begin remediation
```

---

## Success Criteria

✅ **All 6 key pages scanned** with Lighthouse + axe  
✅ **All components tested with keyboard** (Tab, Escape, Arrow keys, Cmd+K)  
✅ **Screen reader audit completed** (VoiceOver on Mac, NVDA optional)  
✅ **7 audit documents completed** (one per task)  
✅ **Issues prioritized by severity** (critical → high → medium → low)  
✅ **Remediation list ready** for Phase 2 implementation

---

## Next: Task #10

Ready to start? Open `component-audit-setup.md` for step-by-step execution guide.

**Your immediate action:**

1. Install axe DevTools extension (5 min)
2. Open PersonalFlow on `/contacts`
3. Run Lighthouse scan (5 min)
4. Screenshot results
5. Record in audit table

Go! 🚀
