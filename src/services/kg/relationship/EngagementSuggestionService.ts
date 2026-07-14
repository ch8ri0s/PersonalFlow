// SPDX-License-Identifier: EUPL-1.2
/**
 * EngagementSuggestionService — Story 55.2 (Epic 55 "Freshness Cockpit").
 *
 * Backs the `relationship:getEngagementSuggestions` IPC channel: produces a
 * ranked list of contacts going stale so the user can reconnect before a
 * relationship goes cold. This story ships the **backend only** — there is no
 * live renderer consumer yet (the reconnect UI is a later Epic 55 story). It
 * establishes the ranked-suggestion contract the UI will consume.
 *
 * CONTRACT / CONVENTION:
 *   - The service emits **snake_case** at the IPC boundary (backend convention).
 *     The renderer `relationshipClient` applies the standard camelCase response
 *     transform, so the renderer-side `EngagementSuggestion` type is camelCase
 *     (`src/renderer/src/components/intelligence/types/connectionRecommendationTypes.ts`).
 *   - **No user-facing prose is baked into the payload.** The service returns
 *     i18n keys + interpolation params (`title_key`, `description_key`,
 *     `description_params`, `action_key`); the renderer localizes them. This
 *     keeps the backend locale-agnostic (CLAUDE.md i18n rule).
 *
 * RANKING (deterministic, no LLM — AC7):
 *   - Reuses {@link SuggestionScoringService.computeRecencyScore} (the existing
 *     exponential decay with a 90-day half-life). We do NOT write a second
 *     decay function.
 *   - The "recency signal" fed to the scorer is the MOST RECENT of the
 *     contact's `entities.last_verified_at` (verification recency, Story 55.1)
 *     and `entities.last_interaction_at` (interaction recency, denormalized from
 *     `contact_interactions` by Story 55.5 — repointed off the dead
 *     `contact_list_cache.last_interaction_date`). Candidates are ordered
 *     ascending by score (stalest first = lowest score), with a `contact_id`
 *     tiebreaker for equal scores so ordering is fully deterministic (AC7). A
 *     future-dated signal (corruption / clock skew) is *rejected* — not clamped
 *     — so it cannot win max() and make a stale contact look freshly touched.
 *
 * GRACEFUL DEGRADATION (AC3):
 *   - The interaction signal is read from `entities.last_interaction_at`
 *     (populated by Stories 55.4/55.5, and aliased to `last_interaction_date`
 *     in the candidate query). When it is NULL — the contact has no recorded
 *     email/calendar interaction — ranking falls back to `last_verified_at`
 *     alone; `recency_source` reports which signal drove the score. Full
 *     verification+interaction ranking activates automatically for any contact
 *     that has an interaction on file — no code change required.
 *
 * NEVER-VERIFIED POLICY (decided: EXCLUDE — policy 1 in the story Dev Notes):
 *   - A contact with BOTH `last_verified_at` AND `last_interaction_date` NULL
 *     has zero freshness signal, so there is nothing to be "stale" relative to.
 *     Such contacts are filtered out at the SQL layer.
 *
 * URGENCY TIERS (documented cutoffs, AC4):
 *   - days_since_contact > 365 → 'high'
 *   - days_since_contact > 180 → 'medium'
 *   - otherwise               → 'low'
 *
 * CANDIDATE SOURCE (AC1/AC2): reads contact identity/channels from
 * `contact_list_cache` (name / primary_email / primary_phone / linkedin_url)
 * LEFT JOINed to `entities`, whose `last_verified_at` (55.1) and
 * `last_interaction_at` (55.5) supply BOTH freshness signals. The
 * `last_interaction_date` alias is retained so the scoring code is unchanged.
 */
import type { IDatabaseAccess } from '../../../types/IDatabaseAccess';
import { SuggestionScoringService } from '../integrations/SuggestionScoringService';

/** Milliseconds per day (matches SuggestionScoringService). */
const MS_PER_DAY = 86_400_000;

/** Urgency cutoffs in whole days since the last freshness signal. */
const HIGH_URGENCY_DAYS = 365;
const MEDIUM_URGENCY_DAYS = 180;

/** Default / maximum number of suggestions returned when unbounded. */
const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 100;

/** i18n key namespace consumed by the (future) renderer. */
const TITLE_KEY = 'suggestions.reconnect.title';
const DESCRIPTION_KEY = 'suggestions.reconnect.description';
const ACTION_KEY_BY_CHANNEL = {
  email: 'suggestions.action.email',
  phone: 'suggestions.action.phone',
  linkedin: 'suggestions.action.linkedin',
  meeting: 'suggestions.action.meeting',
} as const;

export type Urgency = 'high' | 'medium' | 'low';
export type RecencySource = 'verification' | 'interaction';
export type ActionChannel = 'email' | 'phone' | 'linkedin' | 'meeting';

/**
 * Snake_case reconnect suggestion emitted at the IPC boundary. The renderer's
 * camelCase transform converts these keys (`contact_id` → `contactId`, etc.);
 * the camelCase mirror lives in the renderer `EngagementSuggestion` type. No
 * localized prose here — only i18n keys + params.
 */
export interface EngagementSuggestion {
  id: string;
  contact_id: string;
  contact_name: string | null;
  suggestion_type: 'reconnect';
  urgency: Urgency;
  /** i18n key for the suggestion title. Params in {@link description_params}. */
  title_key: string;
  /** i18n key for the suggestion body. */
  description_key: string;
  /** Interpolation params shared by title/description keys. */
  description_params: { name: string | null; days: number };
  context: {
    /** Days since the most-recent freshness signal (clamped ≥ 0). */
    days_since_contact: number;
    /** Actual last interaction timestamp (ISO); null when never interacted. */
    last_interaction: string | null;
    /** Which signal drove the score — lets the UI phrase accurately. */
    recency_source: RecencySource;
  };
  recommended_actions: Array<{
    /** i18n key for the action label. */
    action_key: string;
    channel: ActionChannel;
  }>;
}

/** Options accepted by {@link EngagementSuggestionService.getReconnectSuggestions}. */
export interface ReconnectSuggestionOptions {
  limit?: number;
  urgency?: Urgency;
}

/** Raw candidate row shape returned by the candidate query. */
interface CandidateRow {
  contact_id: string;
  contact_name: string | null;
  last_interaction_date: string | null;
  primary_email: string | null;
  primary_phone: string | null;
  linkedin_url: string | null;
  last_verified_at: string | null;
}

export class EngagementSuggestionService {
  private readonly scorer: SuggestionScoringService;

  constructor(
    private readonly db: IDatabaseAccess,
    scorer: SuggestionScoringService = new SuggestionScoringService()
  ) {
    this.scorer = scorer;
  }

  /**
   * Return reconnect suggestions ordered stalest-first.
   *
   * @param options.limit   Max suggestions (default {@link DEFAULT_LIMIT},
   *                         capped at {@link MAX_LIMIT}).
   * @param options.urgency Optional tier filter ('high' | 'medium' | 'low').
   */
  async getReconnectSuggestions(
    options: ReconnectSuggestionOptions = {}
  ): Promise<EngagementSuggestion[]> {
    const now = Date.now();
    const rows = await this.loadCandidates();

    // Compute score + days for each candidate, dropping any whose freshness
    // signals fail to parse (defensive — the SQL WHERE already excludes rows
    // where both are NULL).
    const scored = rows
      .map((row) => this.scoreCandidate(row, now))
      .filter((entry): entry is ScoredCandidate => entry !== null);

    // Stalest first = ascending recency score (lowest = oldest touch). The
    // `contact_id` tiebreaker keeps ordering deterministic for equal scores
    // (AC7) regardless of SQLite row order at the `limit` boundary. Compare by
    // raw code-unit order (not `localeCompare`), so ordering is independent of
    // the host locale / ICU build and never throws on a null id.
    scored.sort(
      (a, b) =>
        a.score - b.score || compareIds(a.row.contact_id, b.row.contact_id)
    );

    const suggestions = scored.map((entry) => this.toSuggestion(entry));

    const filtered = options.urgency
      ? suggestions.filter((s) => s.urgency === options.urgency)
      : suggestions;

    const limit = this.resolveLimit(options.limit);
    return filtered.slice(0, limit);
  }

  /**
   * Query contacts with at least one freshness signal. The never-verified
   * EXCLUDE policy is enforced here: rows where BOTH `last_verified_at` and
   * `last_interaction_date` are NULL are omitted.
   */
  private async loadCandidates(): Promise<CandidateRow[]> {
    const sql = `
      SELECT
        clc.id                    AS contact_id,
        clc.name                  AS contact_name,
        e.last_interaction_at     AS last_interaction_date,
        clc.primary_email         AS primary_email,
        clc.primary_phone         AS primary_phone,
        clc.linkedin_url          AS linkedin_url,
        e.last_verified_at        AS last_verified_at
      FROM contact_list_cache clc
      LEFT JOIN entities e ON e.id = clc.id
      WHERE e.last_verified_at IS NOT NULL
         OR e.last_interaction_at IS NOT NULL
    `;
    return this.db.all<CandidateRow>(sql);
  }

  /**
   * Compute the recency signal (most recent of verification / interaction,
   * each clamped to `now`), its decay score, days-since-contact, and which
   * signal won. Returns null when neither timestamp parses to a valid date.
   */
  private scoreCandidate(
    row: CandidateRow,
    now: number
  ): ScoredCandidate | null {
    // Reject future signals: a timestamp after `now` (corruption / clock skew)
    // is untrustworthy, so it is ignored rather than allowed to win max() and
    // make a stale contact look freshly touched. Ranking falls back to the
    // other signal; if neither is trustworthy the candidate is dropped.
    const verifiedMs = rejectFuture(toMs(row.last_verified_at), now);
    const interactionMs = rejectFuture(toMs(row.last_interaction_date), now);

    if (verifiedMs === null && interactionMs === null) return null;

    // max(...) over the non-null signals — graceful degradation lives here.
    const recencyMs = Math.max(
      verifiedMs ?? Number.NEGATIVE_INFINITY,
      interactionMs ?? Number.NEGATIVE_INFINITY
    );

    // The winning signal decides how the UI phrases the suggestion. Ties (and
    // the verification-only case) attribute to verification.
    const recencySource: RecencySource =
      interactionMs !== null && interactionMs >= (verifiedMs ?? interactionMs)
        ? 'interaction'
        : 'verification';

    const recencyIso = new Date(recencyMs).toISOString();
    const score = this.scorer.computeRecencyScore(recencyIso);
    const daysSinceContact = Math.max(
      0,
      Math.floor((now - recencyMs) / MS_PER_DAY)
    );

    // context.last_interaction is the ACTUAL interaction timestamp (or null) —
    // never the verification signal.
    const lastInteractionIso =
      interactionMs !== null ? new Date(interactionMs).toISOString() : null;

    return {
      row,
      score,
      daysSinceContact,
      recencySource,
      lastInteractionIso,
    };
  }

  /** Map a scored candidate to the snake_case, i18n-key payload. */
  private toSuggestion(entry: ScoredCandidate): EngagementSuggestion {
    const { row, daysSinceContact, recencySource, lastInteractionIso } = entry;
    const urgency = urgencyFor(daysSinceContact);

    return {
      id: `reconnect:${row.contact_id}`,
      contact_id: row.contact_id,
      contact_name: row.contact_name,
      suggestion_type: 'reconnect',
      urgency,
      title_key: TITLE_KEY,
      description_key: DESCRIPTION_KEY,
      description_params: { name: row.contact_name, days: daysSinceContact },
      context: {
        days_since_contact: daysSinceContact,
        last_interaction: lastInteractionIso,
        recency_source: recencySource,
      },
      recommended_actions: buildRecommendedActions(row),
    };
  }

  private resolveLimit(requested?: number): number {
    if (
      requested === undefined ||
      !Number.isFinite(requested) ||
      requested <= 0
    ) {
      return DEFAULT_LIMIT;
    }
    return Math.min(Math.floor(requested), MAX_LIMIT);
  }
}

/** Internal scored-candidate carrier. */
interface ScoredCandidate {
  row: CandidateRow;
  score: number;
  daysSinceContact: number;
  recencySource: RecencySource;
  lastInteractionIso: string | null;
}

/** Parse a timestamp string to epoch ms, or null when absent/unparseable. */
function toMs(value: string | null): number | null {
  if (!value) return null;
  const ms = new Date(value).getTime();
  return Number.isNaN(ms) ? null : ms;
}

/** Reject a future signal (a freshness signal can never be after `now`). */
function rejectFuture(ms: number | null, now: number): number | null {
  return ms === null || ms > now ? null : ms;
}

/**
 * Locale-independent, null-safe comparison for the score tiebreaker. Uses raw
 * code-unit order (not `localeCompare`) so tie ordering is identical across
 * hosts/ICU builds; a null id sorts as empty string rather than throwing.
 */
function compareIds(a: string | null, b: string | null): number {
  const x = a ?? '';
  const y = b ?? '';
  if (x < y) return -1;
  if (x > y) return 1;
  return 0;
}

/** Map days-since-contact to an urgency tier (documented cutoffs). */
function urgencyFor(days: number): Urgency {
  if (days > HIGH_URGENCY_DAYS) return 'high';
  if (days > MEDIUM_URGENCY_DAYS) return 'medium';
  return 'low';
}

/**
 * Build data-driven reconnect actions from the channels a contact actually has,
 * as i18n keys (no prose). Falls back to an in-person meeting when no contact
 * channel is on file. The UI renders up to two.
 */
function buildRecommendedActions(
  row: CandidateRow
): EngagementSuggestion['recommended_actions'] {
  const actions: EngagementSuggestion['recommended_actions'] = [];
  if (row.primary_email) {
    actions.push({ action_key: ACTION_KEY_BY_CHANNEL.email, channel: 'email' });
  }
  if (row.primary_phone) {
    actions.push({ action_key: ACTION_KEY_BY_CHANNEL.phone, channel: 'phone' });
  }
  if (row.linkedin_url) {
    actions.push({
      action_key: ACTION_KEY_BY_CHANNEL.linkedin,
      channel: 'linkedin',
    });
  }
  if (actions.length === 0) {
    actions.push({
      action_key: ACTION_KEY_BY_CHANNEL.meeting,
      channel: 'meeting',
    });
  }
  return actions;
}
