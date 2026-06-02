// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect } from 'vitest';
import { join } from 'node:path';

// `require()` is typed as `(name: string) => any` in this project's tsconfig,
// so the explicit `as typeof import('node:fs')` is load-bearing — without it,
// `fs.readFileSync` returns `any` and propagates implicit-any errors. See
// MEMORY entry `stale-js-shadows-ts-vitest` for the broader context on
// require-typing in this repo.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const fs = require('node:fs') as typeof import('node:fs');

describe('Architecture: Command Palette stays on BM25 primary', () => {
  it('useCommandPaletteLogic.ts calls searchClient.semantic, never searchClient.hybrid', () => {
    const filePath = join(
      __dirname,
      '../../../src/renderer/src/components/CommandPalette/useCommandPaletteLogic.ts'
    );
    const src = fs.readFileSync(filePath, 'utf8');

    // Must contain the semantic fallback call (the only non-BM25 hit point in ⌘K)
    expect(src).toMatch(/searchClient\.semantic\(/);
    // Must NOT contain a hybrid call — Command Palette UX is latency-sensitive
    // (~50ms target; hybrid adds 80-200ms p50). Per contract §11 OQ-3,
    // ⌘K stays BM25-primary with semantic-as-empty-result-fallback.
    expect(src).not.toMatch(/searchClient\.hybrid\(/);
  });
});
