// SPDX-License-Identifier: EUPL-1.2
/**
 * Output parsing utilities for entity extraction
 *
 * Handles parsing and validation of LLM-generated JSON outputs.
 * Includes robust error handling for malformed responses.
 */

import type { ExtractedEntity } from '../../IntelligenceService.types';

/**
 * Raw entity from LLM output before validation
 */
interface RawExtractedEntity {
  type?: string;
  name?: string;
  properties?: Record<string, unknown>;
  confidence?: number;
}

/**
 * Parse LLM output to extract entities
 * Handles various output formats and malformed JSON gracefully
 */
export function parseExtractionOutput(
  output: string,
  sourceText: string
): ExtractedEntity[] {
  if (!output || output.trim().length === 0) {
    return [];
  }

  // Try to extract JSON from the output
  const jsonStr = extractJsonFromText(output);
  if (!jsonStr) {
    return [];
  }

  try {
    const parsed = JSON.parse(jsonStr);
    return normalizeToEntityArray(parsed, sourceText);
  } catch {
    // Try to recover partial data
    return tryPartialRecovery(output, sourceText);
  }
}

/**
 * Extract JSON string from LLM output
 * Handles cases where JSON is embedded in text
 */
function extractJsonFromText(text: string): string | null {
  // Try direct parse first
  const trimmed = text.trim();
  if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
    return trimmed;
  }

  // Look for JSON array
  const arrayMatch = text.match(/\[[\s\S]*?\]/);
  if (arrayMatch) {
    return arrayMatch[0];
  }

  // Look for JSON object
  const objectMatch = text.match(/\{[\s\S]*?\}/);
  if (objectMatch) {
    return objectMatch[0];
  }

  return null;
}

/**
 * Normalize parsed JSON to entity array
 */
function normalizeToEntityArray(
  parsed: unknown,
  sourceText: string
): ExtractedEntity[] {
  // Handle array directly
  if (Array.isArray(parsed)) {
    return parsed
      .map((item) => normalizeEntity(item, sourceText))
      .filter((e): e is ExtractedEntity => e !== null);
  }

  // Handle single object
  if (typeof parsed === 'object' && parsed !== null) {
    // Check if it's a wrapper object with entities array
    const obj = parsed as Record<string, unknown>;
    if (Array.isArray(obj.entities)) {
      return (obj.entities as unknown[])
        .map((item) => normalizeEntity(item, sourceText))
        .filter((e): e is ExtractedEntity => e !== null);
    }

    // Single entity object
    const entity = normalizeEntity(obj, sourceText);
    return entity ? [entity] : [];
  }

  return [];
}

/**
 * Normalize a raw entity object to ExtractedEntity format
 */
function normalizeEntity(
  raw: unknown,
  sourceText: string
): ExtractedEntity | null {
  if (typeof raw !== 'object' || raw === null) {
    return null;
  }

  const obj = raw as RawExtractedEntity;

  // Must have type and name
  if (!obj.type || !obj.name) {
    return null;
  }

  // Validate type
  const validTypes = ['Contact', 'Company', 'Email', 'Phone'];
  const type = normalizeType(obj.type);
  if (!validTypes.includes(type)) {
    return null;
  }

  // Build properties
  const properties = obj.properties || {};

  // Extract name parts for Contact
  if (type === 'Contact' && obj.name) {
    const nameParts = obj.name.split(' ');
    if (nameParts.length >= 2) {
      (properties as Record<string, unknown>).first_name =
        properties.first_name || nameParts[0];
      (properties as Record<string, unknown>).last_name =
        properties.last_name || nameParts.slice(1).join(' ');
    }
  }

  return {
    type: type as 'Contact' | 'Company' | 'Email' | 'Phone',
    name: obj.name,
    properties: properties as Record<string, string | undefined>,
    confidence: normalizeConfidence(obj.confidence),
    source_text: sourceText.substring(0, 200),
  };
}

/**
 * Normalize entity type string
 */
function normalizeType(type: string): string {
  const normalized = type.toLowerCase();
  if (normalized === 'contact' || normalized === 'person') return 'Contact';
  if (normalized === 'company' || normalized === 'organization')
    return 'Company';
  if (normalized === 'email') return 'Email';
  if (normalized === 'phone') return 'Phone';
  return type;
}

/**
 * Normalize confidence score to 0-1 range
 */
function normalizeConfidence(confidence: unknown): number {
  if (typeof confidence !== 'number') {
    return 0.7; // Default confidence
  }

  // Handle percentage values (values >= 2 are likely 0-100 scale)
  if (confidence >= 2) {
    return Math.min(confidence / 100, 1);
  }

  // Clamp to 0-1 range
  return Math.max(0, Math.min(confidence, 1));
}

/**
 * Try to recover partial entity data from malformed output
 */
function tryPartialRecovery(
  output: string,
  sourceText: string
): ExtractedEntity[] {
  const entities: ExtractedEntity[] = [];

  // Look for name patterns
  const nameMatch = output.match(/"name"\s*:\s*"([^"]+)"/);
  const typeMatch = output.match(/"type"\s*:\s*"([^"]+)"/);

  if (nameMatch && nameMatch[1]) {
    const type = typeMatch ? normalizeType(typeMatch[1]) : 'Contact';
    const name = nameMatch[1];

    entities.push({
      type: type as 'Contact' | 'Company' | 'Email' | 'Phone',
      name,
      properties: {},
      confidence: 0.5, // Lower confidence for recovered data
      source_text: sourceText.substring(0, 200),
    });
  }

  return entities;
}

/**
 * Calculate confidence score based on extraction quality
 *
 * Scoring criteria:
 * - High (0.8-1.0): All required fields present, email valid format
 * - Medium (0.5-0.79): Most fields present, some inferred
 * - Low (0.0-0.49): Minimal fields, high uncertainty
 */
export function calculateConfidence(entity: ExtractedEntity): number {
  const calculators: Record<string, () => number> = {
    Contact: () => calculateContactConfidence(entity),
    Company: () => calculateCompanyConfidence(entity),
    Email: () => calculateEmailConfidence(entity),
    Phone: () => calculatePhoneConfidence(entity),
  };

  const calculator = calculators[entity.type];
  const score = calculator ? calculator() : 0.5;

  return Math.min(Math.max(score, 0), 1);
}

/**
 * Calculate confidence for Contact entities
 */
function calculateContactConfidence(entity: ExtractedEntity): number {
  let score = 0.5;
  const props = entity.properties as Record<string, unknown>;

  // Name presence
  if (props.first_name && props.last_name) {
    score += 0.2;
  } else if (entity.name) {
    score += 0.1;
  }

  // Email validation
  if (typeof props.email === 'string' && isValidEmail(props.email)) {
    score += 0.15;
  }

  // Additional fields
  if (props.job_title) score += 0.1;
  if (props.company_name) score += 0.05;

  return score;
}

/**
 * Calculate confidence for Company entities
 */
function calculateCompanyConfidence(entity: ExtractedEntity): number {
  let score = 0.5;
  const props = entity.properties as Record<string, unknown>;

  // Company name presence
  if (props.company_name || entity.name) score += 0.2;

  // Additional company info
  if (props.industry) score += 0.1;
  if (props.website) score += 0.1;
  if (props.location) score += 0.05;

  return score;
}

/**
 * Calculate confidence for Email entities
 */
function calculateEmailConfidence(entity: ExtractedEntity): number {
  if (typeof entity.name === 'string' && isValidEmail(entity.name)) {
    return 0.95;
  }
  return 0.5;
}

/**
 * Calculate confidence for Phone entities
 */
function calculatePhoneConfidence(entity: ExtractedEntity): number {
  if (typeof entity.name === 'string' && isValidPhone(entity.name)) {
    return 0.85;
  }
  return 0.5;
}

/**
 * Validate email format
 */
function isValidEmail(email: string): boolean {
  const emailRegex = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Z|a-z]{2,}$/;
  return emailRegex.test(email);
}

/**
 * Validate phone format
 */
function isValidPhone(phone: string): boolean {
  const digits = phone.replace(/\D/g, '');
  return digits.length >= 7 && digits.length <= 15;
}

/**
 * Deduplicate entities based on name and type
 */
export function deduplicateEntities(
  entities: ExtractedEntity[]
): ExtractedEntity[] {
  const seen = new Map<string, ExtractedEntity>();

  for (const entity of entities) {
    const key = `${entity.type}:${entity.name.toLowerCase()}`;
    const existing = seen.get(key);

    if (!existing) {
      seen.set(key, entity);
    } else if (entity.confidence > existing.confidence) {
      // Keep higher confidence version
      seen.set(key, entity);
    } else if (entity.confidence === existing.confidence) {
      // Merge properties from both
      seen.set(key, {
        ...existing,
        properties: { ...existing.properties, ...entity.properties },
      });
    }
  }

  return Array.from(seen.values());
}
