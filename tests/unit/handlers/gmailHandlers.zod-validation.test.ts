/**
 * Gmail IPC Handlers - Zod Schema Validation Tests
 *
 * These tests validate that IPC parameters pass through Zod schema validation
 * BEFORE reaching the handler function, exactly as IPCHandlerFactory does.
 *
 * This catches bugs where the frontend calls `window.kg.invoke('channel')`
 * without passing `{}` as the second argument — Zod rejects `undefined`
 * when the schema expects `z.object({})`.
 *
 * The existing gmailHandlers.test.ts bypasses Zod by calling handler(params)
 * directly. These tests close that gap.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { z } from 'zod';
import { registerGmailHandlers } from '../../../src/plugins/gmail/handlers/gmailHandlers';
import { schemas } from '../../../src/electron/validation/schemas';
import type { IPCHandlerConfig } from '../../../src/electron/handlers/ipcHandlerFactory';
import type { GmailHandlerServices } from '../../../src/plugins/gmail/handlers/handler-services.types';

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
  getMainWindow: vi.fn(() => ({
    id: 1,
    webContents: { send: vi.fn() },
    isDestroyed: vi.fn(() => false),
  })),
}));

vi.mock('../../../src/services/kg/workflows/SuggestionApprovalService', () => {
  const MockClass = vi.fn().mockImplementation(function (this: any) {
    this.dismissSuggestion = vi
      .fn()
      .mockResolvedValue({ success: true, data: { dismissed: true } });
  });
  return { SuggestionApprovalService: MockClass };
});

/**
 * Simulate the IPCHandlerFactory's validation + handler execution pipeline.
 * This is what ipcHandlerFactory.ts does at lines 213-237 before calling the handler.
 */
async function invokeWithValidation(
  config: IPCHandlerConfig<any, any>,
  params: unknown
): Promise<{
  success: boolean;
  error?: string;
  code?: string;
  data?: any;
  details?: string[];
}> {
  // Step 1: Zod validation (exactly as factory does)
  if (config.schema) {
    const validation = config.schema.safeParse(params);
    if (!validation.success) {
      const details = validation.error.issues.map((issue: z.ZodIssue) => {
        const path = issue.path.join('.');
        return path ? `${path}: ${issue.message}` : issue.message;
      });
      return {
        success: false,
        error: `Invalid request parameters: ${details.join(', ')}`,
        code: 'VALIDATION_ERROR',
        details,
      };
    }
    // Step 2: Call handler with validated params
    return await config.handler(validation.data, {} as any, {} as any);
  }

  // No schema — call handler directly
  return await config.handler(params, {} as any, {} as any);
}

describe('Gmail IPC Handlers - Zod Schema Validation', () => {
  let registeredHandlers: Map<string, IPCHandlerConfig<any, any>>;
  let mockServices: GmailHandlerServices;

  beforeEach(() => {
    vi.clearAllMocks();

    registeredHandlers = new Map();

    const factory = {
      register: vi.fn((config: IPCHandlerConfig<any, any>) => {
        registeredHandlers.set(config.channel, config);
      }),
    } as any;

    mockServices = {
      db: { db: {} } as any,
      gmailService: {
        startOAuthFlow: vi.fn().mockResolvedValue({
          success: true,
          data: {
            auth_url: 'https://example.com',
            state: 'state-1',
            integration_id: 'int-1',
          },
        }),
        handleCallback: vi.fn().mockResolvedValue({
          success: true,
          data: { integration_id: 'int-1', email: 'test@gmail.com' },
        }),
        isAuthenticated: vi.fn().mockResolvedValue(true),
        refreshTokens: vi.fn().mockResolvedValue({
          success: true,
          data: { expires_at: new Date() },
        }),
        forceReloadCredentials: vi.fn().mockResolvedValue({ success: true }),
        disconnect: vi.fn().mockResolvedValue({ success: true }),
        disconnectAndCleanup: vi.fn().mockResolvedValue({
          success: true,
          data: { scan_cancelled: false, suggestions_cleared: 0 },
        }),
      } as any,
      kgEntityService: {
        queryEntities: vi.fn().mockResolvedValue({
          success: true,
          data: {
            entities: [
              {
                id: 'integration-1',
                type: 'Integration',
                properties: { provider: 'gmail', user_email: 'test@gmail.com' },
                created_at: new Date().toISOString(),
              },
            ],
          },
        }),
        createEntity: vi.fn(),
        updateEntity: vi.fn().mockResolvedValue({ success: true }),
        deleteEntity: vi.fn().mockResolvedValue({ success: true }),
      } as any,
      suggestionRepository: {
        findWithOptions: vi.fn().mockResolvedValue([]),
        create: vi.fn(),
        dismiss: vi.fn().mockResolvedValue(true),
        clearBySource: vi.fn().mockResolvedValue(0),
      } as any,
      secureStorage: {
        setPassword: vi.fn().mockResolvedValue(undefined),
        getPassword: vi.fn().mockResolvedValue(null),
        deletePassword: vi.fn().mockResolvedValue(undefined),
      } as any,
      gmailScanService: null as any,
      kgRelationshipService: null as any,
      activityRegistryService: null,
      consentGate: vi.fn().mockResolvedValue(null),
    };

    registerGmailHandlers(factory, mockServices);
  });

  // =========================================================================
  // Core validation: undefined params must fail for z.object({}) schemas
  // This is the EXACT bug that was in useIntegrationStatus.ts
  // =========================================================================
  describe('undefined params rejection (the disconnect bug)', () => {
    const emptyObjectChannels = [
      'gmail:getStatus',
      'gmail:startOAuth',
      'gmail:disconnect',
      'gmail:getUserProfile',
      'gmail:refreshToken',
      'gmail:forceReloadCredentials',
    ];

    for (const channel of emptyObjectChannels) {
      it(`${channel} should REJECT undefined params`, async () => {
        const config = registeredHandlers.get(channel)!;
        expect(config).toBeDefined();

        const result = await invokeWithValidation(config, undefined);

        expect(result.success).toBe(false);
        expect(result.code).toBe('VALIDATION_ERROR');
        expect(result.error).toContain('Invalid request parameters');
      });

      it(`${channel} should ACCEPT empty object {}`, async () => {
        const config = registeredHandlers.get(channel)!;

        const result = await invokeWithValidation(config, {});

        expect(result.success).toBe(true);
      });
    }
  });

  // =========================================================================
  // Parameterized schemas: valid and invalid inputs
  // =========================================================================
  describe('gmail:completeOAuth schema validation', () => {
    it('should REJECT undefined params', async () => {
      const config = registeredHandlers.get('gmail:completeOAuth')!;
      const result = await invokeWithValidation(config, undefined);

      expect(result.success).toBe(false);
      expect(result.code).toBe('VALIDATION_ERROR');
    });

    it('should REJECT empty object (missing required fields)', async () => {
      const config = registeredHandlers.get('gmail:completeOAuth')!;
      const result = await invokeWithValidation(config, {});

      expect(result.success).toBe(false);
      expect(result.code).toBe('VALIDATION_ERROR');
      expect(result.error).toContain('code');
    });

    it('should REJECT missing state field', async () => {
      const config = registeredHandlers.get('gmail:completeOAuth')!;
      const result = await invokeWithValidation(config, { code: 'auth-code' });

      expect(result.success).toBe(false);
      expect(result.code).toBe('VALIDATION_ERROR');
      expect(result.error).toContain('state');
    });

    it('should REJECT empty code string', async () => {
      const config = registeredHandlers.get('gmail:completeOAuth')!;
      const result = await invokeWithValidation(config, {
        code: '',
        state: 'valid-state',
      });

      expect(result.success).toBe(false);
      expect(result.code).toBe('VALIDATION_ERROR');
    });

    it('should ACCEPT valid code and state', async () => {
      const config = registeredHandlers.get('gmail:completeOAuth')!;
      const result = await invokeWithValidation(config, {
        code: 'auth-code-123',
        state: 'state-abc',
      });

      expect(result.success).toBe(true);
    });
  });

  describe('gmail:getContactSuggestions schema validation', () => {
    it('should REJECT undefined params', async () => {
      const config = registeredHandlers.get('gmail:getContactSuggestions')!;
      const result = await invokeWithValidation(config, undefined);

      expect(result.success).toBe(false);
      expect(result.code).toBe('VALIDATION_ERROR');
    });

    it('should ACCEPT empty object (defaults apply)', async () => {
      const config = registeredHandlers.get('gmail:getContactSuggestions')!;
      const result = await invokeWithValidation(config, {});

      expect(result.success).toBe(true);
    });

    it('should ACCEPT valid limit and offset', async () => {
      const config = registeredHandlers.get('gmail:getContactSuggestions')!;
      const result = await invokeWithValidation(config, {
        limit: 20,
        offset: 5,
      });

      expect(result.success).toBe(true);
    });

    it('should REJECT negative limit', async () => {
      const config = registeredHandlers.get('gmail:getContactSuggestions')!;
      const result = await invokeWithValidation(config, { limit: -1 });

      expect(result.success).toBe(false);
      expect(result.code).toBe('VALIDATION_ERROR');
    });

    it('should REJECT limit exceeding max (100)', async () => {
      const config = registeredHandlers.get('gmail:getContactSuggestions')!;
      const result = await invokeWithValidation(config, { limit: 999 });

      expect(result.success).toBe(false);
      expect(result.code).toBe('VALIDATION_ERROR');
    });

    it('should REJECT negative offset', async () => {
      const config = registeredHandlers.get('gmail:getContactSuggestions')!;
      const result = await invokeWithValidation(config, { offset: -5 });

      expect(result.success).toBe(false);
      expect(result.code).toBe('VALIDATION_ERROR');
    });
  });

  describe('gmail:rejectSuggestion schema validation', () => {
    it('should REJECT undefined params', async () => {
      const config = registeredHandlers.get('gmail:rejectSuggestion')!;
      const result = await invokeWithValidation(config, undefined);

      expect(result.success).toBe(false);
      expect(result.code).toBe('VALIDATION_ERROR');
    });

    it('should REJECT empty object (missing suggestionId)', async () => {
      const config = registeredHandlers.get('gmail:rejectSuggestion')!;
      const result = await invokeWithValidation(config, {});

      expect(result.success).toBe(false);
      expect(result.code).toBe('VALIDATION_ERROR');
      expect(result.error).toContain('suggestionId');
    });

    it('should REJECT empty suggestionId', async () => {
      const config = registeredHandlers.get('gmail:rejectSuggestion')!;
      const result = await invokeWithValidation(config, { suggestionId: '' });

      expect(result.success).toBe(false);
      expect(result.code).toBe('VALIDATION_ERROR');
    });

    it('should ACCEPT valid suggestionId', async () => {
      const config = registeredHandlers.get('gmail:rejectSuggestion')!;
      const result = await invokeWithValidation(config, {
        suggestionId: '550e8400-e29b-41d4-a716-446655440000',
      });

      expect(result.success).toBe(true);
    });

    it('should ACCEPT suggestionId with optional reason', async () => {
      const config = registeredHandlers.get('gmail:rejectSuggestion')!;
      const result = await invokeWithValidation(config, {
        suggestionId: '550e8400-e29b-41d4-a716-446655440000',
        reason: 'not relevant',
      });

      expect(result.success).toBe(true);
    });
  });

  // =========================================================================
  // Schema presence and completeness
  // =========================================================================
  describe('all handlers have schemas', () => {
    it('every registered Gmail handler should have a Zod schema', () => {
      const handlersWithoutSchema: string[] = [];

      registeredHandlers.forEach((config, channel) => {
        if (!config.schema) {
          handlersWithoutSchema.push(channel);
        }
      });

      expect(handlersWithoutSchema).toEqual([]);
    });
  });

  // =========================================================================
  // Schema strictness: extra unknown fields
  // =========================================================================
  describe('extra fields handling', () => {
    it('gmail:getStatus should strip extra fields (z.object strict behavior)', async () => {
      const config = registeredHandlers.get('gmail:getStatus')!;
      // z.object({}) strips extra fields by default
      const result = await invokeWithValidation(config, {
        unexpectedField: 'should-be-stripped',
      });

      // Should still succeed — z.object({}) strips unknowns by default
      expect(result.success).toBe(true);
    });

    it('gmail:completeOAuth should strip extra fields but keep required', async () => {
      const config = registeredHandlers.get('gmail:completeOAuth')!;
      const result = await invokeWithValidation(config, {
        code: 'valid-code',
        state: 'valid-state',
        extraField: 'should-be-stripped',
      });

      expect(result.success).toBe(true);
    });
  });

  // =========================================================================
  // Type coercion edge cases
  // =========================================================================
  describe('type coercion edge cases', () => {
    it('gmail:getContactSuggestions should REJECT string limit', async () => {
      const config = registeredHandlers.get('gmail:getContactSuggestions')!;
      const result = await invokeWithValidation(config, { limit: 'ten' });

      expect(result.success).toBe(false);
      expect(result.code).toBe('VALIDATION_ERROR');
    });

    it('gmail:completeOAuth should REJECT numeric code (expects string)', async () => {
      const config = registeredHandlers.get('gmail:completeOAuth')!;
      const result = await invokeWithValidation(config, {
        code: 12345,
        state: 'valid-state',
      });

      expect(result.success).toBe(false);
      expect(result.code).toBe('VALIDATION_ERROR');
    });

    it('gmail:disconnect should REJECT null params', async () => {
      const config = registeredHandlers.get('gmail:disconnect')!;
      const result = await invokeWithValidation(config, null);

      expect(result.success).toBe(false);
      expect(result.code).toBe('VALIDATION_ERROR');
    });

    it('gmail:disconnect should REJECT string params', async () => {
      const config = registeredHandlers.get('gmail:disconnect')!;
      const result = await invokeWithValidation(config, 'invalid');

      expect(result.success).toBe(false);
      expect(result.code).toBe('VALIDATION_ERROR');
    });

    it('gmail:disconnect should REJECT number params', async () => {
      const config = registeredHandlers.get('gmail:disconnect')!;
      const result = await invokeWithValidation(config, 42);

      expect(result.success).toBe(false);
      expect(result.code).toBe('VALIDATION_ERROR');
    });

    it('gmail:disconnect should REJECT array params', async () => {
      const config = registeredHandlers.get('gmail:disconnect')!;
      const result = await invokeWithValidation(config, []);

      expect(result.success).toBe(false);
      expect(result.code).toBe('VALIDATION_ERROR');
    });
  });

  // =========================================================================
  // Standalone schema validation (no handler execution)
  // Verifies schemas.gmail.* independently of handler registration
  // =========================================================================
  describe('standalone schema validation (schemas.gmail.*)', () => {
    it('gmailDisconnectSchema rejects undefined', () => {
      const result = schemas.gmail.disconnect.safeParse(undefined);
      expect(result.success).toBe(false);
    });

    it('gmailDisconnectSchema accepts {}', () => {
      const result = schemas.gmail.disconnect.safeParse({});
      expect(result.success).toBe(true);
    });

    it('gmailGetStatusSchema rejects undefined', () => {
      const result = schemas.gmail.getStatus.safeParse(undefined);
      expect(result.success).toBe(false);
    });

    it('gmailStartOAuthSchema rejects undefined', () => {
      const result = schemas.gmail.startOAuth.safeParse(undefined);
      expect(result.success).toBe(false);
    });

    it('gmailRefreshTokenSchema rejects undefined', () => {
      const result = schemas.gmail.refreshToken.safeParse(undefined);
      expect(result.success).toBe(false);
    });

    it('gmailForceReloadCredentialsSchema rejects undefined', () => {
      const result = schemas.gmail.forceReloadCredentials.safeParse(undefined);
      expect(result.success).toBe(false);
    });

    it('gmailGetUserProfileSchema rejects undefined', () => {
      const result = schemas.gmail.getUserProfile.safeParse(undefined);
      expect(result.success).toBe(false);
    });

    it('gmailCallbackSchema requires code and state', () => {
      expect(schemas.gmail.callback.safeParse({}).success).toBe(false);
      expect(schemas.gmail.callback.safeParse({ code: 'x' }).success).toBe(
        false
      );
      expect(schemas.gmail.callback.safeParse({ state: 'y' }).success).toBe(
        false
      );
      expect(
        schemas.gmail.callback.safeParse({ code: 'x', state: 'y' }).success
      ).toBe(true);
    });

    it('gmailGetContactSuggestionsSchema applies defaults', () => {
      const result = schemas.gmail.getContactSuggestions.safeParse({});
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.limit).toBe(10);
        expect(result.data.offset).toBe(0);
      }
    });

    it('gmailRejectSuggestionSchema requires suggestionId', () => {
      expect(schemas.gmail.rejectSuggestion.safeParse({}).success).toBe(false);
      expect(
        schemas.gmail.rejectSuggestion.safeParse({
          suggestionId: '550e8400-e29b-41d4-a716-446655440000',
        }).success
      ).toBe(true);
    });
  });
});
