// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect } from 'vitest';
import { entityExtractionSchema } from '../../../../../src/services/ai/schemas/entity-extraction-schema';

describe('entityExtractionSchema', () => {
  it('accepts valid entity extraction output', () => {
    const input = {
      entities: [
        {
          name: 'John Doe',
          type: 'Contact',
          confidence: 0.95,
          fields: { first_name: 'John', last_name: 'Doe' },
        },
        {
          name: 'Acme Corp',
          type: 'Company',
          confidence: 0.85,
          fields: { industry: 'Technology' },
        },
      ],
    };

    const result = entityExtractionSchema.parse(input);
    expect(result.entities).toHaveLength(2);
    expect(result.entities[0].name).toBe('John Doe');
    expect(result.entities[0].type).toBe('Contact');
    expect(result.entities[0].confidence).toBe(0.95);
    expect(result.entities[1].type).toBe('Company');
  });

  it('applies defaults for optional fields', () => {
    const input = {
      entities: [{ name: 'Jane Smith', type: 'Contact' }],
    };

    const result = entityExtractionSchema.parse(input);
    expect(result.entities[0].confidence).toBe(0.8);
    expect(result.entities[0].fields).toEqual({});
  });

  it('accepts empty entities array', () => {
    const result = entityExtractionSchema.parse({ entities: [] });
    expect(result.entities).toEqual([]);
  });

  it('rejects invalid entity type', () => {
    const input = {
      entities: [{ name: 'Test', type: 'InvalidType', confidence: 0.5 }],
    };

    expect(() => entityExtractionSchema.parse(input)).toThrow();
  });

  it('rejects confidence out of range', () => {
    const input = {
      entities: [{ name: 'Test', type: 'Contact', confidence: 1.5 }],
    };

    expect(() => entityExtractionSchema.parse(input)).toThrow();
  });

  it('rejects missing name', () => {
    const input = {
      entities: [{ type: 'Contact', confidence: 0.5 }],
    };

    expect(() => entityExtractionSchema.parse(input)).toThrow();
  });

  it('rejects missing type', () => {
    const input = {
      entities: [{ name: 'Test', confidence: 0.5 }],
    };

    expect(() => entityExtractionSchema.parse(input)).toThrow();
  });

  it('accepts all valid entity types', () => {
    for (const type of ['Contact', 'Company', 'Email', 'Phone']) {
      const result = entityExtractionSchema.parse({
        entities: [{ name: 'Test', type }],
      });
      expect(result.entities[0].type).toBe(type);
    }
  });
});
