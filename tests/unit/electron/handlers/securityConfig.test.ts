/**
 * Unit tests for IPC Security Configuration
 * Tests channel whitelisting, payload size limits, and security validations
 */

import { describe, it, expect } from 'vitest';
import {
  isChannelWhitelisted,
  isOriginTrusted,
  calculatePayloadSize,
  requiresAudit,
  defaultIPCSecurityConfig,
} from '../../../../src/electron/handlers/securityConfig';

describe('securityConfig', () => {
  describe('isChannelWhitelisted', () => {
    const whitelist = ['system:*', 'entity:*', 'user:create', 'user:update'];

    it('should allow exact match channels', () => {
      expect(isChannelWhitelisted('user:create', whitelist)).toBe(true);
      expect(isChannelWhitelisted('user:update', whitelist)).toBe(true);
    });

    it('should allow wildcard pattern matches', () => {
      expect(isChannelWhitelisted('system:log', whitelist)).toBe(true);
      expect(isChannelWhitelisted('system:metrics', whitelist)).toBe(true);
      expect(isChannelWhitelisted('entity:create', whitelist)).toBe(true);
      expect(isChannelWhitelisted('entity:delete', whitelist)).toBe(true);
    });

    it('should reject non-whitelisted channels', () => {
      expect(isChannelWhitelisted('malicious:hack', whitelist)).toBe(false);
      expect(isChannelWhitelisted('unknown:channel', whitelist)).toBe(false);
    });

    it('should reject partial matches', () => {
      expect(isChannelWhitelisted('user:delete', whitelist)).toBe(false);
      expect(isChannelWhitelisted('user', whitelist)).toBe(false);
    });

    it('should handle empty channel', () => {
      expect(isChannelWhitelisted('', whitelist)).toBe(false);
      expect(isChannelWhitelisted(null as any, whitelist)).toBe(false);
    });

    it('should handle empty whitelist', () => {
      expect(isChannelWhitelisted('any:channel', [])).toBe(false);
    });

    it('should be case sensitive', () => {
      expect(isChannelWhitelisted('SYSTEM:LOG', whitelist)).toBe(false);
      expect(isChannelWhitelisted('system:LOG', whitelist)).toBe(true);
    });

    it('should handle wildcard at beginning', () => {
      const wildlist = ['*:create', 'entity:*'];
      expect(isChannelWhitelisted('user:create', wildlist)).toBe(true);
      expect(isChannelWhitelisted('anything:create', wildlist)).toBe(true);
    });
  });

  describe('isOriginTrusted', () => {
    const trustedOrigins = [
      'file://',
      'http://localhost:*',
      'https://app.example.com',
    ];

    it('should allow exact match origins', () => {
      expect(isOriginTrusted('https://app.example.com', trustedOrigins)).toBe(
        true
      );
    });

    it('should allow wildcard port matches', () => {
      expect(isOriginTrusted('http://localhost:3000', trustedOrigins)).toBe(
        true
      );
      expect(isOriginTrusted('http://localhost:8080', trustedOrigins)).toBe(
        true
      );
    });

    it('should allow file protocol', () => {
      expect(isOriginTrusted('file://', trustedOrigins)).toBe(true);
    });

    it('should reject untrusted origins', () => {
      expect(isOriginTrusted('https://malicious.com', trustedOrigins)).toBe(
        false
      );
      expect(isOriginTrusted('http://untrusted:3000', trustedOrigins)).toBe(
        false
      );
    });

    it('should handle empty origin', () => {
      expect(isOriginTrusted('', trustedOrigins)).toBe(false);
      expect(isOriginTrusted(null as any, trustedOrigins)).toBe(false);
    });

    it('should handle empty trusted list', () => {
      expect(isOriginTrusted('http://localhost:3000', [])).toBe(false);
    });
  });

  describe('calculatePayloadSize', () => {
    it('should calculate size for string payload', () => {
      const payload = 'test string';
      const size = calculatePayloadSize(payload);
      expect(size).toBeGreaterThan(0);
    });

    it('should calculate size for object payload', () => {
      const payload = { name: 'test', value: 123 };
      const size = calculatePayloadSize(payload);
      expect(size).toBeGreaterThan(0);
    });

    it('should calculate size for array payload', () => {
      const payload = [1, 2, 3, 4, 5];
      const size = calculatePayloadSize(payload);
      expect(size).toBeGreaterThan(0);
    });

    it('should handle null payload', () => {
      expect(calculatePayloadSize(null)).toBe(0);
      expect(calculatePayloadSize(undefined)).toBe(0);
    });

    it('should calculate larger size for larger payloads', () => {
      const small = { data: 'x' };
      const large = { data: 'x'.repeat(1000) };

      const smallSize = calculatePayloadSize(small);
      const largeSize = calculatePayloadSize(large);

      expect(largeSize).toBeGreaterThan(smallSize);
    });

    it('should handle nested objects', () => {
      const payload = {
        user: {
          name: 'John',
          address: {
            street: '123 Main St',
            city: 'Springfield',
          },
        },
      };
      const size = calculatePayloadSize(payload);
      expect(size).toBeGreaterThan(0);
    });

    it('should handle circular references gracefully', () => {
      const payload: any = { name: 'test' };
      payload.self = payload;

      // Should not throw, should estimate size
      const result = calculatePayloadSize(payload);
      expect(result).toBeGreaterThan(0);
    });
  });

  describe('requiresAudit', () => {
    const auditChannels = [
      'settings:delete',
      'user:delete',
      'entity:batch-delete',
      'gmail:send',
    ];

    it('should identify auditable channels', () => {
      expect(requiresAudit('settings:delete', auditChannels)).toBe(true);
      expect(requiresAudit('user:delete', auditChannels)).toBe(true);
      expect(requiresAudit('gmail:send', auditChannels)).toBe(true);
    });

    it('should not audit non-sensitive channels', () => {
      expect(requiresAudit('entity:get', auditChannels)).toBe(false);
      expect(requiresAudit('search:query', auditChannels)).toBe(false);
    });

    it('should be exact match only', () => {
      expect(requiresAudit('settings:update', auditChannels)).toBe(false);
      expect(requiresAudit('user:create', auditChannels)).toBe(false);
    });

    it('should handle empty audit list', () => {
      expect(requiresAudit('any:channel', [])).toBe(false);
    });
  });

  describe('defaultIPCSecurityConfig', () => {
    it('should have default max payload size', () => {
      expect(defaultIPCSecurityConfig.maxPayloadSize).toBe(10 * 1024 * 1024); // 10MB
    });

    it('should have comprehensive channel whitelist', () => {
      const whitelist = defaultIPCSecurityConfig.channelWhitelist;

      expect(whitelist).toContain('system:*');
      expect(whitelist).toContain('entity:*');
      expect(whitelist).toContain('relation:*');
      expect(whitelist).toContain('workflow:*');
      expect(whitelist).toContain('settings:*');
    });

    it('should have trusted origins', () => {
      const origins = defaultIPCSecurityConfig.trustedOrigins;

      expect(origins).toContain('file://');
      expect(origins).toContain('http://localhost:*');
      expect(origins).toContain('http://127.0.0.1:*');
    });

    it('should have audit channels configured', () => {
      const auditChannels = defaultIPCSecurityConfig.auditSensitiveChannels;

      expect(auditChannels).toContain('settings:delete');
      expect(auditChannels).toContain('user:delete');
      expect(auditChannels).toContain('entity:batch-delete');
      expect(auditChannels).toContain('gmail:disconnect');
      expect(auditChannels).toContain('gmail:startOAuth');
      // Story 54.1 — the Outlook connect / disconnect are audit-sensitive too.
      expect(auditChannels).toContain('outlook:startOAuth');
      expect(auditChannels).toContain('outlook:disconnect');
      // Story 54.2 — a manual Outlook contact sync writes into the KG.
      expect(auditChannels).toContain('outlook:sync');
      expect(auditChannels).not.toContain('outlook:getSyncStatus');
      expect(auditChannels).not.toContain('outlook:getSyncHealth');
      expect(auditChannels).toContain('suggestion:approve');
    });

    it('should allow all standard workflow channels', () => {
      const whitelist = defaultIPCSecurityConfig.channelWhitelist;

      expect(isChannelWhitelisted('workflow:execute', whitelist)).toBe(true);
      expect(isChannelWhitelisted('contact-workflow:create', whitelist)).toBe(
        true
      );
      expect(isChannelWhitelisted('import-workflow:start', whitelist)).toBe(
        true
      );
    });

    it('should allow all integration channels', () => {
      const whitelist = defaultIPCSecurityConfig.channelWhitelist;

      expect(isChannelWhitelisted('gmail:connect', whitelist)).toBe(true);
      expect(isChannelWhitelisted('linkedin:sync', whitelist)).toBe(true);
      expect(isChannelWhitelisted('mac-contacts:import', whitelist)).toBe(true);
    });

    it('should allow generic data source channels', () => {
      const whitelist = defaultIPCSecurityConfig.channelWhitelist;

      expect(
        isChannelWhitelisted('datasource:gmail:scan:start', whitelist)
      ).toBe(true);
      expect(
        isChannelWhitelisted('datasource:gmail:scan:cancel', whitelist)
      ).toBe(true);
      expect(
        isChannelWhitelisted('datasource:gmail:scan:progress', whitelist)
      ).toBe(true);
      expect(
        isChannelWhitelisted('datasource:gmail:scan:status', whitelist)
      ).toBe(true);
      expect(isChannelWhitelisted('datasource:gmail:refresh', whitelist)).toBe(
        true
      );
      expect(
        isChannelWhitelisted('datasource:gmail:disconnect', whitelist)
      ).toBe(true);
      expect(
        isChannelWhitelisted('datasource:outlook:scan:start', whitelist)
      ).toBe(true);
    });

    it('should audit datasource disconnect', () => {
      const auditChannels = defaultIPCSecurityConfig.auditSensitiveChannels;
      expect(auditChannels).toContain('datasource:gmail:disconnect');
    });

    it('should allow all Knowledge Graph channels with kg: prefix', () => {
      const whitelist = defaultIPCSecurityConfig.channelWhitelist;

      expect(isChannelWhitelisted('kg:entity:create', whitelist)).toBe(true);
      expect(isChannelWhitelisted('kg:entity:get', whitelist)).toBe(true);
      expect(isChannelWhitelisted('kg:relation:create', whitelist)).toBe(true);
      expect(isChannelWhitelisted('kg:search:query', whitelist)).toBe(true);
      expect(
        isChannelWhitelisted('kg:search:companyDashboard', whitelist)
      ).toBe(true);
      expect(isChannelWhitelisted('kg:system:isReady', whitelist)).toBe(true);
    });

    it('should allow only the live relationship channel (Story 55.2)', () => {
      const whitelist = defaultIPCSecurityConfig.channelWhitelist;

      expect(whitelist).not.toContain('relationship:*');
      expect(
        isChannelWhitelisted('relationship:getEngagementSuggestions', whitelist)
      ).toBe(true);
      expect(
        isChannelWhitelisted('relationship:otherDeadMethod', whitelist)
      ).toBe(false);
    });
  });
});
