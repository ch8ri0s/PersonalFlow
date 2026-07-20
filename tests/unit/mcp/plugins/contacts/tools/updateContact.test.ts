import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('zod/v4', async () => {
  const actual = await vi.importActual('zod');
  return { ...actual, default: actual };
});

vi.mock('@modelcontextprotocol/sdk/server/mcp.js', () => ({
  McpServer: vi.fn(),
}));

import { registerUpdateContact } from '../../../../../../src/mcp/plugins/contacts/tools/updateContact';
import type {
  ServiceContainer,
  ToolGate,
} from '../../../../../../src/mcp/types';

const allow_gate: ToolGate = {
  allows: () => true,
  check: async () => true,
};

describe('update-contact tool', () => {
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
        updateEntity: vi.fn(),
      } as any,
    };

    registerUpdateContact(
      mock_server,
      mock_services as ServiceContainer,
      allow_gate
    );
  });

  it('registers tool with name "update-contact"', () => {
    expect(mock_server.registerTool).toHaveBeenCalledWith(
      'update-contact',
      expect.objectContaining({
        title: 'Update Contact',
        description: expect.stringContaining('Update'),
      }),
      expect.any(Function)
    );
  });

  it('updates contact fields successfully', async () => {
    const updated_entity = {
      id: 'c-1',
      properties: {
        first_name: 'Alice',
        last_name: 'Martin',
        job_title: 'CTO',
        emails: [{ address: 'alice@new.com', type: 'work', is_primary: true }],
      },
    };
    (mock_services.entityService as any).updateEntity.mockResolvedValue({
      success: true,
      data: updated_entity,
    });

    const result = await tool_handler({
      id: 'c-1',
      job_title: 'CTO',
    });

    expect(result).not.toHaveProperty('isError');
    const data = JSON.parse(result.content[0].text);
    expect(data.contact.id).toBe('c-1');
    expect(data.contact.job_title).toBe('CTO');
  });

  it('builds email array with is_primary on first', async () => {
    (mock_services.entityService as any).updateEntity.mockResolvedValue({
      success: true,
      data: { id: 'c-1', properties: {} },
    });

    await tool_handler({
      id: 'c-1',
      emails: ['a@b.com', 'c@d.com'],
    });

    const call_args = (mock_services.entityService as any).updateEntity.mock
      .calls[0][1];
    expect(call_args.properties.emails).toEqual([
      { address: 'a@b.com', type: 'other', is_primary: true },
      { address: 'c@d.com', type: 'other', is_primary: false },
    ]);
  });

  it('builds phone array with is_primary on first', async () => {
    (mock_services.entityService as any).updateEntity.mockResolvedValue({
      success: true,
      data: { id: 'c-1', properties: {} },
    });

    await tool_handler({
      id: 'c-1',
      phones: ['+1111', '+2222'],
    });

    const call_args = (mock_services.entityService as any).updateEntity.mock
      .calls[0][1];
    expect(call_args.properties.phones).toEqual([
      { number: '+1111', type: 'other', is_primary: true },
      { number: '+2222', type: 'other', is_primary: false },
    ]);
  });

  it('only sends provided fields (partial update)', async () => {
    (mock_services.entityService as any).updateEntity.mockResolvedValue({
      success: true,
      data: { id: 'c-1', properties: {} },
    });

    await tool_handler({ id: 'c-1', company: 'Acme' });

    const call_args = (mock_services.entityService as any).updateEntity.mock
      .calls[0][1];
    expect(call_args.properties).toEqual({ company: 'Acme' });
    expect(call_args.properties).not.toHaveProperty('first_name');
  });

  it('returns error on update failure', async () => {
    (mock_services.entityService as any).updateEntity.mockResolvedValue({
      success: false,
      error: 'Not found',
    });

    const result = await tool_handler({ id: 'bad-id', first_name: 'X' });

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain('Not found');
  });

  it('returns error on exception', async () => {
    (mock_services.entityService as any).updateEntity.mockRejectedValue(
      new Error('DB error')
    );

    const result = await tool_handler({ id: 'c-1', first_name: 'X' });

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain('DB error');
  });
});
