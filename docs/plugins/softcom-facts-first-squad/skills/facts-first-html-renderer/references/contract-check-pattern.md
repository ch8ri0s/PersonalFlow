# Pattern: contract-check report

Render mapping for the contract-check skill's MD output.

## Inputs

The MD report from the `contract-check` skill, which contains:

1. A header with the source doc name.
2. A markdown table with columns `#`, `Statement`, `Tag`, `Verification method / Note`.
3. A "Totals" block (counts of facts / commentary / deleted, verification distribution).
4. A "Red flags" block (optional, list).
5. A "Commentary" section (optional, list).
6. A "Removed during contract-check" section (optional, list).

## Output structure (mapped into the `<main>` of `base-template.html`)

```
┌──────────────────────────────────────────────┐
│ Summary panel                                │  ← stat grid from "Totals"
├──────────────────────────────────────────────┤
│ Red-flag panel (only if any)                 │  ← from "Red flags" list
├──────────────────────────────────────────────┤
│ Section: Tagged statements                   │
│   Sortable table (component #4)              │  ← from MD table
├──────────────────────────────────────────────┤
│ Section: Verification distribution           │
│   Inline horizontal-bar list                 │  ← from "Verification" line
├──────────────────────────────────────────────┤
│ Section: Commentary (collapsible)            │  ← from MD commentary section
├──────────────────────────────────────────────┤
│ Section: Removed (collapsible)               │  ← from MD removed section
└──────────────────────────────────────────────┘
```

## Mapping rules

### Summary panel

Render four stats. Use the four counts from the MD "Totals" block:

| Stat label  | Value (count)         | Class                                      |
| ----------- | --------------------- | ------------------------------------------ |
| Facts       | `<facts count>`       | `ok` if facts ≥ 80% of total, else neutral |
| Commentary  | `<commentary count>`  | neutral                                    |
| Deleted     | `<deleted count>`     | `warn` if > 25% of original, else neutral  |
| Red flags   | `<red flags count>`   | `err` if > 0, else `ok` showing "0"        |

### Red-flag panel

Render only if the MD report contains at least one red flag. List items verbatim from the MD. Limit to 6 visible — overflow goes into a collapsible "+ N more" tail.

### Tagged statements table

One row per MD table row. Use the `data-sortable` table component. Cell mapping:

- `#` → `td.num`
- Statement → `td.stmt`
- Tag → `<span class="tag tag-{fact|commentary|delete}">{tag}</span>` (the badge component)
- Verification method / Note → `td.method` (use monospace styling for verification methods like `gherkin scenario`, `openapi contract test`)

### Verification distribution

Render as an inline horizontal stack of small chips with counts. Use neutral colors — this is descriptive, not evaluative.

```html
<div class="meta-strip">
  <span><strong>Distribution:</strong></span>
  <span>gherkin · 6</span>
  <span>openapi · 3</span>
  <span>schema · 2</span>
  <span>axe-core · 1</span>
  <span>performance · 1</span>
  <span>log scanner · 1</span>
</div>
```

### Commentary section (collapsible)

If the MD has a `## Commentary` section, render as a `<details>` collapsible. Default closed. Each MD bullet becomes an `<li>` inside the collapsible.

### Removed section (collapsible)

Same treatment as Commentary. Title: `Removed during contract-check (N items)`.

## Special-case rules

- **Empty report.** If the MD has no statements, render a single card saying "Source document is empty or has no tagged statements." Do not render empty tables.
- **All-green report.** If 100% of statements are `→ fact` and no red flags, the summary panel uses `ok` color for the Facts stat and renders a thin green band at the top of the page (CSS class to be added — for now, keep neutral).
- **Drift mode.** When the `contract-check` skill is run in drift-detection mode, the MD report contains an additional "Drift points" section. Render this as a red-flag panel labeled "Drift points · N" with each item being a same-commit fix requirement (THE NON-NEGOTIABLE — surface this prominently).

## Filename convention

Source MD: `docs/slices/<slice>/contract-check-report.md`
Rendered HTML: `docs/slices/<slice>/contract-check-report.html`

The header's `MD source` link points to the relative MD path.

## When to invoke

The `contract-check` skill should automatically invoke this renderer at the end of its workflow, producing both MD and HTML side-by-side. Users can also invoke the renderer manually on any existing contract-check MD report.
