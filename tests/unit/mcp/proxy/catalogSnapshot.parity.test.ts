// SPDX-License-Identifier: EUPL-1.2
/**
 * The proxy's committed `tools/list` snapshot equals `ledgerCatalog()` for
 * every profile (Story 70.5). On failure run `npm run mcp:snapshot:gen`.
 */
import { describe, it, expect } from 'vitest';
import catalogSnapshot from '../../../../src/mcp/proxy/catalogSnapshot.json';
import { ledgerCatalog } from '../../../../src/electron/main/agentDispatcher/ledgerCatalog';
import { AGENT_PROFILES } from '../../../../src/mcp/catalog/types';

describe('proxy catalog snapshot', () => {
  it('has exactly one entry per profile', () => {
    expect(Object.keys(catalogSnapshot).sort()).toEqual(
      [...AGENT_PROFILES].sort()
    );
  });

  it.each(AGENT_PROFILES)(
    'matches ledgerCatalog("%s") (regenerate with npm run mcp:snapshot:gen)',
    (profile) => {
      expect((catalogSnapshot as Record<string, unknown>)[profile]).toEqual(
        JSON.parse(JSON.stringify(ledgerCatalog(profile)))
      );
    }
  );
});
