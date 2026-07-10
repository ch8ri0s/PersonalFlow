# Task: Extend LinkedIn headline parsing (i18n connectors + middot noise)

You are working in the PersonalFLOW codebase (Electron + TypeScript CRM). The
file `parsing.ts` holds the pure LinkedIn profile-parsing helpers, including
`parseHeadline`, which splits a headline string into `{ jobTitle, company }` by
matching separator patterns. Its full current source is provided as context
below.

## What to do

Extend `parseHeadline` in two ways, without breaking any existing behaviour:

1. **Localized "at" connectors.** In addition to the English `at` and `@`,
   recognize the French `chez` and the German `bei` as job-title/company
   separators (same tier and case-insensitivity as `at`). Examples:
   - `'Directeur Technique chez Acme'` → `{ jobTitle: 'Directeur Technique', company: 'Acme' }`
   - `'Ingenieur bei Siemens'` → `{ jobTitle: 'Ingenieur', company: 'Siemens' }`

2. **Trailing middot noise.** LinkedIn often appends ` · <extra>` segments to a
   headline (e.g. `· Remote`, `· 500+ connections`, a city). Parse only the
   portion **before** the first `·` middot separator, discarding the rest.
   Examples:
   - `'Software Engineer at Acme · Remote'` → `{ jobTitle: 'Software Engineer', company: 'Acme' }`
   - `'Founder · Angel Investor'` → `{ jobTitle: 'Founder', company: '' }`
   - `'Ingenieur bei Siemens · Zürich'` → `{ jobTitle: 'Ingenieur', company: 'Siemens' }`

All existing patterns and outcomes must stay exactly the same (`at`, `@`,
single `|`, single `-`, `, `, multi-separator "list" headlines that return
the whole string as the job title, and the no-separator fallback). Other exports
in the file (e.g. `splitName`, `cleanLinkedInUrl`) must be unchanged.

## Constraints

- Edit **only** `parsing.ts`. No new files or dependencies.
- Keep every function pure (string-in, string-out; no `document`).
- Follow the file's existing style (the strategy-table structure is there for a
  reason — prefer extending it as data).
- You are NOT given the test suite; infer exact expectations from the spec above.

## Output format

Return **only** the complete, updated content of `parsing.ts`:

````
=== FILE: parsing.ts ===
​```ts
<the entire updated file>
​```
````

The context file `parsing.ts` follows.
