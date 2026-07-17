# Database — Migrations & Schema

`src/database/migrations/` is the **canonical schema** — enumerate the directory; never trust a count or a schema doc. Root `knowledge-graph-schema.sql` is DEAD/removed. Columns are `snake_case`. Core tables: entities, relations, observations + satellite tables (read the migrations).

## Migration conventions

- **File naming**: `YYYYMMDD000000-name.ts` — timestamp zero-padded to midnight, matching every existing file. ⚠️ The scaffold script (`new-migration.sh` in the personalflow-backend skill) emits real-second timestamps — rename its output to the `000000` convention before committing.
- **Self-contained**: migrations must not import app code (they run standalone under `ELECTRON_RUN_AS_NODE=1` + `TS_NODE_TRANSPILE_ONLY=1` — type errors are NOT caught there; `npm run typecheck` still must pass).
- **Fix shipped migrations forward** — never edit a migration that has run on any real DB; write a new one.
- Sync `up`/`down` functions over a better-sqlite3 `Database`:

```typescript
import type { Database } from 'better-sqlite3';
export function up(db: Database): void {
  db.exec(`ALTER TABLE entities ADD COLUMN new_field TEXT;`);
}
export function down(db: Database): void {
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
