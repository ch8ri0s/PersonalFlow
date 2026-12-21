import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('zod/v4', async () => {
  const actual = await vi.importActual('zod');
  return { ...actual, default: actual };
});

vi.mock('@modelcontextprotocol/sdk/server/mcp.js', () => ({
  McpServer: vi.fn(),
}));

import {
  allow_gate as openGate,
  catalogRegistrar,
} from '../mcpToolTestHelpers';
import type {
  ServiceContainer,
  ToolGate,
} from '../../../../../../src/mcp/types';

/** Registers this one tool through the real catalog path (Story 69.3). */
const registerAddNote = catalogRegistrar('add-note');

/** Story 72.4: the shared open gate (nothing redacted, Summaries Only off). */
const allow_gate: ToolGate = openGate;

describe('add-note tool', () => {
  let mock_server: any;
  let mock_services: Partial<ServiceContainer>;
  let tool_handler: any;

  beforeEach(() => {
    vi.clearAllMocks();

    mock_server = {
      registerTool: vi.fn((_name: string, _config: any, handler: any) => {
        tool_handler = handler;
      }),
    };

    mock_services = {
      entityService: {
        getEntity: vi.fn(),
      } as any,
      contactWorkflowService: {
        addNote: vi.fn(),
      } as any,
    };

    registerAddNote(mock_server, mock_services as ServiceContainer, allow_gate);
  });

  it('registers tool with name "add-note"', () => {
    expect(mock_server.registerTool).toHaveBeenCalledWith(
      'add-note',
      expect.objectContaining({
        title: 'Add Note',
        description: expect.stringContaining('markdown note'),
      }),
      expect.any(Function)
    );
  });

  it('adds note to existing contact', async () => {
    (mock_services.entityService as any).getEntity.mockResolvedValue({
      success: true,
      data: {
        id: 'c-1',
        properties: { first_name: 'Alice', last_name: 'Martin' },
      },
    });
    (mock_services.contactWorkflowService as any).addNote.mockResolvedValue({
      success: true,
    });

    const result = await tool_handler({
      contact_id: 'c-1',
      content: 'Met at conference',
    });

    expect(result).not.toHaveProperty('isError');
    const data = JSON.parse(result.content[0].text);
    expect(data.success).toBe(true);
    expect(data.contact.id).toBe('c-1');
    expect(data.contact.first_name).toBe('Alice');
  });

  it('returns error when contact not found', async () => {
    (mock_services.entityService as any).getEntity.mockResolvedValue({
      success: false,
      data: null,
    });

    const result = await tool_handler({
      contact_id: 'bad-id',
      content: 'Test',
    });

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toMatch(
      /^No PersonalFLOW record with id `.+` was found\.$/
    );
  });

  it('returns error when addNote service fails', async () => {
    (mock_services.entityService as any).getEntity.mockResolvedValue({
      success: true,
      data: { id: 'c-1', properties: {} },
    });
    (mock_services.contactWorkflowService as any).addNote.mockResolvedValue({
      success: false,
      error: 'Disk full',
    });

    const result = await tool_handler({ contact_id: 'c-1', content: 'Test' });

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain('Disk full');
  });

  it('passes custom heading to addNote', async () => {
    (mock_services.entityService as any).getEntity.mockResolvedValue({
      success: true,
      data: { id: 'c-1', properties: {} },
    });
    (mock_services.contactWorkflowService as any).addNote.mockResolvedValue({
      success: true,
    });

    await tool_handler({
      contact_id: 'c-1',
      content: 'Details here',
      heading: 'Meeting Notes',
    });

    expect(
      (mock_services.contactWorkflowService as any).addNote
    ).toHaveBeenCalledWith(
      expect.objectContaining({
        contactId: 'c-1',
        content: 'Details here',
        title: 'Meeting Notes',
      })
    );
  });

  it('defaults heading to ISO date when not provided', async () => {
    (mock_services.entityService as any).getEntity.mockResolvedValue({
      success: true,
      data: { id: 'c-1', properties: {} },
    });
    (mock_services.contactWorkflowService as any).addNote.mockResolvedValue({
      success: true,
    });

    await tool_handler({ contact_id: 'c-1', content: 'Test' });

    const call_args = (mock_services.contactWorkflowService as any).addNote.mock
      .calls[0][0];
    expect(call_args.title).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('returns error on exception', async () => {
    (mock_services.entityService as any).getEntity.mockRejectedValue(
      new Error('Connection lost')
    );

    const result = await tool_handler({ contact_id: 'c-1', content: 'Test' });

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain('Connection lost');
  });
});
