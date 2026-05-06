// SPDX-License-Identifier: EUPL-1.2
/**
 * Special-case workflow routing for UnifiedDataService.
 *
 * Two workflows live here because they need richer payload-shaping than
 * the standard CRUD path: the streamlined contact-creation pipeline
 * (which normalizes camelCase/snake_case workflow option keys into a
 * single canonical shape) and the company-confirmation step that
 * follow-up to ambiguous extraction. Both invalidate the contact cache
 * and notify subscribers on success.
 *
 * Phase 2.3a split — extracted from UnifiedDataService.ts.
 */
import { logger } from '../../utils/logger';
import { contactStreamlinedClient } from '../../ipc/clients';
import type {
  QueryResult,
  UnifiedQuery,
} from './UnifiedDataFacade.types';
import type { UnifiedDataCache } from './UnifiedDataCache';
import type { UnifiedDataSubscriptionManager } from './UnifiedDataSubscriptionManager';

export class WorkflowOperationRouter {
  constructor(
    private readonly cache: UnifiedDataCache,
    private readonly subscriptionManager: UnifiedDataSubscriptionManager
  ) {}

  /* eslint-disable complexity --
     inherited from pre-split UnifiedDataService; the camelCase/
     snake_case workflow option normalization (7 keys × 2 input shapes)
     is the bulk of it. Named-stage decomposition (extract
     `normalizeWorkflowOptions` helper) queued for Phase 2.3b. */
  async handleStreamlinedContactCreation<T>(
    query: UnifiedQuery
  ): Promise<QueryResult<T>> {
    if (!query.data?.streamlinedData || !query.data?.workflowOptions) {
      logger.error('Invalid contact creation format', {
        hasStreamlinedData: !!query.data?.streamlinedData,
        hasWorkflowOptions: !!query.data?.workflowOptions,
        data: query.data,
      });
      return {
        success: false,
        data: null as T,
        error:
          'Invalid contact creation format. Required: { streamlinedData, workflowOptions }',
      };
    }

    logger.info('Routing to streamlined workflow with data:', {
      streamlinedData: query.data.streamlinedData,
      workflowOptions: query.data.workflowOptions,
    });

    const rawOptions = query.data.workflowOptions || {};
    const workflowOptions = {
      skip_duplicate_check:
        rawOptions.skip_duplicate_check ??
        rawOptions.skipDuplicateCheck ??
        false,
      skip_company_extraction:
        rawOptions.skip_company_extraction ??
        rawOptions.skipCompanyExtraction ??
        false,
      background_mode:
        rawOptions.background_mode ?? rawOptions.backgroundMode ?? false,
      show_confirmation:
        rawOptions.show_confirmation ?? rawOptions.showConfirmation ?? false,
      duplicate_threshold:
        rawOptions.duplicate_threshold ??
        rawOptions.duplicateThreshold ??
        0.7,
      auto_merge_threshold:
        rawOptions.auto_merge_threshold ??
        rawOptions.autoMergeThreshold ??
        0.9,
      create_missing_companies:
        rawOptions.create_missing_companies ??
        rawOptions.createMissingCompanies ??
        true,
    };

    const result = await contactStreamlinedClient.create({
      streamlinedData: query.data.streamlinedData,
      workflowOptions,
    });

    logger.info('Streamlined workflow result:', { data: result.data });

    return this.respondToContactCreation<T>(
      result,
      'Streamlined contact creation failed'
    );
  }

  /* eslint-enable complexity */

  async handleCompanyConfirmation<T>(
    query: UnifiedQuery
  ): Promise<QueryResult<T>> {
    const result = await contactStreamlinedClient.companyConfirmation({
      contactData: query.data.contactData,
      companyDecision: query.data.companyDecision,
      workflowOptions: query.data.workflowOptions || {},
    });

    return this.respondToContactCreation<T>(
      result,
      'Company confirmation failed'
    );
  }

  /**
   * Single envelope for "contact-was-created" responses. Pre-split this
   * pattern (cache invalidate + subscriber fan-out + success/error
   * envelope) appeared in both handlers verbatim — collapsed here so
   * Sonar's CPD doesn't flag the twin blocks. The optional `companyId`
   * branch is a no-op for the streamlined-create call (no companyId in
   * its result) and active for the company-confirmation call.
   */
  private respondToContactCreation<T>(
    result: { success: boolean; error?: string; data?: any },
    errorFallback: string
  ): QueryResult<T> {
    const data = result.data;
    if (result.success && data) {
      this.cache.clear('contact');
      if (data.companyId) {
        this.cache.clear('company');
      }
      this.subscriptionManager.notify({
        entityType: 'contact',
        operation: 'created',
        entityId: data.contactId,
        data,
      });
      return { success: true, data: data as T };
    }
    return {
      success: false,
      data: null as T,
      error: result.error || errorFallback,
    };
  }
}
