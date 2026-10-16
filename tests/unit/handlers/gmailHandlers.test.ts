/**
 * Gmail IPC Handlers Tests - Factory Pattern
 * Tests for Knowledge Graph-based Gmail integration handlers
 */
import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import { IPCHandlerFactory } from '../../../src/electron/handlers/ipcHandlerFactory';
import { registerGmailHandlers } from '../../../src/plugins/gmail/handlers/gmailHandlers';
import type { GmailHandlerServices } from '../../../src/plugins/gmail/handlers/handler-services.types';
import { logger } from '../../../src/utils/logger';
import { getMainWindow } from '../../../src/electron/windowManager';
import {
  CONSENT_REQUIRED_CODE,
  CONSENT_UNAVAILABLE_CODE,
} from '../../../src/services/kg/privacy/consentInterlock';
import {
  makeMockFactory,
  expectRegisteredChannels,
} from './helpers/handlerTestKit';
import { GMAIL_OAUTH_FAILED_EVENT } from '../../../src/shared/ipcChannelAllowlist';

// Mock dependencies
vi.mock('../../../src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
    debug: vi.fn(),
  },
}));

vi.mock('../../../src/electron/oauthCallbackServer', () => ({
  startOAuthCallbackServer: vi.fn(),
  stopOAuthCallbackServer: vi.fn(),
}));

vi.mock('../../../src/electron/windowManager', () => ({
  getMainWindow: vi.fn(() => ({ id: 1, webContents: {} })),
}));

const {
  mockDismissSuggestion,
  mockFetchRecentEmails,
  mockFetchUpcomingEvents,
} = vi.hoisted(() => ({
  mockDismissSuggestion: vi
    .fn()
    .mockResolvedValue({ success: true, data: { dismissed: true } }),
  mockFetchRecentEmails: vi.fn(),
  mockFetchUpcomingEvents: vi.fn(),
}));

vi.mock('../../../src/plugins/gmail/services/gmailApiClient', () => ({
  fetchRecentEmails: mockFetchRecentEmails,
  fetchUpcomingEvents: mockFetchUpcomingEvents,
}));
vi.mock('../../../src/services/kg/workflows/SuggestionApprovalService', () => {
  const MockClass = vi.fn().mockImplementation(function (this: any) {
    this.dismissSuggestion = mockDismissSuggestion;
  });
  return { SuggestionApprovalService: MockClass };
});

describe('Gmail IPC Handlers - Factory Pattern', () => {
  let factory: IPCHandlerFactory;
  let mockServices: GmailHandlerServices;
  let registeredHandlers: Map<string, any>;

  beforeEach(() => {
    vi.clearAllMocks();

    ({ factory, registeredHandlers } = makeMockFactory());

    // Mock services with Knowledge Graph pattern
    mockServices = {
      gmailService: {
        startOAuthFlow: vi.fn(),
        handleCallback: vi.fn(),
        isAuthenticated: vi.fn(),
        refreshTokens: vi.fn(),
        forceReloadCredentials: vi.fn(),
        getValidAccessToken: vi.fn(),
      } as any,
      kgEntityService: {
        queryEntities: vi.fn(),
        createEntity: vi.fn(),
        updateEntity: vi.fn(),
        deleteEntity: vi.fn(),
      } as any,
      suggestionRepository: {
        findWithOptions: vi.fn().mockResolvedValue([]),
        create: vi.fn().mockResolvedValue({ id: 'suggestion-1' }),
        dismiss: vi.fn().mockResolvedValue(true),
      } as any,
      secureStorage: {
        setPassword: vi.fn().mockResolvedValue(undefined),
        getPassword: vi.fn().mockResolvedValue(null),
        deletePassword: vi.fn().mockResolvedValue(undefined),
      } as any,
      gmailScanService: null as any,
      kgRelationshipService: null as any,
      activityRegistryService: null,
      db: null,
      // Story 62.3 — the handler contract always has a gate. Focused refusal
      // cases below replace this allowing default.
      consentGate: vi.fn().mockResolvedValue(null),
    };
  });

  afterEach(() => {
    registeredHandlers.clear();
  });

  describe('Handler Registration', () => {
    it('registers its channels', () => {
      registerGmailHandlers(factory, mockServices);

      expectRegisteredChannels(factory, [
        'gmail:getStatus',
        'gmail:startOAuth',
        'gmail:completeOAuth',
        'gmail:disconnect',
        'gmail:getUserProfile',
        'gmail:refreshToken',
        'gmail:forceReloadCredentials',
        'gmail:getContactSuggestions',
        'gmail:rejectSuggestion',
        'gmail:getRecentEmails',
        'gmail:getUpcomingEvents',
        'gmail:scan:start',
        'gmail:scan:progress',
        'gmail:scan:cancel',
        'gmail:scan:status',
        'gmail:scan:createSuggestions',
        'gmail:refresh',
        'gmail:scan:last-timestamp',
      ]);
    });
  });

  describe('gmail:oauth:completed bridge (loopback → renderer)', () => {
    afterEach(() => {
      // Restore the default window mock so the override below cannot leak.
      (getMainWindow as ReturnType<typeof vi.fn>).mockReturnValue({
        id: 1,
        webContents: {},
      });
    });

    it('forwards a service OAuth completion to the renderer via webContents.send', () => {
      let capturedListener:
        ((d: { integration_id: string; email: string }) => void) | undefined;
      mockServices.gmailService!.onOAuthCompleted = vi.fn(
        (cb: (d: { integration_id: string; email: string }) => void) => {
          capturedListener = cb;
          return () => {};
        }
      ) as any;

      const send = vi.fn();
      (getMainWindow as ReturnType<typeof vi.fn>).mockReturnValue({
        id: 1,
        isDestroyed: () => false,
        webContents: { send },
      });

      registerGmailHandlers(factory, mockServices);

      expect(mockServices.gmailService!.onOAuthCompleted).toHaveBeenCalledTimes(
        1
      );
      expect(capturedListener).toBeDefined();

      capturedListener!({
        integration_id: 'int-1',
        email: 'oschaer@gmail.com',
      });

      expect(send).toHaveBeenCalledWith('gmail:oauth:completed', {
        integration_id: 'int-1',
        email: 'oschaer@gmail.com',
      });
    });

    it('does not send when the main window is destroyed', () => {
      let capturedListener:
        ((d: { integration_id: string; email: string }) => void) | undefined;
      mockServices.gmailService!.onOAuthCompleted = vi.fn(
        (cb: (d: { integration_id: string; email: string }) => void) => {
          capturedListener = cb;
          return () => {};
        }
      ) as any;

      const send = vi.fn();
      (getMainWindow as ReturnType<typeof vi.fn>).mockReturnValue({
        id: 1,
        isDestroyed: () => true,
        webContents: { send },
      });

      registerGmailHandlers(factory, mockServices);
      capturedListener!({ integration_id: 'int-1', email: 'e@x.com' });

      expect(send).not.toHaveBeenCalled();
    });

    it('does not subscribe when the service lacks onOAuthCompleted', () => {
      // Default mock gmailService has no onOAuthCompleted — must be a no-op,
      // not a crash, so pre-loopback service builds keep working.
      expect(() => registerGmailHandlers(factory, mockServices)).not.toThrow();
    });

    it('does not crash when there is no Gmail service at all', () => {
      expect(() =>
        registerGmailHandlers(factory, {
          ...mockServices,
          gmailService: undefined,
        })
      ).not.toThrow();
    });
  });

  // DW-201 — a denied or failed loopback attempt reaches the renderer so its
  // connect flow stops waiting.
  describe('gmail:oauth:failed bridge (loopback → renderer)', () => {
    const failure = {
      integration_id: 'int-1',
      oauth_state: 'state-1',
      error: 'Gmail authorization was not completed (access_denied)',
    };

    function captureFailedListener() {
      const captured: {
        listener?: (d: typeof failure & { code?: string }) => void;
      } = {};
      mockServices.gmailService!.onOAuthFailed = vi.fn((cb) => {
        captured.listener = cb;
        return () => {};
      }) as any;
      return captured;
    }

    afterEach(() => {
      (getMainWindow as ReturnType<typeof vi.fn>).mockReturnValue({
        id: 1,
        webContents: {},
      });
    });

    it('forwards a service OAuth failure as GMAIL_OAUTH_FAILED_EVENT, payload raw', () => {
      const captured = captureFailedListener();
      const send = vi.fn();
      (getMainWindow as ReturnType<typeof vi.fn>).mockReturnValue({
        id: 1,
        isDestroyed: () => false,
        webContents: { send },
      });

      registerGmailHandlers(factory, mockServices);
      captured.listener!({ ...failure, code: CONSENT_REQUIRED_CODE });

      expect(GMAIL_OAUTH_FAILED_EVENT).toBe('gmail:oauth:failed');
      expect(send).toHaveBeenCalledWith(GMAIL_OAUTH_FAILED_EVENT, {
        ...failure,
        code: CONSENT_REQUIRED_CODE,
      });
    });

    it('subscribes completed and failed independently', () => {
      captureFailedListener();
      mockServices.gmailService!.onOAuthCompleted = vi.fn(
        () => () => {}
      ) as any;

      registerGmailHandlers(factory, mockServices);

      expect(mockServices.gmailService!.onOAuthCompleted).toHaveBeenCalledTimes(
        1
      );
      expect(mockServices.gmailService!.onOAuthFailed).toHaveBeenCalledTimes(1);
    });

    it('does not send when the main window is destroyed', () => {
      const captured = captureFailedListener();
      const send = vi.fn();
      (getMainWindow as ReturnType<typeof vi.fn>).mockReturnValue({
        id: 1,
        isDestroyed: () => true,
        webContents: { send },
      });

      registerGmailHandlers(factory, mockServices);
      captured.listener!(failure);

      expect(send).not.toHaveBeenCalled();
    });

    it('does not crash when there is no main window', () => {
      const captured = captureFailedListener();
      (getMainWindow as ReturnType<typeof vi.fn>).mockReturnValue(null);

      registerGmailHandlers(factory, mockServices);

      expect(() => captured.listener!(failure)).not.toThrow();
    });
  });

  describe('gmail:getStatus handler', () => {
    it('should return disconnected status when service not available', async () => {
      const servicesWithoutGmail = {
        ...mockServices,
        gmailService: undefined,
      };

      registerGmailHandlers(factory, servicesWithoutGmail);
      const handler = registeredHandlers.get('gmail:getStatus').handler;

      const result = await handler({});

      expect(result.success).toBe(true);
      expect(result.data.connected).toBe(false);
      expect(result.data.authenticated).toBe(false);
      expect(result.data.reason).toBe('Service not available');
    });

    it('should return disconnected when no integration entity exists', async () => {
      mockServices.kgEntityService!.queryEntities = vi
        .fn()
        .mockResolvedValue({ success: true, data: { entities: [] } });

      registerGmailHandlers(factory, mockServices);
      const handler = registeredHandlers.get('gmail:getStatus').handler;

      const result = await handler({});

      expect(result.success).toBe(true);
      expect(result.data.connected).toBe(false);
      expect(result.data.authenticated).toBe(false);
      expect(result.data.reason).toBe('No integration configured');
    });

    it('should return connected and authenticated status', async () => {
      const mockIntegration = {
        id: 'integration-123',
        type: 'Integration',
        properties: {
          provider: 'gmail',
          status: 'connected',
          user_email: 'test@gmail.com',
        },
        created_at: new Date('2025-01-21T10:00:00Z'),
      };

      mockServices.kgEntityService!.queryEntities = vi.fn().mockResolvedValue({
        success: true,
        data: { entities: [mockIntegration] },
      });

      mockServices.gmailService!.isAuthenticated = vi
        .fn()
        .mockResolvedValue(true);

      registerGmailHandlers(factory, mockServices);
      const handler = registeredHandlers.get('gmail:getStatus').handler;

      const result = await handler({});

      expect(result.success).toBe(true);
      expect(result.data.connected).toBe(true);
      expect(result.data.authenticated).toBe(true);
      expect(result.data.integration_id).toBe('integration-123');
      expect(result.data.email).toBe('test@gmail.com');
      expect(mockServices.gmailService!.isAuthenticated).toHaveBeenCalledWith(
        'integration-123'
      );
    });

    it('should return disconnected (reconnect required) when the keychain has no credential despite a connected entity', async () => {
      const mockIntegration = {
        id: 'integration-123',
        type: 'Integration',
        properties: {
          provider: 'gmail',
          status: 'connected',
          user_email: 'test@gmail.com',
        },
      };

      mockServices.kgEntityService!.queryEntities = vi.fn().mockResolvedValue({
        success: true,
        data: { entities: [mockIntegration] },
      });
      mockServices.gmailService!.hasStoredCredentials = vi
        .fn()
        .mockResolvedValue(false);

      registerGmailHandlers(factory, mockServices);
      const handler = registeredHandlers.get('gmail:getStatus').handler;

      const result = await handler({});

      expect(result.data.connected).toBe(false);
      expect(result.data.authenticated).toBe(false);
      expect(result.data.reason).toBe('Reconnect required');
      expect(result.data.email).toBe('test@gmail.com');
      // Short-circuit: no futile token refresh (and its error noise) per poll.
      expect(mockServices.gmailService!.isAuthenticated).not.toHaveBeenCalled();
    });

    it('should report connected when a keychain credential exists', async () => {
      const mockIntegration = {
        id: 'integration-123',
        type: 'Integration',
        properties: {
          provider: 'gmail',
          status: 'connected',
          user_email: 'test@gmail.com',
        },
      };

      mockServices.kgEntityService!.queryEntities = vi.fn().mockResolvedValue({
        success: true,
        data: { entities: [mockIntegration] },
      });
      mockServices.gmailService!.hasStoredCredentials = vi
        .fn()
        .mockResolvedValue(true);
      mockServices.gmailService!.isAuthenticated = vi
        .fn()
        .mockResolvedValue(true);

      registerGmailHandlers(factory, mockServices);
      const handler = registeredHandlers.get('gmail:getStatus').handler;

      const result = await handler({});

      expect(result.data.connected).toBe(true);
      expect(result.data.authenticated).toBe(true);
    });

    it('should return lastSync from gmail_last_scan_at Setting entity', async () => {
      const mockIntegration = {
        id: 'integration-123',
        type: 'Integration',
        properties: {
          provider: 'gmail',
          status: 'connected',
          user_email: 'test@gmail.com',
        },
        created_at: new Date('2025-01-21T10:00:00Z'),
      };

      const mockScanSetting = {
        id: 'setting-scan-ts',
        type: 'Setting',
        properties: {
          key: 'gmail_last_scan_at',
          value: '2026-03-04T12:00:00.000Z',
        },
      };

      mockServices.kgEntityService!.queryEntities = vi
        .fn()
        .mockImplementation(async (query: { type: string }) => {
          if (query.type === 'Integration') {
            return { success: true, data: { entities: [mockIntegration] } };
          }
          if (query.type === 'Setting') {
            return { success: true, data: { entities: [mockScanSetting] } };
          }
          return { success: true, data: { entities: [] } };
        });

      mockServices.gmailService!.isAuthenticated = vi
        .fn()
        .mockResolvedValue(true);

      registerGmailHandlers(factory, mockServices);
      const handler = registeredHandlers.get('gmail:getStatus').handler;

      const result = await handler({});

      expect(result.success).toBe(true);
      expect(result.data.lastSync).toBe('2026-03-04T12:00:00.000Z');
    });

    it('should return null lastSync when no scan has occurred', async () => {
      const mockIntegration = {
        id: 'integration-123',
        type: 'Integration',
        properties: {
          provider: 'gmail',
          status: 'connected',
          user_email: 'test@gmail.com',
        },
        created_at: new Date('2025-01-21T10:00:00Z'),
      };

      mockServices.kgEntityService!.queryEntities = vi
        .fn()
        .mockImplementation(async (query: { type: string }) => {
          if (query.type === 'Integration') {
            return { success: true, data: { entities: [mockIntegration] } };
          }
          return { success: true, data: { entities: [] } };
        });

      mockServices.gmailService!.isAuthenticated = vi
        .fn()
        .mockResolvedValue(true);

      registerGmailHandlers(factory, mockServices);
      const handler = registeredHandlers.get('gmail:getStatus').handler;

      const result = await handler({});

      expect(result.success).toBe(true);
      expect(result.data.lastSync).toBeNull();
    });

    it('should return connected but not authenticated when tokens invalid', async () => {
      const mockIntegration = {
        id: 'integration-456',
        type: 'Integration',
        properties: {
          provider: 'gmail',
          status: 'connected',
          user_email: 'test@gmail.com',
        },
        created_at: new Date(),
      };

      mockServices.kgEntityService!.queryEntities = vi.fn().mockResolvedValue({
        success: true,
        data: { entities: [mockIntegration] },
      });

      mockServices.gmailService!.isAuthenticated = vi
        .fn()
        .mockResolvedValue(false);

      registerGmailHandlers(factory, mockServices);
      const handler = registeredHandlers.get('gmail:getStatus').handler;

      const result = await handler({});

      expect(result.success).toBe(true);
      expect(result.data.connected).toBe(true);
      expect(result.data.authenticated).toBe(false);
    });

    it('should return disconnected when integration is still pending OAuth callback', async () => {
      // Regression test: previously gmail:getStatus returned connected=true for any
      // existing Integration entity, even when status was still 'pending' from
      // startOAuthFlow. The renderer's polling could then race ahead to
      // gmailScan.start before handleCallback flipped the status to 'connected',
      // causing GmailScanService.startScan to fail with "Gmail is not connected".
      const mockIntegration = {
        id: 'integration-pending',
        type: 'Integration',
        properties: {
          provider: 'gmail',
          status: 'pending',
        },
        created_at: new Date(),
      };

      mockServices.kgEntityService!.queryEntities = vi.fn().mockResolvedValue({
        success: true,
        data: { entities: [mockIntegration] },
      });

      registerGmailHandlers(factory, mockServices);
      const handler = registeredHandlers.get('gmail:getStatus').handler;

      const result = await handler({});

      expect(result.success).toBe(true);
      expect(result.data.connected).toBe(false);
      expect(result.data.authenticated).toBe(false);
      expect(result.data.reason).toBe('OAuth pending');
      expect(result.data.integration_id).toBe('integration-pending');
      // isAuthenticated must NOT be called for non-connected integrations
      expect(mockServices.gmailService!.isAuthenticated).not.toHaveBeenCalled();
    });

    // Story 62.3 AC9 (FR27) — status polling must keep telling the truth about
    // the CONNECTION, which a consent revocation does not change. Recorded, not
    // fixed: the poll below can still perform a real Google token refresh for a
    // consent-revoked integration. That is a status check, not a data read.
    it('AC9: reports connected: true even when consent for gmail is revoked', async () => {
      const mockIntegration = {
        id: 'integration-revoked-consent',
        type: 'Integration',
        properties: {
          provider: 'gmail',
          status: 'connected',
          user_email: 'test@gmail.com',
        },
        created_at: new Date('2026-09-01T10:00:00Z'),
      };

      mockServices.kgEntityService!.queryEntities = vi.fn().mockResolvedValue({
        success: true,
        data: { entities: [mockIntegration] },
      });
      mockServices.gmailService!.hasStoredCredentials = vi
        .fn()
        .mockResolvedValue(true);
      mockServices.gmailService!.isAuthenticated = vi
        .fn()
        .mockResolvedValue(true);
      const consentGate = vi
        .fn()
        .mockResolvedValue({ code: 'CONSENT_REQUIRED', error: 'refused' });
      mockServices.consentGate = consentGate;

      registerGmailHandlers(factory, mockServices);
      const handler = registeredHandlers.get('gmail:getStatus').handler;

      const result = await handler({});

      expect(result.success).toBe(true);
      expect(result.data.connected).toBe(true);
      expect(result.data.integration_id).toBe('integration-revoked-consent');
      // getStatus must not consult the gate at all — it reports connection
      // state, not permission state.
      expect(consentGate).not.toHaveBeenCalled();
    });

    it('should return disconnected when integration status is missing', async () => {
      const mockIntegration = {
        id: 'integration-legacy',
        type: 'Integration',
        properties: { provider: 'gmail' },
        created_at: new Date(),
      };

      mockServices.kgEntityService!.queryEntities = vi.fn().mockResolvedValue({
        success: true,
        data: { entities: [mockIntegration] },
      });

      registerGmailHandlers(factory, mockServices);
      const handler = registeredHandlers.get('gmail:getStatus').handler;

      const result = await handler({});

      expect(result.success).toBe(true);
      expect(result.data.connected).toBe(false);
      expect(result.data.reason).toBe('OAuth pending');
    });
  });

  describe('gmail:startOAuth handler', () => {
    it('should return error when service not available', async () => {
      const servicesWithoutGmail = {
        ...mockServices,
        gmailService: undefined,
      };

      registerGmailHandlers(factory, servicesWithoutGmail);
      const handler = registeredHandlers.get('gmail:startOAuth').handler;

      const result = await handler({});

      expect(result.success).toBe(false);
      expect(result.error).toBe('Gmail service not available');
    });

    it('should start OAuth flow and return auth URL', async () => {
      const mockOAuthResult = {
        success: true,
        data: {
          auth_url: 'https://accounts.google.com/o/oauth2/auth?...',
          state: 'random-state-123',
          integration_id: 'integration-789',
        },
      };

      mockServices.gmailService!.startOAuthFlow = vi
        .fn()
        .mockResolvedValue(mockOAuthResult);

      registerGmailHandlers(factory, mockServices);
      const handler = registeredHandlers.get('gmail:startOAuth').handler;

      const result = await handler({});

      expect(result.success).toBe(true);
      expect(result.data.auth_url).toBe(
        'https://accounts.google.com/o/oauth2/auth?...'
      );
      expect(result.data.state).toBe('random-state-123');
      expect(result.data.integration_id).toBe('integration-789');
      expect(mockServices.gmailService!.startOAuthFlow).toHaveBeenCalled();
    });

    it('should handle OAuth start failure', async () => {
      mockServices.gmailService!.startOAuthFlow = vi.fn().mockResolvedValue({
        success: false,
        error: 'OAuth configuration missing',
      });

      registerGmailHandlers(factory, mockServices);
      const handler = registeredHandlers.get('gmail:startOAuth').handler;

      const result = await handler({});

      expect(result.success).toBe(false);
      expect(result.error).toBe('OAuth configuration missing');
    });

    it.each([CONSENT_REQUIRED_CODE, CONSENT_UNAVAILABLE_CODE])(
      'preserves a service-level %s refusal after the handler gate allows',
      async (code) => {
        mockServices.consentGate = vi.fn().mockResolvedValue(null);
        mockServices.gmailService!.startOAuthFlow = vi.fn().mockResolvedValue({
          success: false,
          error: 'Consent changed while OAuth was starting',
          code,
        });

        registerGmailHandlers(factory, mockServices);
        const handler = registeredHandlers.get('gmail:startOAuth').handler;

        await expect(handler({})).resolves.toMatchObject({
          success: false,
          error: 'Consent changed while OAuth was starting',
          code,
        });
      }
    );

    // Story 62.3 AC11 — the third enforcement point. Gating the CHANNEL, not
    // each renderer call site, is what stops an ungated connect leaving the
    // user connected-but-blocked with no way back (the backfill has sealed, so
    // nothing can grandfather them).
    it('AC11: refuses with CONSENT_REQUIRED and never calls startOAuthFlow', async () => {
      mockServices.gmailService!.startOAuthFlow = vi.fn();
      mockServices.consentGate = vi.fn().mockResolvedValue({
        code: 'CONSENT_REQUIRED',
        error: 'Consent for Gmail is missing or has been withdrawn',
      });

      registerGmailHandlers(factory, mockServices);
      const handler = registeredHandlers.get('gmail:startOAuth').handler;

      const result = await handler({});

      expect(result.success).toBe(false);
      expect(result.code).toBe('CONSENT_REQUIRED');
      expect(result.error).toBe(
        'Consent for Gmail is missing or has been withdrawn'
      );
      expect(mockServices.gmailService!.startOAuthFlow).not.toHaveBeenCalled();
    });

    it('AC11: surfaces CONSENT_UNAVAILABLE distinctly from CONSENT_REQUIRED', async () => {
      mockServices.gmailService!.startOAuthFlow = vi.fn();
      mockServices.consentGate = vi.fn().mockResolvedValue({
        code: 'CONSENT_UNAVAILABLE',
        error: 'Could not verify consent for Gmail',
      });

      registerGmailHandlers(factory, mockServices);
      const handler = registeredHandlers.get('gmail:startOAuth').handler;

      const result = await handler({});

      expect(result.code).toBe('CONSENT_UNAVAILABLE');
      expect(mockServices.gmailService!.startOAuthFlow).not.toHaveBeenCalled();
    });

    it('AC11: behaves exactly as before when the gate allows', async () => {
      const consentGate = vi.fn().mockResolvedValue(null);
      mockServices.consentGate = consentGate;
      mockServices.gmailService!.startOAuthFlow = vi.fn().mockResolvedValue({
        success: true,
        data: {
          auth_url: 'https://accounts.google.com/o/oauth2/auth?...',
          state: 'random-state-123',
          integration_id: 'integration-789',
        },
      });

      registerGmailHandlers(factory, mockServices);
      const handler = registeredHandlers.get('gmail:startOAuth').handler;

      const result = await handler({});

      expect(result.success).toBe(true);
      expect(result.data.integration_id).toBe('integration-789');
      expect(consentGate).toHaveBeenCalledTimes(1);
      expect(mockServices.gmailService!.startOAuthFlow).toHaveBeenCalled();
    });
  });

  describe('gmail:completeOAuth handler', () => {
    it('should complete OAuth flow successfully', async () => {
      const mockCallbackResult = {
        success: true,
        data: {
          integration_id: 'integration-completed',
          email: 'user@gmail.com',
        },
      };

      mockServices.gmailService!.handleCallback = vi
        .fn()
        .mockResolvedValue(mockCallbackResult);

      registerGmailHandlers(factory, mockServices);
      const handler = registeredHandlers.get('gmail:completeOAuth').handler;

      const result = await handler({
        code: 'auth-code-123',
        state: 'state-123',
      });

      expect(result.success).toBe(true);
      expect(result.data.integration_id).toBe('integration-completed');
      expect(result.data.authenticated).toBe(true);
      expect(result.data.email).toBe('user@gmail.com');
      expect(mockServices.gmailService!.handleCallback).toHaveBeenCalledWith(
        'auth-code-123',
        'state-123'
      );
    });

    it('should handle OAuth callback failure', async () => {
      mockServices.gmailService!.handleCallback = vi.fn().mockResolvedValue({
        success: false,
        error: 'Invalid authorization code',
      });

      registerGmailHandlers(factory, mockServices);
      const handler = registeredHandlers.get('gmail:completeOAuth').handler;

      const result = await handler({
        code: 'invalid-code',
        state: 'state-123',
      });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Invalid authorization code');
      expect(result).not.toHaveProperty('code');
    });

    // DW-203 — same code forwarding as gmail:startOAuth.
    it.each([CONSENT_REQUIRED_CODE, CONSENT_UNAVAILABLE_CODE])(
      'forwards the failure code %s',
      async (code) => {
        mockServices.gmailService!.handleCallback = vi.fn().mockResolvedValue({
          success: false,
          error: 'Consent refused',
          code,
        });

        registerGmailHandlers(factory, mockServices);
        const handler = registeredHandlers.get('gmail:completeOAuth').handler;

        const result = await handler({ code: 'auth-code', state: 'state-1' });

        expect(result).toEqual({
          success: false,
          error: 'Consent refused',
          code,
        });
      }
    );
  });

  describe('gmail:disconnect handler', () => {
    it('should return success when no integration found', async () => {
      mockServices.kgEntityService!.queryEntities = vi
        .fn()
        .mockResolvedValue({ success: true, data: { entities: [] } });

      registerGmailHandlers(factory, mockServices);
      const handler = registeredHandlers.get('gmail:disconnect').handler;

      const result = await handler({});

      expect(result.success).toBe(true);
      expect(result.data.disconnected).toBe(false);
      expect(result.data.reason).toBe('No integration found');
    });

    it('should disconnect via gmailService when available', async () => {
      const mockIntegration = {
        id: 'integration-to-disconnect',
        type: 'Integration',
        properties: { provider: 'gmail' },
      };

      mockServices.kgEntityService!.queryEntities = vi.fn().mockResolvedValue({
        success: true,
        data: { entities: [mockIntegration] },
      });

      mockServices.gmailService!.disconnectAndCleanup = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: { scan_cancelled: false, suggestions_cleared: 0 },
        });

      registerGmailHandlers(factory, mockServices);
      const handler = registeredHandlers.get('gmail:disconnect').handler;

      const result = await handler({});

      expect(result.success).toBe(true);
      expect(result.data.disconnected).toBe(true);
      expect(result.data.integration_id).toBe('integration-to-disconnect');

      // Handler now delegates to disconnectAndCleanup which encapsulates the
      // four-step disconnect orchestration (cancel scan, clear suggestions,
      // delete tokens, revoke consent).
      expect(
        mockServices.gmailService!.disconnectAndCleanup
      ).toHaveBeenCalledWith(
        'integration-to-disconnect',
        expect.objectContaining({
          scanService: mockServices.gmailScanService,
          suggestionRepository: mockServices.suggestionRepository,
        })
      );
    });

    it('should fallback to manual cleanup when gmailService not available', async () => {
      const mockIntegration = {
        id: 'integration-to-disconnect',
        type: 'Integration',
        properties: { provider: 'gmail' },
      };

      const mockTokenSettings = {
        entities: [
          {
            id: 'setting-access-token',
            type: 'Setting',
            properties: {
              integration_id: 'integration-to-disconnect',
              category: 'oauth',
            },
          },
          {
            id: 'setting-refresh-token',
            type: 'Setting',
            properties: {
              integration_id: 'integration-to-disconnect',
              category: 'oauth',
            },
          },
        ],
      };

      mockServices.kgEntityService!.queryEntities = vi
        .fn()
        .mockResolvedValueOnce({
          success: true,
          data: { entities: [mockIntegration] },
        })
        .mockResolvedValueOnce({ success: true, data: mockTokenSettings });

      mockServices.kgEntityService!.deleteEntity = vi.fn().mockResolvedValue({
        success: true,
      });

      mockServices.kgEntityService!.updateEntity = vi.fn().mockResolvedValue({
        success: true,
      });

      // Remove gmailService to trigger fallback path
      mockServices.gmailService = undefined as any;

      registerGmailHandlers(factory, mockServices);
      const handler = registeredHandlers.get('gmail:disconnect').handler;

      const result = await handler({});

      expect(result.success).toBe(true);
      expect(result.data.disconnected).toBe(true);
      expect(result.data.integration_id).toBe('integration-to-disconnect');

      // Verify tokens were deleted manually
      expect(mockServices.kgEntityService!.deleteEntity).toHaveBeenCalledWith(
        'setting-access-token'
      );
      expect(mockServices.kgEntityService!.deleteEntity).toHaveBeenCalledWith(
        'setting-refresh-token'
      );

      // Verify integration was updated directly
      expect(mockServices.kgEntityService!.updateEntity).toHaveBeenCalledWith(
        'integration-to-disconnect',
        expect.objectContaining({
          status: 'disconnected',
          disconnected_at: expect.any(Date),
        })
      );

      // Verify the keychain OAuth token blob was deleted in the fallback path
      expect(mockServices.secureStorage!.deletePassword).toHaveBeenCalledWith(
        'personalflow-gmail-oauth',
        'integration-to-disconnect'
      );
    });

    it('should complete fallback disconnect even when keychain deletion fails', async () => {
      const mockIntegration = {
        id: 'integration-to-disconnect',
        type: 'Integration',
        properties: { provider: 'gmail' },
      };

      mockServices.kgEntityService!.queryEntities = vi
        .fn()
        .mockResolvedValueOnce({
          success: true,
          data: { entities: [mockIntegration] },
        })
        .mockResolvedValueOnce({ success: true, data: { entities: [] } });

      mockServices.kgEntityService!.updateEntity = vi.fn().mockResolvedValue({
        success: true,
      });

      mockServices.secureStorage!.deletePassword = vi
        .fn()
        .mockRejectedValue(new Error('keychain unavailable'));

      // Remove gmailService to trigger fallback path
      mockServices.gmailService = undefined as any;

      registerGmailHandlers(factory, mockServices);
      const handler = registeredHandlers.get('gmail:disconnect').handler;

      const result = await handler({});

      expect(result.success).toBe(true);
      expect(result.data.disconnected).toBe(true);
      expect(mockServices.secureStorage!.deletePassword).toHaveBeenCalled();
    });
  });

  describe('gmail:getUserProfile handler', () => {
    it('should return error when no integration exists', async () => {
      mockServices.kgEntityService!.queryEntities = vi
        .fn()
        .mockResolvedValue({ success: true, data: { entities: [] } });

      registerGmailHandlers(factory, mockServices);
      const handler = registeredHandlers.get('gmail:getUserProfile').handler;

      const result = await handler({});

      expect(result.success).toBe(false);
      expect(result.error).toBe('No Gmail integration found');
    });

    it('should return user profile from integration entity', async () => {
      const mockIntegration = {
        id: 'integration-profile',
        type: 'Integration',
        properties: {
          provider: 'gmail',
          user_email: 'profile@gmail.com',
          user_id: 'google-user-123',
          user_name: 'John Doe',
        },
      };

      mockServices.kgEntityService!.queryEntities = vi.fn().mockResolvedValue({
        success: true,
        data: { entities: [mockIntegration] },
      });

      registerGmailHandlers(factory, mockServices);
      const handler = registeredHandlers.get('gmail:getUserProfile').handler;

      const result = await handler({});

      expect(result.success).toBe(true);
      expect(result.data.email).toBe('profile@gmail.com');
      expect(result.data.id).toBe('google-user-123');
      expect(result.data.name).toBe('John Doe');
      expect(result.data.integration_id).toBe('integration-profile');
    });
  });

  describe('gmail:refreshToken handler', () => {
    it('should refresh tokens successfully', async () => {
      const mockIntegration = {
        id: 'integration-refresh',
        type: 'Integration',
        properties: { provider: 'gmail' },
      };

      mockServices.kgEntityService!.queryEntities = vi.fn().mockResolvedValue({
        success: true,
        data: { entities: [mockIntegration] },
      });

      mockServices.gmailService!.refreshTokens = vi.fn().mockResolvedValue({
        success: true,
        data: { expires_at: new Date('2025-01-22T10:00:00Z') },
      });

      registerGmailHandlers(factory, mockServices);
      const handler = registeredHandlers.get('gmail:refreshToken').handler;

      const result = await handler({});

      expect(result.success).toBe(true);
      expect(result.data.refreshed).toBe(true);
      expect(result.data.expires_at).toEqual(new Date('2025-01-22T10:00:00Z'));
      expect(mockServices.gmailService!.refreshTokens).toHaveBeenCalledWith(
        'integration-refresh'
      );
    });

    it('should handle refresh failure', async () => {
      const mockIntegration = {
        id: 'integration-fail',
        type: 'Integration',
        properties: { provider: 'gmail' },
      };

      mockServices.kgEntityService!.queryEntities = vi.fn().mockResolvedValue({
        success: true,
        data: { entities: [mockIntegration] },
      });

      mockServices.gmailService!.refreshTokens = vi.fn().mockResolvedValue({
        success: false,
        error: 'Refresh token expired',
      });

      registerGmailHandlers(factory, mockServices);
      const handler = registeredHandlers.get('gmail:refreshToken').handler;

      const result = await handler({});

      expect(result.success).toBe(false);
      expect(result.error).toBe('Refresh token expired');
    });

    it('propagates CONSENT_REQUIRED when refresh is refused after withdrawal', async () => {
      const mockIntegration = {
        id: 'integration-consent',
        type: 'Integration',
        properties: { provider: 'gmail' },
      };

      mockServices.kgEntityService!.queryEntities = vi.fn().mockResolvedValue({
        success: true,
        data: { entities: [mockIntegration] },
      });

      mockServices.gmailService!.refreshTokens = vi.fn().mockResolvedValue({
        success: false,
        error: 'Consent for Gmail is missing or has been withdrawn',
        code: CONSENT_REQUIRED_CODE,
      });

      registerGmailHandlers(factory, mockServices);
      const handler = registeredHandlers.get('gmail:refreshToken').handler;

      const result = await handler({});

      expect(result.success).toBe(false);
      expect(result.code).toBe(CONSENT_REQUIRED_CODE);
      expect(result.error).toBe(
        'Consent for Gmail is missing or has been withdrawn'
      );
    });
  });

  describe('gmail:forceReloadCredentials handler', () => {
    it('should use forceReloadCredentials method when available', async () => {
      const mockIntegration = {
        id: 'integration-reload',
        type: 'Integration',
        properties: { provider: 'gmail' },
      };

      mockServices.kgEntityService!.queryEntities = vi.fn().mockResolvedValue({
        success: true,
        data: { entities: [mockIntegration] },
      });

      mockServices.gmailService!.forceReloadCredentials = vi
        .fn()
        .mockResolvedValue({
          success: true,
        });

      registerGmailHandlers(factory, mockServices);
      const handler = registeredHandlers.get(
        'gmail:forceReloadCredentials'
      ).handler;

      const result = await handler({});

      expect(result.success).toBe(true);
      expect(result.data.reloaded).toBe(true);
      expect(
        mockServices.gmailService!.forceReloadCredentials
      ).toHaveBeenCalledWith('integration-reload');
    });

    it('should fallback to refreshTokens when forceReloadCredentials not available', async () => {
      const mockIntegration = {
        id: 'integration-fallback',
        type: 'Integration',
        properties: { provider: 'gmail' },
      };

      mockServices.kgEntityService!.queryEntities = vi.fn().mockResolvedValue({
        success: true,
        data: { entities: [mockIntegration] },
      });

      // Remove forceReloadCredentials method
      const gmailServiceWithoutMethod = {
        ...mockServices.gmailService!,
        forceReloadCredentials: undefined,
        refreshTokens: vi.fn().mockResolvedValue({
          success: true,
          data: { expires_at: new Date() },
        }),
      };

      mockServices.gmailService = gmailServiceWithoutMethod as any;

      registerGmailHandlers(factory, mockServices);
      const handler = registeredHandlers.get(
        'gmail:forceReloadCredentials'
      ).handler;

      const result = await handler({});

      expect(result.success).toBe(true);
      expect(result.data.reloaded).toBe(true);
      expect(mockServices.gmailService!.refreshTokens).toHaveBeenCalledWith(
        'integration-fallback'
      );
    });
  });

  describe('Stub Handlers', () => {
    it('should return empty array for contact suggestions', async () => {
      registerGmailHandlers(factory, mockServices);
      const handler = registeredHandlers.get(
        'gmail:getContactSuggestions'
      ).handler;

      const result = await handler({ limit: 10, offset: 0 });

      expect(result.success).toBe(true);
      expect(result.data).toEqual([]);
    });

    it('should return success for reject suggestion', async () => {
      // Handler now requires db and kgEntityService for SuggestionApprovalService
      mockServices.db = { db: {} } as any;
      registerGmailHandlers(factory, mockServices);
      const handler = registeredHandlers.get('gmail:rejectSuggestion').handler;
      const mockContext = { userId: 'test-user' };

      const result = await handler(
        {
          suggestionId: '550e8400-e29b-41d4-a716-446655440000',
          reason: 'spam',
        },
        {} as any,
        mockContext
      );

      expect(result.success).toBe(true);
      expect(mockDismissSuggestion).toHaveBeenCalledWith(
        '550e8400-e29b-41d4-a716-446655440000',
        'test-user'
      );
    });
  });

  describe('gmail:getRecentEmails handler', () => {
    const mockIntegration = {
      id: 'integration-emails',
      type: 'Integration',
      properties: { provider: 'gmail' },
    };

    it('should return error when gmail service not available', async () => {
      mockServices.gmailService = undefined as any;

      registerGmailHandlers(factory, mockServices);
      const handler = registeredHandlers.get('gmail:getRecentEmails').handler;

      const result = await handler({ limit: 5 });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Gmail service not available');
    });

    it('should return error when no integration found', async () => {
      mockServices.kgEntityService!.queryEntities = vi
        .fn()
        .mockResolvedValue({ success: true, data: { entities: [] } });

      registerGmailHandlers(factory, mockServices);
      const handler = registeredHandlers.get('gmail:getRecentEmails').handler;

      const result = await handler({ limit: 5 });

      expect(result.success).toBe(false);
      expect(result.error).toBe('No Gmail integration found');
    });

    it('should return error when access token retrieval fails', async () => {
      mockServices.kgEntityService!.queryEntities = vi.fn().mockResolvedValue({
        success: true,
        data: { entities: [mockIntegration] },
      });

      mockServices.gmailService!.getValidAccessToken = vi
        .fn()
        .mockResolvedValue({ success: false });

      registerGmailHandlers(factory, mockServices);
      const handler = registeredHandlers.get('gmail:getRecentEmails').handler;

      const result = await handler({ limit: 5 });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Failed to get access token');
    });

    it('should return recent emails on success', async () => {
      const mockEmails = [
        {
          id: 'msg-1',
          subject: 'Hello',
          from: 'alice@example.com',
          date: '2026-02-15',
        },
        {
          id: 'msg-2',
          subject: 'Hi',
          from: 'bob@example.com',
          date: '2026-02-14',
        },
      ];

      mockServices.kgEntityService!.queryEntities = vi.fn().mockResolvedValue({
        success: true,
        data: { entities: [mockIntegration] },
      });

      mockServices.gmailService!.getValidAccessToken = vi
        .fn()
        .mockResolvedValue({ success: true, data: 'mock-access-token' });

      mockFetchRecentEmails.mockResolvedValue(mockEmails);

      registerGmailHandlers(factory, mockServices);
      const handler = registeredHandlers.get('gmail:getRecentEmails').handler;

      const result = await handler({ limit: 5 });

      expect(result.success).toBe(true);
      expect(result.data).toEqual(mockEmails);
      expect(mockFetchRecentEmails).toHaveBeenCalledWith(
        'mock-access-token',
        5
      );
    });

    it('should pass limit parameter to fetchRecentEmails', async () => {
      mockServices.kgEntityService!.queryEntities = vi.fn().mockResolvedValue({
        success: true,
        data: { entities: [mockIntegration] },
      });

      mockServices.gmailService!.getValidAccessToken = vi
        .fn()
        .mockResolvedValue({ success: true, data: 'token' });

      mockFetchRecentEmails.mockResolvedValue([]);

      registerGmailHandlers(factory, mockServices);
      const handler = registeredHandlers.get('gmail:getRecentEmails').handler;

      await handler({ limit: 3 });

      expect(mockFetchRecentEmails).toHaveBeenCalledWith('token', 3);
    });

    it('should return error message when fetchRecentEmails throws', async () => {
      mockServices.kgEntityService!.queryEntities = vi.fn().mockResolvedValue({
        success: true,
        data: { entities: [mockIntegration] },
      });

      mockServices.gmailService!.getValidAccessToken = vi
        .fn()
        .mockResolvedValue({ success: true, data: 'token' });

      mockFetchRecentEmails.mockRejectedValue(new Error('Rate limit exceeded'));

      registerGmailHandlers(factory, mockServices);
      const handler = registeredHandlers.get('gmail:getRecentEmails').handler;

      const result = await handler({ limit: 5 });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Rate limit exceeded');
    });
  });

  describe('gmail:getUpcomingEvents handler', () => {
    const mockIntegration = {
      id: 'integration-events',
      type: 'Integration',
      properties: { provider: 'gmail' },
    };

    it('should return error when gmail service not available', async () => {
      mockServices.gmailService = undefined as any;

      registerGmailHandlers(factory, mockServices);
      const handler = registeredHandlers.get('gmail:getUpcomingEvents').handler;

      const result = await handler({ limit: 5 });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Gmail service not available');
    });

    it('should return error when no integration found', async () => {
      mockServices.kgEntityService!.queryEntities = vi
        .fn()
        .mockResolvedValue({ success: true, data: { entities: [] } });

      registerGmailHandlers(factory, mockServices);
      const handler = registeredHandlers.get('gmail:getUpcomingEvents').handler;

      const result = await handler({ limit: 5 });

      expect(result.success).toBe(false);
      expect(result.error).toBe('No Gmail integration found');
    });

    it('should return error when access token retrieval fails', async () => {
      mockServices.kgEntityService!.queryEntities = vi.fn().mockResolvedValue({
        success: true,
        data: { entities: [mockIntegration] },
      });

      mockServices.gmailService!.getValidAccessToken = vi
        .fn()
        .mockResolvedValue({ success: false });

      registerGmailHandlers(factory, mockServices);
      const handler = registeredHandlers.get('gmail:getUpcomingEvents').handler;

      const result = await handler({ limit: 5 });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Failed to get access token');
    });

    it('should return upcoming events on success', async () => {
      const mockEvents = [
        {
          id: 'ev-1',
          summary: 'Standup',
          start: '2026-02-16T09:00:00Z',
          end: '2026-02-16T09:15:00Z',
          location: 'Room A',
        },
        {
          id: 'ev-2',
          summary: 'Lunch',
          start: '2026-02-16T12:00:00Z',
          end: '2026-02-16T13:00:00Z',
        },
      ];

      mockServices.kgEntityService!.queryEntities = vi.fn().mockResolvedValue({
        success: true,
        data: { entities: [mockIntegration] },
      });

      mockServices.gmailService!.getValidAccessToken = vi
        .fn()
        .mockResolvedValue({ success: true, data: 'mock-access-token' });

      mockFetchUpcomingEvents.mockResolvedValue(mockEvents);

      registerGmailHandlers(factory, mockServices);
      const handler = registeredHandlers.get('gmail:getUpcomingEvents').handler;

      const result = await handler({ limit: 5 });

      expect(result.success).toBe(true);
      expect(result.data).toEqual(mockEvents);
      expect(mockFetchUpcomingEvents).toHaveBeenCalledWith(
        'mock-access-token',
        5
      );
    });

    it('should pass limit parameter to fetchUpcomingEvents', async () => {
      mockServices.kgEntityService!.queryEntities = vi.fn().mockResolvedValue({
        success: true,
        data: { entities: [mockIntegration] },
      });

      mockServices.gmailService!.getValidAccessToken = vi
        .fn()
        .mockResolvedValue({ success: true, data: 'token' });

      mockFetchUpcomingEvents.mockResolvedValue([]);

      registerGmailHandlers(factory, mockServices);
      const handler = registeredHandlers.get('gmail:getUpcomingEvents').handler;

      await handler({ limit: 10 });

      expect(mockFetchUpcomingEvents).toHaveBeenCalledWith('token', 10);
    });

    it('should return error message when fetchUpcomingEvents throws', async () => {
      mockServices.kgEntityService!.queryEntities = vi.fn().mockResolvedValue({
        success: true,
        data: { entities: [mockIntegration] },
      });

      mockServices.gmailService!.getValidAccessToken = vi
        .fn()
        .mockResolvedValue({ success: true, data: 'token' });

      mockFetchUpcomingEvents.mockRejectedValue(
        Object.assign(
          new Error(
            'Calendar access not authorized. Re-connect Gmail to grant calendar permissions.'
          ),
          { status: 403 }
        )
      );

      registerGmailHandlers(factory, mockServices);
      const handler = registeredHandlers.get('gmail:getUpcomingEvents').handler;

      const result = await handler({ limit: 5 });

      expect(result.success).toBe(false);
      expect(result.error).toBe(
        'Calendar access not authorized. Re-connect Gmail to grant calendar permissions.'
      );
    });

    it('should return generic error for non-Error throws', async () => {
      mockServices.kgEntityService!.queryEntities = vi.fn().mockResolvedValue({
        success: true,
        data: { entities: [mockIntegration] },
      });

      mockServices.gmailService!.getValidAccessToken = vi
        .fn()
        .mockResolvedValue({ success: true, data: 'token' });

      mockFetchUpcomingEvents.mockRejectedValue('string error');

      registerGmailHandlers(factory, mockServices);
      const handler = registeredHandlers.get('gmail:getUpcomingEvents').handler;

      const result = await handler({ limit: 5 });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Failed to fetch calendar events');
    });
  });
});
