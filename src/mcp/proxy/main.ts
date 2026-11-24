// SPDX-License-Identifier: EUPL-1.2
/**
 * PersonalFLOW stdio proxy — entry point (Story 70.5), bundled by
 * `scripts/build-mcp-proxy.cjs` into `dist-mcp/mcp/server.js`.
 *
 * Every MCP host spawns this file. It terminates MCP (`2025-11-25` through
 * `initialize`, `2026-07-28` through `server/discover` and per-request
 * `_meta`), serves `tools/list` from the build-time catalog snapshot and
 * relays each `tools/call` as one ledger `call` to the running app (AD-21).
 * It never opens, requires or locates the database, and it listens on
 * nothing: when the app is down a data tool returns `LEDGER_NOT_RUNNING`.
 *
 *   server.js --descriptor <path> [--host <id>] [--profile full|slim]
 *   server.js --install-skill <dir> | --print-skill
 *
 * An invalid `--host` or `--profile` exits 1 with a stderr message. stdout
 * carries JSON-RPC only; diagnostics go to stderr as fixed English lines.
 */

// MUST be first: reroutes console stdout methods to stderr before any other
// module evaluates (see src/mcp/stdioGuard.ts).
import '../stdioGuard.install';

import { runProxy } from './proxyServer';

const code = runProxy(process.argv);
if (code !== null) process.exit(code);
