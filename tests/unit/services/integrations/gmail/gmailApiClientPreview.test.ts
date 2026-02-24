/**
 * Tests for Gmail API Client Preview Functions
 * Story 5.8: Gmail & Calendar Connection Preview
 *
 * Tests fetchRecentEmails() and fetchUpcomingEvents() which provide
 * live Gmail/Calendar data for the connection health check UI.
 */
import { describe, it, expect, vi, beforeEach, afterAll } from 'vitest';

// Mock node-fetch before importing the module under test
vi.mock('node-fetch', () => ({
  default: vi.fn(),
}));

import fetch from 'node-fetch';
import {
  fetchRecentEmails,
  fetchUpcomingEvents,
} from '../../../../../src/services/kg/integrations/gmailApiClient';

const mockFetch = vi.mocked(fetch);

/**
 * Helper to create a mock Response object
 */
function mockResponse(body: unknown, status = 200, statusText = 'OK') {
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText,
    json: vi.fn().mockResolvedValue(body),
  } as any;
}

describe('fetchRecentEmails', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('should throw when access token is empty', async () => {
    await expect(fetchRecentEmails('')).rejects.toThrow(
      'Invalid access token: token must be a non-empty string'
    );
  });

  it('should throw when access token is not a string', async () => {
    await expect(fetchRecentEmails(null as any)).rejects.toThrow(
      'Invalid access token: token must be a non-empty string'
    );
  });

  it('should return empty array when no messages exist', async () => {
    mockFetch.mockResolvedValueOnce(
      mockResponse({ messages: [] })
    );

    const result = await fetchRecentEmails('valid-token');

    expect(result).toEqual([]);
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it('should return empty array when messages field is missing', async () => {
    mockFetch.mockResolvedValueOnce(
      mockResponse({})
    );

    const result = await fetchRecentEmails('valid-token');

    expect(result).toEqual([]);
  });

  it('should fetch message list with correct limit parameter', async () => {
    mockFetch.mockResolvedValueOnce(
      mockResponse({ messages: [] })
    );

    await fetchRecentEmails('valid-token', 3);

    const calledUrl = mockFetch.mock.calls[0][0] as string;
    expect(calledUrl).toContain('maxResults=3');
  });

  it('should use default limit of 5', async () => {
    mockFetch.mockResolvedValueOnce(
      mockResponse({ messages: [] })
    );

    await fetchRecentEmails('valid-token');

    const calledUrl = mockFetch.mock.calls[0][0] as string;
    expect(calledUrl).toContain('maxResults=5');
  });

  it('should pass authorization header', async () => {
    mockFetch.mockResolvedValueOnce(
      mockResponse({ messages: [] })
    );

    await fetchRecentEmails('my-token-123');

    const calledOptions = mockFetch.mock.calls[0][1] as any;
    expect(calledOptions.headers.Authorization).toBe('Bearer my-token-123');
  });

  it('should fetch metadata for each message and return EmailSnippet[]', async () => {
    // First call: message list
    mockFetch.mockResolvedValueOnce(
      mockResponse({
        messages: [{ id: 'msg-1' }, { id: 'msg-2' }],
      })
    );

    // Second and third calls: metadata for each message
    mockFetch
      .mockResolvedValueOnce(
        mockResponse({
          id: 'msg-1',
          payload: {
            headers: [
              { name: 'Subject', value: 'Hello World' },
              { name: 'From', value: 'alice@example.com' },
              { name: 'Date', value: 'Mon, 10 Feb 2026 10:00:00 +0000' },
            ],
          },
        })
      )
      .mockResolvedValueOnce(
        mockResponse({
          id: 'msg-2',
          payload: {
            headers: [
              { name: 'Subject', value: 'Meeting Tomorrow' },
              { name: 'From', value: 'bob@example.com' },
              { name: 'Date', value: 'Tue, 11 Feb 2026 14:30:00 +0000' },
            ],
          },
        })
      );

    const result = await fetchRecentEmails('valid-token', 2);

    expect(result).toHaveLength(2);
    expect(result[0]).toEqual({
      id: 'msg-1',
      subject: 'Hello World',
      from: 'alice@example.com',
      date: 'Mon, 10 Feb 2026 10:00:00 +0000',
    });
    expect(result[1]).toEqual({
      id: 'msg-2',
      subject: 'Meeting Tomorrow',
      from: 'bob@example.com',
      date: 'Tue, 11 Feb 2026 14:30:00 +0000',
    });
  });

  it('should handle missing Subject header with fallback', async () => {
    mockFetch.mockResolvedValueOnce(
      mockResponse({ messages: [{ id: 'msg-no-subject' }] })
    );

    mockFetch.mockResolvedValueOnce(
      mockResponse({
        id: 'msg-no-subject',
        payload: {
          headers: [
            { name: 'From', value: 'sender@example.com' },
            { name: 'Date', value: 'Wed, 12 Feb 2026 09:00:00 +0000' },
          ],
        },
      })
    );

    const result = await fetchRecentEmails('valid-token', 1);

    expect(result[0].subject).toBe('(No subject)');
  });

  it('should use internalDate when Date header is missing', async () => {
    const internalDateMs = '1707728400000'; // some epoch ms
    mockFetch.mockResolvedValueOnce(
      mockResponse({ messages: [{ id: 'msg-no-date' }] })
    );

    mockFetch.mockResolvedValueOnce(
      mockResponse({
        id: 'msg-no-date',
        internalDate: internalDateMs,
        payload: {
          headers: [
            { name: 'Subject', value: 'No date header' },
            { name: 'From', value: 'sender@example.com' },
          ],
        },
      })
    );

    const result = await fetchRecentEmails('valid-token', 1);

    expect(result[0].date).toBe(new Date(parseInt(internalDateMs, 10)).toISOString());
  });

  it('should skip messages that fail to fetch metadata', async () => {
    mockFetch.mockResolvedValueOnce(
      mockResponse({ messages: [{ id: 'msg-ok' }, { id: 'msg-fail' }] })
    );

    // First message succeeds
    mockFetch.mockResolvedValueOnce(
      mockResponse({
        id: 'msg-ok',
        payload: {
          headers: [
            { name: 'Subject', value: 'Good email' },
            { name: 'From', value: 'good@example.com' },
            { name: 'Date', value: 'Thu, 13 Feb 2026 10:00:00 +0000' },
          ],
        },
      })
    );

    // Second message returns 404 (not ok)
    mockFetch.mockResolvedValueOnce(
      mockResponse(null, 404, 'Not Found')
    );

    const result = await fetchRecentEmails('valid-token', 2);

    expect(result).toHaveLength(1);
    expect(result[0].id).toBe('msg-ok');
  });

  it('should throw rate limit error on message list fetch', async () => {
    mockFetch.mockResolvedValueOnce(
      mockResponse(null, 429, 'Too Many Requests')
    );

    const error = await fetchRecentEmails('valid-token').catch((e) => e);
    expect(error).toBeInstanceOf(Error);
    expect(error.message).toBe('Rate limit exceeded');
    expect((error as any).status).toBe(429);
  });

  it('should throw auth error on 401 at message list level', async () => {
    mockFetch.mockResolvedValueOnce(
      mockResponse(null, 401, 'Unauthorized')
    );

    const error = await fetchRecentEmails('valid-token').catch((e) => e);
    expect(error).toBeInstanceOf(Error);
    expect(error.message).toBe('Authentication expired');
    expect((error as any).status).toBe(401);
  });

  it('should throw generic API error on non-429/401 failure', async () => {
    mockFetch.mockResolvedValueOnce(
      mockResponse(null, 500, 'Internal Server Error')
    );

    await expect(fetchRecentEmails('valid-token')).rejects.toThrow(
      'Gmail API error: 500 Internal Server Error'
    );
  });

  it('should propagate 401 error from metadata fetch', async () => {
    // Message list succeeds
    mockFetch.mockResolvedValueOnce(
      mockResponse({ messages: [{ id: 'msg-1' }] })
    );

    // Metadata fetch returns 401
    mockFetch.mockResolvedValueOnce(
      mockResponse(null, 401, 'Unauthorized')
    );

    const error = await fetchRecentEmails('valid-token', 1).catch((e) => e);
    expect(error).toBeInstanceOf(Error);
    expect(error.message).toBe('Authentication expired');
    expect((error as any).status).toBe(401);
  });

  it('should propagate 429 error from metadata fetch', async () => {
    // Message list succeeds
    mockFetch.mockResolvedValueOnce(
      mockResponse({ messages: [{ id: 'msg-1' }] })
    );

    // Metadata fetch returns 429
    mockFetch.mockResolvedValueOnce(
      mockResponse(null, 429, 'Too Many Requests')
    );

    const error = await fetchRecentEmails('valid-token', 1).catch((e) => e);
    expect(error).toBeInstanceOf(Error);
    expect(error.message).toBe('Rate limit exceeded');
    expect((error as any).status).toBe(429);
  });

  it('should use GMAIL_SCAN_CONFIG.user_id in the API URL', async () => {
    mockFetch.mockResolvedValueOnce(
      mockResponse({ messages: [] })
    );

    await fetchRecentEmails('valid-token');

    const calledUrl = mockFetch.mock.calls[0][0] as string;
    // GMAIL_SCAN_CONFIG.user_id defaults to 'me'
    expect(calledUrl).toContain('/users/me/messages');
  });
});

describe('fetchUpcomingEvents', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Fix Date.now for deterministic timeMin param
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-02-15T12:00:00Z'));
  });

  afterAll(() => {
    vi.useRealTimers();
  });

  it('should throw when access token is empty', async () => {
    await expect(fetchUpcomingEvents('')).rejects.toThrow(
      'Invalid access token: token must be a non-empty string'
    );
  });

  it('should throw when access token is not a string', async () => {
    await expect(fetchUpcomingEvents(undefined as any)).rejects.toThrow(
      'Invalid access token: token must be a non-empty string'
    );
  });

  it('should return empty array when no events exist', async () => {
    mockFetch.mockResolvedValueOnce(
      mockResponse({ items: [] })
    );

    const result = await fetchUpcomingEvents('valid-token');

    expect(result).toEqual([]);
  });

  it('should return empty array when items field is missing', async () => {
    mockFetch.mockResolvedValueOnce(
      mockResponse({})
    );

    const result = await fetchUpcomingEvents('valid-token');

    expect(result).toEqual([]);
  });

  it('should call Calendar API with correct parameters', async () => {
    mockFetch.mockResolvedValueOnce(
      mockResponse({ items: [] })
    );

    await fetchUpcomingEvents('valid-token', 3);

    const calledUrl = mockFetch.mock.calls[0][0] as string;
    expect(calledUrl).toContain('/calendars/primary/events');
    expect(calledUrl).toContain('maxResults=3');
    expect(calledUrl).toContain('singleEvents=true');
    expect(calledUrl).toContain('orderBy=startTime');
    expect(calledUrl).toContain('timeMin=');
  });

  it('should use default limit of 5', async () => {
    mockFetch.mockResolvedValueOnce(
      mockResponse({ items: [] })
    );

    await fetchUpcomingEvents('valid-token');

    const calledUrl = mockFetch.mock.calls[0][0] as string;
    expect(calledUrl).toContain('maxResults=5');
  });

  it('should pass authorization header', async () => {
    mockFetch.mockResolvedValueOnce(
      mockResponse({ items: [] })
    );

    await fetchUpcomingEvents('my-token-456');

    const calledOptions = mockFetch.mock.calls[0][1] as any;
    expect(calledOptions.headers.Authorization).toBe('Bearer my-token-456');
  });

  it('should map calendar events to CalendarEvent[]', async () => {
    mockFetch.mockResolvedValueOnce(
      mockResponse({
        items: [
          {
            id: 'event-1',
            summary: 'Team standup',
            start: { dateTime: '2026-02-16T09:00:00+01:00' },
            end: { dateTime: '2026-02-16T09:15:00+01:00' },
            location: 'Conference Room A',
          },
          {
            id: 'event-2',
            summary: 'Lunch with client',
            start: { dateTime: '2026-02-16T12:00:00+01:00' },
            end: { dateTime: '2026-02-16T13:00:00+01:00' },
          },
        ],
      })
    );

    const result = await fetchUpcomingEvents('valid-token', 2);

    expect(result).toHaveLength(2);
    expect(result[0]).toEqual({
      id: 'event-1',
      summary: 'Team standup',
      start: '2026-02-16T09:00:00+01:00',
      end: '2026-02-16T09:15:00+01:00',
      location: 'Conference Room A',
    });
    expect(result[1]).toEqual({
      id: 'event-2',
      summary: 'Lunch with client',
      start: '2026-02-16T12:00:00+01:00',
      end: '2026-02-16T13:00:00+01:00',
      location: undefined,
    });
  });

  it('should handle all-day events with date instead of dateTime', async () => {
    mockFetch.mockResolvedValueOnce(
      mockResponse({
        items: [
          {
            id: 'event-allday',
            summary: 'Company holiday',
            start: { date: '2026-02-20' },
            end: { date: '2026-02-21' },
          },
        ],
      })
    );

    const result = await fetchUpcomingEvents('valid-token', 1);

    expect(result[0].start).toBe('2026-02-20');
    expect(result[0].end).toBe('2026-02-21');
  });

  it('should handle events with missing summary', async () => {
    mockFetch.mockResolvedValueOnce(
      mockResponse({
        items: [
          {
            id: 'event-no-title',
            start: { dateTime: '2026-02-16T10:00:00Z' },
            end: { dateTime: '2026-02-16T11:00:00Z' },
          },
        ],
      })
    );

    const result = await fetchUpcomingEvents('valid-token', 1);

    expect(result[0].summary).toBe('(No title)');
  });

  it('should throw rate limit error on 429', async () => {
    mockFetch.mockResolvedValueOnce(
      mockResponse(null, 429, 'Too Many Requests')
    );

    const error = await fetchUpcomingEvents('valid-token').catch((e) => e);
    expect(error).toBeInstanceOf(Error);
    expect(error.message).toBe('Rate limit exceeded');
    expect((error as any).status).toBe(429);
  });

  it('should throw 403 error with helpful re-connect message', async () => {
    mockFetch.mockResolvedValueOnce(
      mockResponse(null, 403, 'Forbidden')
    );

    const error = await fetchUpcomingEvents('valid-token').catch((e) => e);
    expect(error).toBeInstanceOf(Error);
    expect(error.message).toBe(
      'Calendar access not authorized. Re-connect Gmail to grant calendar permissions.'
    );
    expect((error as any).status).toBe(403);
  });

  it('should throw generic Calendar API error on other failures', async () => {
    mockFetch.mockResolvedValueOnce(
      mockResponse(null, 500, 'Internal Server Error')
    );

    await expect(fetchUpcomingEvents('valid-token')).rejects.toThrow(
      'Calendar API error: 500 Internal Server Error'
    );
  });
});
