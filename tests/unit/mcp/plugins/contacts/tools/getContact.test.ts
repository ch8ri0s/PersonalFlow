import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('zod/v4', async () => {
  const actual = await vi.importActual('zod');
  return { ...actual, default: actual };
});
vi.mock('@modelcontextprotocol/sdk/server/mcp.js', () => ({
  McpServer: vi.fn(),
}));

import { catalogRegistrar } from '../mcpToolTestHelpers';
import type { ServiceContainer } from '../../../../../../src/mcp/types';

/** Registers this one tool through the real catalog path (Story 69.3). */
const registerGetContact = catalogRegistrar('get-contact');

describe('get-contact tool', () => {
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
        getEntitiesByIds: vi
          .fn()
          .mockResolvedValue({ success: true, data: [] }),
      } as any,
      relationshipService: {
        getEntityRelations: vi.fn(),
        queryRelations: vi.fn(),
      } as any,
      noteFileService: {
        readNote: vi.fn(),
      } as any,
    };
    registerGetContact(mock_server, mock_services as ServiceContainer);
  });

  it('returns full contact profile', async () => {
    (mock_services.entityService as any).getEntity.mockResolvedValue({
      success: true,
      data: {
        id: 'c-1',
        created_at: '2026-01-01',
        properties: {
          first_name: 'Marie',
          last_name: 'Dupont',
          company: 'Acme',
          emails: [{ address: 'marie@acme.com' }],
        },
      },
    });
    (
      mock_services.relationshipService as any
    ).getEntityRelations.mockResolvedValue({
      success: true,
      data: [],
    });
    (mock_services.relationshipService as any).queryRelations.mockResolvedValue(
      {
        success: true,
        data: [],
      }
    );

    const result = await tool_handler({ id: 'c-1' });
    const data = JSON.parse(result.content[0].text);
    expect(data.contact.id).toBe('c-1');
    expect(data.contact.first_name).toBe('Marie');
    expect(data.contact.emails).toEqual(['marie@acme.com']);
    expect(data.relationships).toEqual([]);
    expect(data.notes).toBe('');
    expect(data.stats.total_relationships).toBe(0);
    expect(data.stats.total_notes).toBe(0);
  });

  describe('known_personally (Story 95.3)', () => {
    function stubContact(relations: any[] = []) {
      (mock_services.entityService as any).getEntity.mockResolvedValue({
        success: true,
        data: { id: 'c-1', properties: { first_name: 'Marie' } },
      });
      (
        mock_services.relationshipService as any
      ).getEntityRelations.mockResolvedValue({
        success: true,
        data: relations,
      });
    }

    it('is true for a marked contact, and no User shows in relationships', async () => {
      stubContact();
      (mock_services.relationshipService as any).getKnownPersonally = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: { contact_id: 'c-1', known_personally: true },
        });

      const result = await tool_handler({ id: 'c-1' });
      const data = JSON.parse(result.content[0].text);

      expect(data.known_personally).toBe(true);
      expect(data.relationships).toEqual([]);
      expect(
        (mock_services.relationshipService as any).getKnownPersonally
      ).toHaveBeenCalledWith('c-1');
    });

    it('is false for an unmarked or ended marker', async () => {
      stubContact();
      (mock_services.relationshipService as any).getKnownPersonally = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: { contact_id: 'c-1', known_personally: false },
        });

      const result = await tool_handler({ id: 'c-1' });
      expect(JSON.parse(result.content[0].text).known_personally).toBe(false);
    });

    it('is false when the read fails', async () => {
      stubContact();
      (mock_services.relationshipService as any).getKnownPersonally = vi
        .fn()
        .mockRejectedValue(new Error('db down'));

      const result = await tool_handler({ id: 'c-1' });
      expect(result.isError).toBeFalsy();
      expect(JSON.parse(result.content[0].text).known_personally).toBe(false);
    });
  });

  it('returns error when contact not found', async () => {
    (mock_services.entityService as any).getEntity.mockResolvedValue({
      success: false,
      data: null,
    });

    const result = await tool_handler({ id: 'nonexistent' });
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toMatch(
      /^No PersonalFLOW record with id `.+` was found\.$/
    );
  });

  it('includes network relationships and hydrates emails from has_email', async () => {
    (mock_services.entityService as any).getEntity
      .mockResolvedValueOnce({
        success: true,
        data: { id: 'c-1', properties: { first_name: 'Marie' } },
      })
      .mockResolvedValueOnce({
        success: true,
        data: {
          id: 'c-2',
          type: 'Contact',
          properties: { first_name: 'Pierre', last_name: 'Martin' },
        },
      });
    (
      mock_services.relationshipService as any
    ).getEntityRelations.mockResolvedValue({
      success: true,
      data: [
        {
          relation_type: 'knows',
          from_entity_id: 'c-1',
          to_entity_id: 'c-2',
          properties: { context: 'College' },
        },
        {
          relation_type: 'has_email',
          from_entity_id: 'c-1',
          to_entity_id: 'email-1',
        },
      ],
    });
    (mock_services.entityService as any).getEntitiesByIds.mockResolvedValue({
      success: true,
      data: [{ id: 'email-1', properties: { address: 'marie@acme.com' } }],
    });
    (mock_services.relationshipService as any).queryRelations.mockResolvedValue(
      {
        success: true,
        data: [],
      }
    );

    const result = await tool_handler({ id: 'c-1' });
    const data = JSON.parse(result.content[0].text);
    expect(data.contact.emails).toEqual(['marie@acme.com']);
    expect(data.relationships).toHaveLength(1);
    expect(data.relationships[0].type).toBe('knows');
    expect(data.relationships[0].direction).toBe('outgoing');
    expect(data.relationships[0].contact.first_name).toBe('Pierre');
    // Story 72.4: the inline ref carries its type, so the envelope declares it.
    expect(data.relationships[0].contact.type).toBe('Contact');
    expect(data.entity_refs).toContainEqual({ id: 'c-2', type: 'Contact' });
    expect(data.relationships[0].context).toBe('College');
  });

  it('includes notes from disk', async () => {
    (mock_services.entityService as any).getEntity.mockImplementation(
      async (id: string) => ({
        success: true,
        data:
          id === 'note-1'
            ? {
                id: 'note-1',
                type: 'Note',
                properties: { file_path: '/notes/note1.md' },
              }
            : { id: 'c-1', type: 'Contact', properties: {} },
      })
    );
    // Story 72.5: notes are reached through the contact's scoped relations.
    (
      mock_services.relationshipService as any
    ).getEntityRelations.mockResolvedValue({
      success: true,
      data: [
        {
          relation_type: 'has_note',
          from_entity_id: 'c-1',
          to_entity_id: 'note-1',
        },
      ],
    });
    (mock_services.noteFileService as any).readNote.mockResolvedValue({
      content: '# Meeting notes\nDiscussed project timeline.',
    });

    const result = await tool_handler({ id: 'c-1' });
    const data = JSON.parse(result.content[0].text);
    expect(data.notes).toContain('Meeting notes');
    expect(data.stats.total_notes).toBe(1);
    expect(data.relationships).toEqual([]);
  });

  it('gracefully handles relationship fetch failure', async () => {
    (mock_services.entityService as any).getEntity.mockResolvedValue({
      success: true,
      data: { id: 'c-1', properties: {} },
    });
    (
      mock_services.relationshipService as any
    ).getEntityRelations.mockRejectedValue(new Error('DB error'));
    (mock_services.relationshipService as any).queryRelations.mockResolvedValue(
      {
        success: true,
        data: [],
      }
    );

    const result = await tool_handler({ id: 'c-1' });
    const data = JSON.parse(result.content[0].text);
    expect(data.relationships).toEqual([]);
    expect(result).not.toHaveProperty('isError');
  });
});
