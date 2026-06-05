// SPDX-License-Identifier: EUPL-1.2
/**
 * RelationshipInferenceService — slice 1 (co-attendance only).
 *
 * Computes ephemeral inferred connections between a focal contact and the other
 * contacts it has shared meetings with, scored per design §3.2 (size / recency /
 * organizer / recurring → noisy-OR). Nothing is persisted by `inferConnections`;
 * only the user's `promoteInferred` / `dismissInferred` decisions write state.
 *
 * Privacy: meeting titles and contact ids may appear in the UI-facing response
 * (`evidence`/`breakdown`) but NEVER in logs — log only counts and durations.
 */

import { logger } from '../../../utils/logger';
import type { ServiceResult } from '../../../types/services';
import type { Entity } from '../../../types/kg/entity.types';
import type { Relation } from '../RelationshipService.types';
import {
  canonicalPair,
  DEFAULT_FLOOR,
  DEFAULT_HALF_LIFE_MONTHS,
  DEFAULT_SIZE_CAP,
  INFERRED_CONNECTION_SOURCE_CONTEXT,
  ORGANIZER_ROLE_FACTOR,
  PROMOTED_RELATION_SOURCE,
  PROMOTED_RELATION_TYPE,
  RECURRING_SERIES_FACTOR,
  type DismissInferredRequest,
  type DismissInferredResult,
  type InferConnectionsRequest,
  type InferredConnection,
  type IRelationshipInferenceService,
  type PromoteInferredRequest,
  type PromoteInferredResult,
  type RelationshipInferenceServiceDeps,
} from './RelationshipInferenceService.types';

export type {
  RelationshipInferenceServiceDeps,
  InferenceRelationshipServiceLike,
  InferenceEntityServiceLike,
  InferenceSuggestionRepoLike,
  InferenceAuditServiceLike,
} from './RelationshipInferenceService.types';
import {
  DECLINED,
  evidenceText,
  isOrganizer,
  meetingSize,
  pairKey,
  recencyFactor,
  responseStatus,
  sizeFactor,
} from './coAttendanceScoring';

const PARTICIPATED_IN = 'participated_in';

/** Per-pair accumulator while scanning shared meetings. */
interface PairAccumulator {
  otherId: string;
  noisyOrProduct: number; // Π(1 − contribution_i)
  sharedMeetingCount: number;
  mostRecentAt: string;
  mostRecentTitle: string;
  organizerLink: boolean;
  recurringLink: boolean;
}

/** Pre-computed per-meeting factors shared across all attendees of that meeting. */
interface PairScoringContext {
  contactId: string;
  excluded: Set<string>;
  focalOrganizer: boolean;
  sizeFactor: number;
  recencyFactor: number;
  seriesFactor: number;
  at: string;
  title: string;
  recurring: boolean;
}

/** One meeting's contribution toward a single co-attendance pair. */
interface PairSample {
  contribution: number;
  at: string;
  title: string;
  organizer: boolean;
  recurring: boolean;
}

export class RelationshipInferenceService implements IRelationshipInferenceService {
  private readonly deps: RelationshipInferenceServiceDeps;
  private readonly now: () => Date;
  private readonly serviceName = 'RelationshipInferenceService';

  constructor(deps: RelationshipInferenceServiceDeps) {
    this.deps = deps;
    this.now = deps.now ?? (() => new Date());
  }

  // ── Read ──────────────────────────────────────────────────────────────────

  async inferConnections(
    request: InferConnectionsRequest
  ): Promise<ServiceResult<InferredConnection[]>> {
    const started = this.now().getTime();
    const contactId = request.contact_id;
    const sizeCap = request.size_cap ?? DEFAULT_SIZE_CAP;
    const floor = request.floor ?? DEFAULT_FLOOR;
    const halfLife = request.half_life_months ?? DEFAULT_HALF_LIFE_MONTHS;

    try {
      const focalCheck = await this.assertCurrentContact(contactId);
      if (focalCheck) return focalCheck;

      const focalMeetings = await this.getFocalMeetings(contactId);
      if (focalMeetings.size === 0) {
        return { success: true, data: [] };
      }

      const meetingEntities = await this.loadMeetings([
        ...focalMeetings.keys(),
      ]);
      const excluded = await this.getExcludedOtherIds(contactId);
      const dismissed = await this.getDismissedPairKeys();

      const accumulators = new Map<string, PairAccumulator>();
      for (const [meetingId, focalRel] of focalMeetings) {
        await this.scoreMeeting({
          contactId,
          meetingId,
          focalRel,
          meeting: meetingEntities.get(meetingId),
          sizeCap,
          halfLife,
          excluded,
          accumulators,
        });
      }

      const connections = this.buildConnections(
        contactId,
        accumulators,
        floor,
        dismissed
      );

      logger.debug(
        `[${this.serviceName}] inferConnections: ${connections.length} connection(s) ` +
          `from ${focalMeetings.size} meeting(s) in ${this.now().getTime() - started}ms`
      );
      return { success: true, data: connections };
    } catch (error) {
      logger.error(`[${this.serviceName}] inferConnections failed`, {
        error: error instanceof Error ? error.message : String(error),
      });
      return {
        success: false,
        error: 'Failed to infer connections',
        code: 'INTERNAL_ERROR',
      };
    }
  }

  // ── Write: promote ──────────────────────────────────────────────────────────

  async promoteInferred(
    request: PromoteInferredRequest,
    userId?: string
  ): Promise<ServiceResult<PromoteInferredResult>> {
    const { auditService } = this.deps;
    if (!auditService) {
      return {
        success: false,
        error:
          'Audit service unavailable; refusing to promote without an audit trail',
        code: 'SERVICE_UNAVAILABLE',
      };
    }

    const [from, to] = canonicalPair(
      request.from_entity_id,
      request.to_entity_id
    );

    try {
      const existing = await this.findExistingMetAt(from, to);
      if (existing) {
        return {
          success: true,
          data: { relation_id: existing, already_existed: true },
        };
      }

      const created = await this.deps.relationshipService.createRelation({
        from,
        to,
        type: PROMOTED_RELATION_TYPE,
        source: PROMOTED_RELATION_SOURCE,
        confidence: request.confidence,
        properties: {
          confidence: request.confidence,
          evidence: request.evidence,
          signal_type: request.signal_type,
        },
        userId,
      });
      if (!created.success || !created.data) {
        return {
          success: false,
          error: created.error ?? 'Failed to create relation',
          code: created.code ?? 'INTERNAL_ERROR',
        };
      }

      await this.writeAudit('relationship_inference.confirmed', {
        from_entity_id: from,
        to_entity_id: to,
        signal_type: request.signal_type,
        confidence: request.confidence,
        user_id: userId ?? null,
      });

      return {
        success: true,
        data: { relation_id: created.data.id, already_existed: false },
      };
    } catch (error) {
      logger.error(`[${this.serviceName}] promoteInferred failed`, {
        error: error instanceof Error ? error.message : String(error),
      });
      return {
        success: false,
        error: 'Failed to promote inferred connection',
        code: 'INTERNAL_ERROR',
      };
    }
  }

  // ── Write: dismiss ──────────────────────────────────────────────────────────

  async dismissInferred(
    request: DismissInferredRequest,
    userId?: string
  ): Promise<ServiceResult<DismissInferredResult>> {
    const { auditService } = this.deps;
    if (!auditService) {
      return {
        success: false,
        error:
          'Audit service unavailable; refusing to dismiss without an audit trail',
        code: 'SERVICE_UNAVAILABLE',
      };
    }

    const [from, to] = canonicalPair(
      request.from_entity_id,
      request.to_entity_id
    );

    try {
      const dismissed = await this.getDismissedPairKeys();
      if (dismissed.has(pairKey(from, to, request.signal_type))) {
        // Idempotent: already suppressed → no second row, no second audit.
        return { success: true, data: { suppressed: true } };
      }

      const row = await this.deps.suggestionRepo.create({
        suggestionType: 'relationship',
        payload: {
          from_entity_id: from,
          to_entity_id: to,
          signal_type: request.signal_type,
        },
        confidence: 0,
        sourceContext: INFERRED_CONNECTION_SOURCE_CONTEXT,
      });
      await this.deps.suggestionRepo.dismiss(row.id, userId ?? 'system');

      await this.writeAudit('relationship_inference.dismissed', {
        from_entity_id: from,
        to_entity_id: to,
        signal_type: request.signal_type,
        user_id: userId ?? null,
      });

      return { success: true, data: { suppressed: true } };
    } catch (error) {
      logger.error(`[${this.serviceName}] dismissInferred failed`, {
        error: error instanceof Error ? error.message : String(error),
      });
      return {
        success: false,
        error: 'Failed to dismiss inferred connection',
        code: 'INTERNAL_ERROR',
      };
    }
  }

  // ── Helpers ─────────────────────────────────────────────────────────────────

  private async assertCurrentContact(
    contactId: string
  ): Promise<ServiceResult<InferredConnection[]> | null> {
    const result = await this.deps.entityService.getEntity(contactId);
    const entity = result.success ? result.data : null;
    const isCurrent = entity ? Boolean(entity.is_current) : false;
    if (!entity || !isCurrent || entity.type !== 'Contact') {
      return {
        success: false,
        error: 'Contact not found',
        code: 'NOT_FOUND',
      };
    }
    return null;
  }

  /** Map<meetingId, focal's participated_in relation> excluding declined ones. */
  private async getFocalMeetings(
    contactId: string
  ): Promise<Map<string, Relation>> {
    const result = await this.deps.relationshipService.queryRelations({
      from_entity_id: contactId,
      relation_type: PARTICIPATED_IN,
      is_current: true,
    });
    const out = new Map<string, Relation>();
    for (const rel of result.data ?? []) {
      if (responseStatus(rel) === DECLINED) continue;
      if (rel.to_entity_id) out.set(rel.to_entity_id, rel);
    }
    return out;
  }

  private async loadMeetings(ids: string[]): Promise<Map<string, Entity>> {
    const out = new Map<string, Entity>();
    if (ids.length === 0) return out;
    const result = await this.deps.entityService.getEntitiesByIds(ids);
    for (const entity of result.data ?? []) {
      if (entity?.id) out.set(entity.id, entity);
    }
    return out;
  }

  /** Ids of contacts the focal already has a direct relation with (either way). */
  private async getExcludedOtherIds(contactId: string): Promise<Set<string>> {
    const result = await this.deps.relationshipService.getEntityRelations(
      contactId,
      'both'
    );
    const out = new Set<string>();
    for (const rel of result.data ?? []) {
      const other =
        rel.from_entity_id === contactId
          ? rel.to_entity_id
          : rel.from_entity_id;
      if (other) out.add(other);
    }
    return out;
  }

  private async getDismissedPairKeys(): Promise<Set<string>> {
    const rows = await this.deps.suggestionRepo.findWithOptions({
      status: 'dismissed',
      suggestionType: 'relationship',
      sourceContext: INFERRED_CONNECTION_SOURCE_CONTEXT,
    });
    const out = new Set<string>();
    for (const row of rows) {
      const p = row.payload as Record<string, unknown>;
      const from = typeof p.from_entity_id === 'string' ? p.from_entity_id : '';
      const to = typeof p.to_entity_id === 'string' ? p.to_entity_id : '';
      const signal = typeof p.signal_type === 'string' ? p.signal_type : '';
      if (from && to && signal) out.add(pairKey(from, to, signal));
    }
    return out;
  }

  private async scoreMeeting(args: {
    contactId: string;
    meetingId: string;
    focalRel: Relation;
    meeting: Entity | undefined;
    sizeCap: number;
    halfLife: number;
    excluded: Set<string>;
    accumulators: Map<string, PairAccumulator>;
  }): Promise<void> {
    const { contactId, meetingId, focalRel, meeting, sizeCap, halfLife } = args;
    if (!meeting) return;
    const props = (meeting.properties ?? {}) as Record<string, unknown>;

    const attendees = await this.deps.relationshipService.queryRelations({
      to_entity_id: meetingId,
      relation_type: PARTICIPATED_IN,
      is_current: true,
    });
    const attendeeRels = attendees.data ?? [];

    const invitedCount = meetingSize(attendeeRels.length, props);
    const meetingSizeFactor = sizeFactor(invitedCount, sizeCap);
    if (meetingSizeFactor === 0) return; // capped or unpairable → contributes nothing

    const ctx: PairScoringContext = {
      contactId,
      excluded: args.excluded,
      focalOrganizer: isOrganizer(focalRel),
      sizeFactor: meetingSizeFactor,
      recencyFactor: recencyFactor(
        props.startAt,
        halfLife,
        this.now().getTime()
      ),
      seriesFactor: props.recurrenceId ? RECURRING_SERIES_FACTOR : 1,
      at: typeof props.startAt === 'string' ? props.startAt : '',
      title: meeting.name ?? 'Untitled meeting',
      recurring: Boolean(props.recurrenceId),
    };

    for (const rel of attendeeRels) {
      const sample = this.scorePair(rel, ctx);
      if (sample) this.accumulate(args.accumulators, sample.otherId, sample);
    }
  }

  /** Score one attendee against the focal contact for a single meeting. */
  private scorePair(
    rel: Relation,
    ctx: PairScoringContext
  ): (PairSample & { otherId: string }) | null {
    const otherId = rel.from_entity_id;
    if (!otherId || otherId === ctx.contactId) return null;
    if (ctx.excluded.has(otherId)) return null;
    if (responseStatus(rel) === DECLINED) return null;

    const organizer = ctx.focalOrganizer || isOrganizer(rel);
    const roleFactor = organizer ? ORGANIZER_ROLE_FACTOR : 1;
    const contribution = Math.min(
      1,
      ctx.sizeFactor * ctx.recencyFactor * roleFactor * ctx.seriesFactor
    );
    if (contribution <= 0) return null;

    return {
      otherId,
      contribution,
      at: ctx.at,
      title: ctx.title,
      organizer,
      recurring: ctx.recurring,
    };
  }

  private accumulate(
    accumulators: Map<string, PairAccumulator>,
    otherId: string,
    sample: PairSample
  ): void {
    const acc = accumulators.get(otherId) ?? {
      otherId,
      noisyOrProduct: 1,
      sharedMeetingCount: 0,
      mostRecentAt: '',
      mostRecentTitle: '',
      organizerLink: false,
      recurringLink: false,
    };
    acc.noisyOrProduct *= 1 - sample.contribution;
    acc.sharedMeetingCount += 1;
    acc.organizerLink = acc.organizerLink || sample.organizer;
    acc.recurringLink = acc.recurringLink || sample.recurring;
    if (sample.at > acc.mostRecentAt) {
      acc.mostRecentAt = sample.at;
      acc.mostRecentTitle = sample.title;
    }
    accumulators.set(otherId, acc);
  }

  private buildConnections(
    contactId: string,
    accumulators: Map<string, PairAccumulator>,
    floor: number,
    dismissed: Set<string>
  ): InferredConnection[] {
    const out: InferredConnection[] = [];
    for (const acc of accumulators.values()) {
      const confidence = 1 - acc.noisyOrProduct;
      if (confidence < floor) continue;
      const [from, to] = canonicalPair(contactId, acc.otherId);
      if (dismissed.has(pairKey(from, to, 'co_attendance'))) continue;

      out.push({
        from_entity_id: from,
        to_entity_id: to,
        signal_type: 'co_attendance',
        confidence,
        evidence: evidenceText(
          acc.sharedMeetingCount,
          acc.mostRecentTitle,
          acc.mostRecentAt
        ),
        breakdown: {
          co_attendance: {
            shared_meeting_count: acc.sharedMeetingCount,
            most_recent_meeting: {
              title: acc.mostRecentTitle,
              at: acc.mostRecentAt,
            },
            organizer_link: acc.organizerLink,
            recurring_link: acc.recurringLink,
          },
        },
      });
    }
    out.sort((a, b) => b.confidence - a.confidence);
    return out;
  }

  private async findExistingMetAt(
    from: string,
    to: string
  ): Promise<string | null> {
    const result = await this.deps.relationshipService.queryRelations({
      from_entity_id: from,
      to_entity_id: to,
      relation_type: PROMOTED_RELATION_TYPE,
      is_current: true,
    });
    const existing = (result.data ?? [])[0];
    return existing?.id ?? null;
  }

  private async writeAudit(
    action:
      | 'relationship_inference.confirmed'
      | 'relationship_inference.dismissed',
    detail: Record<string, unknown>
  ): Promise<void> {
    if (!this.deps.auditService) return;
    await this.deps.auditService.logEvent('ai_processing', action, {
      processed_locally: true,
      metadata_json: JSON.stringify({ action, ...detail }),
    });
  }
}
