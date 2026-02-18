/**
 * Tests for Content Security Policy configuration
 * Story 6-11: No Third-Party Data Transmission
 *
 * Verifies the CSP in windowManager.ts only allows approved domains.
 * Uses vi.importActual('fs') to read actual files, bypassing the global mock.
 */
import { describe, it, expect, vi } from 'vitest';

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

  it('should allow googleapis.com in connect-src', () => {
    expect(windowManagerSource).toContain('*.googleapis.com');
  });

  it('should allow accounts.google.com in connect-src', () => {
    expect(windowManagerSource).toContain('accounts.google.com');
  });

  it('should allow github.com in connect-src for updates', () => {
    expect(windowManagerSource).toContain('github.com');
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

    for (const domain of blockedDomains) {
      expect(windowManagerSource).not.toContain(domain);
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
