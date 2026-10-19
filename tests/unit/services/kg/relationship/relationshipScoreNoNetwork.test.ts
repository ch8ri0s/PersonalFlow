// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 11.2 AC-018 (privacy / local-first no-go): scoring reads local SQLite
 * only. A grep guard over the files that make up the score pipeline.
 */
import { describe, it, expect, vi } from 'vitest';

vi.unmock('fs');

import { readFileSync } from 'fs';
import { join } from 'path';

const ROOT = join(__dirname, '../../../../..');
const FILES = [
  'src/services/kg/relationship/relationshipStrengthScoring.ts',
  'src/services/kg/relationship/RelationshipScoreService.ts',
  'src/services/kg/relationship/RelationshipScoreScheduler.ts',
  'src/repositories/RelationshipScoreRepository.ts',
  'src/repositories/contactInteractionEvents.ts',
  'src/electron/handlers/migrated/strengthHandlers.ts',
];

const NETWORK =
  /\bfetch\s*\(|from\s+['"](?:node:)?(?:https?|net|tls|dgram)['"]|from\s+['"](?:axios|node-fetch|got|undici|ws)['"]|XMLHttpRequest|WebSocket|require\(\s*['"](?:node:)?https?['"]\s*\)/;

describe('relationship score pipeline is local-only (AC-018)', () => {
  it.each(FILES)('%s has no network access', (rel) => {
    const source = readFileSync(join(ROOT, rel), 'utf-8');
    expect(source.length).toBeGreaterThan(100); // not vacuous
    expect(NETWORK.test(source)).toBe(false);
  });

  it('the guard regex does flag a network call (not vacuous)', () => {
    expect(NETWORK.test("await fetch('https://x')")).toBe(true);
    expect(NETWORK.test("import https from 'node:https'")).toBe(true);
  });
});
