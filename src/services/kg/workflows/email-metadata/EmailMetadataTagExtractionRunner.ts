// SPDX-License-Identifier: EUPL-1.2
/**
 * Composition root for the Epic 46 email-metadata tag extraction (Story 46.3).
 *
 * Assembles the production KG adapters (`KgContactEmailResolver`,
 * `KgTaggedWithChecker`) with the `EmailMetadataTagWorkflow` so a single IPC
 * handler / sync hook can run extraction with one call. Accepts envelope
 * sources from any connector — Gmail email headers and calendar events
 * (`calendarEventToEnvelope`) feed the identical pipeline.
 */

import type { IDatabaseAccess } from '../../../../types/IDatabaseAccess';
import type { EmailHeaderEnvelope } from '../../../../plugins/core/types';
import {
  EmailMetadataTagWorkflow,
  type EmailMetadataTagWorkflowOptions,
  type RunStats,
  type ResolvedTagItem,
  type TagEntityServiceLike,
  type SuggestionRepoLike,
  type JobChangeHintEvaluatorLike,
} from '../EmailMetadataTagWorkflow';
import type { InteractionRecorderLike } from '../../../../repositories/ContactInteractionRepository.types';
import {
  KgContactEmailResolver,
  KgTaggedWithChecker,
  type EmailEntitySearchLike,
  type RelationQueryLike,
} from './KgEmailMetadataAdapters';

export interface EmailMetadataRunnerServices {
  /** Optional raw DB handle (the workflow itself does not query it directly). */
  db?: IDatabaseAccess;
  entityService: TagEntityServiceLike;
  /** SearchService slice — finds the Email entity for an address. */
  search: EmailEntitySearchLike;
  /** RelationshipService slice — reverse `has_email` + `tagged_with` checks. */
  relations: RelationQueryLike;
  suggestionRepo: SuggestionRepoLike;
  /**
   * Story 55.4 — optional interaction store. When supplied, the Gmail pass
   * records per-contact email interactions in the same single stream pass.
   */
  interactionRepo?: InteractionRecorderLike;
  /**
   * Story 55.6 — optional inbound-only job-change hint evaluator, run in the
   * same single Gmail pass. Omitted → the pass is tag/interaction-only.
   */
  jobChangeHintService?: JobChangeHintEvaluatorLike;
}

/**
 * Merge several envelope sources (e.g. Gmail + calendar) into one async stream
 * the workflow can consume in a single batch.
 */
export async function* chainEnvelopeSources(
  ...sources: Array<
    AsyncIterable<EmailHeaderEnvelope> | Iterable<EmailHeaderEnvelope>
  >
): AsyncIterable<EmailHeaderEnvelope> {
  for (const source of sources) {
    yield* source;
  }
}

export class EmailMetadataTagExtractionRunner {
  private readonly workflow: EmailMetadataTagWorkflow;

  constructor(
    services: EmailMetadataRunnerServices,
    options: EmailMetadataTagWorkflowOptions = {}
  ) {
    const contactResolver = new KgContactEmailResolver(
      services.search,
      services.relations
    );
    const taggedWithChecker = new KgTaggedWithChecker(services.relations);

    this.workflow = new EmailMetadataTagWorkflow(
      {
        db: services.db,
        entityService: services.entityService,
        contactResolver,
        taggedWithChecker,
        suggestionRepo: services.suggestionRepo,
        interactionRepo: services.interactionRepo,
        jobChangeHintService: services.jobChangeHintService,
      },
      options
    );
  }

  /** Run extraction over one or more envelope sources and return run stats. */
  async run(
    ...sources: Array<
      AsyncIterable<EmailHeaderEnvelope> | Iterable<EmailHeaderEnvelope>
    >
  ): Promise<RunStats> {
    return this.workflow.runBatch(chainEnvelopeSources(...sources));
  }

  /**
   * Run extraction over items whose participants are already resolved to
   * contact ids (e.g. calendar meetings).
   */
  async runResolvedItems(
    items: AsyncIterable<ResolvedTagItem> | Iterable<ResolvedTagItem>
  ): Promise<RunStats> {
    return this.workflow.runForResolvedItems(items);
  }
}
