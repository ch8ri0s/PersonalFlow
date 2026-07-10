// HIDDEN TEST — never shown to candidate models.
import { describe, it, expect } from 'vitest';
import { validateLinkedInUrl, LinkedInUrlSchema } from './linkedinUrl';

describe('validateLinkedInUrl — subdomains & query strings', () => {
  it('accepts a country subdomain and normalizes to www', () => {
    const r = validateLinkedInUrl('https://ch.linkedin.com/in/john-doe');
    expect(r.isValid).toBe(true);
    expect(r.normalized).toBe('https://www.linkedin.com/in/john-doe');
    expect(r.isProfileId).toBe(false);
  });

  it('strips a query string', () => {
    const r = validateLinkedInUrl(
      'https://www.linkedin.com/in/johndoe?originalSubdomain=ch'
    );
    expect(r.isValid).toBe(true);
    expect(r.normalized).toBe('https://www.linkedin.com/in/johndoe');
  });

  it('handles subdomain + trailing slash + tracking query together', () => {
    const r = validateLinkedInUrl(
      'https://de.linkedin.com/in/max-muster/?trk=abc'
    );
    expect(r.normalized).toBe('https://www.linkedin.com/in/max-muster');
  });

  it('still accepts a bare profile id', () => {
    const r = validateLinkedInUrl('johndoe');
    expect(r.isValid).toBe(true);
    expect(r.isProfileId).toBe(true);
    expect(r.normalized).toBe('https://www.linkedin.com/in/johndoe');
  });

  it('still accepts a plain www url with trailing slash (regression)', () => {
    expect(
      validateLinkedInUrl('https://www.linkedin.com/in/john-doe/').normalized
    ).toBe('https://www.linkedin.com/in/john-doe');
  });

  it('rejects non-LinkedIn urls and empty input', () => {
    expect(validateLinkedInUrl('https://twitter.com/john').isValid).toBe(false);
    expect(validateLinkedInUrl('').isValid).toBe(false);
  });
});

describe('LinkedInUrlSchema', () => {
  it('parses and normalizes a subdomain url', () => {
    expect(LinkedInUrlSchema.parse('https://ch.linkedin.com/in/john-doe')).toBe(
      'https://www.linkedin.com/in/john-doe'
    );
  });

  it('passes through undefined', () => {
    expect(LinkedInUrlSchema.parse(undefined)).toBeUndefined();
  });

  it('rejects an invalid url', () => {
    expect(LinkedInUrlSchema.safeParse('https://twitter.com/x').success).toBe(
      false
    );
  });
});
