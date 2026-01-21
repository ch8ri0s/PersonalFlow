import { describe, it, expect, vi, beforeEach, afterEach, type MockedObject } from 'vitest';
import { OpikService } from '../../../src/services/kg/integrations/OpikService';
import type { EntityService } from '../../../src/services/kg/EntityServiceFacade';
import type { SettingsService } from '../../../src/types/services';

// Mock logger
vi.mock('../../../src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

// Mock fetch globally
const mockFetch = vi.fn();
global.fetch = mockFetch as any;

describe('OpikService API Integration Tests', () => {
  let opikService: OpikService;
  let mockEntityService: MockedObject<EntityService>;
  let mockSettingsService: MockedObject<SettingsService>;

  beforeEach(async () => {
    // Reset mocks
    vi.clearAllMocks();
    mockFetch.mockReset();

    // Create mock entity service
    mockEntityService = {
      db: {} as any,
      queryEntities: vi.fn().mockResolvedValue({
        success: true,
        data: [{ id: 'consent-1', properties: { consent_type: 'opik_observability', granted: true } }],
      }),
      createEntity: vi.fn().mockResolvedValue({
        success: true,
        data: { id: 'entity-1' },
      }),
    } as any;

    // Create mock settings service
    mockSettingsService = {
      getAll: vi.fn().mockResolvedValue({}),
      get: vi.fn(),
      set: vi.fn(),
    } as any;

    // Create service instance
    opikService = new OpikService(mockEntityService, mockSettingsService);
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe('sendToOpik - Successful Trace Sending', () => {
    it('should successfully send trace to Opik API', async () => {
      // Mock successful API response
      mockFetch.mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ success: true }),
      } as Response);

      // Initialize with API key
      (opikService as any).apiKey = 'test-api-key';
      (opikService as any).endpoint = 'https://test.opik.com';
      (opikService as any).enabled = true;

      // Start and end a trace
      const traceId = await opikService.startTrace('test-operation', { query: 'test' });
      await opikService.endTrace(traceId, { result: 'success' });

      // Verify fetch was called with correct parameters
      expect(mockFetch).toHaveBeenCalledTimes(1);
      expect(mockFetch).toHaveBeenCalledWith(
        'https://test.opik.com/v1/traces',
        expect.objectContaining({
          method: 'POST',
          headers: expect.objectContaining({
            'Authorization': 'Bearer test-api-key',
            'Content-Type': 'application/json',
          }),
        })
      );

      // Verify payload structure
      const callArgs = mockFetch.mock.calls[0];
      const payload = JSON.parse(callArgs[1].body);
      expect(payload).toMatchObject({
        id: expect.any(String),
        project_name: 'PersonalFlow_CRM',
        name: 'test-operation',
        start_time: expect.any(String),
        end_time: expect.any(String),
        input: { query: 'test' },
        output: { result: 'success' },
        tags: ['kg_operation'],
      });
    });

    it('should include error information in trace payload', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ success: true }),
      } as Response);

      (opikService as any).apiKey = 'test-api-key';
      (opikService as any).endpoint = 'https://test.opik.com';
      (opikService as any).enabled = true;

      const traceId = await opikService.startTrace('failed-operation', { query: 'test' });
      await opikService.endTrace(traceId, null, 'Operation failed');

      const callArgs = mockFetch.mock.calls[0];
      const payload = JSON.parse(callArgs[1].body);
      expect(payload.error_info).toBe('Operation failed');
    });
  });

  describe('sendToOpik - Error Handling', () => {
    it('should not send trace when API key is missing', async () => {
      (opikService as any).apiKey = null;
      (opikService as any).endpoint = 'https://test.opik.com';
      (opikService as any).enabled = false;

      const traceId = await opikService.startTrace('test-operation', { query: 'test' });
      await opikService.endTrace(traceId, { result: 'success' });

      expect(mockFetch).not.toHaveBeenCalled();
    });

    it('should handle 401 authentication errors without retry', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 401,
        statusText: 'Unauthorized',
        headers: new Headers(),
        json: async () => ({ error: 'Invalid API key' }),
      } as Response);

      (opikService as any).apiKey = 'invalid-key';
      (opikService as any).endpoint = 'https://test.opik.com';
      (opikService as any).enabled = true;

      const traceId = await opikService.startTrace('test-operation', { query: 'test' });

      // Should throw without retrying
      await expect(async () => {
        await opikService.endTrace(traceId, { result: 'success' });
      }).rejects.toThrow('Opik authentication failed');

      expect(mockFetch).toHaveBeenCalledTimes(1);
    });

    it('should retry on 429 rate limit with backoff', async () => {
      // First attempt: rate limit
      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 429,
        statusText: 'Too Many Requests',
        headers: new Headers({ 'retry-after': '1' }),
        json: async () => ({ error: 'Rate limit exceeded' }),
      } as Response);

      // Second attempt: success
      mockFetch.mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ success: true }),
      } as Response);

      (opikService as any).apiKey = 'test-api-key';
      (opikService as any).endpoint = 'https://test.opik.com';
      (opikService as any).enabled = true;

      const traceId = await opikService.startTrace('test-operation', { query: 'test' });
      await opikService.endTrace(traceId, { result: 'success' });

      // Should have retried once
      expect(mockFetch).toHaveBeenCalledTimes(2);
    });

    it('should retry on 500 server error with exponential backoff', async () => {
      // First two attempts: server error
      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 500,
        statusText: 'Internal Server Error',
        headers: new Headers(),
        json: async () => ({ error: 'Server error' }),
      } as Response);

      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 500,
        statusText: 'Internal Server Error',
        headers: new Headers(),
        json: async () => ({ error: 'Server error' }),
      } as Response);

      // Third attempt: success
      mockFetch.mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ success: true }),
      } as Response);

      (opikService as any).apiKey = 'test-api-key';
      (opikService as any).endpoint = 'https://test.opik.com';
      (opikService as any).enabled = true;

      const traceId = await opikService.startTrace('test-operation', { query: 'test' });
      await opikService.endTrace(traceId, { result: 'success' });

      // Should have retried twice
      expect(mockFetch).toHaveBeenCalledTimes(3);
    });

    it('should throw after exhausting all retries', async () => {
      // All attempts fail with server error
      mockFetch.mockResolvedValue({
        ok: false,
        status: 500,
        statusText: 'Internal Server Error',
        headers: new Headers(),
        json: async () => ({ error: 'Server error' }),
      } as Response);

      (opikService as any).apiKey = 'test-api-key';
      (opikService as any).endpoint = 'https://test.opik.com';
      (opikService as any).enabled = true;

      const traceId = await opikService.startTrace('test-operation', { query: 'test' });

      // Should throw after max retries
      await expect(async () => {
        await opikService.endTrace(traceId, { result: 'success' });
      }).rejects.toThrow();

      // Should have attempted 3 times (MAX_RETRIES)
      expect(mockFetch).toHaveBeenCalledTimes(3);
    });

    it('should not retry on 4xx client errors', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 400,
        statusText: 'Bad Request',
        headers: new Headers(),
        json: async () => ({ error: 'Invalid payload' }),
      } as Response);

      (opikService as any).apiKey = 'test-api-key';
      (opikService as any).endpoint = 'https://test.opik.com';
      (opikService as any).enabled = true;

      const traceId = await opikService.startTrace('test-operation', { query: 'test' });

      await expect(async () => {
        await opikService.endTrace(traceId, { result: 'success' });
      }).rejects.toThrow('Opik API error (400)');

      // Should not retry
      expect(mockFetch).toHaveBeenCalledTimes(1);
    });
  });

  describe('sendToOpik - Payload Transformation', () => {
    it('should correctly transform trace with all fields', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ success: true }),
      } as Response);

      (opikService as any).apiKey = 'test-api-key';
      (opikService as any).endpoint = 'https://test.opik.com';
      (opikService as any).enabled = true;

      const traceId = await opikService.startTrace(
        'complex-operation',
        { query: 'test', params: { limit: 10 } },
        { feature: 'search', version: '1.0' }
      );
      await opikService.endTrace(traceId, { results: [1, 2, 3] });

      const callArgs = mockFetch.mock.calls[0];
      const payload = JSON.parse(callArgs[1].body);

      expect(payload).toMatchObject({
        project_name: 'PersonalFlow_CRM',
        name: 'complex-operation',
        input: { query: 'test', params: { limit: 10 } },
        output: { results: [1, 2, 3] },
        metadata: { feature: 'search', version: '1.0' },
        tags: ['kg_operation'],
      });

      // Verify timestamps are ISO strings
      expect(payload.start_time).toMatch(/^\d{4}-\d{2}-\d{2}T/);
      expect(payload.end_time).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    });

    it('should handle traces with custom tags', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ success: true }),
      } as Response);

      (opikService as any).apiKey = 'test-api-key';
      (opikService as any).endpoint = 'https://test.opik.com';
      (opikService as any).enabled = true;

      const traceId = await opikService.startTrace('test-operation', { query: 'test' });

      // Manually add tags to the trace (simulating internal trace modification)
      const trace = (opikService as any).traces.get(traceId);
      trace.tags = ['kg_operation', 'test', 'search'];

      await opikService.endTrace(traceId, { result: 'success' });

      const callArgs = mockFetch.mock.calls[0];
      const payload = JSON.parse(callArgs[1].body);
      expect(payload.tags).toEqual(['kg_operation', 'test', 'search']);
    });
  });

  describe('sendToOpik - Network Errors', () => {
    it('should retry on network errors', async () => {
      // First attempt: network error
      mockFetch.mockRejectedValueOnce(new TypeError('Failed to fetch'));

      // Second attempt: success
      mockFetch.mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ success: true }),
      } as Response);

      (opikService as any).apiKey = 'test-api-key';
      (opikService as any).endpoint = 'https://test.opik.com';
      (opikService as any).enabled = true;

      const traceId = await opikService.startTrace('test-operation', { query: 'test' });
      await opikService.endTrace(traceId, { result: 'success' });

      expect(mockFetch).toHaveBeenCalledTimes(2);
    });

    it('should throw after max retries on persistent network errors', async () => {
      // All attempts fail with network error
      mockFetch.mockRejectedValue(new TypeError('Failed to fetch'));

      (opikService as any).apiKey = 'test-api-key';
      (opikService as any).endpoint = 'https://test.opik.com';
      (opikService as any).enabled = true;

      const traceId = await opikService.startTrace('test-operation', { query: 'test' });

      await expect(async () => {
        await opikService.endTrace(traceId, { result: 'success' });
      }).rejects.toThrow();

      expect(mockFetch).toHaveBeenCalledTimes(3);
    });
  });
});
