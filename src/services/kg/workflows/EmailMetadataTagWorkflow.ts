// SPDX-License-Identifier: EUPL-1.2
/**
 * EmailMetadataTagWorkflow (Epic 46, Stories 46.2 + 46.3 core).
 *
 * Scans header-only envelopes (Gmail email headers and — via
 * `calendarEventToEnvelope` — calendar events), matches subjects/titles against
 * the user's existing `Tag` entities, resolves each participant email to a
 * Contact entity, and proposes `tagged_with` AI suggestions for explicit
 * review. Approving those suggestions links every participant to the shared tag
 * — which is how contacts that share a tag become connected in the graph.
 *
 * Design guarantees:
 *  - Header-only (NFR-EM1): consumes `EmailHeaderEnvelope`, never a raw message.
 *  - Confirmation-always (FR34): writes go to `ai_suggestions` as
 *    `suggestion_type='relationship'`, `source_context='email_metadata_v1'`,
 *    `payload.kind='tag_link'`. Nothing touches the KG without user approval.
 *  - Precision-first (NFR-EM2): default confidence floor 0.7; per-batch cap.
 *  - Deterministic + on-device (NFR-EM3): no LLM, no network here.
 */

import { BaseService } from '../../BaseService';
import type { ServiceResult } from '../../../utils/ServiceResultBuilder';
import type { IDatabaseAccess } from '../../../types/IDatabaseAccess';
import type { Entity } from '../EntityService.types';
import type { EmailHeaderEnvelope } from '../../../plugins/core/types';
import type {
  AISuggestion,
  AISuggestionRow,
  CreateSuggestionInput,
  SuggestionQueryOptions,
} from '../../../repositories/aiSuggestion/AISuggestion.types';
import {
  SubjectTagMatcher,
  compileDenylist,
  DEFAULT_SUBJECT_DENYLIST,
  type MatcherTagConfig,
  type TagHit,
} from './email-metadata/SubjectTagMatcher';
import { shouldRecordInteractions } from './email-metadata/interactionRecipientCap';
import type { InteractionRecorderLike } from '../../../repositories/ContactInteractionRepository.types';
import { logger } from '../../../utils/logger';

const SOURCE_CONTEXT = 'email_metadata_v1';
const SUBJECT_EXCERPT_MAX = 80;

// ---------------------------------------------------------------------------
// Narrow dependency interfaces (Backend rule: <Service>Like over fat aggregates)
// ---------------------------------------------------------------------------

export interface TagEntityServiceLike {
  getEntitiesByType(type: string): Promise<ServiceResult<Entity[]>>;
}

/** Maps a normalized (lowercased) email address to an existing Contact id. */
export interface ContactResolverLike {
  resolveContactIdByEmail(email: string): Promise<string | null>;
}

/** Checks whether a contact is already linked to a tag (dedup vs. the KG). */
export interface TaggedWithCheckerLike {
  hasActiveTaggedWith(contactId: string, tagId: string): Promise<boolean>;
}

/**
 * Story 55.6 — optional per-envelope job-change hint evaluator. Given ONE
 * inbound envelope and the contact resolved from its `fromEmail`, it emits at
 * most one `job_change` suggestion. Kept as a narrow port (mirroring the other
 * `*Like` deps) so the workflow does not depend on the concrete
 * `JobChangeHintService`.
 */
export interface JobChangeHintEvaluatorLike {
  evaluate(envelope: EmailHeaderEnvelope, fromContactId: string): Promise<void>;
}

/** The slice of the AI suggestion repository this workflow needs. */
export interface SuggestionRepoLike {
  create(input: CreateSuggestionInput): Promise<AISuggestionRow>;
  findWithOptions(options: SuggestionQueryOptions): Promise<AISuggestion[]>;
}

export interface EmailMetadataTagWorkflowDeps {
  /** Optional raw DB handle — passed to BaseService; not queried directly. */
  db?: IDatabaseAccess;
  entityService: TagEntityServiceLike;
  contactResolver: ContactResolverLike;
  taggedWithChecker: TaggedWithCheckerLike;
  suggestionRepo: SuggestionRepoLike;
  /**
   * Story 55.4 — optional interaction store. When present, each Gmail envelope
   * (within the recipient cap) records a `('gmail','email')` interaction per
   * resolved contact inside the same single `runBatch` pass. Absent in the
   * pre-55.4 tag-only wiring, so the tag pipeline is unchanged when omitted.
   */
  interactionRepo?: InteractionRecorderLike;
  /**
   * Story 55.6 — optional inbound-only job-change hint evaluator. When present,
   * each Gmail envelope's `fromEmail` contact is resolved and evaluated for a
   * new-corporate-domain mismatch in the same single `runBatch` pass. Absent in
   * pre-55.6 wiring, so the tag/interaction pipeline is unchanged when omitted.
   */
  jobChangeHintService?: JobChangeHintEvaluatorLike;
}

export interface EmailMetadataTagWorkflowOptions {
  /** Minimum confidence to emit a suggestion (default 0.7 — NFR-EM2). */
  confidenceFloor?: number;
  /** Max suggestions persisted per batch run (default 50). */
  maxSuggestionsPerBatch?: number;
  /** Subject denylist regex sources (default DEFAULT_SUBJECT_DENYLIST). */
  denylistPatterns?: string[];
  /** Called once after the batch commits if any suggestion was created. */
  onSuggestionsCreated?: () => void;
}

export interface TagLinkEvidence {
  messageId: string;
  subjectExcerpt: string;
  sourcePlugin: EmailHeaderEnvelope['sourcePlugin'];
  internalDate: string;
}

/**
 * An item whose participants are already resolved to contact ids (calendar
 * meetings, etc.). The workflow matches `subject` against tags and links the
 * supplied `contactIds` — no email resolution.
 */
export interface ResolvedTagItem {
  /** Stable source id (e.g. meeting entity id) — used as evidence message id. */
  sourceId: string;
  /** ISO-8601 timestamp the item occurred. */
  occurredAt: string;
  /** Subject / title to match against tags. */
  subject: string;
  sourcePlugin: EmailHeaderEnvelope['sourcePlugin'];
  /** Already-resolved participant contact ids. */
  contactIds: string[];
}

export interface TagLinkPayload extends Record<string, unknown> {
  kind: 'tag_link';
  contactId: string;
  tagId: string;
  tagName: string;
  evidence: TagLinkEvidence[];
}

export interface RunStats {
  envelopesProcessed: number;
  hitsProduced: number;
  participantsUnresolved: number;
  suggestionsCreated: number;
  suggestionsDeduped: number;
  skippedExistingRelation: number;
  skippedBelowFloor: number;
  overflowDeferred: number;
}

interface Candidate {
  contactId: string;
  tagId: string;
  tagName: string;
  confidence: number;
  evidenceByMessage: Map<string, TagLinkEvidence>;
}

function truncateSubject(subject: string): string {
  const trimmed = subject.trim();
  if (trimmed.length <= SUBJECT_EXCERPT_MAX) return trimmed;
  return `${trimmed.slice(0, SUBJECT_EXCERPT_MAX - 1)}…`;
}

function createEmptyStats(): RunStats {
  return {
    envelopesProcessed: 0,
    hitsProduced: 0,
    participantsUnresolved: 0,
    suggestionsCreated: 0,
    suggestionsDeduped: 0,
    skippedExistingRelation: 0,
    skippedBelowFloor: 0,
    overflowDeferred: 0,
  };
}

/** Build a header-only envelope carrying just the subject (for the matcher). */
function subjectOnlyEnvelope(item: ResolvedTagItem): EmailHeaderEnvelope {
  return {
    messageId: item.sourceId,
    internalDate: item.occurredAt,
    subject: item.subject,
    fromEmail: '',
    toEmails: [],
    ccEmails: [],
    sourcePlugin: item.sourcePlugin,
  };
}

/** Highest confidence first; ties broken by (contactId|tagId) key for stability. */
function compareCandidates(a: Candidate, b: Candidate): number {
  if (b.confidence !== a.confidence) return b.confidence - a.confidence;
  const keyA = `${a.contactId}|${a.tagId}`;
  const keyB = `${b.contactId}|${b.tagId}`;
  return keyA.localeCompare(keyB);
}

export class EmailMetadataTagWorkflow extends BaseService {
  private readonly entityService: TagEntityServiceLike;
  private readonly contactResolver: ContactResolverLike;
  private readonly taggedWithChecker: TaggedWithCheckerLike;
  private readonly suggestionRepo: SuggestionRepoLike;
  private readonly interactionRepo?: InteractionRecorderLike;
  private readonly jobChangeHintService?: JobChangeHintEvaluatorLike;
  private readonly confidenceFloor: number;
  private readonly maxSuggestionsPerBatch: number;
  private readonly denylistPatterns: string[];
  private readonly onSuggestionsCreated?: () => void;

  constructor(
    deps: EmailMetadataTagWorkflowDeps,
    options: EmailMetadataTagWorkflowOptions = {}
  ) {
    super('EmailMetadataTagWorkflow', deps.db);
    this.entityService = deps.entityService;
    this.contactResolver = deps.contactResolver;
    this.taggedWithChecker = deps.taggedWithChecker;
    this.suggestionRepo = deps.suggestionRepo;
    this.interactionRepo = deps.interactionRepo;
    this.jobChangeHintService = deps.jobChangeHintService;
    this.confidenceFloor = options.confidenceFloor ?? 0.7;
    this.maxSuggestionsPerBatch = options.maxSuggestionsPerBatch ?? 50;
    this.denylistPatterns = options.denylistPatterns ?? [
      ...DEFAULT_SUBJECT_DENYLIST,
    ];
    this.onSuggestionsCreated = options.onSuggestionsCreated;
  }

  protected async initializeService(): Promise<void> {
    // No additional initialization needed.
  }

  /**
   * Load active `Tag` entities eligible for email-metadata inference. A tag is
   * eligible unless it explicitly opted out via `properties.inferFromEmail`
   * === false (FR81 / Story 46.2 AC6).
   */
  private async loadEligibleTags(): Promise<MatcherTagConfig[]> {
    const result = await this.entityService.getEntitiesByType('Tag');
    if (!result.success || !result.data) return [];

    const tags: MatcherTagConfig[] = [];
    for (const tag of result.data) {
      if (tag.properties?.inferFromEmail === false) continue;
      const name = (tag.properties?.name as string) || tag.name || '';
      if (!name.trim()) continue;
      tags.push({ id: tag.id, name });
    }
    return tags;
  }

  /**
   * Process a batch of header envelopes (email, or calendar-derived) — match
   * subjects against tags, resolve participant emails to contacts, and persist
   * `tagged_with` suggestions for review. Idempotent across runs: an
   * already-pending suggestion for the same (contact, tag) pair is skipped.
   */
  async runBatch(
    envelopes:
      | AsyncIterable<EmailHeaderEnvelope>
      | Iterable<EmailHeaderEnvelope>
  ): Promise<RunStats> {
    const stats = createEmptyStats();
    const matcher = await this.prepareMatcher();
    // With no eligible tags there are no tag suggestions to make. Story 55.4:
    // when an interaction store is wired we STILL iterate the (single-pass)
    // stream to record interactions — a user with zero Tags must not lose
    // interaction recency. Story 55.6: the job-change evaluator likewise needs
    // the iteration even with zero Tags. When none applies, there is nothing
    // to do.
    if (!matcher && !this.interactionRepo && !this.jobChangeHintService) {
      return stats;
    }

    const candidates = new Map<string, Candidate>();
    // Cache email → contactId resolution for the whole batch.
    const resolved = new Map<string, string | null>();

    for await (const envelope of envelopes) {
      stats.envelopesProcessed++;
      // Story 55.6 — inbound-only job-change hint. It needs the contact
      // resolved from `envelope.fromEmail` SPECIFICALLY (the merged
      // `contactIds` in the tag path loses from/to/cc direction), so it
      // resolves the sender separately (reusing the shared `resolved` cache)
      // and runs regardless of tag hits / interaction recording. Self-guards
      // when no evaluator is wired.
      await this.evaluateJobChangeHint(envelope, resolved);
      await this.processTagsAndInteractions(
        envelope,
        matcher,
        candidates,
        resolved,
        stats
      );
    }

    return this.finalizeRun(candidates, stats);
  }

  /**
   * Story 55.4 tag + interaction body for one envelope, extracted from the
   * `runBatch` loop. Resolves participants only when there is something to do
   * (a tag hit OR an interaction to record), records interactions within the
   * recipient cap, and accumulates any `tagged_with` candidates.
   */
  private async processTagsAndInteractions(
    envelope: EmailHeaderEnvelope,
    matcher: SubjectTagMatcher | null,
    candidates: Map<string, Candidate>,
    resolved: Map<string, string | null>,
    stats: RunStats
  ): Promise<void> {
    const hits = matcher ? matcher.match(envelope) : [];
    const recordInteractions =
      this.interactionRepo !== undefined && shouldRecordInteractions(envelope);
    if (hits.length === 0 && !recordInteractions) return;

    const contactIds = await this.resolveParticipants(
      envelope,
      resolved,
      stats
    );
    if (contactIds.length === 0) return;

    if (recordInteractions) {
      this.recordEmailInteractions(contactIds, envelope);
    }

    if (hits.length > 0) {
      this.accumulateHits(candidates, hits, contactIds, stats, {
        messageId: envelope.messageId,
        subjectExcerpt: truncateSubject(envelope.subject),
        sourcePlugin: envelope.sourcePlugin,
        internalDate: envelope.internalDate,
      });
    }
  }

  /**
   * Process items whose participants are ALREADY resolved to contact ids
   * (e.g. calendar meetings, where attendees are `participated_in` relations).
   * Matches `subject` against tags and accumulates `tagged_with` candidates for
   * the supplied contacts — no email-resolution step.
   */
  async runForResolvedItems(
    items: AsyncIterable<ResolvedTagItem> | Iterable<ResolvedTagItem>
  ): Promise<RunStats> {
    const stats = createEmptyStats();
    const matcher = await this.prepareMatcher();
    if (!matcher) return stats;

    const candidates = new Map<string, Candidate>();

    for await (const item of items) {
      stats.envelopesProcessed++;
      const hits = matcher.match(subjectOnlyEnvelope(item));
      if (hits.length === 0 || item.contactIds.length === 0) continue;
      this.accumulateHits(candidates, hits, item.contactIds, stats, {
        messageId: item.sourceId,
        subjectExcerpt: truncateSubject(item.subject),
        sourcePlugin: item.sourcePlugin,
        internalDate: item.occurredAt,
      });
    }

    return this.finalizeRun(candidates, stats);
  }

  /** Load eligible tags and build the matcher; null when no tags exist. */
  private async prepareMatcher(): Promise<SubjectTagMatcher | null> {
    const tags = await this.loadEligibleTags();
    if (tags.length === 0) return null;
    return new SubjectTagMatcher({
      tags,
      denylistPatterns: compileDenylist(this.denylistPatterns),
    });
  }

  /** Persist accumulated candidates, fire the change hook, and log. */
  private async finalizeRun(
    candidates: Map<string, Candidate>,
    stats: RunStats
  ): Promise<RunStats> {
    await this.persistCandidates(candidates, stats);

    if (stats.suggestionsCreated > 0) {
      try {
        this.onSuggestionsCreated?.();
      } catch (error) {
        logger.error('email-metadata: onSuggestionsCreated hook failed', {
          error: (error as Error).message,
        });
      }
    }

    logger.info('email-metadata tag workflow batch complete', {
      workflow: 'email_metadata_tag',
      ...stats,
    });
    return stats;
  }

  /** Resolve participant emails to Contact ids, caching + counting misses. */
  private async resolveParticipants(
    envelope: EmailHeaderEnvelope,
    resolved: Map<string, string | null>,
    stats: RunStats
  ): Promise<string[]> {
    const contactIds: string[] = [];
    for (const email of this.collectParticipants(envelope)) {
      let contactId = resolved.get(email);
      if (contactId === undefined) {
        contactId = await this.safeResolve(email);
        resolved.set(email, contactId);
      }
      if (contactId) contactIds.push(contactId);
      else stats.participantsUnresolved++;
    }
    return contactIds;
  }

  /**
   * Story 55.4 — record one `('gmail','email')` interaction per resolved
   * contact for this message. `contactIds` is already deduped per message by
   * `resolveParticipants`, so a contact appearing as both sender and recipient
   * is recorded once. Idempotent at the store level (ON CONFLICT DO NOTHING on
   * `messageId`), so a re-scan of the same message is a no-op.
   */
  private recordEmailInteractions(
    contactIds: string[],
    envelope: EmailHeaderEnvelope
  ): void {
    if (!this.interactionRepo) return;
    for (const contactId of contactIds) {
      // Best-effort enrichment folded into the primary tag pass: a transient DB
      // error recording ONE interaction must not abort the remaining
      // messages/contacts. Log and continue.
      try {
        this.interactionRepo.recordInteraction({
          contact_id: contactId,
          source: 'gmail',
          interaction_type: 'email',
          occurred_at: envelope.internalDate,
          source_ref: envelope.messageId,
        });
      } catch (error) {
        logger.warn('email-metadata: interaction recording failed', {
          workflow: 'email_metadata_tag',
          messageId: envelope.messageId,
          error: (error as Error).message,
        });
      }
    }
  }

  /**
   * Story 55.6 — resolve the SENDER contact from `envelope.fromEmail` (reusing
   * the shared `resolved` cache) and hand it to the job-change evaluator.
   * Inbound-only: a domain in to/cc does not imply the contact's employer, and
   * an unresolved sender yields no hint. Best-effort: a transient error
   * evaluating ONE envelope is logged and swallowed so the batch continues
   * (mirrors 55.4's interaction isolation).
   */
  private async evaluateJobChangeHint(
    envelope: EmailHeaderEnvelope,
    resolved: Map<string, string | null>
  ): Promise<void> {
    if (!this.jobChangeHintService) return;
    const fromEmail = (envelope.fromEmail ?? '').toLowerCase().trim();
    if (!fromEmail) return;

    let contactId = resolved.get(fromEmail);
    if (contactId === undefined) {
      contactId = await this.safeResolve(fromEmail);
      resolved.set(fromEmail, contactId);
    }
    if (!contactId) return;

    try {
      await this.jobChangeHintService.evaluate(envelope, contactId);
    } catch (error) {
      logger.warn('email-metadata: job-change hint evaluation failed', {
        workflow: 'email_metadata_tag',
        messageId: envelope.messageId,
        error: (error as Error).message,
      });
    }
  }

  private collectParticipants(envelope: EmailHeaderEnvelope): string[] {
    const all = [
      envelope.fromEmail,
      ...envelope.toEmails,
      ...envelope.ccEmails,
    ];
    const unique = new Set<string>();
    for (const email of all) {
      const normalized = (email ?? '').toLowerCase().trim();
      if (normalized) unique.add(normalized);
    }
    return [...unique];
  }

  private async safeResolve(email: string): Promise<string | null> {
    try {
      return await this.contactResolver.resolveContactIdByEmail(email);
    } catch (error) {
      logger.debug('email-metadata: contact resolution failed', {
        workflow: 'email_metadata_tag',
        error: (error as Error).message,
      });
      return null;
    }
  }

  /** Accumulate the (hits × contactIds) cross-product into the candidate map. */
  private accumulateHits(
    candidates: Map<string, Candidate>,
    hits: TagHit[],
    contactIds: string[],
    stats: RunStats,
    evidence: TagLinkEvidence
  ): void {
    for (const hit of hits) {
      for (const contactId of contactIds) {
        stats.hitsProduced++;
        this.accumulate(candidates, contactId, hit, evidence);
      }
    }
  }

  private accumulate(
    candidates: Map<string, Candidate>,
    contactId: string,
    hit: TagHit,
    evidence: TagLinkEvidence
  ): void {
    const key = `${contactId}|${hit.tagId}`;
    const existing = candidates.get(key);
    if (existing) {
      // Recompute confidence as the best signal seen (max, not averaged).
      existing.confidence = Math.max(existing.confidence, hit.confidence);
      if (!existing.evidenceByMessage.has(evidence.messageId)) {
        existing.evidenceByMessage.set(evidence.messageId, evidence);
      }
      return;
    }

    candidates.set(key, {
      contactId,
      tagId: hit.tagId,
      tagName: hit.tagName,
      confidence: hit.confidence,
      evidenceByMessage: new Map([[evidence.messageId, evidence]]),
    });
  }

  private async persistCandidates(
    candidates: Map<string, Candidate>,
    stats: RunStats
  ): Promise<void> {
    // Deterministic order: highest confidence first so the per-batch cap keeps
    // the strongest signals; ties broken by key for stable test snapshots.
    const ordered = [...candidates.values()].sort(compareCandidates);

    for (const candidate of ordered) {
      if (await this.shouldCreateSuggestion(candidate, stats)) {
        await this.createTagLinkSuggestion(candidate);
        stats.suggestionsCreated++;
      }
    }
  }

  /** Gate a candidate; increments the relevant skip counter on rejection. */
  private async shouldCreateSuggestion(
    candidate: Candidate,
    stats: RunStats
  ): Promise<boolean> {
    if (candidate.confidence < this.confidenceFloor) {
      stats.skippedBelowFloor++;
      return false;
    }
    if (
      await this.taggedWithChecker.hasActiveTaggedWith(
        candidate.contactId,
        candidate.tagId
      )
    ) {
      stats.skippedExistingRelation++;
      return false;
    }
    if (await this.hasPendingSuggestion(candidate)) {
      stats.suggestionsDeduped++;
      return false;
    }
    if (stats.suggestionsCreated >= this.maxSuggestionsPerBatch) {
      stats.overflowDeferred++;
      return false;
    }
    return true;
  }

  private async createTagLinkSuggestion(candidate: Candidate): Promise<void> {
    const payload: TagLinkPayload = {
      kind: 'tag_link',
      contactId: candidate.contactId,
      tagId: candidate.tagId,
      tagName: candidate.tagName,
      evidence: [...candidate.evidenceByMessage.values()],
    };
    await this.suggestionRepo.create({
      suggestionType: 'relationship',
      payload,
      confidence: candidate.confidence,
      sourceContext: SOURCE_CONTEXT,
    });
  }

  private async hasPendingSuggestion(candidate: Candidate): Promise<boolean> {
    const pending = await this.suggestionRepo.findWithOptions({
      status: 'pending',
      suggestionType: 'relationship',
      sourceContext: SOURCE_CONTEXT,
    });
    return pending.some((s) => {
      const p = s.payload as Partial<TagLinkPayload>;
      return (
        p.kind === 'tag_link' &&
        p.contactId === candidate.contactId &&
        p.tagId === candidate.tagId
      );
    });
  }
}
