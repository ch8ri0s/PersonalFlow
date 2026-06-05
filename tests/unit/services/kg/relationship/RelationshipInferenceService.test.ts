// SPDX-License-Identifier: EUPL-1.2
/**
 * Unit tests for RelationshipInferenceService (slice 1 — co-attendance).
 *
 * These lift the beat-2 acceptance scenarios
 * (docs/05-implementation/2026-06-02-inferred-co-attendance/co-attendance.feature)
 * into executable form, plus scoring-property checks. The dependencies are
 * faked with a small in-memory KG so the scoring/aggregation logic is exercised
 * end to end without SQLite.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { RelationshipInferenceService } from '../../../../../src/services/kg/relationship/RelationshipInferenceService';
import type { RelationshipInferenceServiceDeps } from '../../../../../src/services/kg/relationship/RelationshipInferenceService';

vi.mock('../../../../../src/utils/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

// ── In-memory fixture ─────────────────────────────────────────────────────────

interface Participation {
  contactId: string;
  meetingId: string;
  isOrganizer?: boolean;
  responseStatus?: string;
}
interface MeetingFix {
  id: string;
  name: string;
  startAt: string;
  recurrenceId?: string;
  unmatchedCount?: number;
  ambiguousCount?: number;
}

const NOW = new Date('2026-06-01T00:00:00.000Z');

class Fixture {
  contacts = new Map<
    string,
    { id: string; type: string; is_current: number }
  >();
  meetings = new Map<string, MeetingFix>();
  participation: Participation[] = [];
  directRelations: Array<{ from: string; to: string; type: string }> = [];
  metAt: Array<{ id: string; from: string; to: string }> = [];
  dismissed: Array<Record<string, unknown>> = [];

  createCalls = 0;
  auditCalls: string[] = [];
  suggestionCreateCalls = 0;
  suggestionDismissCalls = 0;

  addContact(id: string): this {
    this.contacts.set(id, { id, type: 'Contact', is_current: 1 });
    return this;
  }
  addMeeting(m: MeetingFix): this {
    this.meetings.set(m.id, m);
    return this;
  }
  attend(p: Participation): this {
    this.participation.push(p);
    return this;
  }
  relate(from: string, to: string, type = 'met_at'): this {
    this.directRelations.push({ from, to, type });
    return this;
  }

  private relationshipService(): RelationshipInferenceServiceDeps['relationshipService'] {
    return {
      queryRelations: async (opts) => {
        const t = opts.relation_type;
        if (t === 'participated_in' && opts.from_entity_id) {
          return {
            success: true,
            data: this.participation
              .filter((p) => p.contactId === opts.from_entity_id)
              .map((p) => this.partToRel(p)),
          };
        }
        if (t === 'participated_in' && opts.to_entity_id) {
          return {
            success: true,
            data: this.participation
              .filter((p) => p.meetingId === opts.to_entity_id)
              .map((p) => this.partToRel(p)),
          };
        }
        if (t === 'met_at' && opts.from_entity_id && opts.to_entity_id) {
          const hit = this.metAt.find(
            (r) => r.from === opts.from_entity_id && r.to === opts.to_entity_id
          );
          return { success: true, data: hit ? [{ id: hit.id } as never] : [] };
        }
        return { success: true, data: [] };
      },
      getEntityRelations: async (entityId) => ({
        success: true,
        data: this.directRelations
          .filter((r) => r.from === entityId || r.to === entityId)
          .map(
            (r) =>
              ({
                id: `${r.from}-${r.to}`,
                from_entity_id: r.from,
                to_entity_id: r.to,
                relation_type: r.type,
              }) as never
          ),
      }),
      createRelation: async (opts) => {
        this.createCalls += 1;
        const id = `metAt-${this.metAt.length + 1}`;
        this.metAt.push({ id, from: opts.from, to: opts.to });
        return { success: true, data: { id, ...opts } as never };
      },
    };
  }

  private partToRel(p: Participation): never {
    return {
      id: `${p.contactId}-${p.meetingId}`,
      from_entity_id: p.contactId,
      to_entity_id: p.meetingId,
      relation_type: 'participated_in',
      properties: {
        ...(p.isOrganizer ? { isOrganizer: true } : {}),
        ...(p.responseStatus ? { responseStatus: p.responseStatus } : {}),
      },
    } as never;
  }

  private entityService(): RelationshipInferenceServiceDeps['entityService'] {
    return {
      getEntity: async (id) => ({
        success: true,
        data: (this.contacts.get(id) as never) ?? null,
      }),
      getEntitiesByIds: async (ids) => ({
        success: true,
        data: ids
          .map((id) => this.meetings.get(id))
          .filter(Boolean)
          .map(
            (m) =>
              ({
                id: m!.id,
                type: 'Meeting',
                name: m!.name,
                properties: {
                  startAt: m!.startAt,
                  ...(m!.recurrenceId ? { recurrenceId: m!.recurrenceId } : {}),
                  ...(m!.unmatchedCount
                    ? {
                        unmatchedAttendees: Array.from(
                          { length: m!.unmatchedCount },
                          (_, i) => ({ email: `u${i}@x.test` })
                        ),
                      }
                    : {}),
                  ...(m!.ambiguousCount
                    ? {
                        ambiguousAttendees: Object.fromEntries(
                          Array.from({ length: m!.ambiguousCount }, (_, i) => [
                            `a${i}@x.test`,
                            ['x', 'y'],
                          ])
                        ),
                      }
                    : {}),
                },
              }) as never
          ),
      }),
    };
  }

  private suggestionRepo(): RelationshipInferenceServiceDeps['suggestionRepo'] {
    return {
      create: async (input) => {
        this.suggestionCreateCalls += 1;
        // Mirror the dismiss flow: created rows become suppressed.
        this.dismissed.push(input.payload as Record<string, unknown>);
        return { id: `sug-${this.dismissed.length}` };
      },
      dismiss: async (id) => {
        this.suggestionDismissCalls += 1;
        return { id } as never;
      },
      findWithOptions: async () =>
        this.dismissed.map(
          (payload) => ({ id: 'x', payload, status: 'dismissed' }) as never
        ),
    };
  }

  private auditService(): RelationshipInferenceServiceDeps['auditService'] {
    return {
      logEvent: async (_t, description) => {
        this.auditCalls.push(description);
        return { success: true, data: null };
      },
    };
  }

  build(opts?: { noAudit?: boolean }): RelationshipInferenceService {
    return new RelationshipInferenceService({
      relationshipService: this.relationshipService(),
      entityService: this.entityService(),
      suggestionRepo: this.suggestionRepo(),
      auditService: opts?.noAudit ? null : this.auditService(),
      now: () => NOW,
    });
  }
}

/** A pair sharing two recent small meetings → comfortably above the floor. */
function twoSharedMeetings(): Fixture {
  return (
    new Fixture()
      .addContact('c-mara')
      .addContact('c-tomas')
      .addMeeting({
        id: 'm-q3',
        name: 'Q3 Planning',
        startAt: '2026-03-04T09:00:00.000Z',
      })
      .addMeeting({
        id: 'm-road',
        name: 'Roadmap Sync',
        startAt: '2026-05-20T09:00:00.000Z',
      })
      // Q3 Planning: 4 invited (2 matched + 2 unmatched)
      .attend({ contactId: 'c-mara', meetingId: 'm-q3' })
      .attend({ contactId: 'c-tomas', meetingId: 'm-q3' })
      // Roadmap Sync: 6 invited (2 matched + 4 unmatched)
      .attend({ contactId: 'c-mara', meetingId: 'm-road' })
      .attend({ contactId: 'c-tomas', meetingId: 'm-road' })
  );
}

describe('RelationshipInferenceService.inferConnections', () => {
  let fx: Fixture;
  beforeEach(() => {
    fx = twoSharedMeetings();
    fx.meetings.get('m-q3')!.unmatchedCount = 2;
    fx.meetings.get('m-road')!.unmatchedCount = 4;
  });

  it('surfaces a co-attendance connection for a shared-meeting pair', async () => {
    const result = await fx.build().inferConnections({ contact_id: 'c-mara' });
    expect(result.success).toBe(true);
    const conns = result.data!;
    expect(conns).toHaveLength(1);
    const c = conns[0];
    expect(c.signal_type).toBe('co_attendance');
    expect(c.from_entity_id).toBe('c-mara'); // canonical min
    expect(c.to_entity_id).toBe('c-tomas');
    expect(c.confidence).toBeGreaterThan(0);
    expect(c.confidence).toBeLessThanOrEqual(1);
    expect(c.breakdown.co_attendance.shared_meeting_count).toBe(2);
    expect(c.breakdown.co_attendance.most_recent_meeting.title).toBe(
      'Roadmap Sync'
    );
    expect(c.evidence).toContain('2 meetings');
    expect(c.evidence).toContain('Roadmap Sync');
  });

  it('ignores a meeting larger than the size cap', async () => {
    const big = new Fixture()
      .addContact('c-mara')
      .addContact('c-lena')
      .addMeeting({
        id: 'm-all',
        name: 'All-Hands',
        startAt: '2026-04-10T09:00:00.000Z',
      })
      .attend({ contactId: 'c-mara', meetingId: 'm-all' })
      .attend({ contactId: 'c-lena', meetingId: 'm-all' });
    big.meetings.get('m-all')!.unmatchedCount = 38; // 40 invited > cap 10

    const result = await big.build().inferConnections({ contact_id: 'c-mara' });
    expect(result.success).toBe(true);
    expect(result.data).toHaveLength(0);
  });

  it('excludes a pair that already has an explicit relation', async () => {
    fx.relate('c-mara', 'c-tomas', 'met_at');
    const result = await fx.build().inferConnections({ contact_id: 'c-mara' });
    expect(result.data).toHaveLength(0);
  });

  it('flags organizer and recurring links in the breakdown', async () => {
    fx.meetings.get('m-road')!.recurrenceId = 'series-1';
    fx.participation.find(
      (p) => p.contactId === 'c-mara' && p.meetingId === 'm-road'
    )!.isOrganizer = true;

    const result = await fx.build().inferConnections({ contact_id: 'c-mara' });
    const bd = result.data![0].breakdown.co_attendance;
    expect(bd.organizer_link).toBe(true);
    expect(bd.recurring_link).toBe(true);
  });

  it('scores an organized recurring tie higher than a passive one', async () => {
    const passive = await fx.build().inferConnections({ contact_id: 'c-mara' });

    fx.meetings.get('m-road')!.recurrenceId = 'series-1';
    fx.participation.find(
      (p) => p.contactId === 'c-mara' && p.meetingId === 'm-road'
    )!.isOrganizer = true;
    const boosted = await fx.build().inferConnections({ contact_id: 'c-mara' });

    expect(boosted.data![0].confidence).toBeGreaterThan(
      passive.data![0].confidence
    );
  });

  it('returns NOT_FOUND for an unknown contact', async () => {
    const result = await fx.build().inferConnections({ contact_id: 'c-ghost' });
    expect(result.success).toBe(false);
    expect(result.code).toBe('NOT_FOUND');
  });

  it('does not count a meeting the focal contact declined', async () => {
    fx.participation.find(
      (p) => p.contactId === 'c-mara' && p.meetingId === 'm-road'
    )!.responseStatus = 'declined';
    // floor:0 isolates the declined-guard from the confidence threshold —
    // one remaining small/older meeting would otherwise fall below the floor.
    const result = await fx
      .build()
      .inferConnections({ contact_id: 'c-mara', floor: 0 });
    // Only Q3 Planning counts now → one connection, one shared meeting.
    expect(result.data![0].breakdown.co_attendance.shared_meeting_count).toBe(
      1
    );
  });

  it('does not count an attendee who declined', async () => {
    fx.participation.find(
      (p) => p.contactId === 'c-tomas' && p.meetingId === 'm-road'
    )!.responseStatus = 'declined';
    const result = await fx
      .build()
      .inferConnections({ contact_id: 'c-mara', floor: 0 });
    expect(result.data![0].breakdown.co_attendance.shared_meeting_count).toBe(
      1
    );
  });

  it('suppresses a previously dismissed pair', async () => {
    fx.dismissed.push({
      from_entity_id: 'c-mara',
      to_entity_id: 'c-tomas',
      signal_type: 'co_attendance',
    });
    const result = await fx.build().inferConnections({ contact_id: 'c-mara' });
    expect(result.data).toHaveLength(0);
  });

  it('produces the same canonical pair regardless of focal direction', async () => {
    const fromMara = await fx
      .build()
      .inferConnections({ contact_id: 'c-mara' });
    const fromTomas = await fx
      .build()
      .inferConnections({ contact_id: 'c-tomas' });
    expect(fromMara.data![0].from_entity_id).toBe(
      fromTomas.data![0].from_entity_id
    );
    expect(fromMara.data![0].to_entity_id).toBe(
      fromTomas.data![0].to_entity_id
    );
  });
});

describe('RelationshipInferenceService.promoteInferred', () => {
  const req = {
    from_entity_id: 'c-tomas',
    to_entity_id: 'c-mara', // intentionally reversed → canonicalized
    signal_type: 'co_attendance' as const,
    confidence: 0.62,
    evidence: 'Co-attended 2 meetings',
  };

  it('creates a met_at relation and writes a confirmed audit', async () => {
    const fx = new Fixture().addContact('c-mara').addContact('c-tomas');
    const svc = fx.build();
    const result = await svc.promoteInferred(req, 'user-1');
    expect(result.success).toBe(true);
    expect(result.data!.already_existed).toBe(false);
    expect(fx.createCalls).toBe(1);
    expect(fx.metAt[0].from).toBe('c-mara'); // canonical min
    expect(fx.metAt[0].to).toBe('c-tomas');
    expect(fx.auditCalls).toContain('relationship_inference.confirmed');
  });

  it('is idempotent: re-confirm returns existing id without a second write', async () => {
    const fx = new Fixture().addContact('c-mara').addContact('c-tomas');
    const svc = fx.build();
    const first = await svc.promoteInferred(req, 'user-1');
    const second = await svc.promoteInferred(req, 'user-1');
    expect(second.data!.already_existed).toBe(true);
    expect(second.data!.relation_id).toBe(first.data!.relation_id);
    expect(fx.createCalls).toBe(1);
    expect(
      fx.auditCalls.filter((a) => a === 'relationship_inference.confirmed')
    ).toHaveLength(1);
  });

  it('fails with SERVICE_UNAVAILABLE and creates nothing when audit is down', async () => {
    const fx = new Fixture().addContact('c-mara').addContact('c-tomas');
    const result = await fx.build({ noAudit: true }).promoteInferred(req);
    expect(result.success).toBe(false);
    expect(result.code).toBe('SERVICE_UNAVAILABLE');
    expect(fx.createCalls).toBe(0);
  });
});

describe('RelationshipInferenceService.dismissInferred', () => {
  const req = {
    from_entity_id: 'c-mara',
    to_entity_id: 'c-lena',
    signal_type: 'co_attendance' as const,
  };

  it('suppresses the pair and writes a dismissed audit', async () => {
    const fx = new Fixture();
    const result = await fx.build().dismissInferred(req, 'user-1');
    expect(result.success).toBe(true);
    expect(result.data!.suppressed).toBe(true);
    expect(fx.suggestionCreateCalls).toBe(1);
    expect(fx.suggestionDismissCalls).toBe(1);
    expect(fx.auditCalls).toContain('relationship_inference.dismissed');
  });

  it('is idempotent: re-dismiss is a no-op', async () => {
    const fx = new Fixture();
    const svc = fx.build();
    await svc.dismissInferred(req, 'user-1');
    await svc.dismissInferred(req, 'user-1');
    expect(fx.suggestionCreateCalls).toBe(1);
    expect(
      fx.auditCalls.filter((a) => a === 'relationship_inference.dismissed')
    ).toHaveLength(1);
  });

  it('fails with SERVICE_UNAVAILABLE when audit is down', async () => {
    const fx = new Fixture();
    const result = await fx.build({ noAudit: true }).dismissInferred(req);
    expect(result.success).toBe(false);
    expect(result.code).toBe('SERVICE_UNAVAILABLE');
    expect(fx.suggestionCreateCalls).toBe(0);
  });
});
