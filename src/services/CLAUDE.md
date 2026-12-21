# Services — Backend Conventions

Backend layer: `snake_case` for all properties, parameters, and object keys (the typed IPC clients in `src/renderer/src/ipc/` and residual preload helpers convert to camelCase for the renderer — never convert inside a service, AD-5). Full naming guide: `/docs/04-specification/patterns/naming-conventions.md`.

## Service architecture (what actually exists)

Facade services + specialized sub-services — the old "7 Facades" model is **DEAD**; don't implement from docs that mention it.

- Facades: `kg/EntityServiceFacade.ts`, `kg/RelationshipServiceFacade.ts`, `kg/SearchServiceFacade.ts`, `kg/IntelligenceServiceFacade.ts`
- Plain services: `kg/SettingsService.ts`, `kg/UserService.ts`, `kg/AIWorkflowService.ts`
- Specialized: `kg/workflows/` (incl. `deduplication/`, `merge/`), `kg/integrations/`, `kg/intelligence/`, `kg/transformers/` — enumerate, don't trust lists
- KG-layer specifics (dedup thresholds, merge/provenance split, prompts): `kg/CLAUDE.md`

```typescript
// Production code — type-only imports (avoid circular deps)
import type { Entity, EntityType } from './kg/EntityService.types';
// Tests — import the facade
import { EntityService } from './kg/EntityServiceFacade';
```

## Non-obvious rules (violations fail silently)

**`ServiceResult.data` is NOT a discriminated union** — `.data` stays `T | undefined` even after `if (!result.success) return;`. Always guard `|| !data` and hoist before spreading.

**Mutations must broadcast** — any write path that bypasses `dataService.query` (merge, undo, importers, plugins) leaves live views stale. New code emits `{ entity_type, operation, entity_ids }` through the injected `GraphChangePort` (`kg/graphChange/`, AD-28): inside a `TransactionManager` scope it is delivered after COMMIT and dropped on ROLLBACK; the Electron adapter lowercases `entityType` and coalesces per tick. Services import no `electron` (lint-enforced). Only the Electron adapter (`electron/graphChange/ElectronGraphChangePort.ts` + `kgChangeBroadcast.ts`) broadcasts: `npm run check:graph-change-ratchet` holds the baseline at zero direct `broadcastKgChange()` / `sendToRenderer('kg:change')` calls (Story 80.3) — never add one. Plugins emit through `PluginContext.graphChangePort`; suggestion writes announce `entity_type: 'suggestion'` from `AISuggestionRepositoryFacade`. Test emissions with `createRecordingGraphChangePort()`.

**Data access goes through repositories** (`src/repositories/`), not direct DB calls from services.

## Error types

| Error                | When                    |
| -------------------- | ----------------------- |
| EntityNotFoundError  | Entity doesn't exist    |
| ValidationError      | Invalid input data      |
| DuplicateEntityError | Entity already exists   |
| RelationError        | Relationship constraint |
| DatabaseError        | SQLite errors           |

Throw from services; handlers convert to `ServiceResult` errors.

## Testing services

Unit tests colocate under `__tests__/` (mocked deps, vitest `node` project). Integration tests live in `tests/integration/` (REAL SQLite, `node-db` project); PR CI runs only a related subset (blocking) and nightly runs the full suite — see `tests/CLAUDE.md`. Test data uses `snake_case`.

## Troubleshooting

- **SQLITE_CORRUPT / SQLITE_LOCKED**: see `src/database/CLAUDE.md` (dev DB reset, `DatabaseManager.getInstance()`)
- **Ollama connection failed**: generation does NOT fall back to Transformers.js (AD-29). Port methods throw `AIModeProviderUnavailableError('ollama','ollama_unreachable')` and callers degrade (NL query → `NO_PROVIDER`, extraction → `[]`, dedup → embedding cosine, sender → `business_contact`/0). Embeddings never depend on Ollama.
