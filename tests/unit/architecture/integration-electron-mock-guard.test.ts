// SPDX-License-Identifier: EUPL-1.2
/**
 * Guard: per-file electron mocks in the integration lane must export `app`.
 *
 * The node-db vitest project runs with `isolate: false` (shared module
 * registry across all integration files, PR #676). A per-file
 * `vi.mock('electron', ...)` therefore defines what EVERY later-loaded
 * module sees — and `src/utils/electronLogger.ts` dereferences
 * `app.isReady()` at import time (via `src/utils/logger.ts`, which nearly
 * everything imports). A partial electron mock without an `app` export
 * poisons the registry and takes down every subsequent suite with
 * `[vitest] No "app" export is defined on the "electron" mock` — 41 of 112
 * files failed this way on 2026-07-19, order-dependently.
 *
 * This guard fails fast, at PR time, naming the offending file instead.
 * (Unit-lane per-file mocks are unaffected — the `node` project keeps
 * `isolate: true` — but the same completeness rule is cheap to satisfy.)
 */
import { describe, it, expect, vi } from 'vitest';

vi.unmock('fs');

import * as fs from 'fs';
import * as path from 'path';

const INTEGRATION_ROOT = path.resolve(__dirname, '../../integration');

function walk(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(full));
    else if (/\.(test\.)?tsx?$/.test(entry.name)) out.push(full);
  }
  return out;
}

/** Extract each `vi.mock('electron', ...)` factory body, brace-balanced. */
function electronMockFactories(source: string): string[] {
  const factories: string[] = [];
  const re = /vi\.mock\(\s*['"]electron['"]/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(source)) !== null) {
    let depth = 0;
    let started = false;
    let end = match.index;
    for (let i = match.index; i < source.length; i++) {
      const ch = source[i];
      if (ch === '(') {
        depth++;
        started = true;
      } else if (ch === ')') {
        depth--;
        if (started && depth === 0) {
          end = i;
          break;
        }
      }
    }
    factories.push(source.slice(match.index, end + 1));
  }
  return factories;
}

describe('integration-lane electron mocks (isolate:false poisoning guard)', () => {
  it('every vi.mock("electron") factory in tests/integration exports app', () => {
    const offenders: string[] = [];
    for (const file of walk(INTEGRATION_ROOT)) {
      const source = fs.readFileSync(file, 'utf8');
      for (const factory of electronMockFactories(source)) {
        // importOriginal-based partial mocks inherit the real module's
        // exports and are safe regardless.
        if (factory.includes('importOriginal')) continue;
        if (!/\bapp\s*[:,]/.test(factory)) {
          offenders.push(path.relative(INTEGRATION_ROOT, file));
        }
      }
    }
    expect(
      offenders,
      `Partial vi.mock('electron') without an \`app\` export poisons the ` +
        `shared node-db module registry (isolate: false) and kills every ` +
        `later suite importing the logger. Add an app export (see ` +
        `PreloadAPI.test.ts) in: ${offenders.join(', ')}`
    ).toEqual([]);
  });
});
