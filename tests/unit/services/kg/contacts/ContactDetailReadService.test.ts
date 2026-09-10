// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ContactDetailReadService } from '../../../../../src/services/kg/contacts/ContactDetailReadService';
import { transformToEmployment } from '../../../../../src/services/kg/contacts/contactDetailReadTransforms';
import type { Entity } from '../../../../../src/types/kg';
import type { Relation } from '../../../../../src/services/kg/RelationshipService.types';

const contact: Entity = {
  id: 'contact-123',
  type: 'Contact',
  name: 'John Doe',
  properties: {
    first_name: 'John',
    last_name: 'Doe',
    emails: [{ id: 'em-1', address: 'john@example.com', is_primary: true }],
  },
  confidence: 1,
  is_current: true,
  created_at: '2024-01-01T00:00:00Z',
  updated_at: '2024-01-02T00:00:00Z',
};

const company: Entity = {
  id: 'company-456',
  type: 'Company',
  name: 'Acme Corp',
  properties: { name: 'Acme Corp' },
  confidence: 1,
  is_current: true,
  created_at: '2024-01-01T00:00:00Z',
  updated_at: '2024-01-01T00:00:00Z',
};

function makeDeps(overrides: Record<string, unknown> = {}) {
  return {
    kgEntityService: {
      getEntity: vi.fn().mockResolvedValue({ success: true, data: contact }),
      getEntitiesByIds: vi.fn().mockResolvedValue({ success: true, data: [] }),
    },
    kgRelationshipService: {
      queryRelations: vi.fn().mockResolvedValue({ success: true, data: [] }),
      getBatchRelationships: vi
        .fn()
        .mockResolvedValue({ success: true, data: {} }),
    },
    contactHydrationService: {
      hydrateContact: vi
        .fn()
        .mockResolvedValue({ success: true, data: contact }),
    },
    ...overrides,
  };
}

describe('ContactDetailReadService', () => {
  let service: ContactDetailReadService;

  beforeEach(() => {
    service = new ContactDetailReadService(makeDeps() as any);
  });

  it('returns an error when core services are missing', async () => {
    service = new ContactDetailReadService({
      kgEntityService: null,
      kgRelationshipService: null,
      contactHydrationService: null,
    });
    const result = await service.getDetail({ id: 'contact-123' });
    expect(result.success).toBe(false);
    expect(result.error).toBe('Required services not available');
  });

  it('returns not found when the entity is missing', async () => {
    service = new ContactDetailReadService(
      makeDeps({
        kgEntityService: {
          getEntity: vi.fn().mockResolvedValue({ success: false }),
          getEntitiesByIds: vi.fn(),
        },
      }) as any
    );
    const result = await service.getDetail({ id: 'missing' });
    expect(result.success).toBe(false);
    expect(result.error).toBe('Contact not found');
  });

  it('rejects non-contact entities', async () => {
    service = new ContactDetailReadService(
      makeDeps({
        kgEntityService: {
          getEntity: vi.fn().mockResolvedValue({
            success: true,
            data: { ...contact, type: 'Company' },
          }),
          getEntitiesByIds: vi.fn(),
        },
      }) as any
    );
    const result = await service.getDetail({ id: contact.id });
    expect(result.success).toBe(false);
    expect(result.error).toBe('Entity is not a Contact');
  });

  it('maps hydrated contact fields for the renderer', async () => {
    const result = await service.getDetail({
      id: contact.id,
      include_employment: false,
      include_notes: false,
      include_last_interaction: false,
    });
    expect(result.success).toBe(true);
    expect(result.data?.contact.firstName).toBe('John');
    expect(result.data?.contact.emails[0]?.email).toBe('john@example.com');
    expect(result.data?.employment).toEqual([]);
  });

  it('maps works_at relations to employment using the canonical title key', async () => {
    const relation = {
      id: 'rel-1',
      from_entity_id: contact.id,
      to_entity_id: company.id,
      relation_type: 'works_at',
      properties: {
        title: 'Chief Rocketeer',
        position: 'Stale Position',
        job_title: 'Stale Legacy Title',
        is_current: true,
      },
    } as Relation;
    service = new ContactDetailReadService(
      makeDeps({
        kgRelationshipService: {
          queryRelations: vi.fn().mockResolvedValue({
            success: true,
            data: [relation],
          }),
          getBatchRelationships: vi.fn(),
        },
        kgEntityService: {
          getEntity: vi
            .fn()
            .mockResolvedValue({ success: true, data: contact }),
          getEntitiesByIds: vi
            .fn()
            .mockResolvedValue({ success: true, data: [company] }),
        },
      }) as any
    );
    const result = await service.getDetail({
      id: contact.id,
      include_employment: true,
      include_notes: false,
      include_last_interaction: false,
    });
    expect(result.data?.employment[0]?.position).toBe('Chief Rocketeer');
    expect(result.data?.employment[0]?.companyName).toBe('Acme Corp');
  });

  it('batchLastInteractions returns empty slots when there are no relations', async () => {
    const result = await service.batchLastInteractions(['a', 'b']);
    expect(result.success).toBe(true);
    expect(result.data).toEqual({
      a: { date: null, type: null },
      b: { date: null, type: null },
    });
  });
});

describe('transformToEmployment', () => {
  it('prefers relation title over legacy position keys', () => {
    const employment = transformToEmployment(
      {
        id: 'rel-1',
        from_entity_id: 'c1',
        to_entity_id: company.id,
        relation_type: 'works_at',
        properties: {
          title: 'Canonical',
          position: 'Legacy',
        },
      } as Relation,
      company
    );
    expect(employment.position).toBe('Canonical');
    expect(employment.isCurrent).toBe(false);
  });
});
