// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 49.4 — the gap-disposition rules (`gapDisposition.ts`), the recorder's
 * validation (`GapDispositionRecorder`) and the suppression pass inside
 * `GapAnalysisService.analyze` and the rollup's `open` count.
 *
 * The end-to-end matrix on a migrated database lives in
 * `tests/integration/kg/gapDisposition.test.ts`; this suite pins each rule in
 * isolation so a regression names the rule it broke.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.unmock('better-sqlite3');

import Database from 'better-sqlite3';
import {
  activeDisposition,
  applyGapSuppression,
  effectiveDisposition,
  parseDisposition,
  readDispositionContexts,
  type GapDispositionContext,
  type GapDispositionReader,
  type StoredGapDisposition,
} from '../../../../../src/services/kg/intelligence/gapDisposition';
import {
  GapDispositionRecorder,
  MAX_SNOOZE_DAYS,
  MIN_SNOOZE_DAYS,
} from '../../../../../src/services/kg/intelligence/GapDispositionRecorder';
import { GapAnalysisService } from '../../../../../src/services/kg/intelligence/GapAnalysisService';
import { InsightsService } from '../../../../../src/services/kg/intelligence/InsightsService';
import {
  createRecordingGraphChangePort,
  type RecordingGraphChangePort,
} from '../../../../../src/services/kg/graphChange';
import {
  INCOMING_EVIDENCE_KEY,
  LINKEDIN_EVIDENCE_KEY,
} from '../../../../../src/repositories/GapDispositionRepository';
import type { ObservationRecord } from '../../../../../src/repositories/ObservationRepository';
import type {
  GapSignal,
  GapType,
} from '../../../../../src/services/kg/IntelligenceService.types';
import {
  RECENCY_HALF_LIFE_DAYS,
  MS_PER_DAY,
} from '../../../../../src/services/kg/integrations/recencyConstants';
import { ValidationError } from '../../../../../src/utils/errors';
import {
  createGapRollupSchema,
  gapRollupDbAccess,
  gapRollupSeeder,
} from '../../../../helpers/gapRollupTestDb';

const NOW = Date.parse('2026-10-15T12:00:00.000Z');
const HOUR = 60 * 60 * 1000;
const iso = (ms: number) => new Date(ms).toISOString();

let seq = 0;
function record(
  properties: Record<string, unknown>,
  {
    entity_id = 'c1',
    observed_at = iso(NOW - HOUR),
    created_at = observed_at,
    id,
  }: Partial<ObservationRecord> = {}
): ObservationRecord {
  seq += 1;
  return {
    id: id ?? `obs-${seq}`,
    entity_id,
    observed_at,
    created_at,
    observation_type: 'gap_disposition',
    seq,
    data: { properties },
  };
}

function stored(
  gap_type: GapType,
  action: StoredGapDisposition['action'],
  extra: Partial<StoredGapDisposition> = {}
): StoredGapDisposition {
  seq += 1;
  return {
    id: `d-${seq}`,
    gap_type,
    action,
    observed_ms: NOW - HOUR,
    effective_ms: NOW - HOUR,
    seq,
    inherited: false,
    snooze_until_ms: null,
    reverts_id: null,
    ...extra,
  };
}

function context(
  dispositions: StoredGapDisposition[],
  relationWriteMs: Record<string, number> = {}
): GapDispositionContext {
  return {
    dispositions,
    relationWriteMs: new Map(Object.entries(relationWriteMs)),
  };
}

function signal(gap_type: GapType): GapSignal {
  return {
    entity_id: 'c1',
    gap_type,
    severity: 'low',
    description: '',
    recommended_action: '',
    confidence: 1,
    days_since: null,
  };
}

describe('parseDisposition', () => {
  it('parses a dismiss, a snooze and a clear', () => {
    expect(
      parseDisposition(
        record({ gap_type: 'missing_email', action: 'dismiss' }),
        false,
        NOW
      )
    ).toMatchObject({ gap_type: 'missing_email', action: 'dismiss' });
    expect(
      parseDisposition(
        record({
          gap_type: 'missing_phone',
          action: 'snooze',
          snooze_until: iso(NOW + MS_PER_DAY),
        }),
        true,
        NOW
      )
    ).toMatchObject({ snooze_until_ms: NOW + MS_PER_DAY, inherited: true });
    expect(
      parseDisposition(
        record({ gap_type: 'orphan', action: 'clear', reverts_id: 'x' }),
        false,
        NOW
      )
    ).toMatchObject({ action: 'clear', reverts_id: 'x' });
  });

  it.each([
    ['an unknown gap type', { gap_type: 'missing_fax', action: 'dismiss' }],
    ['an unknown action', { gap_type: 'orphan', action: 'hide' }],
    ['a snooze without snooze_until', { gap_type: 'orphan', action: 'snooze' }],
    [
      'a snooze with an unparseable snooze_until',
      { gap_type: 'orphan', action: 'snooze', snooze_until: 'soon' },
    ],
    ['a clear without reverts_id', { gap_type: 'orphan', action: 'clear' }],
  ])('ignores %s', (_label, properties) => {
    expect(parseDisposition(record(properties), false, NOW)).toBeNull();
  });

  it('ignores a row without properties or with an unparseable observed_at', () => {
    expect(
      parseDisposition({ ...record({}), data: {} }, false, NOW)
    ).toBeNull();
    expect(
      parseDisposition(
        record({ gap_type: 'orphan', action: 'dismiss' }, { observed_at: 'x' }),
        false,
        NOW
      )
    ).toBeNull();
  });

  it('clamps a future observed_at to the read time for evidence, keeping it for ordering', () => {
    const parsed = parseDisposition(
      record(
        { gap_type: 'orphan', action: 'dismiss' },
        { observed_at: iso(NOW + MS_PER_DAY) }
      ),
      false,
      NOW
    )!;
    expect(parsed.observed_ms).toBe(NOW + MS_PER_DAY);
    expect(parsed.effective_ms).toBe(NOW);
  });

  it('lets evidence written after the read time end a future-dated dismissal', () => {
    const parsed = parseDisposition(
      record(
        { gap_type: 'missing_email', action: 'dismiss' },
        { observed_at: iso(NOW + MS_PER_DAY) }
      ),
      false,
      NOW
    )!;
    expect(
      activeDisposition(
        context([parsed], { has_email: NOW + HOUR }),
        'missing_email',
        null,
        NOW + 2 * HOUR
      )
    ).toBeNull();
  });

  it('reads a zone-less SQLite timestamp as UTC', () => {
    const parsed = parseDisposition(
      record(
        { gap_type: 'orphan', action: 'dismiss' },
        { observed_at: '2026-10-15 11:00:00' }
      ),
      false,
      NOW
    )!;
    expect(parsed.observed_ms).toBe(NOW - HOUR);
  });
});

describe('effectiveDisposition (AC4)', () => {
  it('returns the latest disposition of that gap type', () => {
    const latest = stored('missing_email', 'snooze');
    expect(
      effectiveDisposition(
        [
          stored('orphan', 'dismiss'),
          latest,
          stored('missing_email', 'dismiss'),
        ],
        'missing_email'
      )
    ).toBe(latest);
  });

  it('skips the disposition a clear reverts, restoring the one below', () => {
    const snooze = stored('missing_email', 'snooze');
    const dismissal = stored('missing_email', 'dismiss');
    const clear = stored('missing_email', 'clear', {
      reverts_id: dismissal.id,
    });
    expect(
      effectiveDisposition([clear, dismissal, snooze], 'missing_email')
    ).toBe(snooze);
    expect(
      effectiveDisposition([clear, dismissal], 'missing_email')
    ).toBeNull();
    expect(effectiveDisposition([], 'missing_email')).toBeNull();
  });

  it('honours a clear whose reverted row sorts above it (later observed_at)', () => {
    const dismissal = stored('missing_email', 'dismiss', {
      observed_ms: NOW + HOUR,
    });
    const clear = stored('missing_email', 'clear', {
      observed_ms: NOW,
      reverts_id: dismissal.id,
    });
    const older = stored('missing_email', 'snooze', {
      observed_ms: NOW - HOUR,
    });
    expect(
      effectiveDisposition([dismissal, clear, older], 'missing_email')
    ).toBe(older);
    expect(
      effectiveDisposition([dismissal, clear], 'missing_email')
    ).toBeNull();
  });
});

describe('activeDisposition', () => {
  const DISMISSED_AT = NOW - 10 * HOUR;
  const dismissal = (gap: GapType) =>
    stored(gap, 'dismiss', { effective_ms: DISMISSED_AT });

  it('is null without a context or a disposition', () => {
    expect(activeDisposition(undefined, 'orphan', null, NOW)).toBeNull();
    expect(activeDisposition(context([]), 'orphan', null, NOW)).toBeNull();
  });

  it('holds a snooze until snooze_until, exclusive', () => {
    const until = NOW + HOUR;
    const ctx = context([
      stored('missing_phone', 'snooze', { snooze_until_ms: until }),
    ]);
    expect(activeDisposition(ctx, 'missing_phone', null, NOW)).toEqual({
      action: 'snooze',
      until: iso(until),
    });
    expect(activeDisposition(ctx, 'missing_phone', null, until)).toBeNull();
  });

  it.each([
    ['missing_email', 'has_email'],
    ['missing_phone', 'has_phone'],
    ['missing_linkedin', LINKEDIN_EVIDENCE_KEY],
    ['missing_company_relation', 'works_at'],
    ['incomplete_role', 'works_at'],
  ] as const)(
    '%s: ends on a %s write after the dismissal, not before it',
    (gap, key) => {
      expect(
        activeDisposition(
          context([dismissal(gap)], { [key]: DISMISSED_AT + 1 }),
          gap,
          null,
          NOW
        )
      ).toBeNull();
      for (const before of [DISMISSED_AT - 1, DISMISSED_AT - 1000]) {
        expect(
          activeDisposition(
            context([dismissal(gap)], { [key]: before }),
            gap,
            null,
            NOW
          )
        ).toEqual({ action: 'dismiss' });
      }
    }
  );

  it.each([
    'has_note',
    'participated_in',
    'has_social_profile',
    INCOMING_EVIDENCE_KEY,
  ])('a %s write never ends a field-gap dismissal', (key) => {
    for (const gap of [
      'missing_email',
      'missing_phone',
      'missing_linkedin',
      'missing_company_relation',
      'incomplete_role',
    ] as GapType[]) {
      expect(
        activeDisposition(
          context([dismissal(gap)], { [key]: NOW }),
          gap,
          null,
          NOW
        )
      ).toEqual({ action: 'dismiss' });
    }
  });

  it('a whole-second write in the dismissal second ends it; a fractional earlier one does not', () => {
    const at = Date.parse('2026-10-15T11:00:00.600Z');
    const ctx = (writeMs: number) =>
      context([stored('missing_email', 'dismiss', { effective_ms: at })], {
        has_email: writeMs,
      });
    // `2026-10-15 11:00:00` (zone-less, truncated) may be after .600.
    expect(
      activeDisposition(
        ctx(Date.parse('2026-10-15T11:00:00.000Z')),
        'missing_email',
        null,
        NOW
      )
    ).toBeNull();
    expect(
      activeDisposition(
        ctx(Date.parse('2026-10-15T10:59:59.000Z')),
        'missing_email',
        null,
        NOW
      )
    ).toEqual({ action: 'dismiss' });
    expect(
      activeDisposition(
        ctx(Date.parse('2026-10-15T11:00:00.500Z')),
        'missing_email',
        null,
        NOW
      )
    ).toEqual({ action: 'dismiss' });
  });

  it('orphan: any relation write after the dismissal, either direction, ends it', () => {
    for (const key of ['knows', 'has_note', INCOMING_EVIDENCE_KEY]) {
      expect(
        activeDisposition(
          context([dismissal('orphan')], { [key]: DISMISSED_AT + 1 }),
          'orphan',
          null,
          NOW
        )
      ).toBeNull();
    }
    expect(
      activeDisposition(context([dismissal('orphan')]), 'orphan', null, NOW)
    ).toEqual({ action: 'dismiss' });
  });

  it('stale_interaction: ends once the latest interaction is at or after dismissal minus the 90-day window', () => {
    const ctx = context([dismissal('stale_interaction')]);
    const boundary = DISMISSED_AT - RECENCY_HALF_LIFE_DAYS * MS_PER_DAY;
    expect(
      activeDisposition(ctx, 'stale_interaction', boundary, NOW)
    ).toBeNull();
    expect(
      activeDisposition(ctx, 'stale_interaction', boundary - 1, NOW)
    ).toEqual({ action: 'dismiss' });
    expect(activeDisposition(ctx, 'stale_interaction', null, NOW)).toEqual({
      action: 'dismiss',
    });
    // Relation writes are not stale_interaction evidence.
    expect(
      activeDisposition(
        context([dismissal('stale_interaction')], { has_note: NOW }),
        'stale_interaction',
        null,
        NOW
      )
    ).toEqual({ action: 'dismiss' });
  });
});

describe('applyGapSuppression', () => {
  const signals = [
    signal('orphan'),
    signal('missing_email'),
    signal('missing_phone'),
  ];

  it('returns the same list when there is no context (no disposition)', () => {
    expect(
      applyGapSuppression({
        signals,
        context: undefined,
        lastInteractionMs: null,
        now: NOW,
      })
    ).toBe(signals);
  });

  it('annotates every signal with null when include_dismissed has nothing to report', () => {
    expect(
      applyGapSuppression({
        signals,
        context: undefined,
        lastInteractionMs: null,
        now: NOW,
        includeDismissed: true,
      }).map((s) => s.disposition)
    ).toEqual([null, null, null]);
  });

  it('drops a hidden signal and keeps the order of the rest', () => {
    const ctx = context([stored('missing_email', 'dismiss')]);
    expect(
      applyGapSuppression({
        signals,
        context: ctx,
        lastInteractionMs: null,
        now: NOW,
      }).map((s) => s.gap_type)
    ).toEqual(['orphan', 'missing_phone']);
  });

  it('hides every grouped gap with a hidden orphan, annotated with the orphan disposition (AC13)', () => {
    const ctx = context([
      stored('orphan', 'snooze', { snooze_until_ms: NOW + HOUR }),
      stored('missing_phone', 'dismiss'),
    ]);
    expect(
      applyGapSuppression({
        signals,
        context: ctx,
        lastInteractionMs: null,
        now: NOW,
      })
    ).toEqual([]);
    const raw = applyGapSuppression({
      signals,
      context: ctx,
      lastInteractionMs: null,
      now: NOW,
      includeDismissed: true,
    });
    expect(raw.map((s) => s.disposition)).toEqual([
      { action: 'snooze', until: iso(NOW + HOUR) },
      { action: 'snooze', until: iso(NOW + HOUR) },
      { action: 'dismiss' },
    ]);
  });

  it('does not hide field gaps for an orphan disposition once orphan is resolved', () => {
    const ctx = context([stored('orphan', 'dismiss')]);
    expect(
      applyGapSuppression({
        signals: [signal('missing_email')],
        context: ctx,
        lastInteractionMs: null,
        now: NOW,
      }).map((s) => s.gap_type)
    ).toEqual(['missing_email']);
  });
});

describe('readDispositionContexts', () => {
  function reader(
    rows: ObservationRecord[],
    ancestors: { contact_id: string; ancestor_id: string }[] = [],
    evidence: {
      entity_id: string;
      evidence_key: string;
      last_write_jd: number | null;
    }[] = []
  ) {
    return {
      getDispositions: vi.fn((ids: readonly string[] | null) =>
        ids === null ? rows : rows.filter((r) => ids.includes(r.entity_id))
      ),
      getMergeAncestors: vi.fn(() => ancestors),
      getRelationWriteEvidence: vi.fn(() => evidence),
    } satisfies GapDispositionReader;
  }

  it('makes no evidence read when nobody has a disposition', () => {
    const r = reader([]);
    expect(readDispositionContexts(r, ['c1'], NOW).size).toBe(0);
    expect(r.getRelationWriteEvidence).not.toHaveBeenCalled();
  });

  it('reads own and inherited dispositions for the requested contacts, own first at an equal time', () => {
    const stamp = iso(NOW - HOUR);
    const r = reader(
      [
        record(
          { gap_type: 'orphan', action: 'dismiss' },
          { entity_id: 'loser', observed_at: stamp, id: 'inherited' }
        ),
        record(
          { gap_type: 'orphan', action: 'dismiss' },
          { entity_id: 'c1', observed_at: stamp, id: 'own' }
        ),
        record({ gap_type: 'nope', action: 'dismiss' }, { entity_id: 'c1' }),
      ],
      [{ contact_id: 'c1', ancestor_id: 'loser' }],
      [
        // 2440587.5 is the Unix epoch as a Julian day.
        {
          entity_id: 'c1',
          evidence_key: 'has_email',
          last_write_jd: 2440587.5 + NOW / MS_PER_DAY,
        },
        { entity_id: 'c1', evidence_key: 'knows', last_write_jd: 0 },
        { entity_id: 'c1', evidence_key: 'has_phone', last_write_jd: null },
      ]
    );
    const ctx = readDispositionContexts(r, ['c1'], NOW).get('c1')!;
    expect(r.getDispositions).toHaveBeenCalledWith(['c1', 'loser']);
    expect(r.getRelationWriteEvidence).toHaveBeenCalledWith(['c1']);
    expect(ctx.dispositions.map((d) => [d.id, d.inherited])).toEqual([
      ['own', false],
      ['inherited', true],
    ]);
    expect([...ctx.relationWriteMs]).toEqual([['has_email', NOW]]);
  });

  it('covers every contact with own or inherited dispositions when no ids are given (rollup)', () => {
    const r = reader(
      [
        record({ gap_type: 'orphan', action: 'dismiss' }, { entity_id: 'a' }),
        record(
          { gap_type: 'orphan', action: 'dismiss' },
          { entity_id: 'loser' }
        ),
      ],
      [{ contact_id: 'b', ancestor_id: 'loser' }]
    );
    const contexts = readDispositionContexts(r, null, NOW);
    expect(r.getDispositions).toHaveBeenCalledWith(null);
    expect(r.getMergeAncestors).toHaveBeenCalledWith(null);
    expect([...contexts.keys()].sort()).toEqual(['a', 'b', 'loser']);
    expect(contexts.get('b')!.dispositions[0].inherited).toBe(true);
  });
});

describe('GapAnalysisService with a disposition reader', () => {
  const CONTACT = {
    id: 'c1',
    type: 'Contact',
    properties: {},
    created_at: iso(NOW - 365 * MS_PER_DAY),
    last_interaction_at: null,
  };

  function service(rows: ObservationRecord[]) {
    const dispositions: GapDispositionReader = {
      getDispositions: vi.fn(() => rows),
      getMergeAncestors: vi.fn(() => []),
      getRelationWriteEvidence: vi.fn(() => []),
    };
    return {
      dispositions,
      service: new GapAnalysisService(
        {
          getEntity: vi.fn(async () => ({ success: true, data: CONTACT })),
        } as any,
        {
          getEntityRelations: vi.fn(async () => ({ success: true, data: [] })),
        } as any,
        undefined,
        dispositions
      ),
    };
  }

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
  });
  afterEach(() => vi.useRealTimers());

  it('hides a dismissed gap with one disposition read per call, and returns it annotated on request', async () => {
    const { service: svc, dispositions } = service([
      record({ gap_type: 'missing_phone', action: 'dismiss' }),
    ]);
    const shown = await svc.analyze('c1');
    expect(shown.map((g) => g.gap_type)).not.toContain('missing_phone');
    expect(shown.every((g) => !('disposition' in g))).toBe(true);
    expect(dispositions.getDispositions).toHaveBeenCalledTimes(1);

    const raw = await svc.analyze('c1', { include_dismissed: true });
    expect(
      raw.find((g) => g.gap_type === 'missing_phone')!.disposition
    ).toEqual({
      action: 'dismiss',
    });
    expect(
      raw.find((g) => g.gap_type === 'missing_email')!.disposition
    ).toBeNull();
  });
});

describe('GapDispositionRecorder', () => {
  let rawDb: Database.Database;
  let analyze: ReturnType<typeof vi.fn>;
  let create: ReturnType<typeof vi.fn>;
  let recorder: GapDispositionRecorder;
  const emitted: GapType[] = ['orphan', 'missing_email'];

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
    rawDb = new Database(':memory:');
    createGapRollupSchema(rawDb);
    gapRollupSeeder(rawDb).entity('c1', 'Contact');
    analyze = vi.fn(async () => ({
      gaps: emitted.map(signal),
      lastInteractionMs: null,
    }));
    create = vi.fn(() => iso(NOW));
    const reader: GapDispositionReader = {
      getDispositions: vi.fn(() => [
        record(
          { gap_type: 'missing_email', action: 'dismiss' },
          { id: 'prev' }
        ),
      ]),
      getMergeAncestors: vi.fn(() => []),
      getRelationWriteEvidence: vi.fn(() => []),
    };
    recorder = new GapDispositionRecorder(
      gapRollupDbAccess(rawDb),
      { analyzeDetailed: analyze } as any,
      reader,
      { create } as any
    );
  });

  afterEach(() => {
    vi.useRealTimers();
    rawDb.close();
  });

  it.each([
    [{ gap_type: 'missing_fax', action: 'dismiss' }],
    [{ gap_type: 'orphan', action: 'hide' }],
    [{ gap_type: 'orphan', action: 'snooze' }],
    [
      {
        gap_type: 'orphan',
        action: 'snooze',
        snooze_days: MIN_SNOOZE_DAYS - 1,
      },
    ],
    [
      {
        gap_type: 'orphan',
        action: 'snooze',
        snooze_days: MAX_SNOOZE_DAYS + 1,
      },
    ],
    [{ gap_type: 'orphan', action: 'snooze', snooze_days: 2.5 }],
    [{ gap_type: 'orphan', action: 'dismiss', snooze_days: 7 }],
    [{ gap_type: 'orphan', action: 'dismiss', reason: 'x'.repeat(501) }],
  ])('rejects %o before any read or write', async (options) => {
    await expect(
      recorder.record({ entity_id: 'c1', ...(options as any) })
    ).rejects.toBeInstanceOf(ValidationError);
    expect(analyze).not.toHaveBeenCalled();
    expect(create).not.toHaveBeenCalled();
  });

  it('rejects a dismissal of a gap analyze does not emit (AC12)', async () => {
    await expect(
      recorder.record({
        entity_id: 'c1',
        gap_type: 'missing_phone',
        action: 'dismiss',
      })
    ).rejects.toThrow('not currently shown');
    expect(analyze).toHaveBeenCalledWith('c1', { include_dismissed: true });
    expect(create).not.toHaveBeenCalled();
  });

  it('propagates the analyze error contract for a bad contact', async () => {
    analyze.mockRejectedValueOnce(new Error('gapAnalysis: entity x not found'));
    await expect(
      recorder.record({ entity_id: 'x', gap_type: 'orphan', action: 'dismiss' })
    ).rejects.toThrow('not found');
    expect(create).not.toHaveBeenCalled();
  });

  it('re-checks the contact inside the write transaction (a merge may have deleted it)', async () => {
    rawDb
      .prepare(
        `UPDATE entities SET is_current = 0, deleted_at = ? WHERE id = 'c1'`
      )
      .run(iso(NOW));
    await expect(
      recorder.record({
        entity_id: 'c1',
        gap_type: 'orphan',
        action: 'dismiss',
      })
    ).rejects.toThrow('not found');
    expect(create).not.toHaveBeenCalled();
  });

  it('appends a snooze with snooze_until = now + days', async () => {
    const rec = await recorder.record({
      entity_id: 'c1',
      gap_type: 'orphan',
      action: 'snooze',
      snooze_days: 30,
      reason: 'travelling',
      created_by: 'user-1',
    });
    expect(rec).toMatchObject({
      action: 'snooze',
      observed_at: iso(NOW),
      snooze_until: iso(NOW + 30 * MS_PER_DAY),
      reverts_id: null,
    });
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        id: rec.id,
        entity_id: 'c1',
        observation_type: 'gap_disposition',
        category: 'user_action',
        source: 'gap_analysis',
        confidence: 1,
        created_by: 'user-1',
        properties: {
          gap_type: 'orphan',
          action: 'snooze',
          snooze_until: iso(NOW + 30 * MS_PER_DAY),
          reason: 'travelling',
        },
      })
    );
  });

  it('returns the timestamp the repository stamped', async () => {
    create.mockReturnValueOnce('2026-10-15T12:00:00.123Z');
    const rec = await recorder.record({
      entity_id: 'c1',
      gap_type: 'orphan',
      action: 'dismiss',
    });
    expect(rec.observed_at).toBe('2026-10-15T12:00:00.123Z');
    expect(create.mock.calls[0][0]).not.toHaveProperty('observed_at');
  });

  it('a clear reverts the disposition in force, even for a gap no longer emitted', async () => {
    analyze.mockResolvedValueOnce({ gaps: [], lastInteractionMs: null });
    const rec = await recorder.record({
      entity_id: 'c1',
      gap_type: 'missing_email',
      action: 'clear',
    });
    expect(rec.reverts_id).toBe('prev');
    expect(create.mock.calls[0][0].properties).toEqual({
      gap_type: 'missing_email',
      action: 'clear',
      reverts_id: 'prev',
    });
  });

  it('rejects a clear with nothing to clear', async () => {
    await expect(
      recorder.record({ entity_id: 'c1', gap_type: 'orphan', action: 'clear' })
    ).rejects.toThrow('no active disposition to clear');
    expect(create).not.toHaveBeenCalled();
  });

  it('rejects a clear of an inactive disposition, so an older one is not revived', async () => {
    const reader: GapDispositionReader = {
      getDispositions: vi.fn(() => [
        record(
          {
            gap_type: 'missing_phone',
            action: 'snooze',
            snooze_until: iso(NOW - 1),
          },
          { id: 'expired', observed_at: iso(NOW - MS_PER_DAY) }
        ),
        record(
          { gap_type: 'missing_phone', action: 'dismiss' },
          { id: 'older', observed_at: iso(NOW - 2 * MS_PER_DAY) }
        ),
        record(
          { gap_type: 'stale_interaction', action: 'dismiss' },
          { id: 'ended', observed_at: iso(NOW - HOUR) }
        ),
      ]),
      getMergeAncestors: vi.fn(() => []),
      getRelationWriteEvidence: vi.fn(() => []),
    };
    recorder = new GapDispositionRecorder(
      gapRollupDbAccess(rawDb),
      { analyzeDetailed: analyze } as any,
      reader,
      { create } as any
    );
    await expect(
      recorder.record({
        entity_id: 'c1',
        gap_type: 'missing_phone',
        action: 'clear',
      })
    ).rejects.toThrow('no active disposition');

    // A stale_interaction dismissal ended by a recent interaction.
    analyze.mockResolvedValueOnce({
      gaps: [],
      lastInteractionMs: NOW - MS_PER_DAY,
    });
    await expect(
      recorder.record({
        entity_id: 'c1',
        gap_type: 'stale_interaction',
        action: 'clear',
      })
    ).rejects.toThrow('no active disposition');
    expect(create).not.toHaveBeenCalled();
  });
});

describe('InsightsService: rollup open count and recordGapDisposition', () => {
  let rawDb: Database.Database;
  let service: InsightsService;
  let port: RecordingGraphChangePort;

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
    rawDb = new Database(':memory:');
    createGapRollupSchema(rawDb);
    const seed = gapRollupSeeder(rawDb);
    seed.entity('c1', 'Contact');
    seed.entity('c2', 'Contact');
    const contact = {
      id: 'c1',
      type: 'Contact',
      properties: {},
      created_at: '2026-01-01 00:00:00',
    };
    port = createRecordingGraphChangePort();
    service = new InsightsService(
      gapRollupDbAccess(rawDb),
      { getEntity: vi.fn(async () => ({ success: true, data: contact })) },
      null,
      { getEntityRelations: vi.fn(async () => ({ success: true, data: [] })) },
      port
    );
  });

  afterEach(() => {
    vi.useRealTimers();
    rawDb.close();
  });

  it('open drops by one per dismissed gap while total is unchanged', async () => {
    const before = (await service.gapRollup()).data!.counts;
    expect(before.missing_email).toEqual({ total: 2, open: 2 });

    const written = await service.recordGapDisposition({
      entity_id: 'c1',
      gap_type: 'missing_email',
      action: 'dismiss',
    });
    expect(written.success).toBe(true);
    // Story 80.3 (AD-28): the disposition is an observation, not a facade
    // write, so the service announces the contact itself.
    expect(port.changes).toEqual([
      { entity_type: 'Contact', operation: 'updated', entity_ids: ['c1'] },
    ]);

    const after = (await service.gapRollup()).data!.counts;
    expect(after.missing_email).toEqual({ total: 2, open: 1 });
    expect(after.missing_phone).toEqual(before.missing_phone);
  });

  it('returns a failed result, writing nothing, for an invalid request', async () => {
    const result = await service.recordGapDisposition({
      entity_id: 'c1',
      gap_type: 'missing_email',
      action: 'snooze',
      snooze_days: 0,
    });
    expect(result.success).toBe(false);
    expect(
      rawDb.prepare(`SELECT COUNT(*) AS n FROM observations`).get()
    ).toEqual({ n: 0 });
    expect(port.changes).toEqual([]);
  });
});
