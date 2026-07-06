/**
 * Debug test to trace blocking key generation for real database entities
 */
import { describe, it, expect } from 'vitest';
import { ContactDeduplicationStrategy } from '../../../../../../src/services/kg/workflows/deduplication/ContactDeduplicationStrategy';
import { generateLastNameBlockingKeys } from '../../../../../../src/utils/helpers/blockingKeys';
import { generateBlockingKeys } from '../../../../../../src/utils/helpers/blockingKeys';

describe('Blocking Key Debug', () => {
  // Exact data from database for Roger Federer contacts
  const rogerFederer1 = {
    id: 'be210680-7504-41d5-8608-57e204f34669',
    type: 'Contact',
    name: 'Roger Federer',
    properties: {
      first_name: 'Roger',
      last_name: 'Federer',
      emails: [],
      phones: [],
      title: '',
      company: '',
      notes: '',
      meeting_ids: [],
    },
    is_current: 1,
    created_at: '2024-01-01T00:00:00.000Z',
    updated_at: '2024-01-01T00:00:00.000Z',
  };

  const rogerFederer2 = {
    id: 'd4412ed9-25e1-4265-9034-d5eedaf1913c',
    type: 'Contact',
    name: 'Roger Federer',
    properties: {
      first_name: 'Roger',
      last_name: 'Federer',
      emails: [
        {
          address: 'roger@rolex.com',
          is_primary: true,
          type: 'work',
          is_verified: false,
        },
      ],
      phones: [],
      title: '',
      company: 'Rolex',
      notes: '',
      meeting_ids: [],
    },
    is_current: 1,
    created_at: '2024-01-01T00:00:00.000Z',
    updated_at: '2024-01-01T00:00:00.000Z',
  };

  describe('generateLastNameBlockingKeys', () => {
    it('should generate lastname_initial:f for Federer', () => {
      // generateLastNameBlockingKeys expects properties object directly, NOT { properties: {...} }
      const keys = generateLastNameBlockingKeys({ last_name: 'Federer' });
      console.log(
        'Last name blocking keys for { last_name: "Federer" }:',
        keys
      );
      expect(keys).toContain('lastname_initial:f');
    });

    it('should handle properties object correctly', () => {
      // Pass the properties object directly
      const keys1 = generateLastNameBlockingKeys(
        rogerFederer1.properties as Record<string, unknown>
      );
      const keys2 = generateLastNameBlockingKeys(
        rogerFederer2.properties as Record<string, unknown>
      );

      console.log('Roger Federer 1 lastname keys:', keys1);
      console.log('Roger Federer 2 lastname keys:', keys2);

      expect(keys1).toContain('lastname_initial:f');
      expect(keys2).toContain('lastname_initial:f');
    });
  });

  describe('generateBlockingKeys', () => {
    it('should generate blocking keys for Roger Federer 1 (no email)', () => {
      const entity = {
        properties: {
          email: undefined,
          phone: undefined,
          last_name: rogerFederer1.properties.last_name,
        },
      };

      const keys = generateBlockingKeys(entity, 'Contact');
      console.log('Full blocking keys for Roger Federer 1:', keys);
      expect(keys.length).toBeGreaterThan(0);
      expect(keys).toContain('lastname_initial:f');
    });

    it('should generate blocking keys for Roger Federer 2 (with email)', () => {
      const entity = {
        properties: {
          email: 'roger@rolex.com',
          phone: undefined,
          last_name: rogerFederer2.properties.last_name,
        },
      };

      const keys = generateBlockingKeys(entity, 'Contact');
      console.log('Full blocking keys for Roger Federer 2:', keys);
      expect(keys.length).toBeGreaterThan(0);
      expect(keys).toContain('lastname_initial:f');
      expect(keys).toContain('email_domain:rolex.com');
    });
  });

  describe('ContactDeduplicationStrategy.normalizeEntity', () => {
    it('should normalize Roger Federer 1 and generate blocking keys', () => {
      const strategy = new ContactDeduplicationStrategy();

      // Entity as it would come from RowTransformers.rowToEntity() - properties is an OBJECT
      const entity = {
        ...rogerFederer1,
        properties: rogerFederer1.properties, // Object, NOT string
      };

      console.log('Input entity:', JSON.stringify(entity, null, 2));
      const normalized = strategy.normalizeEntity(entity as any);

      console.log('Normalized Roger Federer 1:');
      console.log('  - blockingKeys:', normalized.blockingKeys);
      console.log('  - normalizedFields:', normalized.normalizedFields);

      expect(normalized.blockingKeys).toBeDefined();
      expect(normalized.blockingKeys!.length).toBeGreaterThan(0);
      expect(normalized.blockingKeys).toContain('lastname_initial:f');
    });

    it('should normalize Roger Federer 2 and generate blocking keys', () => {
      const strategy = new ContactDeduplicationStrategy();

      // Entity as it would come from RowTransformers.rowToEntity() - properties is an OBJECT
      const entity = {
        ...rogerFederer2,
        properties: rogerFederer2.properties, // Object, NOT string
      };

      console.log('Input entity:', JSON.stringify(entity, null, 2));
      const normalized = strategy.normalizeEntity(entity as any);

      console.log('Normalized Roger Federer 2:');
      console.log('  - blockingKeys:', normalized.blockingKeys);
      console.log('  - normalizedFields:', normalized.normalizedFields);

      expect(normalized.blockingKeys).toBeDefined();
      expect(normalized.blockingKeys!.length).toBeGreaterThan(0);
      expect(normalized.blockingKeys).toContain('lastname_initial:f');
    });

    it('should have overlapping blocking keys for both Roger Federers', () => {
      const strategy = new ContactDeduplicationStrategy();

      const entity1 = {
        ...rogerFederer1,
        properties: rogerFederer1.properties, // Object, NOT string
      };
      const entity2 = {
        ...rogerFederer2,
        properties: rogerFederer2.properties, // Object, NOT string
      };

      const normalized1 = strategy.normalizeEntity(entity1 as any);
      const normalized2 = strategy.normalizeEntity(entity2 as any);

      console.log('Roger Federer 1 blocking keys:', normalized1.blockingKeys);
      console.log('Roger Federer 2 blocking keys:', normalized2.blockingKeys);

      // Find overlapping keys
      const overlap = normalized1.blockingKeys!.filter((key) =>
        normalized2.blockingKeys!.includes(key)
      );

      console.log('Overlapping blocking keys:', overlap);

      expect(overlap.length).toBeGreaterThan(0);
      expect(overlap).toContain('lastname_initial:f');
    });
  });
});
