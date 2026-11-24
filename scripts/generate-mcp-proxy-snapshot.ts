// SPDX-License-Identifier: EUPL-1.2
/**
 * Regenerates the stdio proxy's `tools/list` snapshot (Story 70.5).
 *
 *   npm run mcp:snapshot:gen
 *
 * Writes `src/mcp/proxy/catalogSnapshot.json`: the ledger `catalog` of every
 * profile (`ledgerCatalog()`, the same JSON Schema the ledger serves). The
 * file is committed; `tests/unit/mcp/proxy/catalogSnapshot.parity.test.ts`
 * fails when it drifts from `ledgerCatalog()`.
 *
 * Runs under tsx, outside the proxy bundle: `ledgerCatalog` uses the 1.x SDK's
 * schema converter and the catalog's Zod inputs, none of which the proxy may
 * carry.
 */
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { ledgerCatalog } from '../src/electron/main/agentDispatcher/ledgerCatalog';
import { AGENT_PROFILES } from '../src/mcp/catalog/types';

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const TARGET = join(REPO_ROOT, 'src/mcp/proxy/catalogSnapshot.json');

const snapshot = Object.fromEntries(
  AGENT_PROFILES.map((profile) => [profile, ledgerCatalog(profile)])
);

writeFileSync(TARGET, `${JSON.stringify(snapshot, null, 2)}\n`, 'utf8');

console.log(
  `Generated catalogSnapshot.json (${AGENT_PROFILES.map(
    (profile) => `${profile}: ${snapshot[profile].tools.length} tools`
  ).join(', ')})`
);
