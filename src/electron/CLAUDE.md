# Electron Main Process — IPC Handlers

Main-process code: `snake_case`. The preload layer does the snake_case↔camelCase transform — handlers speak snake_case, the renderer sees camelCase.

## Adding an IPC handler — the 5-step ritual

Missing any step fails silently (channel unreachable or payload dropped):

1. **Contract types** in `specs/NNN-feature/contracts/*.contract.ts` (spec-kit layout) or `src/contracts/<domain>/`.
   ⚠️ `/src/electron/contracts/` does NOT exist — older skills/docs citing it are wrong.
2. **Handler** in `handlers/migrated/` — factory pattern, Zod-validate input at the boundary, return `ServiceResult`.
3. **Register** via `registerAndLog()` in `handlers/registerHandlers.ts`.
4. **Preload exposure — BOTH places**: the allowlist in `src/main/preload.ts` AND the matching channel module in `src/main/preload/` (one file per family: `entity.ts`, `merge.ts`, `duplicate.ts`, …). The preload module also owns the payload key transform — keys must be camelCase on the renderer side or they're dropped silently.
5. **Update the handler-count assertion** in the registration test, or CI fails.

Checker: `node scripts/validate-ipc-contracts.cjs`.

## Channel prefixes (truth: enumerate `src/main/preload/`)

| Family                                               | Prefix                             |
| ---------------------------------------------------- | ---------------------------------- |
| entity, relation, search, workflow, settings, system | `kg:<family>:*`                    |
| duplicate, merge, gmail, linkedin                    | `<family>:*` — **no `kg:` prefix** |
| LinkedIn tab control                                 | `kg:linkedin-tab:*`                |

New channel family = three mirrors to keep in sync: handler registration, preload module, renderer IPC types (the renderer has TWO IPC type declaration files — type decls are documentation-only and don't enforce anything at runtime).

## Handler shape

```typescript
// handlers/migrated/myFeatureHandlers.ts — keep handlers thin: parse, delegate, wrap
export function createMyFeatureHandlers(services: HandlerServices) {
  return {
    'myfeature:action': async (_e, raw: unknown) => {
      const input = MyActionSchema.parse(raw); // Zod at the boundary
      return services.myFeature.doAction(input); // ServiceResult from the service
    },
  };
}
```

Handlers must not contain business logic — delegate to services. Ensure registration happens before window creation or the renderer's first invoke rejects.
