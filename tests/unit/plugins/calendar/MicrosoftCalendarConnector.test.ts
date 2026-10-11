// SPDX-License-Identifier: EUPL-1.2
/**
 * Unit tests for MicrosoftCalendarConnector.
 *
 * All Microsoft Graph calls are stubbed via a `fetch` mock; the only
 * collaborator (`oauthService`) is a vi.fn() stub. The connector honours the
 * accountId it is handed and reads tokens through `getValidAccessToken`.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { MicrosoftCalendarConnector } from '../../../../src/plugins/calendar/connectors/MicrosoftCalendarConnector';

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

const EVENT = {
  id: 'e1',
  subject: 'Meeting',
  bodyPreview: 'desc',
  location: { displayName: 'Room A' },
  start: { dateTime: '2026-05-01T10:00:00.0000000', timeZone: 'UTC' },
  end: { dateTime: '2026-05-01T11:00:00.0000000', timeZone: 'UTC' },
  isAllDay: false,
  attendees: [
    {
      emailAddress: { address: 'Attendee@Example.com', name: 'Att' },
      status: { response: 'accepted' },
      type: 'required',
    },
  ],
  organizer: { emailAddress: { address: 'org@example.com' } },
};

describe('MicrosoftCalendarConnector', () => {
  beforeEach(() => {
    mockFetch.mockReset();
    vi.stubGlobal('fetch', mockFetch);
  });

  describe('listCalendars()', () => {
    it('maps Graph calendars (isDefaultCalendar → isPrimary)', async () => {
      const connector = new MicrosoftCalendarConnector({
        oauthService: makeOAuthService('tok-abc'),
      });
      mockFetch.mockResolvedValueOnce(
        jsonResponse({
          value: [
            {
              id: 'cal1',
              name: 'Calendar',
              isDefaultCalendar: true,
              canEdit: true,
              hexColor: '#123456',
            },
          ],
        })
      );

      const result = await connector.listCalendars('acct-1');

      expect(result).toHaveLength(1);
      expect(result[0]).toMatchObject({
        externalId: 'cal1',
        displayName: 'Calendar',
        isPrimary: true,
        accessRole: 'writer',
        colorHex: '#123456',
      });
      expect(mockFetch.mock.calls[0][1]?.headers?.Authorization).toBe(
        'Bearer tok-abc'
      );
    });

    it('returns [] when no token can be obtained', async () => {
      const connector = new MicrosoftCalendarConnector({
        oauthService: makeOAuthService(null),
      });
      expect(await connector.listCalendars('acct-1')).toEqual([]);
      expect(mockFetch).not.toHaveBeenCalled();
    });

    it('forwards the accountId to the token provider', async () => {
      const oauthService = makeOAuthService('tok-abc');
      const connector = new MicrosoftCalendarConnector({ oauthService });
      mockFetch.mockResolvedValueOnce(jsonResponse({ value: [] }));
      await connector.listCalendars('acct-xyz');
      expect(oauthService.getValidAccessToken).toHaveBeenCalledWith('acct-xyz');
    });
  });

  describe('pullEvents()', () => {
    it('initial sync uses calendarView/delta and returns events + delta cursor', async () => {
      const connector = new MicrosoftCalendarConnector({
        oauthService: makeOAuthService('tok-abc'),
      });
      mockFetch.mockResolvedValueOnce(
        jsonResponse({
          value: [EVENT],
          '@odata.deltaLink': 'https://graph.microsoft.com/delta?$deltatoken=z',
        })
      );

      const result = await connector.pullEvents('acct-1', 'cal1', null);

      const url = mockFetch.mock.calls[0][0] as string;
      expect(url).toContain('/calendars/cal1/calendarView/delta');
      expect(result.events).toHaveLength(1);
      expect(result.events[0].startAt).toBe('2026-05-01T10:00:00.000Z');
      expect(result.events[0].organizerEmail).toBe('org@example.com');
      expect(result.events[0].attendees[0].email).toBe('attendee@example.com');
      expect(result.isFullResync).toBe(false);
      expect(result.nextCursor.kind).toBe('graph-delta');
      if (result.nextCursor.kind === 'graph-delta') {
        expect(result.nextCursor.deltaLink).toContain('deltatoken=z');
      }
    });

    it('incremental sync calls the stored deltaLink URL directly', async () => {
      const connector = new MicrosoftCalendarConnector({
        oauthService: makeOAuthService('tok-abc'),
      });
      mockFetch.mockResolvedValueOnce(
        jsonResponse({
          value: [],
          '@odata.deltaLink': 'https://graph/next-delta',
        })
      );

      await connector.pullEvents('acct-1', 'cal1', {
        kind: 'graph-delta',
        deltaLink: 'https://graph.microsoft.com/delta?$deltatoken=prev',
      });

      expect(mockFetch.mock.calls[0][0]).toBe(
        'https://graph.microsoft.com/delta?$deltatoken=prev'
      );
    });

    it('follows @odata.nextLink pagination and collects all events', async () => {
      const connector = new MicrosoftCalendarConnector({
        oauthService: makeOAuthService('tok-abc'),
      });
      mockFetch
        .mockResolvedValueOnce(
          jsonResponse({
            value: [],
            '@odata.nextLink': 'https://graph/page2',
          })
        )
        .mockResolvedValueOnce(
          jsonResponse({
            value: [EVENT],
            '@odata.deltaLink': 'https://graph/final-delta',
          })
        );

      const result = await connector.pullEvents('acct-1', 'cal1', null);

      expect(mockFetch).toHaveBeenCalledTimes(2);
      expect(mockFetch.mock.calls[1][0]).toBe('https://graph/page2');
      expect(result.events).toHaveLength(1);
    });

    it('410 GONE on a delta call triggers full resync', async () => {
      const connector = new MicrosoftCalendarConnector({
        oauthService: makeOAuthService('tok-abc'),
      });
      mockFetch.mockResolvedValueOnce(errorResponse(410, 'Gone'));

      const result = await connector.pullEvents('acct-1', 'cal1', {
        kind: 'graph-delta',
        deltaLink: 'https://graph/stale',
      });

      expect(result.isFullResync).toBe(true);
      expect(result.events).toEqual([]);
    });

    it('maps a @removed delta entry to a cancellation', async () => {
      const connector = new MicrosoftCalendarConnector({
        oauthService: makeOAuthService('tok-abc'),
      });
      mockFetch.mockResolvedValueOnce(
        jsonResponse({
          value: [{ id: 'e2', '@removed': { reason: 'deleted' } }],
          '@odata.deltaLink': 'https://graph/d',
        })
      );

      const result = await connector.pullEvents('acct-1', 'cal1', null);

      expect(result.events).toHaveLength(1);
      expect(result.events[0].isCancelled).toBe(true);
      expect(result.events[0].externalId).toBe('e2');
    });

    it('maps all-day events to a date-only startAt', async () => {
      const connector = new MicrosoftCalendarConnector({
        oauthService: makeOAuthService('tok-abc'),
      });
      mockFetch.mockResolvedValueOnce(
        jsonResponse({
          value: [
            {
              id: 'e3',
              subject: 'All day',
              isAllDay: true,
              start: {
                dateTime: '2026-05-01T00:00:00.0000000',
                timeZone: 'UTC',
              },
              end: { dateTime: '2026-05-02T00:00:00.0000000', timeZone: 'UTC' },
            },
          ],
          '@odata.deltaLink': 'https://graph/d',
        })
      );

      const result = await connector.pullEvents('acct-1', 'cal1', null);

      expect(result.events[0].isAllDay).toBe(true);
      expect(result.events[0].startAt).toBe('2026-05-01');
    });

    it('rejects on a transient network error instead of faking an empty success', async () => {
      const connector = new MicrosoftCalendarConnector({
        oauthService: makeOAuthService('tok-abc'),
      });
      mockFetch.mockRejectedValueOnce(new Error('ECONNRESET'));

      // A fake-success would let the sync service overwrite a valid deltaLink
      // with the empty cursor — the error must propagate instead.
      await expect(
        connector.pullEvents('acct-1', 'cal1', {
          kind: 'graph-delta',
          deltaLink: 'https://graph/valid-delta',
        })
      ).rejects.toThrow('ECONNRESET');
    });

    it('rejects on a non-410 HTTP error', async () => {
      const connector = new MicrosoftCalendarConnector({
        oauthService: makeOAuthService('tok-abc'),
      });
      mockFetch.mockResolvedValueOnce(errorResponse(500, 'Server Error'));

      await expect(
        connector.pullEvents('acct-1', 'cal1', null)
      ).rejects.toThrow('500');
    });

    it('rejects when no access token can be obtained', async () => {
      const connector = new MicrosoftCalendarConnector({
        oauthService: makeOAuthService(null),
      });

      await expect(
        connector.pullEvents('acct-1', 'cal1', null)
      ).rejects.toThrow('no valid access token');
      expect(mockFetch).not.toHaveBeenCalled();
    });
  });

  describe('testConnection()', () => {
    it('returns { ok: true } on 200', async () => {
      const connector = new MicrosoftCalendarConnector({
        oauthService: makeOAuthService('tok-abc'),
      });
      mockFetch.mockResolvedValueOnce(jsonResponse({ value: [] }));
      expect((await connector.testConnection('acct-1')).ok).toBe(true);
    });

    it('returns { ok: false } on 401', async () => {
      const connector = new MicrosoftCalendarConnector({
        oauthService: makeOAuthService('tok-abc'),
      });
      mockFetch.mockResolvedValueOnce(errorResponse(401, 'Unauthorized'));
      const result = await connector.testConnection('acct-1');
      expect(result.ok).toBe(false);
      expect(result.message).toContain('401');
    });
  });
});
