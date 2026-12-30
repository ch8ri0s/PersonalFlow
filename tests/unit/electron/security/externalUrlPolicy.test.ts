// SPDX-License-Identifier: EUPL-1.2
/**
 * DW-1282: the shared policy for opening a web link in the user's browser
 * (owner decision 2026-12-30). http and https open; a link that embeds a
 * username or password, or whose host is an IP address in any spelling, is
 * refused; every other scheme stays blocked.
 */
import { describe, it, expect } from 'vitest';
import { evaluateExternalWebUrl } from '../../../../src/electron/security/externalUrlPolicy';

const isAllowed = (raw: string): boolean => evaluateExternalWebUrl(raw).allowed;

const reasonOf = (raw: string): string | undefined => {
  const verdict = evaluateExternalWebUrl(raw);
  return verdict.allowed ? undefined : verdict.reason;
};

describe('externalUrlPolicy (DW-1282)', () => {
  describe('opens http and https links to a named host', () => {
    it.each([
      ['https://example.com', 'https://example.com/'],
      ['http://example.com/about?x=1#top', 'http://example.com/about?x=1#top'],
      // Uppercase scheme and host are the same link.
      ['HTTPS://Example.COM/Path', 'https://example.com/Path'],
      ['Http://acme.ch', 'http://acme.ch/'],
      // A trailing dot on a domain name is still that domain.
      ['https://example.com./', 'https://example.com./'],
      ['https://example.com:8443/x', 'https://example.com:8443/x'],
      ['https://xn--bcher-kva.example/', 'https://xn--bcher-kva.example/'],
      // A meeting link with a path and query.
      [
        'https://zoom.us/j/123456789?pwd=abc',
        'https://zoom.us/j/123456789?pwd=abc',
      ],
    ])('opens %s', (raw, href) => {
      const verdict = evaluateExternalWebUrl(raw);
      expect(verdict.allowed).toBe(true);
      expect(verdict.allowed && verdict.url.href).toBe(href);
      expect(isAllowed(raw)).toBe(true);
    });
  });

  describe('refuses a link with an embedded username or password', () => {
    it.each([
      'https://user@example.com/',
      'https://user:secret@example.com/',
      'https://:secret@example.com/',
      'HTTPS://USER@EXAMPLE.COM/',
      // The classic lookalike: the real host is evil.com.
      'https://www.linkedin.com@evil.com/',
      'https://www.linkedin.com:443@evil.com/',
    ])('refuses %s', (raw) => {
      expect(reasonOf(raw)).toBe('credentials_in_url');
      expect(isAllowed(raw)).toBe(false);
    });
  });

  describe('refuses a bare IP address host, in every spelling', () => {
    it.each([
      'http://127.0.0.1/',
      'https://192.168.1.10:8080/admin',
      'HTTP://10.0.0.1',
      // Trailing dot
      'http://127.0.0.1./',
      // Decimal, hex, octal and short forms all parse as IPv4.
      'http://2130706433/',
      'http://0x7f000001/',
      'http://0x7f.0.0.1/',
      'http://0177.0.0.1/',
      'http://127.1/',
      'http://0/',
      // IPv6
      'http://[::1]/',
      'https://[2001:db8::1]:8443/x',
      'http://[::ffff:127.0.0.1]/',
      'http://[0:0:0:0:0:0:0:1]/',
    ])('refuses %s', (raw) => {
      expect(reasonOf(raw)).toBe('ip_address_host');
    });

    it('opens a host that only looks numeric but is a domain name', () => {
      expect(isAllowed('https://123.example.com/')).toBe(true);
      expect(isAllowed('https://1.2.3.4.example/')).toBe(true);
    });
  });

  describe('keeps every other scheme blocked', () => {
    it.each([
      'file:///etc/passwd',
      'javascript:alert(1)',
      'data:text/html,<script>alert(1)</script>',
      'mailto:someone@example.com',
      'tel:+41000000000',
      'ftp://example.com/file',
      'ws://example.com/socket',
      'blob:https://example.com/uuid',
      'about:blank',
      'chrome://settings',
      'x-apple.systempreferences:com.apple.preference.security',
      'zoommtg://zoom.us/join?confno=1',
    ])('refuses %s', (raw) => {
      expect(reasonOf(raw)).toBe('scheme_not_allowed');
    });
  });

  describe('refuses what is not an absolute URL', () => {
    it.each(['', 'example.com', '/relative/path', 'not a url', 'https://'])(
      'refuses %j',
      (raw) => {
        expect(reasonOf(raw)).toBe('invalid_url');
      }
    );
  });
});
