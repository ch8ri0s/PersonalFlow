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
} from '../../contacts/mcpToolTestHelpers';
import type {
  ServiceContainer,
  ToolGate,
} from '../../../../../../src/mcp/types';

/** Registers this one tool through the real catalog path (Story 69.3). */
const registerLinkContacts = catalogRegistrar('link-contacts');

/** Story 72.4: the shared open gate (nothing redacted, Summaries Only off). */
const allow_gate: ToolGate = openGate;

describe('link-contacts tool', () => {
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
        getEntity: vi.fn(async (id: string) => ({
          success: true,
          data: {
            id,
            type: 'Contact',
            properties:
              id === 'c-2'
                ? { first_name: 'Bob', last_name: 'Jones' }
                : { first_name: 'Alice', last_name: 'Smith' },
          },
        })),
      } as any,
      relationshipService: {
        createRelation: vi.fn(),
      } as any,
    };
    registerLinkContacts(
      mock_server,
      mock_services as ServiceContainer,
      allow_gate
    );
  });

  it('creates a typed relation between two contacts', async () => {
    (mock_services.relationshipService as any).createRelation.mockResolvedValue(
      {
        success: true,
        data: { id: 'rel-1' },
      }
    );

    const result = await tool_handler({
      from_id: 'c-1',
      to_id: 'c-2',
      type: 'colleague_of',
      context: 'Same team at Acme',
    });

    const data = JSON.parse(result.content[0].text);
    expect(data.relation.type).toBe('colleague_of');
    expect(data.relation.context).toBe('Same team at Acme');
    expect(result).not.toHaveProperty('isError');
    expect(
      (mock_services.relationshipService as any).createRelation
    ).toHaveBeenCalledWith({
      from: 'c-1',
      to: 'c-2',
      type: 'colleague_of',
      properties: { context: 'Same team at Acme' },
    });
  });

  it('creates relation without context', async () => {
    (mock_services.relationshipService as any).createRelation.mockResolvedValue(
      {
        success: true,
        data: { id: 'rel-2' },
      }
    );

    const result = await tool_handler({
      from_id: 'c-1',
      to_id: 'c-2',
      type: 'knows',
    });

    const data = JSON.parse(result.content[0].text);
    expect(data.relation.context).toBeNull();
    expect(
      (mock_services.relationshipService as any).createRelation
    ).toHaveBeenCalledWith({
      from: 'c-1',
      to: 'c-2',
      type: 'knows',
      properties: {},
    });
  });

  it('refuses to link a non-contact entity', async () => {
    (mock_services.entityService as any).getEntity.mockImplementation(
      async (id: string) => ({
        success: true,
        data:
          id === 'co-1'
            ? { id, type: 'Company', properties: { name: 'Acme' } }
            : {
                id,
                type: 'Contact',
                properties: { first_name: 'Alice', last_name: 'Smith' },
              },
      })
    );

    const result = await tool_handler({
      from_id: 'c-1',
      to_id: 'co-1',
      type: 'works_at',
    });

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain('Contact not found: co-1');
    expect(
      (mock_services.relationshipService as any).createRelation
    ).not.toHaveBeenCalled();
  });

  it('returns error when relation creation fails', async () => {
    (mock_services.relationshipService as any).createRelation.mockResolvedValue(
      {
        success: false,
        error: 'Entity not found',
      }
    );

    const result = await tool_handler({
      from_id: 'c-1',
      to_id: 'c-bad',
      type: 'knows',
    });

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain('Entity not found');
  });
  // Story 95.1: the tool vocabulary is the shared person list (+ met_at,
  // works_at, formerly_at), so `manages` is accepted and `colleagues` is not.
  it('accepts manages in the tool input schema and rejects colleagues', () => {
    const config = mock_server.registerTool.mock.calls[0][1];
    const schema = config.inputSchema;
    const base = { from_id: 'c-1', to_id: 'c-2' };
    expect(schema.safeParse({ ...base, type: 'manages' }).success).toBe(true);
    expect(schema.safeParse({ ...base, type: 'colleagues' }).success).toBe(
      false
    );
  });

  it('passes the validator naming error through to the assistant', async () => {
    (mock_services.relationshipService as any).createRelation.mockResolvedValue(
      {
        success: false,
        error:
          'Relationship validation failed:\nAlice Smith and Bob Jones are already recorded: Bob Jones knows Alice Smith',
      }
    );

    const result = await tool_handler({
      from_id: 'c-1',
      to_id: 'c-2',
      type: 'knows',
    });

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain(
      'Alice Smith and Bob Jones are already recorded: Bob Jones knows Alice Smith'
    );
  });
});
