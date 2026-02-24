/**
 * Tests for emailParser
 * Story 5.2: Discover Contacts from Gmail
 */
import { describe, it, expect } from 'vitest';
import {
  parseEmailHeader,
  normalizeEmail,
  isValidEmail,
  isHumanEmail,
} from '../../../../../src/services/kg/integrations/emailParser';

describe('emailParser', () => {
  describe('parseEmailHeader', () => {
    it('parses "Name <email>" format', () => {
      const result = parseEmailHeader('John Doe <john@example.com>');
      expect(result).toEqual([{ email: 'john@example.com', name: 'John Doe' }]);
    });

    it('parses bare email address', () => {
      const result = parseEmailHeader('john@example.com');
      expect(result).toEqual([{ email: 'john@example.com', name: undefined }]);
    });

    it('parses angle-bracket only email', () => {
      const result = parseEmailHeader('<john@example.com>');
      expect(result).toEqual([{ email: 'john@example.com', name: undefined }]);
    });

    it('parses quoted name format', () => {
      const result = parseEmailHeader('"John Doe" <john@example.com>');
      expect(result).toEqual([{ email: 'john@example.com', name: 'John Doe' }]);
    });

    it('parses multiple comma-separated addresses', () => {
      const result = parseEmailHeader(
        'John <john@example.com>, Jane <jane@example.com>'
      );
      expect(result).toHaveLength(2);
      expect(result[0]).toEqual({ email: 'john@example.com', name: 'John' });
      expect(result[1]).toEqual({ email: 'jane@example.com', name: 'Jane' });
    });

    it('normalizes email to lowercase', () => {
      const result = parseEmailHeader('John.Doe@Example.COM');
      expect(result[0].email).toBe('john.doe@example.com');
    });

    it('returns empty array for empty string', () => {
      expect(parseEmailHeader('')).toEqual([]);
    });

    it('returns empty array for null/undefined input', () => {
      expect(parseEmailHeader(null as any)).toEqual([]);
      expect(parseEmailHeader(undefined as any)).toEqual([]);
    });

    it('handles mixed formats in one header', () => {
      const result = parseEmailHeader(
        'alice@example.com, "Bob Smith" <bob@example.com>, <carol@example.com>'
      );
      expect(result).toHaveLength(3);
      expect(result[0].email).toBe('alice@example.com');
      expect(result[1].email).toBe('bob@example.com');
      expect(result[1].name).toBe('Bob Smith');
      expect(result[2].email).toBe('carol@example.com');
    });

    it('handles email with plus addressing', () => {
      const result = parseEmailHeader('user+tag@example.com');
      expect(result[0].email).toBe('user+tag@example.com');
    });

    it('handles email with dots in local part', () => {
      const result = parseEmailHeader('first.last@example.com');
      expect(result[0].email).toBe('first.last@example.com');
    });

    it('handles email with hyphens in domain', () => {
      const result = parseEmailHeader('user@my-domain.example.com');
      expect(result[0].email).toBe('user@my-domain.example.com');
    });
  });

  describe('normalizeEmail', () => {
    it('lowercases email', () => {
      expect(normalizeEmail('John@Example.COM')).toBe('john@example.com');
    });

    it('trims whitespace', () => {
      expect(normalizeEmail('  john@example.com  ')).toBe('john@example.com');
    });
  });

  describe('isValidEmail', () => {
    it('returns true for valid emails', () => {
      expect(isValidEmail('john@example.com')).toBe(true);
      expect(isValidEmail('user+tag@example.com')).toBe(true);
      expect(isValidEmail('first.last@example.co.uk')).toBe(true);
    });

    it('returns false for invalid emails', () => {
      expect(isValidEmail('notanemail')).toBe(false);
      expect(isValidEmail('@example.com')).toBe(false);
      expect(isValidEmail('user@')).toBe(false);
      expect(isValidEmail('')).toBe(false);
    });
  });

  describe('isHumanEmail', () => {
    it('returns true for human-looking emails', () => {
      expect(isHumanEmail('john@example.com')).toBe(true);
      expect(isHumanEmail('jane.doe@company.com')).toBe(true);
    });

    it('returns false for noreply addresses', () => {
      expect(isHumanEmail('noreply@example.com')).toBe(false);
      expect(isHumanEmail('no-reply@example.com')).toBe(false);
      expect(isHumanEmail('donotreply@example.com')).toBe(false);
    });

    it('returns false for obviously automated addresses', () => {
      expect(isHumanEmail('noreply@example.com')).toBe(false);
      expect(isHumanEmail('no-reply@example.com')).toBe(false);
      expect(isHumanEmail('donotreply@example.com')).toBe(false);
      expect(isHumanEmail('mailer-daemon@example.com')).toBe(false);
      expect(isHumanEmail('postmaster@example.com')).toBe(false);
      expect(isHumanEmail('bounce@example.com')).toBe(false);
      expect(isHumanEmail('daemon@example.com')).toBe(false);
      expect(isHumanEmail('root@example.com')).toBe(false);
    });

    it('returns true for role-based addresses (handled by ContactClassifier)', () => {
      expect(isHumanEmail('notifications@example.com')).toBe(true);
      expect(isHumanEmail('newsletter@example.com')).toBe(true);
      expect(isHumanEmail('info@example.com')).toBe(true);
      expect(isHumanEmail('support@example.com')).toBe(true);
      expect(isHumanEmail('team@example.com')).toBe(true);
    });

    it('is case-insensitive', () => {
      expect(isHumanEmail('NoReply@Example.COM')).toBe(false);
    });
  });
});
