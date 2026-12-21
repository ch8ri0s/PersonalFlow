// SPDX-License-Identifier: EUPL-1.2
/**
 * A real McpServer + Client pair with the agent catalog registered, for the
 * Story 69.3 catalog tests. Services are stubs: registration reads none.
 */
import { vi } from 'vitest';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';

import { installAuditLogging } from '../../../../src/mcp/audit';
import { registerCatalog } from '../../../../src/mcp/catalog/registerCatalog';
import { MCP_SERVER_INFO } from '../../../../src/mcp/serverInfo';
import type { ToolGate } from '../../../../src/mcp/consent';
import type { AgentProfile } from '../../../../src/mcp/catalog/types';
import { withLegacyAgentReads } from '../plugins/legacyAgentReads';

export const ALLOW_ALL: ToolGate = {
  check: async () => null,
};

export interface CatalogTestServer {
  client: Client;
  audit: { logEvent: ReturnType<typeof vi.fn> };
  services: Record<string, any>;
  close(): Promise<void>;
}

export async function startCatalogServer(
  options: {
    gate?: ToolGate;
    services?: Record<string, any>;
    profile?: AgentProfile;
  } = {}
): Promise<CatalogTestServer> {
  const audit = { logEvent: vi.fn().mockResolvedValue({ success: true }) };
  const services: Record<string, any> = {
    auditLogService: audit,
    ...options.services,
  };
  const server = new McpServer({ ...MCP_SERVER_INFO });
  installAuditLogging(server, audit);
  // Story 72.5: tools read through an agent read service over the stubs.
  registerCatalog(
    server,
    withLegacyAgentReads(services) as any,
    options.gate ?? ALLOW_ALL,
    options.profile ?? 'full'
  );

  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'catalog-test', version: 'test' });
  await server.connect(serverSide);
  await client.connect(clientSide);

  return {
    client,
    audit,
    services,
    async close() {
      await client.close();
      await server.close();
    },
  };
}

/** The parsed metadata of each audit entry written so far. */
export function auditEntries(audit: { logEvent: ReturnType<typeof vi.fn> }) {
  return audit.logEvent.mock.calls.map(([, description, metadata]) => ({
    description: description as string,
    meta: JSON.parse(metadata.metadata_json),
  }));
}
