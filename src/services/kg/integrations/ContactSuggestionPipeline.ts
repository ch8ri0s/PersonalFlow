// SPDX-License-Identifier: EUPL-1.2
/**
 * ContactSuggestionPipeline - Source-agnostic contact suggestion processing
 *
 * Extracted from gmailScanSuggestions.ts to allow reuse across different
 * contact discovery sources (Gmail, Outlook, CSV import, etc.).
 *
 * Pipeline: classify -> filter noise -> parse name -> score -> create suggestion
 */
import { logger } from '../../../utils/logger';
import { sanitizeEmail } from '../../../utils/piiSanitizer';
import { consentErrorCode } from '../privacy/consentInterlock';
import { SuggestionScoringService } from './SuggestionScoringService';
import { NameParser } from './NameParser';
import { ContactClassifier } from './ContactClassifier';
import type { DiscoveredContact } from './scanning/types';
import type { AISuggestionRepository } from '../../../repositories/AISuggestionRepository';
import type { ActivityRegistryService } from '../orchestration/ActivityRegistryService';
import {
  AGENT_PENDING_CAP,
  AGENT_PROPOSAL_CONFIDENCE,
  type AgentProvenance,
} from '../../../shared/agentSurface/agentProposal';

export interface SuggestionCreationResult {
  success: boolean;
  error?: string;
  data?: {
    total_discovered: number;
    suggestions_created: number;
    duplicates_skipped: number;
    noise_filtered: number;
    /** Story 77.1: agent proposals refused because the session is at the cap. */
    pending_cap_refused?: number;
    /**
     * Story 77.1: ids of the suggestions this run created, in the order of
     * the contacts left after dedup and the noise filter; capped and failed
     * creates are skipped.
     */
    suggestion_ids?: string[];
    /**
     * Story 77.3: what happened to each input contact, aligned to the input
     * (`outcomes[i]` is `contacts[i]`).
     */
    outcomes?: ContactProposalOutcome[];
  };
}

/**
 * Story 77.3: the fate of one input contact. `duplicate` = an address already
 * in the dedup set (pending for this source, or dismissed); `failed` = the
 * write itself was rejected (nothing written).
 */
export type ContactProposalOutcome =
  | { status: 'created'; suggestion_id: string | null }
  | { status: 'duplicate' }
  | { status: 'noise' }
  | { status: 'pending_cap' }
  | { status: 'failed' };

/**
 * Story 77.3: options of one pipeline run. `existing` is a dedup set the
 * caller already fetched (lower-cased addresses); with it the run skips its
 * own pending / dismissed scans, so a caller proposing many people one after
 * another pays those scans once.
 */
export interface PipelineRunOptions {
  existing?: ReadonlySet<string>;
}

/**
 * Story 77.1 (AD-24): an agent proposal routed through the ledger
 * dispatcher. With it, each suggestion is stamped with `payload.provenance`,
 * stored with the fixed {@link AGENT_PROPOSAL_CONFIDENCE} (the scorer's value
 * stays in `payload.agent_confidence`), and created through the pending cap
 * per `(sourceContext, provenance.session_id)`.
 */
export interface AgentProposalStamp {
  provenance: AgentProvenance;
}

interface Counters {
  created: number;
  skipped_duplicates: number;
  noise_filtered: number;
  pending_cap_refused: number;
  suggestion_ids: string[];
  outcomes: ContactProposalOutcome[];
}

/** A contact and its position in the run's input. */
interface IndexedContact {
  contact: DiscoveredContact;
  index: number;
}

const BATCH_SIZE = 50;

export class ContactSuggestionPipeline {
  private readonly scorer = new SuggestionScoringService();
  private readonly nameParser = new NameParser();
  private readonly classifier = new ContactClassifier();
  private activityRegistryService: ActivityRegistryService | null = null;

  /** Inject ActivityRegistryService (Story 15.3) */
  setActivityRegistry(registry: ActivityRegistryService): void {
    this.activityRegistryService = registry;
  }

  /**
   * Process discovered contacts into AI suggestions.
   *
   * @param contacts - Contacts discovered from any source
   * @param suggestionRepo - Repository for persisting suggestions
   * @param sourceContext - Origin identifier (e.g. 'gmail_scan', 'outlook_scan', 'csv_import', 'agent:<host_id>')
   * @param agent - Story 77.1: the provenance stamp of a dispatcher-routed agent proposal
   * @param options - Story 77.3: a prefetched dedup set
   */
  async processDiscoveredContacts(
    contacts: DiscoveredContact[],
    suggestionRepo: AISuggestionRepository,
    sourceContext: string,
    agent?: AgentProposalStamp,
    options: PipelineRunOptions = {}
  ): Promise<SuggestionCreationResult> {
    logger.info('ContactSuggestionPipeline: starting', {
      contactCount: contacts.length,
      sourceContext,
    });

    if (!contacts.length) {
      return { success: false, error: 'No discovered contacts available' };
    }

    // Local activityId scoped to this invocation (avoids race condition on concurrent calls)
    const activityId = this.registerPipelineActivity(contacts.length);

    try {
      const existingPending =
        options.existing ??
        (await this.loadExistingPending(suggestionRepo, sourceContext));
      const counters: Counters = {
        created: 0,
        skipped_duplicates: 0,
        noise_filtered: 0,
        pending_cap_refused: 0,
        suggestion_ids: [],
        outcomes: [],
      };
      let itemsProcessed = 0;
      const indexed = contacts.map((contact, index) => ({ contact, index }));

      for (let i = 0; i < contacts.length; i += BATCH_SIZE) {
        const batch = this.deduplicateBatch(
          indexed.slice(i, i + BATCH_SIZE),
          existingPending,
          counters
        );
        if (batch.length === 0) {
          itemsProcessed += Math.min(BATCH_SIZE, contacts.length - i);
          continue;
        }

        await this.processBatch(batch, {
          suggestionRepo,
          sourceContext,
          counters,
          agent,
        });
        itemsProcessed += Math.min(BATCH_SIZE, contacts.length - i);

        this.updatePipelineProgress(
          activityId,
          itemsProcessed,
          contacts.length
        );
      }

      logger.info(
        `Created ${counters.created} contact suggestions from ${sourceContext}`,
        {
          skipped_duplicates: counters.skipped_duplicates,
          noise_filtered: counters.noise_filtered,
        }
      );

      this.completePipelineActivity(activityId, counters.created);

      return {
        success: true,
        data: {
          total_discovered: contacts.length,
          suggestions_created: counters.created,
          duplicates_skipped: counters.skipped_duplicates,
          noise_filtered: counters.noise_filtered,
          pending_cap_refused: counters.pending_cap_refused,
          suggestion_ids: counters.suggestion_ids,
          outcomes: counters.outcomes,
        },
      };
    } catch (error) {
      if (this.activityRegistryService && activityId) {
        this.activityRegistryService.failActivity(
          activityId,
          error instanceof Error ? error.message : 'Pipeline failed',
          consentErrorCode(error)
        );
      }
      throw error;
    }
  }

  /** Register a pipeline activity and return its id (or null). */
  private registerPipelineActivity(itemCount: number): string | null {
    if (!this.activityRegistryService) return null;
    const activity = this.activityRegistryService.registerActivity({
      workflow_type: 'suggestion_pipeline',
      title: 'Suggestion Pipeline',
      status: 'running',
      total_stages: 3,
      items_total: itemCount,
      notification_tier: 'silent',
    });
    this.activityRegistryService.updateActivity(activity.id, {
      current_stage: 'Classify',
    });
    return activity.id;
  }

  /** Forward batch progress to ActivityRegistry. */
  private updatePipelineProgress(
    activityId: string | null,
    itemsProcessed: number,
    total: number
  ): void {
    if (!this.activityRegistryService || !activityId) return;
    const percent = Math.round((itemsProcessed / total) * 100);
    const stage = itemsProcessed < total / 2 ? 'Score' : 'Create';
    const completedStages = stage === 'Score' ? 1 : 2;
    this.activityRegistryService.updateActivity(activityId, {
      current_stage: stage,
      completed_stages: completedStages,
      items_processed: itemsProcessed,
      progress_percent: percent,
    });
  }

  /** Complete the pipeline activity in registry. */
  private completePipelineActivity(
    activityId: string | null,
    suggestionsCreated: number
  ): void {
    if (!this.activityRegistryService || !activityId) return;
    this.activityRegistryService.updateActivity(activityId, {
      current_stage: 'Create',
      completed_stages: 3,
      context: { suggestions_created: suggestionsCreated },
    });
    this.activityRegistryService.completeActivity(activityId);
  }

  /** Build dedup set from existing pending and dismissed suggestions. */
  private async loadExistingPending(
    suggestionRepo: AISuggestionRepository,
    sourceContext: string
  ): Promise<Set<string>> {
    const existingPending = new Set<string>();
    try {
      // Include pending (source-scoped) to avoid duplicating in-flight suggestions,
      // and dismissed (all sources) to prevent re-surfacing user-dismissed contacts.
      const [pending, dismissed] = await Promise.all([
        suggestionRepo.findWithOptions({
          status: 'pending',
          suggestionType: 'contact',
          sourceContext,
          limit: 10000,
        }),
        suggestionRepo.findWithOptions({
          status: 'dismissed',
          suggestionType: 'contact',
          limit: 10000,
        }),
      ]);
      for (const s of [...pending, ...dismissed]) {
        const email = (s.payload as any)?.email;
        if (email && typeof email === 'string') {
          existingPending.add(email.toLowerCase());
        }
      }
    } catch {
      // Non-fatal: proceed without dedup guard
    }
    return existingPending;
  }

  /** Filter out contacts that already have a pending suggestion. */
  private deduplicateBatch(
    batch: IndexedContact[],
    existingPending: ReadonlySet<string>,
    counters: Counters
  ): IndexedContact[] {
    return batch.filter(({ contact, index }) => {
      if (existingPending.has(contact.email.toLowerCase())) {
        counters.skipped_duplicates++;
        counters.outcomes[index] = { status: 'duplicate' };
        return false;
      }
      return true;
    });
  }

  /** Classify, score, and persist a batch of contacts as suggestions. */
  private async processBatch(
    batch: IndexedContact[],
    ctx: {
      suggestionRepo: AISuggestionRepository;
      sourceContext: string;
      counters: Counters;
      agent?: AgentProposalStamp;
    }
  ): Promise<void> {
    const { suggestionRepo, sourceContext, counters, agent } = ctx;
    const enriched = batch
      .map(({ contact, index }) => {
        const classification = this.classifier.classify(contact.email, {
          displayName: contact.name,
          fromCount: contact.from_count,
          toCount: contact.to_count,
          occurrenceCount: contact.occurrence_count,
        });
        if (!classification.should_create_suggestion) {
          counters.noise_filtered++;
          counters.outcomes[index] = { status: 'noise' };
          return null;
        }
        const parsedName = this.nameParser.parse(contact.name, contact.email);
        const score = this.scorer.computeScore({
          occurrence_count: contact.occurrence_count,
          last_seen_at: contact.last_seen_at,
          first_seen_at: contact.first_seen_at,
          has_company_kg_match: !!contact.company?.matched_company_id,
          has_company_extracted: !!contact.company,
        });
        return { contact, index, parsedName, score, classification };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null);

    if (enriched.length === 0) return;

    const results = await Promise.allSettled(
      enriched.map(({ contact, parsedName, score, classification }) => {
        const input = {
          suggestionType: 'contact' as const,
          payload: {
            email: contact.email,
            name: contact.name || null,
            first_name: parsedName.first_name,
            last_name: parsedName.last_name,
            first_seen_at: contact.first_seen_at,
            last_seen_at: contact.last_seen_at,
            occurrence_count: contact.occurrence_count,
            classification: classification.classification,
            company: contact.company
              ? {
                  company_name: contact.company.company_name,
                  domain: contact.company.domain,
                  confidence: contact.company.confidence,
                  matched_company_id: contact.company.matched_company_id,
                }
              : undefined,
            // Story 77.2: the flag is an entity id only, never the name.
            ...(contact.possible_duplicate_of
              ? { possible_duplicate_of: contact.possible_duplicate_of }
              : {}),
            ...(agent
              ? {
                  provenance: agent.provenance,
                  agent_confidence: score.composite_score,
                }
              : {}),
          },
          confidence: agent ? AGENT_PROPOSAL_CONFIDENCE : score.composite_score,
          sourceContext,
        };
        return agent
          ? suggestionRepo.createWithinPendingCap(input, {
              sourceContext,
              sessionId: agent.provenance.session_id,
              limit: AGENT_PENDING_CAP,
            })
          : suggestionRepo.create(input);
      })
    );

    this.countResults(results, enriched, counters);
  }

  /** Tally fulfilled/rejected results. */
  private countResults(
    results: Array<PromiseSettledResult<{ id: string } | null>>,
    enriched: Array<{ contact: DiscoveredContact; index: number }>,
    counters: Counters
  ): void {
    for (let j = 0; j < results.length; j++) {
      const settled = results[j];
      const { index } = enriched[j];
      if (settled.status === 'fulfilled') {
        // A capped create resolves null when the session is at the cap.
        if (settled.value === null) {
          counters.pending_cap_refused++;
          counters.outcomes[index] = { status: 'pending_cap' };
          continue;
        }
        counters.created++;
        const id = settled.value?.id ?? null;
        if (id) counters.suggestion_ids.push(id);
        counters.outcomes[index] = { status: 'created', suggestion_id: id };
      } else {
        counters.outcomes[index] = { status: 'failed' };
        const rejected = results[j] as { status: 'rejected'; reason: unknown };
        const errorMessage =
          rejected.reason instanceof Error
            ? rejected.reason.message
            : String(rejected.reason);
        logger.debug('Failed to create suggestion for contact:', {
          email: sanitizeEmail(enriched[j].contact.email),
          error: errorMessage,
        });
      }
    }
  }
}
