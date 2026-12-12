/**
 * Tests for NetworkAllowlistService
 * Story 6-11: No Third-Party Data Transmission
 *
 * Tests the static allowlist and URL verification logic.
 */
import { describe, it, expect, vi } from 'vitest';
import {
  getAllowedDomains,
  verifyRequest,
  ALLOWED_DOMAINS,
  BLOCKED_DEPENDENCY_PATTERNS,
  toCspSources,
} from '../../../../../src/services/kg/privacy/NetworkAllowlistService';

describe('NetworkAllowlistService', () => {
  describe('getAllowedDomains', () => {
    it('should return a non-empty list of allowed domains', () => {
      const domains = getAllowedDomains();
      expect(domains.length).toBeGreaterThan(0);
    });

    it('should return frozen/immutable data', () => {
      const domains = getAllowedDomains();
      expect(Object.isFrozen(domains)).toBe(true);
    });

    it('should include googleapis.com for Gmail sync', () => {
      const domains = getAllowedDomains();
      const googleapis = domains.find((d) => d.domain === '*.googleapis.com');
      expect(googleapis).toBeDefined();
      expect(googleapis!.category).toBe('integration');
      expect(googleapis!.requires_consent).toBe(true);
    });

    it('should include localhost for local AI models', () => {
      const domains = getAllowedDomains();
      const localhost = domains.find((d) => d.domain === 'localhost');
      expect(localhost).toBeDefined();
      expect(localhost!.category).toBe('local');
      expect(localhost!.requires_consent).toBe(false);
    });

    it('should include github.com for updates', () => {
      const domains = getAllowedDomains();
      const github = domains.find((d) => d.domain === 'github.com');
      expect(github).toBeDefined();
      expect(github!.category).toBe('update');
    });

    it('should have purpose_key for i18n on every domain', () => {
      const domains = getAllowedDomains();
      for (const domain of domains) {
        expect(domain.purpose_key).toBeTruthy();
        expect(domain.purpose_key).toMatch(/^privacy\.allowlist\./);
      }
    });
  });

  describe('verifyRequest', () => {
    // Allowed URLs
    it('should allow googleapis.com URLs', () => {
      expect(
        verifyRequest('https://gmail.googleapis.com/gmail/v1/users/me/messages')
      ).toBe(true);
      expect(
        verifyRequest('https://www.googleapis.com/auth/gmail.readonly')
      ).toBe(true);
      expect(verifyRequest('https://googleapis.com/some-path')).toBe(true);
    });

    it('should allow accounts.google.com for OAuth', () => {
      expect(verifyRequest('https://accounts.google.com/o/oauth2/auth')).toBe(
        true
      );
    });

    it('should allow github.com for updates', () => {
      expect(verifyRequest('https://github.com/releases/latest')).toBe(true);
      expect(verifyRequest('https://api.github.com/repos/test/releases')).toBe(
        true
      );
    });

    it('should allow localhost connections', () => {
      expect(verifyRequest('http://localhost:3000/api')).toBe(true);
      expect(verifyRequest('http://127.0.0.1:11434/api/generate')).toBe(true);
    });

    // Blocked URLs
    it('should block ad network domains', () => {
      expect(verifyRequest('https://doubleclick.net/track')).toBe(false);
      expect(verifyRequest('https://facebook.com/pixel')).toBe(false);
      expect(verifyRequest('https://analytics.google.com/collect')).toBe(false);
    });

    it('should block tracking domains', () => {
      expect(verifyRequest('https://mixpanel.com/track')).toBe(false);
      expect(verifyRequest('https://segment.io/v1/track')).toBe(false);
      expect(verifyRequest('https://amplitude.com/api')).toBe(false);
    });

    it('should block data broker domains', () => {
      expect(verifyRequest('https://clearbit.com/api')).toBe(false);
      expect(verifyRequest('https://fullcontact.com/api')).toBe(false);
    });

    it('should block arbitrary domains', () => {
      expect(verifyRequest('https://evil.example.com/steal-data')).toBe(false);
      expect(verifyRequest('https://unknown-server.io/upload')).toBe(false);
    });

    // Edge cases
    it('should reject invalid URLs', () => {
      expect(verifyRequest('not-a-url')).toBe(false);
      expect(verifyRequest('')).toBe(false);
    });

    it('should handle case-insensitive matching', () => {
      expect(verifyRequest('https://GMAIL.GOOGLEAPIS.COM/api')).toBe(true);
      expect(verifyRequest('https://GitHub.com/releases')).toBe(true);
    });
  });

  describe('ALLOWED_DOMAINS constant', () => {
    it('should be frozen and immutable', () => {
      expect(Object.isFrozen(ALLOWED_DOMAINS)).toBe(true);
    });

    it('should not contain any ad/tracking domains', () => {
      const domainNames = ALLOWED_DOMAINS.map((d) => d.domain.toLowerCase());
      const suspiciousDomains = [
        'facebook',
        'doubleclick',
        'analytics',
        'mixpanel',
        'segment',
        'amplitude',
        'hotjar',
        'fullstory',
      ];
      for (const suspicious of suspiciousDomains) {
        expect(domainNames.some((d) => d.includes(suspicious))).toBe(false);
      }
    });
  });

  describe('Snapshot test: allowlist size', () => {
    it('should not grow unexpectedly (catches accidental additions)', () => {
      // If this fails, a new domain was added to the allowlist.
      // This is intentional - update the expected count when adding legitimate domains.
      expect(ALLOWED_DOMAINS).toHaveLength(12);
    });

    it('should contain exactly the expected domains', () => {
      const domainNames = ALLOWED_DOMAINS.map((d) => d.domain).sort();
      expect(domainNames).toEqual([
        '*.github.com',
        '*.googleapis.com',
        '*.licdn.com',
        '*.linkedin.com',
        '*.posthog.com',
        '127.0.0.1',
        '[::1]',
        'accounts.google.com',
        'github.com',
        'graph.microsoft.com',
        'localhost',
        'login.microsoftonline.com',
      ]);
    });

    it('lets the IPv6 loopback Ollama URL through (Story 91.2)', () => {
      expect(verifyRequest('http://[::1]:11434/api/version')).toBe(true);
      const entry = ALLOWED_DOMAINS.find((d) => d.domain === '[::1]');
      expect(entry?.category).toBe('local');
    });

    it('should mark the telemetry endpoint as consent-gated', () => {
      const posthog = ALLOWED_DOMAINS.find((d) => d.domain === '*.posthog.com');
      expect(posthog?.requires_consent).toBe(true);
    });
  });

  describe('toCspSources', () => {
    it('derives https sources from the allowlist', () => {
      const sources = toCspSources();
      expect(sources).toContain('https://*.googleapis.com');
      expect(sources).toContain('https://*.linkedin.com');
    });

    it('allows no cloud AI host: PersonalFLOW has no cloud AI (DW-825, AD-29)', () => {
      const sources = toCspSources();
      for (const host of [
        'api.anthropic.com',
        'api.openai.com',
        'api.mistral.ai',
      ]) {
        expect(sources).not.toContain(`https://${host}`);
        expect(verifyRequest(`https://${host}/v1/models`)).toBe(false);
      }
    });

    it('excludes loopback: the renderer reaches local AI through IPC', () => {
      const sources = toCspSources();
      expect(sources).not.toContain('https://localhost');
      expect(sources).not.toContain('https://127.0.0.1');
    });

    it('covers every non-local allowlist entry', () => {
      const nonLocal = ALLOWED_DOMAINS.filter((d) => d.category !== 'local');
      expect(toCspSources()).toHaveLength(nonLocal.length);
    });
  });

  describe('Dependency audit: no ad/tracking libraries', () => {
    it('should not have any known ad/tracking libraries in package.json', async () => {
      const realFs = await vi.importActual<typeof import('fs')>('fs');
      const realPath = await vi.importActual<typeof import('path')>('path');
      const packageJsonPath = realPath.resolve(process.cwd(), 'package.json');
      const packageJson = JSON.parse(
        realFs.readFileSync(packageJsonPath, 'utf-8')
      );
      const allDeps = {
        ...packageJson.dependencies,
        ...packageJson.devDependencies,
      };

      const depNames = Object.keys(allDeps);

      for (const pattern of BLOCKED_DEPENDENCY_PATTERNS) {
        const matches = depNames.filter((dep) =>
          dep.toLowerCase().includes(pattern.toLowerCase())
        );
        expect(matches).toEqual([]);
      }
    });
  });
});
