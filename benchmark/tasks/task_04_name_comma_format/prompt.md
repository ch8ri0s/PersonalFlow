# Task: Support "Lastname, Firstname" in NameNormalizer.parseFullName

You are working in the PersonalFLOW codebase (Electron + TypeScript CRM). The
file `Name.ts` contains `NameNormalizer`, a pure class for match-normalizing
person names. Its full current source is provided as context below.

## Problem

`parseFullName` only understands space-delimited `First [Middle...] Last` order.
When a name arrives in **comma format** — `"Lastname, Firstname"` — the comma is
left attached and the parse is wrong. Example: `parseFullName('Garcia, Jose')`
currently returns a `firstName` of `"garcia,"`.

## What to do

Make `parseFullName` detect the comma format and parse it as
`Lastname, Firstname [Middle...]`:

- The text **before** the first comma is the last name.
- The text **after** the comma is the first name, followed by optional middle
  names.
- Both sides still go through the normal normalization (lowercasing, title
  stripping, accent folding, whitespace collapsing) that the class already
  applies.

Expected examples (all fields normalized/lowercased as this class does):

- `parseFullName('Garcia, Jose')` → `{ firstName: 'jose', lastName: 'garcia', middleNames: [] }`
- `parseFullName('van der Berg, Jan Willem')` → `{ firstName: 'jan', lastName: 'van der berg', middleNames: ['willem'] }`
- `parseFullName('García, Dr. José')` → `{ firstName: 'jose', lastName: 'garcia', middleNames: [] }`

Names **without** a comma must parse exactly as they do today (unchanged
behaviour), and the returned shape is always `{ firstName, lastName, middleNames }`.

## Constraints

- Edit **only** `Name.ts`. No new files or dependencies.
- Keep the class pure and preserve every other method and all current
  non-comma behaviour.
- Follow the file's existing style.
- You are NOT given the test suite; infer exact expectations from the spec above.

## Output format

Return **only** the complete, updated content of `Name.ts`:

````
=== FILE: Name.ts ===
​```ts
<the entire updated file>
​```
````

The context file `Name.ts` follows.
