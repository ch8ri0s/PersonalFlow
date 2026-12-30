import { describe, it, expect } from 'vitest';
import { systemOpenExternalSchema } from '../../../src/electron/validation/schemas';

describe('systemOpenExternalSchema', () => {
  describe('allowed hostnames (exact match only)', () => {
    it('allows https://www.linkedin.com/in/someone', () => {
      const result = systemOpenExternalSchema.safeParse({
        url: 'https://www.linkedin.com/in/someone',
      });
      expect(result.success).toBe(true);
    });

    it('allows https://linkedin.com/', () => {
      const result = systemOpenExternalSchema.safeParse({
        url: 'https://linkedin.com/',
      });
      expect(result.success).toBe(true);
    });

    it('allows https://mail.google.com/', () => {
      const result = systemOpenExternalSchema.safeParse({
        url: 'https://mail.google.com/',
      });
      expect(result.success).toBe(true);
    });

    it('allows https://accounts.google.com/', () => {
      const result = systemOpenExternalSchema.safeParse({
        url: 'https://accounts.google.com/',
      });
      expect(result.success).toBe(true);
    });

    it('allows https://calendar.google.com/', () => {
      const result = systemOpenExternalSchema.safeParse({
        url: 'https://calendar.google.com/',
      });
      expect(result.success).toBe(true);
    });

    it('allows https://docs.google.com/', () => {
      const result = systemOpenExternalSchema.safeParse({
        url: 'https://docs.google.com/',
      });
      expect(result.success).toBe(true);
    });

    it('allows https://drive.google.com/', () => {
      const result = systemOpenExternalSchema.safeParse({
        url: 'https://drive.google.com/',
      });
      expect(result.success).toBe(true);
    });

    it('allows https://support.google.com/', () => {
      const result = systemOpenExternalSchema.safeParse({
        url: 'https://support.google.com/',
      });
      expect(result.success).toBe(true);
    });

    it('allows https://github.com/personalflow', () => {
      const result = systemOpenExternalSchema.safeParse({
        url: 'https://github.com/personalflow',
      });
      expect(result.success).toBe(true);
    });

    it('allows https://www.github.com/', () => {
      const result = systemOpenExternalSchema.safeParse({
        url: 'https://www.github.com/',
      });
      expect(result.success).toBe(true);
    });

    it('allows https://personalflow.app/', () => {
      const result = systemOpenExternalSchema.safeParse({
        url: 'https://personalflow.app/',
      });
      expect(result.success).toBe(true);
    });

    it('allows https://www.personalflow.app/', () => {
      const result = systemOpenExternalSchema.safeParse({
        url: 'https://www.personalflow.app/',
      });
      expect(result.success).toBe(true);
    });

    it('allows https://www.personalflow.ai/download/mac (product site)', () => {
      const result = systemOpenExternalSchema.safeParse({
        url: 'https://www.personalflow.ai/download/mac',
      });
      expect(result.success).toBe(true);
    });

    it('allows mailto:test@example.com (no hostname check)', () => {
      const result = systemOpenExternalSchema.safeParse({
        url: 'mailto:test@example.com',
      });
      expect(result.success).toBe(true);
    });

    it('allows tel:+15551234567 (no hostname check)', () => {
      const result = systemOpenExternalSchema.safeParse({
        url: 'tel:+15551234567',
      });
      expect(result.success).toBe(true);
    });

    it('allows tel:5551234567', () => {
      const result = systemOpenExternalSchema.safeParse({
        url: 'tel:5551234567',
      });
      expect(result.success).toBe(true);
    });
  });

  describe('blocked: www.personalflow.ai lookalikes', () => {
    it.each([
      'https://www.personalflow.ai.evil.com/download/mac',
      'https://evil.personalflow.ai/download/mac',
      'https://personalflow.ai/download/mac',
      'https://wwwpersonalflow.ai/',
      'https://www.personalflow.ai@evil.com/',
      'https://example.com/download/mac',
    ])('blocks %s', (url) => {
      expect(systemOpenExternalSchema.safeParse({ url }).success).toBe(false);
    });
  });

  describe('blocked: wildcard subdomain attacks', () => {
    it('blocks https://evil.linkedin.com/phish', () => {
      const result = systemOpenExternalSchema.safeParse({
        url: 'https://evil.linkedin.com/phish',
      });
      expect(result.success).toBe(false);
    });

    it('blocks https://phishing.google.com/', () => {
      const result = systemOpenExternalSchema.safeParse({
        url: 'https://phishing.google.com/',
      });
      expect(result.success).toBe(false);
    });

    it('blocks https://attacker.com.linkedin.com/', () => {
      const result = systemOpenExternalSchema.safeParse({
        url: 'https://attacker.com.linkedin.com/',
      });
      expect(result.success).toBe(false);
    });
  });

  describe('blocked: disallowed protocols', () => {
    it('blocks file:// URLs', () => {
      const result = systemOpenExternalSchema.safeParse({
        url: 'file:///etc/passwd',
      });
      expect(result.success).toBe(false);
    });

    it('blocks javascript: URLs', () => {
      const result = systemOpenExternalSchema.safeParse({
        url: 'javascript:alert(1)',
      });
      expect(result.success).toBe(false);
    });
  });

  describe('blocked: disallowed hostnames', () => {
    it('blocks an arbitrary https URL not on the allowlist', () => {
      const result = systemOpenExternalSchema.safeParse({
        url: 'https://example.com/',
      });
      expect(result.success).toBe(false);
    });
  });

  // DW-1282: the shared external-URL policy also applies here, on top of the
  // host allowlist, so an allowlisted host cannot carry credentials.
  describe('blocked: embedded credentials on an allowlisted host (DW-1282)', () => {
    it.each([
      'https://evil@www.linkedin.com/in/someone',
      'https://user:secret@github.com/',
      'HTTPS://X@WWW.PERSONALFLOW.AI/download/mac',
    ])('blocks %s', (url) => {
      expect(systemOpenExternalSchema.safeParse({ url }).success).toBe(false);
    });

    it('still allows an uppercase scheme and host on the allowlist', () => {
      expect(
        systemOpenExternalSchema.safeParse({
          url: 'HTTPS://WWW.LINKEDIN.COM/in/someone',
        }).success
      ).toBe(true);
    });
  });

  describe('blocked: IP address hosts (DW-1282)', () => {
    it.each(['https://127.0.0.1/', 'http://[::1]/', 'http://0x7f000001/'])(
      'blocks %s',
      (url) => {
        expect(systemOpenExternalSchema.safeParse({ url }).success).toBe(false);
      }
    );
  });

  describe('blocked: mailto with query parameters', () => {
    it('blocks mailto: with query string', () => {
      const result = systemOpenExternalSchema.safeParse({
        url: 'mailto:victim@example.com?subject=injected&bcc=attacker@evil.com',
      });
      expect(result.success).toBe(false);
    });
  });
});
