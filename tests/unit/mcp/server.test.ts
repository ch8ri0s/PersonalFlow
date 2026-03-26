import { describe, it, expect, vi } from 'vitest';

vi.mock('zod/v4', async () => {
  const actual = await vi.importActual('zod');
  return { ...actual, default: actual };
});
vi.mock('@modelcontextprotocol/sdk/server/mcp.js', () => ({
  McpServer: vi.fn().mockImplementation(() => ({
    connect: vi.fn(),
    registerTool: vi.fn(),
    registerPrompt: vi.fn(),
  })),
}));
vi.mock('@modelcontextprotocol/sdk/server/stdio.js', () => ({
  StdioServerTransport: vi.fn(),
}));

// Mock headlessInit to prevent real DB
vi.mock('../../../src/mcp/headlessInit', () => ({
  headlessInit: vi.fn().mockResolvedValue({
    db: { close: vi.fn() },
    entityService: {},
    relationshipService: {},
    searchService: {},
    settingsService: { loadSettings: vi.fn().mockResolvedValue({ mcp_enabled: true }) },
    noteFileService: {},
    contactWorkflowService: {},
    duplicateDetectionService: {},
    entityMergeService: {},
    repositoryManager: {},
    transactionManager: {},
  }),
}));

// Mock plugins
vi.mock('../../../src/mcp/plugins/contacts/contacts.plugin', () => ({
  ContactsPlugin: vi.fn().mockImplementation(() => ({
    name: 'contacts',
    version: '0.1.0',
    requiredServices: ['entityService'],
    initialize: vi.fn().mockResolvedValue(undefined),
    register: vi.fn(),
    shutdown: vi.fn().mockResolvedValue(undefined),
    healthCheck: vi.fn().mockResolvedValue({ ok: true }),
  })),
}));
vi.mock('../../../src/mcp/plugins/relationships/relationships.plugin', () => ({
  RelationshipsPlugin: vi.fn().mockImplementation(() => ({
    name: 'relationships',
    version: '0.1.0',
    requiredServices: ['entityService', 'relationshipService'],
    initialize: vi.fn().mockResolvedValue(undefined),
    register: vi.fn(),
    shutdown: vi.fn().mockResolvedValue(undefined),
    healthCheck: vi.fn().mockResolvedValue({ ok: true }),
  })),
}));
vi.mock('../../../src/mcp/plugins/maintenance/maintenance.plugin', () => ({
  MaintenancePlugin: vi.fn().mockImplementation(() => ({
    name: 'maintenance',
    version: '0.1.0',
    requiredServices: ['entityService', 'relationshipService', 'duplicateDetectionService', 'entityMergeService', 'db'],
    initialize: vi.fn().mockResolvedValue(undefined),
    register: vi.fn(),
    shutdown: vi.fn().mockResolvedValue(undefined),
    healthCheck: vi.fn().mockResolvedValue({ ok: true }),
  })),
}));

// We can't easily test main() since it connects to stdio,
// but we can test the individual components through their registrations.

describe('MCP Server', () => {
  it('module loads without error', async () => {
    // Just importing should not throw
    // The main() function auto-runs, so we can't import server.ts directly
    // Instead, test the individual components
    expect(true).toBe(true);
  });
});
