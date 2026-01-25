/**
 * Contact Factory Tests
 *
 * Demonstrates usage of the unified contact factory and validates
 * that all factory functions produce correct data structures.
 */

import { describe, it, expect } from 'vitest';
import {
  ContactBuilder,
  createBasicContact,
  createContactWithEmail,
  createContactWithPhone,
  createContactWithCompany,
  createFullContact,
  createBulkContacts,
  createContactInput,
  createDuplicateContact,
  ContactPresets,
  SpecialNameContacts,
  EmailVariationContacts,
} from './contact';

describe('Contact Factory', () => {
  describe('ContactBuilder (Primary Pattern)', () => {
    it('should build a basic contact using the builder', () => {
      const contact = new ContactBuilder().withName('John', 'Doe').build();

      expect(contact.type).toBe('Contact');
      expect(contact.data.first_name).toBe('John');
      expect(contact.data.last_name).toBe('Doe');
    });

    it('should build a contact with all fields', () => {
      const companyId = 'company-123';
      const contact = new ContactBuilder()
        .withName('Jane', 'Smith')
        .withEmail('jane@example.com')
        .withPhone('+1-555-0123')
        .withCompany(companyId, 'Senior Engineer')
        .withLinkedIn('https://linkedin.com/in/janesmith')
        .withBio('Software engineer')
        .withConfidence(0.95)
        .build();

      expect(contact.data.first_name).toBe('Jane');
      expect(contact.data.last_name).toBe('Smith');
      expect(contact.data.email).toBe('jane@example.com');
      expect(contact.data.phone).toBe('+1-555-0123');
      expect(contact.data.company_id).toBe(companyId);
      expect(contact.data.job_title).toBe('Senior Engineer');
      expect(contact.data.linkedin_url).toBe(
        'https://linkedin.com/in/janesmith'
      );
      expect(contact.confidence).toBe(0.95);
    });
  });

  describe('Quick Factory Functions', () => {
    it('should create a basic contact', () => {
      const contact = createBasicContact();

      expect(contact.id).toBeTruthy();
      expect(contact.first_name).toBe('John');
      expect(contact.last_name).toBe('Doe');
      expect(contact.created_at).toBeTruthy();
    });

    it('should create a contact with email', () => {
      const contact = createContactWithEmail({ first_name: 'Jane' });

      expect(contact.first_name).toBe('Jane');
      expect(contact.email).toBeTruthy();
      expect(contact.emails).toHaveLength(1);
      expect(contact.emails?.[0].email).toContain('jane');
      expect(contact.emails?.[0].is_primary).toBe(true);
    });

    it('should create a contact with phone', () => {
      const contact = createContactWithPhone();

      expect(contact.phone).toBeTruthy();
      expect(contact.phones).toHaveLength(1);
      expect(contact.phones?.[0].is_primary).toBe(true);
    });

    it('should create a contact with company', () => {
      const companyId = 'company-123';
      const contact = createContactWithCompany(
        companyId,
        'Acme Corp',
        'Engineer'
      );

      expect(contact.company).toBe('Acme Corp');
      expect(contact.job_title).toBe('Engineer');
      expect(contact.companies).toHaveLength(1);
      expect(contact.companies?.[0].company_id).toBe(companyId);
    });

    it('should create a full contact with all data', () => {
      const contact = createFullContact();

      expect(contact.emails).toHaveLength(2);
      expect(contact.phones).toHaveLength(2);
      expect(contact.companies).toHaveLength(1);
      expect(contact.addresses).toHaveLength(1);
    });

    it('should create bulk contacts', () => {
      const contacts = createBulkContacts(5);

      expect(contacts).toHaveLength(5);
      expect(contacts[0].first_name).toBe('Contact0');
      expect(contacts[4].first_name).toBe('Contact4');
    });
  });

  describe('ContactPresets', () => {
    it('should create minimal contact', () => {
      const contact = ContactPresets.minimal();

      expect(contact.first_name).toBeTruthy();
      expect(contact.last_name).toBeTruthy();
      expect(contact.emails).toBeUndefined();
    });

    it('should create basic contact with email', () => {
      const contact = ContactPresets.basic();

      expect(contact.email).toBeTruthy();
      expect(contact.emails).toHaveLength(1);
    });

    it('should create contact with phone', () => {
      const contact = ContactPresets.withPhone();

      expect(contact.email).toBeTruthy();
      expect(contact.phone).toBeTruthy();
    });

    it('should create comprehensive contact', () => {
      const contact = ContactPresets.comprehensive();

      expect(contact.emails?.length).toBeGreaterThan(0);
      expect(contact.phones?.length).toBeGreaterThan(0);
      expect(contact.companies?.length).toBeGreaterThan(0);
      expect(contact.addresses?.length).toBeGreaterThan(0);
    });

    it('should create multi-contact contact', () => {
      const contact = ContactPresets.multiContact();

      expect(contact.emails).toHaveLength(2);
      expect(contact.phones).toHaveLength(2);
    });
  });

  describe('Frontend/Workflow Factories', () => {
    it('should create contact input for workflows', () => {
      const input = createContactInput({
        firstName: 'Test',
        emails: [{ value: 'test@example.com', isPrimary: true }],
      });

      expect(input.firstName).toBe('Test');
      expect(input.emails[0].value).toBe('test@example.com');
      expect(input.emails[0].isPrimary).toBe(true);
    });

    it('should create duplicate contact', () => {
      // Factory expects confidence as percentage (0-100 scale)
      const duplicate = createDuplicateContact(95);

      expect(duplicate.confidence).toBe(95);
      expect(duplicate.matchReason).toBe('exact_match');
      expect(duplicate.analysisMethod).toBe('exact');
    });
  });

  describe('Special Name Contacts', () => {
    it('should create unicode contacts', () => {
      const spanish = SpecialNameContacts.unicode.spanish();
      const chinese = SpecialNameContacts.unicode.chinese();
      const arabic = SpecialNameContacts.unicode.arabic();

      expect(spanish.firstName).toBe('José');
      expect(chinese.firstName).toBe('李');
      expect(arabic.firstName).toBe('محمد');
    });

    it('should create special character contacts', () => {
      const apostrophe = SpecialNameContacts.special.apostrophe();
      const hyphen = SpecialNameContacts.special.hyphen();

      expect(apostrophe.firstName).toContain("'");
      expect(hyphen.firstName).toContain('-');
    });
  });

  describe('Email Variation Contacts', () => {
    it('should create email variations', () => {
      const dotEmail = EmailVariationContacts.withDots();
      const plusEmail = EmailVariationContacts.withPlus();
      const multiple = EmailVariationContacts.multiple();

      expect(dotEmail.emails[0].value).toContain('.');
      expect(plusEmail.emails[0].value).toContain('+');
      expect(multiple.emails).toHaveLength(3);
    });
  });

  describe('Overrides', () => {
    it('should allow overriding default values', () => {
      const contact = createBasicContact({
        first_name: 'Custom',
        last_name: 'Name',
        notes: 'Custom notes',
      });

      expect(contact.first_name).toBe('Custom');
      expect(contact.last_name).toBe('Name');
      expect(contact.notes).toBe('Custom notes');
    });
  });
});
