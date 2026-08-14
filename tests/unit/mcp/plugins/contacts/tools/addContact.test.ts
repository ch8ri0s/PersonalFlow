import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock zod/v4
vi.mock('zod/v4', async () => {
  const actual = await vi.importActual('zod');
  return { ...actual, default: actual };
});

// Mock the MCP SDK
vi.mock('@modelcontextprotocol/sdk/server/mcp.js', () => ({
  McpServer: vi.fn(),
}));

import { registerAddContact } from '../../../../../../src/mcp/plugins/contacts/tools/addContact';
import type {
  ServiceContainer,
  ToolGate,
} from '../../../../../../src/mcp/types';

const allow_gate: ToolGate = {
  allows: () => true,
  check: async () => true,
};

describe('add-contact tool', () => {
  let mock_server: any;
  let mock_services: Partial<ServiceContainer>;
  let tool_handler: any;

  beforeEach(() => {
    vi.clearAllMocks();

    mock_server = {
      registerTool: vi.fn((name: string, config: any, handler: any) => {
        tool_handler = handler;
      }),
    };

    mock_services = {
      contactWorkflowService: {
        createContact: vi.fn(),
        addNote: vi.fn(),
      } as any,
      entityService: {
        getEntity: vi.fn(),
      } as any,
    };

    registerAddContact(
      mock_server,
      mock_services as ServiceContainer,
      allow_gate
    );
  });

  it('registers tool with name "add-contact"', () => {
    expect(mock_server.registerTool).toHaveBeenCalledWith(
      'add-contact',
      expect.objectContaining({
        title: 'Add Contact',
        description: expect.stringContaining('Create a new contact'),
      }),
      expect.any(Function)
    );
  });

  it('creates a contact successfully', async () => {
    const mock_entity = {
      id: 'c-1',
      properties: { first_name: 'Marie', last_name: 'Dupont' },
    };
    (
      mock_services.contactWorkflowService as any
    ).createContact.mockResolvedValue({
      success: true,
      data: { entity: mock_entity },
    });

    const result = await tool_handler({
      first_name: 'Marie',
      last_name: 'Dupont',
      duplicate_handling: 'create_anyway',
    });

    expect(result.content).toHaveLength(1);
    const data = JSON.parse(result.content[0].text);
    expect(data.contact.id).toBe('c-1');
    expect(data.contact.first_name).toBe('Marie');
    expect(result).not.toHaveProperty('isError');
  });

  it('returns duplicates when found and duplicate_handling is check', async () => {
    (
      mock_services.contactWorkflowService as any
    ).createContact.mockResolvedValue({
      success: false,
      data: {
        duplicates: [
          { id: 'c-2', first_name: 'Marie', last_name: 'Dumont', score: 0.85 },
        ],
      },
    });

    const result = await tool_handler({
      first_name: 'Marie',
      duplicate_handling: 'check',
    });

    const data = JSON.parse(result.content[0].text);
    expect(data.duplicates_found).toHaveLength(1);
    expect(data.duplicates_found[0].similarity_score).toBe(0.85);
    expect(data.message).toContain('create_anyway');
  });

  it('creates note when note and how_we_met provided', async () => {
    const mock_entity = { id: 'c-1', properties: {} };
    (
      mock_services.contactWorkflowService as any
    ).createContact.mockResolvedValue({
      success: true,
      data: { entity: mock_entity },
    });
    (mock_services.contactWorkflowService as any).addNote.mockResolvedValue({
      success: true,
    });

    const result = await tool_handler({
      first_name: 'Alice',
      note: 'Interesting person',
      how_we_met: 'Conference',
      duplicate_handling: 'create_anyway',
    });

    expect(
      (mock_services.contactWorkflowService as any).addNote
    ).toHaveBeenCalledWith(
      expect.objectContaining({
        contactId: 'c-1',
        content: expect.stringContaining('Conference'),
      })
    );

    const data = JSON.parse(result.content[0].text);
    expect(data.note_created).toBe(true);
  });

  it('succeeds even when note creation fails', async () => {
    const mock_entity = { id: 'c-1', properties: {} };
    (
      mock_services.contactWorkflowService as any
    ).createContact.mockResolvedValue({
      success: true,
      data: { entity: mock_entity },
    });
    (mock_services.contactWorkflowService as any).addNote.mockRejectedValue(
      new Error('Note write failed')
    );

    const result = await tool_handler({
      first_name: 'Alice',
      note: 'Test',
      duplicate_handling: 'create_anyway',
    });

    const data = JSON.parse(result.content[0].text);
    expect(data.note_created).toBe(false);
    expect(result).not.toHaveProperty('isError');
  });

  it('returns error on service exception', async () => {
    (
      mock_services.contactWorkflowService as any
    ).createContact.mockRejectedValue(new Error('DB connection lost'));

    const result = await tool_handler({
      first_name: 'Test',
      duplicate_handling: 'create_anyway',
    });

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain('DB connection lost');
  });

  it('builds email and phone arrays in correct format', async () => {
    const mock_entity = { id: 'c-1', properties: {} };
    (
      mock_services.contactWorkflowService as any
    ).createContact.mockResolvedValue({
      success: true,
      data: { entity: mock_entity },
    });

    await tool_handler({
      first_name: 'Bob',
      emails: ['bob@work.com', 'bob@home.com'],
      phones: ['+1234', '+5678'],
      duplicate_handling: 'create_anyway',
    });

    const call_args = (mock_services.contactWorkflowService as any)
      .createContact.mock.calls[0][0];
    expect(call_args.contact_data.emails).toEqual([
      { address: 'bob@work.com', type: 'other', is_primary: true },
      { address: 'bob@home.com', type: 'other', is_primary: false },
    ]);
    expect(call_args.contact_data.phones).toEqual([
      { number: '+1234', type: 'other', is_primary: true },
      { number: '+5678', type: 'other', is_primary: false },
    ]);
  });
});
