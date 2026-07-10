# Task: Add a `name_prefix` blocking key for contacts

You are working in the PersonalFLOW codebase (Electron + TypeScript CRM). The
file `blockingKeys.ts` builds deduplication **blocking keys** — coarse buckets
used to partition records before the expensive O(n²) pairwise comparison. Its
full current source is provided as context below.

## Problem

The deduplication config lists `name_prefix` as a supported contact blocking
key, but `blockingKeys.ts` never implements it — contacts currently only get
`email_domain`, `phone_area`, and `lastname_initial` keys. `lastname_initial`
(one letter) is too coarse; a `name_prefix` (first three letters of the surname)
groups near-identical surnames like "Schmidt" and "Schmitt" together while
keeping unrelated names apart.

## What to do

1. Add an exported function
   `generateNamePrefixBlockingKeys(properties: Record<string, unknown>): string[]`
   that emits a single key `name_prefix:<first 3 letters of the last name,
lowercased>`:
   - Reads the last name from `properties.last_name` **or** `properties.lastName`
     (snake_case or camelCase).
   - Surnames shorter than 3 characters use the whole (lowercased) name.
   - Emits `[]` when there is no last name.
   - `"Schmidt"` → `["name_prefix:sch"]`; `"Li"` → `["name_prefix:li"]`.
2. Wire it into `generateBlockingKeys(entity, 'Contact')` so contacts also get
   the `name_prefix` key, **in addition to** the existing keys (do not remove
   any).

## Constraints

- Edit **only** `blockingKeys.ts`. No new files or dependencies.
- Keep every existing exported function and its behaviour intact.
- Match the existing `key:value` string format and code style.
- You are NOT given the test suite; infer exact expectations from the spec above.

## Output format

Return **only** the complete, updated content of `blockingKeys.ts`:

````
=== FILE: blockingKeys.ts ===
​```ts
<the entire updated file>
​```
````

The context file `blockingKeys.ts` follows.
