import { describe, it, expect } from 'vitest';

describe('Email Parser', () => {
  // Mock email parser utilities
  function parseNameFromEmail(
    email: string,
    displayName?: string
  ): { firstName?: string; lastName?: string; fullName?: string } {
    if (displayName) {
      // Parse from display name first
      const nameParts = displayName.trim().split(/\s+/);
      if (nameParts.length === 1) {
        return { fullName: nameParts[0] };
      } else if (nameParts.length === 2) {
        return {
          firstName: nameParts[0],
          lastName: nameParts[1],
          fullName: displayName.trim(),
        };
      } else {
        // More than 2 parts - first and last, with middle names
        return {
          firstName: nameParts[0],
          lastName: nameParts[nameParts.length - 1],
          fullName: displayName.trim(),
        };
      }
    }

    // Extract from email address
    const [localPart] = email.split('@');
    const cleanLocal = localPart.replace(/[._-]/g, ' ');

    // Check for common patterns
    const nameParts = cleanLocal.split(/\s+/).filter((part) => part.length > 0);

    if (nameParts.length >= 2) {
      return {
        firstName: capitalize(nameParts[0]),
        lastName: capitalize(nameParts[nameParts.length - 1]),
        fullName: nameParts.map(capitalize).join(' '),
      };
    } else if (nameParts.length === 1) {
      return { fullName: capitalize(nameParts[0]) };
    }

    return {};
  }

  function parseCompanyFromDomain(email: string): string | null {
    const [, domain] = email.split('@');
    if (!domain) return null;

    // Skip common email providers
    const commonProviders = [
      'gmail.com',
      'yahoo.com',
      'outlook.com',
      'hotmail.com',
      'icloud.com',
      'aol.com',
      'protonmail.com',
      'live.com',
    ];

    if (commonProviders.includes(domain.toLowerCase())) {
      return null;
    }

    // Extract company name from domain
    const domainParts = domain.split('.');
    const companyPart = domainParts[0];

    // Capitalize and clean up
    return companyPart.charAt(0).toUpperCase() + companyPart.slice(1);
  }

  function isGroupEmail(email: string, recipients?: string[]): boolean {
    const localPart = email.split('@')[0].toLowerCase();

    // Common group email patterns
    const groupPatterns = [
      'team',
      'support',
      'info',
      'hello',
      'contact',
      'admin',
      'noreply',
      'no-reply',
      'donotreply',
      'notifications',
      'marketing',
      'sales',
      'hr',
      'billing',
      'legal',
      'automated',
      'system',
      'robot',
    ];

    if (groupPatterns.some((pattern) => localPart.includes(pattern))) {
      return true;
    }

    // Check if consistently has multiple recipients
    if (recipients && recipients.length > 5) {
      return true;
    }

    return false;
  }

  function detectMailingList(headers: Record<string, string>): boolean {
    const listHeaders = [
      'list-id',
      'list-unsubscribe',
      'list-post',
      'list-help',
      'list-subscribe',
      'list-archive',
      'list-owner',
    ];

    return listHeaders.some(
      (header) => header in headers || header.replace('-', '_') in headers
    );
  }

  function capitalize(str: string): string {
    return str.charAt(0).toUpperCase() + str.slice(1).toLowerCase();
  }

  function normalizeInternationalName(name: string): string {
    // Handle common international character replacements
    const replacements: Record<string, string> = {
      á: 'a',
      à: 'a',
      ä: 'a',
      â: 'a',
      ā: 'a',
      é: 'e',
      è: 'e',
      ë: 'e',
      ê: 'e',
      ē: 'e',
      í: 'i',
      ì: 'i',
      ï: 'i',
      î: 'i',
      ī: 'i',
      ó: 'o',
      ò: 'o',
      ö: 'o',
      ô: 'o',
      ō: 'o',
      ú: 'u',
      ù: 'u',
      ü: 'u',
      û: 'u',
      ū: 'u',
      ñ: 'n',
      ç: 'c',
    };

    return name
      .toLowerCase()
      .replace(
        /[áàäâāéèëêēíìïîīóòöôōúùüûūñç]/g,
        (char) => replacements[char] || char
      );
  }

  describe('Name Extraction from Various Formats', () => {
    it('should extract names from display name format', () => {
      const result = parseNameFromEmail('john.doe@example.com', 'John Doe');
      expect(result.firstName).toBe('John');
      expect(result.lastName).toBe('Doe');
      expect(result.fullName).toBe('John Doe');
    });

    it('should handle single names in display format', () => {
      const result = parseNameFromEmail('john@example.com', 'John');
      expect(result.fullName).toBe('John');
      expect(result.firstName).toBeUndefined();
      expect(result.lastName).toBeUndefined();
    });

    it('should handle three-part names', () => {
      const result = parseNameFromEmail(
        'john.smith@example.com',
        'John Michael Smith'
      );
      expect(result.firstName).toBe('John');
      expect(result.lastName).toBe('Smith');
      expect(result.fullName).toBe('John Michael Smith');
    });

    it('should extract names from email when no display name provided', () => {
      const result = parseNameFromEmail('john.doe@example.com');
      expect(result.firstName).toBe('John');
      expect(result.lastName).toBe('Doe');
      expect(result.fullName).toBe('John Doe');
    });

    it('should handle underscore separators', () => {
      const result = parseNameFromEmail('jane_smith@example.com');
      expect(result.firstName).toBe('Jane');
      expect(result.lastName).toBe('Smith');
    });

    it('should handle hyphenated names', () => {
      const result = parseNameFromEmail('mary-jane@example.com');
      expect(result.firstName).toBe('Mary');
      expect(result.lastName).toBe('Jane');
    });

    it('should handle numbers and special characters', () => {
      const result = parseNameFromEmail('john.doe123@example.com');
      expect(result.firstName).toBe('John');
      expect(result.lastName).toBe('Doe123');
    });

    it('should handle single word emails gracefully', () => {
      const result = parseNameFromEmail('admin@example.com');
      expect(result.fullName).toBe('Admin');
    });
  });

  describe('Company Extraction from Email Domain', () => {
    it('should extract company name from business domains', () => {
      expect(parseCompanyFromDomain('john@acmecorp.com')).toBe('Acmecorp');
      expect(parseCompanyFromDomain('jane@microsoft.com')).toBe('Microsoft');
      expect(parseCompanyFromDomain('bob@techstartup.io')).toBe('Techstartup');
    });

    it('should return null for common email providers', () => {
      expect(parseCompanyFromDomain('john@gmail.com')).toBeNull();
      expect(parseCompanyFromDomain('jane@yahoo.com')).toBeNull();
      expect(parseCompanyFromDomain('bob@outlook.com')).toBeNull();
      expect(parseCompanyFromDomain('alice@hotmail.com')).toBeNull();
    });

    it('should handle subdomains', () => {
      expect(parseCompanyFromDomain('john@mail.acmecorp.com')).toBe('Mail');
    });

    it('should handle various TLDs', () => {
      expect(parseCompanyFromDomain('contact@company.co.uk')).toBe('Company');
      expect(parseCompanyFromDomain('info@startup.tech')).toBe('Startup');
    });

    it('should handle invalid email formats', () => {
      expect(parseCompanyFromDomain('invalid-email')).toBeNull();
      expect(parseCompanyFromDomain('no-at-symbol')).toBeNull();
    });
  });

  describe('International Character Handling', () => {
    it('should normalize accented characters', () => {
      expect(normalizeInternationalName('José')).toBe('jose');
      expect(normalizeInternationalName('François')).toBe('francois');
      expect(normalizeInternationalName('Müller')).toBe('muller');
    });

    it('should handle names with display name containing accents', () => {
      const result = parseNameFromEmail(
        'jose.garcia@example.com',
        'José García'
      );
      expect(result.fullName).toBe('José García');
      expect(result.firstName).toBe('José');
      expect(result.lastName).toBe('García');
    });

    it('should handle mixed international characters', () => {
      const result = parseNameFromEmail(
        'maria.santos@example.com',
        'María José Santos'
      );
      expect(result.firstName).toBe('María');
      expect(result.lastName).toBe('Santos');
    });
  });

  describe('Group Email Detection', () => {
    it('should detect common group email patterns', () => {
      expect(isGroupEmail('team@company.com')).toBe(true);
      expect(isGroupEmail('support@company.com')).toBe(true);
      expect(isGroupEmail('info@company.com')).toBe(true);
      expect(isGroupEmail('noreply@company.com')).toBe(true);
      expect(isGroupEmail('no-reply@company.com')).toBe(true);
    });

    it('should not flag individual emails as group emails', () => {
      expect(isGroupEmail('john.doe@company.com')).toBe(false);
      expect(isGroupEmail('jane.smith@company.com')).toBe(false);
      expect(isGroupEmail('ceo@company.com')).toBe(false);
    });

    it('should detect group emails based on recipient patterns', () => {
      const manyRecipients = Array(10).fill('recipient@example.com');
      expect(isGroupEmail('newsletter@company.com', manyRecipients)).toBe(true);
    });

    it('should handle edge cases', () => {
      expect(isGroupEmail('teamlead@company.com')).toBe(true); // Contains 'team'
      expect(isGroupEmail('teammate@company.com')).toBe(true); // Contains 'team'
      expect(isGroupEmail('supportive@company.com')).toBe(true); // Contains 'support'
    });
  });

  describe('Mailing List Detection', () => {
    it('should detect mailing lists from headers', () => {
      const mailingListHeaders = {
        'list-id': 'newsletter.company.com',
        'list-unsubscribe': 'mailto:unsubscribe@company.com',
      };
      expect(detectMailingList(mailingListHeaders)).toBe(true);
    });

    it('should handle different header formats', () => {
      const underscoreHeaders = {
        list_id: 'newsletter.company.com',
      };
      expect(detectMailingList(underscoreHeaders)).toBe(true);
    });

    it('should return false for regular emails', () => {
      const regularHeaders = {
        from: 'john@company.com',
        to: 'jane@company.com',
        subject: 'Meeting tomorrow',
      };
      expect(detectMailingList(regularHeaders)).toBe(false);
    });

    it('should detect any list header presence', () => {
      expect(detectMailingList({ 'list-post': 'mailto:post@list.com' })).toBe(
        true
      );
      expect(detectMailingList({ 'list-archive': 'http://archive.com' })).toBe(
        true
      );
      expect(detectMailingList({ 'list-owner': 'owner@list.com' })).toBe(true);
    });
  });

  describe('Real-world Email Parsing Scenarios', () => {
    it('should handle LinkedIn notification emails', () => {
      const email = 'noreply@linkedin.com';
      expect(isGroupEmail(email)).toBe(true);
      expect(parseCompanyFromDomain(email)).toBe('Linkedin');
    });

    it('should handle GitHub notification emails', () => {
      const email = 'notifications@github.com';
      expect(isGroupEmail(email)).toBe(true);
    });

    it('should parse CEO emails correctly', () => {
      const result = parseNameFromEmail('ceo@startup.com', 'John Smith');
      expect(result.firstName).toBe('John');
      expect(result.lastName).toBe('Smith');
      expect(parseCompanyFromDomain('ceo@startup.com')).toBe('Startup');
    });

    it('should handle various professional email formats', () => {
      // Common formats
      expect(parseNameFromEmail('j.smith@company.com').firstName).toBe('J');
      expect(parseNameFromEmail('jsmith@company.com').fullName).toBe('Jsmith');
      expect(parseNameFromEmail('john.s@company.com').firstName).toBe('John');

      // With numbers
      expect(parseNameFromEmail('john.smith2@company.com').lastName).toBe(
        'Smith2'
      );
    });

    it('should handle missing data gracefully', () => {
      expect(parseNameFromEmail('')).toEqual({});
      expect(parseCompanyFromDomain('')).toBeNull();
      expect(isGroupEmail('')).toBe(false);
    });

    it('should handle very long email addresses', () => {
      const longEmail = 'very.long.email.address.with.many.dots@company.com';
      const result = parseNameFromEmail(longEmail);
      expect(result.firstName).toBe('Very');
      expect(result.lastName).toBe('Dots');
    });

    it('should detect automated system emails', () => {
      const systemEmails = [
        'donotreply@company.com',
        'automated@company.com',
        'system@company.com',
        'robot@company.com',
      ];

      systemEmails.forEach((email) => {
        expect(isGroupEmail(email)).toBe(true);
      });
    });
  });
});
