import { describe, it, expect } from 'vitest';
import { mapContactToModalData } from '../../../src/renderer/src/pages/contacts/helpers/contactDataMapper';

describe('mapContactToModalData', () => {
  it('should carry email IDs through mapping', () => {
    const contact = {
      firstName: 'John',
      lastName: 'Doe',
      emails: [
        {
          id: 'email-abc',
          email: 'john@example.com',
          isPrimary: true,
          type: 'work',
        },
        {
          id: 'email-def',
          email: 'john.personal@example.com',
          isPrimary: false,
          type: 'personal',
        },
      ],
      phones: [],
    } as any;

    const result = mapContactToModalData(contact);

    expect(result.emails).toEqual([
      {
        id: 'email-abc',
        value: 'john@example.com',
        isPrimary: true,
        type: 'work',
      },
      {
        id: 'email-def',
        value: 'john.personal@example.com',
        isPrimary: false,
        type: 'personal',
      },
    ]);
  });

  it('should carry phone IDs through mapping', () => {
    const contact = {
      firstName: 'John',
      lastName: 'Doe',
      emails: [],
      phones: [
        {
          id: 'phone-123',
          phone: '+1234567890',
          isPrimary: true,
          type: 'mobile',
        },
      ],
    } as any;

    const result = mapContactToModalData(contact);

    expect(result.phones).toEqual([
      {
        id: 'phone-123',
        value: '+1234567890',
        isPrimary: true,
        type: 'mobile',
      },
    ]);
  });

  it('should handle emails/phones without IDs gracefully', () => {
    const contact = {
      firstName: 'Jane',
      lastName: 'Smith',
      emails: [{ email: 'jane@example.com', isPrimary: true }],
      phones: [{ phone: '+9876543210', isPrimary: false }],
    } as any;

    const result = mapContactToModalData(contact);

    expect(result.emails?.[0].id).toBeUndefined();
    expect(result.emails?.[0].value).toBe('jane@example.com');
    expect(result.phones?.[0].id).toBeUndefined();
    expect(result.phones?.[0].value).toBe('+9876543210');
  });

  it('should map all contact fields correctly', () => {
    const contact = {
      firstName: 'Alice',
      lastName: 'Wonder',
      jobTitle: 'Engineer',
      company: 'Acme Corp',
      notes: 'Some notes',
      linkedin: 'https://linkedin.com/in/alice',
      emails: [],
      phones: [],
    } as any;

    const result = mapContactToModalData(contact);

    expect(result.firstName).toBe('Alice');
    expect(result.lastName).toBe('Wonder');
    expect(result.jobTitle).toBe('Engineer');
    expect(result.companyName).toBe('Acme Corp');
    expect(result.notes).toBe('Some notes');
    expect(result.linkedinUrl).toBe('https://linkedin.com/in/alice');
  });

  it('prefers contact.linkedin, falls back to contact.linkedinUrl, else undefined', () => {
    const base = { firstName: 'A', lastName: 'B' };
    expect(
      mapContactToModalData({
        ...base,
        linkedin: 'https://linkedin.com/in/a',
        linkedinUrl: 'https://linkedin.com/in/other',
      } as any).linkedinUrl
    ).toBe('https://linkedin.com/in/a');
    expect(
      mapContactToModalData({
        ...base,
        linkedinUrl: 'https://linkedin.com/in/b',
      } as any).linkedinUrl
    ).toBe('https://linkedin.com/in/b');
    expect(mapContactToModalData(base as any).linkedinUrl).toBeUndefined();
  });
});
