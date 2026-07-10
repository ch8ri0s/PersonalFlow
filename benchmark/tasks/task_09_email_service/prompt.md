# Task: Implement ContactEmailService

You are working in the PersonalFLOW codebase (Electron + TypeScript CRM). Backend
services return a `ServiceResult` envelope, use `snake_case` fields, and do
soft-deletes (rows carry `is_current` and `deleted_at`). Implement the email
service on top of the provided repository.

You are given two read-only context files: `serviceResult.ts`
(`ServiceResult<T>` + `ServiceResultBuilder`) and `emailRepository.ts`
(`EmailRepository` + the `EmailRow` shape). **Do not edit them.** Create a new
file `emailService.ts`.

## What to build

Export a class `ContactEmailService` constructed with an `EmailRepository`
instance, with three methods that always return a `ServiceResult` (use
`ServiceResultBuilder.success` / `.error`):

- `addEmail(contactId: string, address: string, options?: { isPrimary?: boolean }): ServiceResult<EmailRow>`
  - Error if `contactId` is falsy.
  - Normalize `address` (trim + lowercase). Error if the result is empty or does
    not contain `@`.
  - Error if the same normalized address already exists as a **current**
    (`is_current && !deleted_at`) email for that contact.
  - `isPrimary` defaults to `false`. If `true`, first demote every other current
    email of that contact (`is_primary = false`) via the repository, then insert
    the new row as primary.
  - On success return the inserted `EmailRow`.

- `listCurrentEmails(contactId: string): ServiceResult<EmailRow[]>`
  - Return only current (`is_current && !deleted_at`) rows, sorted primary-first
    then by `address` ascending.

- `removeEmail(id: string, deletedAt: string): ServiceResult<{ id: string }>`
  - Error if the id is unknown or the row is already not current / deleted.
  - Otherwise soft-delete it (`is_current = false`, `deleted_at = deletedAt`) via
    the repository and return `{ id }`.

Mutate persisted rows only through the repository's methods (`insert`, `update`);
`findByContact`/`findById` return copies.

## Constraints

- Create **only** `emailService.ts`. Import from `./serviceResult` and
  `./emailRepository`. No other dependencies. Do not edit the context files.
- Use `snake_case` for the row fields (as defined by `EmailRow`).
- Follow the codebase style (SPDX header, JSDoc, explicit types).
- You are NOT given the test suite; infer exact expectations from the spec above.

## Output format

Return **only** the complete content of the new file:

````
=== FILE: emailService.ts ===
​```ts
<the entire file>
​```
````

The read-only context files `serviceResult.ts` and `emailRepository.ts` follow.
