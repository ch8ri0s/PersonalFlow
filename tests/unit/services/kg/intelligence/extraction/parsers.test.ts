/**
 * Extraction Parsers Unit Tests
 */

import { describe, it, expect } from 'vitest';
import {
  parseExtractionOutput,
  calculateConfidence,
  deduplicateEntities,
} from '../../../../../../src/services/kg/intelligence/extraction/parsers';
import type { ExtractedEntity } from '../../../../../../src/services/kg/IntelligenceService.types';

describe('parseExtractionOutput', () => {
  const sourceText = 'John Doe works at Acme Corp';

  describe('Valid JSON Parsing', () => {
    it('should parse valid JSON array', () => {
      const output = JSON.stringify([
        {
          type: 'Contact',
          name: 'John Doe',
          properties: { first_name: 'John', last_name: 'Doe' },
          confidence: 0.9,
        },
      ]);

      const result = parseExtractionOutput(output, sourceText);

      expect(result).toHaveLength(1);
      expect(result[0].type).toBe('Contact');
      expect(result[0].name).toBe('John Doe');
      expect(result[0].confidence).toBe(0.9);
    });

    it('should parse single entity object', () => {
      const output = JSON.stringify({
        type: 'Company',
        name: 'Acme Corp',
        properties: { company_name: 'Acme Corp' },
      });

      const result = parseExtractionOutput(output, sourceText);

      expect(result).toHaveLength(1);
      expect(result[0].type).toBe('Company');
      expect(result[0].name).toBe('Acme Corp');
    });

    it('should parse wrapper object with entities array', () => {
      const output = JSON.stringify({
        entities: [
          { type: 'Contact', name: 'John Doe' },
          { type: 'Company', name: 'Acme Corp' },
        ],
      });

      const result = parseExtractionOutput(output, sourceText);

      expect(result).toHaveLength(2);
    });

    it('should parse multiple entities', () => {
      const output = JSON.stringify([
        { type: 'Contact', name: 'John Doe' },
        { type: 'Contact', name: 'Jane Smith' },
        { type: 'Company', name: 'Tech Corp' },
      ]);

      const result = parseExtractionOutput(output, sourceText);

      expect(result).toHaveLength(3);
    });
  });

  describe('Type Normalization', () => {
    it('should normalize "person" to "Contact"', () => {
      const output = JSON.stringify([{ type: 'person', name: 'John Doe' }]);

      const result = parseExtractionOutput(output, sourceText);

      expect(result[0].type).toBe('Contact');
    });

    it('should normalize "organization" to "Company"', () => {
      const output = JSON.stringify([{ type: 'organization', name: 'Acme' }]);

      const result = parseExtractionOutput(output, sourceText);

      expect(result[0].type).toBe('Company');
    });

    it('should handle lowercase types', () => {
      const output = JSON.stringify([{ type: 'contact', name: 'John' }]);

      const result = parseExtractionOutput(output, sourceText);

      expect(result[0].type).toBe('Contact');
    });
  });

  describe('Confidence Normalization', () => {
    it('should use default confidence when not provided', () => {
      const output = JSON.stringify([{ type: 'Contact', name: 'John' }]);

      const result = parseExtractionOutput(output, sourceText);

      expect(result[0].confidence).toBe(0.7);
    });

    it('should normalize percentage confidence to 0-1 range', () => {
      const output = JSON.stringify([
        { type: 'Contact', name: 'John', confidence: 85 },
      ]);

      const result = parseExtractionOutput(output, sourceText);

      expect(result[0].confidence).toBe(0.85);
    });

    it('should clamp confidence to 0-1 range', () => {
      const output = JSON.stringify([
        { type: 'Contact', name: 'John', confidence: 1.5 },
      ]);

      const result = parseExtractionOutput(output, sourceText);

      expect(result[0].confidence).toBe(1);
    });
  });

  describe('Name Parts Extraction', () => {
    it('should extract first and last name for Contact', () => {
      const output = JSON.stringify([
        { type: 'Contact', name: 'John Michael Doe' },
      ]);

      const result = parseExtractionOutput(output, sourceText);

      expect(result[0].properties.first_name).toBe('John');
      expect(result[0].properties.last_name).toBe('Michael Doe');
    });

    it('should not override existing name properties', () => {
      const output = JSON.stringify([
        {
          type: 'Contact',
          name: 'John Doe',
          properties: { first_name: 'Johnny', last_name: 'D' },
        },
      ]);

      const result = parseExtractionOutput(output, sourceText);

      expect(result[0].properties.first_name).toBe('Johnny');
      expect(result[0].properties.last_name).toBe('D');
    });
  });

  describe('Malformed Input Handling', () => {
    it('should return empty array for empty output', () => {
      const result = parseExtractionOutput('', sourceText);
      expect(result).toEqual([]);
    });

    it('should return empty array for whitespace only', () => {
      const result = parseExtractionOutput('   \n\t  ', sourceText);
      expect(result).toEqual([]);
    });

    it('should extract JSON from text with surrounding content', () => {
      const output =
        'Here are the entities: [{"type": "Contact", "name": "John"}] End.';

      const result = parseExtractionOutput(output, sourceText);

      expect(result).toHaveLength(1);
      expect(result[0].name).toBe('John');
    });

    it('should recover partial data from malformed JSON', () => {
      const output = '{"type": "Contact", "name": "John Doe", broken...';

      const result = parseExtractionOutput(output, sourceText);

      expect(result).toHaveLength(1);
      expect(result[0].name).toBe('John Doe');
      expect(result[0].confidence).toBe(0.5); // Lower confidence for recovery
    });

    it('should filter out entities without name', () => {
      const output = JSON.stringify([
        { type: 'Contact', name: 'John' },
        { type: 'Contact' }, // Missing name
        { type: 'Company', name: '' }, // Empty name
      ]);

      const result = parseExtractionOutput(output, sourceText);

      expect(result).toHaveLength(1);
      expect(result[0].name).toBe('John');
    });

    it('should filter out invalid entity types', () => {
      const output = JSON.stringify([
        { type: 'Contact', name: 'John' },
        { type: 'Unknown', name: 'Something' },
      ]);

      const result = parseExtractionOutput(output, sourceText);

      expect(result).toHaveLength(1);
    });
  });

  describe('Source Text Handling', () => {
    it('should truncate source_text to 200 characters', () => {
      const longText = 'A'.repeat(300);
      const output = JSON.stringify([{ type: 'Contact', name: 'John' }]);

      const result = parseExtractionOutput(output, longText);

      expect(result[0].source_text.length).toBe(200);
    });
  });
});

describe('calculateConfidence', () => {
  describe('Contact Confidence', () => {
    it('should give high confidence for complete contact', () => {
      const entity: ExtractedEntity = {
        type: 'Contact',
        name: 'John Doe',
        properties: {
          first_name: 'John',
          last_name: 'Doe',
          email: 'john@example.com',
          job_title: 'Engineer',
          company_name: 'Acme Corp',
        },
        confidence: 0,
        source_text: 'test',
      };

      const confidence = calculateConfidence(entity);

      expect(confidence).toBeGreaterThan(0.8);
    });

    it('should give medium confidence for partial contact', () => {
      const entity: ExtractedEntity = {
        type: 'Contact',
        name: 'John Doe',
        properties: { first_name: 'John', last_name: 'Doe' },
        confidence: 0,
        source_text: 'test',
      };

      const confidence = calculateConfidence(entity);

      expect(confidence).toBeGreaterThanOrEqual(0.5);
      expect(confidence).toBeLessThan(0.8);
    });

    it('should give low confidence for minimal contact', () => {
      const entity: ExtractedEntity = {
        type: 'Contact',
        name: 'John',
        properties: {},
        confidence: 0,
        source_text: 'test',
      };

      const confidence = calculateConfidence(entity);

      expect(confidence).toBe(0.6); // Base + name only
    });
  });

  describe('Company Confidence', () => {
    it('should give high confidence for complete company', () => {
      const entity: ExtractedEntity = {
        type: 'Company',
        name: 'Acme Corp',
        properties: {
          company_name: 'Acme Corp',
          industry: 'Technology',
          website: 'https://acme.com',
          location: 'San Francisco',
        },
        confidence: 0,
        source_text: 'test',
      };

      const confidence = calculateConfidence(entity);

      expect(confidence).toBeGreaterThan(0.8);
    });
  });

  describe('Email Confidence', () => {
    it('should give very high confidence for valid email', () => {
      const entity: ExtractedEntity = {
        type: 'Email',
        name: 'john@example.com',
        properties: {},
        confidence: 0,
        source_text: 'test',
      };

      const confidence = calculateConfidence(entity);

      expect(confidence).toBe(0.95);
    });

    it('should give low confidence for invalid email', () => {
      const entity: ExtractedEntity = {
        type: 'Email',
        name: 'not-an-email',
        properties: {},
        confidence: 0,
        source_text: 'test',
      };

      const confidence = calculateConfidence(entity);

      expect(confidence).toBe(0.5); // Base score only
    });
  });

  describe('Phone Confidence', () => {
    it('should give high confidence for valid phone', () => {
      const entity: ExtractedEntity = {
        type: 'Phone',
        name: '+1 (555) 123-4567',
        properties: {},
        confidence: 0,
        source_text: 'test',
      };

      const confidence = calculateConfidence(entity);

      expect(confidence).toBe(0.85);
    });
  });
});

describe('deduplicateEntities', () => {
  it('should remove duplicate entities by name and type', () => {
    const entities: ExtractedEntity[] = [
      {
        type: 'Contact',
        name: 'John Doe',
        properties: {},
        confidence: 0.8,
        source_text: 'test',
      },
      {
        type: 'Contact',
        name: 'John Doe',
        properties: {},
        confidence: 0.7,
        source_text: 'test',
      },
    ];

    const result = deduplicateEntities(entities);

    expect(result).toHaveLength(1);
  });

  it('should keep higher confidence version', () => {
    const entities: ExtractedEntity[] = [
      {
        type: 'Contact',
        name: 'John Doe',
        properties: {},
        confidence: 0.7,
        source_text: 'test',
      },
      {
        type: 'Contact',
        name: 'John Doe',
        properties: { email: 'j@test.com' },
        confidence: 0.9,
        source_text: 'test',
      },
    ];

    const result = deduplicateEntities(entities);

    expect(result).toHaveLength(1);
    expect(result[0].confidence).toBe(0.9);
    expect(result[0].properties.email).toBe('j@test.com');
  });

  it('should merge properties when confidence is equal', () => {
    const entities: ExtractedEntity[] = [
      {
        type: 'Contact',
        name: 'John Doe',
        properties: { email: 'j@test.com' },
        confidence: 0.8,
        source_text: 'test',
      },
      {
        type: 'Contact',
        name: 'John Doe',
        properties: { job_title: 'Engineer' },
        confidence: 0.8,
        source_text: 'test',
      },
    ];

    const result = deduplicateEntities(entities);

    expect(result).toHaveLength(1);
    expect(result[0].properties.email).toBe('j@test.com');
    expect(result[0].properties.job_title).toBe('Engineer');
  });

  it('should treat same name different type as different entities', () => {
    const entities: ExtractedEntity[] = [
      {
        type: 'Contact',
        name: 'Acme',
        properties: {},
        confidence: 0.8,
        source_text: 'test',
      },
      {
        type: 'Company',
        name: 'Acme',
        properties: {},
        confidence: 0.8,
        source_text: 'test',
      },
    ];

    const result = deduplicateEntities(entities);

    expect(result).toHaveLength(2);
  });

  it('should be case-insensitive for name matching', () => {
    const entities: ExtractedEntity[] = [
      {
        type: 'Contact',
        name: 'John Doe',
        properties: {},
        confidence: 0.8,
        source_text: 'test',
      },
      {
        type: 'Contact',
        name: 'JOHN DOE',
        properties: {},
        confidence: 0.7,
        source_text: 'test',
      },
    ];

    const result = deduplicateEntities(entities);

    expect(result).toHaveLength(1);
  });
});
