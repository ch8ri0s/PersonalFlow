// SPDX-License-Identifier: EUPL-1.2
/**
 * Unit tests for GoogleCalendarConnector.
 *
 * All Google Calendar API calls are stubbed via a `fetch` mock. The connector's
 * sole collaborator — `oauthService` (an oauth-core token provider) — is a
 * lightweight vi.fn() stub. The connector honours whatever `accountId` it is
 * handed (account discovery is the resolver's job), so there is no entity
 * lookup to stub. No real network, no real DB.
 *
 * Covers:
 *  1. listCalendars() happy path
 *  2. listCalendars() with no obtainable token
 *  3. accountId is forwarded to the token provider
 *  4. pullEvents() initial full sync (null cursor)
 *  5. pullEvents() incremental with syncToken
 *  6. pullEvents() 410 GONE triggers full resync
 *  7. pullEvents() pagination
 *  8. pullEvents() isCancelled mapping
 *  9. pullEvents() all-day event mapping
 * 10. testConnection() returns ok=true on 200
 * 11. testConnection() returns ok=false on 401
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { GoogleCalendarConnector } from '../../../../src/plugins/calendar/connectors/GoogleCalendarConnector';

// ---------------------------------------------------------------------------
// fetch + collaborator stubs
// ---------------------------------------------------------------------------

const mockFetch = vi.fn();

function makeOAuthService(token: string | null = 'tok-abc') {
  return {
    getValidAccessToken: vi.fn(async () =>
      token
        ? { success: true as const, data: token }
        : { success: false as const, error: 'no token' }
    ),
  };
}

function jsonResponse(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText: status === 200 ? 'OK' : 'Error',
    json: async () => body,
  } as unknown as Response;
}

function errorResponse(status: number, statusText = 'Error'): Response {
  return {
    ok: false,
    status,
    statusText,
    json: async () => ({}),
  } as unknown as Response;
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('GoogleCalendarConnector', () => {
  beforeEach(() => {
    mockFetch.mockReset();
    vi.stubGlobal('fetch', mockFetch);
  });

  describe('listCalendars()', () => {
    it('returns mapped calendars on happy path', async () => {
      const connector = new GoogleCalendarConnector({
        oauthService: makeOAuthService('tok-abc'),
      });

      mockFetch.mockResolvedValueOnce(
        jsonResponse({
          items: [
            {
              id: 'cal@group.v.calendar.google.com',
              summary: 'Primary',
              primary: true,
              accessRole: 'owner',
              timeZone: 'Europe/Zurich',
              backgroundColor: '#abcdef',
            },
          ],
        })
      );

      const result = await connector.listCalendars('acct-1');

      expect(result).toHaveLength(1);
      expect(result[0].externalId).toBe('cal@group.v.calendar.google.com');
      expect(result[0].isPrimary).toBe(true);
      expect(result[0].displayName).toBe('Primary');
      expect(result[0].accessRole).toBe('owner');
      expect(result[0].timeZone).toBe('Europe/Zurich');

      // Verify Bearer token was set
      const fetchArgs = mockFetch.mock.calls[0];
      expect(fetchArgs[1]?.headers?.Authorization).toBe('Bearer tok-abc');
    });

    it('returns [] when no access token can be obtained', async () => {
      const connector = new GoogleCalendarConnector({
        oauthService: makeOAuthService(null),
      });

      const result = await connector.listCalendars('acct-1');

      expect(result).toEqual([]);
      // fetch must never fire when the token cannot be resolved
      expect(mockFetch).not.toHaveBeenCalled();
    });

    it('forwards the given accountId to the token provider', async () => {
      const oauthService = makeOAuthService('tok-abc');
      const connector = new GoogleCalendarConnector({ oauthService });

      mockFetch.mockResolvedValueOnce(jsonResponse({ items: [] }));

      await connector.listCalendars('acct-xyz');

      // The connector honours the accountId it is handed rather than looking
      // one up — the resolver decides which account this is.
      expect(oauthService.getValidAccessToken).toHaveBeenCalledWith('acct-xyz');
    });
  });

  describe('pullEvents()', () => {
    it('initial full sync (null cursor) returns events + nextCursor', async () => {
      const connector = new GoogleCalendarConnector({
        oauthService: makeOAuthService('tok-abc'),
      });

      mockFetch.mockResolvedValueOnce(
        jsonResponse({
          items: [
            {
              id: 'evt-a',
              status: 'confirmed',
              summary: 'Event A',
              start: { dateTime: '2026-05-01T10:00:00Z' },
              end: { dateTime: '2026-05-01T11:00:00Z' },
            },
            {
              id: 'evt-b',
              status: 'confirmed',
              summary: 'Event B',
              start: { dateTime: '2026-05-02T10:00:00Z' },
              end: { dateTime: '2026-05-02T11:00:00Z' },
            },
            {
              id: 'evt-c',
              status: 'confirmed',
              summary: 'Event C',
              start: { dateTime: '2026-05-03T10:00:00Z' },
              end: { dateTime: '2026-05-03T11:00:00Z' },
            },
          ],
          nextSyncToken: 'tok-next',
        })
      );

      const result = await connector.pullEvents('acct-1', 'cal-primary', null);

      expect(result.events).toHaveLength(3);
      expect(result.isFullResync).toBe(false);
      expect(result.nextCursor.kind).toBe('google-sync-token');
      if (result.nextCursor.kind === 'google-sync-token') {
        expect(result.nextCursor.token).toBe('tok-next');
      }
    });

    it('full pull never sends orderBy (it suppresses nextSyncToken) and asks for deleted events', async () => {
      const connector = new GoogleCalendarConnector({
        oauthService: makeOAuthService('tok-abc'),
      });

      mockFetch.mockResolvedValueOnce(
        jsonResponse({ items: [], nextSyncToken: 'tok-next' })
      );

      await connector.pullEvents('acct-1', 'cal-primary', null);

      const params = new URL(mockFetch.mock.calls[0][0] as string).searchParams;
      // orderBy=startTime makes Google omit nextSyncToken from the response,
      // which permanently disables incremental sync — it must never come back.
      expect(params.has('orderBy')).toBe(false);
      expect(params.get('showDeleted')).toBe('true');
      expect(params.get('timeMin')).not.toBeNull();
      expect(params.get('singleEvents')).toBe('true');
    });

    it('incremental pull sends neither orderBy nor timeMin alongside syncToken', async () => {
      const connector = new GoogleCalendarConnector({
        oauthService: makeOAuthService('tok-abc'),
      });

      mockFetch.mockResolvedValueOnce(
        jsonResponse({ items: [], nextSyncToken: 'tok-after' })
      );

      await connector.pullEvents('acct-1', 'cal-primary', {
        kind: 'google-sync-token',
        token: 'tok-prev',
      });

      const params = new URL(mockFetch.mock.calls[0][0] as string).searchParams;
      expect(params.get('syncToken')).toBe('tok-prev');
      expect(params.has('orderBy')).toBe(false);
      expect(params.has('timeMin')).toBe(false);
    });

    it('incremental sync forwards syncToken in the URL', async () => {
      const connector = new GoogleCalendarConnector({
        oauthService: makeOAuthService('tok-abc'),
      });

      mockFetch.mockResolvedValueOnce(
        jsonResponse({ items: [], nextSyncToken: 'tok-after' })
      );

      await connector.pullEvents('acct-1', 'cal-primary', {
        kind: 'google-sync-token',
        token: 'tok-prev',
      });

      const url = mockFetch.mock.calls[0][0] as string;
      expect(url).toContain('syncToken=tok-prev');
    });

    it('410 GONE triggers full resync', async () => {
      const connector = new GoogleCalendarConnector({
        oauthService: makeOAuthService('tok-abc'),
      });

      mockFetch.mockResolvedValueOnce(errorResponse(410, 'Gone'));

      const result = await connector.pullEvents('acct-1', 'cal-primary', {
        kind: 'google-sync-token',
        token: 'tok-stale',
      });

      expect(result.isFullResync).toBe(true);
      expect(result.events).toEqual([]);
    });

    it('paginates via nextPageToken and collects all events', async () => {
      const connector = new GoogleCalendarConnector({
        oauthService: makeOAuthService('tok-abc'),
      });

      mockFetch
        .mockResolvedValueOnce(
          jsonResponse({
            items: [],
            nextPageToken: 'page2',
          })
        )
        .mockResolvedValueOnce(
          jsonResponse({
            items: [
              {
                id: 'evt-1',
                status: 'confirmed',
                summary: 'A',
                start: { dateTime: '2026-05-01T10:00:00Z' },
                end: { dateTime: '2026-05-01T11:00:00Z' },
              },
              {
                id: 'evt-2',
                status: 'confirmed',
                summary: 'B',
                start: { dateTime: '2026-05-02T10:00:00Z' },
                end: { dateTime: '2026-05-02T11:00:00Z' },
              },
            ],
            nextSyncToken: 'tok-final',
          })
        );

      const result = await connector.pullEvents('acct-1', 'cal-primary', null);

      expect(mockFetch).toHaveBeenCalledTimes(2);
      expect(result.events).toHaveLength(2);
      // Second call should include the pageToken
      const secondUrl = mockFetch.mock.calls[1][0] as string;
      expect(secondUrl).toContain('pageToken=page2');
    });

    it('maps event status="cancelled" to isCancelled=true', async () => {
      const connector = new GoogleCalendarConnector({
        oauthService: makeOAuthService('tok-abc'),
      });

      mockFetch.mockResolvedValueOnce(
        jsonResponse({
          items: [
            {
              id: 'evt-cancelled',
              status: 'cancelled',
              summary: 'Cancelled meeting',
              start: { dateTime: '2026-05-01T10:00:00Z' },
              end: { dateTime: '2026-05-01T11:00:00Z' },
            },
          ],
          nextSyncToken: 'tok-x',
        })
      );

      const result = await connector.pullEvents('acct-1', 'cal-primary', null);

      expect(result.events).toHaveLength(1);
      expect(result.events[0].isCancelled).toBe(true);
    });

    it('maps a cancellation stub WITHOUT start/end to a cancelled event (not dropped)', async () => {
      const connector = new GoogleCalendarConnector({
        oauthService: makeOAuthService('tok-abc'),
      });

      // Google cancellation stubs carry only id + status — no start/end.
      mockFetch.mockResolvedValueOnce(
        jsonResponse({
          items: [{ id: 'evt-stub', status: 'cancelled' }],
          nextSyncToken: 'tok-x',
        })
      );

      const result = await connector.pullEvents('acct-1', 'cal-primary', null);

      expect(result.events).toHaveLength(1);
      expect(result.events[0].externalId).toBe('evt-stub');
      expect(result.events[0].isCancelled).toBe(true);
    });

    it('maps all-day events (start.date) to isAllDay=true with date string', async () => {
      const connector = new GoogleCalendarConnector({
        oauthService: makeOAuthService('tok-abc'),
      });

      mockFetch.mockResolvedValueOnce(
        jsonResponse({
          items: [
            {
              id: 'evt-allday',
              status: 'confirmed',
              summary: 'All day',
              start: { date: '2026-05-01' },
              end: { date: '2026-05-02' },
            },
          ],
          nextSyncToken: 'tok-x',
        })
      );

      const result = await connector.pullEvents('acct-1', 'cal-primary', null);

      expect(result.events).toHaveLength(1);
      expect(result.events[0].isAllDay).toBe(true);
      expect(result.events[0].startAt).toBe('2026-05-01');
    });

    it('rejects on a transient network error instead of faking an empty success', async () => {
      const connector = new GoogleCalendarConnector({
        oauthService: makeOAuthService('tok-abc'),
      });

      mockFetch.mockRejectedValueOnce(new Error('ECONNRESET'));

      await expect(
        connector.pullEvents('acct-1', 'cal-primary', {
          kind: 'google-sync-token',
          token: 'tok-valid',
        })
      ).rejects.toThrow('ECONNRESET');
    });

    it('rejects on a non-410 HTTP error', async () => {
      const connector = new GoogleCalendarConnector({
        oauthService: makeOAuthService('tok-abc'),
      });

      mockFetch.mockResolvedValueOnce(errorResponse(500, 'Server Error'));

      await expect(
        connector.pullEvents('acct-1', 'cal-primary', null)
      ).rejects.toThrow('500');
    });

    it('rejects when no access token can be obtained', async () => {
      const connector = new GoogleCalendarConnector({
        oauthService: makeOAuthService(null),
      });

      await expect(
        connector.pullEvents('acct-1', 'cal-primary', null)
      ).rejects.toThrow('no valid access token');
      expect(mockFetch).not.toHaveBeenCalled();
    });
  });

  describe('testConnection()', () => {
    it('returns { ok: true } when the calendarList ping succeeds', async () => {
      const connector = new GoogleCalendarConnector({
        oauthService: makeOAuthService('tok-abc'),
      });

      mockFetch.mockResolvedValueOnce(jsonResponse({ items: [] }));

      const result = await connector.testConnection('acct-1');

      expect(result.ok).toBe(true);
    });

    it('returns { ok: false } on 401 Unauthorized', async () => {
      const connector = new GoogleCalendarConnector({
        oauthService: makeOAuthService('tok-abc'),
      });

      mockFetch.mockResolvedValueOnce(errorResponse(401, 'Unauthorized'));

      const result = await connector.testConnection('acct-1');

      expect(result.ok).toBe(false);
      expect(result.message).toContain('401');
    });
  });
});
