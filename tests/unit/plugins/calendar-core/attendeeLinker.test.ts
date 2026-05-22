/**
 * Tests for attendeeLinker (CAL-2).
 *
 * Mocks `searchService.findByEmail` + `relationshipService.queryRelations`
 * so we can cover matched / unmatched / ambiguous paths without a real DB.
 */
import { describe, it, expect, vi } from 'vitest';
import { linkAttendees } from '../../../../src/plugins/calendar-core/attendeeLinker';
import type { AttendeeLinkerDeps } from '../../../../src/plugins/calendar-core/attendeeLinker';
import type { CalendarAttendee } from '../../../../src/plugins/calendar-core/types';

interface MockConfig {
  /** Map normalized email -> Email entity ids returned by findByEmail. */
  emailsByAddress?: Record<string, string[]>;
  /** Map Email entity id -> relations (each has a from_entity_id). */
  relationsByEmailId?: Record<
    string,
    Array<{ from_entity_id: string; from_entity_type?: string }>
  >;
}

function makeDeps(config: MockConfig): AttendeeLinkerDeps {
  const findByEmail = vi.fn(async (email: string) => {
    const ids = config.emailsByAddress?.[email] ?? [];
    return { success: true, data: ids.map((id) => ({ id })) };
  });
  const queryRelations = vi.fn(async (opts: { to_entity_id?: string }) => {
    const toId = opts.to_entity_id ?? '';
    const rels = config.relationsByEmailId?.[toId] ?? [];
    return { success: true, data: rels };
  });

  return {
    searchService: { findByEmail } as any,
    relationshipService: { queryRelations } as any,
  };
}

function attendee(overrides: Partial<CalendarAttendee> = {}): CalendarAttendee {
  return { email: 'alice@example.com', ...overrides };
}

describe('linkAttendees', () => {
  it('links an attendee whose email resolves to exactly one contact', async () => {
    const deps = makeDeps({
      emailsByAddress: { 'alice@example.com': ['email-1'] },
      relationsByEmailId: {
        'email-1': [
          { from_entity_id: 'contact-A', from_entity_type: 'Contact' },
        ],
      },
    });

    const result = await linkAttendees(
      [attendee({ responseStatus: 'accepted', isOrganizer: true })],
      deps
    );

    expect(result.linked).toHaveLength(1);
    expect(result.linked[0]).toEqual({
      email: 'alice@example.com',
      contactEntityId: 'contact-A',
      responseStatus: 'accepted',
      isOrganizer: true,
    });
    expect(result.unmatched).toEqual([]);
    expect(result.ambiguous).toEqual({});
  });

  it('classifies an attendee with no Email entity as unmatched', async () => {
    const deps = makeDeps({});
    const result = await linkAttendees([attendee({ name: 'Alice' })], deps);

    expect(result.linked).toEqual([]);
    expect(result.unmatched).toEqual([
      { email: 'alice@example.com', name: 'Alice' },
    ]);
    expect(result.ambiguous).toEqual({});
  });

  it('classifies an attendee with an Email but no owning Contact as unmatched', async () => {
    const deps = makeDeps({
      emailsByAddress: { 'alice@example.com': ['email-1'] },
      relationsByEmailId: { 'email-1': [] },
    });
    const result = await linkAttendees([attendee()], deps);

    expect(result.linked).toEqual([]);
    expect(result.unmatched.map((a) => a.email)).toEqual(['alice@example.com']);
  });

  it('marks an attendee as ambiguous when multiple distinct contacts match', async () => {
    const deps = makeDeps({
      emailsByAddress: { 'shared@family.com': ['email-s'] },
      relationsByEmailId: {
        'email-s': [
          { from_entity_id: 'contact-A', from_entity_type: 'Contact' },
          { from_entity_id: 'contact-B', from_entity_type: 'Contact' },
        ],
      },
    });

    const result = await linkAttendees(
      [attendee({ email: 'shared@family.com' })],
      deps
    );

    expect(result.linked).toEqual([]);
    expect(result.unmatched).toEqual([]);
    expect(result.ambiguous).toEqual({
      'shared@family.com': expect.arrayContaining(['contact-A', 'contact-B']),
    });
  });

  it('deduplicates by normalized email and deduplicates contact ids across Email entities', async () => {
    // Same contact owns two Email entities for the same address (possible
    // after a merge). Should collapse to a single linked entry.
    const deps = makeDeps({
      emailsByAddress: {
        'alice@example.com': ['email-1', 'email-2'],
      },
      relationsByEmailId: {
        'email-1': [
          { from_entity_id: 'contact-A', from_entity_type: 'Contact' },
        ],
        'email-2': [
          { from_entity_id: 'contact-A', from_entity_type: 'Contact' },
        ],
      },
    });

    const result = await linkAttendees(
      [
        attendee({ email: 'alice@example.com' }),
        attendee({ email: 'ALICE@example.com' }), // duplicate after normalize
      ],
      deps
    );

    expect(result.linked).toHaveLength(1);
    expect(result.linked[0].contactEntityId).toBe('contact-A');
  });

  it('skips resource attendees by default and includes them when skipResources=false', async () => {
    const deps = makeDeps({});
    const attendees: CalendarAttendee[] = [
      attendee({ email: 'room@resource.com', isResource: true }),
    ];

    const defaultResult = await linkAttendees(attendees, deps);
    expect(defaultResult.unmatched).toEqual([]);

    const includedResult = await linkAttendees(attendees, deps, {
      skipResources: false,
    });
    expect(includedResult.unmatched).toHaveLength(1);
    expect(includedResult.unmatched[0].email).toBe('room@resource.com');
  });

  it('ignores empty-email attendees without throwing', async () => {
    const deps = makeDeps({});
    const result = await linkAttendees(
      [attendee({ email: '' }), attendee({ email: '   ' })],
      deps
    );
    expect(result.linked).toEqual([]);
    expect(result.unmatched).toEqual([]);
    expect(result.ambiguous).toEqual({});
  });

  it('filters out has_email relations from non-contact owner types', async () => {
    const deps = makeDeps({
      emailsByAddress: { 'alice@example.com': ['email-1'] },
      relationsByEmailId: {
        'email-1': [
          { from_entity_id: 'company-X', from_entity_type: 'Company' },
          { from_entity_id: 'contact-A', from_entity_type: 'Contact' },
        ],
      },
    });

    const result = await linkAttendees([attendee()], deps);
    expect(result.linked).toHaveLength(1);
    expect(result.linked[0].contactEntityId).toBe('contact-A');
    expect(result.ambiguous).toEqual({});
  });
});
