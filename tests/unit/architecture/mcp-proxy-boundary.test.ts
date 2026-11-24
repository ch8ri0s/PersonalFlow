// SPDX-License-Identifier: EUPL-1.2
/**
 * Proxy boundary (Story 70.5, AD-2 / AD-21): the stdio proxy's runtime import
 * graph — every module reachable from `src/mcp/proxy/**` through value
 * imports — reaches no service, repository, database or db-service module,
 * no Electron main module (`src/electron/**`, except the pure
 * `ipcSocket/frameReader.ts`), no catalog handler or headless tool, and no
 * package except Node built-ins
 * and the pinned 2.x MCP SDK. Type-only imports are erased and not followed.
 *
 * The bundle check (`scripts/check-mcp-proxy-bundle.cjs`) proves the same on
 * the built file; this test catches it before a build.
 *
 * Source scans read the real tree through CJS require because the shared
 * setup mocks `fs`.
 */
import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const require_ = createRequire(import.meta.url);
const { existsSync, readdirSync, readFileSync } = require_('node:fs');

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), '../../..');
const PROXY_DIR = join(REPO_ROOT, 'src/mcp/proxy');

const FORBIDDEN =
  /^src\/(services|repositories|database|main\/db)\/|^src\/mcp\/(catalog\/handlers|plugins\/|headlessInit|headlessServer|serverSetup|consent|hostGrantGate)|^src\/electron\/(?!main\/ipcSocket\/frameReader\.ts$)/;
const ALLOWED_PACKAGES = /^(node:|@modelcontextprotocol\/server(\/|$))/;

/** Value (non type-only) import specifiers of a source file. */
function valueImports(source: string): string[] {
  const code = source
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '');
  const specs: string[] = [];
  for (const match of code.matchAll(
    /^\s*(import|export)\s+(type\s+)?([^;]*?)\s+from\s+['"]([^'"]+)['"]/gm
  )) {
    if (match[2]) continue; // `import type` / `export type`
    specs.push(match[4]);
  }
  for (const match of code.matchAll(/^\s*import\s+['"]([^'"]+)['"]/gm)) {
    specs.push(match[1]);
  }
  return specs;
}

function resolveLocal(from: string, spec: string): string | null {
  const base = resolve(dirname(from), spec);
  for (const candidate of [base, `${base}.ts`, join(base, 'index.ts')]) {
    if (existsSync(candidate) && !candidate.endsWith('/')) {
      try {
        readFileSync(candidate);
        return candidate;
      } catch {
        // a directory: try the next candidate
      }
    }
  }
  return null;
}

function reachable(): { files: Set<string>; packages: Set<string> } {
  const files = new Set<string>();
  const packages = new Set<string>();
  const queue: string[] = readdirSync(PROXY_DIR)
    .filter((f: string) => f.endsWith('.ts'))
    .map((f: string) => join(PROXY_DIR, f));
  while (queue.length > 0) {
    const file = queue.pop()!;
    if (files.has(file)) continue;
    files.add(file);
    if (file.endsWith('.json')) continue;
    for (const spec of valueImports(readFileSync(file, 'utf8'))) {
      if (!spec.startsWith('.')) {
        packages.add(spec);
        continue;
      }
      const target = resolveLocal(file, spec);
      if (target) queue.push(target);
    }
  }
  return { files, packages };
}

describe('MCP proxy boundary (Story 70.5)', () => {
  const { files, packages } = reachable();
  const rel = [...files].map((f) => relative(REPO_ROOT, f)).sort();

  it('walks the proxy modules', () => {
    expect(rel).toContain('src/mcp/proxy/main.ts');
    expect(rel).toContain('src/mcp/proxy/ledgerClient.ts');
    expect(rel).toContain('src/shared/agentLedger/proof.ts');
  });

  it('reaches no forbidden layer', () => {
    expect(rel.filter((f) => FORBIDDEN.test(f))).toEqual([]);
  });

  it('imports only Node built-ins and the 2.x MCP SDK', () => {
    expect([...packages].filter((p) => !ALLOWED_PACKAGES.test(p))).toEqual([]);
  });
});
