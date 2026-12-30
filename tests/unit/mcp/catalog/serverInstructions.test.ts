// SPDX-License-Identifier: EUPL-1.2
/**
 * The MCP `instructions` the proxy sends at `initialize`: rendered from the
 * catalog, so the tools named and the tools withheld follow what the ledger
 * serves; short enough for every host that reads them.
 */
import { describe, it, expect } from 'vitest';
import { renderServerInstructions } from '../../../../src/mcp/catalog/serverInstructions';
import { catalogForProfile } from '../../../../src/mcp/catalog';
import {
  isLedgerServed,
  servedEntries,
} from '../../../../src/mcp/catalog/served';
import { AGENT_PROFILES } from '../../../../src/mcp/catalog/types';

describe('renderServerInstructions', () => {
  it.each(AGENT_PROFILES)(
    '%s: fits the hosts’ limits, and its first 512 characters stand alone',
    (profile) => {
      const text = renderServerInstructions(profile);
      // Claude Code cuts server instructions at 4,096 characters.
      expect(text.length).toBeLessThan(4096);
      // Codex: keep the first 512 characters self-contained. The precedence
      // rule and the "writes only propose" rule both fit in them.
      const head = text.slice(0, 512);
      expect(head).toContain('where it disagrees with them, follow the server');
      expect(head).toContain('Writes only propose');
      expect(text).not.toMatch(/\n{3,}/);
    }
  );

  it('names every served tool and withholds every unserved write by title', () => {
    const text = renderServerInstructions('full');
    for (const entry of servedEntries('full')) {
      expect(text).toContain(entry.name);
    }
    const unserved = catalogForProfile('full').filter(
      (entry) => !isLedgerServed(entry)
    );
    expect(unserved.length).toBeGreaterThan(0);
    for (const entry of unserved) {
      expect(text).not.toContain(entry.name);
      expect(text).toContain(entry.title);
    }
    expect(text).toContain(
      'Proposing contacts and links: add-contact, link-contacts.'
    );
    expect(text).toMatch(/Assistants are not given .+ or .+, and never merge/);
  });

  it('a profile with no served tools lists none and still says what never happens', () => {
    const empty = AGENT_PROFILES.find(
      (profile) => servedEntries(profile).length === 0
    );
    if (!empty) return;
    const text = renderServerInstructions(empty);
    expect(text).not.toContain('Read tools:');
    expect(text).toContain('Assistants never merge or delete.');
  });
});
