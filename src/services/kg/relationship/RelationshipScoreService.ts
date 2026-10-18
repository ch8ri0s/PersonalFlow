// SPDX-License-Identifier: EUPL-1.2
import type { ServiceResult } from '../../../utils/ServiceResultBuilder';
import { logger } from '../../../utils/logger';
import { ServiceResultBuilder } from '../../../utils/ServiceResultBuilder';
import type { RelationshipScoreRepository } from '../../../repositories/RelationshipScoreRepository';
import type { RelationshipScoreRow } from '../../../repositories/RelationshipScoreRepository.types';
import {
  coAttendanceStrength,
  computeRelationshipScore,
} from './relationshipStrengthScoring';

export interface RelationshipScoreServiceDeps {
  repository: Pick<
    RelationshipScoreRepository,
    | 'upsert'
    | 'get'
    | 'list'
    | 'contactExists'
    | 'getScoringFacts'
    | 'listContactIdsAfter'
  >;
  /** Epoch ms clock; injectable for tests. */
  now?: () => number;
}

export interface RecomputePageResult {
  processed: number;
  /** Contacts in the page whose score could not be computed (isolated). */
  failed: number;
  /** Last contact id of the page, or null when the page was empty. */
  last_id: string | null;
}

/**
 * Story 11.2: derives and stores the explainable relationship-strength score.
 * Derived data only — it never writes observations or touches entity rows.
 */
export class RelationshipScoreService {
  private readonly repo: RelationshipScoreServiceDeps['repository'];
  private readonly now: () => number;

  constructor(deps: RelationshipScoreServiceDeps) {
    this.repo = deps.repository;
    this.now = deps.now ?? Date.now;
  }

  get(contactId: string): ServiceResult<RelationshipScoreRow | null> {
    return ServiceResultBuilder.success(this.repo.get(contactId));
  }

  list(contactIds?: readonly string[]): ServiceResult<RelationshipScoreRow[]> {
    return ServiceResultBuilder.success(this.repo.list(contactIds));
  }

  recompute(contactId: string): ServiceResult<RelationshipScoreRow> {
    if (!this.repo.contactExists(contactId)) {
      return { success: false, error: 'Contact not found', code: 'NOT_FOUND' };
    }
    return ServiceResultBuilder.success(this.computeAndStore(contactId));
  }

  /** One keyset page of the nightly pass. Failures on one contact are isolated. */
  recomputePage(opts: {
    after_id: string | null;
    limit: number;
  }): RecomputePageResult {
    const ids = this.repo.listContactIdsAfter(opts.after_id, opts.limit);
    let failed = 0;
    for (const id of ids) {
      try {
        this.computeAndStore(id);
      } catch (error) {
        failed += 1;
        logger.warn('RelationshipScoreService: contact skipped', {
          contact_id: id,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }
    return {
      processed: ids.length,
      failed,
      last_id: ids.length > 0 ? (ids.at(-1) ?? null) : null,
    };
  }

  private computeAndStore(contactId: string): RelationshipScoreRow {
    const nowMs = this.now();
    const facts = this.repo.getScoringFacts(contactId, nowMs);
    const result = computeRelationshipScore({
      now_ms: nowMs,
      last_interaction_at: facts.last_interaction_at,
      interactions_12m: facts.interactions_12m,
      has_email_12m: facts.has_email_12m,
      has_calendar_12m: facts.has_calendar_12m,
      coattend: coAttendanceStrength(facts.meetings, nowMs),
    });
    const row: RelationshipScoreRow = {
      contact_id: contactId,
      score: result.score,
      band: result.band,
      recency: result.recency,
      frequency: result.frequency,
      mix: result.mix,
      coattend: result.coattend,
      days_since_last: result.days_since_last,
      interactions_12m: result.interactions_12m,
      last_interaction_at: facts.last_interaction_at,
      has_email_12m: facts.has_email_12m,
      has_calendar_12m: facts.has_calendar_12m,
      meeting_count: facts.meetings.length,
      formula_version: result.formula_version,
      computed_at: nowMs,
    };
    this.repo.upsert(row);
    return row;
  }
}
