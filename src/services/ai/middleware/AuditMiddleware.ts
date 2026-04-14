// SPDX-License-Identifier: EUPL-1.2
/**
 * Audit Middleware (Story 29.2)
 *
 * Logs successful cloud AI model calls to the AuditLogService. Records:
 * provider name, model ID, timestamp, and whether consent was active.
 *
 * Must never throw — audit failures are logged as warnings and the request
 * proceeds normally. Applied to cloud provider models only.
 */

import { logger } from '../../../utils/logger';
import type { LanguageModelMiddleware } from 'ai';
import type { AuditLogService } from '../../kg/privacy/AuditLogService';

/**
 * Creates a Vercel AI SDK `LanguageModelMiddleware` that logs successful cloud
 * AI calls to the audit trail.
 *
 * Failure to log MUST NOT propagate — the middleware catches all errors and
 * logs them as warnings.
 */
export function createAuditMiddleware(
  auditLogService: AuditLogService
): LanguageModelMiddleware {
  async function recordUsage(
    providerPrefix: string,
    modelId: string
  ): Promise<void> {
    try {
      await auditLogService.logEvent(
        'ai_processing',
        `Cloud AI model used: ${providerPrefix}/${modelId}`,
        {
          integration: providerPrefix,
          processed_locally: false,
          metadata_json: JSON.stringify({
            modelId,
            consentGranted: true,
            timestamp: new Date().toISOString(),
          }),
        }
      );
    } catch (error) {
      logger.warn('[AuditMiddleware] Failed to record AI usage in audit log', {
        provider: providerPrefix,
        modelId,
        error: error instanceof Error ? error.message : 'Unknown error',
      });
    }
  }

  return {
    specificationVersion: 'v3',

    wrapGenerate: async ({ doGenerate, model }) => {
      const result = await doGenerate();
      // Fire-and-forget audit — do not await to avoid blocking response
      void recordUsage(model.provider, model.modelId);
      return result;
    },

    // Audit is only applied on wrapGenerate (not stream) to avoid logging
    // partial results. Stream usage can be added in a future story if needed.
  };
}
