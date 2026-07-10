# Task: Add `EmailNormalizer.isSameInbox(email1, email2)`

You are working in the PersonalFLOW codebase (Electron + TypeScript CRM). The
file `Email.ts` contains `EmailNormalizer`, a pure class used by the contact
deduplication pipeline. Its full current source is provided as context below.

## What to do

Add a new public method to `EmailNormalizer`:

```ts
isSameInbox(email1: string, email2: string): boolean
```

It returns `true` when the two addresses route to the **same mailbox**, applying
these rules:

- Lowercase and trim both addresses (case- and whitespace-insensitive).
- Always strip a `+alias` from the local part (`x+tag@d.com` → `x@d.com`),
  regardless of the instance's `stripAliases` option.
- For **Gmail-family** domains (`gmail.com`, `googlemail.com`): dots in the local
  part are NOT significant (`a.b@gmail.com` == `ab@gmail.com`), and the domain is
  canonicalized so `googlemail.com` and `gmail.com` are equivalent.
- For **all other** domains: dots in the local part ARE significant
  (`a.b@outlook.com` != `ab@outlook.com`).
- Return `false` if either argument is empty, not a string, or has no valid
  `@` (e.g. `"notanemail"`, `""`, `"@a.com"`).

Reuse the class's existing domain/alias constants where appropriate.

## Constraints

- Edit **only** `Email.ts`. No new files or dependencies.
- Keep the class pure and preserve every existing method and behaviour.
- Follow the file's existing style.
- You are NOT given the test suite; infer exact expectations from the spec above.

## Output format

Return **only** the complete, updated content of `Email.ts`:

````
=== FILE: Email.ts ===
​```ts
<the entire updated file>
​```
````

The context file `Email.ts` follows.
