// @vitest-environment node
// SPDX-License-Identifier: EUPL-1.2
/**
 * Tests for AppleContactsContactMethodSync — contact method deduplication
 * Covers intra-contact dedup, cross-contact dedup, case insensitivity, phone normalization
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../../../src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

import {
  syncContactMethods,
  type ContactMethodSyncDeps,
} from '../../../../src/plugins/apple-contacts/services/AppleContactsContactMethodSync';
import type { AppleContact } from '../../../../src/plugins/apple-contacts/types/AppleContactsSyncService.types';

function createMockDeps(): ContactMethodSyncDeps & {
  createdEntities: Array<{ type: string; data: any }>;
  createdRelations: Array<{ from: string; to: string; type: string }>;
} {
  let entityIdCounter = 0;
  const createdEntities: Array<{ type: string; data: any }> = [];
  const createdRelations: Array<{ from: string; to: string; type: string }> =
    [];

  return {
    createdEntities,
    createdRelations,
    entityService: {
      createEntity: vi.fn().mockImplementation((type: string, data: any) => {
        entityIdCounter++;
        const id = `entity-${entityIdCounter}`;
        createdEntities.push({ type, data });
        return Promise.resolve({
          success: true,
          data: {
            id,
            type,
            name: data.address || data.number,
            properties: data,
          },
        });
      }),
    } as any,
    relationshipService: {
      createRelation: vi.fn().mockImplementation((opts: any) => {
        createdRelations.push({
          from: opts.from,
          to: opts.to,
          type: opts.type,
        });
        return Promise.resolve({ success: true });
      }),
      relationExists: vi.fn().mockResolvedValue(false),
    } as any,
    executeQuery: vi.fn().mockReturnValue([]) as any,
  };
}

function makeAppleContact(overrides: Partial<AppleContact> = {}): AppleContact {
  return {
    identifier: 'apple-test-1',
    givenName: 'John',
    familyName: 'Doe',
    emailAddresses: [],
    phoneNumbers: [],
    ...overrides,
  };
}

describe('AppleContactsContactMethodSync — deduplication', () => {
  let deps: ReturnType<typeof createMockDeps>;
  const contactId = 'contact-001';

  beforeEach(() => {
    vi.clearAllMocks();
    deps = createMockDeps();
  });

  describe('Intra-contact email dedup', () => {
    it('should create only one Email entity when same email appears twice with different labels', async () => {
      const contact = makeAppleContact({
        emailAddresses: [
          { label: 'Home', value: 'john@example.com' },
          { label: 'Work', value: 'john@example.com' },
        ],
      });

      await syncContactMethods(deps, contactId, contact);

      // Only 1 Email entity created (not 2)
      expect(deps.createdEntities).toHaveLength(1);
      expect(deps.createdEntities[0].type).toBe('Email');
      expect(deps.createdEntities[0].data.address).toBe('john@example.com');
    });

    it('should be case-insensitive when deduping emails', async () => {
      const contact = makeAppleContact({
        emailAddresses: [
          { label: 'Home', value: 'John@Example.COM' },
          { label: 'Work', value: 'john@example.com' },
        ],
      });

      await syncContactMethods(deps, contactId, contact);

      expect(deps.createdEntities).toHaveLength(1);
      expect(deps.createdEntities[0].data.address).toBe('John@Example.COM');
    });

    it('should keep unique emails and dedup duplicates', async () => {
      const contact = makeAppleContact({
        emailAddresses: [
          { label: 'Home', value: 'john@example.com' },
          { label: 'Work', value: 'john@example.com' },
          { label: 'Other', value: 'jane@example.com' },
        ],
      });

      await syncContactMethods(deps, contactId, contact);

      // 2 unique emails
      expect(deps.createdEntities).toHaveLength(2);
      const addresses = deps.createdEntities.map((e) => e.data.address);
      expect(addresses).toContain('john@example.com');
      expect(addresses).toContain('jane@example.com');
    });

    it('should use the first label when deduping (first-wins)', async () => {
      const contact = makeAppleContact({
        emailAddresses: [
          { label: 'Home', value: 'john@example.com' },
          { label: 'Work', value: 'john@example.com' },
        ],
      });

      await syncContactMethods(deps, contactId, contact);

      // Entity type comes from the first (Home) label
      expect(deps.createdEntities[0].data.type).toBe('home');
    });
  });

  describe('Intra-contact phone dedup', () => {
    it('should create only one Phone entity when same phone appears twice with different labels', async () => {
      const contact = makeAppleContact({
        phoneNumbers: [
          { label: 'Home', value: '+1 555-1234' },
          { label: 'Mobile', value: '+15551234' },
        ],
      });

      await syncContactMethods(deps, contactId, contact);

      expect(deps.createdEntities).toHaveLength(1);
      expect(deps.createdEntities[0].type).toBe('Phone');
    });

    it('should normalize phone numbers by stripping spaces, dashes, dots, and parentheses', async () => {
      const contact = makeAppleContact({
        phoneNumbers: [
          { label: 'Home', value: '(555) 123-4567' },
          { label: 'Work', value: '555.123.4567' },
          { label: 'Mobile', value: '5551234567' },
        ],
      });

      await syncContactMethods(deps, contactId, contact);

      // All 3 normalize to '5551234567' — only 1 entity
      expect(deps.createdEntities).toHaveLength(1);
      expect(deps.createdEntities[0].type).toBe('Phone');
    });

    it('should keep distinct phone numbers', async () => {
      const contact = makeAppleContact({
        phoneNumbers: [
          { label: 'Home', value: '+33612345678' },
          { label: 'Work', value: '+33698765432' },
        ],
      });

      await syncContactMethods(deps, contactId, contact);

      expect(deps.createdEntities).toHaveLength(2);
    });
  });

  describe('Cross-contact email dedup', () => {
    it('should link to existing Email entity instead of creating a new one', async () => {
      // Simulate an existing Email entity in the DB
      const existingEmailEntity = {
        id: 'existing-email-1',
        type: 'Email',
        properties: JSON.stringify({ address: 'shared@example.com' }),
        is_current: 1,
        deleted_at: null,
      };

      (deps.executeQuery as any).mockImplementation((sql: string) => {
        if (sql.includes("type = 'Email'")) {
          return [existingEmailEntity];
        }
        return [];
      });

      const contact = makeAppleContact({
        emailAddresses: [{ label: 'Work', value: 'shared@example.com' }],
      });

      await syncContactMethods(deps, contactId, contact);

      // No new Email entity created
      expect(deps.createdEntities).toHaveLength(0);

      // Instead, a has_email relation should be created to the existing entity
      expect(deps.relationshipService.relationExists).toHaveBeenCalledWith(
        contactId,
        'existing-email-1',
        'has_email'
      );
      expect(deps.createdRelations).toHaveLength(1);
      expect(deps.createdRelations[0]).toEqual({
        from: contactId,
        to: 'existing-email-1',
        type: 'has_email',
      });
    });

    it('should skip creating relation if already linked', async () => {
      const existingEmailEntity = {
        id: 'existing-email-1',
        type: 'Email',
        properties: JSON.stringify({ address: 'shared@example.com' }),
        is_current: 1,
        deleted_at: null,
      };

      (deps.executeQuery as any).mockImplementation((sql: string) => {
        if (sql.includes("type = 'Email'")) {
          return [existingEmailEntity];
        }
        return [];
      });

      // Already linked
      (deps.relationshipService.relationExists as any).mockResolvedValue(true);

      const contact = makeAppleContact({
        emailAddresses: [{ label: 'Work', value: 'shared@example.com' }],
      });

      await syncContactMethods(deps, contactId, contact);

      // No entity created, no relation created
      expect(deps.createdEntities).toHaveLength(0);
      expect(deps.createdRelations).toHaveLength(0);
    });
  });

  describe('Cross-contact phone dedup', () => {
    it('should link to existing Phone entity instead of creating a new one', async () => {
      const existingPhoneEntity = {
        id: 'existing-phone-1',
        type: 'Phone',
        properties: JSON.stringify({ number: '+33612345678' }),
        is_current: 1,
        deleted_at: null,
      };

      (deps.executeQuery as any).mockImplementation((sql: string) => {
        if (sql.includes("type = 'Phone'")) {
          return [existingPhoneEntity];
        }
        return [];
      });

      const contact = makeAppleContact({
        phoneNumbers: [{ label: 'Mobile', value: '+33612345678' }],
      });

      await syncContactMethods(deps, contactId, contact);

      expect(deps.createdEntities).toHaveLength(0);
      expect(deps.relationshipService.relationExists).toHaveBeenCalledWith(
        contactId,
        'existing-phone-1',
        'has_phone'
      );
      expect(deps.createdRelations).toHaveLength(1);
      expect(deps.createdRelations[0]).toEqual({
        from: contactId,
        to: 'existing-phone-1',
        type: 'has_phone',
      });
    });
  });

  describe('Intra + cross-contact combined dedup', () => {
    it('should dedup within contact AND link to existing DB entity', async () => {
      // Email already exists in DB from another contact
      const existingEmailEntity = {
        id: 'existing-email-1',
        type: 'Email',
        properties: JSON.stringify({ address: 'john@example.com' }),
        is_current: 1,
        deleted_at: null,
      };

      (deps.executeQuery as any).mockImplementation((sql: string) => {
        if (sql.includes("type = 'Email'")) {
          return [existingEmailEntity];
        }
        return [];
      });

      // Same email listed twice on this contact (Home + Work)
      const contact = makeAppleContact({
        emailAddresses: [
          { label: 'Home', value: 'john@example.com' },
          { label: 'Work', value: 'john@example.com' },
        ],
      });

      await syncContactMethods(deps, contactId, contact);

      // No new entity — it already exists in DB
      expect(deps.createdEntities).toHaveLength(0);
      // Only 1 relation link (not 2) — intra-contact dedup collapsed the duplicates first
      expect(deps.createdRelations).toHaveLength(1);
      expect(deps.createdRelations[0]).toEqual({
        from: contactId,
        to: 'existing-email-1',
        type: 'has_email',
      });
    });
  });

  describe('Mixed scenarios', () => {
    it('should handle mix of emails and phones with duplicates', async () => {
      const contact = makeAppleContact({
        emailAddresses: [
          { label: 'Home', value: 'john@example.com' },
          { label: 'Work', value: 'john@example.com' },
          { label: 'Other', value: 'unique@example.com' },
        ],
        phoneNumbers: [
          { label: 'Home', value: '+33612345678' },
          { label: 'Mobile', value: '+33612345678' },
        ],
      });

      await syncContactMethods(deps, contactId, contact);

      // 2 unique emails + 1 unique phone = 3 entities
      expect(deps.createdEntities).toHaveLength(3);
      const types = deps.createdEntities.map((e) => e.type);
      expect(types.filter((t) => t === 'Email')).toHaveLength(2);
      expect(types.filter((t) => t === 'Phone')).toHaveLength(1);

      // Each entity gets exactly one relation
      expect(deps.createdRelations).toHaveLength(3);
      const relationTypes = deps.createdRelations.map((r) => r.type);
      expect(relationTypes.filter((t) => t === 'has_email')).toHaveLength(2);
      expect(relationTypes.filter((t) => t === 'has_phone')).toHaveLength(1);
    });

    it('should handle contact with no emails or phones', async () => {
      const contact = makeAppleContact({
        emailAddresses: [],
        phoneNumbers: [],
      });

      await syncContactMethods(deps, contactId, contact);

      expect(deps.createdEntities).toHaveLength(0);
      expect(deps.createdRelations).toHaveLength(0);
    });

    it('should handle contact with undefined emailAddresses and phoneNumbers', async () => {
      const contact = makeAppleContact({
        emailAddresses: undefined,
        phoneNumbers: undefined,
      });

      await syncContactMethods(deps, contactId, contact);

      expect(deps.createdEntities).toHaveLength(0);
      expect(deps.createdRelations).toHaveLength(0);
    });
  });
});
