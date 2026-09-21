import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('zod/v4', async () => {
  const actual = await vi.importActual('zod');
  return { ...actual, default: actual };
});

vi.mock('@modelcontextprotocol/sdk/server/mcp.js', () => ({
  McpServer: vi.fn(),
}));

import {
  registerRecordInteraction,
  normalizeInstant,
} from '../../../../../../src/mcp/plugins/contacts/tools/recordInteraction';
import type {
  ServiceContainer,
  ToolGate,
} from '../../../../../../src/mcp/types';

const allow_gate: ToolGate = {
  allows: () => true,
  check: async () => true,
};

const deny_gate: ToolGate = {
  allows: () => true,
  check: async () => false,
};

const contact_entity = {
  id: 'c-1',
  type: 'Contact',
  properties: { first_name: 'Ada', last_name: 'Lovelace' },
};

describe('normalizeInstant', () => {
  it('canonicalizes any parseable date to UTC ISO', () => {
    expect(normalizeInstant('2026-09-20T10:00:00+02:00')).toBe(
      '2026-09-20T08:00:00.000Z'
    );
  });

  it('returns null for garbage', () => {
    expect(normalizeInstant('not a date')).toBeNull();
  });
});

describe('record-interaction tool', () => {
  let mock_server: any;
  let mock_services: any;
  let mock_repo: any;
  let tool_handler: any;

  function register(gate: ToolGate = allow_gate) {
    registerRecordInteraction(
      mock_server,
      mock_services as ServiceContainer,
      gate
    );
  }

  beforeEach(() => {
    vi.clearAllMocks();

    mock_server = {
      registerTool: vi.fn((_name: string, _config: any, handler: any) => {
        tool_handler = handler;
      }),
    };

    mock_repo = {
      recordInteraction: vi.fn(),
      getLatestInteraction: vi.fn().mockReturnValue({
        occurred_at: '2026-09-20T08:00:00.000Z',
        interaction_type: 'email',
        source: 'gmail',
      }),
    };

    mock_services = {
      entityService: {
        getEntity: vi.fn().mockResolvedValue({
          success: true,
          data: contact_entity,
        }),
      },
      repositoryManager: {
        getContactInteractionRepository: vi.fn().mockReturnValue(mock_repo),
      },
    };
  });

  it('registers tool with name "record-interaction"', () => {
    register();
    expect(mock_server.registerTool).toHaveBeenCalledWith(
      'record-interaction',
      expect.objectContaining({
        title: 'Record Interaction',
        description: expect.stringContaining('last contacted'),
      }),
      expect.any(Function)
    );
  });

  it('records an email with defaults and echoes the latest interaction', async () => {
    register();
    const result = await tool_handler({
      contact_id: 'c-1',
      occurred_at: '2026-09-20T10:00:00+02:00',
      source_ref: 'msg-123',
    });

    expect(result).not.toHaveProperty('isError');
    expect(mock_repo.recordInteraction).toHaveBeenCalledWith({
      contact_id: 'c-1',
      source: 'agent',
      interaction_type: 'email',
      occurred_at: '2026-09-20T08:00:00.000Z',
      source_ref: 'msg-123',
    });
    const data = JSON.parse(result.content[0].text);
    expect(data.success).toBe(true);
    expect(data.contact).toEqual({
      id: 'c-1',
      first_name: 'Ada',
      last_name: 'Lovelace',
    });
    expect(data.recorded.occurred_at).toBe('2026-09-20T08:00:00.000Z');
    expect(data.latest_interaction.source).toBe('gmail');
  });

  it('passes explicit source and interaction_type through', async () => {
    register();
    await tool_handler({
      contact_id: 'c-1',
      occurred_at: '2026-09-19T09:00:00Z',
      source_ref: 'evt-9',
      interaction_type: 'meeting',
      source: 'calendar',
    });

    expect(mock_repo.recordInteraction).toHaveBeenCalledWith(
      expect.objectContaining({ source: 'calendar', interaction_type: 'meeting' })
    );
  });

  it('rejects an unparseable occurred_at before touching the repository', async () => {
    register();
    const result = await tool_handler({
      contact_id: 'c-1',
      occurred_at: 'yesterday-ish',
      source_ref: 'msg-1',
    });

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain('Invalid occurred_at');
    expect(mock_repo.recordInteraction).not.toHaveBeenCalled();
  });

  it('returns error when the contact does not exist', async () => {
    mock_services.entityService.getEntity.mockResolvedValue({
      success: false,
      data: null,
    });
    register();
    const result = await tool_handler({
      contact_id: 'nope',
      occurred_at: '2026-09-19T09:00:00Z',
      source_ref: 'msg-1',
    });

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain('Contact not found: nope');
    expect(mock_repo.recordInteraction).not.toHaveBeenCalled();
  });

  it('refuses to record against a non-Contact entity', async () => {
    mock_services.entityService.getEntity.mockResolvedValue({
      success: true,
      data: { id: 'co-1', type: 'Company', properties: {} },
    });
    register();
    const result = await tool_handler({
      contact_id: 'co-1',
      occurred_at: '2026-09-19T09:00:00Z',
      source_ref: 'msg-1',
    });

    expect(result.isError).toBe(true);
    expect(mock_repo.recordInteraction).not.toHaveBeenCalled();
  });

  it('honours the write gate', async () => {
    register(deny_gate);
    const result = await tool_handler({
      contact_id: 'c-1',
      occurred_at: '2026-09-19T09:00:00Z',
      source_ref: 'msg-1',
    });

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain('disabled');
    expect(mock_repo.recordInteraction).not.toHaveBeenCalled();
  });

  it('returns error on exception', async () => {
    mock_repo.recordInteraction.mockImplementation(() => {
      throw new Error('SQLITE_BUSY');
    });
    register();
    const result = await tool_handler({
      contact_id: 'c-1',
      occurred_at: '2026-09-19T09:00:00Z',
      source_ref: 'msg-1',
    });

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain('SQLITE_BUSY');
  });
});
