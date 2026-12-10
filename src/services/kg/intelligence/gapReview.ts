// SPDX-License-Identifier: EUPL-1.2
/**
 * "What to Fix" review list (Epic 49, Story 49.5): every contact with open
 * gaps, prioritized and paged.
 *
 * Built from the same bulk pass as the rollup ({@link evaluateContactGaps}),
 * so it shares the 49.1 rules and the 49.4 suppression and never calls
 * `gapAnalysis` per contact. The pass yields each contact's open gaps; this
 * module only applies the surface's `missing_linkedin` display rule, orders
 * and pages in memory.
 *
 * Order (AC1): highest severity, then (once Epic 11.2 exists) relationship
 * strength, then the number of listed gaps, then `entities.last_interaction_at`
 * (most recent first, nulls last), then `entity_id` ascending. Gaps within a
 * contact keep `analyze` order.
 */

import type {
  GapReviewItem,
  GapReviewOptions,
  GapReviewPage,
  GapSignal,
  GapType,
} from '../IntelligenceService.types';
import { ValidationError } from '../../../utils/errors';
import { toMs } from './gapPrimitives';
import { hasRole, hasTypedCompany } from './gapPresence';
import {
  evaluateContactGaps,
  type ContactGapEvaluation,
  type GapRollupReads,
} from './gapRollup';
import type { GapDispositionReader } from './gapDisposition';
import {
  GAP_REVIEW_PAGE_SIZE,
  GAP_REVIEW_MAX_PAGE_SIZE,
  GAP_REVIEW_MAX_PAGE,
  GAP_REVIEW_MAX_FOCUS_IDS,
} from '../../../shared/gapReviewLimits';

export {
  GAP_REVIEW_PAGE_SIZE,
  GAP_REVIEW_MAX_PAGE_SIZE,
  GAP_REVIEW_MAX_PAGE,
  GAP_REVIEW_MAX_FOCUS_IDS,
};

const SEVERITY_RANK: Record<GapSignal['severity'], number> = {
  high: 0,
  medium: 1,
  low: 2,
};

/**
 * A relationship-strength score per contact (Epic 11, Story 11.2). Higher is
 * stronger; null when the contact has none.
 */
export interface RelationshipStrengthCapability {
  strengthOf(entityId: string): number | null;
}

/**
 * Runtime probe for relationship strength (AC2). Epic 11.2 has not shipped,
 * so no score exists anywhere in `src/` and this reports absent. When 11.2
 * lands, this is the one place that detects it; nothing imports Epic 11 at
 * module load, so its absence can never fail the list.
 */
export function getRelationshipStrengthCapability(): RelationshipStrengthCapability | null {
  return null;
}

/**
 * The gaps this surface lists (AC4): `missing_linkedin` only when the contact
 * has a role or a typed company. A display rule of this list only; the
 * in-app `gapAnalysis`, rollup and profile panel still report the gap.
 * `excluded` gap types are never listed: the agent read path passes the
 * hidden-source gaps (Story 89.4), so assistants see none of them anywhere.
 */
function listedGaps(
  evaluation: ContactGapEvaluation,
  excluded: ReadonlySet<GapType>
): GapSignal[] {
  const { properties, open } = evaluation;
  const showLinkedin = hasRole(properties) || hasTypedCompany(properties);
  return open.filter(
    (gap) =>
      !excluded.has(gap.gap_type) &&
      (showLinkedin || gap.gap_type !== 'missing_linkedin')
  );
}

function firstNonBlank(...values: unknown[]): string | null {
  for (const value of values) {
    if (typeof value === 'string' && value.trim().length > 0) {
      return value.trim();
    }
  }
  return null;
}

/** The first email in properties: `email`, else the first `emails` entry. */
function firstEmailOf(properties: Record<string, any>): unknown {
  if (typeof properties.email === 'string') return properties.email;
  const first: unknown = Array.isArray(properties.emails)
    ? properties.emails[0]
    : undefined;
  if (first !== null && typeof first === 'object') {
    const entry = first as Record<string, unknown>;
    return entry.address ?? entry.value ?? entry.email;
  }
  return first;
}

/**
 * Display name as the contact transformer derives it: display_name, name,
 * first + last name, then the first email (the Verification tab's fallback).
 */
function displayNameOf(evaluation: ContactGapEvaluation): string | null {
  const { contact, properties } = evaluation;
  const fullName = [properties.first_name, properties.last_name]
    .filter((part) => typeof part === 'string')
    .join(' ');
  return firstNonBlank(
    properties.display_name,
    contact.name,
    fullName,
    firstEmailOf(properties)
  );
}

function validatePositiveInt(name: string, value: unknown, max: number): void {
  if (
    typeof value !== 'number' ||
    !Number.isInteger(value) ||
    value < 1 ||
    value > max
  ) {
    throw new ValidationError(
      `${name} must be a whole number from 1 to ${max}`,
      {
        [name]: value,
      }
    );
  }
}

interface Candidate {
  item: GapReviewItem;
  severityRank: number;
  strength: number | null;
  lastMs: number | null;
}

/** Descending, nulls last. */
function compareDescNullsLast(a: number | null, b: number | null): number {
  if (a === b) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  return b - a;
}

function compareCandidates(a: Candidate, b: Candidate): number {
  return (
    a.severityRank - b.severityRank ||
    compareDescNullsLast(a.strength, b.strength) ||
    b.item.gaps.length - a.item.gaps.length ||
    compareDescNullsLast(a.lastMs, b.lastMs) ||
    compareIds(a.item.entity_id, b.item.entity_id)
  );
}

/** Code-unit order (not localeCompare), so the final tie-break is stable. */
function compareIds(a: string, b: string): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

export interface ComputeGapReviewOptions extends GapReviewOptions {
  now: number;
  /** Defaults to {@link getRelationshipStrengthCapability}; injectable for tests. */
  strength?: RelationshipStrengthCapability | null;
}

/**
 * One page of the review list at `now`. Invalid paging fails with a
 * `ValidationError`; query errors propagate. A page past the end is empty,
 * with the real `total_contacts`. With `focus_entity_ids`, the page also
 * carries those contacts' entries (AC7's recompute), at no extra query.
 */
export function computeGapReview(
  repo: GapRollupReads,
  dispositions: GapDispositionReader,
  {
    now,
    page = 1,
    page_size = GAP_REVIEW_PAGE_SIZE,
    focus_entity_ids,
    exclude_gap_types = [],
    strength = getRelationshipStrengthCapability(),
  }: ComputeGapReviewOptions
): GapReviewPage {
  validatePositiveInt('page', page, GAP_REVIEW_MAX_PAGE);
  validatePositiveInt('page_size', page_size, GAP_REVIEW_MAX_PAGE_SIZE);
  if (
    focus_entity_ids !== undefined &&
    focus_entity_ids.length > GAP_REVIEW_MAX_FOCUS_IDS
  ) {
    throw new ValidationError(
      `focus_entity_ids holds at most ${GAP_REVIEW_MAX_FOCUS_IDS} ids`,
      { count: focus_entity_ids.length }
    );
  }

  const excluded = new Set(exclude_gap_types);
  const candidates: Candidate[] = [];
  for (const evaluation of evaluateContactGaps(repo, dispositions, now)) {
    const gaps = listedGaps(evaluation, excluded);
    if (gaps.length === 0) continue;
    const id = evaluation.contact.id;
    candidates.push({
      item: {
        entity_id: id,
        display_name: displayNameOf(evaluation),
        last_interaction_at: evaluation.contact.last_interaction_at,
        gaps,
      },
      severityRank: Math.min(...gaps.map((g) => SEVERITY_RANK[g.severity])),
      strength: strength ? strength.strengthOf(id) : null,
      lastMs: toMs(evaluation.contact.last_interaction_at),
    });
  }
  candidates.sort(compareCandidates);

  const start = (page - 1) * page_size;
  return {
    items: candidates.slice(start, start + page_size).map((c) => c.item),
    total_contacts: candidates.length,
    page,
    page_size,
    ...(focus_entity_ids !== undefined && {
      focus: focus_entity_ids.map((entity_id) => ({
        entity_id,
        item:
          candidates.find((c) => c.item.entity_id === entity_id)?.item ?? null,
      })),
    }),
  };
}
