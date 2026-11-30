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

import {
  allow_gate as openGate,
  catalogRegistrar,
} from '../mcpToolTestHelpers';
import { HANDLER_FAILED_MESSAGE } from '../../../../../../src/shared/agentSurface/agentSurfaceTypes';
import type {
  ServiceContainer,
  ToolGate,
} from '../../../../../../src/mcp/types';

/** Registers this one tool through the real catalog path (Story 69.3). */
const registerAddContact = catalogRegistrar('add-contact');

/** Story 72.4: the shared open gate (nothing redacted, Summaries Only off). */
const allow_gate: ToolGate = openGate;

function createdContact(id = 'c-1') {
  return {
    success: true,
    data: {
      contact: {
        id,
        type: 'Contact',
        properties: { first_name: 'Marie', last_name: 'Dupont' },
      },
      was_merged: false,
      created_relations: [],
      duplicates_found: [],
      warnings: [],
    },
  };
}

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

  it('creates a contact with skip_deduplication when create_anyway is set', async () => {
    (
      mock_services.contactWorkflowService as any
    ).createContact.mockResolvedValue(createdContact());

    const result = await tool_handler({
      first_name: 'Marie',
      last_name: 'Dupont',
      duplicate_handling: 'create_anyway',
    });

    expect(
      (mock_services.contactWorkflowService as any).createContact
    ).toHaveBeenCalledTimes(1);
    expect(
      (mock_services.contactWorkflowService as any).createContact
    ).toHaveBeenCalledWith(
      expect.objectContaining({
        skip_deduplication: true,
        auto_deduplicate: false,
        create_relations: true,
      })
    );

    expect(result.content).toHaveLength(1);
    const data = JSON.parse(result.content[0].text);
    expect(data.contact.id).toBe('c-1');
    expect(data.contact.first_name).toBe('Marie');
    expect(result).not.toHaveProperty('isError');
  });

  it('dry-runs check_only and returns matches without creating', async () => {
    (
      mock_services.contactWorkflowService as any
    ).createContact.mockResolvedValue({
      success: true,
      data: {
        contact: null,
        was_merged: false,
        created_relations: [],
        duplicates_found: [
          {
            id: 'c-2',
            type: 'Contact',
            properties: { first_name: 'Marie', last_name: 'Dumont' },
          },
        ],
        warnings: ['Found 1 exact duplicate(s) via hash match'],
        requires_confirmation: true,
      },
    });

    // The duplicate is in scope: the scoped re-read finds it.
    (mock_services.entityService as any).getEntity.mockResolvedValue({
      success: true,
      data: {
        id: 'c-2',
        type: 'Contact',
        properties: { first_name: 'Marie', last_name: 'Dumont' },
      },
    });

    const result = await tool_handler({
      first_name: 'Marie',
      emails: ['marie@example.com'],
      duplicate_handling: 'check',
    });

    expect(
      (mock_services.contactWorkflowService as any).createContact
    ).toHaveBeenCalledTimes(1);
    expect(
      (mock_services.contactWorkflowService as any).createContact
    ).toHaveBeenCalledWith(
      expect.objectContaining({
        check_only: true,
        auto_deduplicate: true,
        skip_deduplication: false,
        create_relations: false,
      })
    );

    const data = JSON.parse(result.content[0].text);
    expect(data.duplicates_found).toHaveLength(1);
    expect(data.duplicates_found[0].id).toBe('c-2');
    expect(data.duplicates_found[0].first_name).toBe('Marie');
    expect(data.message).toContain('create_anyway');
    // Story 77.1: a duplicate is refused through writeResults.ts.
    expect(data.result).toBe('refused');
    expect(data.reason).toBe('already_contact');
    expect(result).not.toHaveProperty('isError');
  });

  it('creates after a clean check_only dry-run', async () => {
    const create = (mock_services.contactWorkflowService as any).createContact;
    create
      .mockResolvedValueOnce({
        success: true,
        data: {
          contact: null,
          was_merged: false,
          created_relations: [],
          duplicates_found: [],
          warnings: [],
        },
      })
      .mockResolvedValueOnce(createdContact('c-new'));

    const result = await tool_handler({
      first_name: 'Marie',
      last_name: 'Dupont',
      duplicate_handling: 'check',
    });

    expect(create).toHaveBeenCalledTimes(2);
    expect(create.mock.calls[0][0]).toMatchObject({ check_only: true });
    expect(create.mock.calls[1][0]).toMatchObject({
      skip_deduplication: true,
      auto_deduplicate: false,
    });

    const data = JSON.parse(result.content[0].text);
    expect(data.contact.id).toBe('c-new');
    expect(data.result).toBe('applied');
    expect(data.reason).toBeUndefined();
  });

  it('creates note when note and how_we_met provided', async () => {
    (
      mock_services.contactWorkflowService as any
    ).createContact.mockResolvedValue(createdContact());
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
    (
      mock_services.contactWorkflowService as any
    ).createContact.mockResolvedValue(createdContact());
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

    // Story 72.5 (D3): every failure answers with the generic failure text,
    // so a collision with a private record reads like a genuine failure.
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toBe(HANDLER_FAILED_MESSAGE);
  });

  it('builds email and phone arrays in correct format', async () => {
    (
      mock_services.contactWorkflowService as any
    ).createContact.mockResolvedValue(createdContact());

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
