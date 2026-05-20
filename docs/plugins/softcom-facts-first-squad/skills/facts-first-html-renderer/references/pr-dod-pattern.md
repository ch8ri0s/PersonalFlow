# Pattern: PR DoD checklist

Render mapping for the `pr-description.md` template — used when a squad wants to share the PR's facts dashboard outside the review tool (client readout, audit pack, internal status sync).

## Inputs

The filled-in `pr-description.md` template, which contains:

1. Header block (slice name, Tribe, frame link, contract link, appetite/spent, CI link).
2. "Facts now green" section with sub-sections: Acceptance scenarios, Contract, No-gos.
3. "Out of scope" section.
4. "Contract changes" section (mandatory per THE NON-NEGOTIABLE).
5. "Reviewer checklist" section.

## Output structure (mapped into the `<main>` of `base-template.html`)

```
┌──────────────────────────────────────────────┐
│ Summary panel (4 stats)                      │
│   Facts green · Facts red · No-gos · Time   │
├──────────────────────────────────────────────┤
│ Red-flag panel (only if any red)             │  ← contract-changes mandatory items not ticked
├──────────────────────────────────────────────┤
│ Section: Acceptance scenarios                │
│   Checklist (component #5)                   │
├──────────────────────────────────────────────┤
│ Section: Contract                            │
│   Checklist                                  │
├──────────────────────────────────────────────┤
│ Section: No-gos (six universal categories)   │
│   Checklist with Tribe-specific check names  │
├──────────────────────────────────────────────┤
│ Section: Out of scope (collapsible)          │
├──────────────────────────────────────────────┤
│ Section: Contract changes (mandatory)        │
│   Checklist + paired-commit links            │
├──────────────────────────────────────────────┤
│ Section: Reviewer checklist (collapsible)    │
└──────────────────────────────────────────────┘
```

## Mapping rules

### Summary panel

Four stats. Compute from the checklist rows:

| Stat        | Value                                  | Class                       |
| ----------- | -------------------------------------- | --------------------------- |
| Facts green | count of `[x]` rows                    | `ok`                        |
| Facts red   | count of `[ ]` rows                    | `err` if > 0, else `ok`     |
| No-gos      | "N/M" where N=green no-gos, M=total 6  | `ok` if N=6, else `err`     |
| Time        | "Spent / Appetite" (e.g. "2.5 / 3 d")  | `warn` if over appetite     |

### Red-flag panel

Render only if any of these are true (THE NON-NEGOTIABLE enforcement):

- Contract diff exists but no paired contract-test change linked.
- "Spec / PRD / plan reflects what this PR actually does" is not ticked.
- "No spec update follow-up ticket exists" is not ticked.
- Any no-go category is not ticked.

Each red-flag item names the unmet condition and the action required.

### Checklists

Use component #5 (DoD checklist row). Mapping of MD checkbox state to CSS class:

| MD source            | CSS class    | Glyph |
| -------------------- | ------------ | ----- |
| `[x]` or `[X]`       | `check.ok`   | `x`   |
| `[ ]`                | `check.red`  | `·`   |
| `N/A` text or `[-]`  | `check.na`   | `–`   |

Each checklist row carries:

- The `label` from the bullet text (with `<code>` for scenario / endpoint names preserved).
- An optional `meta` showing the CI link, observed value, or commit hash if present in the MD.

### Out of scope / Reviewer checklist

Render as collapsible (`<details>`). Both default closed.

### Contract changes section

This is the section that enforces THE NON-NEGOTIABLE. Render it with a thin accent-colored border on the card to draw the eye, and surface its red-flag conditions in the panel at the top of the page.

## Special cases

- **First-version slice (no contract diff).** Render "Backward compatibility — N/A (first version)" using `check.na`.
- **All-green PR.** Summary panel shows all `ok`; the page has no red-flag panel; the accent bar under the title turns to the Tribe color (no Softcom Red shown anywhere except the logo dot).

## Filename convention

Source MD: kept inside the PR description on the host (GitHub/GitLab) — NOT in the repo.
Rendered HTML (for external sharing): `dist/pr-reports/<slice-name>.html` or generated ad-hoc to the outputs folder.

The header's `MD source` link can point to the PR URL on GitHub/GitLab.

## When to invoke

Manually, when the squad needs to share a PR's facts dashboard with a non-engineer audience — a client steering committee, an audit team, a partner readout. The PR itself stays MD (because the host renders it natively); the HTML is the export.
