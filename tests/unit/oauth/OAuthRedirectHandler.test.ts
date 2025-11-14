/**
 * Tests for OAuthRedirectHandler (RFC 8252 Compliant)
 *
 * Covers:
 * - Custom URI scheme registration and handling
 * - Loopback HTTP server lifecycle
 * - Callback registration and cleanup
 * - Error scenarios and edge cases
 * - Platform-specific behavior
 * - Security validations
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { OAuthRedirectHandler } from '../../../src/electron/oauth/OAuthRedirectHandler';
import { app } from 'electron';
import * as http from 'http';

// Mock Electron modules
vi.mock('electron', () => ({
  app: {
    on: vi.fn(),
    setAsDefaultProtocolClient: vi.fn(),
    requestSingleInstanceLock: vi.fn().mockReturnValue(true),
    quit: vi.fn(),
  },
  protocol: {
    registerSchemesAsPrivileged: vi.fn(),
  },
}));

describe('OAuthRedirectHandler', () => {
  let handler: OAuthRedirectHandler;

  beforeEach(() => {
    vi.clearAllMocks();
    // Get singleton instance
    handler = OAuthRedirectHandler.getInstance();
  });

  afterEach(() => {
    // Cleanup
    handler.cleanup();
  });

  describe('Singleton Pattern', () => {
    it('should return the same instance on multiple calls', () => {
      const instance1 = OAuthRedirectHandler.getInstance();
      const instance2 = OAuthRedirectHandler.getInstance();

      expect(instance1).toBe(instance2);
    });

    it('should maintain state across getInstance calls', async () => {
      const instance1 = OAuthRedirectHandler.getInstance();
      const uri = await instance1.startLoopbackServer({ port: 0 });

      const instance2 = OAuthRedirectHandler.getInstance();
      const currentUri = instance2.getCurrentLoopbackRedirectUri();

      expect(currentUri).toBe(uri);
      instance1.stopLoopbackServer();
    });
  });

  describe('Custom URI Scheme', () => {
    it('should return correct custom URI scheme', () => {
      const uri = handler.getCustomSchemeRedirectUri();

      expect(uri).toBe('com.personalflow.app://oauth/callback');
    });

    it('should register custom URI scheme on initialization', () => {
      expect(app.setAsDefaultProtocolClient).toHaveBeenCalledWith(
        'com.personalflow.app',
        expect.any(String),
        expect.any(Array)
      );
    });

    it('should handle custom scheme callback with valid data', async () => {
      const mockCallback = vi.fn();
      const state = 'test-state-123';

      handler.registerCallback(state, mockCallback);

      // Simulate custom scheme callback
      const url = `com.personalflow.app://oauth/callback?code=test-code&state=${state}`;
      // Access private method for testing
      (handler as any).handleCustomSchemeCallback(url);

      await new Promise(resolve => setTimeout(resolve, 10));

      expect(mockCallback).toHaveBeenCalledWith({
        code: 'test-code',
        state,
        error: null,
        error_description: undefined,
      });
    });

    it('should handle custom scheme callback with error', async () => {
      const mockCallback = vi.fn();
      const state = 'test-state-456';

      handler.registerCallback(state, mockCallback);

      const url = `com.personalflow.app://oauth/callback?error=access_denied&error_description=User%20denied&state=${state}`;
      (handler as any).handleCustomSchemeCallback(url);

      await new Promise(resolve => setTimeout(resolve, 10));

      expect(mockCallback).toHaveBeenCalledWith({
        code: '',
        state,
        error: 'access_denied',
        error_description: 'User denied',
      });
    });

    it('should reject callback with missing state parameter', async () => {
      const mockCallback = vi.fn();

      const url = 'com.personalflow.app://oauth/callback?code=test-code';
      (handler as any).handleCustomSchemeCallback(url);

      await new Promise(resolve => setTimeout(resolve, 10));

      expect(mockCallback).not.toHaveBeenCalled();
    });

    it('should reject callback with unregistered state', async () => {
      const mockCallback = vi.fn();
      handler.registerCallback('registered-state', mockCallback);

      const url = 'com.personalflow.app://oauth/callback?code=test&state=unregistered-state';
      (handler as any).handleCustomSchemeCallback(url);

      await new Promise(resolve => setTimeout(resolve, 10));

      expect(mockCallback).not.toHaveBeenCalled();
    });

    it('should handle malformed custom URI gracefully', async () => {
      const mockCallback = vi.fn();

      const url = 'com.personalflow.app://oauth/callback?invalid-format';
      expect(() => {
        (handler as any).handleCustomSchemeCallback(url);
      }).not.toThrow();
    });
  });

  describe('Loopback HTTP Server', () => {
    it('should start loopback server with dynamic port', async () => {
      const uri = await handler.startLoopbackServer({ port: 0 });

      expect(uri).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/callback$/);

      const port = parseInt(uri.match(/:(\d+)/)?.[1] || '0');
      expect(port).toBeGreaterThan(0);

      handler.stopLoopbackServer();
    });

    it('should start loopback server with specific port', async () => {
      const uri = await handler.startLoopbackServer({ port: 8888, host: '127.0.0.1' });

      expect(uri).toBe('http://127.0.0.1:8888/callback');

      handler.stopLoopbackServer();
    });

    it('should use 127.0.0.1 as default host (not localhost)', async () => {
      const uri = await handler.startLoopbackServer({ port: 0 });

      expect(uri).toContain('127.0.0.1');
      expect(uri).not.toContain('localhost');

      handler.stopLoopbackServer();
    });

    it('should support IPv6 loopback interface', async () => {
      const uri = await handler.startLoopbackServer({ port: 0, host: '[::1]' });

      expect(uri).toContain('[::1]');

      handler.stopLoopbackServer();
    });

    it('should throw error if server already running', async () => {
      await handler.startLoopbackServer({ port: 0 });

      await expect(
        handler.startLoopbackServer({ port: 0 })
      ).rejects.toThrow('Loopback server already running');

      handler.stopLoopbackServer();
    });

    it('should return current loopback redirect URI if server running', async () => {
      const uri = await handler.startLoopbackServer({ port: 0 });
      const currentUri = handler.getCurrentLoopbackRedirectUri();

      expect(currentUri).toBe(uri);

      handler.stopLoopbackServer();
    });

    it('should return null if loopback server not running', () => {
      const uri = handler.getCurrentLoopbackRedirectUri();

      expect(uri).toBeNull();
    });

    it('should stop loopback server cleanly', async () => {
      await handler.startLoopbackServer({ port: 0 });

      handler.stopLoopbackServer();

      const uri = handler.getCurrentLoopbackRedirectUri();
      expect(uri).toBeNull();
    });

    it('should handle multiple stop calls gracefully', async () => {
      await handler.startLoopbackServer({ port: 0 });

      handler.stopLoopbackServer();
      handler.stopLoopbackServer();
      handler.stopLoopbackServer();

      expect(handler.getCurrentLoopbackRedirectUri()).toBeNull();
    });

    it('should auto-shutdown server after timeout', async () => {
      await handler.startLoopbackServer({
        port: 0,
        timeout: 100 // 100ms timeout
      });

      await new Promise(resolve => setTimeout(resolve, 150));

      const uri = handler.getCurrentLoopbackRedirectUri();
      expect(uri).toBeNull();
    }, 200);
  });

  describe('Loopback HTTP Callback Handling', () => {
    it('should handle loopback callback with valid data', async () => {
      const mockCallback = vi.fn();
      const state = 'loopback-state-123';

      handler.registerCallback(state, mockCallback);
      await handler.startLoopbackServer({ port: 0 });

      const uri = handler.getCurrentLoopbackRedirectUri()!;
      const port = parseInt(uri.match(/:(\d+)/)?.[1] || '0');

      // Make HTTP request to loopback server
      const response = await fetch(`http://127.0.0.1:${port}/callback?code=test-code&state=${state}`);

      expect(response.status).toBe(200);

      await new Promise(resolve => setTimeout(resolve, 50));

      expect(mockCallback).toHaveBeenCalledWith({
        code: 'test-code',
        state,
        error: null,
        error_description: undefined,
      });
    });

    it('should handle loopback callback with error', async () => {
      const mockCallback = vi.fn();
      const state = 'loopback-state-456';

      handler.registerCallback(state, mockCallback);
      await handler.startLoopbackServer({ port: 0 });

      const uri = handler.getCurrentLoopbackRedirectUri()!;
      const port = parseInt(uri.match(/:(\d+)/)?.[1] || '0');

      const response = await fetch(`http://127.0.0.1:${port}/callback?error=server_error&error_description=Internal%20error&state=${state}`);

      expect(response.status).toBe(200);

      await new Promise(resolve => setTimeout(resolve, 50));

      expect(mockCallback).toHaveBeenCalledWith({
        code: '',
        state,
        error: 'server_error',
        error_description: 'Internal error',
      });
    });

    it('should return 404 for non-callback paths', async () => {
      await handler.startLoopbackServer({ port: 0 });

      const uri = handler.getCurrentLoopbackRedirectUri()!;
      const port = parseInt(uri.match(/:(\d+)/)?.[1] || '0');

      const response = await fetch(`http://127.0.0.1:${port}/invalid-path`);

      expect(response.status).toBe(404);

      handler.stopLoopbackServer();
    });

    it('should return 400 for missing state parameter', async () => {
      await handler.startLoopbackServer({ port: 0 });

      const uri = handler.getCurrentLoopbackRedirectUri()!;
      const port = parseInt(uri.match(/:(\d+)/)?.[1] || '0');

      const response = await fetch(`http://127.0.0.1:${port}/callback?code=test`);

      expect(response.status).toBe(400);
      const text = await response.text();
      expect(text).toContain('Missing state parameter');

      handler.stopLoopbackServer();
    });

    it('should return 400 for invalid/unregistered state', async () => {
      await handler.startLoopbackServer({ port: 0 });

      const uri = handler.getCurrentLoopbackRedirectUri()!;
      const port = parseInt(uri.match(/:(\d+)/)?.[1] || '0');

      const response = await fetch(`http://127.0.0.1:${port}/callback?code=test&state=invalid-state`);

      expect(response.status).toBe(400);
      const text = await response.text();
      expect(text).toContain('Invalid or expired OAuth state');

      handler.stopLoopbackServer();
    });

    it('should display success message in browser', async () => {
      const mockCallback = vi.fn();
      const state = 'success-state';

      handler.registerCallback(state, mockCallback);
      await handler.startLoopbackServer({ port: 0 });

      const uri = handler.getCurrentLoopbackRedirectUri()!;
      const port = parseInt(uri.match(/:(\d+)/)?.[1] || '0');

      const response = await fetch(`http://127.0.0.1:${port}/callback?code=test&state=${state}`);
      const html = await response.text();

      expect(html).toContain('Authorization Successful');
      expect(html).toContain('You can close this window');
    });

    it('should auto-close server after successful callback', async () => {
      const mockCallback = vi.fn();
      const state = 'autoclose-state';

      handler.registerCallback(state, mockCallback);
      await handler.startLoopbackServer({ port: 0 });

      const uri = handler.getCurrentLoopbackRedirectUri()!;
      const port = parseInt(uri.match(/:(\d+)/)?.[1] || '0');

      await fetch(`http://127.0.0.1:${port}/callback?code=test&state=${state}`);

      // Wait for auto-close (1 second delay)
      await new Promise(resolve => setTimeout(resolve, 1100));

      expect(handler.getCurrentLoopbackRedirectUri()).toBeNull();
    }, 1500);
  });

  describe('Callback Registration and Management', () => {
    it('should register callback handler', () => {
      const mockCallback = vi.fn();
      const state = 'reg-state-1';

      handler.registerCallback(state, mockCallback);

      // Verify registration by triggering callback
      const url = `com.personalflow.app://oauth/callback?code=test&state=${state}`;
      (handler as any).handleCustomSchemeCallback(url);

      expect(mockCallback).toHaveBeenCalled();
    });

    it('should unregister callback handler', async () => {
      const mockCallback = vi.fn();
      const state = 'unreg-state';

      handler.registerCallback(state, mockCallback);
      handler.unregisterCallback(state);

      const url = `com.personalflow.app://oauth/callback?code=test&state=${state}`;
      (handler as any).handleCustomSchemeCallback(url);

      await new Promise(resolve => setTimeout(resolve, 10));

      expect(mockCallback).not.toHaveBeenCalled();
    });

    it('should auto-unregister callback after successful invocation', async () => {
      const mockCallback = vi.fn();
      const state = 'auto-unreg-state';

      handler.registerCallback(state, mockCallback);

      const url = `com.personalflow.app://oauth/callback?code=test&state=${state}`;
      (handler as any).handleCustomSchemeCallback(url);

      await new Promise(resolve => setTimeout(resolve, 50));

      expect(mockCallback).toHaveBeenCalledTimes(1);

      // Try again - should not be called
      (handler as any).handleCustomSchemeCallback(url);

      await new Promise(resolve => setTimeout(resolve, 50));

      expect(mockCallback).toHaveBeenCalledTimes(1);
    });

    it('should support multiple concurrent callbacks', async () => {
      const callback1 = vi.fn();
      const callback2 = vi.fn();
      const state1 = 'concurrent-1';
      const state2 = 'concurrent-2';

      handler.registerCallback(state1, callback1);
      handler.registerCallback(state2, callback2);

      const url1 = `com.personalflow.app://oauth/callback?code=code1&state=${state1}`;
      const url2 = `com.personalflow.app://oauth/callback?code=code2&state=${state2}`;

      (handler as any).handleCustomSchemeCallback(url1);
      (handler as any).handleCustomSchemeCallback(url2);

      await new Promise(resolve => setTimeout(resolve, 50));

      expect(callback1).toHaveBeenCalledWith(expect.objectContaining({ code: 'code1', state: state1 }));
      expect(callback2).toHaveBeenCalledWith(expect.objectContaining({ code: 'code2', state: state2 }));
    });

    it('should handle callback errors gracefully', async () => {
      const mockCallback = vi.fn().mockRejectedValue(new Error('Callback error'));
      const state = 'error-callback';

      handler.registerCallback(state, mockCallback);

      const url = `com.personalflow.app://oauth/callback?code=test&state=${state}`;

      expect(() => {
        (handler as any).handleCustomSchemeCallback(url);
      }).not.toThrow();
    });
  });

  describe('Cleanup and Resource Management', () => {
    it('should cleanup all resources', async () => {
      const mockCallback1 = vi.fn();
      const mockCallback2 = vi.fn();

      handler.registerCallback('state1', mockCallback1);
      handler.registerCallback('state2', mockCallback2);
      await handler.startLoopbackServer({ port: 0 });

      handler.cleanup();

      expect(handler.getCurrentLoopbackRedirectUri()).toBeNull();

      // Callbacks should be cleared
      const url = 'com.personalflow.app://oauth/callback?code=test&state=state1';
      (handler as any).handleCustomSchemeCallback(url);

      await new Promise(resolve => setTimeout(resolve, 10));

      expect(mockCallback1).not.toHaveBeenCalled();
    });

    it('should be safe to call cleanup multiple times', () => {
      expect(() => {
        handler.cleanup();
        handler.cleanup();
        handler.cleanup();
      }).not.toThrow();
    });
  });

  describe('Edge Cases and Security', () => {
    it('should handle URL with special characters in parameters', async () => {
      const mockCallback = vi.fn();
      const state = 'special-chars-state';

      handler.registerCallback(state, mockCallback);

      const url = `com.personalflow.app://oauth/callback?code=test%20code&state=${state}&extra=value%26more`;
      (handler as any).handleCustomSchemeCallback(url);

      await new Promise(resolve => setTimeout(resolve, 10));

      expect(mockCallback).toHaveBeenCalledWith(expect.objectContaining({
        code: 'test code',
        state,
      }));
    });

    it('should handle empty code parameter', async () => {
      const mockCallback = vi.fn();
      const state = 'empty-code';

      handler.registerCallback(state, mockCallback);

      const url = `com.personalflow.app://oauth/callback?code=&state=${state}`;
      (handler as any).handleCustomSchemeCallback(url);

      await new Promise(resolve => setTimeout(resolve, 10));

      expect(mockCallback).toHaveBeenCalledWith(expect.objectContaining({
        code: '',
        state,
      }));
    });

    it('should handle very long state parameter', async () => {
      const mockCallback = vi.fn();
      const state = 'a'.repeat(500);

      handler.registerCallback(state, mockCallback);

      const url = `com.personalflow.app://oauth/callback?code=test&state=${state}`;
      (handler as any).handleCustomSchemeCallback(url);

      await new Promise(resolve => setTimeout(resolve, 10));

      expect(mockCallback).toHaveBeenCalledWith(expect.objectContaining({ state }));
    });

    it('should handle port allocation failure', async () => {
      // Try to use a privileged port
      await expect(
        handler.startLoopbackServer({ port: 80, host: '127.0.0.1' })
      ).rejects.toThrow();
    });

    it('should validate redirect URI format', () => {
      const uri = handler.getCustomSchemeRedirectUri();

      // Should be valid URI format
      expect(() => new URL(uri)).not.toThrow();

      const parsedUri = new URL(uri);
      expect(parsedUri.protocol).toBe('com.personalflow.app:');
      expect(parsedUri.pathname).toBe('//oauth/callback');
    });
  });
});
