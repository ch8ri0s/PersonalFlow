// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect } from 'vitest';
import { ContactDedupePropertiesSchema } from '../../../../../src/services/kg/schemas/DedupeKeySchemas';

// Story 50.2 AC8: ContactDedupePropertiesSchema gains linkedin_url_key, validated
// the same 16-hex way as primary_key (empty string allowed for URL-less contacts).
describe('ContactDedupePropertiesSchema.linkedin_url_key (Story 50.2)', () => {
  const base = {
    primary_key: '',
    email_keys: [],
    phone_keys: [],
    generated_at: '2026-07-06T00:00:00.000Z',
  };

  it('accepts a valid 16-hex linkedin_url_key', () => {
    const result = ContactDedupePropertiesSchema.safeParse({
      ...base,
      linkedin_url_key: 'a1b2c3d4e5f6a7b8',
    });
    expect(result.success).toBe(true);
  });

  it('accepts an empty-string linkedin_url_key (URL-less contact)', () => {
    const result = ContactDedupePropertiesSchema.safeParse({
      ...base,
      linkedin_url_key: '',
    });
    expect(result.success).toBe(true);
  });

  it('accepts a set with linkedin_url_key omitted (back-compat)', () => {
    const result = ContactDedupePropertiesSchema.safeParse(base);
    expect(result.success).toBe(true);
  });

  it('rejects a non-hex linkedin_url_key (same rule as primary_key)', () => {
    const result = ContactDedupePropertiesSchema.safeParse({
      ...base,
      linkedin_url_key: 'NOT-HEX-VALUE!!',
    });
    expect(result.success).toBe(false);
  });

  it('rejects a wrong-length linkedin_url_key', () => {
    const result = ContactDedupePropertiesSchema.safeParse({
      ...base,
      linkedin_url_key: 'abc123',
    });
    expect(result.success).toBe(false);
  });
});
