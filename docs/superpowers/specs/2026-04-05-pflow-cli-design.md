# pflow CLI — Design Spec

**Date**: 2026-04-05
**Status**: Draft
**Scope**: v1 — automation/scripting CLI for PersonalFLOW workflows

---

## 1. Purpose

`pflow` is a JSON-in/JSON-out command-line interface for PersonalFLOW. It exposes the application's workflow layer (not raw CRUD) for automation and scripting. It works with or without the desktop Electron app running.

### Non-goals

- Interactive TUI or human-friendly formatting (v1 is JSON only)
- Direct entity/relation CRUD — only workflow-level operations
- Replacing the MCP server — `pflow` complements it for shell scripting

---

## 2. Approach

**Standalone CLI reusing headless init** (Approach B from brainstorming).

`pflow` boots the service layer directly using the same `headlessInit` path the MCP server uses. When the desktop app is running, it connects via HTTP instead to avoid SQLite concurrency issues.

### Why this approach

- Works with or without the desktop app (dual-mode)
- Reuses proven headless bootstrap — no new HTTP endpoints needed
- Full service layer access without being constrained by MCP tool definitions
- SQLite concurrency is manageable: WAL mode + short write transactions

---

## 3. Connection Modes

### Mode 1 — Connected (app is running)

On startup, `pflow` checks if the Electron app's HTTP server is listening (health endpoint on `localhost`, port read from the same constants as the LinkedIn extension). If reachable, all commands proxy via HTTP. Zero startup cost, shared state, no concurrent DB access. A `--standalone` flag forces standalone mode even when the app is running.

### Mode 2 — Standalone (app is not running)

If the health check fails, `pflow` boots services headlessly:

1. Resolve paths (`~/.personalflow/data` or `PERSONALFLOW_DATA_DIR` env var)
2. Open database (run pending migrations if needed)
3. Initialize core services (Entity, Relationship, Search, User, Settings)
4. Execute command
5. Shutdown cleanly (close DB)

The `status` command reports which mode was selected so scripts can branch on it.

---

## 4. Command Surface

Flat command structure (no nested subcommands). Five commands for v1:

| Command | Purpose |
|---|---|
| `pflow create-contact` | Full contact creation workflow (entity + observations + relations) |
| `pflow search` | Full-text search across the knowledge graph |
| `pflow network` | Network queries — connections, path finding |
| `pflow add-note` | Attach observation to an entity |
| `pflow status` | Connection mode, DB path, entity count, version |

### Global flags

| Flag | Meaning |
|---|---|
| `--help` | Command help |
| `--verbose` | Debug logging to stderr |
| `--data '{...}'` | JSON input (alternative to stdin) |
| `--standalone` | Force standalone mode (skip app health check) |
| `--force` | Skip safety checks (e.g. duplicate detection) |

---

## 5. Input/Output Contract

### Output envelope

Every command returns a JSON object on stdout:

```json
{ "ok": true,  "mode": "standalone", "data": { ... } }
{ "ok": false, "error": { "code": "ENTITY_NOT_FOUND", "message": "No entity with id abc123" } }
```

### Error codes

| Code | Exit code | Meaning |
|---|---|---|
| `VALIDATION_ERROR` | 1 | Bad input (missing field, wrong type) |
| `ENTITY_NOT_FOUND` | 1 | Referenced entity doesn't exist |
| `DUPLICATE_DETECTED` | 1 | Reserved. No longer emitted since Story 77.4: `create-contact` proposes, and a likely duplicate is a successful proposal flagged `possible_duplicate_of` |
| `DB_UNAVAILABLE` | 2 | Can't open database or connect to app |
| `DB_LOCKED` | 2 | Another process has a write lock |
| `APP_UNREACHABLE` | 2 | Health check passed initially but request failed |
| `INTERNAL_ERROR` | 2 | Unexpected failure |

### Exit codes

- `0` — success
- `1` — user error (bad input, entity not found)
- `2` — system error (DB unavailable, internal error)

### Input methods (in priority order)

1. **Stdin** (piping): `echo '{"name":"Jane"}' | pflow create-contact`
2. **`--data` flag**: `pflow create-contact --data '{"name":"Jane"}'`
3. **Named flags** (convenience): `pflow search --query "product manager"`

Named flags are syntactic sugar — assembled into the same JSON structure internally. Validation uses existing Zod schemas from the service layer.

---

## 6. Command Details

### `pflow create-contact`

Creates a contact through the full workflow (entity + observations + optional relations).

```json
// Input
{
  "name": "Jane Doe",
  "type": "person",
  "observations": [
    { "type": "role", "value": "VP Engineering" },
    { "type": "email", "value": "jane@acme.com" }
  ],
  "relations": [
    { "target_id": "uuid-of-acme", "type": "works_at" }
  ]
}

// Output
{
  "ok": true, "mode": "standalone",
  "data": {
    "entity_id": "uuid",
    "name": "Jane Doe",
    "type": "person",
    "observations_created": 2,
    "relations_created": 1
  }
}
```

- `observations` and `relations` are optional.
- Since Story 77.4 this proposes rather than creates: the contact is queued in Suggestions and created only when the user approves it. The answer is `proposed` (with `suggestion_id`) or `refused` (with a reason). A likely duplicate is still `proposed`, flagged `possible_duplicate_of` an existing contact id (exit 0).
- `--force` sends `duplicate_handling: create_anyway`, which proposes without the possible-duplicate flag.

### `pflow search`

```json
// Input
{ "query": "product manager Paris", "limit": 20 }

// Output
{
  "ok": true, "mode": "connected",
  "data": {
    "results": [
      { "entity_id": "uuid", "name": "Jane Doe", "type": "person", "score": 0.92, "snippet": "..." }
    ],
    "total": 47
  }
}
```

Flags: `pflow search --query "..." --limit 20`

### `pflow network`

```json
// Input
{ "entity_id": "uuid", "depth": 2, "relation_type": "works_at" }

// Output
{
  "ok": true, "mode": "standalone",
  "data": {
    "center": { "entity_id": "uuid", "name": "Jane Doe" },
    "connections": [
      {
        "entity_id": "uuid2", "name": "Acme Corp", "type": "company",
        "relation": "works_at", "depth": 1
      }
    ],
    "total": 12
  }
}
```

Flags: `pflow network --entity-id uuid --depth 2 --relation-type works_at`

### `pflow add-note`

```json
// Input
{ "entity_id": "uuid", "content": "Met at VivaTech 2026. Interested in partnership." }

// Output
{
  "ok": true, "mode": "standalone",
  "data": {
    "observation_id": "uuid",
    "entity_id": "uuid",
    "content": "Met at VivaTech 2026. Interested in partnership."
  }
}
```

Flags: `pflow add-note --entity-id uuid --content "Met at VivaTech 2026"`

### `pflow status`

No input required.

```json
{
  "ok": true, "mode": "standalone",
  "data": {
    "version": "0.5.0",
    "mode": "standalone",
    "db_path": "/Users/olivier/.personalflow/data/database-dev.db",
    "entities": 16482,
    "relations": 8291
  }
}
```

---

## 7. Project Structure

The CLI lives inside the existing PersonalFLOW monorepo:

```
src/cli/
  index.ts              # Entry point — arg parsing, mode detection, command dispatch
  commands/
    create-contact.ts   # Each command: parse input -> call service -> format output
    search.ts
    network.ts
    add-note.ts
    status.ts
  lib/
    bootstrap.ts        # Headless service init (reuses MCP's headlessInit pattern)
    http-client.ts      # Connected mode — HTTP calls to running app
    mode-detect.ts      # Health check -> pick connected vs standalone
    output.ts           # JSON envelope formatting, error codes, exit codes
    input.ts            # Stdin/--data/flag merging, Zod validation
```

### Build & distribution

- Compiled with `tsc` to `dist-cli/` (same pattern as `dist-mcp/`)
- New npm script: `"build:cli": "tsc -p tsconfig.cli.json"`
- Separate `tsconfig.cli.json` extending the base, targeting Node.js (no DOM types)
- `bin` field in package.json: `"pflow": "./dist-cli/index.js"`
- Enables `npx pflow` and global install via `npm install -g personalflow`
- Shebang line (`#!/usr/bin/env node`) on the entry point

### Arg parsing

Lightweight — no heavy framework. Minimal lib (e.g. `citty`) or hand-rolled `process.argv` parsing. Zod handles real validation.

### Shared code

- Services, repositories, database imported directly from `src/services/`, `src/repositories/`, `src/database/`
- No duplication of business logic
- `bootstrap.ts` is a slim adapter over the existing headless init

---

## 8. Testing Strategy

### Unit tests (`src/cli/__tests__/`)

- **Command tests** — Mock the service layer; verify correct service method called with correct args, JSON output envelope matches contract, error codes and exit codes for failure cases
- **Input parsing tests** — Stdin, `--data`, and flag merging; Zod validation errors produce `VALIDATION_ERROR` with issue details
- **Mode detection tests** — Mock HTTP health check: reachable → connected, unreachable → standalone
- **Output formatting tests** — Envelope structure, error code mapping, exit code assignment

### Integration tests (`tests/integration/cli/`)

- Spawn `pflow` as a child process against a real test database
- End-to-end: `create-contact` → `search` finds it → `add-note` → `network` shows relations
- Test both modes: standalone (no app running), connected (mock HTTP server)

### What we don't test in the CLI layer

Service logic, database queries, workflow behavior — those are covered by the existing 13,400+ tests. CLI tests only verify the thin command/input/output layer.

### Test commands

- `npm run test:cli` — CLI unit + integration tests
- Existing `npm test` includes CLI tests via Vitest project config

---

## 9. Future Considerations (out of scope for v1)

- Human-friendly output (`--pretty` or auto-detect TTY)
- Additional workflows: bulk import, duplicate detection, merge contacts
- Shell completions (bash, zsh, fish)
- `pflow pipe` mode for streaming multiple commands from stdin
- Config file (`~/.pflow.json`) for default options
