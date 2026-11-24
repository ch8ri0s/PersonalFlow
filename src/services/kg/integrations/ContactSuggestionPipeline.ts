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
import { ConsentGatedError } from '../privacy/consentInterlock';
import { SuggestionScoringService } from './SuggestionScoringService';
import { NameParser } from './NameParser';
import { ContactClassifier } from './ContactClassifier';
import type { DiscoveredContact } from './scanning/types';
import type { AISuggestionRepository } from '../../../repositories/AISuggestionRepository';
import type { ActivityRegistryService } from '../orchestration/ActivityRegistryService';

export interface SuggestionCreationResult {
  success: boolean;
  error?: string;
  data?: {
    total_discovered: number;
    suggestions_created: number;
    duplicates_skipped: number;
    noise_filtered: number;
  };
}

interface Counters {
  created: number;
  skipped_duplicates: number;
  noise_filtered: number;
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
   * @param sourceContext - Origin identifier (e.g. 'gmail_scan', 'outlook_scan', 'csv_import')
   */
  async processDiscoveredContacts(
    contacts: DiscoveredContact[],
    suggestionRepo: AISuggestionRepository,
    sourceContext: string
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
      const existingPending = await this.loadExistingPending(
        suggestionRepo,
        sourceContext
      );
      const counters: Counters = {
        created: 0,
        skipped_duplicates: 0,
        noise_filtered: 0,
      };
      let itemsProcessed = 0;

      for (let i = 0; i < contacts.length; i += BATCH_SIZE) {
        const batch = this.deduplicateBatch(
          contacts.slice(i, i + BATCH_SIZE),
          existingPending,
          counters
        );
        if (batch.length === 0) {
          itemsProcessed += Math.min(BATCH_SIZE, contacts.length - i);
          continue;
        }

        await this.processBatch(batch, suggestionRepo, sourceContext, counters);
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
        },
      };
    } catch (error) {
      if (this.activityRegistryService && activityId) {
        this.activityRegistryService.failActivity(
          activityId,
          error instanceof Error ? error.message : 'Pipeline failed',
          error instanceof ConsentGatedError ? error.code : undefined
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
    batch: DiscoveredContact[],
    existingPending: Set<string>,
    counters: Counters
  ): DiscoveredContact[] {
    return batch.filter((c) => {
      if (existingPending.has(c.email.toLowerCase())) {
        counters.skipped_duplicates++;
        return false;
      }
      return true;
    });
  }

  /** Classify, score, and persist a batch of contacts as suggestions. */
  private async processBatch(
    batch: DiscoveredContact[],
    suggestionRepo: AISuggestionRepository,
    sourceContext: string,
    counters: Counters
  ): Promise<void> {
    const enriched = batch
      .map((contact) => {
        const classification = this.classifier.classify(contact.email, {
          displayName: contact.name,
          fromCount: contact.from_count,
          toCount: contact.to_count,
          occurrenceCount: contact.occurrence_count,
        });
        if (!classification.should_create_suggestion) {
          counters.noise_filtered++;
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
        return { contact, parsedName, score, classification };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null);

    if (enriched.length === 0) return;

    const results = await Promise.allSettled(
      enriched.map(({ contact, parsedName, score, classification }) =>
        suggestionRepo.create({
          suggestionType: 'contact',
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
          },
          confidence: score.composite_score,
          sourceContext,
        })
      )
    );

    this.countResults(results, enriched, counters);
  }

  /** Tally fulfilled/rejected results. */
  private countResults(
    results: Array<{ status: string; reason?: unknown }>,
    enriched: Array<{ contact: DiscoveredContact }>,
    counters: Counters
  ): void {
    for (let j = 0; j < results.length; j++) {
      if (results[j].status === 'fulfilled') {
        counters.created++;
      } else {
        const rejected = results[j] as { status: 'rejected'; reason: unknown };
        const errorMessage =
          rejected.reason instanceof Error
            ? rejected.reason.message
            : String(rejected.reason);
        logger.debug('Failed to create suggestion for contact:', {
          email: enriched[j].contact.email,
          error: errorMessage,
        });
      }
    }
  }
}
