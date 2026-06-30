// SPDX-License-Identifier: EUPL-1.2
/**
 * Unit tests for GoogleCalendarConnector.
 *
 * All Google Calendar API calls are stubbed via a `fetch` mock. The connector's
 * two collaborators — `entityService` and `oauthService` — are lightweight
 * vi.fn() stubs. No real network, no real DB.
 *
 * Covers (per spec):
 *  1. listCalendars() happy path
 *  2. listCalendars() with no Gmail integration
 *  3. pullEvents() initial full sync (null cursor)
 *  4. pullEvents() incremental with syncToken
 *  5. pullEvents() 410 GONE triggers full resync
 *  6. pullEvents() pagination
 *  7. pullEvents() isCancelled mapping
 *  8. pullEvents() all-day event mapping
 *  9. testConnection() returns ok=true on 200
 * 10. testConnection() returns ok=false on 401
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

function makeEntityService(integrationIds: string[] = ['int-123']) {
  return {
    queryEntities: vi.fn(async () => ({
      success: true as const,
      data: {
        entities: integrationIds.map((id) => ({ id })),
        total: integrationIds.length,
        limit: 1,
        offset: 0,
      },
    })),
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
        entityService: makeEntityService(['int-123']),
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

    it('returns [] when no Gmail integration exists', async () => {
      const connector = new GoogleCalendarConnector({
        oauthService: makeOAuthService('tok-abc'),
        entityService: makeEntityService([]),
      });

      const result = await connector.listCalendars('acct-1');

      expect(result).toEqual([]);
      // fetch should never be called when integration is missing
      expect(mockFetch).not.toHaveBeenCalled();
    });

    it('resolves only connected gmail integrations (filters by status)', async () => {
      const entityService = makeEntityService(['int-123']);
      const connector = new GoogleCalendarConnector({
        oauthService: makeOAuthService('tok-abc'),
        entityService,
      });

      mockFetch.mockResolvedValueOnce(jsonResponse({ items: [] }));

      await connector.listCalendars('acct-1');

      // Fix B: the gmail integration lookup must filter by status:'connected'
      // so a stale/disconnected duplicate entity is never resolved.
      expect(entityService.queryEntities).toHaveBeenCalledWith(
        expect.objectContaining({
          type: 'Integration',
          properties: expect.objectContaining({
            provider: 'gmail',
            status: 'connected',
          }),
        }),
        expect.anything()
      );
    });
  });

  describe('pullEvents()', () => {
    it('initial full sync (null cursor) returns events + nextCursor', async () => {
      const connector = new GoogleCalendarConnector({
        oauthService: makeOAuthService('tok-abc'),
        entityService: makeEntityService(['int-123']),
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

    it('incremental sync forwards syncToken in the URL', async () => {
      const connector = new GoogleCalendarConnector({
        oauthService: makeOAuthService('tok-abc'),
        entityService: makeEntityService(['int-123']),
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
        entityService: makeEntityService(['int-123']),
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
        entityService: makeEntityService(['int-123']),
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
        entityService: makeEntityService(['int-123']),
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

    it('maps all-day events (start.date) to isAllDay=true with date string', async () => {
      const connector = new GoogleCalendarConnector({
        oauthService: makeOAuthService('tok-abc'),
        entityService: makeEntityService(['int-123']),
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
  });

  describe('testConnection()', () => {
    it('returns { ok: true } when the calendarList ping succeeds', async () => {
      const connector = new GoogleCalendarConnector({
        oauthService: makeOAuthService('tok-abc'),
        entityService: makeEntityService(['int-123']),
      });

      mockFetch.mockResolvedValueOnce(jsonResponse({ items: [] }));

      const result = await connector.testConnection('acct-1');

      expect(result.ok).toBe(true);
    });

    it('returns { ok: false } on 401 Unauthorized', async () => {
      const connector = new GoogleCalendarConnector({
        oauthService: makeOAuthService('tok-abc'),
        entityService: makeEntityService(['int-123']),
      });

      mockFetch.mockResolvedValueOnce(errorResponse(401, 'Unauthorized'));

      const result = await connector.testConnection('acct-1');

      expect(result.ok).toBe(false);
      expect(result.message).toContain('401');
    });
  });
});
