import { describe, it, expect, vi, beforeEach } from 'vitest';

import { normalizeInstant } from '../../../../../../src/mcp/plugins/contacts/tools/recordInteraction';
import type { ToolGate } from '../../../../../../src/mcp/types';
import {
  allow_gate,
  deny_gate,
  captureTool,
  catalogRegistrar,
} from '../mcpToolTestHelpers';

/** Registers this one tool through the real catalog path (Story 69.3). */
const registerRecordInteraction = catalogRegistrar('record-interaction');

const contact_entity = {
  id: 'c-1',
  type: 'Contact',
  properties: { first_name: 'Ada', last_name: 'Lovelace' },
};

/** A well-formed call; individual tests override the field under test. */
const VALID_ARGS = {
  contact_id: 'c-1',
  occurred_at: '2026-09-19T09:00:00Z',
  source_ref: 'msg-1',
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
  let mock_services: any;
  let mock_repo: any;

  /** Register with the given gate and invoke once. */
  function call(
    overrides: Record<string, unknown> = {},
    gate: ToolGate = allow_gate
  ) {
    const { handler } = captureTool(
      registerRecordInteraction,
      mock_services,
      gate
    );
    return handler({ ...VALID_ARGS, ...overrides });
  }

  beforeEach(() => {
    vi.clearAllMocks();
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
        getEntity: vi
          .fn()
          .mockResolvedValue({ success: true, data: contact_entity }),
      },
      repositoryManager: {
        getContactInteractionRepository: vi.fn().mockReturnValue(mock_repo),
      },
    };
  });

  it('registers tool with name "record-interaction"', () => {
    const { server } = captureTool(registerRecordInteraction, mock_services);
    expect(server.registerTool).toHaveBeenCalledWith(
      'record-interaction',
      expect.objectContaining({
        title: 'Record Interaction',
        description: expect.stringContaining('last contacted'),
      }),
      expect.any(Function)
    );
  });

  it('records an email with defaults and echoes the latest interaction', async () => {
    const result = await call({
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
    await call({
      source_ref: 'evt-9',
      interaction_type: 'meeting',
      source: 'agent',
    });

    expect(mock_repo.recordInteraction).toHaveBeenCalledWith(
      expect.objectContaining({
        source: 'agent',
        interaction_type: 'meeting',
      })
    );
  });

  // Story 89.5: a hidden source would never count toward "Last contacted",
  // so an assistant's gmail/calendar interaction is stored as `agent`.
  it.each(['gmail', 'calendar'] as const)(
    'stores a hidden %s source as agent and echoes the stored value',
    async (source) => {
      const result = await call({
        source_ref: 'evt-9',
        interaction_type: 'meeting',
        source,
      });

      expect(mock_repo.recordInteraction).toHaveBeenCalledWith(
        expect.objectContaining({
          source: 'agent',
          interaction_type: 'meeting',
        })
      );
      const data = JSON.parse(result.content[0].text);
      expect(data.recorded.source).toBe('agent');
    }
  );

  it('rejects an unparseable occurred_at before touching the repository', async () => {
    const result = await call({ occurred_at: 'yesterday-ish' });

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain('Invalid occurred_at');
    expect(mock_repo.recordInteraction).not.toHaveBeenCalled();
  });

  it('returns error when the contact does not exist', async () => {
    mock_services.entityService.getEntity.mockResolvedValue({
      success: false,
      data: null,
    });
    const result = await call({ contact_id: 'nope' });

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toBe(
      'No PersonalFLOW record with id `nope` was found.'
    );
    expect(mock_repo.recordInteraction).not.toHaveBeenCalled();
  });

  it('refuses to record against a non-Contact entity', async () => {
    mock_services.entityService.getEntity.mockResolvedValue({
      success: true,
      data: { id: 'co-1', type: 'Company', properties: {} },
    });
    const result = await call({ contact_id: 'co-1' });

    expect(result.isError).toBe(true);
    expect(mock_repo.recordInteraction).not.toHaveBeenCalled();
  });

  it('honours the write gate', async () => {
    const result = await call({}, deny_gate);

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain('TOOL_OFF');
    expect(mock_repo.recordInteraction).not.toHaveBeenCalled();
  });

  it('returns error on exception', async () => {
    mock_repo.recordInteraction.mockImplementation(() => {
      throw new Error('SQLITE_BUSY');
    });
    const result = await call();

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain('SQLITE_BUSY');
  });
});
