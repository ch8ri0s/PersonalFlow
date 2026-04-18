/**
 * Tests for eventToMeeting transformer (CAL-2).
 */
import { describe, it, expect } from 'vitest';
import { eventToMeeting } from '../../../../src/plugins/calendar-core/eventToMeeting';
import type { CalendarEvent } from '../../../../src/plugins/calendar-core/types';

function makeEvent(overrides: Partial<CalendarEvent> = {}): CalendarEvent {
  return {
    externalId: 'evt-1',
    calendarExternalId: 'cal-1',
    title: 'Weekly sync',
    startAt: '2026-04-20T09:00:00.000Z',
    endAt: '2026-04-20T09:30:00.000Z',
    isAllDay: false,
    attendees: [],
    raw: {},
    ...overrides,
  };
}

describe('eventToMeeting', () => {
  it('maps a minimal event to Meeting entity inputs', () => {
    const result = eventToMeeting(makeEvent(), {
      accountId: 'acct-1',
      provider: 'google',
    });

    expect(result.name).toBe('Weekly sync');
    expect(result.source).toBe('calendar:google');
    expect(result.sourceMetadata).toEqual({
      providerEventId: 'evt-1',
      calendarId: 'cal-1',
    });
    expect(result.properties).toEqual({
      externalId: 'evt-1',
      calendarAccountId: 'acct-1',
      calendarExternalId: 'cal-1',
      provider: 'google',
      startAt: '2026-04-20T09:00:00.000Z',
      endAt: '2026-04-20T09:30:00.000Z',
      isAllDay: false,
    });
  });

  it('falls back to "(no title)" when title is empty or whitespace', () => {
    expect(
      eventToMeeting(makeEvent({ title: '' }), {
        accountId: 'a',
        provider: 'google',
      }).name
    ).toBe('(no title)');
    expect(
      eventToMeeting(makeEvent({ title: '   ' }), {
        accountId: 'a',
        provider: 'google',
      }).name
    ).toBe('(no title)');
  });

  it('preserves all-day date-only strings verbatim', () => {
    const result = eventToMeeting(
      makeEvent({
        isAllDay: true,
        startAt: '2026-04-20',
        endAt: '2026-04-21',
      }),
      { accountId: 'a', provider: 'google' }
    );
    expect(result.properties.isAllDay).toBe(true);
    expect(result.properties.startAt).toBe('2026-04-20');
    expect(result.properties.endAt).toBe('2026-04-21');
  });

  it('strips HTML and decodes common entities in description', () => {
    const result = eventToMeeting(
      makeEvent({
        description:
          '<p>Hi &amp; welcome!</p><style>body{}</style><script>x</script><div>Join&nbsp;us.</div>',
      }),
      { accountId: 'a', provider: 'microsoft' }
    );
    expect(result.properties.description).toBe('Hi & welcome! Join us.');
  });

  it('drops an empty description after stripping', () => {
    const result = eventToMeeting(makeEvent({ description: '<p></p>' }), {
      accountId: 'a',
      provider: 'google',
    });
    expect(result.properties.description).toBeUndefined();
  });

  it('lowercases and trims organizerEmail', () => {
    const result = eventToMeeting(
      makeEvent({ organizerEmail: '  Alice@Example.COM  ' }),
      { accountId: 'a', provider: 'google' }
    );
    expect(result.properties.organizerEmail).toBe('alice@example.com');
  });

  it('preserves originalTimeZone when provided', () => {
    const result = eventToMeeting(
      makeEvent({ originalTimeZone: 'Europe/Zurich' }),
      { accountId: 'a', provider: 'google' }
    );
    expect(result.properties.originalTimeZone).toBe('Europe/Zurich');
  });

  it('sets isCancelled and includes recurrenceId in source metadata when present', () => {
    const result = eventToMeeting(
      makeEvent({ isCancelled: true, recurrenceId: 'series-42' }),
      { accountId: 'a', provider: 'caldav' }
    );
    expect(result.properties.isCancelled).toBe(true);
    expect(result.properties.recurrenceId).toBe('series-42');
    expect(result.sourceMetadata.recurrenceId).toBe('series-42');
  });

  it('omits optional fields when absent', () => {
    const result = eventToMeeting(makeEvent({ location: '   ' }), {
      accountId: 'a',
      provider: 'google',
    });
    // Whitespace-only location should NOT appear
    expect(result.properties.location).toBeUndefined();
    expect(result.properties.description).toBeUndefined();
    expect(result.properties.organizerEmail).toBeUndefined();
    expect(result.properties.recurrenceId).toBeUndefined();
    expect(result.properties.isCancelled).toBeUndefined();
  });

  it('emits the correct source for each provider', () => {
    expect(
      eventToMeeting(makeEvent(), { accountId: 'a', provider: 'google' }).source
    ).toBe('calendar:google');
    expect(
      eventToMeeting(makeEvent(), { accountId: 'a', provider: 'microsoft' })
        .source
    ).toBe('calendar:microsoft');
    expect(
      eventToMeeting(makeEvent(), { accountId: 'a', provider: 'caldav' }).source
    ).toBe('calendar:caldav');
  });
});
