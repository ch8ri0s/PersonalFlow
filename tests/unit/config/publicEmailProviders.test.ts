/**
 * Tests for Public Email Provider Blocklist
 * Story 5.3: Extract Companies from Gmail Data
 */
import { describe, it, expect } from 'vitest';
import {
  PUBLIC_EMAIL_PROVIDERS,
  isPublicEmailProvider,
} from '../../../src/config/publicEmailProviders';

describe('publicEmailProviders', () => {
  describe('PUBLIC_EMAIL_PROVIDERS set', () => {
    it('contains major email providers', () => {
      const majorProviders = [
        'gmail.com',
        'googlemail.com',
        'yahoo.com',
        'hotmail.com',
        'outlook.com',
        'live.com',
        'icloud.com',
        'aol.com',
        'protonmail.com',
        'proton.me',
      ];

      for (const provider of majorProviders) {
        expect(PUBLIC_EMAIL_PROVIDERS.has(provider)).toBe(true);
      }
    });

    it('contains regional email providers', () => {
      const regionalProviders = [
        'mail.ru',
        'yandex.ru',
        'yandex.com',
        'qq.com',
        '163.com',
        '126.com',
        'gmx.com',
        'gmx.net',
      ];

      for (const provider of regionalProviders) {
        expect(PUBLIC_EMAIL_PROVIDERS.has(provider)).toBe(true);
      }
    });

    it('contains disposable email providers', () => {
      expect(PUBLIC_EMAIL_PROVIDERS.has('mailinator.com')).toBe(true);
      expect(PUBLIC_EMAIL_PROVIDERS.has('guerrillamail.com')).toBe(true);
    });

    it('does not contain corporate domains', () => {
      expect(PUBLIC_EMAIL_PROVIDERS.has('acme.com')).toBe(false);
      expect(PUBLIC_EMAIL_PROVIDERS.has('microsoft.com')).toBe(false);
      expect(PUBLIC_EMAIL_PROVIDERS.has('apple.com')).toBe(false);
    });

    it('has a reasonable number of providers (at least 20)', () => {
      expect(PUBLIC_EMAIL_PROVIDERS.size).toBeGreaterThanOrEqual(20);
    });
  });

  describe('isPublicEmailProvider', () => {
    it('returns true for known public providers', () => {
      expect(isPublicEmailProvider('gmail.com')).toBe(true);
      expect(isPublicEmailProvider('yahoo.com')).toBe(true);
      expect(isPublicEmailProvider('hotmail.com')).toBe(true);
    });

    it('is case-insensitive', () => {
      expect(isPublicEmailProvider('Gmail.com')).toBe(true);
      expect(isPublicEmailProvider('YAHOO.COM')).toBe(true);
      expect(isPublicEmailProvider('Hotmail.Com')).toBe(true);
    });

    it('returns false for corporate domains', () => {
      expect(isPublicEmailProvider('acme.com')).toBe(false);
      expect(isPublicEmailProvider('microsoft.com')).toBe(false);
      expect(isPublicEmailProvider('example.com')).toBe(false);
    });

    it('returns false for empty or invalid input', () => {
      expect(isPublicEmailProvider('')).toBe(false);
    });
  });
});
