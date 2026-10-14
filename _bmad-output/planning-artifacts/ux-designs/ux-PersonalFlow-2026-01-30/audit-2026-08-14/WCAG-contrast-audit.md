# WCAG 2.1 AA Contrast Audit — PersonalFlow

**Date:** 2026-08-14  
**Scope:** All color pairs from consolidated design-system.md  
**Standard:** WCAG 2.1 AA (4.5:1 text, 3:1 UI components, 3:1 focus rings)  
**Status:** ⏳ PENDING VERIFICATION (use WebAIM, Stark, or similar tool)

---

## How to Verify

1. **Use WCAG Contrast Checker:**
   - **WebAIM:** https://webaim.org/resources/contrastchecker/
   - **Stark Plugin:** https://www.getstark.co/ (Figma, VS Code)
   - **WCAG Color Contrast Analyzer:** https://www.tpgi.com/color-contrast-checker/

2. **For each pair below:**
   - Enter foreground color (hex or HSL)
   - Enter background color (hex or HSL)
   - Check contrast ratio
   - Update ✓ or ✗ in Status column
   - Record actual ratio in Result column

3. **If ratio fails (below target):**
   - Adjust foreground lightness or saturation
   - Test alternative
   - Document new value in "Fix" column

---

## Primary Text on Background

**Target:** 4.5:1 (AA standard for text)

| Layer      | Foreground           | Background           | Light/Dark | Target | Status | Result | Fix |
| ---------- | -------------------- | -------------------- | ---------- | ------ | ------ | ------ | --- |
| Foreground | `hsl(220, 15%, 10%)` | `hsl(0, 0%, 100%)`   | Light      | 4.5:1  | ⏳     | —      | —   |
| Foreground | `hsl(0, 0%, 95%)`    | `hsl(220, 15%, 8%)`  | Dark       | 4.5:1  | ⏳     | —      | —   |
| Muted-FG   | `hsl(220, 10%, 45%)` | `hsl(220, 10%, 96%)` | Light      | 4.5:1  | ⏳     | —      | —   |
| Muted-FG   | `hsl(220, 10%, 55%)` | `hsl(220, 15%, 12%)` | Dark       | 4.5:1  | ⏳     | —      | —   |

---

## Semantic Colors (Text)

**Target:** 4.5:1 (AA standard for status text)

| Color   | Foreground           | Background          | Light/Dark | Target | Status | Result | Fix |
| ------- | -------------------- | ------------------- | ---------- | ------ | ------ | ------ | --- |
| Success | `hsl(142, 70%, 40%)` | `hsl(0, 0%, 100%)`  | Light      | 4.5:1  | ⏳     | —      | —   |
| Success | `hsl(142, 70%, 50%)` | `hsl(220, 15%, 8%)` | Dark       | 4.5:1  | ⏳     | —      | —   |
| Warning | `hsl(38, 90%, 50%)`  | `hsl(0, 0%, 100%)`  | Light      | 4.5:1  | ⏳     | —      | —   |
| Warning | `hsl(38, 90%, 55%)`  | `hsl(220, 15%, 8%)` | Dark       | 4.5:1  | ⏳     | —      | —   |
| Error   | `hsl(0, 70%, 50%)`   | `hsl(0, 0%, 100%)`  | Light      | 4.5:1  | ⏳     | —      | —   |
| Error   | `hsl(0, 70%, 55%)`   | `hsl(220, 15%, 8%)` | Dark       | 4.5:1  | ⏳     | —      | —   |

---

## Primary Interactive Elements (Buttons, Links, UI)

**Target:** 3:1 (AA standard for UI components)

| Component      | Foreground           | Background           | Light/Dark | Target | Status | Result | Fix |
| -------------- | -------------------- | -------------------- | ---------- | ------ | ------ | ------ | --- |
| Primary Button | `hsl(222, 47%, 50%)` | `hsl(220, 10%, 96%)` | Light      | 3:1    | ⏳     | —      | —   |
| Primary Button | `hsl(222, 47%, 60%)` | `hsl(220, 15%, 12%)` | Dark       | 3:1    | ⏳     | —      | —   |
| Primary Hover  | `hsl(222, 47%, 45%)` | `hsl(220, 10%, 96%)` | Light      | 3:1    | ⏳     | —      | —   |
| Primary Hover  | `hsl(222, 47%, 65%)` | `hsl(220, 15%, 12%)` | Dark       | 3:1    | ⏳     | —      | —   |

---

## Semantic UI Components

**Target:** 3:1 (AA standard for UI components)

| Status         | Foreground           | Background           | Light/Dark | Target | Status | Result | Fix |
| -------------- | -------------------- | -------------------- | ---------- | ------ | ------ | ------ | --- |
| Success Button | `hsl(142, 70%, 40%)` | `hsl(142, 50%, 95%)` | Light      | 3:1    | ⏳     | —      | —   |
| Success Button | `hsl(142, 70%, 50%)` | `hsl(142, 30%, 15%)` | Dark       | 3:1    | ⏳     | —      | —   |
| Warning Button | `hsl(38, 90%, 50%)`  | `hsl(38, 60%, 95%)`  | Light      | 3:1    | ⏳     | —      | —   |
| Warning Button | `hsl(38, 90%, 55%)`  | `hsl(38, 40%, 15%)`  | Dark       | 3:1    | ⏳     | —      | —   |
| Error Button   | `hsl(0, 70%, 50%)`   | `hsl(0, 50%, 95%)`   | Light      | 3:1    | ⏳     | —      | —   |
| Error Button   | `hsl(0, 70%, 55%)`   | `hsl(0, 30%, 15%)`   | Dark       | 3:1    | ⏳     | —      | —   |

---

## Focus Rings

**Target:** 3:1 (AA standard for focus indicators)

| Component  | Ring                 | Background           | Light/Dark | Target | Status | Result | Fix |
| ---------- | -------------------- | -------------------- | ---------- | ------ | ------ | ------ | --- |
| Focus Ring | `hsl(222, 47%, 50%)` | `hsl(0, 0%, 100%)`   | Light      | 3:1    | ⏳     | —      | —   |
| Focus Ring | `hsl(222, 47%, 60%)` | `hsl(220, 15%, 8%)`  | Dark       | 3:1    | ⏳     | —      | —   |
| Focus Ring | `hsl(222, 47%, 50%)` | `hsl(220, 10%, 96%)` | Light      | 3:1    | ⏳     | —      | —   |
| Focus Ring | `hsl(222, 47%, 60%)` | `hsl(220, 15%, 12%)` | Dark       | 3:1    | ⏳     | —      | —   |

---

## Accent & Secondary Components

**Target:** 3:1 (AA standard for UI components)

| Component | Foreground           | Background           | Light/Dark | Target | Status | Result | Fix |
| --------- | -------------------- | -------------------- | ---------- | ------ | ------ | ------ | --- |
| Accent    | `hsl(262, 50%, 55%)` | `hsl(262, 30%, 95%)` | Light      | 3:1    | ⏳     | —      | —   |
| Accent    | `hsl(262, 50%, 65%)` | `hsl(262, 30%, 15%)` | Dark       | 3:1    | ⏳     | —      | —   |
| Border    | `hsl(220, 10%, 90%)` | `hsl(0, 0%, 100%)`   | Light      | 3:1    | ⏳     | —      | —   |
| Border    | `hsl(220, 15%, 18%)` | `hsl(220, 15%, 8%)`  | Dark       | 3:1    | ⏳     | —      | —   |

---

## Graph Visualization Colors

**Target:** 3:1 (AA standard for UI components — graph elements are interactive)

### Node Colors (on white/dark backgrounds)

| Node Type | Color                | Light BG | Dark BG | Light Target | Dark Target | Light Status | Light Result | Dark Status | Dark Result |
| --------- | -------------------- | -------- | ------- | ------------ | ----------- | ------------ | ------------ | ----------- | ----------- |
| Contact   | `hsl(222, 47%, 55%)` | ⏳       | ⏳      | 3:1          | 3:1         | —            | —            | —           | —           |
| Company   | `hsl(142, 50%, 45%)` | ⏳       | ⏳      | 3:1          | 3:1         | —            | —            | —           | —           |
| Email     | `hsl(38, 70%, 50%)`  | ⏳       | ⏳      | 3:1          | 3:1         | —            | —            | —           | —           |
| Event     | `hsl(262, 50%, 55%)` | ⏳       | ⏳      | 3:1          | 3:1         | —            | —            | —           | —           |

### Edge Colors (on graph canvas)

| Edge Type    | Color                | Canvas BG         | Target | Status | Result | Fix |
| ------------ | -------------------- | ----------------- | ------ | ------ | ------ | --- |
| Default Edge | `hsl(220, 10%, 70%)` | White/Dark canvas | 3:1    | ⏳     | —      | —   |
| Strong Edge  | `hsl(222, 47%, 50%)` | White/Dark canvas | 3:1    | ⏳     | —      | —   |

---

## High-Risk Pairs (Likely to Fail)

Based on typical contrast patterns, these pairs are **highest risk** and should be verified first:

1. **Muted-foreground on Muted** — Secondary text on secondary background (borderline)
2. **Warning/Error on Light** — Yellow and red on white (saturated hues, lower value)
3. **Graph node colors** — Medium-saturation hues may not contrast with white/dark backgrounds
4. **Border on backgrounds** — Light borders especially risky

---

## Verification Checklist

- [ ] **WebAIM tool open** at https://webaim.org/resources/contrastchecker/
- [ ] **Primary text pairs** (Foreground/Muted-FG) verified — should all pass (dark text on light)
- [ ] **Semantic colors (Success/Warning/Error)** verified — likely pass on white, dark
- [ ] **Primary button** verified — should pass (navy on light gray)
- [ ] **Semantic buttons** verified — likely failures, may need adjustments
- [ ] **Focus rings** verified — should pass (navy ring, good contrast)
- [ ] **Graph colors** verified — **highest risk**, may need adjustments
- [ ] **Border on background** verified — light borders may fail

---

## Results Summary

| Category       | Total Pairs  | Pass | Fail | Status         |
| -------------- | ------------ | ---- | ---- | -------------- |
| Primary Text   | 4            | —    | —    | ⏳             |
| Semantic Text  | 6            | —    | —    | ⏳             |
| Interactive UI | 6            | —    | —    | ⏳             |
| Focus Rings    | 4            | —    | —    | ⏳             |
| Graph Colors   | 6            | —    | —    | ⏳             |
| **TOTAL**      | **26 pairs** | —    | —    | **⏳ PENDING** |

---

## If Failures Found

**For each failure, follow this fix process:**

1. **Identify the problem:**
   - Text on wrong contrast background?
   - UI component on wrong contrast surface?
   - Graph element indistinguishable from background?

2. **Choose fix strategy:**
   - **Adjust foreground lightness** (safest): change L in HSL
   - **Adjust background lightness**: change surface color instead
   - **Swap colors**: use alternative color from palette
   - **Add border/outline**: separate element from background via stroke

3. **Test alternatives:**
   - Adjust by ±5% lightness at a time
   - Retest with contrast checker
   - Ensure dark mode still works

4. **Document:**
   - Record new color value
   - Update design-system.md
   - Flag for implementation review

---

## Example: If Warning Fails

**Initial:** `hsl(38, 90%, 50%)` on `hsl(0, 0%, 100%)` might be 2.5:1 (FAIL)

**Fix options:**

- Darken warning: `hsl(38, 90%, 40%)` — test contrast
- Or: `hsl(38, 70%, 45%)` — reduce saturation, darken
- Or: Use orange from chart palette: `#E6762D` (darker orange)

**Then retest** and update design-system.md if successful

---

## Next Steps

1. **This week:** Run all 26 color pairs through WebAIM contrast checker
2. **Record results** in Status/Result columns above
3. **Fix any failures** using methodology above
4. **Update design-system.md** with corrected values
5. **Mark Task #3 completed** with audit results
6. **Unblock Tasks #10-16** (Phase 2 accessibility audit)

**Estimated effort:** 2-3 hours (1 hour testing, 1-2 hours fixes if needed)

---

## Resources

- **WebAIM Contrast Checker:** https://webaim.org/resources/contrastchecker/
- **WCAG 2.1 Contrast Requirements:** https://www.w3.org/WAI/WCAG21/Understanding/contrast-minimum.html
- **Stark Plugin** (visual testing in design tools): https://www.getstark.co/
- **Color Blind Simulator:** https://www.color-blindness.com/ (test after contrast fixes)
