// SPDX-License-Identifier: EUPL-1.2
/**
 * Keeps everything except the JSON-RPC transport off stdout.
 *
 * `StdioServerTransport` uses process stdout as the protocol channel, writing
 * to the stream directly. Any other byte written there is protocol corruption.
 *
 * A transitive dependency does exactly that today: the dedup services import
 * `natural` (BlockingKeyService, FellegiSunterMatcher), `natural` requires
 * `natural/lib/natural/util/storage/Postgres.js`, and that module calls
 * `dotenv.config()` at import time. Historically dotenv v17 `console.log`s a
 * five-line banner (reproduced as five `[dotenv@17.3.1]` lines ahead of
 * `--print-skill`). The root `dotenv` override now pins nested copies to v18
 * (stderr messaging + tips removed), but the guard remains — stdout must stay
 * clean regardless of which dotenv major `natural` loads next.
 *
 * ## Why a guard rather than only silencing dotenv
 *
 * `DOTENV_CONFIG_QUIET=true` fixes dotenv and nothing else. The failure is
 * structural — this process must never emit on stdout — so the guard also
 * routes the stdout-bound console methods to stderr. That matches the
 * convention already stated in `audit.ts`: "stdio MCP process: stderr is the
 * only channel available for diagnostics". `console.error` is left untouched,
 * as is `process.stdout.write`, which the transport and `--print-skill` use
 * deliberately.
 *
 * ## Ordering is load-bearing
 *
 * Imports evaluate in source order, so this only beats `natural`'s import-time
 * dotenv call when it runs first. `src/mcp/headlessServer.ts` and the proxy
 * entry `src/mcp/proxy/main.ts` import `./stdioGuard.install` ahead of
 * everything else, and
 * `tests/unit/mcp/stdioGuard.test.ts` asserts that it stays first.
 */

/** The globals the guard mutates — injected so tests never touch the real ones. */
export interface StdioGuardTargets {
  env: Record<string, string | undefined>;
  console: Pick<Console, 'log' | 'info' | 'debug' | 'warn' | 'error'>;
}

/** Console methods that write to stdout and therefore must be rerouted. */
const STDOUT_METHODS = ['log', 'info', 'debug', 'warn'] as const;

export function installStdioGuard(targets: StdioGuardTargets): void {
  // Stop dotenv emitting at all rather than merely rerouting it — cheaper, and
  // it keeps the banner out of the diagnostics stream too. `??=` so an explicit
  // opt-out set by the operator still wins.
  targets.env.DOTENV_CONFIG_QUIET ??= 'true';

  const toStderr = targets.console.error.bind(targets.console);
  for (const method of STDOUT_METHODS) {
    // `method` is an element of the STDOUT_METHODS const tuple, never caller input.
    // eslint-disable-next-line security/detect-object-injection
    targets.console[method] = toStderr;
  }
}
