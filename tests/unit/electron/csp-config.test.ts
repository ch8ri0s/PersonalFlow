/**
 * Tests for Content Security Policy configuration
 * Story 6-11: No Third-Party Data Transmission
 *
 * Verifies the CSP in windowManager.ts only allows approved domains.
 * Uses vi.importActual('fs') to read actual files, bypassing the global mock.
 */
import { describe, it, expect, vi, beforeAll } from 'vitest';
import { toCspSources } from '../../../src/services/kg/privacy/NetworkAllowlistService';

describe('CSP Configuration (Story 6-11)', () => {
  let windowManagerSource: string;

  // Read the actual file using the real fs module
  beforeAll(async () => {
    const realFs = await vi.importActual<typeof import('fs')>('fs');
    const realPath = await vi.importActual<typeof import('path')>('path');
    const filePath = realPath.resolve(
      process.cwd(),
      'src/electron/windowManager.ts'
    );
    windowManagerSource = realFs.readFileSync(filePath, 'utf-8');
  });

  it('should define a CSP connect-src with allowlisted domains', () => {
    expect(windowManagerSource).toContain('connect-src');
    expect(windowManagerSource).toContain("'self'");
  });

  // connect-src is derived from ALLOWED_DOMAINS rather than written out here,
  // so these assert the derived sources instead of grepping for literals — the
  // two lists used to be maintained separately and had already drifted.
  it('should derive connect-src from the allowlist, not a local copy', () => {
    expect(windowManagerSource).toContain('toCspSources()');
  });

  it('should allow googleapis.com in connect-src', () => {
    expect(toCspSources()).toContain('https://*.googleapis.com');
  });

  it('should allow accounts.google.com in connect-src', () => {
    expect(toCspSources()).toContain('https://accounts.google.com');
  });

  it('should allow github.com in connect-src for updates', () => {
    expect(toCspSources()).toContain('https://github.com');
  });

  it('should NOT allow any ad/tracking domains in CSP', () => {
    const blockedDomains = [
      'facebook.com',
      'doubleclick.net',
      'analytics.google.com',
      'mixpanel.com',
      'segment.io',
      'amplitude.com',
      'hotjar.com',
      'fullstory.com',
    ];

    const sources = toCspSources().join(' ');
    for (const domain of blockedDomains) {
      expect(windowManagerSource).not.toContain(domain);
      expect(sources).not.toContain(domain);
    }
  });

  it('should not load fonts or styles from an external CDN', () => {
    for (const host of [
      'fonts.googleapis.com',
      'fonts.gstatic.com',
      'cdnjs.cloudflare.com',
      'rsms.me',
    ]) {
      expect(windowManagerSource).not.toContain(host);
    }
  });

  it('should set object-src to none in production', () => {
    expect(windowManagerSource).toContain("object-src 'none'");
  });

  it('should have nodeIntegration disabled', () => {
    expect(windowManagerSource).toContain('nodeIntegration: false');
  });

  it('should have contextIsolation enabled', () => {
    expect(windowManagerSource).toContain('contextIsolation: true');
  });

  it('should have sandbox enabled', () => {
    expect(windowManagerSource).toContain('sandbox: true');
  });
});
