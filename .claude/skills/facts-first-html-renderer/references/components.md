# Component recipes

Reusable HTML fragments used by all report patterns. Each component is plain HTML referencing CSS classes defined in `base-template.html` — no JavaScript required for rendering, no external dependencies.

## 1. Summary panel (stat grid)

Always at the very top of the `<main>` content. 3-6 stats max. Use color sparingly — the `accent` value is for the headline metric, `ok` / `warn` / `err` only when carrying status meaning.

```html
<section class="summary" aria-label="Report summary">
  <div class="stat">
    <span class="label">Facts</span>
    <span class="value ok">14</span>
  </div>
  <div class="stat">
    <span class="label">Commentary</span>
    <span class="value">5</span>
  </div>
  <div class="stat">
    <span class="label">Deleted</span>
    <span class="value warn">4</span>
  </div>
  <div class="stat">
    <span class="label">Red flags</span>
    <span class="value err">3</span>
  </div>
</section>
```

## 2. Red-flag panel

Use when one or more critical issues need to surface above the fold. Placed immediately below the summary panel. Omit entirely when there are no red flags — never render an empty panel.

```html
<section class="red-flag" role="alert" aria-label="Red flags">
  <span class="label">Red flags · {{N}}</span>
  <ul>
    <li>
      3 facts use <code>manual review gate</code> — automate before merge.
    </li>
    <li>
      1 fact mentions "secure" without a check — propose: auth policy test for
      X.
    </li>
    <li>
      The spec contains no audit-trail claim — Softcom no-go category missing.
    </li>
  </ul>
</section>
```

## 3. Tag badges

Three variants — `fact`, `commentary`, `delete`. Always inline. Used in table cells and inline in prose.

```html
<span class="tag tag-fact">fact</span>
<span class="tag tag-commentary">commentary</span>
<span class="tag tag-delete">delete</span>
```

The CSS auto-prepends the icon (`✓`, `…`, `✕`) and color background. Do not add icons manually.

## 4. Report table (sortable)

The workhorse component for contract-check audits. Add `data-sortable` to enable column-header click sorting (vanilla JS in the base template handles this).

```html
<table class="report-table" data-sortable>
  <thead>
    <tr>
      <th>#</th>
      <th>Statement</th>
      <th>Tag</th>
      <th>Verification / Note</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td class="num">1</td>
      <td class="stmt">
        "Anna can issue a residence certificate in &lt;90 sec"
      </td>
      <td><span class="tag tag-fact">fact</span></td>
      <td class="method">
        gherkin scenario + performance gate (p95 &lt; 90s e2e)
      </td>
    </tr>
    <tr>
      <td class="num">2</td>
      <td class="stmt">"Citizens expect quick service"</td>
      <td><span class="tag tag-commentary">commentary</span></td>
      <td>Move to commentary. No rewrite needed.</td>
    </tr>
    <tr>
      <td class="num">3</td>
      <td class="stmt">"The code will be clean and maintainable"</td>
      <td><span class="tag tag-delete">delete</span></td>
      <td>Aspirational, no enforceable substance.</td>
    </tr>
  </tbody>
</table>
```

## 5. DoD checklist row

Use for PR DoD checklists. Each row has a colored check box, a label, and optional meta info (CI link, observed value).

```html
<ul class="checklist">
  <li>
    <span class="check ok" aria-label="green">x</span>
    <span class="label"
      >Happy path —
      <code>Anna issues a residence certificate to a known citizen</code></span
    >
    <span class="meta">CI run #4821</span>
  </li>
  <li>
    <span class="check red" aria-label="red">·</span>
    <span class="label"
      >Edge case —
      <code>Re-issue within 24h returns existing certificate</code></span
    >
    <span class="meta">not yet implemented</span>
  </li>
  <li>
    <span class="check na" aria-label="not applicable">–</span>
    <span class="label">Backward compatibility — first version, N/A</span>
  </li>
</ul>
```

## 6. Collapsible section

For commentary blocks and other content that the squad needs once but not always. Default to closed.

```html
<details>
  <summary>Commentary (5 items)</summary>
  <ul>
    <li>"Citizens expect quick service." <em>(context, not contract)</em></li>
    <li>"The audit team prefers Kafka." <em>(rationale for ADR-0002)</em></li>
  </ul>
</details>
```

## 7. Code block

Standard preformatted block, dark background per CI/CD v1. Use sparingly — most of the report should be readable prose, tables, and badges.

```html
<pre><code>POST /certificates HTTP/1.1
Content-Type: application/json

{
  "citizenId": "756.1234.5678.90",
  "reason": "rental_application"
}</code></pre>
```

## 8. Meta row (between sections)

Light divider with metadata. Use to separate a "Facts" section from a "Commentary" section without resorting to an h2.

```html
<div
  class="meta-strip"
  style="border-top: 1px solid var(--surface-border); padding-top: var(--gap-md);"
>
  <span><strong>Section:</strong> Acceptance facts</span>
  <span><strong>Items:</strong> 14</span>
</div>
```

## Anti-patterns (do not render)

- Long paragraphs of prose styled with `font-size: 24px`. The report is a scannable view, not a manifesto.
- Decorative icons that do not carry meaning. Use only `✓`, `✕`, `…` (built into the tag badges) and check marks.
- More than one red accent per page. Softcom Red is precious — reserve for the logo dot and the red-flag panel only.
- Emoji as carriers of meaning. Use the colored badges instead — they print correctly.
- Tooltips that hide critical information. If it matters, surface it.
- Animations beyond the subtle transitions defined in the base template.
