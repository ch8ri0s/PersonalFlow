// SPDX-License-Identifier: EUPL-1.2

import type { ServiceContainer } from '../../mcp/types';
import type { Mode, SuccessResponse } from '../lib/output';
import { successEnvelope } from '../lib/output';

/** Read version from package.json at build time. */
const VERSION = '0.5.3';

function safeCount(services: ServiceContainer, sql: string): number {
  try {
    const row = (services.db as any).db.prepare(sql).get();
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
  const entities = safeCount(
    services,
    'SELECT COUNT(*) as count FROM entities WHERE is_current = 1'
  );
  const relations = safeCount(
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
