// SPDX-License-Identifier: EUPL-1.2

import type { ServiceContainer } from '../../mcp/types';
import type { Mode, SuccessResponse } from '../lib/output';
import { successEnvelope } from '../lib/output';

/** Read version from package.json at build time. */
const VERSION = '0.5.3';

async function safeCount(
  services: ServiceContainer,
  sql: string
): Promise<number> {
  try {
    // Canonical IDatabaseAccess seam — no raw better-sqlite3 handle reach-through.
    const row = await services.db.get(sql);
    return row?.count || 0;
  } catch {
    return 0;
  }
}

export async function runStatus(
  services: ServiceContainer,
  mode: Mode,
  dbPath: string
): Promise<SuccessResponse> {
  const entities = await safeCount(
    services,
    'SELECT COUNT(*) as count FROM entities WHERE is_current = 1'
  );
  const relations = await safeCount(
    services,
    'SELECT COUNT(*) as count FROM relations WHERE is_current = 1'
  );

  return successEnvelope(
    {
      version: VERSION,
      mode,
      db_path: dbPath,
      entities,
      relations,
    },
    mode
  );
}
