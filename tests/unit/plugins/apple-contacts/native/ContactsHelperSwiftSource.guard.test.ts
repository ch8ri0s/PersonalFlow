// SPDX-License-Identifier: EUPL-1.2
/**
 * Committed-artifact guard over the Swift ContactsHelper source (test-debt
 * review GAP 6, Story 53.4 AC3/AC5). The native side is macOS-CI-gated and
 * never exercised by JS unit tests, yet two single-line strings in
 * `handleGetChangeHistory` are load-bearing for the whole engine sync path:
 *
 *   - `excludedTransactionAuthors = ["PersonalFLOW"]` — fetch-side echo
 *     suppression. Losing it makes every PersonalFLOW write re-appear as an
 *     incoming Apple change (infinite echo loop).
 *   - `shouldUnifyResults = false` — per-container idents. Flipping it
 *     silently changes the contact identity space the engine's
 *     sync_status/ident-map rows are keyed on.
 *
 * This test pins the committed source text itself (same pattern as the
 * extension-bundle sha guard) so an innocent-looking Swift edit fails a fast
 * JS test instead of corrupting sync on the next macOS build. Scoped to the
 * handleGetChangeHistory function body because the LEGACY unified handler
 * (`getChanges`) legitimately uses `shouldUnifyResults = true` elsewhere in
 * the same file.
 *
 * Uses `node:fs/promises` rather than `node:fs` to dodge the global
 * `vi.mock('fs')` in `tests/setup/vitest.setup.base.ts` (Phase 10 stubs
 * `readFileSync` to a literal string) — same pattern as
 * tests/unit/extension/popup-markup.test.ts.
 */
import { beforeAll, describe, it, expect } from 'vitest';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const ROOT = resolve(__dirname, '../../../../..');
const SWIFT_SOURCE_PATH = resolve(
  ROOT,
  'native/mac/ContactsHelper/Sources/main.swift'
);

describe('ContactsHelper main.swift — change-history handler guard (53.4 AC3/AC5)', () => {
  let handler = '';

  beforeAll(async () => {
    const source = await readFile(SWIFT_SOURCE_PATH, 'utf8');
    const start = source.indexOf('func handleGetChangeHistory(');
    // Fail loudly if the function is renamed/moved — a silently-empty slice
    // would make the string assertions below vacuous (guard-mirror-drift).
    expect(start).toBeGreaterThan(-1);
    const nextFunc = source.indexOf('\nfunc ', start);
    handler =
      nextFunc === -1 ? source.slice(start) : source.slice(start, nextFunc);
  });

  it('excludes PersonalFLOW-authored transactions from the change-history fetch (AC5 echo suppression)', () => {
    expect(handler).toContain(
      'changeRequest.excludedTransactionAuthors = ["PersonalFLOW"]'
    );
  });

  it('fetches per-container (shouldUnifyResults = false) — never unified idents (AC3)', () => {
    expect(handler).toContain('changeRequest.shouldUnifyResults = false');
    // And never the unified form inside THIS handler (the legacy getChanges
    // handler elsewhere in the file is allowed to unify).
    expect(handler).not.toContain('shouldUnifyResults = true');
  });
});
