# ADR-0037: In the stdio MCP process, stdout is reserved for the transport and enforced by a first-import guard

**Status:** Accepted
**Date:** 2026-09-03
**PR:** #843

## Context

The MCP server (`src/mcp/server.ts`) speaks JSON-RPC over `StdioServerTransport`, which writes protocol frames directly to process stdout. Any other byte on that stream is a protocol error for the connected AI client. `src/mcp/audit.ts` already stated the rule in prose: "stdio MCP process: stderr is the only channel available for diagnostics." Nothing enforced it.

A transitive dependency violated it on every start. The dedup services (`BlockingKeyService`, `FellegiSunterMatcher`) import `natural`; `natural` requires `natural/lib/natural/util/storage/Postgres.js`; that module calls `dotenv.config()` at import time; dotenv v17 printed a five-line `[dotenv@17.3.1] injecting env ...` banner with `console.log`. Reproduced with `node dist-mcp/mcp/server.js --print-skill > out.txt 2>/dev/null`: five banner lines ahead of the payload, and the same five would precede the first JSON-RPC frame on a normal start. Producing a byte-identical `SKILL.md` via `--print-skill` had silently required `DOTENV_CONFIG_QUIET=true` in the environment.

**Addendum (dotenv 18):** the root `package.json` now overrides nested `dotenv` to the app's `^18.x` pin (`"dotenv": "$dotenv"`), so `natural` no longer keeps a private 17.x copy. v18 moved its inject messaging to stderr and dropped the tips, but the first-import guard remains mandatory — the invariant is dependency-agnostic, not dotenv-version-specific.

Two properties of the failure forced a structural answer rather than a one-off fix:

- **The offender is outside our code and outside our import list.** Nothing in `src/mcp/` mentions dotenv. Any future dependency that logs on import reopens the hole, and no reviewer would see it in the diff.
- **Order of evaluation is the whole fix.** ES imports run in source order. A guard placed after the import chain that reaches `natural` runs after the banner is already on the wire.

## Decision

1. **stdout is owned by the transport.** In the stdio MCP process, only `StdioServerTransport` and the deliberate `--print-skill` path may call `process.stdout.write`. All diagnostics go to stderr.
2. **The invariant is enforced by a dependency-agnostic guard, not per-library configuration.** `src/mcp/stdioGuard.ts` exports a pure `installStdioGuard(targets)` that rebinds the stdout-bound console methods (`log`, `info`, `debug`, `warn`) to `console.error`, leaves `console.error` and `process.stdout.write` untouched, and defaults `DOTENV_CONFIG_QUIET` with `??=` so an explicit operator setting still wins.
3. **The side effect lives in its own module and is the first import of the entry file.** `src/mcp/stdioGuard.install.ts` applies the guard to the real `process.env` and `console`; `src/mcp/server.ts` imports it on its first import line, ahead of the MCP SDK and `headlessInit`.
4. **The import position is test-pinned.** `tests/unit/mcp/stdioGuard.test.ts` reads `src/mcp/server.ts` from disk and asserts the first `import` statement references `stdioGuard.install`. Moving it fails the suite.

## Consequences

- A normal server start writes zero bytes to stdout; `--print-skill` output matches the committed `SKILL.md` byte-for-byte with no environment variable required.
- The next package that logs at import time is a non-event. Adding a dependency reachable from the MCP entry point does not require auditing its import-time side effects for stdout use.
- `console.log` inside anything loaded by the MCP process now lands on stderr. Code that relied on `console.log` reaching stdout in that process (there was none) would need `process.stdout.write` explicitly.
- Import sorters and formatters must not reorder the first import of `src/mcp/server.ts`. The pinning test is the guard for that; any tooling change that touches import order in `src/mcp/` must keep it green.
- The pure/side-effect split is a convention for future global-mutating setup in this process: put the function in a plain module, the `install` call in a `*.install.ts`, and never import the install module from a test.
- The guard makes stdout safe but does not prove it. A stronger follow-up is an assertion, immediately before `server.connect()`, that stdout has seen zero writes, turning silent corruption into a loud startup failure.

## Alternatives considered

- **Set `DOTENV_CONFIG_QUIET=true` in the launch environment or in `server.ts`.** Fixes dotenv only, and only where someone remembers to set it. Every MCP client config (Claude Desktop, Claude Code, others) would need the variable, and the next import-time logger is unaffected. Rejected as a whole answer; kept as a component of the guard because silencing is cheaper than rerouting and also keeps the banner out of stderr.
- **Redirect `process.stdout.write` itself.** Would also swallow the transport's frames and the `--print-skill` payload, defeating the purpose. Rejected.
- **Drop the `natural` dependency from the MCP build.** The dedup services need it and the MCP server exposes dedup, so the import chain is legitimate. Rejected as out of scope and not a class fix.
- **Rely on the comment in `server.ts` to keep the import first.** A comment cannot fail CI. Rejected in favour of the source-reading test.
