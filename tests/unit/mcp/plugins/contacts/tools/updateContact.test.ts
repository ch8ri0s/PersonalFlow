import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('zod/v4', async () => {
  const actual = await vi.importActual('zod');
  return { ...actual, default: actual };
});

vi.mock('@modelcontextprotocol/sdk/server/mcp.js', () => ({
  McpServer: vi.fn(),
}));

const normalizeEntityTags = vi.hoisted(() =>
  vi.fn().mockResolvedValue({
    tags_created: 0,
    relations_created: 0,
    relations_retired: 0,
  })
);

import {
  allow_gate as openGate,
  catalogRegistrar,
} from '../mcpToolTestHelpers';
import type {
  ServiceContainer,
  ToolGate,
} from '../../../../../../src/mcp/types';

/** Registers this one tool through the real catalog path (Story 69.3). */
const registerUpdateContact = catalogRegistrar('update-contact');

/** Story 72.4: the shared open gate (nothing redacted, Summaries Only off). */
const allow_gate: ToolGate = openGate;

describe('update-contact tool', () => {
  let mock_server: any;
  let mock_services: Partial<ServiceContainer>;
  let tool_handler: any;

  beforeEach(() => {
    vi.clearAllMocks();
    normalizeEntityTags.mockResolvedValue({
      tags_created: 0,
      relations_created: 0,
      relations_retired: 0,
    });

    mock_server = {
      registerTool: vi.fn((_name: string, _config: any, handler: any) => {
        tool_handler = handler;
      }),
    };

    mock_services = {
      entityService: {
        getEntitiesByIds: vi
          .fn()
          .mockResolvedValue({ success: true, data: [] }),
      } as any,
      relationshipService: {
        // Story 72.5: existing methods are read through the scoped relations.
        getEntityRelations: vi
          .fn()
          .mockResolvedValue({ success: true, data: [] }),
      } as any,
      contactWorkflowService: {
        updateContact: vi.fn(),
      } as any,
      contactRelationService: {
        findOrCreateCompany: vi.fn(),
        createWorksAtRelation: vi.fn(),
      } as any,
      tagNormalizationService: { normalizeEntityTags } as any,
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

  it('updates scalar fields through the contact workflow', async () => {
    const updated_entity = {
      id: 'c-1',
      properties: {
        first_name: 'Alice',
        last_name: 'Martin',
        job_title: 'CTO',
      },
    };
    (
      mock_services.contactWorkflowService as any
    ).updateContact.mockResolvedValue({
      success: true,
      data: { contact: updated_entity },
    });

    const result = await tool_handler({
      id: 'c-1',
      job_title: 'CTO',
    });

    expect(result).not.toHaveProperty('isError');
    const data = JSON.parse(result.content[0].text);
    expect(data.contact.id).toBe('c-1');
    expect(data.contact.job_title).toBe('CTO');
    // Story 77.1: a write result from writeResults.ts.
    expect(data.result).toBe('applied');
    expect(
      (mock_services.contactWorkflowService as any).updateContact
    ).toHaveBeenCalledWith('c-1', {
      contact_data: { job_title: 'CTO' },
    });
  });

  it('echoes no company key when the scoped re-read finds nothing (D2/D8)', async () => {
    (
      mock_services.contactWorkflowService as any
    ).updateContact.mockResolvedValue({
      success: true,
      data: {
        contact: {
          id: 'c-1',
          properties: {
            first_name: 'Vera',
            job_title: 'CTO',
            company: 'Acme',
            company_name: 'Acme',
            company_id: 'co-acme',
            headline: 'CTO at Acme',
            company_logo_url: 'https://cdn.test/acme-logo.png',
          },
        },
      },
    });

    const result = await tool_handler({ id: 'c-1', job_title: 'CTO' });

    expect(result).not.toHaveProperty('isError');
    const text = result.content[0].text as string;
    expect(JSON.parse(text).contact.company).toBeNull();
    expect(text.toLowerCase()).not.toContain('acme');
  });

  it('replaces emails via add/remove on has_email relations', async () => {
    (
      mock_services.relationshipService as any
    ).getEntityRelations.mockResolvedValue({
      success: true,
      data: [
        {
          relation_type: 'has_email',
          from_entity_id: 'c-1',
          to_entity_id: 'email-old',
        },
      ],
    });
    (mock_services.entityService as any).getEntitiesByIds.mockResolvedValue({
      success: true,
      data: [{ id: 'email-old', properties: { address: 'old@acme.com' } }],
    });
    (
      mock_services.contactWorkflowService as any
    ).updateContact.mockResolvedValue({
      success: true,
      data: { contact: { id: 'c-1', properties: { first_name: 'Alice' } } },
    });

    const result = await tool_handler({
      id: 'c-1',
      emails: ['a@b.com', 'c@d.com'],
    });

    expect(result).not.toHaveProperty('isError');
    const options = (mock_services.contactWorkflowService as any).updateContact
      .mock.calls[0][1];
    expect(options.add_emails).toEqual([
      { address: 'a@b.com', type: 'other', is_primary: true },
      { address: 'c@d.com', type: 'other', is_primary: false },
    ]);
    expect(options.remove_emails).toEqual(['email-old']);
    expect(options.contact_data).toBeUndefined();
  });

  it('keeps a normalized email match and does not promote a new secondary email', async () => {
    (
      mock_services.relationshipService as any
    ).getEntityRelations.mockResolvedValue({
      success: true,
      data: [
        {
          relation_type: 'has_email',
          from_entity_id: 'c-1',
          to_entity_id: 'email-primary',
        },
        {
          relation_type: 'has_email',
          from_entity_id: 'c-1',
          to_entity_id: 'email-stale',
        },
      ],
    });
    (mock_services.entityService as any).getEntitiesByIds.mockResolvedValue({
      success: true,
      data: [
        {
          id: 'email-primary',
          properties: { address: 'Ada@Example.com' },
        },
        {
          id: 'email-stale',
          properties: { address: 'stale@example.com' },
        },
      ],
    });
    (
      mock_services.contactWorkflowService as any
    ).updateContact.mockResolvedValue({
      success: true,
      data: { contact: { id: 'c-1', properties: {} } },
    });

    await tool_handler({
      id: 'c-1',
      emails: [' ada@example.COM ', 'new@example.com'],
    });

    const options = (mock_services.contactWorkflowService as any).updateContact
      .mock.calls[0][1];
    expect(options.add_emails).toEqual([
      {
        address: 'new@example.com',
        type: 'other',
        is_primary: false,
      },
    ]);
    expect(options.remove_emails).toEqual(['email-stale']);
    expect(options.remove_emails).not.toContain('email-primary');
  });

  it('replaces phones via add/remove on has_phone relations', async () => {
    (
      mock_services.relationshipService as any
    ).getEntityRelations.mockResolvedValue({
      success: true,
      data: [
        {
          relation_type: 'has_phone',
          from_entity_id: 'c-1',
          to_entity_id: 'phone-old',
        },
      ],
    });
    (mock_services.entityService as any).getEntitiesByIds.mockResolvedValue({
      success: true,
      data: [{ id: 'phone-old', properties: { number: '+1111' } }],
    });
    (
      mock_services.contactWorkflowService as any
    ).updateContact.mockResolvedValue({
      success: true,
      data: { contact: { id: 'c-1', properties: {} } },
    });

    await tool_handler({
      id: 'c-1',
      phones: ['+2222'],
    });

    const options = (mock_services.contactWorkflowService as any).updateContact
      .mock.calls[0][1];
    expect(options.add_phones).toEqual([
      { number: '+2222', type: 'other', is_primary: true },
    ]);
    expect(options.remove_phones).toEqual(['phone-old']);
  });

  it('only sends provided scalar fields (partial update)', async () => {
    (
      mock_services.contactWorkflowService as any
    ).updateContact.mockResolvedValue({
      success: true,
      data: { contact: { id: 'c-1', properties: {} } },
    });
    (
      mock_services.contactRelationService as any
    ).findOrCreateCompany.mockResolvedValue({
      id: 'co-1',
      type: 'Company',
      name: 'Acme',
    });
    (
      mock_services.contactRelationService as any
    ).createWorksAtRelation.mockResolvedValue({ id: 'rel-1' });

    await tool_handler({ id: 'c-1', company: 'Acme' });

    const options = (mock_services.contactWorkflowService as any).updateContact
      .mock.calls[0][1];
    expect(options.contact_data).toEqual({ company: 'Acme' });
    expect(options.contact_data).not.toHaveProperty('first_name');
    expect(
      (mock_services.contactRelationService as any).findOrCreateCompany
    ).toHaveBeenCalledWith('Acme');
    expect(
      (mock_services.contactRelationService as any).createWorksAtRelation
    ).toHaveBeenCalledWith(
      { id: 'c-1', properties: {} },
      { id: 'co-1', type: 'Company', name: 'Acme' },
      { isCurrent: true }
    );
  });

  it('dual-writes tags onto tagged_with relations', async () => {
    (
      mock_services.contactWorkflowService as any
    ).updateContact.mockResolvedValue({
      success: true,
      data: { contact: { id: 'c-1', properties: { tags: ['vip'] } } },
    });

    const result = await tool_handler({ id: 'c-1', tags: ['vip'] });

    expect(result).not.toHaveProperty('isError');
    const options = (mock_services.contactWorkflowService as any).updateContact
      .mock.calls[0][1];
    expect(options.contact_data).toEqual({ tags: ['vip'] });
    expect(normalizeEntityTags).toHaveBeenCalledWith('c-1');
  });

  it('returns an error when works_at cannot be created', async () => {
    (
      mock_services.contactWorkflowService as any
    ).updateContact.mockResolvedValue({
      success: true,
      data: { contact: { id: 'c-1', properties: { company: 'Acme' } } },
    });
    (
      mock_services.contactRelationService as any
    ).findOrCreateCompany.mockResolvedValue({
      id: 'co-1',
      type: 'Company',
      name: 'Acme',
    });
    (
      mock_services.contactRelationService as any
    ).createWorksAtRelation.mockResolvedValue(null);

    const result = await tool_handler({ id: 'c-1', company: 'Acme' });

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain('employment relationship');
  });

  it('returns error on update failure', async () => {
    (
      mock_services.contactWorkflowService as any
    ).updateContact.mockResolvedValue({
      success: false,
      error: 'Not found',
    });

    const result = await tool_handler({ id: 'bad-id', first_name: 'X' });

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain('Not found');
  });

  it('returns error on exception', async () => {
    (
      mock_services.contactWorkflowService as any
    ).updateContact.mockRejectedValue(new Error('DB error'));

    const result = await tool_handler({ id: 'c-1', first_name: 'X' });

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain('DB error');
  });
});
