import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('zod/v4', async () => {
  const actual = await vi.importActual('zod');
  return { ...actual, default: actual };
});
vi.mock('@modelcontextprotocol/sdk/server/mcp.js', () => ({
  McpServer: vi.fn(),
}));

import { registerDeleteContact } from '../../../../../../src/mcp/plugins/contacts/tools/deleteContact';
import type {
  ServiceContainer,
  ToolGate,
} from '../../../../../../src/mcp/types';

const allow_gate: ToolGate = {
  allows: () => true,
  check: async () => true,
};

describe('delete-contact tool', () => {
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
      entityService: {
        getEntity: vi.fn().mockResolvedValue({
          success: true,
          data: {
            id: 'c-1',
            type: 'Contact',
            properties: { first_name: 'Alice', last_name: 'Wong' },
          },
        }),
        getCascadeImpact: vi.fn().mockResolvedValue({
          success: true,
          data: { relationCount: 3, observationCount: 7 },
        }),
        deleteEntity: vi.fn().mockResolvedValue({ success: true, data: {} }),
      } as any,
    };
    registerDeleteContact(
      mock_server,
      mock_services as ServiceContainer,
      allow_gate
    );
  });

  it('previews cascade impact without deleting when confirm is false', async () => {
    const result = await tool_handler({ contact_id: 'c-1' });
    const data = JSON.parse(result.content[0].text);

    expect(data.deleted).toBe(false);
    expect(data.requires_confirmation).toBe(true);
    expect(data.contact).toEqual({ id: 'c-1', name: 'Alice Wong' });
    expect(data.cascade).toEqual({
      relations_ended: 3,
      observations_retained: 7,
    });
    expect(
      (mock_services.entityService as any).deleteEntity
    ).not.toHaveBeenCalled();
  });

  it('soft-deletes with cascade counts when confirm is true', async () => {
    const result = await tool_handler({ contact_id: 'c-1', confirm: true });
    const data = JSON.parse(result.content[0].text);

    expect(data.deleted).toBe(true);
    expect(data.cascade.relations_ended).toBe(3);
    expect(data.note).toContain('restored');
    expect(
      (mock_services.entityService as any).deleteEntity
    ).toHaveBeenCalledWith('c-1');
  });

  it('refuses to delete a non-contact entity', async () => {
    (mock_services.entityService as any).getEntity.mockResolvedValue({
      success: true,
      data: {
        id: 'co-1',
        type: 'Company',
        properties: { name: 'Acme' },
      },
    });

    const result = await tool_handler({ contact_id: 'co-1', confirm: true });
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain('Contact not found');
    expect(
      (mock_services.entityService as any).deleteEntity
    ).not.toHaveBeenCalled();
  });

  it('returns error when contact not found', async () => {
    (mock_services.entityService as any).getEntity.mockResolvedValue({
      success: false,
      data: null,
    });

    const result = await tool_handler({ contact_id: 'bad', confirm: true });
    expect(result.isError).toBe(true);
    expect(
      (mock_services.entityService as any).deleteEntity
    ).not.toHaveBeenCalled();
  });

  it('returns error when delete fails', async () => {
    (mock_services.entityService as any).deleteEntity.mockResolvedValue({
      success: false,
      error: 'db locked',
    });

    const result = await tool_handler({ contact_id: 'c-1', confirm: true });
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain('db locked');
  });

  it('refuses when delete consent has been revoked at runtime', async () => {
    const revoked_gate: ToolGate = {
      allows: () => true,
      check: async () => false,
    };
    registerDeleteContact(
      mock_server,
      mock_services as ServiceContainer,
      revoked_gate
    );

    const result = await tool_handler({ contact_id: 'c-1', confirm: true });
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain('disabled in PersonalFLOW');
    expect(
      (mock_services.entityService as any).deleteEntity
    ).not.toHaveBeenCalled();
  });
});
