# Task: Implement the createContact IPC handler

You are working in the PersonalFLOW codebase (Electron + TypeScript CRM). IPC
handlers follow a factory pattern: a thin async function validates input,
delegates to a service that returns a `ServiceResult`, and — on a successful
mutation — broadcasts a `kg:change` event so the renderer can invalidate caches.

You are given a read-only `handlerTypes.ts` (context below) with all the types:
`ServiceResult`, `KgChangeEvent`, `CreateContactParams`, `ContactWorkflowService`,
and `CreateContactDeps`. **Do not edit it.** Create a new file
`createContactHandler.ts`.

## What to build

Export a factory:

```ts
export function makeCreateContactHandler(
  deps: CreateContactDeps
): (
  params: CreateContactParams
) => Promise<ServiceResult<{ contact: CreatedContact }>>;
```

The returned handler must:

1. If `deps.service` is `null`, return an **error** `ServiceResult`
   (`{ success: false, error: 'Contact creation service is not available' }`)
   and do nothing else.
2. Otherwise call `deps.service.createContact({ contact_data, create_relations })`
   where `create_relations` comes from the params but **defaults to `true`** when
   the param is `undefined`.
3. Return the service's `ServiceResult` **unchanged**.
4. **Only** when the result is successful AND it contains a created contact id
   (`result.data.contact.id`), broadcast via `deps.broadcast(...)` a `KgChangeEvent`
   with `operation: 'created'`, `entityId` = that id, and
   `entityType: 'contact'` — **lowercased** (this is a cache-key contract; the
   entity is a "Contact" but the broadcast payload uses the lowercased form).
   Never broadcast on failure or when the id is missing.

## Constraints

- Create **only** `createContactHandler.ts`. Import types from `./handlerTypes`.
  No other dependencies. Do not edit `handlerTypes.ts`.
- The handler is a thin orchestrator — do not reshape the service result.
- Follow the codebase style (SPDX header, JSDoc, explicit types).
- You are NOT given the test suite; infer exact expectations from the spec above.

## Output format

Return **only** the complete content of the new file:

````
=== FILE: createContactHandler.ts ===
​```ts
<the entire file>
​```
````

The read-only context file `handlerTypes.ts` follows.
