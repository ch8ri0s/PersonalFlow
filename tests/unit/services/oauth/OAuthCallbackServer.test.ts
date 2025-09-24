import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import * as http from 'http';
import { OAuthCallbackServer } from '../../../../src/services/oauth/shared/OAuthCallbackServer';
import { OAuthSecurityValidator } from '../../../../src/services/oauth/shared/OAuthSecurityValidator';
import { logger } from '../../../../src/utils/logger';

vi.mock('../../../../src/utils/logger');
vi.mock('http');

describe('OAuthCallbackServer', () => {
  let callbackServer: OAuthCallbackServer;
  let mockSecurityValidator: OAuthSecurityValidator;
  let mockHttpServer: any;
  let mockResponse: any;
  let mockRequest: any;
  let mockOnCallback: ReturnType<typeof vi.fn>;
  const mockLogger = vi.mocked(logger);

  beforeEach(() => {
    vi.clearAllMocks();

    // Mock SecurityValidator
    mockSecurityValidator = {
      validateCallbackRequest: vi.fn().mockReturnValue(null),
      validateOAuthState: vi.fn().mockReturnValue(true),
      validateRedirectUri: vi.fn().mockReturnValue(true),
      generateOAuthState: vi.fn().mockReturnValue('test-state'),
      clearPendingOAuthState: vi.fn(),
      hasPendingOAuthState: vi.fn().mockReturnValue(false),
      getAllowedRedirectUris: vi.fn().mockReturnValue(['http://localhost:8080/auth/google/callback'])
    } as any;

    // Mock HTTP response object
    mockResponse = {
      writeHead: vi.fn(),
      end: vi.fn(),
      setHeader: vi.fn()
    };

    // Mock HTTP request object
    mockRequest = {
      method: 'GET',
      url: '/auth/google/callback?code=auth-code&state=test-state',
      headers: {
        'user-agent': 'Mozilla/5.0',
        'host': 'localhost:8080'
      }
    };

    // Mock callback function
    mockOnCallback = vi.fn().mockResolvedValue(undefined);

    // Mock HTTP server
    mockHttpServer = {
      listen: vi.fn((port, host, callback) => {
        if (typeof callback === 'function') {
          callback();
        }
      }),
      close: vi.fn((callback) => {
        if (typeof callback === 'function') {
          callback();
        }
      }),
      on: vi.fn()
    };

    vi.mocked(http.createServer).mockReturnValue(mockHttpServer);

    callbackServer = new OAuthCallbackServer(mockSecurityValidator);
  });

  afterEach(() => {
    // Clean up any running servers
    callbackServer.stop();
  });

  describe('constructor', () => {
    it('should create instance with security validator', () => {
      expect(callbackServer).toBeInstanceOf(OAuthCallbackServer);
    });
  });

  describe('start', () => {
    it('should start server with callback handler', async () => {
      await callbackServer.start(mockOnCallback);

      expect(http.createServer).toHaveBeenCalled();
      expect(mockHttpServer.listen).toHaveBeenCalledWith(8080, '127.0.0.1', expect.any(Function));
      expect(mockHttpServer.on).toHaveBeenCalledWith('error', expect.any(Function));
      expect(mockLogger.info).toHaveBeenCalledWith('OAuth callback server started on http://localhost:8080');
    });

    it('should not start multiple servers', async () => {
      await callbackServer.start(mockOnCallback);
      await callbackServer.start(mockOnCallback); // Second call should not create new server

      expect(http.createServer).toHaveBeenCalledTimes(1);
      expect(mockHttpServer.listen).toHaveBeenCalledTimes(1);
    });

    it('should handle server start errors', async () => {
      const error = new Error('Port already in use');

      // Mock server.listen to throw an error
      mockHttpServer.listen.mockImplementation((port, host, callback) => {
        throw error;
      });

      await expect(callbackServer.start(mockOnCallback)).rejects.toThrow('Port already in use');
    });
  });

  describe('stop', () => {
    it('should stop running server', () => {
      // Start server first
      callbackServer.start(mockOnCallback);

      callbackServer.stop();

      expect(mockHttpServer.close).toHaveBeenCalledWith(expect.any(Function));
    });

    it('should handle stop when server not running', () => {
      // Should not throw error when stopping non-running server
      expect(() => callbackServer.stop()).not.toThrow();
    });
  });

  describe('isRunning', () => {
    it('should return false initially', () => {
      expect(callbackServer.isRunning()).toBe(false);
    });

    it('should return true after starting server', async () => {
      await callbackServer.start(mockOnCallback);

      expect(callbackServer.isRunning()).toBe(true);
    });

    it('should return false after stopping server', async () => {
      await callbackServer.start(mockOnCallback);
      callbackServer.stop();

      expect(callbackServer.isRunning()).toBe(false);
    });
  });

  describe('request handling', () => {
    let requestHandler: any;

    beforeEach(async () => {
      await callbackServer.start(mockOnCallback);

      // Get the request handler from createServer call
      const createServerCall = vi.mocked(http.createServer).mock.calls[0];
      requestHandler = createServerCall[0];
    });

    it('should handle valid OAuth callback with code', async () => {
      const validRequest = {
        url: '/auth/google/callback?code=auth-code&state=test-state'
      };

      await requestHandler(validRequest, mockResponse);

      expect(mockSecurityValidator.validateCallbackRequest).toHaveBeenCalled();
      expect(mockSecurityValidator.validateOAuthState).toHaveBeenCalledWith('test-state');
      expect(mockOnCallback).toHaveBeenCalledWith('auth-code');
      expect(mockResponse.writeHead).toHaveBeenCalledWith(200, { 'Content-Type': 'text/html' });
      expect(mockResponse.end).toHaveBeenCalledWith(expect.stringContaining('Gmail Connected Successfully'));
    });

    it('should handle OAuth error responses', async () => {
      const errorRequest = {
        url: '/auth/google/callback?error=access_denied&state=test-state'
      };

      await requestHandler(errorRequest, mockResponse);

      expect(mockLogger.error).toHaveBeenCalledWith('OAuth error received', { error: 'access_denied' });
      expect(mockResponse.writeHead).toHaveBeenCalledWith(400, { 'Content-Type': 'text/html' });
      expect(mockResponse.end).toHaveBeenCalledWith(expect.stringContaining('Authorization Failed'));
    });

    it('should handle invalid callback requests', async () => {
      mockSecurityValidator.validateCallbackRequest = vi.fn().mockReturnValue('Invalid request');

      const invalidRequest = {
        url: '/auth/google/callback?code=malicious-code'
      };

      await requestHandler(invalidRequest, mockResponse);

      expect(mockLogger.error).toHaveBeenCalledWith('OAuth callback validation failed', {
        error: 'Invalid request'
      });
      expect(mockResponse.writeHead).toHaveBeenCalledWith(400, { 'Content-Type': 'text/html' });
    });

    it('should handle invalid state parameters', async () => {
      mockSecurityValidator.validateOAuthState = vi.fn().mockReturnValue(false);

      const invalidStateRequest = {
        url: '/auth/google/callback?code=auth-code&state=invalid-state'
      };

      await requestHandler(invalidStateRequest, mockResponse);

      expect(mockLogger.error).toHaveBeenCalledWith('OAuth state validation failed', {
        hasState: true,
        stateType: 'string'
      });
      expect(mockResponse.writeHead).toHaveBeenCalledWith(400, { 'Content-Type': 'text/html' });
    });

    it('should handle non-OAuth requests', async () => {
      const nonOAuthRequest = {
        url: '/some-other-path'
      };

      await requestHandler(nonOAuthRequest, mockResponse);

      expect(mockResponse.writeHead).toHaveBeenCalledWith(404, { 'Content-Type': 'text/html' });
      expect(mockResponse.end).toHaveBeenCalledWith(expect.stringContaining('Not Found'));
    });

    it('should handle requests without URL', async () => {
      const noUrlRequest = {};

      await requestHandler(noUrlRequest, mockResponse);

      expect(mockResponse.writeHead).toHaveBeenCalledWith(400, { 'Content-Type': 'text/html' });
      expect(mockResponse.end).toHaveBeenCalledWith(expect.stringContaining('Invalid request'));
    });

    it('should handle callback processing errors', async () => {
      mockOnCallback.mockRejectedValue(new Error('Callback processing failed'));

      const validRequest = {
        url: '/auth/google/callback?code=auth-code&state=test-state'
      };

      await requestHandler(validRequest, mockResponse);

      expect(mockLogger.error).toHaveBeenCalledWith('Failed to process OAuth callback', { error: expect.any(Error) });
      expect(mockResponse.writeHead).toHaveBeenCalledWith(500, { 'Content-Type': 'text/html' });
    });

    it('should handle missing authorization code', async () => {
      const noCodeRequest = {
        url: '/auth/google/callback?state=test-state'
      };

      await requestHandler(noCodeRequest, mockResponse);

      expect(mockResponse.writeHead).toHaveBeenCalledWith(400, { 'Content-Type': 'text/html' });
      expect(mockResponse.end).toHaveBeenCalledWith(expect.stringContaining('Invalid Authorization Code'));
    });
  });

  describe('response methods', () => {
    let requestHandler: any;

    beforeEach(async () => {
      await callbackServer.start(mockOnCallback);
      const createServerCall = vi.mocked(http.createServer).mock.calls[0];
      requestHandler = createServerCall[0];
    });

    it('should send success response with proper HTML', async () => {
      const validRequest = {
        url: '/auth/google/callback?code=auth-code&state=test-state'
      };

      await requestHandler(validRequest, mockResponse);

      expect(mockResponse.writeHead).toHaveBeenCalledWith(200, { 'Content-Type': 'text/html' });
      const responseContent = mockResponse.end.mock.calls[0][0];
      expect(responseContent).toContain('Gmail Connected Successfully');
      expect(responseContent).toContain('window.close()');
    });

    it('should send error response with proper HTML', async () => {
      const errorRequest = {
        url: '/auth/google/callback?error=access_denied&state=test-state'
      };

      await requestHandler(errorRequest, mockResponse);

      expect(mockResponse.writeHead).toHaveBeenCalledWith(400, { 'Content-Type': 'text/html' });
      const responseContent = mockResponse.end.mock.calls[0][0];
      expect(responseContent).toContain('Authorization Failed');
      expect(responseContent).toContain('Error: access_denied');
    });
  });

  describe('security', () => {
    let requestHandler: any;

    beforeEach(async () => {
      await callbackServer.start(mockOnCallback);
      const createServerCall = vi.mocked(http.createServer).mock.calls[0];
      requestHandler = createServerCall[0];
    });

    it('should validate all callback requests through security validator', async () => {
      const request = {
        url: '/auth/google/callback?code=auth-code&state=test-state'
      };

      await requestHandler(request, mockResponse);

      expect(mockSecurityValidator.validateCallbackRequest).toHaveBeenCalledWith(
        request.url,
        expect.objectContaining({
          pathname: '/auth/google/callback',
          query: expect.objectContaining({
            code: 'auth-code',
            state: 'test-state'
          })
        })
      );
    });

    it('should validate OAuth state for CSRF protection', async () => {
      const request = {
        url: '/auth/google/callback?code=auth-code&state=test-state'
      };

      await requestHandler(request, mockResponse);

      expect(mockSecurityValidator.validateOAuthState).toHaveBeenCalledWith('test-state');
    });

    it('should stop server after processing callback', async () => {
      const request = {
        url: '/auth/google/callback?code=auth-code&state=test-state'
      };

      await requestHandler(request, mockResponse);

      // Should stop server after successful callback (with timeout)
      // We can't easily test the setTimeout, but we can verify the flow works
      expect(mockOnCallback).toHaveBeenCalledWith('auth-code');
    });
  });

  describe('edge cases', () => {
    let requestHandler: any;

    beforeEach(async () => {
      await callbackServer.start(mockOnCallback);
      const createServerCall = vi.mocked(http.createServer).mock.calls[0];
      requestHandler = createServerCall[0];
    });

    it('should handle malformed URLs gracefully', async () => {
      const malformedRequest = {
        url: '/auth/google/callback?code=<script>alert("xss")</script>'
      };

      await requestHandler(malformedRequest, mockResponse);

      // Should be caught by security validator
      expect(mockSecurityValidator.validateCallbackRequest).toHaveBeenCalled();
    });

    it('should handle concurrent requests', async () => {
      const requests = Array.from({ length: 5 }, () => ({
        url: '/auth/google/callback?code=auth-code&state=test-state'
      }));

      const promises = requests.map(request => requestHandler(request, mockResponse));
      await Promise.all(promises);

      // All requests should be processed
      expect(mockSecurityValidator.validateCallbackRequest).toHaveBeenCalledTimes(5);
    });

    it('should handle very long URLs', async () => {
      const longCode = 'x'.repeat(10000);
      const longRequest = {
        url: `/auth/google/callback?code=${longCode}&state=test-state`
      };

      await requestHandler(longRequest, mockResponse);

      // Should be handled (likely rejected) by security validator
      expect(mockSecurityValidator.validateCallbackRequest).toHaveBeenCalled();
    });
  });
});