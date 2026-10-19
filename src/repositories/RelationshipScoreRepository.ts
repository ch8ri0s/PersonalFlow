// SPDX-License-Identifier: EUPL-1.2
import type { IDatabaseAccess } from '../types/IDatabaseAccess';
import { meetingSize } from '../services/kg/relationship/coAttendanceScoring';
import type {
  RelationshipScoreRow,
  ScoringFacts,
} from './RelationshipScoreRepository.types';

const DAY_MS = 86_400_000;
const WINDOW_DAYS = 365;
/** Interaction types that count toward the email / calendar `mix` term. */
const EMAIL_TYPE = 'email';
const CALENDAR_TYPE = 'meeting';

interface ScoreDbRow extends Omit<
  RelationshipScoreRow,
  'has_email_12m' | 'has_calendar_12m'
> {
  has_email_12m: number;
  has_calendar_12m: number;
}

const toRow = (r: ScoreDbRow): RelationshipScoreRow => ({
  ...r,
  has_email_12m: r.has_email_12m === 1,
  has_calendar_12m: r.has_calendar_12m === 1,
});

/**
 * Story 11.2: store + read side for the `relationship_scores` satellite.
 * All SQL for the score lives here (handlers and services never touch the db).
 * Holds no try/catch: transaction-participating like its sibling
 * {@link ContactInteractionRepository}.
 */
export class RelationshipScoreRepository {
  constructor(private readonly db: IDatabaseAccess) {}

  upsert(row: RelationshipScoreRow): void {
    this.db
      .prepare(
        `INSERT INTO relationship_scores
          (contact_id, score, band, recency, frequency, mix, coattend,
           days_since_last, interactions_12m, last_interaction_at,
           has_email_12m, has_calendar_12m, meeting_count,
           formula_version, computed_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(contact_id) DO UPDATE SET
           score = excluded.score, band = excluded.band,
           recency = excluded.recency, frequency = excluded.frequency,
           mix = excluded.mix, coattend = excluded.coattend,
           days_since_last = excluded.days_since_last,
           interactions_12m = excluded.interactions_12m,
           last_interaction_at = excluded.last_interaction_at,
           has_email_12m = excluded.has_email_12m,
           has_calendar_12m = excluded.has_calendar_12m,
           meeting_count = excluded.meeting_count,
           formula_version = excluded.formula_version,
           computed_at = excluded.computed_at`
      )
      .run(
        row.contact_id,
        row.score,
        row.band,
        row.recency,
        row.frequency,
        row.mix,
        row.coattend,
        row.days_since_last,
        row.interactions_12m,
        row.last_interaction_at,
        row.has_email_12m ? 1 : 0,
        row.has_calendar_12m ? 1 : 0,
        row.meeting_count,
        row.formula_version,
        row.computed_at
      );
  }

  get(contactId: string): RelationshipScoreRow | null {
    const r = this.db
      .prepare(`SELECT * FROM relationship_scores WHERE contact_id = ?`)
      .get(contactId) as ScoreDbRow | undefined;
    return r ? toRow(r) : null;
  }

  /** Scores for `contactIds`, or every score when omitted. */
  list(contactIds?: readonly string[]): RelationshipScoreRow[] {
    if (contactIds === undefined) {
      return (
        this.db
          .prepare(`SELECT * FROM relationship_scores`)
          .all() as ScoreDbRow[]
      ).map(toRow);
    }
    if (contactIds.length === 0) return [];
    const marks = contactIds.map(() => '?').join(',');
    return (
      this.db
        .prepare(
          `SELECT * FROM relationship_scores WHERE contact_id IN (${marks})`
        )
        .all(...contactIds) as ScoreDbRow[]
    ).map(toRow);
  }

  /** Newest `computed_at` (epoch ms), or null when no pass has ever run. */
  latestComputedAt(): number | null {
    const r = this.db
      .prepare(`SELECT MAX(computed_at) AS at FROM relationship_scores`)
      .get() as { at: number | null } | undefined;
    return r?.at ?? null;
  }

  contactExists(contactId: string): boolean {
    return (
      this.db
        .prepare(
          `SELECT 1 AS x FROM entities
           WHERE id = ? AND type = 'Contact' AND is_current = 1`
        )
        .get(contactId) !== undefined
    );
  }

  /** Keyset page of current Contact ids strictly after `afterId`, id order. */
  listContactIdsAfter(afterId: string | null, limit: number): string[] {
    const rows = this.db
      .prepare(
        `SELECT id FROM entities
         WHERE type = 'Contact' AND is_current = 1 AND id > ?
         ORDER BY id LIMIT ?`
      )
      .all(afterId ?? '', limit) as { id: string }[];
    return rows.map((r) => r.id);
  }

  /**
   * Everything the formula needs for one contact. `last_interaction_at` ignores
   * rows dated after `nowMs` (corrupt future timestamps must not pin "last met"
   * to the future); the 12-month window is `(nowMs - 365d, nowMs]`.
   */
  getScoringFacts(contactId: string, nowMs: number): ScoringFacts {
    const nowIso = new Date(nowMs).toISOString();
    const sinceIso = new Date(nowMs - WINDOW_DAYS * DAY_MS).toISOString();

    const last = this.db
      .prepare(
        `SELECT MAX(occurred_at) AS at FROM contact_interactions
         WHERE contact_id = ? AND occurred_at <= ?`
      )
      .get(contactId, nowIso) as { at: string | null };

    const win = this.db
      .prepare(
        `SELECT COUNT(*) AS n,
                COALESCE(SUM(interaction_type = ?), 0) AS emails,
                COALESCE(SUM(interaction_type = ?), 0) AS meetings
         FROM contact_interactions
         WHERE contact_id = ? AND occurred_at > ? AND occurred_at <= ?`
      )
      .get(EMAIL_TYPE, CALENDAR_TYPE, contactId, sinceIso, nowIso) as {
      n: number;
      emails: number;
      meetings: number;
    };

    const meetingRows = this.db
      .prepare(
        `SELECT m.properties AS props,
                (SELECT COUNT(*) FROM relations a
                  WHERE a.to_entity_id = m.id
                    AND a.relation_type = 'participated_in'
                    AND a.is_current = 1 AND a.deleted_at IS NULL) AS attendees
         FROM relations r
         JOIN entities m ON m.id = r.to_entity_id
         WHERE r.from_entity_id = ?
           AND r.relation_type = 'participated_in'
           AND r.is_current = 1 AND r.deleted_at IS NULL
           AND m.type = 'Meeting' AND m.is_current = 1
           AND COALESCE(json_extract(r.properties, '$.responseStatus'), '') <> 'declined'`
      )
      .all(contactId) as { props: string | null; attendees: number }[];

    const meetings = meetingRows.map((row) => {
      const props = parseProps(row.props);
      return {
        start_at: typeof props.startAt === 'string' ? props.startAt : null,
        invited_count: meetingSize(row.attendees, props),
      };
    });

    return {
      last_interaction_at: last.at,
      interactions_12m: win.n,
      has_email_12m: win.emails > 0,
      has_calendar_12m: win.meetings > 0,
      meetings,
    };
  }
}

function parseProps(raw: string | null): Record<string, unknown> {
  if (!raw) return {};
  try {
    const v: unknown = JSON.parse(raw);
    return v && typeof v === 'object' ? (v as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}
