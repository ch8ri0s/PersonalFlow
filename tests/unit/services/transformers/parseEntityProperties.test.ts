/**
 * parseEntityProperties — JSON string, object, and invalid input.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { parseEntityProperties } from '../../../../src/services/transformers/parseEntityProperties';
import { logger } from '../../../../src/utils/logger';

vi.mock('../../../../src/utils/logger', () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));

describe('parseEntityProperties', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns an object as-is', () => {
    const props = { industry: 'Software' };
    expect(parseEntityProperties(props)).toBe(props);
  });

  it('parses a JSON object string', () => {
    expect(parseEntityProperties('{"domain":"acme.test"}')).toEqual({
      domain: 'acme.test',
    });
  });

  it('returns {} for JSON that is not an object', () => {
    expect(parseEntityProperties('"just-a-string"')).toEqual({});
    expect(parseEntityProperties('42')).toEqual({});
  });

  it('returns {} for the JSON "null" literal', () => {
    // Before 08bad3b81 the inline parse assigned `null` here, and callers
    // that did property access on the result threw a TypeError. The
    // `parsed && typeof parsed === 'object'` guard fixed this latent crash.
    expect(parseEntityProperties('null')).toEqual({});
  });

  it('returns {} and logs on invalid JSON', () => {
    expect(parseEntityProperties('{not-json')).toEqual({});
    expect(logger.error).toHaveBeenCalled();
  });

  it('returns {} for null and undefined', () => {
    expect(parseEntityProperties(null)).toEqual({});
    expect(parseEntityProperties(undefined)).toEqual({});
  });
});
