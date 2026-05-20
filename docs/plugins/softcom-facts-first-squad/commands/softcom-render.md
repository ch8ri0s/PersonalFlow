---
description: Render any Facts-First MD report as a Softcom-branded, self-contained HTML view
argument-hint: "<path-to-md-report>  [optional: tribe override — egov | energy | mobility | personalflow]"
---

The user wants to render a Facts-First markdown report as a Softcom-branded HTML view. Invoke the `facts-first-html-renderer` skill.

**Parse `$ARGUMENTS`:**

- First token: a path to the canonical MD source (contract-check report, PR DoD checklist, drift report, etc.).
- Optional second token: a Tribe override (`egov` / `energy` / `mobility` / `personalflow`) — otherwise auto-detect from a `Tribe:` field in the MD's metadata or from the slice's `frame.md`.

**If no path is provided,** ask: *"Which MD file should I render? Or paste the report directly."* and stop.

**Then render per `skills/facts-first-html-renderer/SKILL.md`:**

1. **Identify the report type** — pick the matching pattern from `references/<type>-pattern.md`. Default to `contract-check-pattern.md` for contract-check / drift reports, `pr-dod-pattern.md` for PR DoD checklists, or `base-template.html` only when nothing fits.
2. **Identify the Tribe** — default Softcom Red `#e83834`, override per Tribe (`egov #746d69`, `energy #476146`, `mobility #142850`, `personalflow #3b5bdb`). Set the `data-tribe` attribute on `<html>`.
3. **Render the HTML** — load `references/base-template.html` and the pattern file. Substitute the content blocks from the MD into the template. **Generate the HTML directly — do not use a third-party MD parser.**
4. **Save both files together** — `<report-name>.md` (canonical, never edited) and `<report-name>.html` (generated companion) side-by-side in the slice folder.
5. **Show the header metadata** — report name, slice, Tribe, generation timestamp, link to MD source.

**Hard rules to enforce:**

- Single self-contained HTML file. Inline CSS. Inline SVG logo. No external scripts, no CDN, no remote fonts.
- The HTML carries a visible link to its canonical MD source at the top.
- Accessibility AA (sufficient contrast, semantic HTML, focusable controls). The renderer must not violate the plugin's own accessibility no-go.

**End with:** the `computer://` path to the saved HTML file, and a reminder: *"The MD is canonical. If you spot an issue, fix the MD and re-run `/softcom-render` — never edit the HTML directly."*
