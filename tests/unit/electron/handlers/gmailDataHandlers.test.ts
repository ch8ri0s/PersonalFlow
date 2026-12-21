// SPDX-License-Identifier: EUPL-1.2
/**
 * Unit tests for Gmail Data IPC Handlers
 * Covers: gmail:getContactSuggestions, gmail:rejectSuggestion,
 *         gmail:getRecentEmails, gmail:getUpcomingEvents
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { registerGmailDataHandlers } from '../../../../src/plugins/gmail/handlers/gmailDataHandlers';
import type { IPCHandlerFactory } from '../../../../src/electron/handlers/ipcHandlerFactory';
import type { Services } from '../../../../src/types/serviceManager';
import {
  CONSENT_REQUIRED_CODE,
  CONSENT_UNAVAILABLE_CODE,
} from '../../../../src/services/kg/privacy/consentInterlock';

// Mock logger
vi.mock('../../../../src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

// Mock gmailApiClient
vi.mock('../../../../src/plugins/gmail/services/gmailApiClient', () => ({
  fetchRecentEmails: vi.fn(),
  fetchUpcomingEvents: vi.fn(),
}));

// Hoist the shared dismissSuggestion mock so it is available inside vi.mock factory
const { mockDismissSuggestion, MockSuggestionApprovalService } = vi.hoisted(
  () => {
    const mockDismissSuggestion = vi.fn();
    class MockSuggestionApprovalService {
      dismissSuggestion = mockDismissSuggestion;
    }
    return { mockDismissSuggestion, MockSuggestionApprovalService };
  }
);

// Mock SuggestionApprovalService using a real class so `new` works correctly.
vi.mock(
  '../../../../src/services/kg/workflows/SuggestionApprovalService',
  () => ({
    SuggestionApprovalService: MockSuggestionApprovalService,
  })
);

import {
  fetchRecentEmails,
  fetchUpcomingEvents,
} from '../../../../src/plugins/gmail/services/gmailApiClient';

describe('gmailDataHandlers', () => {
  let mockFactory: IPCHandlerFactory;
  let mockServices: Partial<Services>;
  let registeredHandlers: Map<string, any>;

  const mockSuggestionRepository = {
    findWithOptions: vi.fn(),
  };

  const mockGmailService = {
    getValidAccessToken: vi.fn(),
  };

  const mockKgEntityService = {
    queryEntities: vi.fn(),
  };

  const mockDb = {} as any;

  beforeEach(() => {
    vi.clearAllMocks();

    registeredHandlers = new Map();

    mockFactory = {
      register: vi.fn().mockImplementation((config: any) => {
        registeredHandlers.set(config.channel, config);
      }),
    } as any;

    mockServices = {
      db: mockDb,
      suggestionRepository: mockSuggestionRepository as any,
      gmailService: mockGmailService as any,
      kgEntityService: mockKgEntityService as any,
      kgRelationshipService: null,
    };

    registerGmailDataHandlers(mockFactory, mockServices as Services);
  });

  // ---------------------------------------------------------------------------
  // Handler registration
  // ---------------------------------------------------------------------------

  describe('handler registration', () => {
    it('should register all 4 gmail data handlers', () => {
      expect(mockFactory.register).toHaveBeenCalledTimes(4);
    });

    it('should register gmail:getContactSuggestions', () => {
      expect(registeredHandlers.has('gmail:getContactSuggestions')).toBe(true);
    });

    it('should register gmail:rejectSuggestion', () => {
      expect(registeredHandlers.has('gmail:rejectSuggestion')).toBe(true);
    });

    it('should register gmail:getRecentEmails', () => {
      expect(registeredHandlers.has('gmail:getRecentEmails')).toBe(true);
    });

    it('should register gmail:getUpcomingEvents', () => {
      expect(registeredHandlers.has('gmail:getUpcomingEvents')).toBe(true);
    });

    it.each([
      ['gmail:getContactSuggestions', { maxRequests: 30, windowMs: 60000 }],
      ['gmail:rejectSuggestion', { maxRequests: 20, windowMs: 60000 }],
      ['gmail:getRecentEmails', { maxRequests: 10, windowMs: 60000 }],
      ['gmail:getUpcomingEvents', { maxRequests: 10, windowMs: 60000 }],
    ])('%s should have correct rate limit', (channel, expectedRateLimit) => {
      const handler = registeredHandlers.get(channel);
      expect(handler.rateLimit).toEqual(expectedRateLimit);
    });

    it.each([
      'gmail:getContactSuggestions',
      'gmail:rejectSuggestion',
      'gmail:getRecentEmails',
      'gmail:getUpcomingEvents',
    ])('%s should have a Zod schema', (channel) => {
      const handler = registeredHandlers.get(channel);
      expect(handler.schema).toBeDefined();
      expect(handler.schema.parse).toBeTypeOf('function');
    });
  });

  // ---------------------------------------------------------------------------
  // gmail:getContactSuggestions
  // ---------------------------------------------------------------------------

  describe('gmail:getContactSuggestions', () => {
    it('should return pending contact suggestions ordered by confidence', async () => {
      const handler = registeredHandlers.get('gmail:getContactSuggestions');
      const fakeSuggestions = [
        { id: 'sug-1', suggestionType: 'contact', confidence: 0.9 },
        { id: 'sug-2', suggestionType: 'contact', confidence: 0.7 },
      ];
      mockSuggestionRepository.findWithOptions.mockResolvedValue(
        fakeSuggestions
      );

      const result = await handler.handler({ limit: 10, offset: 0 });

      expect(result.success).toBe(true);
      expect(result.data).toEqual(fakeSuggestions);
      expect(mockSuggestionRepository.findWithOptions).toHaveBeenCalledWith({
        status: 'pending',
        suggestionType: 'contact',
        sourceContext: 'gmail_scan',
        limit: 10,
        offset: 0,
        orderBy: 'confidence',
        orderDirection: 'DESC',
      });
    });

    it('should pass limit and offset params to repository', async () => {
      const handler = registeredHandlers.get('gmail:getContactSuggestions');
      mockSuggestionRepository.findWithOptions.mockResolvedValue([]);

      await handler.handler({ limit: 5, offset: 20 });

      expect(mockSuggestionRepository.findWithOptions).toHaveBeenCalledWith(
        expect.objectContaining({ limit: 5, offset: 20 })
      );
    });

    it('should return empty data array when suggestionRepository is null', async () => {
      // Re-register with no suggestionRepository
      registeredHandlers.clear();
      const servicesWithout = {
        ...mockServices,
        suggestionRepository: null,
      } as any;
      registerGmailDataHandlers(mockFactory, servicesWithout);

      const handler = registeredHandlers.get('gmail:getContactSuggestions');
      const result = await handler.handler({ limit: 10, offset: 0 });

      expect(result.success).toBe(true);
      expect(result.data).toEqual([]);
      expect(mockSuggestionRepository.findWithOptions).not.toHaveBeenCalled();
    });

    it('should return empty data array when suggestionRepository is undefined', async () => {
      registeredHandlers.clear();
      const servicesWithout = {
        ...mockServices,
        suggestionRepository: undefined,
      } as any;
      registerGmailDataHandlers(mockFactory, servicesWithout);

      const handler = registeredHandlers.get('gmail:getContactSuggestions');
      const result = await handler.handler({ limit: 10, offset: 0 });

      expect(result.success).toBe(true);
      expect(result.data).toEqual([]);
    });

    it('should return empty array when repository returns no results', async () => {
      const handler = registeredHandlers.get('gmail:getContactSuggestions');
      mockSuggestionRepository.findWithOptions.mockResolvedValue([]);

      const result = await handler.handler({ limit: 10, offset: 0 });

      expect(result.success).toBe(true);
      expect(result.data).toEqual([]);
    });
  });

  // ---------------------------------------------------------------------------
  // gmail:rejectSuggestion
  // ---------------------------------------------------------------------------

  describe('gmail:rejectSuggestion', () => {
    beforeEach(() => {
      mockDismissSuggestion.mockReset();
    });

    it('should dismiss suggestion via SuggestionApprovalService', async () => {
      const handler = registeredHandlers.get('gmail:rejectSuggestion');
      mockDismissSuggestion.mockResolvedValue({ success: true });

      const result = await handler.handler(
        { suggestionId: 'sug-123', reason: 'not_relevant' },
        undefined,
        { userId: 'user-42' }
      );

      expect(result.success).toBe(true);
      expect(mockDismissSuggestion).toHaveBeenCalledWith('sug-123', 'user-42');
    });

    it('should fall back to "system" userId when context is missing', async () => {
      const handler = registeredHandlers.get('gmail:rejectSuggestion');
      mockDismissSuggestion.mockResolvedValue({ success: true });

      await handler.handler(
        { suggestionId: 'sug-123' },
        undefined,
        undefined // no context
      );

      expect(mockDismissSuggestion).toHaveBeenCalledWith('sug-123', 'system');
    });

    it('should fall back to "system" when context.userId is falsy', async () => {
      const handler = registeredHandlers.get('gmail:rejectSuggestion');
      mockDismissSuggestion.mockResolvedValue({ success: true });

      await handler.handler({ suggestionId: 'sug-123' }, undefined, {
        userId: '',
      });

      expect(mockDismissSuggestion).toHaveBeenCalledWith('sug-123', 'system');
    });

    it('should return error when db is not available', async () => {
      registeredHandlers.clear();
      const servicesWithout = { ...mockServices, db: null } as any;
      registerGmailDataHandlers(mockFactory, servicesWithout);

      const handler = registeredHandlers.get('gmail:rejectSuggestion');
      const result = await handler.handler(
        { suggestionId: 'sug-123' },
        undefined,
        undefined
      );

      expect(result.success).toBe(false);
      expect(result.error).toBe('Suggestion service not available');
    });

    it('should return error when kgEntityService is not available', async () => {
      registeredHandlers.clear();
      const servicesWithout = { ...mockServices, kgEntityService: null } as any;
      registerGmailDataHandlers(mockFactory, servicesWithout);

      const handler = registeredHandlers.get('gmail:rejectSuggestion');
      const result = await handler.handler(
        { suggestionId: 'sug-123' },
        undefined,
        undefined
      );

      expect(result.success).toBe(false);
      expect(result.error).toBe('Suggestion service not available');
    });

    it('should propagate the result from dismissSuggestion', async () => {
      const handler = registeredHandlers.get('gmail:rejectSuggestion');
      const dismissResult = { success: false, error: 'Suggestion not found' };
      mockDismissSuggestion.mockResolvedValue(dismissResult);

      const result = await handler.handler(
        { suggestionId: 'sug-999' },
        undefined,
        { userId: 'user-1' }
      );

      expect(result).toEqual(dismissResult);
    });

    it('should blocklist the suggestion by routing through SuggestionApprovalService', async () => {
      // The handler must call dismissSuggestion on the approval service, which
      // is the mechanism that writes to the blocklist in SuggestionApprovalService.
      const handler = registeredHandlers.get('gmail:rejectSuggestion');
      mockDismissSuggestion.mockResolvedValue({ success: true });

      await handler.handler(
        { suggestionId: 'sug-blocklist', reason: 'spam' },
        undefined,
        { userId: 'user-1' }
      );

      // dismissSuggestion is invoked — this verifies the blocklist path is exercised
      expect(mockDismissSuggestion).toHaveBeenCalledTimes(1);
      expect(mockDismissSuggestion).toHaveBeenCalledWith(
        'sug-blocklist',
        'user-1'
      );
    });
  });

  // ---------------------------------------------------------------------------
  // gmail:getRecentEmails
  // ---------------------------------------------------------------------------

  describe('gmail:getRecentEmails', () => {
    const fakeIntegration = { id: 'integration-1', type: 'Integration' };
    const fakeToken = 'oauth-access-token';

    beforeEach(() => {
      mockKgEntityService.queryEntities.mockResolvedValue({
        success: true,
        data: { entities: [fakeIntegration] },
      });
      mockGmailService.getValidAccessToken.mockResolvedValue({
        success: true,
        data: fakeToken,
      });
    });

    it('should return recent emails for a valid Gmail integration', async () => {
      const handler = registeredHandlers.get('gmail:getRecentEmails');
      const fakeEmails = [
        { id: 'email-1', subject: 'Hello', from: 'alice@example.com' },
        { id: 'email-2', subject: 'World', from: 'bob@example.com' },
      ];
      vi.mocked(fetchRecentEmails).mockResolvedValue(fakeEmails as any);

      const result = await handler.handler({ limit: 10 });

      expect(result.success).toBe(true);
      expect(result.data).toEqual(fakeEmails);
      expect(fetchRecentEmails).toHaveBeenCalledWith(fakeToken, 10);
    });

    it('should query entities for gmail Integration type', async () => {
      const handler = registeredHandlers.get('gmail:getRecentEmails');
      vi.mocked(fetchRecentEmails).mockResolvedValue([]);

      await handler.handler({ limit: 5 });

      expect(mockKgEntityService.queryEntities).toHaveBeenCalledWith({
        type: 'Integration',
        properties: { provider: 'gmail' },
      });
    });

    it('should get token for the found integration id', async () => {
      const handler = registeredHandlers.get('gmail:getRecentEmails');
      vi.mocked(fetchRecentEmails).mockResolvedValue([]);

      await handler.handler({ limit: 5 });

      expect(mockGmailService.getValidAccessToken).toHaveBeenCalledWith(
        'integration-1'
      );
    });

    it('should return error when gmailService is not available', async () => {
      registeredHandlers.clear();
      const servicesWithout = { ...mockServices, gmailService: null } as any;
      registerGmailDataHandlers(mockFactory, servicesWithout);

      const handler = registeredHandlers.get('gmail:getRecentEmails');
      const result = await handler.handler({ limit: 10 });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Gmail service not available');
    });

    it('should return error when no Gmail integration is found', async () => {
      const handler = registeredHandlers.get('gmail:getRecentEmails');
      mockKgEntityService.queryEntities.mockResolvedValue({
        success: true,
        data: { entities: [] },
      });

      const result = await handler.handler({ limit: 10 });

      expect(result.success).toBe(false);
      expect(result.error).toBe('No Gmail integration found');
    });

    it('should return error when queryEntities fails', async () => {
      const handler = registeredHandlers.get('gmail:getRecentEmails');
      mockKgEntityService.queryEntities.mockResolvedValue({ success: false });

      const result = await handler.handler({ limit: 10 });

      expect(result.success).toBe(false);
      expect(result.error).toBe('No Gmail integration found');
    });

    it('should return error when kgEntityService is absent', async () => {
      registeredHandlers.clear();
      const servicesWithout = { ...mockServices, kgEntityService: null } as any;
      registerGmailDataHandlers(mockFactory, servicesWithout);

      const handler = registeredHandlers.get('gmail:getRecentEmails');
      const result = await handler.handler({ limit: 10 });

      // queryEntities is optional-chained so result is falsy → no integration found
      expect(result.success).toBe(false);
      expect(result.error).toBe('No Gmail integration found');
    });

    it('should return error when getValidAccessToken fails', async () => {
      const handler = registeredHandlers.get('gmail:getRecentEmails');
      mockGmailService.getValidAccessToken.mockResolvedValue({
        success: false,
        data: null,
      });

      const result = await handler.handler({ limit: 10 });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Failed to get access token');
    });

    it('should return error when token data is null even with success flag', async () => {
      const handler = registeredHandlers.get('gmail:getRecentEmails');
      mockGmailService.getValidAccessToken.mockResolvedValue({
        success: true,
        data: null,
      });

      const result = await handler.handler({ limit: 10 });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Failed to get access token');
    });

    it('should return error message from Error instance on fetch failure', async () => {
      const handler = registeredHandlers.get('gmail:getRecentEmails');
      vi.mocked(fetchRecentEmails).mockRejectedValue(
        new Error('Network timeout')
      );

      const result = await handler.handler({ limit: 10 });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Network timeout');
    });

    it('should return fallback error message for non-Error throws', async () => {
      const handler = registeredHandlers.get('gmail:getRecentEmails');
      vi.mocked(fetchRecentEmails).mockRejectedValue('something went wrong');

      const result = await handler.handler({ limit: 10 });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Failed to fetch recent emails');
    });
  });

  // ---------------------------------------------------------------------------
  // gmail:getUpcomingEvents
  // ---------------------------------------------------------------------------

  describe('gmail:getUpcomingEvents', () => {
    const fakeIntegration = { id: 'integration-2', type: 'Integration' };
    const fakeToken = 'calendar-access-token';

    beforeEach(() => {
      mockKgEntityService.queryEntities.mockResolvedValue({
        success: true,
        data: { entities: [fakeIntegration] },
      });
      mockGmailService.getValidAccessToken.mockResolvedValue({
        success: true,
        data: fakeToken,
      });
    });

    it('should return upcoming calendar events for a valid integration', async () => {
      const handler = registeredHandlers.get('gmail:getUpcomingEvents');
      const fakeEvents = [
        { id: 'event-1', summary: 'Standup', start: '2026-03-15T10:00:00Z' },
        { id: 'event-2', summary: 'Review', start: '2026-03-15T14:00:00Z' },
      ];
      vi.mocked(fetchUpcomingEvents).mockResolvedValue(fakeEvents as any);

      const result = await handler.handler({ limit: 5 });

      expect(result.success).toBe(true);
      expect(result.data).toEqual(fakeEvents);
      expect(fetchUpcomingEvents).toHaveBeenCalledWith(fakeToken, 5);
    });

    it('should query entities for gmail Integration type', async () => {
      const handler = registeredHandlers.get('gmail:getUpcomingEvents');
      vi.mocked(fetchUpcomingEvents).mockResolvedValue([]);

      await handler.handler({ limit: 3 });

      expect(mockKgEntityService.queryEntities).toHaveBeenCalledWith({
        type: 'Integration',
        properties: { provider: 'gmail' },
      });
    });

    it('should get token for the found integration id', async () => {
      const handler = registeredHandlers.get('gmail:getUpcomingEvents');
      vi.mocked(fetchUpcomingEvents).mockResolvedValue([]);

      await handler.handler({ limit: 3 });

      expect(mockGmailService.getValidAccessToken).toHaveBeenCalledWith(
        'integration-2'
      );
    });

    it('should return error when gmailService is not available', async () => {
      registeredHandlers.clear();
      const servicesWithout = { ...mockServices, gmailService: null } as any;
      registerGmailDataHandlers(mockFactory, servicesWithout);

      const handler = registeredHandlers.get('gmail:getUpcomingEvents');
      const result = await handler.handler({ limit: 5 });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Gmail service not available');
    });

    it('should return error when no Gmail integration is found', async () => {
      const handler = registeredHandlers.get('gmail:getUpcomingEvents');
      mockKgEntityService.queryEntities.mockResolvedValue({
        success: true,
        data: { entities: [] },
      });

      const result = await handler.handler({ limit: 5 });

      expect(result.success).toBe(false);
      expect(result.error).toBe('No Gmail integration found');
    });

    it('should return error when queryEntities fails', async () => {
      const handler = registeredHandlers.get('gmail:getUpcomingEvents');
      mockKgEntityService.queryEntities.mockResolvedValue({ success: false });

      const result = await handler.handler({ limit: 5 });

      expect(result.success).toBe(false);
      expect(result.error).toBe('No Gmail integration found');
    });

    it('should return error when getValidAccessToken fails', async () => {
      const handler = registeredHandlers.get('gmail:getUpcomingEvents');
      mockGmailService.getValidAccessToken.mockResolvedValue({
        success: false,
        data: null,
      });

      const result = await handler.handler({ limit: 5 });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Failed to get access token');
    });

    it('should return error when token is null despite success flag', async () => {
      const handler = registeredHandlers.get('gmail:getUpcomingEvents');
      mockGmailService.getValidAccessToken.mockResolvedValue({
        success: true,
        data: null,
      });

      const result = await handler.handler({ limit: 5 });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Failed to get access token');
    });

    it('should return error message from Error instance on fetch failure', async () => {
      const handler = registeredHandlers.get('gmail:getUpcomingEvents');
      vi.mocked(fetchUpcomingEvents).mockRejectedValue(
        new Error('Calendar API unavailable')
      );

      const result = await handler.handler({ limit: 5 });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Calendar API unavailable');
    });

    it('should return fallback error message for non-Error throws', async () => {
      const handler = registeredHandlers.get('gmail:getUpcomingEvents');
      vi.mocked(fetchUpcomingEvents).mockRejectedValue('unexpected failure');

      const result = await handler.handler({ limit: 5 });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Failed to fetch calendar events');
    });
  });

  it.each([
    ['gmail:getRecentEmails', CONSENT_REQUIRED_CODE],
    ['gmail:getRecentEmails', CONSENT_UNAVAILABLE_CODE],
    ['gmail:getUpcomingEvents', CONSENT_REQUIRED_CODE],
    ['gmail:getUpcomingEvents', CONSENT_UNAVAILABLE_CODE],
  ])(
    '%s preserves the production token refusal code %s',
    async (channel, code) => {
      mockGmailService.getValidAccessToken.mockResolvedValue({
        success: false,
        error: 'refused',
        code,
      });

      const result = await registeredHandlers
        .get(channel)
        .handler({ limit: 5 });

      expect(result).toMatchObject({ success: false, error: 'refused', code });
    }
  );
});
