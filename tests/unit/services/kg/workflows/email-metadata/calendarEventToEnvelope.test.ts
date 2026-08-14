// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect } from 'vitest';
import { calendarEventToEnvelope } from '../../../../../../src/services/kg/workflows/email-metadata/calendarEventToEnvelope';
import type { CalendarEvent } from '../../../../../../src/plugins/calendar-core/types';

function event(overrides: Partial<CalendarEvent> = {}): CalendarEvent {
  return {
    externalId: 'evt-1',
    calendarExternalId: 'cal-1',
    title: 'Project Falcon sync',
    startAt: '2026-06-01T09:00:00.000Z',
    endAt: '2026-06-01T10:00:00.000Z',
    isAllDay: false,
    attendees: [{ email: 'Bob@Acme.com' }, { email: 'carol@acme.com' }],
    organizerEmail: 'Alice@Acme.com',
    raw: {},
    ...overrides,
  };
}

describe('calendarEventToEnvelope', () => {
  it('maps title → subject and organizer → fromEmail (lowercased)', () => {
    const env = calendarEventToEnvelope(event());
    expect(env.subject).toBe('Project Falcon sync');
    expect(env.fromEmail).toBe('alice@acme.com');
    expect(env.sourcePlugin).toBe('calendar');
    expect(env.messageId).toBe('evt-1');
    expect(env.internalDate).toBe('2026-06-01T09:00:00.000Z');
  });

  it('maps attendees → toEmails, lowercased and organizer-excluded', () => {
    const env = calendarEventToEnvelope(event());
    expect(env.toEmails).toEqual(['bob@acme.com', 'carol@acme.com']);
    expect(env.ccEmails).toEqual([]);
  });

  it('excludes resource attendees (rooms/equipment)', () => {
    const env = calendarEventToEnvelope(
      event({
        attendees: [
          { email: 'bob@acme.com' },
          { email: 'room-7@acme.com', isResource: true },
        ],
      })
    );
    expect(env.toEmails).toEqual(['bob@acme.com']);
  });

  it('dedupes attendee emails', () => {
    const env = calendarEventToEnvelope(
      event({
        attendees: [{ email: 'bob@acme.com' }, { email: 'BOB@acme.com' }],
      })
    );
    expect(env.toEmails).toEqual(['bob@acme.com']);
  });

  it('handles missing title and organizer with empty strings', () => {
    const env = calendarEventToEnvelope(
      event({ title: '', organizerEmail: undefined, attendees: [] })
    );
    expect(env.subject).toBe('');
    expect(env.fromEmail).toBe('');
    expect(env.toEmails).toEqual([]);
  });

  it('never leaks description, location, or raw payload', () => {
    const env = calendarEventToEnvelope(
      event({
        description: 'secret body text',
        location: 'HQ',
        raw: { sensitive: true },
      })
    );
    const serialized = JSON.stringify(env);
    expect(serialized).not.toContain('secret body text');
    expect(serialized).not.toContain('HQ');
    expect(serialized).not.toContain('sensitive');
  });
});
