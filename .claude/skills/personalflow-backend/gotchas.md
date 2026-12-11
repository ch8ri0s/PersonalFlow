# PersonalFlow Backend Gotchas

Critical pitfalls when working on handlers, services, repositories, and migrations.

## Migration Files: Correct Pattern

Migration files MUST use synchronous better-sqlite3 API, NOT DatabaseService:

```typescript
// CORRECT
import type Database from 'better-sqlite3-multiple-ciphers';

export function up(db: Database.Database): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS my_table (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);
}

export function down(db: Database.Database): void {
  db.exec(`DROP TABLE IF EXISTS my_table;`);
}
```

```typescript
// WRONG - migrations are synchronous, not async
import { DatabaseService } from '../DatabaseService';

export async function up(db: DatabaseService): Promise<void> {
  await db.run(`CREATE TABLE ...`); // NO! Use db.exec(), it's synchronous
}
```

## snake_case in backend code

Every identifier in backend code uses snake_case:

- Database columns: `first_name`, `is_current`, `linkedin_url`
- Service params: `entity_id`, `include_relations`
- IPC channel names: `kg:entity:create`, `kg:search:full-text`
- Error codes: `ENTITY_NOT_FOUND`, `RELATION_FAILED`

The transformer layer converts to camelCase for the frontend. Never use camelCase in services/handlers.

## Options Object Pattern

More than 5 positional parameters fail ESLint `max-params` (max 5); use an options object:

```typescript
// WRONG - a sixth positional parameter would trip ESLint max-params
function createEntity(
  type: string,
  name: string,
  data: object,
  userId: string,
  options: object
) {}

// CORRECT
interface CreateEntityOptions {
  entity_type: string;
  name: string;
  data: Record<string, unknown>;
  user_id: string;
  options?: { include_relations: boolean };
}
function createEntity(params: CreateEntityOptions) {}
```

## Soft Delete Pattern

Entities and relations use `is_current` flag (1=active, 0=deleted) + `valid_to` timestamp. Observations are immutable (CASCADE delete). Always filter by `is_current = 1` in queries unless explicitly looking for deleted records.

## IPC Handler Registration Checklist

When adding a new handler file, you must do ALL of these:

1. Create contract types in `specs/NNN-feature/contracts/` or `src/contracts/<domain>/` (NOT `/src/electron/contracts/` — it doesn't exist)
2. Create handler in `/src/electron/handlers/migrated/`
3. Register in `registerHandlers.ts` via `registerAndLog()`
4. Add the prefix once in `src/shared/ipcChannelAllowlist.ts` and expose the channel from a family module in `src/main/preload/`
5. Assert the new `register…Handlers` module in `tests/unit/handlers/registerHandlers.test.ts` (`toHaveBeenCalledTimes(1)`; there is no global count)

Missing any step causes silent failures — the handler registers but the renderer can't call it.

## Import Patterns

```typescript
// Production code: type-only imports
import type { Entity } from '../services/kg/EntityService.types';

// Test code: import the facade
import { EntityService } from '../services/kg/EntityServiceFacade';
```

## Zod 4 Schemas

Use Zod for all IPC request validation. Schemas live in contract files alongside the request/response interfaces.

## Transaction Safety

Batch operations must use `this.db.transaction()` for atomicity. Individual `stmt.run()` calls in a loop are ~100x slower and not atomic.
