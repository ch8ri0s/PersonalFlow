# Database — Migrations & Schema

`src/database/migrations/` is the **canonical schema** — enumerate the directory; never trust a count or a schema doc. Root `knowledge-graph-schema.sql` is DEAD/removed. Columns are `snake_case`. Core tables: entities, relations, observations + satellite tables (read the migrations).

## Migration conventions

- **File naming**: `YYYYMMDDHHMMSS-name.ts` — only the 14-digit timestamp shape (`^\d{14}-`) matters. Many files end in `000000`, but ~a third use real times; timestamps are not unique (four collision groups, nine files total, including one triple at `20260712000000`). Do not rename or enforce a `000000` suffix.
- **Self-contained**: migrations may only `import type` from app code (plus Node built-ins / npm packages). The app runner (`migrationConfig.ts` `loadMigration`) loads them via native `import('file://…ts')`, whose resolver cannot follow an extensionless relative value-import → `ERR_MODULE_NOT_FOUND` aborts startup. The `migration:*` CLI runs under ts-node (`TS_NODE_TRANSPILE_ONLY=1`), which hides that failure and skips type errors — `npm run typecheck` still must pass.
- **Fix shipped migrations forward** — never edit a migration that has run on any real DB; write a new one.
- Sync `up`/`down` functions over a better-sqlite3 `Database`:

```typescript
import type Database from 'better-sqlite3-multiple-ciphers';
export function up(db: Database.Database): void {
  db.exec(`ALTER TABLE entities ADD COLUMN new_field TEXT;`);
}
export function down(db: Database.Database): void {
  /* revert */
}
```

```bash
npm run migration:create <name>   # scaffold
npm run migration:up / down       # apply / revert
npm run migration:pending         # list unapplied (also: migration:executed)
npm run seed                      # dev seed data
```

## SQLite gotchas (bite silently)

- `ON CONFLICT(col)` needs a UNIQUE constraint on exactly that column set.
- `ALTER TABLE ... ADD` generated column must be VIRTUAL.
- OR across different columns defeats indexes — split into UNIONs or separate queries.
- Backfills: idempotency via `NOT EXISTS` guard (not `ON CONFLICT` on a nullable key).

## Database locations (dev DBs are NOT in the repo)

- macOS: `~/Library/Application Support/PersonalFlow/database-dev.db` (dev) / `database.db` (prod); Windows `%APPDATA%/PersonalFlow/`; Linux `~/.config/PersonalFlow/`. Project-local DB files are for E2E only.
- Reset dev DB: `rm <dev db> && npm run migration:up`. Locked DB → use `DatabaseManager.getInstance()`.
