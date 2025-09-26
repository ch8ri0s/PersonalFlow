import { describe, it, expect, beforeEach, vi } from 'vitest';
import { IPCValidator } from '../../../src/utils/IPCValidator';
import { z } from 'zod';

describe('IPCValidator', () => {
  let validator: IPCValidator;

  beforeEach(() => {
    validator = new IPCValidator();
  });

  describe('Input Validation', () => {
    it('should validate IPC channel whitelist', () => {
      // Based on Electron best practices for IPC validation
      const allowedChannels = [
        'clerk:signIn',
        'clerk:signUp',
        'clerk:signOut',
        'contact:create',
        'contact:update',
      ];

      // Valid channels should pass
      for (const channel of allowedChannels) {
        const result = validator.validateChannel(channel, allowedChannels);
        expect(result.success).toBe(true);
        expect(result.data).toBe(channel);
      }

      // Invalid channels should fail
      const invalidChannels = [
        'system:execute', // Dangerous
        'fs:writeFile', // File system access
        'shell:openExternal', // External execution
        '../clerk:signIn', // Path traversal attempt
        'clerk:signIn; system:execute', // Command injection
      ];

      for (const channel of invalidChannels) {
        const result = validator.validateChannel(channel, allowedChannels);
        expect(result.success).toBe(false);
        expect(result.error).toContain('not allowed');
      }
    });

    it('should reject malicious payloads', () => {
      const maliciousPayloads = [
        { __proto__: { isAdmin: true } }, // Prototype pollution
        { constructor: { prototype: { isAdmin: true } } }, // Constructor pollution
        { toString: () => 'malicious' }, // Function injection
        '<script>alert(1)</script>', // XSS attempt
        '${7*7}', // Template injection
        { cmd: 'rm -rf /', type: 'exec' }, // Command injection
      ];

      for (const payload of maliciousPayloads) {
        const result = validator.sanitizePayload(payload);
        expect(result.success).toBe(true);

        // Check that dangerous properties are removed
        if (typeof result.data === 'object' && result.data !== null) {
          expect(result.data).not.toHaveProperty('__proto__');
          expect(result.data).not.toHaveProperty('constructor');
          expect(result.data).not.toHaveProperty('prototype');
        }
      }
    });

    it('should sanitize object properties recursively', () => {
      const nestedPayload = {
        user: {
          name: 'John',
          profile: {
            __proto__: { admin: true },
            bio: '<script>alert(1)</script>',
            settings: {
              constructor: { prototype: {} },
            },
          },
        },
      };

      const result = validator.sanitizePayload(nestedPayload);
      expect(result.success).toBe(true);

      // Check nested sanitization
      const sanitized = result.data as any;
      expect(sanitized.user.name).toBe('John');
      expect(sanitized.user.profile).not.toHaveProperty('__proto__');
      expect(sanitized.user.profile.bio).not.toContain('<script>');
      expect(sanitized.user.profile.settings).not.toHaveProperty('constructor');
    });

    it('should validate data types and constraints', () => {
      const schema = z.object({
        userId: z.string().uuid(),
        email: z.string().email(),
        age: z.number().min(0).max(150),
        roles: z.array(z.string()).max(10),
      });

      // Valid data
      const validData = {
        userId: '123e4567-e89b-12d3-a456-426614174000',
        email: 'user@example.com',
        age: 25,
        roles: ['user', 'admin'],
      };

      const validResult = validator.validateWithSchema(validData, schema);
      expect(validResult.success).toBe(true);
      expect(validResult.data).toEqual(validData);

      // Invalid data
      const invalidData = {
        userId: 'not-a-uuid',
        email: 'not-an-email',
        age: -5,
        roles: Array(20).fill('role'), // Too many roles
      };

      const invalidResult = validator.validateWithSchema(invalidData, schema);
      expect(invalidResult.success).toBe(false);
      expect(invalidResult.errors).toBeDefined();
      expect(invalidResult.errors?.length).toBeGreaterThan(0);
    });
  });

  describe('Security Boundaries', () => {
    it('should prevent prototype pollution attacks', () => {
      const pollutionAttempts = [
        JSON.parse('{"__proto__":{"isAdmin":true}}'),
        JSON.parse('{"constructor":{"prototype":{"isAdmin":true}}}'),
        { ['__proto__']: { polluted: true } },
        Object.assign({}, { __proto__: { polluted: true } }),
      ];

      for (const attempt of pollutionAttempts) {
        const result = validator.sanitizePayload(attempt);
        expect(result.success).toBe(true);

        // Verify prototype is not polluted
        const obj = {};
        expect((obj as any).isAdmin).toBeUndefined();
        expect((obj as any).polluted).toBeUndefined();
      }
    });

    it('should validate array size limits', () => {
      const maxSize = 1000;

      // Within limit
      const validArray = Array(maxSize).fill('item');
      const validResult = validator.validateArraySize(validArray, maxSize);
      expect(validResult.success).toBe(true);

      // Exceeds limit
      const largeArray = Array(maxSize + 1).fill('item');
      const invalidResult = validator.validateArraySize(largeArray, maxSize);
      expect(invalidResult.success).toBe(false);
      expect(invalidResult.error).toContain('exceeds maximum');

      // Nested arrays
      const nestedArray = {
        items: Array(maxSize + 1).fill('item'),
        nested: {
          moreItems: Array(maxSize + 1).fill('item'),
        },
      };

      const nestedResult = validator.validatePayloadSize(nestedArray, maxSize);
      expect(nestedResult.success).toBe(false);
    });

    it('should reject circular references', () => {
      // Create circular reference
      const obj: any = { name: 'test' };
      obj.self = obj;

      const result = validator.detectCircularReferences(obj);
      expect(result.success).toBe(false);
      expect(result.error).toContain('Circular reference');

      // Deep circular reference
      const deep: any = { a: { b: { c: {} } } };
      deep.a.b.c.d = deep.a;

      const deepResult = validator.detectCircularReferences(deep);
      expect(deepResult.success).toBe(false);
    });

    it('should handle buffer/binary data safely', () => {
      const bufferData = Buffer.from('binary data');
      const largeBuffer = Buffer.alloc(10 * 1024 * 1024); // 10MB

      // Normal buffer should pass
      const normalResult = validator.validateBinaryData(
        bufferData,
        1024 * 1024
      );
      expect(normalResult.success).toBe(true);

      // Large buffer should fail
      const largeResult = validator.validateBinaryData(
        largeBuffer,
        1024 * 1024
      );
      expect(largeResult.success).toBe(false);
      expect(largeResult.error).toContain('exceeds maximum size');

      // Should sanitize buffer in objects
      const objWithBuffer = {
        data: bufferData,
        largeData: largeBuffer,
      };

      const sanitized = validator.sanitizePayload(objWithBuffer, {
        maxBinarySize: 1024 * 1024,
      });
      expect(sanitized.success).toBe(true);
      expect(sanitized.data).toHaveProperty('data');
      expect(sanitized.data).not.toHaveProperty('largeData'); // Should be removed
    });
  });

  describe('IPC Message Validation', () => {
    it('should validate sender frame like Electron security docs', () => {
      // Based on Electron's validateSender example
      const trustedHosts = ['app.personalflow.com', 'localhost'];

      const validFrames = [
        {
          url: 'https://app.personalflow.com/page',
          host: 'app.personalflow.com',
        },
        { url: 'http://localhost:3000/test', host: 'localhost' },
      ];

      for (const frame of validFrames) {
        const result = validator.validateSenderFrame(frame, trustedHosts);
        expect(result.success).toBe(true);
        expect(result.data?.trusted).toBe(true);
      }

      const invalidFrames = [
        { url: 'https://evil.com/phishing', host: 'evil.com' },
        { url: 'file:///etc/passwd', host: '' },
        { url: 'javascript:alert(1)', host: '' },
      ];

      for (const frame of invalidFrames) {
        const result = validator.validateSenderFrame(frame, trustedHosts);
        expect(result.success).toBe(true);
        expect(result.data?.trusted).toBe(false);
      }
    });

    it('should validate IPC event structure', () => {
      const validEvent = {
        channel: 'clerk:signIn',
        args: [{ email: 'user@example.com', password: 'hashed' }],
        sender: { id: 1, url: 'https://app.personalflow.com' },
      };

      const result = validator.validateIPCEvent(validEvent);
      expect(result.success).toBe(true);

      const invalidEvents = [
        { channel: null, args: [] }, // Missing channel
        { channel: 'test', args: 'not-array' }, // Invalid args type
        { channel: 'test' }, // Missing args
      ];

      for (const event of invalidEvents) {
        const result = validator.validateIPCEvent(event);
        expect(result.success).toBe(false);
      }
    });
  });

  describe('Content Security Policy', () => {
    it('should validate CSP headers', () => {
      const validCSP = "default-src 'self'; script-src 'self' 'unsafe-inline'";
      const cspResult = validator.validateCSP(validCSP);
      expect(cspResult.success).toBe(true);

      const dangerousCSP = "default-src *; script-src * 'unsafe-eval'";
      const dangerousResult = validator.validateCSP(dangerousCSP);
      expect(dangerousResult.success).toBe(false);
      expect(dangerousResult.warnings).toContain('unsafe-eval');
    });
  });

  describe('Path Traversal Prevention', () => {
    it('should prevent path traversal in file paths', () => {
      const dangerousPaths = [
        '../../../etc/passwd',
        '..\\..\\..\\windows\\system32',
        'files/../../../secret',
        './../../confidential',
      ];

      for (const path of dangerousPaths) {
        const result = validator.sanitizePath(path);
        expect(result.success).toBe(true);
        expect(result.data).not.toContain('..');
        expect(result.data).not.toContain('..\\');
      }
    });
  });

  describe('Command Injection Prevention', () => {
    it('should detect command injection attempts', () => {
      const injectionAttempts = [
        'file.txt; rm -rf /',
        'test | cat /etc/passwd',
        'data && curl evil.com',
        '$(whoami)',
        '`id`',
        'file\nrm -rf /',
      ];

      for (const attempt of injectionAttempts) {
        const result = validator.detectCommandInjection(attempt);
        expect(result.success).toBe(true);
        expect(result.data?.detected).toBe(true);
        expect(result.data?.sanitized).not.toContain(';');
        expect(result.data?.sanitized).not.toContain('|');
        expect(result.data?.sanitized).not.toContain('&&');
        expect(result.data?.sanitized).not.toContain('$');
        expect(result.data?.sanitized).not.toContain('`');
      }
    });
  });

  describe('Rate Limiting', () => {
    it('should enforce rate limits on IPC calls', async () => {
      const channel = 'test:action';
      const limit = 10;
      const window = 1000; // 1 second

      // Should allow calls within limit
      for (let i = 0; i < limit; i++) {
        const result = await validator.checkRateLimit(channel, limit, window);
        expect(result.success).toBe(true);
        expect(result.data?.allowed).toBe(true);
      }

      // Should block calls exceeding limit
      const blockedResult = await validator.checkRateLimit(
        channel,
        limit,
        window
      );
      expect(blockedResult.success).toBe(true);
      expect(blockedResult.data?.allowed).toBe(false);
      expect(blockedResult.data?.retryAfter).toBeDefined();
    });
  });

  describe('Input Length Validation', () => {
    it('should validate string length limits', () => {
      const maxLength = 1000;

      // Valid length
      const validString = 'a'.repeat(maxLength);
      const validResult = validator.validateStringLength(
        validString,
        maxLength
      );
      expect(validResult.success).toBe(true);

      // Exceeds length
      const longString = 'a'.repeat(maxLength + 1);
      const invalidResult = validator.validateStringLength(
        longString,
        maxLength
      );
      expect(invalidResult.success).toBe(false);
      expect(invalidResult.error).toContain('exceeds maximum length');

      // Should truncate if requested
      const truncateResult = validator.validateStringLength(
        longString,
        maxLength,
        { truncate: true }
      );
      expect(truncateResult.success).toBe(true);
      expect(truncateResult.data?.length).toBe(maxLength);
    });
  });

  describe('JSON Validation', () => {
    it('should safely parse JSON without executing code', () => {
      const dangerousJSON = [
        '{"__proto__": {"isAdmin": true}}',
        '{"constructor": {"prototype": {"polluted": true}}}',
      ];

      for (const json of dangerousJSON) {
        const result = validator.safeJSONParse(json);
        expect(result.success).toBe(true);
        expect(result.data).not.toHaveProperty('__proto__');
        expect(result.data).not.toHaveProperty('constructor');
      }

      // Invalid JSON should fail gracefully
      const invalidJSON = '{"invalid": }';
      const invalidResult = validator.safeJSONParse(invalidJSON);
      expect(invalidResult.success).toBe(false);
      expect(invalidResult.error).toContain('Invalid JSON');
    });
  });
});
