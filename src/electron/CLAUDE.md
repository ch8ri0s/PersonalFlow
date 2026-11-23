# Electron Main Process — IPC Handlers

Main-process code: `snake_case`. The snake_case↔camelCase conversion happens at the bridge — the typed IPC clients in `src/renderer/src/ipc/` plus residual preload helpers (AD-5); handlers speak snake_case, the renderer sees camelCase.

## Adding an IPC handler — the 5-step ritual

Missing any step fails silently (channel unreachable or payload dropped):

1. **Contract types** in `specs/NNN-feature/contracts/*.contract.ts` (spec-kit layout) or `src/contracts/<domain>/`.
   ⚠️ `/src/electron/contracts/` does NOT exist — older skills/docs citing it are wrong.
2. **Handler** in `handlers/migrated/` — factory pattern, Zod-validate input at the boundary, return `ServiceResult`.
3. **Register** via `registerAndLog()` in `handlers/registerHandlers.ts`.
4. **Preload + allowlist**: add the invoke prefix (or exact channel) **once** in `src/shared/ipcChannelAllowlist.ts`. Preload (`channels.ts`), `channelRegistry.ts`, and `securityConfig.channelWhitelist` all derive from that file. Also add the matching channel module in `src/main/preload/` (one file per family: `entity.ts`, `merge.ts`, `duplicate.ts`, …). Keys must reach the renderer as camelCase (typed client or preload helper transform) or they're dropped silently.
5. **Cover the new group in `tests/unit/handlers/registerHandlers.test.ts`**: mock its `register…Handlers` module and assert it with `toHaveBeenCalledTimes(1)` — there is no global handler count; each group is asserted individually.

Checker: `node scripts/validate-ipc-contracts.cjs`.

## Channel prefixes (truth: `src/shared/ipcChannelAllowlist.ts`)

| Family                                               | Prefix                             |
| ---------------------------------------------------- | ---------------------------------- |
| entity, relation, search, workflow, settings, system | `kg:<family>:*`                    |
| duplicate, merge, gmail, linkedin                    | `<family>:*` — **no `kg:` prefix** |
| LinkedIn tab control                                 | `kg:linkedin-tab:*`                |

New channel family: add the prefix **once** to `IPC_CHANNEL_PREFIXES` (do not add both `foo:` and `kg:foo:`). Then register the handler, expose it from a preload family module, and type it on `window.kg` in `src/renderer/src/types/window.d.ts` (plus `kg-api-*.d.ts`). Renderer type decls do not enforce anything at runtime.

`relationship:` is a security exception: preload allows the prefix, but the handler whitelist is only `relationship:getEngagementSuggestions` (Story 55.2) — do not add `relationship:*`.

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

A handler that needs a possibly-unwired service declares it with `requires` instead of hand-writing `if (!services.x) return { …, code: 'SERVICE_UNAVAILABLE' }`. The factory checks it before the handler runs and passes the service, typed non-null, as the fourth argument (`src/electron/handlers/serviceRequirement.ts`: one requirement, `allServices({ a, b })` for one message, or an ordered array for one message per service). Mock factories in tests must store `bindServiceRequirement(config)` as the handler — `makeMockFactory()` already does.

```typescript
factory.register({
  channel: 'kg:foo:get',
  schema: schemas.foo.get,
  requires: {
    service: () => services.fooService,
    error: 'Foo service not available',
  },
  handler: async (params, _event, _context, fooService) =>
    fooService.get(params.id),
});
```

Handlers must not contain business logic — delegate to services. Ensure registration happens before window creation or the renderer's first invoke rejects.
