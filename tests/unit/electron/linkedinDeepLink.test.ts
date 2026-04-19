import { describe, it, expect } from 'vitest';
import { parseLinkedinImportUrl } from '../../../src/plugins/linkedin/linkedinDeepLinkHandler';

describe('LinkedIn deep link handler', () => {
  it('parses valid linkedin/import deep link URL', () => {
    const contactData = {
      first_name: 'John',
      last_name: 'Doe',
      linkedin_url: 'https://www.linkedin.com/in/johndoe',
    };
    const encoded = Buffer.from(JSON.stringify(contactData)).toString(
      'base64url'
    );
    const url = `com.personalflow.app://linkedin/import?data=${encoded}`;

    const result = parseLinkedinImportUrl(url);
    expect(result).toEqual(contactData);
  });

  it('returns null for non-linkedin deep link', () => {
    const url = 'com.personalflow.app://oauth/callback?code=abc&state=xyz';
    const result = parseLinkedinImportUrl(url);
    expect(result).toBeNull();
  });

  it('returns null for malformed data', () => {
    const url = 'com.personalflow.app://linkedin/import?data=invalid!!!';
    const result = parseLinkedinImportUrl(url);
    expect(result).toBeNull();
  });

  it('returns null if required fields missing', () => {
    const data = { first_name: 'John' }; // missing last_name
    const encoded = Buffer.from(JSON.stringify(data)).toString('base64url');
    const url = `com.personalflow.app://linkedin/import?data=${encoded}`;

    const result = parseLinkedinImportUrl(url);
    expect(result).toBeNull();
  });

  it('parses contact data with all fields', () => {
    const contactData = {
      first_name: 'Jane',
      last_name: 'Smith',
      job_title: 'Product Manager',
      company: 'Acme Corp',
      linkedin_url: 'https://www.linkedin.com/in/janesmith',
      email: 'jane@acme.com',
    };
    const encoded = Buffer.from(JSON.stringify(contactData)).toString(
      'base64url'
    );
    const url = `com.personalflow.app://linkedin/import?data=${encoded}`;

    const result = parseLinkedinImportUrl(url);
    expect(result).toEqual(contactData);
  });

  it('returns null when data param is missing', () => {
    const url = 'com.personalflow.app://linkedin/import';
    const result = parseLinkedinImportUrl(url);
    expect(result).toBeNull();
  });

  it('rejects data with invalid email format', () => {
    const data = {
      first_name: 'John',
      last_name: 'Doe',
      email: 'not-an-email',
    };
    const encoded = Buffer.from(JSON.stringify(data)).toString('base64url');
    const url = `com.personalflow.app://linkedin/import?data=${encoded}`;

    const result = parseLinkedinImportUrl(url);
    expect(result).toBeNull();
  });

  it('accepts data with company_logo_url', () => {
    const data = {
      first_name: 'Jane',
      last_name: 'Smith',
      company_logo_url: 'https://media.linkedin.com/logo.png',
      profile_photo_url: 'https://media.linkedin.com/photo.jpg',
    };
    const encoded = Buffer.from(JSON.stringify(data)).toString('base64url');
    const url = `com.personalflow.app://linkedin/import?data=${encoded}`;

    const result = parseLinkedinImportUrl(url);
    expect(result).not.toBeNull();
    expect(result!.company_logo_url).toBe(
      'https://media.linkedin.com/logo.png'
    );
    expect(result!.profile_photo_url).toBe(
      'https://media.linkedin.com/photo.jpg'
    );
  });
});
