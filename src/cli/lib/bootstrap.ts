// SPDX-License-Identifier: EUPL-1.2
/**
 * CLI headless bootstrap — reuses the MCP server's headlessInit.
 */

import { headlessInit } from '../../mcp/headlessInit';
import type { ServiceContainer } from '../../mcp/types';

let services: ServiceContainer | null = null;

/** Boot the service layer headlessly. Caches for the process lifetime. */
export async function getServices(dbPath?: string): Promise<ServiceContainer> {
  if (!services) {
    services = await headlessInit(dbPath);
  }
  return services;
}

/** Shut down cleanly — close DB, checkpoint WAL. */
export async function shutdown(): Promise<void> {
  if (services) {
    await services.db.close();
    services = null;
  }
}
