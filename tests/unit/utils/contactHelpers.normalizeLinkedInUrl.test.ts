// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect } from 'vitest';
import { normalizeLinkedInUrl } from '../../../src/utils/contactHelpers';

// Story 50.1 AC9: the legacy contactHelpers.normalizeLinkedInUrl is reconciled
// to delegate to the shared canonical normalizer. These tests pin that the
// delegation upgraded profile canonicalization while keeping the "always return
// a string" contract legacy callers rely on.
describe('contactHelpers.normalizeLinkedInUrl (reconciled delegation)', () => {
  it('canonicalizes a profile URL via the shared normalizer', () => {
    expect(
      normalizeLinkedInUrl('https://www.linkedin.com/in/Jane-Doe/?utm=x')
    ).toBe('linkedin.com/in/jane-doe');
  });

  it('returns the raw string unchanged for a non-profile URL', () => {
    const companyUrl = 'https://www.linkedin.com/company/acme';
    expect(normalizeLinkedInUrl(companyUrl)).toBe(companyUrl);
  });

  it('returns the raw string for a non-LinkedIn URL', () => {
    expect(normalizeLinkedInUrl('https://example.com/in/x')).toBe(
      'https://example.com/in/x'
    );
  });

  it('returns empty string for empty input (legacy contract preserved)', () => {
    expect(normalizeLinkedInUrl('')).toBe('');
  });
});
