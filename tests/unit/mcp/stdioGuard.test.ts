// SPDX-License-Identifier: EUPL-1.2
/**
 * stdout guard for the stdio MCP server.
 *
 * `StdioServerTransport` uses process stdout as the JSON-RPC channel, so any
 * byte written there by something other than the transport corrupts the
 * protocol stream. A transitive dependency does exactly that today: `natural`
 * requires `natural/lib/natural/util/storage/Postgres.js`, which calls
 * `dotenv.config()` at import time. Historically dotenv v17 `console.log`s a
 * five-line banner (`[dotenv@17.3.1]` ahead of `--print-skill`). Nested
 * dotenv is now overridden to the root v18 pin; the guard stays because
 * stdout safety must not depend on which major `natural` loads.
 *
 * dotenv is only today's offender — the guard is deliberately
 * dependency-agnostic so the next package that logs on import cannot reopen it.
 */
import { describe, it, expect, vi } from 'vitest';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { installStdioGuard } from '../../../src/mcp/stdioGuard';

// The shared setup mocks `fs` globally; read the real tree through CJS require.
const require_ = createRequire(import.meta.url);
const { readFileSync } = require_('node:fs');
const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), '../../..');

function makeConsole() {
  return {
    log: vi.fn(),
    info: vi.fn(),
    debug: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  };
}

describe('installStdioGuard', () => {
  it('silences dotenv by setting DOTENV_CONFIG_QUIET when unset', () => {
    const env: Record<string, string | undefined> = {};

    installStdioGuard({ env, console: makeConsole() });

    expect(env.DOTENV_CONFIG_QUIET).toBe('true');
  });

  it('respects an explicit DOTENV_CONFIG_QUIET rather than overriding it', () => {
    const env: Record<string, string | undefined> = {
      DOTENV_CONFIG_QUIET: 'false',
    };

    installStdioGuard({ env, console: makeConsole() });

    expect(env.DOTENV_CONFIG_QUIET).toBe('false');
  });

  it('routes stdout-bound console methods to stderr', () => {
    const c = makeConsole();

    installStdioGuard({ env: {}, console: c });
    c.log('a');
    c.info('b');
    c.debug('c');
    c.warn('d');

    // Every one lands on the stderr sink; none reaches the original stdout fn.
    expect(c.error).toHaveBeenCalledTimes(4);
    expect(c.error).toHaveBeenCalledWith('a');
    expect(c.error).toHaveBeenCalledWith('d');
  });

  it('leaves console.error itself alone', () => {
    const c = makeConsole();
    const originalError = c.error;

    installStdioGuard({ env: {}, console: c });

    expect(c.error).toBe(originalError);
  });
});

describe.each([
  ['headless server entry', 'src/mcp/headlessServer.ts', 3],
  // Story 70.5: the proxy bundle that hosts spawn as dist-mcp/mcp/server.js.
  ['proxy entry', 'src/mcp/proxy/main.ts', 1],
])('%s', (_label, file, minImports) => {
  it('imports the stdio guard before any other module', () => {
    // Load-bearing ordering: imports are evaluated in source order, so the
    // guard only beats `natural`'s import-time dotenv call if it comes first.
    // An import sorter or a careless edit would silently reopen the bug.
    const source: string = readFileSync(join(REPO_ROOT, file), 'utf8');
    const imports = [...source.matchAll(/^import .*$/gm)].map((m) => m[0]);

    expect(imports.length).toBeGreaterThan(minImports);
    expect(imports[0]).toContain('stdioGuard.install');
  });
});
